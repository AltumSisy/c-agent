import {
  createAgentSessionFromServices,
  createAgentSessionRuntime,
  createAgentSessionServices,
  getAgentDir,
  ModelRuntime,
  SessionManager,
  type CreateAgentSessionRuntimeFactory,
} from "@earendil-works/pi-coding-agent";
import type { ConversationRecord } from "./types";
import type { GlobalConfig } from "@server/config";

export interface RuntimeOptions {
  conversationRecord: ConversationRecord;
  globalConfig: GlobalConfig;
  modelRuntime: ModelRuntime;
}
export async function createRuntime(options: RuntimeOptions) {
  const { conversationRecord, globalConfig, modelRuntime } = options;
  const runtimesSessionManager = SessionManager.create(
    conversationRecord.workspaceDir,
    globalConfig.sessionsDir,
    { id: conversationRecord.id },
  );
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

  await createAgentSessionRuntime(factory, {
    cwd: conversationRecord.workspaceDir,
    agentDir: getAgentDir(),
    sessionManager: runtimesSessionManager,
  });
}
