import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { solanaResearchOrchestrator } from './mastra/agents/solana-research-orchestrator';
import { traceBus, type AgentTraceEvent } from './mastra/trace-bus';
import { disconnectAll } from './mastra/mcp/clients';

const PORT = Number(process.env.PORT) || 3001;
const thisDir = dirname(fileURLToPath(import.meta.url));
const publicDir = join(thisDir, '..', 'public');
const outputDir = join(thisDir, '..', 'output');

for (const key of ['SOLROUTER_API_KEY', 'OPENROUTER_API_KEY'] as const) {
  if (!process.env[key]) {
    console.error(`Missing required env var: ${key}`);
    console.error('Copy .env.example to .env and fill in the values.');
    process.exit(1);
  }
}

function extractFinalMemo(fullText: string): string {
  const match = fullText.match(/(?<!#)# [^\n]{3,}/);
  if (!match) return fullText.trim() + '\n';
  return fullText.slice(match.index!).trim() + '\n';
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const server = Bun.serve({
  port: PORT,
  idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const html = await readFile(join(publicDir, 'index.html'), 'utf-8');
      return new Response(html, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    if (req.method === 'POST' && url.pathname === '/api/research') {
      const body = (await req.json().catch(() => ({}))) as { question?: string };
      const question = String(body.question || '').trim();
      if (!question) {
        return new Response(JSON.stringify({ error: 'question required' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const encoder = new TextEncoder();

      const stream = new ReadableStream({
        async start(controller) {
          let closed = false;
          const send = (event: string, data: unknown) => {
            if (closed) return;
            try {
              const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
              controller.enqueue(encoder.encode(payload));
            } catch {
              closed = true;
            }
          };

          const traceListener = (event: AgentTraceEvent) => send('trace', event);
          traceBus.on('trace', traceListener);

          const started = Date.now();
          try {
            send('status', {
              state: 'starting',
              question,
              orchestratorModel:
                process.env.ORCHESTRATOR_MODEL || 'moonshotai/kimi-k2.6',
              specialistModel:
                process.env.SPECIALIST_MODEL || 'moonshotai/kimi-k2.6',
              solrouterAgentModel:
                process.env.SOLROUTER_AGENT_MODEL || 'gpt-oss:20b',
            });

            const result = await solanaResearchOrchestrator.generate(question, {
              maxSteps: 12,
              modelSettings: { maxOutputTokens: 16000 },
            });

            const totalMs = Date.now() - started;
            const fullText = result.text;
            const finalMemo = extractFinalMemo(fullText);

            await mkdir(outputDir, { recursive: true });
            const timestamp = new Date()
              .toISOString()
              .replace(/[:.]/g, '-');
            const outPath = join(
              outputDir,
              `${timestamp}__${slugify(question)}.md`,
            );
            await writeFile(outPath, finalMemo);

            send('done', { totalMs, fullText, finalMemo, savedTo: outPath });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error('[server] orchestrator error:', message);
            send('error', { message });
          } finally {
            traceBus.off('trace', traceListener);
            closed = true;
            try {
              controller.close();
            } catch {}
          }
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    return new Response('not found', { status: 404 });
  },
});

console.log(`SolRouter Research UI: http://localhost:${server.port}`);

async function shutdown() {
  console.log('\nshutting down…');
  try {
    await disconnectAll();
  } catch {}
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
