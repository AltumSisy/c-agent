import {
  AgentSessionRuntime,
  createAgentSessionFromServices,
  createAgentSessionRuntime,
  createAgentSessionServices,
  getAgentDir,
  ModelRuntime,
  SessionManager,
  type CreateAgentSessionRuntimeFactory,
} from "@earendil-works/pi-coding-agent";
import type { ConversationRecord } from "./types";

export interface RuntimeOptions {
  conversationRecord: ConversationRecord;
  modelRuntime: ModelRuntime;
  runtimesSessionManager:SessionManager
}
export async function createRuntime(options: RuntimeOptions):Promise<AgentSessionRuntime> {
  const { conversationRecord, modelRuntime,runtimesSessionManager } = options;

  const factory: CreateAgentSessionRuntimeFactory = async ({
    cwd,
    agentDir,
    sessionManager,
  }) => {
    const agentSessionServices = await createAgentSessionServices({
      cwd,
      agentDir,
      modelRuntime,
      resourceLoaderOptions: {
        systemPromptOverride: () => {
          return "hi";
        },
      },
    });
    const agentSessionFromServices = await createAgentSessionFromServices({
      services: agentSessionServices,
      sessionManager: sessionManager,
    });
    return {
      ...agentSessionFromServices,
      services: agentSessionServices,
      diagnostics: agentSessionServices.diagnostics,
    };
  };

  return await createAgentSessionRuntime(factory, {
    cwd: conversationRecord.workspaceDir,
    agentDir: getAgentDir(),
    sessionManager: runtimesSessionManager,
  });
}
