import type { AnimationTransport } from "./AnimationTransport";
import type { AnimationBusMessage, AnimationBusPayload } from "../animation/AnimationTypes";

export class FallbackAnimationTransport implements AnimationTransport {
  private listeners: Set<(message: AnimationBusMessage) => void> = new Set();
  private nextSequence = 0;
  private sourceId: string;
  private lastReceivedSequences: Map<string, number> = new Map();

  constructor() {
    this.sourceId = Math.random().toString(36).substring(2, 10);
    if (typeof window !== "undefined") {
      window.addEventListener("storage", this.handleStorageEvent);
    }
  }

  public publish(payload: AnimationBusPayload) {
    if (typeof window === "undefined") return;

    const message: AnimationBusMessage = {
      version: 1,
      sequence: this.nextSequence++,
      issuedAt: Date.now(),
      sourceId: this.sourceId,
      seed: Math.random(),
      payload
    };

    try {
      localStorage.setItem("gemma_rig_sync_bus", JSON.stringify(message));
    } catch (e) {
      console.error("FallbackAnimationTransport: LocalStorage write blocked", e);
    }
  }

  public subscribe(listener: (message: AnimationBusMessage) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public close() {
    this.listeners.clear();
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this.handleStorageEvent);
    }
  }

  private handleStorageEvent = (e: StorageEvent) => {
    if (e.key !== "gemma_rig_sync_bus" || !e.newValue) return;

    try {
      const msg = JSON.parse(e.newValue) as AnimationBusMessage;
      if (!msg || msg.version !== 1 || !msg.payload) return;

      // Deduplication: ignore self-published storage events (some browsers fire storage on same window)
      if (msg.sourceId === this.sourceId) return;

      const lastSeq = this.lastReceivedSequences.get(msg.sourceId) ?? -1;
      if (msg.sequence <= lastSeq) return;

      // Ignore packets older than 10 seconds
      if (Date.now() - msg.issuedAt > 10000) return;

      this.lastReceivedSequences.set(msg.sourceId, msg.sequence);

      for (const listener of this.listeners) {
        listener(msg);
      }
    } catch (err) {
      console.error("FallbackAnimationTransport: Failed to parse storage event", err);
    }
  };
}
