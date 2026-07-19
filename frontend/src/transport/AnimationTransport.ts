import type { AnimationBusMessage, AnimationBusPayload } from "../animation/AnimationTypes";

export interface AnimationTransport {
  publish(payload: AnimationBusPayload): void;
  subscribe(listener: (message: AnimationBusMessage) => void): () => void;
  close(): void;
}
