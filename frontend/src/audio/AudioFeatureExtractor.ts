import type { AudioFeatureFrame } from "../animation/AnimationTypes";

const WORKLET_JS_STRING = `
class LipSyncProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.envelope = 0.0;
    this.lastRms = 0.0;
  }
  process(inputs) {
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
    const decay = 0.94;
    this.envelope = Math.max(peak, this.envelope * decay);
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
`;

export class AudioFeatureExtractor {
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private fallbackInterval: any = null;
  private lastRms = 0.0;
  private envelope = 0.0;
  
  private onFeaturesCallback: (features: AudioFeatureFrame) => void = () => {};

  constructor() {}

  /**
   * Starts capturing microphone and extracting features.
   */
  public async start(onFeatures: (features: AudioFeatureFrame) => void) {
    this.onFeaturesCallback = onFeatures;
    this.stop();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioCtx();
      
      this.sourceNode = this.audioContext.createMediaStreamSource(this.stream);

      // Attempt to load AudioWorklet
      try {
        const blob = new Blob([WORKLET_JS_STRING], { type: "application/javascript" });
        const blobUrl = URL.createObjectURL(blob);
        
        await this.audioContext.audioWorklet.addModule(blobUrl);
        URL.revokeObjectURL(blobUrl);

        this.workletNode = new AudioWorkletNode(this.audioContext, "lipsync-processor");
        this.workletNode.port.onmessage = (event) => {
          this.onFeaturesCallback(event.data);
        };

        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.audioContext.destination);
        console.log("AudioFeatureExtractor: AudioWorklet initialized successfully.");
        return;
      } catch (workletError) {
        console.warn("AudioFeatureExtractor: Failed to initialize AudioWorklet. Falling back to AnalyserNode.", workletError);
      }

      // Fallback: AnalyserNode processing
      this.startAnalyserFallback();

    } catch (e) {
      console.error("AudioFeatureExtractor: Microphone access denied or context creation failed.", e);
      throw e;
    }
  }

  private startAnalyserFallback() {
    if (!this.audioContext || !this.sourceNode) return;

    this.analyserNode = this.audioContext.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.sourceNode.connect(this.analyserNode);

    const bufferLength = this.analyserNode.frequencyBinCount;
    const dataArray = new Float32Array(bufferLength);

    this.lastRms = 0.0;
    this.envelope = 0.0;

    // Run fallback at ~100Hz (every 10ms)
    this.fallbackInterval = setInterval(() => {
      if (!this.analyserNode) return;
      this.analyserNode.getFloatTimeDomainData(dataArray);

      let sumSq = 0.0;
      let peak = 0.0;
      const len = dataArray.length;

      for (let i = 0; i < len; i++) {
        const sample = dataArray[i];
        const absVal = Math.abs(sample);
        sumSq += sample * sample;
        if (absVal > peak) {
          peak = absVal;
        }
      }

      const rms = Math.sqrt(sumSq / len);
      
      const decay = 0.94;
      this.envelope = Math.max(peak, this.envelope * decay);
      
      const deltaRms = Math.max(0.0, rms - this.lastRms);
      const onsetStrength = deltaRms * 12.0;
      this.lastRms = rms;

      this.onFeaturesCallback({
        rms,
        peak,
        envelope: this.envelope,
        onsetStrength,
        timestamp: performance.now()
      });
    }, 10);

    console.log("AudioFeatureExtractor: AnalyserNode fallback processing started.");
  }

  /**
   * Stops capturing and cleans up nodes.
   */
  public stop() {
    if (this.fallbackInterval) {
      clearInterval(this.fallbackInterval);
      this.fallbackInterval = null;
    }
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.analyserNode) {
      this.analyserNode.disconnect();
      this.analyserNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.audioContext) {
      if (this.audioContext.state !== "closed") {
        this.audioContext.close();
      }
      this.audioContext = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.lastRms = 0.0;
    this.envelope = 0.0;
  }
}
