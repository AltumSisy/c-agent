import type { AgentSessionRuntime } from "@earendil-works/pi-coding-agent";
import type { EventChannel } from "./channel";
import type { RuntimeStatus } from "@shared/types";

export interface ConversationRecord {
  id: string;
  title: string;
  workspaceDir: string;
  sessionId: string;
  sessionFile: string;
  createdAt: Date;
  updateAt: Date;
}

export interface ManagerSession {
  id: string;
  runtime: AgentSessionRuntime;
  channel: EventChannel;
  unsubscribe?: () => void;
  status: RuntimeStatus;
  error?: string;
  streamMessageId?: string;
  streamThinkingId?: string;
  diagnostics: string[];
}
