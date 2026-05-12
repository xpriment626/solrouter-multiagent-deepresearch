import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { webResearchAgent } from '../agents/web-research-agent';
import { emitTrace } from '../trace-bus';

const SPECIALIST_ID = 'web-research';
const SPECIALIST_NAME = 'Web Research';

export const dispatchWebResearch = createTool({
  id: 'dispatch_web_research',
  description:
    'Dispatch one or more general web research sub-questions to the Web Research specialist (Kimi K2.6 + Exa). ' +
    'Use for: news, non-Solana protocols, off-chain context, recent events, broader market data, ' +
    'and any question that needs general web search rather than Solana-native tools. ' +
    'All sub-questions run in parallel. Call ONCE per dispatch round with all relevant sub-questions batched.',
  inputSchema: z.object({
    sub_questions: z
      .array(z.string().min(8))
      .min(1)
      .max(6)
      .describe(
        'Self-contained web research sub-questions, each answerable independently from public web sources.',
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
          const r = await webResearchAgent.generate(question, {
            maxSteps: 5,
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
