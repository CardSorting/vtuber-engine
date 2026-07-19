import { ParameterMixer } from "./ParameterMixer";
import { BlinkController } from "./BlinkController";

export type GazeState = 
  | "hold"
  | "micro-saccade"
  | "attention-shift"
  | "viewer-return"
  | "averted"
  | "tracking";

export class GazeController {
  private state: GazeState = "hold";
  private timeInState = 0.0;
  private stateDuration = 2.0;

  // Gaze target offsets
  private currentX = 0.0;
  private currentY = 0.0;
  private targetX = 0.0;
  private targetY = 0.0;

  // VOR configuration
  private vorGainX = 0.18; // 18% counter yaw
  private vorGainY = 0.15; // 15% counter pitch
  private vorLimitX = 0.25;
  private vorLimitY = 0.20;

  // Saccade settings
  private nextSaccadeTime = 1.5;

  constructor() {}

  public getGazeCoordinates(): { x: number; y: number } {
    return { x: this.currentX, y: this.currentY };
  }

  public setGazeTarget(x: number, y: number) {
    this.targetX = x;
    this.targetY = y;
    this.state = "attention-shift";
    this.timeInState = 0.0;
    this.stateDuration = 0.25; // 250ms rapid transition
  }

  /**
   * Cursor-tracking shortcut — smoothly guides gaze to a normalised
   * (-1…1) viewport coordinate driven by the mouse position.
   * Uses a softer "tracking" state so it doesn't fight the idle saccade machine.
   */
  public setLookAt(x: number, y: number) {
    this.targetX = Math.max(-0.75, Math.min(0.75, x));
    this.targetY = Math.max(-0.60, Math.min(0.60, y));
    this.state = "tracking";
    this.stateDuration = 0.12;
    this.timeInState = 0.0;
  }

  /**
   * Updates gaze shifts, VOR, and submits target coordinates.
   * @param headYaw Solved head yaw from previous tick.
   * @param headPitch Solved head pitch from previous tick.
   */
  public update(
    dt: number,
    mixer: ParameterMixer,
    blinkController: BlinkController,
    headYaw: number,
    headPitch: number,
    _emotion: string = "neutral"
  ) {
    this.timeInState += dt;
    this.nextSaccadeTime -= dt;

    // 1. Gaze State Machine
    if (this.state === "attention-shift" || this.state === "micro-saccade" || this.state === "tracking") {
      // Rapid interpolation (saccade / tracking speed)
      const speed = this.state === "tracking" ? 0.25 : 0.4;
      const t = Math.min(1.0, this.timeInState / this.stateDuration);
      const easeRatio = t * (2.0 - t); // easeOutQuad
      
      this.currentX = this.currentX + (this.targetX - this.currentX) * easeRatio * speed;
      this.currentY = this.currentY + (this.targetY - this.currentY) * easeRatio * speed;

      if (this.state !== "tracking" && t >= 1.0) {
        this.currentX = this.targetX;
        this.currentY = this.targetY;
        this.state = "hold";
        this.timeInState = 0.0;
        this.stateDuration = 1.0 + Math.random() * 2.0;
      }
      // "tracking" state keeps re-receiving setLookAt calls so we don't force-complete it
    } else {
      // Holding gaze: very slow drift
      this.currentX += (this.targetX - this.currentX) * dt * 3.0;
      this.currentY += (this.targetY - this.currentY) * dt * 3.0;

      // Evaluate new micro-saccade or attention shift
      if (this.nextSaccadeTime <= 0.0) {
        const rand = Math.random();
        
        let shiftSize = 0.0;
        if (rand < 0.65) {
          // Micro-saccade: tiny adjustments around viewer gaze
          this.targetX = (Math.random() - 0.5) * 0.12;
          this.targetY = (Math.random() - 0.5) * 0.08;
          this.state = "micro-saccade";
          shiftSize = Math.max(Math.abs(this.targetX - this.currentX), Math.abs(this.targetY - this.currentY));
          this.stateDuration = 0.08; // 80ms snap
        } else if (rand < 0.85) {
          // Attention shift: looking around the kitchen
          this.targetX = (Math.random() - 0.5) * 0.6;
          this.targetY = (Math.random() - 0.5) * 0.4;
          this.state = "attention-shift";
          shiftSize = Math.max(Math.abs(this.targetX - this.currentX), Math.abs(this.targetY - this.currentY));
          this.stateDuration = 0.22; // 220ms swoop
        } else {
          // Return gaze to viewer
          this.targetX = 0.0;
          this.targetY = 0.0;
          this.state = "viewer-return";
          this.stateDuration = 0.18;
        }

        // Gaze shift blink link: if shift size is substantial, trigger saccade blink
        if (shiftSize > 0.35 && Math.random() < 0.3) {
          blinkController.triggerForceBlink();
        }

        this.timeInState = 0.0;
        this.nextSaccadeTime = 1.0 + Math.random() * 3.0;
      }
    }

    // 2. Vestibulo-Ocular Reflex (VOR)
    // Scale down VOR slightly during active attention shifts to prevent eyeballs looking stuck
    const vorScaler = this.state === "attention-shift" ? 0.35 : 1.0;
    
    // VOR target contribution (counter-rotate head position)
    const vorX = Math.max(-this.vorLimitX, Math.min(this.vorLimitX, -headYaw * this.vorGainX * vorScaler));
    const vorY = Math.max(-this.vorLimitY, Math.min(this.vorLimitY, -headPitch * this.vorGainY * vorScaler));

    // Combine current gaze coordinates with transient VOR
    const finalX = this.currentX + vorX;
    const finalY = this.currentY + vorY;

    // 3. Submit eyeball coordinates to mixer at "gaze" priority (2)
    mixer.submit("eyeBallX", finalX, 1.0, "gaze", "set");
    mixer.submit("eyeBallY", finalY, 1.0, "gaze", "set");
  }
}
