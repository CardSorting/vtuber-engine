import type { 
  RigParameters, 
  RigParameterId, 
  ParameterContribution, 
  AnimationSource, 
  BlendMode 
} from "./AnimationTypes";
import { PARAMETER_METADATA } from "./ParameterRegistry";

export class ParameterMixer {
  private contributions: ParameterContribution[] = [];

  // Default priority mapping by source
  private static SOURCE_PRIORITY: Record<AnimationSource, number> = {
    base: 0,
    idle: 1,
    gaze: 2,
    emotion: 3,
    lipsync: 4,
    action: 5,
    manual: 6,
    safety: 7
  };

  /**
   * Clear all queued contributions from previous simulation step.
   */
  public clear() {
    this.contributions = [];
  }

  /**
   * Submit a parameter contribution.
   */
  public submit(
    parameter: RigParameterId,
    value: number,
    weight: number,
    source: AnimationSource,
    blendMode: BlendMode = "set",
    customPriority?: number
  ) {
    if (weight <= 0.0) return;
    
    const priority = customPriority !== undefined 
      ? customPriority 
      : ParameterMixer.SOURCE_PRIORITY[source];

    this.contributions.push({
      parameter,
      value,
      weight: Math.max(0.0, Math.min(1.0, weight)),
      priority,
      blendMode,
      source
    });
  }

  /**
   * Compute final mixed values for all parameters, starting from default values.
   */
  public mix(): RigParameters {
    // 1. Initialize output with default parameter values
    const result = {} as RigParameters;
    for (const key in PARAMETER_METADATA) {
      const k = key as RigParameterId;
      result[k] = PARAMETER_METADATA[k].defaultValue;
    }

    // 2. Sort contributions by priority ascending so higher priorities apply later
    const sorted = [...this.contributions].sort((a, b) => a.priority - b.priority);

    // 3. Process each contribution
    for (const contrib of sorted) {
      const k = contrib.parameter;
      const currentVal = result[k];
      const targetVal = contrib.value;
      const w = contrib.weight;

      switch (contrib.blendMode) {
        case "set":
          // Linear interpolation based on weight
          result[k] = currentVal * (1.0 - w) + targetVal * w;
          break;
        case "add":
          // Add relative offset scaled by weight
          result[k] = currentVal + targetVal * w;
          break;
        case "multiply":
          // Scale value based on weight
          const scale = targetVal;
          result[k] = currentVal * (1.0 - w) + (currentVal * scale) * w;
          break;
        case "max":
          // Preserve the maximum value (weighted)
          result[k] = Math.max(currentVal, targetVal * w);
          break;
        case "min":
          // Apply minimum constraint (weighted)
          result[k] = Math.min(currentVal, targetVal + (currentVal - targetVal) * (1.0 - w));
          break;
      }
    }

    return result;
  }
}
