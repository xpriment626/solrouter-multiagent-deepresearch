import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { solanaIntelAgent } from '../agents/solana-intel-agent';
import { emitTrace } from '../trace-bus';

const SPECIALIST_ID = 'solana-intelligence';
const SPECIALIST_NAME = 'Solana Intelligence';

export const dispatchSolanaIntel = createTool({
  id: 'dispatch_solana_intel',
  description:
    'Dispatch one or more Solana-specific research sub-questions to the Solana Intelligence specialist (Kimi K2.6 + SolRouter). ' +
    'Use for: Solana hackathon project discovery (Colosseum), on-chain token/wallet/swap data, Jupiter quotes, ' +
    'trending Solana tokens, and any question that benefits from SolRouter\'s curated archives. ' +
    'All sub-questions run in parallel. Call ONCE per dispatch round with all relevant sub-questions batched.',
  inputSchema: z.object({
    sub_questions: z
      .array(z.string().min(8))
      .min(1)
      .max(6)
      .describe(
        'Self-contained Solana-specific research sub-questions, each answerable independently.',
      ),
  }),
  outputSchema: z.object({
    results: z.array(
      z.object({
        question: z.string(),
        answer: z.string(),
        toolCalls: z.array(z.unknown()).optional(),
        durationMs: z.number(),
        error: z.string().optional(),
      }),
    ),
  }),
  execute: async ({ sub_questions }) => {
    console.log(
      `\n[${SPECIALIST_ID}] dispatching ${sub_questions.length} sub-question(s):`,
    );
    sub_questions.forEach((q: string, i: number) => {
      const preview = q.length > 140 ? q.slice(0, 140) + '...' : q;
      console.log(`  ${i + 1}. ${preview}`);
    });
    emitTrace({
      type: 'agent_dispatch',
      specialist: SPECIALIST_ID,
      specialistName: SPECIALIST_NAME,
      subQuestions: sub_questions,
      at: Date.now(),
    });

    const results = await Promise.all(
      sub_questions.map(async (question: string, i: number) => {
        const started = Date.now();
        try {
          const r = await solanaIntelAgent.generate(question, {
            maxSteps: 4,
            modelSettings: { maxOutputTokens: 8000 },
          });
          const durationMs = Date.now() - started;
          console.log(
            `[${SPECIALIST_ID}] ${i + 1}/${sub_questions.length} done in ${(durationMs / 1000).toFixed(1)}s`,
          );
          emitTrace({
            type: 'agent_progress',
            specialist: SPECIALIST_ID,
            specialistName: SPECIALIST_NAME,
            index: i,
            total: sub_questions.length,
            question,
            durationMs,
            answerPreview: r.text.slice(0, 300),
            toolCallCount: r.toolCalls?.length ?? 0,
            at: Date.now(),
          });
          return {
            question,
            answer: r.text,
            toolCalls: r.toolCalls,
            durationMs,
          };
        } catch (err) {
          const durationMs = Date.now() - started;
          const message = err instanceof Error ? err.message : String(err);
          console.log(
            `[${SPECIALIST_ID}] ${i + 1}/${sub_questions.length} FAILED in ${(durationMs / 1000).toFixed(1)}s: ${message}`,
          );
          emitTrace({
            type: 'agent_failed',
            specialist: SPECIALIST_ID,
            specialistName: SPECIALIST_NAME,
            index: i,
            total: sub_questions.length,
            question,
            durationMs,
            error: message,
            at: Date.now(),
          });
          return {
            question,
            answer: '',
            durationMs,
            error: message,
          };
        }
      }),
    );
    return { results };
  },
});
