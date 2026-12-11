import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import dotenv from 'dotenv';
import { buildCodebaseIndex } from './indexer.js';
import { OpenBankRagAssistant, type RagAnswer } from './ragChain.js';
import { DEFAULT_DOCS_URL } from './webLoader.js';

function printAnswer(res: RagAnswer): void {
  console.log(res.answer);
  if (res.metrics.sourceScores.length > 0) {
    const formattedSources = res.metrics.sourceScores
      .map((s) => `${s.source} (${s.confidencePct}%)`)
      .join(', ');
    console.log(`\nSources: ${formattedSources}`);
  } else {
    console.log('\nSources: none');
  }
  const totalSec = (res.metrics.totalMs / 1000).toFixed(2);
  const llmPart = res.usedLlm ? `, LLM ${res.metrics.llmMs}ms` : '';
  console.log(
    `Stats: Accuracy ${res.metrics.topConfidencePct}% top / ${res.metrics.avgConfidencePct}% avg (${res.metrics.chunksRetrieved} chunks) | Time ${totalSec}s (retrieval ${res.metrics.retrievalMs}ms${llmPart}) | Model: ${res.metrics.model}`,
  );
}

dotenv.config();

function getDefaultIncludeDirs(repoRoot: string): string[] {
  const dirs = [
    'CLAUDE.md',
    'ARCHITECTURE.md',
    'README.md',
    'docs',
    'openbank-contracts',
    'ob-e2e',
  ];

  // Auto-discover source code and Flyway SQL migrations across all openbank-* microservices & UIs
  if (fs.existsSync(repoRoot)) {
    for (const entry of fs.readdirSync(repoRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('openbank-')) continue;
      const srcMain = path.join(repoRoot, entry.name, 'src', 'main');
      const srcRoot = path.join(repoRoot, entry.name, 'src');
      if (fs.existsSync(srcMain)) {
        dirs.push(`${entry.name}/src/main`);
      } else if (fs.existsSync(srcRoot)) {
        dirs.push(`${entry.name}/src`);
      }
    }
  }
  return dirs;
}

async function main() {
  const [, , command, ...rest] = process.argv;
  const repoRoot = path.resolve(process.cwd(), process.env.RAG_REPO_ROOT || '..');
  const indexPath = path.resolve(process.cwd(), process.env.RAG_INDEX_PATH || './rag-index/index.json');
  const webDocsUrl = process.env.RAG_DOCS_URL || DEFAULT_DOCS_URL;

  if (command === 'index') {
    const includeWeb = !rest.includes('--no-web');
    const dirs = rest.filter((arg) => arg !== '--no-web');
    const includeDirs = dirs.length > 0 ? dirs : getDefaultIncludeDirs(repoRoot);

    const result = await buildCodebaseIndex({
      repoRoot,
      indexPath,
      includeDirs,
      includeWeb,
      webDocsUrl,
    });
    console.log(
      `Indexed ${result.filesIndexed} local files + ${result.webPagesIndexed} web pages (${webDocsUrl}) -> ${result.chunksStored} chunks at ${indexPath}`,
    );
    return;
  }

  if (command === 'query') {
    const question = rest.join(' ').trim();
    if (!question) {
      console.error('Usage: npm run rag:query -- "Your question here"');
      process.exit(1);
    }
    const assistant = new OpenBankRagAssistant(indexPath);
    const res = await assistant.ask(question);
    printAnswer(res);
    return;
  }

  if (command === 'chat') {
    const assistant = new OpenBankRagAssistant(indexPath);
    console.log(`OpenBank RAG Chat loaded (${assistant.chunkCount} chunks). Type "exit" or Ctrl+C to quit.\n`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      while (true) {
        const question = (await rl.question('You> ')).trim();
        if (!question) continue;
        if (question.toLowerCase() === 'exit' || question.toLowerCase() === 'quit') break;
        const res = await assistant.ask(question);
        console.log('');
        printAnswer(res);
        console.log('');
      }
    } finally {
      rl.close();
    }
    return;
  }

  console.error('Usage: tsx rag/cli.ts <index [--no-web] [dirs...]|query "question"|chat>');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
