import type { ImageContent, TextContent, ThinkingContent, ToolCall, UserMessage } from "@earendil-works/pi-ai";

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



