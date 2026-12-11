import fs from 'node:fs';
import path from 'node:path';
import { Document } from '@langchain/core/documents';
import { RecursiveCharacterTextSplitter, type SupportedTextSplitterLanguage } from '@langchain/textsplitters';
import { LocalCodeVectorStore, type CodeChunkMetadata } from './vectorStore.js';
import { DEFAULT_DOCS_URL, loadWebDocsChunks } from './webLoader.js';

const EXCLUDED_DIRS = new Set([
  '.git',
  '.gradle',
  'build',
  'node_modules',
  'quarkus-app',
  'reports',
  'rag-index',
  'test-results',
  'allure-results',
]);

const SENSITIVE_FILE_PATTERNS = [/^\.env/i, /\.pem$/i, /\.key$/i, /\.jks$/i, /\.p12$/i, /secret/i];

const EXT_TO_LANG: Record<string, SupportedTextSplitterLanguage> = {
  '.ts': 'js',
  '.tsx': 'js',
  '.js': 'js',
  '.kt': 'java',
  '.java': 'java',
  '.md': 'markdown',
};

const ALLOWED_EXTENSIONS = new Set([...Object.keys(EXT_TO_LANG), '.yaml', '.yml', '.json', '.sql']);

export interface IndexOptions {
  repoRoot: string;
  indexPath: string;
  includeDirs?: string[];
  includeWeb?: boolean;
  webDocsUrl?: string;
  maxWebPages?: number;
  maxFileBytes?: number;
}

function classifyLayer(relPath: string): CodeChunkMetadata['layer'] {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/test/') || norm.includes('/tests/') || norm.endsWith('.spec.ts') || norm.includes('ob-e2e')) {
    return 'test';
  }
  if (norm.includes('openapi') || norm.includes('contracts') || norm.includes('pacts')) {
    return 'contract';
  }
  if (norm.endsWith('.md')) return 'docs';
  if (norm.endsWith('.yaml') || norm.endsWith('.yml') || norm.endsWith('.json')) return 'config';
  return 'source';
}

function detectService(relPath: string): string {
  const parts = relPath.replace(/\\/g, '/').split('/');
  return parts.find((p) => p.startsWith('openbank-') || p === 'ob-e2e' || p === 'ob-ai') ?? 'repo-root';
}

function collectAllowedFile(filePath: string, maxFileBytes: number, out: string[]): void {
  const name = path.basename(filePath);
  if (SENSITIVE_FILE_PATTERNS.some((re) => re.test(name))) return;
  const ext = path.extname(name).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return;
  const stat = fs.statSync(filePath);
  if (stat.size > maxFileBytes || stat.size === 0) return;
  out.push(filePath);
}

function walkFiles(targetPath: string, maxFileBytes: number, out: string[]): void {
  if (!fs.existsSync(targetPath)) return;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    collectAllowedFile(targetPath, maxFileBytes, out);
    return;
  }
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, maxFileBytes, out);
    } else {
      collectAllowedFile(fullPath, maxFileBytes, out);
    }
  }
}

export async function buildCodebaseIndex(
  options: IndexOptions,
): Promise<{ filesIndexed: number; webPagesIndexed: number; chunksStored: number }> {
  const maxFileBytes = options.maxFileBytes ?? 250 * 1024;
  const roots = options.includeDirs?.length
    ? options.includeDirs.map((d) => path.resolve(options.repoRoot, d))
    : [options.repoRoot];

  const filePaths: string[] = [];
  for (const r of roots) {
    walkFiles(r, maxFileBytes, filePaths);
  }

  const allChunks: Document<CodeChunkMetadata>[] = [];
  for (const fullPath of filePaths) {
    const relPath = path.relative(options.repoRoot, fullPath).replace(/\\/g, '/');
    const ext = path.extname(fullPath).toLowerCase();
    const content = fs.readFileSync(fullPath, 'utf8');
    const metadata: CodeChunkMetadata = {
      source: relPath,
      service: detectService(relPath),
      layer: classifyLayer(relPath),
      ext,
    };

    const lang = EXT_TO_LANG[ext];
    const splitter = lang
      ? RecursiveCharacterTextSplitter.fromLanguage(lang, { chunkSize: 1200, chunkOverlap: 180 })
      : new RecursiveCharacterTextSplitter({ chunkSize: 1000, chunkOverlap: 150 });

    const sqlTables =
      ext === '.sql'
        ? [
            ...content.matchAll(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([a-zA-Z0-9_."]+)/gi),
          ].map((m) => m[1])
        : [];
    const tableTag = sqlTables.length > 0 ? ` | Tables: ${[...new Set(sqlTables)].join(', ')}` : '';
    const contextHeader = `[Service: ${metadata.service} | File: ${relPath}${tableTag}]\n`;

    const docs = await splitter.createDocuments([content], [metadata]);
    docs.forEach((doc, idx) => {
      doc.pageContent = `${contextHeader}${doc.pageContent}`;
      doc.metadata = { ...metadata, chunkIndex: idx };
    });
    allChunks.push(...(docs as Document<CodeChunkMetadata>[]));
  }

  let webPagesIndexed = 0;
  if (options.includeWeb !== false) {
    const webResult = await loadWebDocsChunks(
      options.webDocsUrl || DEFAULT_DOCS_URL,
      options.maxWebPages ?? 15,
    );
    webPagesIndexed = webResult.pagesLoaded;
    allChunks.push(...webResult.chunks);
  }

  const store = new LocalCodeVectorStore();
  await store.addDocuments(allChunks);
  store.save(options.indexPath);

  return {
    filesIndexed: filePaths.length,
    webPagesIndexed,
    chunksStored: store.size,
  };
}
