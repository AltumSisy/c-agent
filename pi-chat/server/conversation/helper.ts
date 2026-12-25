import type { ImageContent, TextContent, ThinkingContent, ToolCall, UserMessage } from "@earendil-works/pi-ai";
import type { SessionEntry, SessionMessageEntry } from "@earendil-works/pi-coding-agent";
import { MessageListItem, type ChatImage, type ChatMessage, type MessageListToolItem, type ThinkingBlock, type ToolRun } from '../../shared/types';
import { ConversationViewBuild } from './helper';


type ContentPart =
    | TextContent
    | ThinkingContent
    | ImageContent
    | ToolCall;


export function isTextContent(
    message: UserMessage
): (TextContent | ImageContent)[] {
    if (typeof message.content === "string")
        return [{
            type: "text",
            text: message.content
        }]
    else
        return message.content;

}


export function isImagePart(
    part: ContentPart
): part is ImageContent {
    return (
        part.type === "image"
    )
}

export function isTextPart(
    part: ContentPart
): part is TextContent {
    return (
        part.type === "text"
    )
}

export function isThinkingPart(
    part: ContentPart
): part is ThinkingContent {
    return part.type === "thinking";
}

export function isToolCall(
    part: ContentPart
): part is ToolCall {
    return part.type === "toolCall" && Boolean(part.id);
}

function normalizeContent(content: UserMessage["content"])
    : ContentPart[] {
    if (typeof content === "string") {
        return [
            {
                type: "text",
                text: content
            }
        ]
    } else return content;
}

function extractText(content: ContentPart[]): string {
    return content.filter(isTextPart)
        .map(p => p.text ? p.text : "").join("");
}

function extractImages(content: ContentPart[]): ChatImage[] {
    return content.filter(isImagePart)
        .map((part) => ({
            type: part.type,
            mimeType: part.mimeType,
            data: part.data
        }));
}

function extractThinking(content: ContentPart[]): string {
    return content.filter(isThinkingPart)
        .map(p => p.thinking ?? "").join("");
}


type SessionMessage = SessionMessageEntry["message"];
type ConversationMessge = Extract<SessionMessage, { role: "user" | "assistant" }>;

export class ConversationViewBuild {
    private readonly entries: SessionEntry[];
    private readonly messageList: MessageListItem[] = [];
    private readonly toolsByCallId = new Map<string, MessageListToolItem>();

    constructor(entries: SessionEntry[]) {
        this.entries = entries;
    }

    build() {
        for (const entry of this.entries) {
            this.processEntry(entry);
        }
    }

    private processEntry(entry: SessionEntry) {
        if (entry.type !== 'message') return;
        const message = entry.message;
        if (message.role === 'user') {
            this.addUserMessage(entry, message);
        }
        if (message.role === 'assistant') {
            this.addAssistantMessage(entry, message);
        }
        if (message.role === 'toolResult') {
            this.updateToolResult()
        }
    }
    private addUserMessage(
        entry: SessionMessageEntry,
        message: Extract<ConversationMessge, { role: "user" }>
    ) {

        const content = normalizeContent(message.content)
        const chatMessage: ChatMessage = {
            id: entry.id,
            role: message.role,
            text: extractText(content),
            images: extractImages(content)
        };
        this.messageList.push({
            kind: "message",
            id: entry.id,
            message: chatMessage
        });
    }

    private addAssistantMessage(
        entry: SessionMessageEntry,
        message: Extract<ConversationMessge, { role: "assistant" }>
    ) {
        const content = message.content;
        //thinking
        const thinkingText = extractThinking(content);
        if (thinkingText) {
            const thinkingMessage: ThinkingBlock = {
                id: entry.id + ":thinking",
                text: thinkingText,
                completed: true
            };
            this.messageList.push({
                kind: "thinking",
                id: thinkingMessage.id,
                thinking: thinkingMessage
            })
        }
        //assistant
        const assistantMessage: ChatMessage = {
            id: entry.id,
            role: message.role,
            text: extractText(content),
            images: extractImages(content),
            ...(message.errorMessage ? { error: message.errorMessage } : {})
        };
        this.messageList.push({
            kind: "message",
            id: entry.id,
            message: assistantMessage
        });

        //toolCall
        content.filter(isToolCall)
            .forEach(part => {
                const tool: ToolRun = {
                    id: part.id,
                    name: part.name,
                    args: part.arguments ?? {},
                    status: "running",
                };
                this.toolsByCallId.set(part.id, {
                    kind: "tool",
                    id: part.id,
                    tool
                })
            })
    }

    private updateToolResult(message: Extract<ConversationMessge, { role: "toolResult" }>) {

    }
}