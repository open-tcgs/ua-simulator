import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ScenarioManager } from './scenario/scenarioManager';
import { registerAnalysisTools } from './tools/registerAnalysisTools';
import { registerScenarioTools } from './tools/registerScenarioTools';

export interface CreateEngineMcpServerOptions {
  rootDir?: string;
  name?: string;
  registerAnalysis?: typeof registerAnalysisTools;
  scenarioManager?: ScenarioManager;
}

export function createEngineMcpServer(options: CreateEngineMcpServerOptions = {}) {
  const scenarioManager =
    options.scenarioManager ?? new ScenarioManager({ rootDir: options.rootDir });

  const server = new McpServer({
    name: options.name ?? 'ua-engine-mcp',
    version: '0.1.0',
  });

  (options.registerAnalysis ?? registerAnalysisTools)(server, options.rootDir);
  registerScenarioTools(server, scenarioManager);

  return {
    server,
    scenarioManager,
  };
}
