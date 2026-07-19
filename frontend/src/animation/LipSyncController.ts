import type { AudioFeatureFrame } from "./AnimationTypes";
import { ParameterMixer } from "./ParameterMixer";

export class LipSyncController {
  private mouthOpen = 0.0;
  private mouthForm = 0.2; // default neutral/smile
  private equalizerVolume = 0.0;

  // Calibration parameters
  private noiseFloor = 0.04;
  private dynamicRangeMax = 0.5;
  private silenceThreshold = 0.03;
  private isVoiced = false;

  // Smoothing rates (Attack/Release coefficients)
  private attackSmoothing = 0.82;  // fast snap open
  private releaseSmoothing = 0.58; // slower decay closed

  // Vocal quiver / jaw tremor
  private quiverPhase = 0.0;

  // Viseme mapping (when explicit phonemes/visemes are supplied)
  private activeViseme = "";
  private visemeTimer = 0.0;
  private visemeDuration = 0.1;

  constructor() {}

  public getMouthParameters() {
    return {
      mouthOpen: this.mouthOpen,
      mouthForm: this.mouthForm,
      equalizerVolume: this.equalizerVolume
    };
  }

  public setViseme(viseme: string, durationMs = 100) {
    this.activeViseme = viseme;
    this.visemeDuration = durationMs / 1000.0;
    this.visemeTimer = 0.0;
  }

  public reset() {
    this.mouthOpen = 0.0;
    this.mouthForm = 0.2;
    this.equalizerVolume = 0.0;
    this.isVoiced = false;
    this.activeViseme = "";
  }

  /**
   * Processes a new frame of audio feature data.
   */
  public update(dt: number, mixer: ParameterMixer, features: AudioFeatureFrame | null) {
    this.quiverPhase += dt * 45.0; // high frequency jaw quiver

    let rawVolume = 0.0;
    if (features) {
      // Use RMS or peak envelope
      rawVolume = Math.max(features.rms, features.envelope);
    }

    // 1. Noise Floor & Calibration
    let calibratedVol = 0.0;
    if (rawVolume > this.noiseFloor) {
      // Normalize between noise floor and dynamic peak max
      const range = this.dynamicRangeMax - this.noiseFloor;
      calibratedVol = Math.min(1.0, (rawVolume - this.noiseFloor) / range);
    }

    // 2. Silence Gate with Hysteresis
    if (this.isVoiced) {
      if (calibratedVol < this.silenceThreshold * 0.75) {
        this.isVoiced = false;
      }
    } else {
      if (calibratedVol > this.silenceThreshold) {
        this.isVoiced = true;
      }
    }

    const targetOpen = this.isVoiced ? calibratedVol : 0.0;

    // 3. Attack and Release Smoothing
    const rate = targetOpen > this.mouthOpen ? this.attackSmoothing : this.releaseSmoothing;
    this.mouthOpen += (targetOpen - this.mouthOpen) * rate;

    // 4. Vocal Quiver (Speech jaw vibration)
    if (this.mouthOpen > 0.15) {
      const quiver = Math.sin(this.quiverPhase) * 0.04;
      this.mouthOpen = Math.max(0.0, Math.min(1.2, this.mouthOpen + quiver));
    }

    // 5. Viseme mouth forms (blend to vowel/consonant shapes)
    let targetForm = 0.2; // default smile bias
    if (this.isVoiced) {
      if (this.activeViseme) {
        this.visemeTimer += dt;
        if (this.visemeTimer >= this.visemeDuration) {
          this.activeViseme = "";
        } else {
          // Map standard visemes
          const v = this.activeViseme.toLowerCase();
          if (["a", "ah"].includes(v)) {
            targetForm = 0.4;
          } else if (["o", "u", "w"].includes(v)) {
            targetForm = -0.7; // rounded o-lips
          } else if (["i", "e"].includes(v)) {
            targetForm = 0.9;  // stretched smile lips
          }
        }
      } else {
        // Fallback procedural mouth form modulation
        targetForm = 0.6; // smile speaker bias
      }
    }
    
    this.mouthForm += (targetForm - this.mouthForm) * dt * 8.0;
    this.equalizerVolume = this.mouthOpen * 1.2;

    // 6. Submit targets to mixer at "lipsync" priority (4)
    mixer.submit("mouthOpen", this.mouthOpen, 1.0, "lipsync", "set");
    mixer.submit("mouthForm", this.mouthForm, 1.0, "lipsync", "set");
    mixer.submit("equalizerVolume", this.equalizerVolume, 1.0, "lipsync", "set");
  }
}
