import type { TelemetryData } from "./AnimationTypes";

export class AnimationTelemetry {
  private fps = 0;
  private fpsCounter = 0;
  private fpsTimer = 0.0;

  private stepsCountThisSecond = 0;
  private stepsPerFrame = 0;
  
  private droppedSteps = 0;
  private simulationDurations: number[] = [];

  private renderDurations: number[] = [];

  private mixingDurations: number[] = [];

  private audioFeatureAge = 0.0;
  private audioToMouthLatency = 0.0;
  private commandToActionLatency = 0.0;
  private activeActionCount = 0;
  private particleCount = 0;
  private invalidParameterCorrections = 0;
  private aiCommandParseFailures = 0;
  private transportSequenceGaps = 0;

  // PerformanceObserver for tracking long tasks/long frames (> 50ms)
  private performanceObserver: PerformanceObserver | null = null;
  private longFrameCount = 0;

  constructor() {
    this.setupPerformanceObserver();
  }

  public destroy() {
    if (this.performanceObserver) {
      this.performanceObserver.disconnect();
    }
  }

  private setupPerformanceObserver() {
    if (typeof window === "undefined" || !("PerformanceObserver" in window)) return;
    try {
      this.performanceObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          // If execution duration > 50ms, it registers as a long task
          if (entry.duration > 50.0) {
            this.longFrameCount++;
            console.warn(`[PERF WARNING] Long Animation Frame / Task detected: ${entry.duration.toFixed(1)}ms`);
          }
        }
      });
      // Observe long tasks
      this.performanceObserver.observe({ entryTypes: ["longtask"] });
    } catch (e) {
      // PerformanceObserver unsupported entryType longtask in some contexts
    }
  }

  public recordStep(durationMs: number) {
    this.stepsCountThisSecond++;
    this.simulationDurations.push(durationMs);
    if (this.simulationDurations.length > 100) this.simulationDurations.shift();
  }

  public recordRender(durationMs: number) {
    this.renderDurations.push(durationMs);
    if (this.renderDurations.length > 100) this.renderDurations.shift();
  }

  public recordMixing(durationMs: number) {
    this.mixingDurations.push(durationMs);
    if (this.mixingDurations.length > 100) this.mixingDurations.shift();
  }

  public recordDroppedSteps(count: number) {
    this.droppedSteps += count;
  }

  public recordCorrection() {
    this.invalidParameterCorrections++;
  }

  public recordParseFailure() {
    this.aiCommandParseFailures++;
  }

  public recordSequenceGap() {
    this.transportSequenceGaps++;
  }

  public setAudioLatency(latencyMs: number, ageMs: number) {
    this.audioToMouthLatency = latencyMs;
    this.audioFeatureAge = ageMs;
  }

  public setCommandLatency(latencyMs: number) {
    this.commandToActionLatency = latencyMs;
  }

  /**
   * Ticks the framerate counter and aggregates the last second's measurements.
   */
  public update(dt: number, activeActions: number, particles: number) {
    this.fpsTimer += dt;
    this.fpsCounter++;
    this.activeActionCount = activeActions;
    this.particleCount = particles;

    if (this.fpsTimer >= 1.0) {
      this.fps = this.fpsCounter;
      this.fpsCounter = 0;
      
      this.stepsPerFrame = this.stepsCountThisSecond / Math.max(1, this.fps);
      this.stepsCountThisSecond = 0;

      this.fpsTimer = 0.0;
    }
  }

  private getAverage(arr: number[]): number {
    if (arr.length === 0) return 0.0;
    return arr.reduce((acc, v) => acc + v, 0.0) / arr.length;
  }

  public getTelemetry(): TelemetryData {
    return {
      fps: this.fps,
      stepsPerFrame: parseFloat(this.stepsPerFrame.toFixed(2)),
      droppedSteps: this.droppedSteps,
      simulationDuration: parseFloat(this.getAverage(this.simulationDurations).toFixed(3)),
      renderDuration: parseFloat(this.getAverage(this.renderDurations).toFixed(3)),
      mixingDuration: parseFloat(this.getAverage(this.mixingDurations).toFixed(3)),
      audioFeatureAge: parseFloat(this.audioFeatureAge.toFixed(1)),
      audioToMouthLatency: parseFloat(this.audioToMouthLatency.toFixed(1)),
      commandToActionLatency: parseFloat(this.commandToActionLatency.toFixed(1)),
      activeActionCount: this.activeActionCount,
      particleCount: this.particleCount,
      invalidParameterCorrections: this.invalidParameterCorrections,
      aiCommandParseFailures: this.aiCommandParseFailures,
      transportSequenceGaps: this.transportSequenceGaps
    };
  }
}
