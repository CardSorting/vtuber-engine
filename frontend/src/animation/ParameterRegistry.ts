import type { RigParameterId } from "./AnimationTypes";

export interface ParameterMetadata {
  id: RigParameterId;
  min: number;
  max: number;
  defaultValue: number;
  softLimitMin?: number;
  softLimitMax?: number;
  maxVelocity: number;      // Maximum units per second
  maxAcceleration: number;  // Maximum units/sec^2
  fallback?: RigParameterId; // If missing, redirect to this param
}

export const PARAMETER_METADATA: Record<RigParameterId, ParameterMetadata> = {
  headYaw: { id: "headYaw", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 8.0, maxAcceleration: 80.0 },
  headPitch: { id: "headPitch", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 8.0, maxAcceleration: 80.0 },
  headRoll: { id: "headRoll", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 8.0, maxAcceleration: 80.0 },
  
  bodyYaw: { id: "bodyYaw", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 4.0, maxAcceleration: 30.0 },
  bodyPitch: { id: "bodyPitch", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 4.0, maxAcceleration: 30.0 },
  bodyRoll: { id: "bodyRoll", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 4.0, maxAcceleration: 30.0 },

  eyeLOpen: { id: "eyeLOpen", min: 0.0, max: 1.2, defaultValue: 1.0, softLimitMax: 1.0, maxVelocity: 16.0, maxAcceleration: 250.0 },
  eyeROpen: { id: "eyeROpen", min: 0.0, max: 1.2, defaultValue: 1.0, softLimitMax: 1.0, maxVelocity: 16.0, maxAcceleration: 250.0 },
  eyeBallX: { id: "eyeBallX", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 12.0, maxAcceleration: 180.0 },
  eyeBallY: { id: "eyeBallY", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 12.0, maxAcceleration: 180.0 },
  
  browLY: { id: "browLY", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 6.0, maxAcceleration: 60.0 },
  browRY: { id: "browRY", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 6.0, maxAcceleration: 60.0 },
  
  mouthOpen: { id: "mouthOpen", min: 0.0, max: 1.2, defaultValue: 0.0, softLimitMax: 1.0, maxVelocity: 18.0, maxAcceleration: 300.0 },
  mouthForm: { id: "mouthForm", min: -1.0, max: 1.0, defaultValue: 0.2, maxVelocity: 10.0, maxAcceleration: 100.0 },
  
  blush: { id: "blush", min: 0.0, max: 1.0, defaultValue: 0.0, maxVelocity: 3.0, maxAcceleration: 15.0 },
  
  hairSwayL: { id: "hairSwayL", min: -1.5, max: 1.5, defaultValue: 0.0, maxVelocity: 15.0, maxAcceleration: 120.0 },
  hairSwayR: { id: "hairSwayR", min: -1.5, max: 1.5, defaultValue: 0.0, maxVelocity: 15.0, maxAcceleration: 120.0 },
  hairSwayBangs: { id: "hairSwayBangs", min: -1.5, max: 1.5, defaultValue: 0.0, maxVelocity: 15.0, maxAcceleration: 120.0 },
  hatSway: { id: "hatSway", min: -1.5, max: 1.5, defaultValue: 0.0, maxVelocity: 12.0, maxAcceleration: 100.0 },
  scarfSway: { id: "scarfSway", min: -1.5, max: 1.5, defaultValue: 0.0, maxVelocity: 12.0, maxAcceleration: 100.0 },
  equalizerVolume: { id: "equalizerVolume", min: 0.0, max: 1.5, defaultValue: 0.0, maxVelocity: 25.0, maxAcceleration: 400.0 },

  armLY: { id: "armLY", min: 0.0, max: 1.0, defaultValue: 0.3, maxVelocity: 4.0, maxAcceleration: 30.0 },
  armRY: { id: "armRY", min: 0.0, max: 1.0, defaultValue: 0.1, maxVelocity: 4.0, maxAcceleration: 30.0 },
  utensilRot: { id: "utensilRot", min: -1.0, max: 1.0, defaultValue: 0.0, maxVelocity: 10.0, maxAcceleration: 90.0 },
  pupilSize: { id: "pupilSize", min: 0.5, max: 1.2, defaultValue: 1.0, softLimitMin: 0.6, softLimitMax: 1.0, maxVelocity: 8.0, maxAcceleration: 80.0 },
  chestBreath: { id: "chestBreath", min: -0.1, max: 0.1, defaultValue: 0.0, maxVelocity: 1.0, maxAcceleration: 10.0 }
};

export class CapabilityRegistry {
  private capabilities: Set<RigParameterId>;

  constructor(availableParameters: RigParameterId[] = []) {
    // If empty array, default to assuming all parameters are supported
    if (availableParameters.length === 0) {
      this.capabilities = new Set<RigParameterId>(Object.keys(PARAMETER_METADATA) as RigParameterId[]);
    } else {
      this.capabilities = new Set<RigParameterId>(availableParameters);
    }
  }

  public has(param: RigParameterId): boolean {
    return this.capabilities.has(param);
  }

  /**
   * Translates a parameter check. If not supported, returns fallback or defaultValue.
   */
  public resolveValue(param: RigParameterId, value: number): { resolvedParam: RigParameterId; value: number } {
    if (this.has(param)) {
      return { resolvedParam: param, value };
    }
    
    const meta = PARAMETER_METADATA[param];
    if (meta.fallback && this.has(meta.fallback)) {
      return { resolvedParam: meta.fallback, value };
    }

    return { resolvedParam: param, value: meta.defaultValue };
  }
}
