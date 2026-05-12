import { EventEmitter } from 'node:events';

export type AgentTraceEvent =
  | {
      type: 'agent_dispatch';
      specialist: string;
      specialistName: string;
      subQuestions: string[];
      at: number;
    }
  | {
      type: 'agent_progress';
      specialist: string;
      specialistName: string;
      index: number;
      total: number;
      question: string;
      durationMs: number;
      answerPreview: string;
      toolCallCount: number;
      at: number;
    }
  | {
      type: 'agent_failed';
      specialist: string;
      specialistName: string;
      index: number;
      total: number;
      question: string;
      durationMs: number;
      error: string;
      at: number;
    };

export const traceBus = new EventEmitter();

export function emitTrace(event: AgentTraceEvent): void {
  traceBus.emit('trace', event);
}
