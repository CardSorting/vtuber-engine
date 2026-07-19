// AudioWorklet processor — runs in the worklet thread, not the main thread.
// We declare the three AudioWorklet-scope globals here so this file compiles
// cleanly under the app tsconfig (DOM lib) without requiring a separate
// tsconfig with "lib": ["WebWorker"], which strips DOM types from the project.
declare const currentTime: number;
declare function registerProcessor(
  name: string,
  processorCtor: new (options?: AudioWorkletNodeOptions) => AudioWorkletProcessor
): void;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>
  ): boolean;
}

class LipSyncProcessor extends AudioWorkletProcessor {
  private envelope = 0.0;
  private lastRms = 0.0;

  process(inputs: Float32Array[][], _outputs: Float32Array[][]): boolean {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channelData = input[0];
    if (!channelData || channelData.length === 0) return true;

    const len = channelData.length;
    let sumSq = 0.0;
    let peak = 0.0;

    for (let i = 0; i < len; i++) {
      const sample = channelData[i];
      const absVal = Math.abs(sample);
      sumSq += sample * sample;
      if (absVal > peak) {
        peak = absVal;
      }
    }

    const rms = Math.sqrt(sumSq / len);

    // Running envelope tracker (leaky integrator)
    const decay = 0.94;
    this.envelope = Math.max(peak, this.envelope * decay);

    // Onset strength: change in RMS value
    const deltaRms = Math.max(0.0, rms - this.lastRms);
    const onsetStrength = deltaRms * 12.0;
    this.lastRms = rms;

    this.port.postMessage({
      rms,
      peak,
      envelope: this.envelope,
      onsetStrength,
      timestamp: currentTime * 1000.0
    });

    return true;
  }
}

registerProcessor("lipsync-processor", LipSyncProcessor);
