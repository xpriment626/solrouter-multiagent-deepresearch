import { MCPClient } from '@mastra/mcp';

const EXA_MCP_URL = process.env.EXA_MCP_URL || 'https://mcp.exa.ai/mcp';
const DEEPWIKI_MCP_URL =
  process.env.DEEPWIKI_MCP_URL || 'https://mcp.deepwiki.com/mcp';

export const exaMcp = new MCPClient({
  id: 'exa-mcp',
  servers: {
    exa: {
      url: new URL(EXA_MCP_URL),
      timeout: 60_000,
    },
  },
});

export const deepwikiMcp = new MCPClient({
  id: 'deepwiki-mcp',
  servers: {
    deepwiki: {
      url: new URL(DEEPWIKI_MCP_URL),
      timeout: 60_000,
    },
  },
});

export const exaTools = await exaMcp.listTools();
export const deepwikiTools = await deepwikiMcp.listTools();

export async function disconnectAll(): Promise<void> {
  await Promise.allSettled([exaMcp.disconnect(), deepwikiMcp.disconnect()]);
}
