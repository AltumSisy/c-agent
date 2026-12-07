import { ConversationService } from '@server/conversation/service';
import type { StreamEvent } from '@shared/types';
import { Hono } from 'hono';

export function createConversationRoutes(conversationService: ConversationService) {
    const conversationApp = new Hono();

    conversationApp.post('/', async (ctx) => {
        const managerSession = await conversationService.createConversation();
        const snapshot = conversationService.snapshot(managerSession.id);
        return ctx.json(snapshot);
    })

    conversationApp.get('/:id', async (ctx) => {
        const { id } = ctx.req.param();
        const snapshot = conversationService.snapshot(id)
        return ctx.json(snapshot);
    })

    conversationApp.post('/:conversationId/messages', async (ctx) => {
        const { conversationId } = ctx.req.param();
        const formDate = await ctx.req.formData();
        const input = formDate.get("text") as string;
        await conversationService.send(conversationId, input);
        return ctx.json({ accepted: true }, 202);
    })

    conversationApp.get('/:conversationId/stream', (ctx) => {
        const { conversationId } = ctx.req.param();
        const afterQuery = ctx.req.query("after") ?? "0";
        const channel = conversationService.getEventChannel(conversationId);
        const after = afterQuery === "lastest" ? channel.lastId : Number(afterQuery);
        const encoder = new TextEncoder();

        let heartbeat: ReturnType<typeof setInterval> | undefined;
        const body = new ReadableStream<Uint8Array>({
            start: (controller) => {
                const send = (event: StreamEvent) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
                };
                const { events } = channel.replay(after);
                for (const event of events) send(event);
                channel.subscribe(send);

                heartbeat = setInterval(() => {
                    controller.enqueue(encoder.encode(`: keeplive\n\n`));
                }, 15000);

            },
            cancel: () => { }
        });
        return new Response(body, {
            headers: {
                "Cache-Control": "no-cache, no-transform",
                "Content-Type": "text/event-stream",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no"
            }
        })
    })

    return conversationApp;
}
