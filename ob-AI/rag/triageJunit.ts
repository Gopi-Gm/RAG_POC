import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { OpenBankRagAssistant } from './ragChain.js';

dotenv.config();

interface FailedTestCase {
  name: string;
  message: string;
}

function parseJunitFailures(xml: string): FailedTestCase[] {
  const failures: FailedTestCase[] = [];
  const caseRegex = /<testcase\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/testcase>/g;
  let match: RegExpExecArray | null;
  while ((match = caseRegex.exec(xml)) !== null) {
    const [, name, body] = match;
    const failureMatch = /<(?:failure|error)\b[^>]*message="([^"]*)"[^>]*>([\s\S]*?)<\/(?:failure|error)>/.exec(body);
    if (failureMatch) {
      failures.push({
        name,
        message: `${failureMatch[1]} ${failureMatch[2].slice(0, 300)}`.trim(),
      });
    }
  }
  return failures;
}

async function main() {
  const junitPath = path.resolve(process.cwd(), process.env.JUNIT_REPORT_PATH || '../ob-e2e/reports/results.xml');
  const indexPath = path.resolve(process.cwd(), process.env.RAG_INDEX_PATH || './rag-index/index.json');

  if (!fs.existsSync(junitPath)) {
    console.log(`No JUnit report found at ${junitPath}`);
    return;
  }

  const xml = fs.readFileSync(junitPath, 'utf8');
  const failures = parseJunitFailures(xml);
  if (failures.length === 0) {
    console.log('No failing tests found in JUnit report.');
    return;
  }

  const assistant = new OpenBankRagAssistant(indexPath);
  for (const failure of failures) {
    const triage = await assistant.triageTestFailure(failure.name, failure.message);
    console.log(`\n[Triage] ${failure.name}`);
    console.log(triage.answer);
    console.log(`Sources: ${triage.sources.join(', ')}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
