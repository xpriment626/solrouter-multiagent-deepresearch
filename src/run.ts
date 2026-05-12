import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { solanaResearchOrchestrator } from './mastra/agents/solana-research-orchestrator';
import { disconnectAll } from './mastra/mcp/clients';

function extractFinalMemo(fullText: string): string {
  const match = fullText.match(/(?<!#)# [^\n]{3,}/);
  if (!match) return fullText.trim() + '\n';
  return fullText.slice(match.index!).trim() + '\n';
}

const question = process.argv.slice(2).join(' ').trim();

if (!question) {
  console.error('Usage: bun run src/run.ts "<research question>"');
  process.exit(1);
}

for (const key of ['SOLROUTER_API_KEY', 'OPENROUTER_API_KEY'] as const) {
  if (!process.env[key]) {
    console.error(`Missing required env var: ${key}`);
    console.error('Copy .env.example to .env and fill in the values.');
    process.exit(1);
  }
}

const orchestratorModel =
  process.env.ORCHESTRATOR_MODEL || 'moonshotai/kimi-k2.6';
const specialistModel = process.env.SPECIALIST_MODEL || 'moonshotai/kimi-k2.6';
const solrouterAgentModel =
  process.env.SOLROUTER_AGENT_MODEL || 'gpt-oss:20b';

console.log('');
console.log(`Question:               ${question}`);
console.log(`Orchestrator model:     ${orchestratorModel}`);
console.log(`Specialist model:       ${specialistModel}`);
console.log(`SolRouter agent model:  ${solrouterAgentModel}`);

const startTime = Date.now();

try {
  const result = await solanaResearchOrchestrator.generate(question, {
    maxSteps: 12,
    modelSettings: { maxOutputTokens: 16000 },
  });

  const totalMs = Date.now() - startTime;
  const fullText = result.text;

  console.log('\n' + '='.repeat(72));
  console.log(fullText);
  console.log('='.repeat(72));
  console.log(`\nTotal wall time: ${(totalMs / 1000).toFixed(1)}s`);

  const finalMemo = extractFinalMemo(fullText);

  const thisDir = dirname(fileURLToPath(import.meta.url));
  const outDir = join(thisDir, '..', 'output');
  await mkdir(outDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const questionSlug = question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const outPath = join(outDir, `${timestamp}__${questionSlug}.md`);
  await writeFile(outPath, finalMemo);
  console.log(`Saved: ${outPath}`);
} finally {
  await disconnectAll();
}
