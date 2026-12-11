import { ChatPromptTemplate } from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { RunnableSequence } from '@langchain/core/runnables';
import { tool } from '@langchain/core/tools';
import { ChatOpenAI } from '@langchain/openai';
import type { Document } from '@langchain/core/documents';
import { z } from 'zod';
import {
  LocalCodeVectorStore,
  extractQueryTerms,
  type CodeChunkMetadata,
  type ScoredDocument,
  type SearchFilter,
} from './vectorStore.js';

export interface RagMetrics {
  retrievalMs: number;
  llmMs: number;
  totalMs: number;
  chunksRetrieved: number;
  topConfidencePct: number;
  avgConfidencePct: number;
  model: string;
  sourceScores: Array<{ source: string; confidencePct: number }>;
}

export interface RagAnswer {
  answer: string;
  sources: string[];
  usedLlm: boolean;
  metrics: RagMetrics;
}

function formatDocsWithNeighbors(
  docs: Document<CodeChunkMetadata>[],
  store: LocalCodeVectorStore,
  maxTotalChars = 10000,
): string {
  const sections: string[] = [];
  let totalChars = 0;

  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    const neighbor = store.getNeighborContent(d.metadata.source, d.metadata.chunkIndex);
    const body = neighbor ? `${d.pageContent}\n${neighbor}` : d.pageContent;
    const block = `[${i + 1}] (${d.metadata.service} | ${d.metadata.layer}) ${d.metadata.source}\n${body}`;
    if (totalChars + block.length > maxTotalChars && sections.length > 0) break;
    sections.push(block);
    totalChars += block.length;
  }

  return sections.join('\n\n---\n\n');
}

function extractRelevantExcerpt(doc: Document<CodeChunkMetadata>, queryTerms: string[], maxChars = 520): string {
  const { pageContent, metadata } = doc;
  if (metadata.ext === '.sql') {
    const tables = [...pageContent.matchAll(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([a-zA-Z0-9_."]+)/gi)].map(
      (m) => m[1],
    );
    const tablePrefix = tables.length > 0 ? `Tables: ${[...new Set(tables)].join(', ')}\n  ` : '';
    const snippet = pageContent.replace(/\s+/g, ' ').slice(0, maxChars - tablePrefix.length);
    return `${tablePrefix}${snippet}${pageContent.length > maxChars ? '...' : ''}`;
  }

  const lines = pageContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('```'));

  if (lines.length === 0) return pageContent.slice(0, maxChars);

  const scoredLines = lines.map((line, idx) => {
    const lower = line.toLowerCase();
    const hits = queryTerms.reduce((acc, t) => (lower.includes(t) ? acc + 1 : acc), 0);
    return { line, idx, hits };
  });

  scoredLines.sort((a, b) => b.hits - a.hits || a.idx - b.idx);
  const best = scoredLines.filter((l) => l.hits > 0).slice(0, 5);
  const chosen = best.length > 0 ? best.sort((a, b) => a.idx - b.idx).map((l) => l.line) : lines.slice(0, 4);
  const joined = chosen.join(' ');
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}...` : joined;
}

export class OpenBankRagAssistant {
  private readonly store: LocalCodeVectorStore;

  constructor(indexPath: string) {
    this.store = LocalCodeVectorStore.load(indexPath);
  }

  get chunkCount(): number {
    return this.store.size;
  }

  async retrieve(query: string, k = 8, filter?: SearchFilter): Promise<Document<CodeChunkMetadata>[]> {
    return this.store.similaritySearch(query, k, filter);
  }

  async retrieveWithScores(query: string, k = 8, filter?: SearchFilter): Promise<ScoredDocument[]> {
    return this.store.similaritySearchWithScore(query, k, filter);
  }

  async ask(question: string, filter?: SearchFilter): Promise<RagAnswer> {
    const totalStart = performance.now();
    const retrievalStart = performance.now();
    const scoredDocs = await this.retrieveWithScores(question, 8, filter);
    const retrievalMs = Math.round(performance.now() - retrievalStart);

    const docs = scoredDocs.map((s) => s.doc);
    const sourceBest = new Map<string, number>();
    for (const s of scoredDocs) {
      const prev = sourceBest.get(s.doc.metadata.source) ?? 0;
      if (s.confidencePct > prev) sourceBest.set(s.doc.metadata.source, s.confidencePct);
    }
    const sourceScores = [...sourceBest.entries()].map(([source, confidencePct]) => ({ source, confidencePct }));
    const sources = sourceScores.map((s) => s.source);

    const topConfidencePct = scoredDocs.length > 0 ? scoredDocs[0].confidencePct : 0;
    const avgConfidencePct =
      scoredDocs.length > 0
        ? Math.round(scoredDocs.reduce((sum, s) => sum + s.confidencePct, 0) / scoredDocs.length)
        : 0;

    if (docs.length === 0) {
      return {
        answer: 'No matching codebase or OpenBank docs context found in the RAG index. Run `npm run rag:index` first.',
        sources: [],
        usedLlm: false,
        metrics: {
          retrievalMs,
          llmMs: 0,
          totalMs: Math.round(performance.now() - totalStart),
          chunksRetrieved: 0,
          topConfidencePct: 0,
          avgConfidencePct: 0,
          model: 'none',
          sourceScores: [],
        },
      };
    }

    if (!process.env.OPENAI_API_KEY?.trim()) {
      const queryTerms = extractQueryTerms(question);
      const summary = docs
        .slice(0, 5)
        .map((d) => `- [${d.metadata.source}] (${d.metadata.service}/${d.metadata.layer}):\n  ${extractRelevantExcerpt(d, queryTerms)}`)
        .join('\n\n');
      return {
        answer: `Answer from OpenBank RAG knowledge base (local retrieval mode; set OPENAI_API_KEY for full LLM synthesis):\n\n${summary}`,
        sources,
        usedLlm: false,
        metrics: {
          retrievalMs,
          llmMs: 0,
          totalMs: Math.round(performance.now() - totalStart),
          chunksRetrieved: docs.length,
          topConfidencePct,
          avgConfidencePct,
          model: 'local-retrieval',
          sourceScores,
        },
      };
    }

    const prompt = ChatPromptTemplate.fromTemplate(
      `You are the OpenBank Project AI Assistant.
Answer the user's project question accurately using ONLY the retrieved OpenBank codebase and https://open-bank.tech documentation context below.
Rules:
- Be concise, structured, and directly answer the question.
- Cite exact file paths or open-bank.tech URLs for every claim.
- If the context does not contain enough information, state clearly what is missing.

Context:
{context}

Question: {question}`,
    );

    const modelName = process.env.RAG_MODEL || 'gpt-4o-mini';
    const baseUrl = process.env.OPENAI_BASE_URL?.trim();
    const llm = new ChatOpenAI({
      model: modelName,
      temperature: 0,
      configuration: baseUrl
        ? {
            baseURL: baseUrl,
            defaultHeaders: baseUrl.includes('openrouter.ai')
              ? { 'HTTP-Referer': 'https://open-bank.tech', 'X-Title': 'OpenBank AI Assistant' }
              : undefined,
          }
        : undefined,
    });

    const llmStart = performance.now();
    const chain = RunnableSequence.from([prompt, llm, new StringOutputParser()]);
    const answer = await chain.invoke({
      context: formatDocsWithNeighbors(docs, this.store),
      question,
    });
    const llmMs = Math.round(performance.now() - llmStart);

    return {
      answer,
      sources,
      usedLlm: true,
      metrics: {
        retrievalMs,
        llmMs,
        totalMs: Math.round(performance.now() - totalStart),
        chunksRetrieved: docs.length,
        topConfidencePct,
        avgConfidencePct,
        model: modelName,
        sourceScores,
      },
    };
  }

  async triageTestFailure(testTitle: string, errorMessage: string, stackTrace = ''): Promise<RagAnswer> {
    const query = `Playwright test failed: ${testTitle}. Error: ${errorMessage}. ${stackTrace.slice(0, 400)}`;
    return this.ask(
      `Diagnose why this automated test failed, identify the likely root cause layer (UI, BFF, microservice, config, or test), and suggest a fix:\n\n${query}`,
    );
  }

  asLangChainTool() {
    return tool(
      async ({ query, service }) => {
        const docs = await this.retrieve(query, 8, service ? { service } : undefined);
        return formatDocsWithNeighbors(docs, this.store);
      },
      {
        name: 'search_openbank_codebase',
        description: 'Search OpenBank microservices, contracts, open-bank.tech docs, and Playwright E2E tests.',
        schema: z.object({
          query: z.string().describe('The technical question, symbol name, error message, or route to search.'),
          service: z
            .string()
            .optional()
            .describe('Optional service filter, e.g. openbank-admin-ui, ob-e2e, or open-bank-docs.'),
        }),
      },
    );
  }
}
