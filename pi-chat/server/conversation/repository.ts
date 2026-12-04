import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import type { GlobalConfig } from "../config";
import { join } from "node:path";
import type { ConversationRecord } from "./types";

export class ConversationRepository {
  private readonly globalConfig: GlobalConfig;

  constructor(globalConfig: GlobalConfig) {
    this.globalConfig = globalConfig;
  }

  private recordPath(conversationId: string) {
    return join(this.globalConfig.recordsDir, `${conversationId}.json`);
  }
  async save(conversationRecord: ConversationRecord) {
    const recordPath = this.recordPath(conversationRecord.id);
    await mkdir(this.globalConfig.recordsDir, { recursive: true });
    await writeFile(recordPath, JSON.stringify(conversationRecord));
  }

  async get(conversationId: string): Promise<ConversationRecord | null> {
    const recordPath = this.recordPath(conversationId);
    try {
      const data = await readFile(recordPath, "utf-8");
      return JSON.parse(data) as ConversationRecord;
    } catch (error) {
      throw new Error(
        `读取 conversation record ${conversationId} at ${recordPath} 失败`,
        { cause: error },
      );
    }
  }
  async update(
    conversationId: string,
    updateConversationRecord: Partial<ConversationRecord>,
  ) {
    const existingConversationRecord = await this.get(conversationId);
    if (!existingConversationRecord) {
      throw new Error(`conversation ${conversationId} 获取不到`);
    }
    const mergeConversationRecord: ConversationRecord = {
      ...existingConversationRecord,
      ...updateConversationRecord,
      updateAt: new Date(),
    };
    await this.save(mergeConversationRecord);
  }

  async delete(conversationId: string) {
    const conversationRecordPath = this.recordPath(conversationId);
    await rm(conversationRecordPath, { force: true });
  }
}
