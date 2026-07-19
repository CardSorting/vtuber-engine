import type { AudioFeatureFrame, RigParameterId } from "./AnimationTypes";
import { ParameterMixer } from "./ParameterMixer";

export class SpeechMotionController {
  private nodCooldown = 0.0;
  private speechDuration = 0.0;
  private pendingSpeechImpulses: Partial<Record<RigParameterId, number>> = {};
  
  // Sways
  private headPitchNod = 0.0;
  private headYawEmphasis = 0.0;
  private bodyYawGesture = 0.0;

  constructor() {}

  public pullImpulses(): Partial<Record<RigParameterId, number>> {
    const impulses = { ...this.pendingSpeechImpulses };
    this.pendingSpeechImpulses = {};
    return impulses;
  }

  public reset() {
    this.nodCooldown = 0.0;
    this.speechDuration = 0.0;
    this.pendingSpeechImpulses = {};
    this.headPitchNod = 0.0;
    this.headYawEmphasis = 0.0;
    this.bodyYawGesture = 0.0;
  }

  /**
   * Processes speech feature envelopes to trigger physical nods.
   */
  public update(dt: number, mixer: ParameterMixer, features: AudioFeatureFrame | null, isSpeaking: boolean) {
    if (this.nodCooldown > 0.0) {
      this.nodCooldown -= dt;
    }

    if (!isSpeaking || !features) {
      // Speech finished: slowly settle sways to zero
      this.headPitchNod += (0.0 - this.headPitchNod) * dt * 4.0;
      this.headYawEmphasis += (0.0 - this.headYawEmphasis) * dt * 4.0;
      this.bodyYawGesture += (0.0 - this.bodyYawGesture) * dt * 2.0;
      this.speechDuration = 0.0;
      
      // Submit decay
      mixer.submit("headPitch", this.headPitchNod, 1.0, "lipsync", "add");
      mixer.submit("headYaw", this.headYawEmphasis, 1.0, "lipsync", "add");
      mixer.submit("bodyYaw", this.bodyYawGesture, 1.0, "lipsync", "add");
      return;
    }

    this.speechDuration += dt;

    // 1. Detect syllables/onset beats for head-nod impulses
    // If onset strength is high and we are out of cooldown
    if (features.onsetStrength > 0.35 && this.nodCooldown <= 0.0) {
      // Add a pitch nod impulse (starts tilting head down)
      const nodAmp = Math.min(0.08, features.onsetStrength * 0.1);
      this.pendingSpeechImpulses["headPitch"] = nodAmp * 45.0; // velocity kick
      
      // Add small side-sways
      this.headYawEmphasis = (Math.random() - 0.5) * 0.04;

      // Set cooldown (e.g. 350ms to prevent double-bobbing)
      this.nodCooldown = 0.35;
    }

    // 2. Phrase duration body sway accumulation
    // Gradually increase shoulder/torso movement for longer monologues
    const durationMultiplier = Math.min(1.0, this.speechDuration / 3.0);
    this.bodyYawGesture = Math.sin(this.speechDuration * 2.5) * 0.035 * durationMultiplier;

    // 3. Register speech gestures to the parameter mixer at "lipsync" priority (4)
    mixer.submit("headPitch", this.headPitchNod, 1.0, "lipsync", "add");
    mixer.submit("headYaw", this.headYawEmphasis, 1.0, "lipsync", "add");
    mixer.submit("bodyYaw", this.bodyYawGesture, 1.0, "lipsync", "add");
    mixer.submit("bodyRoll", -this.bodyYawGesture * 0.5, 1.0, "lipsync", "add");
  }
}
