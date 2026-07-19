import type { EmotionName, RigParameterId } from "./AnimationTypes";
import { EMOTION_PROFILES } from "./animationProfiles";
import { ParameterMixer } from "./ParameterMixer";

export class EmotionController {
  private currentEmotion: EmotionName = "neutral";
  private targetEmotion: EmotionName = "neutral";
  private targetIntensity = 1.0;

  // Real-time weights dictionary for continuous multi-emotion crossfades
  private weights: Record<EmotionName, number>;

  // Crossfade interpolation speed (inverse of duration)
  private fadeSpeed = 3.0; // default 330ms transition

  constructor() {
    this.weights = {} as any;
    const emotions: EmotionName[] = [
      "neutral", "joy", "surprise", "sorrow", "anger", 
      "thinking", "excited", "embarrassed", "smug", "tired", "scared"
    ];
    for (const emo of emotions) {
      this.weights[emo] = emo === "neutral" ? 1.0 : 0.0;
    }
  }

  public getCurrentEmotion(): EmotionName {
    return this.currentEmotion;
  }

  public getTargetEmotion(): EmotionName {
    return this.targetEmotion;
  }

  public getIntensity(): number {
    return this.weights[this.currentEmotion];
  }

  public getWeights(): Record<EmotionName, number> {
    return { ...this.weights };
  }

  public setEmotion(name: EmotionName, intensity = 1.0, fadeDurationMs = 400.0) {
    if (!EMOTION_PROFILES[name]) return;
    this.targetEmotion = name;
    this.targetIntensity = Math.max(0.0, Math.min(1.0, intensity));
    this.fadeSpeed = fadeDurationMs > 0 ? 1000.0 / fadeDurationMs : 100.0;
  }

  public reset() {
    this.currentEmotion = "neutral";
    this.targetEmotion = "neutral";
    this.targetIntensity = 1.0;
    for (const key in this.weights) {
      this.weights[key as EmotionName] = key === "neutral" ? 1.0 : 0.0;
    }
  }

  /**
   * Updates emotion blending weights, and submits combined parameter values to mixer.
   */
  public update(dt: number, mixer: ParameterMixer): {
    breathingSpeed: number;
    breathingAmplitude: number;
    motionAmplitude: number;
  } {
    // 1. Crossfade calculations: update all emotion weights
    const lerpSpeed = dt * this.fadeSpeed;

    let totalWeight = 0.0;
    for (const key in this.weights) {
      const name = key as EmotionName;
      let target = 0.0;
      
      if (name === this.targetEmotion) {
        target = this.targetIntensity;
      } else if (name === "neutral") {
        // Neutral absorbs whatever weight remains
        target = 1.0 - this.targetIntensity;
      }

      this.weights[name] += (target - this.weights[name]) * lerpSpeed;
      // Clamp safety
      this.weights[name] = Math.max(0.0, Math.min(1.0, this.weights[name]));
      totalWeight += this.weights[name];
    }

    // Normalize weights to ensure sum is exactly 1.0
    if (totalWeight > 0.001) {
      for (const key in this.weights) {
        this.weights[key as EmotionName] /= totalWeight;
      }
    }

    // Update current main emotion (the one with the largest weight)
    let maxWeight = -1.0;
    let mainEmotion: EmotionName = "neutral";
    for (const key in this.weights) {
      const name = key as EmotionName;
      if (this.weights[name] > maxWeight) {
        maxWeight = this.weights[name];
        mainEmotion = name;
      }
    }
    this.currentEmotion = mainEmotion;

    // 2. Accumulate blended targets for all rig parameters
    const compositeTargets: Partial<Record<RigParameterId, number>> = {};
    let breathingSpeed = 0.0;
    let breathingAmplitude = 0.0;
    let motionAmplitude = 0.0;

    for (const key in this.weights) {
      const name = key as EmotionName;
      const w = this.weights[name];
      if (w <= 0.001) continue;

      const profile = EMOTION_PROFILES[name];
      
      // Accumulate parameter targets
      for (const [param, val] of Object.entries(profile.targets)) {
        const k = param as RigParameterId;
        const currentSum = compositeTargets[k] || 0.0;
        compositeTargets[k] = currentSum + (val as number) * w;
      }

      // Accumulate speed/amplitude parameters
      breathingSpeed += (profile.breathingSpeedMultiplier ?? 1.0) * w;
      breathingAmplitude += (profile.breathingAmplitudeMultiplier ?? 1.0) * w;
      motionAmplitude += (profile.motionAmplitude ?? 1.0) * w;
    }

    // 3. Register composite targets to the parameter mixer at "emotion" priority (3)
    for (const [param, val] of Object.entries(compositeTargets)) {
      const k = param as RigParameterId;
      
      // Blush is additive, eyes/mouth/brows are override/set
      const mode = (k === "blush" || k === "headRoll" || k === "headPitch" || k === "headYaw") ? "add" : "set";
      mixer.submit(k, val as number, 1.0, "emotion", mode);
    }

    return {
      breathingSpeed,
      breathingAmplitude,
      motionAmplitude
    };
  }
}
