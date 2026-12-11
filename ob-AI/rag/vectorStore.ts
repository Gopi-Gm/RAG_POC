import fs from 'node:fs';
import path from 'node:path';
import type { EmbeddingsInterface } from '@langchain/core/embeddings';
import { Document } from '@langchain/core/documents';
import { OpenAIEmbeddings } from '@langchain/openai';

export interface CodeChunkMetadata {
  source: string;
  service: string;
  layer: 'source' | 'test' | 'contract' | 'docs' | 'config';
  ext: string;
  chunkIndex?: number;
}

interface StoredVectorEntry {
  id: string;
  content: string;
  metadata: CodeChunkMetadata;
  vector: number[];
}

export interface SearchFilter {
  service?: string;
  layer?: CodeChunkMetadata['layer'];
  ext?: string;
}

export interface ScoredDocument {
  doc: Document<CodeChunkMetadata>;
  score: number;
  confidencePct: number;
  vecScore: number;
  bm25Score: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'how', 'why',
  'when', 'where', 'does', 'are', 'can', 'use', 'using', 'into', 'about',
  'project', 'openbank', 'please', 'need', 'want', 'all', 'any', 'working', 'work',
]);

export function extractQueryTerms(query: string): string[] {
  const baseTerms = query
    .toLowerCase()
    .split(/[^a-z0-9_.-]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const expanded = new Set(baseTerms);
  if (expanded.has('db') || expanded.has('database') || expanded.has('tables') || expanded.has('table')) {
    expanded.add('create');
    expanded.add('table');
    expanded.add('schema');
    expanded.add('migration');
  }
  if (expanded.has('customer')) {
    expanded.add('party');
    expanded.add('account');
  }
  if (expanded.has('auth') || expanded.has('login')) {
    expanded.add('session');
    expanded.add('jwt');
    expanded.add('rbac');
  }
  return [...expanded];
}

/**
 * Deterministic local embeddings fallback when OPENAI_API_KEY is absent.
 * Uses token + character-trigram hashing into a 256-dim L2-normalized vector
 * so semantic/keyword retrieval works offline without external API keys.
 */
export class LocalHashEmbeddings implements EmbeddingsInterface {
  private readonly dims = 256;

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.embedText(text));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.embedText(text);
  }

  private embedText(text: string): number[] {
    const vec = new Array<number>(this.dims).fill(0);
    const tokens = text
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter((t) => t.length >= 2);

    for (const token of tokens) {
      this.addFeature(vec, token, 1.5);
      for (let i = 0; i <= token.length - 3; i++) {
        this.addFeature(vec, token.slice(i, i + 3), 0.5);
      }
    }

    const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
    return norm === 0 ? vec : vec.map((v) => v / norm);
  }

  private addFeature(vec: number[], feature: string, weight: number): void {
    let hash = 2166136261;
    for (let i = 0; i < feature.length; i++) {
      hash ^= feature.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % this.dims;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  }
}

export function createEmbeddings(): EmbeddingsInterface {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || '';
  const provider = process.env.RAG_EMBEDDINGS_PROVIDER?.trim().toLowerCase();

  // OpenRouter and other chat-only OpenAI-compatible endpoints do not provide free embeddings;
  // use deterministic local hash embeddings unless explicitly using OpenAI's embeddings API.
  if (provider === 'local' || !apiKey || (baseUrl && !baseUrl.includes('api.openai.com'))) {
    return new LocalHashEmbeddings();
  }
  return new OpenAIEmbeddings({ model: 'text-embedding-3-small' });
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length && i < b.length; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

export class LocalCodeVectorStore {
  private entries: StoredVectorEntry[] = [];
  private docFreq = new Map<string, number>();
  private indexBySourceAndChunk = new Map<string, StoredVectorEntry>();

  constructor(private readonly embeddings: EmbeddingsInterface = createEmbeddings()) {}

  private rebuildStats(): void {
    this.docFreq.clear();
    this.indexBySourceAndChunk.clear();
    for (const entry of this.entries) {
      if (entry.metadata.chunkIndex !== undefined) {
        this.indexBySourceAndChunk.set(`${entry.metadata.source}#${entry.metadata.chunkIndex}`, entry);
      }
      const uniqueTerms = new Set(
        entry.content
          .toLowerCase()
          .split(/[^a-z0-9_]+/)
          .filter((t) => t.length >= 2),
      );
      for (const term of uniqueTerms) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }
    }
  }

  private idf(term: string): number {
    const n = Math.max(this.entries.length, 1);
    const df = this.docFreq.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  async addDocuments(docs: Document<CodeChunkMetadata>[]): Promise<void> {
    if (docs.length === 0) return;
    const batchSize = 64;
    for (let i = 0; i < docs.length; i += batchSize) {
      const batch = docs.slice(i, i + batchSize);
      const vectors = await this.embeddings.embedDocuments(batch.map((d) => d.pageContent));
      batch.forEach((doc, idx) => {
        this.entries.push({
          id: `${doc.metadata.source}#${doc.metadata.chunkIndex ?? i + idx}`,
          content: doc.pageContent,
          metadata: doc.metadata,
          vector: vectors[idx],
        });
      });
    }
    this.rebuildStats();
  }

  getNeighborContent(source: string, chunkIndex?: number): string | null {
    if (chunkIndex === undefined) return null;
    const next = this.indexBySourceAndChunk.get(`${source}#${chunkIndex + 1}`);
    return next ? next.content : null;
  }

  async similaritySearch(
    query: string,
    k = 8,
    filter?: SearchFilter,
  ): Promise<Document<CodeChunkMetadata>[]> {
    const scored = await this.similaritySearchWithScore(query, k, filter);
    return scored.map((item) => item.doc);
  }

  async similaritySearchWithScore(
    query: string,
    k = 8,
    filter?: SearchFilter,
  ): Promise<ScoredDocument[]> {
    const queryVec = await this.embeddings.embedQuery(query);
    const queryTerms = extractQueryTerms(query);
    const lowerQuery = query.toLowerCase();
    const isOverviewQuery = /\b(how .*work|overview|architecture|what is)\b/i.test(lowerQuery);
    const isDbQuery = /\b(db|database|table|tables|schema|sql|column|migration)\b/i.test(lowerQuery);

    const candidates = this.entries.filter((entry) => {
      if (filter?.service && entry.metadata.service !== filter.service) return false;
      if (filter?.layer && entry.metadata.layer !== filter.layer) return false;
      if (filter?.ext && entry.metadata.ext !== filter.ext) return false;
      return true;
    });

    if (candidates.length === 0) return [];

    // 1. Compute dense vector score & BM25/IDF lexical score
    const scored = candidates.map((entry, idx) => {
      const vecScore = cosineSimilarity(queryVec, entry.vector);
      const lowerContent = entry.content.toLowerCase();
      const lowerSource = `${entry.metadata.service} ${entry.metadata.source}`.toLowerCase();

      let bm25Score = 0;
      for (const term of queryTerms) {
        const termIdf = this.idf(term);
        if (lowerContent.includes(term)) {
          // Count occurrences (capped at 5) for term frequency saturation
          const tf = Math.min(lowerContent.split(term).length - 1, 5);
          bm25Score += termIdf * ((tf * 2.2) / (tf + 1.2));
        }
        if (lowerSource.includes(term)) {
          bm25Score += termIdf * 1.5;
        }
      }

      let intentBoost = 0;
      if (
        isOverviewQuery &&
        (entry.metadata.service === 'open-bank-docs' ||
          /(?:^|\/)(architecture|readme|claude)\.md$/i.test(entry.metadata.source))
      ) {
        intentBoost += 0.35;
      }
      if (isDbQuery && entry.metadata.ext === '.sql') {
        intentBoost += 0.35;
      }

      return { idx, entry, vecScore, bm25Score, intentBoost };
    });

    // 2. Reciprocal Rank Fusion (RRF) of dense vector rank + BM25/IDF rank
    const byVec = [...scored].sort((a, b) => b.vecScore - a.vecScore);
    const byBm25 = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);

    const rrfScores = new Map<number, number>();
    const rrfK = 60;
    const maxRrf = 1 / (rrfK + 1) + 1.4 / (rrfK + 1);
    byVec.forEach((item, rank) => {
      rrfScores.set(item.idx, (rrfScores.get(item.idx) ?? 0) + 1 / (rrfK + rank + 1));
    });
    byBm25.forEach((item, rank) => {
      if (item.bm25Score > 0) {
        rrfScores.set(item.idx, (rrfScores.get(item.idx) ?? 0) + 1.4 / (rrfK + rank + 1));
      }
    });

    const fused = scored
      .map((item) => ({
        entry: item.entry,
        vecScore: item.vecScore,
        bm25Score: item.bm25Score,
        score: (rrfScores.get(item.idx) ?? 0) + item.intentBoost * 0.02,
      }))
      .sort((a, b) => b.score - a.score);

    // 3. Diversity filter: cap at 2 chunks per source so multiple relevant files/URLs surface
    const selected: ScoredDocument[] = [];
    const perSourceCount = new Map<string, number>();

    for (const item of fused) {
      const count = perSourceCount.get(item.entry.metadata.source) ?? 0;
      if (count >= 2) continue;
      perSourceCount.set(item.entry.metadata.source, count + 1);
      const confidencePct = Math.min(100, Math.round((item.score / maxRrf) * 100));
      selected.push({
        doc: new Document<CodeChunkMetadata>({
          pageContent: item.entry.content,
          metadata: item.entry.metadata,
        }),
        score: item.score,
        confidencePct,
        vecScore: item.vecScore,
        bm25Score: item.bm25Score,
      });
      if (selected.length >= k) break;
    }

    return selected;
  }

  save(indexPath: string): void {
    fs.mkdirSync(path.dirname(indexPath), { recursive: true });
    fs.writeFileSync(indexPath, JSON.stringify(this.entries), 'utf8');
  }

  static load(indexPath: string, embeddings: EmbeddingsInterface = createEmbeddings()): LocalCodeVectorStore {
    const store = new LocalCodeVectorStore(embeddings);
    if (fs.existsSync(indexPath)) {
      store.entries = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as StoredVectorEntry[];
      store.rebuildStats();
    }
    return store;
  }

  get size(): number {
    return this.entries.length;
  }
}
