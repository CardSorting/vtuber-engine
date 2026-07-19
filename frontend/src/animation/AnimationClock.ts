import type { AnimationQuality } from "./AnimationTypes";
import { QUALITY_PROFILES } from "./animationProfiles";

export class AnimationClock {
  private accumulator = 0.0;
  private fixedDt = 1.0 / 120.0; // 120Hz default standard
  private maxSubSteps = 6;
  private lastTime = 0.0;
  private maxFrameDelta = 0.1; // 100ms cap to prevent death spirals
  private isVisible = true;
  private droppedStepsCounter = 0;
  private totalSimulationSteps = 0;

  // Recovery blending when tab gains visibility back
  private inRecovery = false;
  private recoveryTimer = 0.0;
  private recoveryDuration = 0.4; // 400ms blend-back duration

  constructor(quality: AnimationQuality = "standard") {
    this.setQuality(quality);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  public destroy() {
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  public setQuality(quality: AnimationQuality) {
    const profile = QUALITY_PROFILES[quality];
    this.fixedDt = 1.0 / profile.simulationHz;
    this.maxSubSteps = profile.maxSubSteps;
  }

  public getFixedDt(): number {
    return this.fixedDt;
  }

  public getAccumulator(): number {
    return this.accumulator;
  }

  public getInterpolationAlpha(): number {
    return this.accumulator / this.fixedDt;
  }

  public getDroppedSteps(): number {
    return this.droppedStepsCounter;
  }

  public getTotalSteps(): number {
    return this.totalSimulationSteps;
  }

  public isCurrentlyRecovering(): boolean {
    return this.inRecovery;
  }

  public getRecoveryAlpha(): number {
    if (!this.inRecovery) return 1.0;
    return Math.min(1.0, this.recoveryTimer / this.recoveryDuration);
  }

  /**
   * Resets the clock (e.g. after window unfreezes or manual calibration)
   */
  public reset(currentTime: number = 0.0) {
    this.lastTime = currentTime;
    this.accumulator = 0.0;
    this.inRecovery = false;
    this.recoveryTimer = 0.0;
  }

  /**
   * Updates accumulator with delta time and returns number of simulation steps to run.
   */
  public tick(currentTime: number, onStep: (dt: number) => void) {
    if (this.lastTime === 0.0) {
      this.lastTime = currentTime;
      return;
    }

    let delta = (currentTime - this.lastTime) / 1000.0;
    this.lastTime = currentTime;

    if (!this.isVisible) {
      // Discard time integrated while window is suspended
      this.accumulator = 0.0;
      return;
    }

    // Blend recovery
    if (this.inRecovery) {
      this.recoveryTimer += delta;
      if (this.recoveryTimer >= this.recoveryDuration) {
        this.inRecovery = false;
        this.recoveryTimer = 0.0;
      }
    }

    // Limit step size to avoid "spiral of death" in case of heavy CPU load/stalls
    const clampedDelta = Math.min(delta, this.maxFrameDelta);
    this.accumulator += clampedDelta;

    let steps = 0;
    while (this.accumulator >= this.fixedDt) {
      if (steps >= this.maxSubSteps) {
        // Drop the remainder of the backlog
        const dropped = Math.floor(this.accumulator / this.fixedDt);
        this.droppedStepsCounter += dropped;
        this.accumulator = this.accumulator % this.fixedDt;
        break;
      }

      onStep(this.fixedDt);
      this.accumulator -= this.fixedDt;
      steps++;
      this.totalSimulationSteps++;
    }
  }

  private handleVisibilityChange = () => {
    if (typeof document === "undefined") return;
    const isNowVisible = document.visibilityState === "visible";
    
    if (isNowVisible && !this.isVisible) {
      // Gained visibility: trigger recovery state
      this.inRecovery = true;
      this.recoveryTimer = 0.0;
      this.accumulator = 0.0;
      this.lastTime = performance.now();
    }
    
    this.isVisible = isNowVisible;
  };
}
