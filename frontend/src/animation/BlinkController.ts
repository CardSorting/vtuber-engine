import { ParameterMixer } from "./ParameterMixer";

export type BlinkState = "waiting" | "closing" | "closed" | "opening" | "recovery";

export class BlinkController {
  private state: BlinkState = "waiting";
  private blinkTimer = 4.0; // Seconds until next blink
  private stateTime = 0.0;
  
  // Eyelid values
  private eyeLOpen = 1.0;
  private eyeROpen = 1.0;

  // Configurations
  private blinkDurationClose = 0.07; // 70ms
  private blinkDurationClosed = 0.03; // 30ms hold
  private blinkDurationOpen = 0.12;  // 120ms
  private doubleBlinkChance = 0.20;
  private isDoubleBlinking = false;

  private minInterval = 2.0;
  private maxInterval = 6.0;

  constructor() {
    this.resetTimer();
  }

  public getLeftEyeOpen(): number {
    return this.eyeLOpen;
  }

  public getRightEyeOpen(): number {
    return this.eyeROpen;
  }

  public resetTimer() {
    this.blinkTimer = this.minInterval + Math.random() * (this.maxInterval - this.minInterval);
    this.state = "waiting";
    this.isDoubleBlinking = false;
    this.eyeLOpen = 1.0;
    this.eyeROpen = 1.0;
  }

  /**
   * Forces a blink (e.g. triggered by a rapid gaze saccade)
   */
  public triggerForceBlink() {
    if (this.state === "waiting") {
      this.state = "closing";
      this.stateTime = 0.0;
    }
  }

  /**
   * Updates blink state and submits eyeball openness parameter overrides.
   */
  public update(dt: number, mixer: ParameterMixer, isSpeaking = false, _emotionIntensity = 1.0) {
    this.stateTime += dt;

    // Slow down blinking during speech (speech suppression)
    const intervalMultiplier = isSpeaking ? 1.75 : 1.0;

    switch (this.state) {
      case "waiting":
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0.0) {
          this.state = "closing";
          this.stateTime = 0.0;
        }
        this.eyeLOpen = 1.0;
        this.eyeROpen = 1.0;
        break;

      case "closing":
        // Eyelid closes rapidly (quadratic ease-in)
        const closeRatio = Math.min(1.0, this.stateTime / this.blinkDurationClose);
        const closedVal = 1.0 - (closeRatio * closeRatio);
        this.eyeLOpen = closedVal;
        this.eyeROpen = closedVal;

        if (closeRatio >= 1.0) {
          this.state = "closed";
          this.stateTime = 0.0;
        }
        break;

      case "closed":
        this.eyeLOpen = 0.0;
        this.eyeROpen = 0.0;

        if (this.stateTime >= this.blinkDurationClosed) {
          this.state = "opening";
          this.stateTime = 0.0;
        }
        break;

      case "opening":
        // Eyelids open slightly slower (quadratic ease-out)
        const openRatio = Math.min(1.0, this.stateTime / this.blinkDurationOpen);
        const openedVal = openRatio * (2.0 - openRatio); // easeOutQuad
        this.eyeLOpen = openedVal;
        this.eyeROpen = openedVal;

        if (openRatio >= 1.0) {
          this.eyeLOpen = 1.0;
          this.eyeROpen = 1.0;

          // Double blink check
          if (!this.isDoubleBlinking && Math.random() < this.doubleBlinkChance) {
            this.isDoubleBlinking = true;
            this.state = "closing";
            this.stateTime = 0.0;
          } else {
            this.state = "recovery";
            this.stateTime = 0.0;
          }
        }
        break;

      case "recovery":
        // Wait a small recovery duration before enabling next blink
        this.eyeLOpen = 1.0;
        this.eyeROpen = 1.0;
        if (this.stateTime >= 0.15) {
          this.resetTimer();
          this.blinkTimer *= intervalMultiplier;
        }
        break;
    }

    // Submit eyelid parameters to mixer at "gaze" priority (2)
    mixer.submit("eyeLOpen", this.eyeLOpen, 1.0, "gaze", "set");
    mixer.submit("eyeROpen", this.eyeROpen, 1.0, "gaze", "set");
  }
}
