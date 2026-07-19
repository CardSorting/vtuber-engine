import type { AnimationTransport } from "./AnimationTransport";
import type { AnimationBusMessage, AnimationBusPayload } from "../animation/AnimationTypes";

export class BroadcastChannelTransport implements AnimationTransport {
  private channel: BroadcastChannel | null = null;
  private listeners: Set<(message: AnimationBusMessage) => void> = new Set();
  
  // Track sequence numbers and source IDs for message ordering and deduplication
  private nextSequence = 0;
  private sourceId: string;
  private lastReceivedSequences: Map<string, number> = new Map();

  constructor() {
    this.sourceId = Math.random().toString(36).substring(2, 10);
    if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel("gemma_vtuber_sync");
      this.channel.onmessage = this.handleMessage;
    }
  }

  public publish(payload: AnimationBusPayload) {
    if (!this.channel) return;

    const message: AnimationBusMessage = {
      version: 1,
      sequence: this.nextSequence++,
      issuedAt: Date.now(),
      sourceId: this.sourceId,
      seed: Math.random(),
      payload
    };

    try {
      this.channel.postMessage(message);
    } catch (e) {
      console.error("BroadcastChannelTransport: Failed to post message", e);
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
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  private handleMessage = (event: MessageEvent) => {
    const msg = event.data as AnimationBusMessage;
    
    // Safety check message integrity
    if (!msg || msg.version !== 1 || !msg.payload) return;

    // Deduplication and ordering: check sequence numbers
    const lastSeq = this.lastReceivedSequences.get(msg.sourceId) ?? -1;
    
    // Ignore stale or out-of-order sequence frames
    if (msg.sequence <= lastSeq) {
      console.warn(`[TRANSPORT WARNING] Stale duplicate packet discarded: seq=${msg.sequence}, lastSeq=${lastSeq}`);
      return;
    }

    // Ignore commands issued more than 10 seconds ago (lag cleanup)
    if (Date.now() - msg.issuedAt > 10000) {
      console.warn(`[TRANSPORT WARNING] Out-of-date packet discarded (latency > 10s).`);
      return;
    }

    this.lastReceivedSequences.set(msg.sourceId, msg.sequence);

    // Call subscribers
    for (const listener of this.listeners) {
      try {
        listener(msg);
      } catch (err) {
        console.error("BroadcastChannelTransport: Subscriber error", err);
      }
    }
  };
}
