import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildCodebaseIndex } from '../rag/indexer.js';
import { OpenBankRagAssistant } from '../rag/ragChain.js';

test('OpenBank LangChain RAG Assistant', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-ai-rag-'));
  const tempIndexPath = path.join(tempDir, 'index.json');
  const repoRoot = path.resolve(process.cwd(), '..');

  const result = await buildCodebaseIndex({
    repoRoot,
    indexPath: tempIndexPath,
    includeDirs: ['CLAUDE.md', 'ob-e2e/prompts', 'ob-e2e/docs', 'ob-e2e/pages'],
    includeWeb: false,
  });
  assert.ok(result.filesIndexed > 0);
  assert.ok(result.chunksStored > 0);

  t.after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  await t.test('retrieves relevant OpenBank docs and excludes secrets', async () => {
    const assistant = new OpenBankRagAssistant(tempIndexPath);
    const response = await assistant.ask('How does stubbed E2E authentication work in openbank-admin-ui?');

    assert.ok(response.sources.length > 0);
    assert.ok(response.sources.some((s) => s.includes('testplan.md')));
    assert.equal(
      response.sources.some((s) => s.includes('.env')),
      false,
    );
    assert.ok(response.metrics.chunksRetrieved > 0);
    assert.ok(response.metrics.topConfidencePct > 0);
    assert.ok(response.metrics.totalMs >= 0);
  });

  await t.test('supports metadata filtering by layer and LangChain tool invocation', async () => {
    const assistant = new OpenBankRagAssistant(tempIndexPath);
    const docs = await assistant.retrieve('LoginPage signInButton', 3, { layer: 'test' });

    assert.ok(docs.length > 0);
    assert.ok(docs.every((d) => d.metadata.layer === 'test'));

    const searchTool = assistant.asLangChainTool();
    const toolOutput = await searchTool.invoke({ query: 'TC-AUTH-01 unauthenticated route gate' });
    assert.ok(toolOutput.includes('testplan.md'));
  });

  await t.test('triages a simulated Playwright failure with source citations', async () => {
    const assistant = new OpenBankRagAssistant(tempIndexPath);
    const triage = await assistant.triageTestFailure(
      'TC-ERR-01 Undeployed Service 404 Unknown service',
      'Expected <DataUnavailable kind="not_deployed" /> but received HTTP 404 alert-error',
    );

    assert.ok(triage.sources.length > 0);
    assert.ok(triage.answer.length > 20);
  });
});
