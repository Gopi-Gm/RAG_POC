import { Document } from '@langchain/core/documents';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import type { CodeChunkMetadata } from './vectorStore.js';

export const DEFAULT_DOCS_URL = 'https://open-bank.tech/index.html';

function htmlToReadableText(html: string): { title: string; text: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(h[1-6]|p|li|tr|div|section|article|br)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text: cleaned };
}

function extractSameOriginLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const links = new Set<string>();
  const hrefRegex = /href=["']([^"'#]+)["']/gi;
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(html)) !== null) {
    try {
      const resolved = new URL(match[1], base);
      if (resolved.origin === base.origin && (resolved.pathname.endsWith('.html') || resolved.pathname === '/')) {
        resolved.hash = '';
        links.add(resolved.toString());
      }
    } catch {
      // Ignore malformed hrefs
    }
  }
  return [...links];
}

export async function loadWebDocsChunks(
  entryUrl = DEFAULT_DOCS_URL,
  maxPages = 15,
): Promise<{ pagesLoaded: number; chunks: Document<CodeChunkMetadata>[] }> {
  const visited = new Set<string>();
  const queue: string[] = [entryUrl];
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1200, chunkOverlap: 150 });
  const chunks: Document<CodeChunkMetadata>[] = [];

  while (queue.length > 0 && visited.size < maxPages) {
    const url = queue.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('text/plain')) continue;

      const html = await res.text();
      const { title, text } = htmlToReadableText(html);
      if (text.length < 40) continue;

      const header = title ? `# ${title}\nSource: ${url}\n\n` : `Source: ${url}\n\n`;
      const docs = await splitter.createDocuments(
        [header + text],
        [
          {
            source: url,
            service: 'open-bank-docs',
            layer: 'docs',
            ext: '.html',
          },
        ],
      );
      docs.forEach((doc, idx) => {
        doc.metadata = { ...doc.metadata, chunkIndex: idx };
      });
      chunks.push(...(docs as Document<CodeChunkMetadata>[]));

      for (const link of extractSameOriginLinks(html, url)) {
        if (!visited.has(link) && queue.length + visited.size < maxPages * 2) {
          queue.push(link);
        }
      }
    } catch {
      // Network or timeout error on a page; skip gracefully
    }
  }

  return { pagesLoaded: visited.size, chunks };
}
