import { randomUUID } from "node:crypto";
import { type EventType, type StreamEvent } from "../../shared/types";

type Listener = (event: StreamEvent) => void;
export class EventChannel {
  private listeners: Set<Listener> = new Set();
  private events: StreamEvent[] = [];
  private sequenceId: number = 1;
  public readonly streamId: string = randomUUID();
  public subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public publish(eventType: EventType, payload: unknown) {
    const event: StreamEvent = {
      id: this.sequenceId,
      streamId: this.streamId,
      type: eventType,
      payload,
    };
    this.sequenceId++;
    this.events.push(event);
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        this.listeners.delete(listener);
      }
    }
  }

  public replay(after: number) {
    return {
      events: this.events.filter((event) => event.id > after),
    };
  }

  get lastId() {
    return this.sequenceId - 1;
  }
}
