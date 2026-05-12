import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

const ToolCallSchema = z.object({
  tool: z.string(),
  args: z.record(z.unknown()).optional(),
  result: z.unknown().optional(),
});

const SkillGraphSchema = z
  .object({
    nodesTraversed: z.array(z.string()).optional(),
    relevanceScore: z.number().optional(),
  })
  .passthrough();

const SolRouterReplySchema = z
  .object({
    success: z.boolean().optional(),
    reply: z.string(),
    toolCalls: z.array(ToolCallSchema).optional(),
    iterations: z.number().optional(),
    skillGraph: SkillGraphSchema.optional(),
    cost: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export const solrouterQuery = createTool({
  id: 'solrouter_query',
  description:
    "Send a single, focused research prompt to SolRouter's hosted Solana agent. " +
    'The agent has access to: token_price, trending_tokens, solana_balance, swap_quote (Jupiter), ' +
    'colosseum_search (5,400+ Solana hackathon projects with winners_only / accelerator_only filters), ' +
    'and colosseum_archives (Paradigm, a16z, Multicoin, PG essays, Solana protocol docs). ' +
    'Use this for Solana-native queries that benefit from those tools. ' +
    'Returns the synthesized reply plus the trace of tools SolRouter actually called.',
  inputSchema: z.object({
    prompt: z
      .string()
      .min(8)
      .describe(
        'A focused, well-scoped research prompt phrased to exercise SolRouter\'s Solana-native tools (Colosseum, on-chain, Jupiter).',
      ),
  }),
  outputSchema: z.object({
    reply: z.string(),
    toolCalls: z.array(ToolCallSchema).optional(),
    iterations: z.number().optional(),
    skillGraph: SkillGraphSchema.optional(),
    durationMs: z.number(),
  }),
  execute: async ({ prompt }) => {
    const apiKey = process.env.SOLROUTER_API_KEY;
    if (!apiKey) throw new Error('SOLROUTER_API_KEY is not set');
    const baseUrl =
      process.env.SOLROUTER_BASE_URL || 'https://api.solrouter.com';
    const model = process.env.SOLROUTER_AGENT_MODEL || 'gpt-oss:20b';

    const started = Date.now();
    const res = await fetch(`${baseUrl}/agent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ prompt, model, useTools: true }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `SolRouter /agent ${res.status} ${res.statusText}: ${text.slice(0, 400)}`,
      );
    }

    const data = await res.json();
    const parsed = SolRouterReplySchema.parse(data);
    return {
      reply: parsed.reply,
      toolCalls: parsed.toolCalls,
      iterations: parsed.iterations,
      skillGraph: parsed.skillGraph,
      durationMs: Date.now() - started,
    };
  },
});
