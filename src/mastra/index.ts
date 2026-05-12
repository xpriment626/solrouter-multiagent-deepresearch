import { Mastra } from '@mastra/core';
import { solanaResearchOrchestrator } from './agents/solana-research-orchestrator';
import { solanaIntelAgent } from './agents/solana-intel-agent';
import { webResearchAgent } from './agents/web-research-agent';
import { repoIntelAgent } from './agents/repo-intel-agent';

export const mastra = new Mastra({
  agents: {
    solanaResearchOrchestrator,
    solanaIntelAgent,
    webResearchAgent,
    repoIntelAgent,
  },
});
