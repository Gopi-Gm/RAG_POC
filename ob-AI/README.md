# ob-AI — OpenBank Project RAG Assistant & Test Triage

`ob-AI` is a LangChain-based Retrieval-Augmented Generation (RAG) assistant and Playwright failure-triage CLI for the `open-bank-oss` repository. It indexes the codebase, OpenAPI contracts, Flyway SQL migrations, project documentation, `open-bank.tech` web docs, and `ob-e2e` tests into a local hybrid vector store so you can ask project questions and diagnose E2E failures with source citations, confidence scores, and timing metrics.

---

## Tools & Technologies Used

| Category | Technology / Tool | Purpose |
| :--- | :--- | :--- |
| **Runtime & Language** | Node.js, TypeScript (`^5.8.2`), `tsx` (`^4.19.3`) | ESM TypeScript execution (`ES2022` / `Node16`) without a separate build step |
| **RAG & Orchestration** | `@langchain/core` (`^0.3.42`), `@langchain/openai` (`^0.4.4`) | Prompt templates, `RunnableSequence`, `ChatOpenAI`, and `asLangChainTool()` |
| **Chunking** | `@langchain/textsplitters` (`^0.1.0`) | Language-aware splitting (`js`, `java`, `markdown`, generic text) |
| **LLM Provider** | OpenRouter (`https://openrouter.ai/api/v1`) or OpenAI | Default free model: `nvidia/nemotron-3-ultra-550b-a55b:free` (or `gpt-4o-mini` on OpenAI) |
| **Embeddings & Search** | `LocalHashEmbeddings` (256-dim FNV-1a) / `OpenAIEmbeddings` | Zero-cost offline embeddings + hybrid Cosine & BM25/IDF Reciprocal Rank Fusion (RRF) |
| **Validation & Config** | `zod` (`^3.24.2`), `dotenv` (`^16.4.7`) | LangChain tool schema validation and `.env` loading |
| **Testing** | `node:test`, `node:assert/strict` | Built-in Node test runner for internal `ob-AI` smoke tests |

---

## How It Was Created (Architecture & Pipeline)

1. **Codebase & Web Discovery ([`rag/cli.ts`](rag/cli.ts), [`rag/indexer.ts`](rag/indexer.ts), [`rag/webLoader.ts`](rag/webLoader.ts))**
   - Auto-discovers `CLAUDE.md`, `ARCHITECTURE.md`, `README.md`, `docs/`, `openbank-contracts/`, `ob-e2e/`, and `src/main` (or `src`) across all `openbank-*` microservices and UIs (including Flyway `.sql` migrations).
   - Crawls up to 15 same-origin HTML pages from `https://open-bank.tech/index.html` (skippable with `--no-web`).
   - Excludes sensitive files (`.env*`, `.pem`, `.key`, `.jks`, `.p12`, `*secret*`) and build/vendor folders (`node_modules`, `build`, `.git`, etc.).
   - Splits files into ~1000–1200 character overlapping chunks with `[Service: ... | File: ...]` headers and `Tables:` tags for `.sql` files.

2. **Hybrid Vector Store ([`rag/vectorStore.ts`](rag/vectorStore.ts))**
   - Stores chunks, metadata (`service`, `layer`, `ext`, `chunkIndex`), and embeddings in `rag-index/index.json`.
   - Uses `LocalHashEmbeddings` automatically when `OPENAI_BASE_URL` points to OpenRouter (or when `RAG_EMBEDDINGS_PROVIDER=local` / no key is set).
   - Expands domain query terms (`db`/`table`, `customer`, `auth`/`login`), scores candidates using **Reciprocal Rank Fusion (RRF)** over cosine vector similarity + BM25/IDF keyword matching, boosts `.sql` for DB queries and overview docs for architecture queries, and caps at 2 chunks per source for diversity.

3. **RAG Answer Chain & Metrics ([`rag/ragChain.ts`](rag/ragChain.ts))**
   - Retrieves the top 8 chunks plus adjacent neighbor chunks (up to 10,000 characters) and sends them to `ChatOpenAI` (or returns local keyword excerpts if no API key is set).
   - Tracks and returns `retrievalMs`, `llmMs`, `totalMs`, `topConfidencePct`, `avgConfidencePct`, and per-source confidence percentages.

4. **Playwright Failure Triage ([`rag/triageJunit.ts`](rag/triageJunit.ts))**
   - Parses failed `<testcase>` entries from `../ob-e2e/reports/results.xml` (configurable via `JUNIT_REPORT_PATH`) and uses `triageTestFailure()` to pinpoint the likely root-cause layer (UI, BFF, microservice, config, or test).

---

## Setup

1. Install dependencies (if not already installed):
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env` and configure your provider:
   - **OpenRouter (free models supported):**
     ```env
     OPENAI_API_KEY=sk-or-v1-...
     OPENAI_BASE_URL=https://openrouter.ai/api/v1
     RAG_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
     RAG_EMBEDDINGS_PROVIDER=local
     ```
   - **OpenAI:** Set `OPENAI_API_KEY=sk-...`, leave `OPENAI_BASE_URL` empty, and set `RAG_MODEL=gpt-4o-mini`.
   - **Offline / No key:** Leave `OPENAI_API_KEY` empty to run in local retrieval mode (returns matching file paths and excerpts).

---

## Commands

- **Build / refresh the RAG index** (run after pulling or modifying code/docs):
  ```powershell
  npm run rag:index
  ```
  Pass `--no-web` to skip crawling `open-bank.tech`, or pass specific folders to index only those:
  ```powershell
  npm run rag:index -- --no-web openbank-admin-ui/src openbank-account-service/src/main
  ```

- **Ask a single question:**
  ```powershell
  npm run rag:query -- "How does accounts page display data from backend?"
  ```

- **Interactive Q&A chat:**
  ```powershell
  npm run rag:chat
  ```

- **Triage Playwright JUnit failures:**
  ```powershell
  npm run rag:triage
  ```

- **Typecheck & internal smoke tests:**
  ```powershell
  npm run typecheck
  npm test
  ```
