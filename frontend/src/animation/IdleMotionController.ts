import { ParameterMixer } from "./ParameterMixer";

export class SeededRandom {
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  public next(): number {
    this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
    return this.seed / 4294967296;
  }
}

export class IdleMotionController {
  private rand: SeededRandom;
  private time = 0.0;
  
  // Random walk coordinates for head and body offsets (mean-reverting)
  private walkHeadYaw = 0.0;
  private walkHeadPitch = 0.0;
  private walkBodyYaw = 0.0;
  private walkBodyPitch = 0.0;

  // Timers
  private walkTimer = 0.0;
  private targetWalkHeadYaw = 0.0;
  private targetWalkHeadPitch = 0.0;
  private targetWalkBodyYaw = 0.0;
  private targetWalkBodyPitch = 0.0;

  private _seed: number;

  constructor(initialSeed = 1337) {
    this._seed = initialSeed;
    this.rand = new SeededRandom(initialSeed);
  }

  public setSeed(seed: number) {
    this._seed = seed;
    this.rand = new SeededRandom(seed);
    this.time = 0.0;
    this.walkHeadYaw = 0.0;
    this.walkHeadPitch = 0.0;
    this.walkBodyYaw = 0.0;
    this.walkBodyPitch = 0.0;
  }

  public reset() {
    this.time = 0.0;
    this.walkHeadYaw = 0.0;
    this.walkHeadPitch = 0.0;
    this.walkBodyYaw = 0.0;
    this.walkBodyPitch = 0.0;
    this.walkTimer = 0.0;
    this.targetWalkHeadYaw = 0.0;
    this.targetWalkHeadPitch = 0.0;
    this.targetWalkBodyYaw = 0.0;
    this.targetWalkBodyPitch = 0.0;
    this.rand = new SeededRandom(this._seed);
  }

  /**
   * Updates idle state and registers mixed parameters.
   */
  public update(dt: number, mixer: ParameterMixer, motionAmplitude = 1.0, breathingSpeed = 1.0, breathingAmp = 1.0) {
    this.time += dt;

    // 1. Breathing Cycle (Very low frequency oscillator)
    // Dynamic breathing: sine wave at ~1.8 Hz base frequency, modulated by prime secondary speed
    const breathingCycleSpeed = (1.8 + Math.sin(this.time * 0.15) * 0.3) * breathingSpeed;
    const breathPhase = this.time * breathingCycleSpeed;

    const chestBreath = Math.sin(breathPhase) * 0.04 * breathingAmp;
    const breathingPitch = Math.sin(breathPhase + 0.5) * 0.03 * breathingAmp;
    const breathingBodyY = Math.sin(breathPhase) * 0.015 * breathingAmp;

    // 2. Multi-Octave Prime Sine Sways (Head & Body Yaw/Pitch/Roll)
    // Head Yaw: combination of 0.17Hz and 0.43Hz
    const headYawSway = (Math.sin(this.time * 0.17 * Math.PI) * 0.035 + Math.cos(this.time * 0.43 * Math.PI) * 0.015) * motionAmplitude;
    // Head Pitch: breathing pitch plus combination of 0.23Hz and 0.57Hz
    const headPitchSway = (breathingPitch + Math.cos(this.time * 0.23 * Math.PI) * 0.02 + Math.sin(this.time * 0.57 * Math.PI) * 0.01) * motionAmplitude;
    // Head Roll: combination of 0.13Hz and 0.31Hz
    const headRollSway = (Math.sin(this.time * 0.13 * Math.PI) * 0.025 + Math.cos(this.time * 0.31 * Math.PI) * 0.01) * motionAmplitude;

    // 3. Mean-Reverting Stochastic Random Walk (Postural Drift)
    // Updates targets at random intervals
    this.walkTimer -= dt;
    if (this.walkTimer <= 0.0) {
      this.targetWalkHeadYaw = (this.rand.next() - 0.5) * 0.12 * motionAmplitude;
      this.targetWalkHeadPitch = (this.rand.next() - 0.5) * 0.08 * motionAmplitude;
      this.targetWalkBodyYaw = this.targetWalkHeadYaw * 0.5;
      this.targetWalkBodyPitch = this.targetWalkHeadPitch * 0.4;
      this.walkTimer = 1.5 + this.rand.next() * 2.0; // every 1.5 - 3.5 seconds
    }

    // Interpolate towards postural drift targets
    const lerpSpeed = dt * 1.5;
    this.walkHeadYaw += (this.targetWalkHeadYaw - this.walkHeadYaw) * lerpSpeed;
    this.walkHeadPitch += (this.targetWalkHeadPitch - this.walkHeadPitch) * lerpSpeed;
    this.walkBodyYaw += (this.targetWalkBodyYaw - this.walkBodyYaw) * lerpSpeed;
    this.walkBodyPitch += (this.targetWalkBodyPitch - this.walkBodyPitch) * lerpSpeed;

    // 4. Secondary Sway Physics (Hair and Accessories Sway targets)
    // These depend on solved head sways (we can approximate them procedurally here)
    const combinedHeadRoll = headRollSway + this.walkHeadYaw * -0.15;
    const combinedHeadYaw = headYawSway + this.walkHeadYaw;

    const hairSwayL = -combinedHeadRoll * 0.7 - combinedHeadYaw * 0.4 + Math.sin(this.time * 1.5 * Math.PI) * 0.04;
    const hairSwayR = -combinedHeadRoll * 0.7 - combinedHeadYaw * 0.4 - Math.sin(this.time * 1.5 * Math.PI) * 0.04;
    const hairSwayBangs = -combinedHeadRoll * 0.3 - combinedHeadYaw * 0.2 + Math.cos(this.time * 1.3 * Math.PI) * 0.02;
    const hatSway = -combinedHeadRoll * 0.65 - combinedHeadYaw * 0.25 + Math.sin(this.time * 0.9 * Math.PI) * 0.02;

    const bodyYawSway = (this.walkBodyYaw + combinedHeadYaw * 0.15 + Math.sin(this.time * 0.21 * Math.PI) * 0.02) * motionAmplitude;
    const bodyPitchSway = (this.walkBodyPitch + breathingBodyY + Math.cos(this.time * 0.17 * Math.PI) * 0.015) * motionAmplitude;
    const bodyRollSway = -combinedHeadRoll * 0.15 + (this.walkHeadYaw * -0.1);
    const scarfSway = -bodyRollSway * 0.8 - bodyYawSway * 0.3;

    // 5. Submit sways to parameter mixer at "idle" priority (1)
    mixer.submit("chestBreath", chestBreath, 1.0, "idle", "set");
    mixer.submit("headYaw", headYawSway + this.walkHeadYaw, 1.0, "idle", "set");
    mixer.submit("headPitch", headPitchSway + this.walkHeadPitch, 1.0, "idle", "set");
    mixer.submit("headRoll", headRollSway, 1.0, "idle", "set");

    mixer.submit("bodyYaw", bodyYawSway, 1.0, "idle", "set");
    mixer.submit("bodyPitch", bodyPitchSway, 1.0, "idle", "set");
    mixer.submit("bodyRoll", bodyRollSway, 1.0, "idle", "set");

    mixer.submit("hairSwayL", hairSwayL, 1.0, "idle", "set");
    mixer.submit("hairSwayR", hairSwayR, 1.0, "idle", "set");
    mixer.submit("hairSwayBangs", hairSwayBangs, 1.0, "idle", "set");
    mixer.submit("hatSway", hatSway, 1.0, "idle", "set");
    mixer.submit("scarfSway", scarfSway, 1.0, "idle", "set");

    // resting arm targets
    mixer.submit("armLY", 0.3, 1.0, "idle", "set");
    mixer.submit("armRY", 0.1, 1.0, "idle", "set");
    mixer.submit("utensilRot", Math.sin(this.time * 0.5 * Math.PI) * 0.04, 1.0, "idle", "set");
  }
}
