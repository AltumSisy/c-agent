import { randomUUID } from "node:crypto";
import type { ConversationRecord, ManagerSession } from "./types";
import { type GlobalConfig } from "../config";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { ModelRuntime, SessionManager } from "@earendil-works/pi-coding-agent";
import type { ConversationRepository } from "./repository";
import { createRuntime } from "./runtime";
import { EventChannel } from "./channel";
import type { ConversationSnapshot, RuntimeStatus } from "@shared/types";
import { isImagePart, isTextContent, isTextPart } from "./helper";
import { existsSync } from "node:fs";
import type { ThinkingLevel } from "@earendil-works/pi-ai";


export class ConversationService {
  private globalConfig: GlobalConfig;
  private conversationRepository: ConversationRepository;
  private modelRuntime: ModelRuntime;
  private readonly channels = new Map<string, EventChannel>();
  private readonly managerSessions = new Map<String, ManagerSession>();
  constructor(
    globalConfig: GlobalConfig,
    conversationRepository: ConversationRepository,
    modelRuntime: ModelRuntime,
  ) {
    this.globalConfig = globalConfig;
    this.conversationRepository = conversationRepository;
    this.modelRuntime = modelRuntime;
  }

  public async createConversation() {
    const conversationId = randomUUID();
    const workspaceDir = join(this.globalConfig.workspacesDir, conversationId);
    await mkdir(workspaceDir, { recursive: true });

    const sessionManager = SessionManager.create(
      workspaceDir,
      this.globalConfig.sessionsDir,
      {
        id: conversationId,
      },
    );
    const record: ConversationRecord = {
      id: conversationId,
      title: "new conversation",
      workspaceDir,
      sessionId: sessionManager.getSessionId(),
      sessionFile: sessionManager.getSessionFile()!,
      createdAt: new Date(),
      updateAt: new Date(),
    };
    await this.conversationRepository.save(record);
    return this.createManagerSession(record, sessionManager);
  }

  public async send(conversationId: string, userInput: string) {
    const cleanedUserInput = userInput.trim();
    if (!cleanedUserInput || cleanedUserInput.length == 0) throw new Error(`用户输入为空`);
    const managerSession = await this.ensureManagerSession(conversationId);
    managerSession.runtime.session.prompt(cleanedUserInput);

  }
  public async snapshot(conversationId: string): Promise<ConversationSnapshot> {
    const record = await this.conversationRepository.get(conversationId);
    if (!record) throw new Error(`${conversationId}有误，在本地找不到真实的记录`);

    const managerSession = await this.ensureManagerSession(conversationId);
    const summary = await this.getSummary(record, managerSession.status);
    const session = managerSession.runtime.session;
    const channel = managerSession.channel;
    return {
      conversation: summary,
      messageList: [],
      model: { provider: session.agent.state.model.provider, id: session.agent.state.model.id },
      thinkingLevel: session.agent.state.thinkingLevel,
      availableThinkingLevels: session.getAvailableThinkingLevels() as ThinkingLevel[],
      status: managerSession.status,
      error: managerSession.error,
      stream: { id: channel.streamId, lastEventId: channel.lastId },
      diagnostics: managerSession.diagnostics
    }
  }

  private async getSummary(record: ConversationRecord, status: RuntimeStatus) {
    return {
      id: record.id,
      title: record.title,
      createdAt: new Date(record.createdAt).toISOString(),
      updatedAt: new Date(record.updateAt).toISOString(),
      workspaceDir: record.workspaceDir,
      //parentId?: string;
      status: status
    }
  }
  private async createManagerSession(record: ConversationRecord, sessionManager: SessionManager) {
    const runtime = await createRuntime({
      conversationRecord: record,
      modelRuntime: this.modelRuntime,
      runtimesSessionManager: sessionManager
    });

    const managerSession: ManagerSession = {
      id: record.id,
      runtime,
      channel: this.getEventChannel(record.id),
      status: runtime.session.isStreaming ? "running" : "ready",
      diagnostics: runtime.diagnostics.map((itme) => itme.message),
    };
    this.bind(managerSession);
    this.managerSessions.set(record.id, managerSession);
    return managerSession;
  }

  public getEventChannel(conversationId: string) {
    let channel = this.channels.get(conversationId);
    if (!channel) {
      channel = new EventChannel();
      this.channels.set(conversationId, channel);
    }
    return channel;
  }

  private bind(managerSession: ManagerSession) {
    managerSession.runtime.session.subscribe((event) => {
      const channel = managerSession.channel;
      switch (event.type) {
        case "agent_start": {
          this.setStatus(managerSession, "running");
          break;
        }

        case "message_start": {
          const message = event.message;
          switch (message.role) {
            case "assistant": {
              managerSession.streamMessageId = randomUUID();
              managerSession.streamThinkingId = undefined;
              channel.publish("message.started", {
                id: managerSession.streamMessageId
              });
              break;
            }
            case "user": {
              const contents = isTextContent(message);
              const text = contents.filter(isTextPart).map(part => {
                return [{
                  type: part.type,
                  text: part.text
                }]
              })
              const images = contents.filter(isImagePart).map(part => {
                return [{
                  type: part.type,
                  data: part.data,
                  mimeType: part.mimeType
                }]
              })
              channel.publish("message.added", {
                id: randomUUID(),
                role: message.role,
                text: text,
                image: images
              });
              break;
            }
          }
          break;
        }
        case "message_update": {
          const assistantMessageEvent = event.assistantMessageEvent
          switch (assistantMessageEvent.type) {
            case "text_delta": {
              channel.publish("message.delta", {
                id: managerSession.streamMessageId,
                delta: assistantMessageEvent.delta
              }); break;
            }
            case "thinking_start": {
              managerSession.streamThinkingId = randomUUID();
              channel.publish("thinking.started", {
                id: managerSession.streamThinkingId
              }); break;
            }
            case "thinking_delta": {
              channel.publish("thinking.delta", {
                id: managerSession.streamThinkingId,
                delta: assistantMessageEvent.delta
              }); break;
            }
          }
          break;
        }
        case "tool_execution_start": {
          channel.publish("tool.started", {
            id: event.toolCallId,
            toolName: event.toolName,
            args: event.args
          }); break;
        }
        case "tool_execution_update": {
          channel.publish("tool.updated", {
            id: event.toolCallId,
            toolName: event.toolName,
            args: event.args,
            partialResult: event.partialResult
          }); break;
        }
        case "tool_execution_end": {
          channel.publish("tool.completed", {
            id: event.toolCallId,
            toolName: event.toolName,
            result: event.result,
            isError: event.isError
          }); break;
        }
        case "agent_settled": {
          managerSession.streamMessageId = undefined;
          managerSession.streamThinkingId = undefined;
          this.setStatus(managerSession, "ready");
          channel.publish("runtime.settled", {});
          break;
        }
        default: break;
      }
    });
  }


  private async ensureManagerSession(conversationId: string) {
    let managerSession = this.managerSessions.get(conversationId)
    if (managerSession) return managerSession;
    const record = await this.conversationRepository.get(conversationId);
    if (!record) throw new Error(`${conversationId}有误，在本地找不到真实的记录`);
    const sessionFile = record.sessionFile;
    const sessionDir = this.globalConfig.sessionsDir;
    let sessionManager: SessionManager;
    if (existsSync(sessionFile)) {
      sessionManager = SessionManager.open(sessionFile, sessionDir, record.workspaceDir)
    } else {
      sessionManager = SessionManager.create(record.workspaceDir, sessionDir, { id: conversationId })
    }
    return this.createManagerSession(record, sessionManager);

  }
  private setStatus(managerSession: ManagerSession, status: RuntimeStatus) {
    managerSession.status = status;
    if (status != "error") managerSession.error = undefined;
    managerSession.channel.publish("runtime.status", { status });
  }
}
