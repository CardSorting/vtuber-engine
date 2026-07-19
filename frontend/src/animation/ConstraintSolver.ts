import type { RigParameters, RigParameterId } from "./AnimationTypes";
import { PARAMETER_METADATA } from "./ParameterRegistry";

export class ConstraintSolver {
  private lastParameters: RigParameters | null = null;
  private lastVelocities: Record<RigParameterId, number>;
  private totalSafetyCorrections = 0;

  constructor() {
    this.lastVelocities = {} as any;
    for (const key in PARAMETER_METADATA) {
      this.lastVelocities[key as RigParameterId] = 0.0;
    }
  }

  public getCorrectionCount(): number {
    return this.totalSafetyCorrections;
  }

  public reset() {
    this.lastParameters = null;
    for (const key in PARAMETER_METADATA) {
      this.lastVelocities[key as RigParameterId] = 0.0;
    }
  }

  /**
   * Applies safety checks, soft/hard limits, and velocity/acceleration limits.
   * @param current The mixed rig parameter targets.
   * @param dt Fixed physics simulation timestep.
   */
  public solve(current: RigParameters, dt: number): RigParameters {
    const solved = { ...current };

    // 1. NaN and Infinity protection
    for (const key in solved) {
      const k = key as RigParameterId;
      if (isNaN(solved[k]) || !isFinite(solved[k])) {
        solved[k] = PARAMETER_METADATA[k].defaultValue;
        this.totalSafetyCorrections++;
      }
    }

    // 2. Apply Soft Limits & Hard Clamping
    for (const key in solved) {
      const k = key as RigParameterId;
      const meta = PARAMETER_METADATA[k];
      
      let val = solved[k];

      // Soft limits: apply exponential smoothing or resistance before hard clamp
      if (meta.softLimitMin !== undefined && val < meta.softLimitMin) {
        const diff = meta.softLimitMin - val;
        val = meta.softLimitMin - (diff * 0.5); // absorb half the overflow
      }
      if (meta.softLimitMax !== undefined && val > meta.softLimitMax) {
        const diff = val - meta.softLimitMax;
        val = meta.softLimitMax + (diff * 0.5); // absorb half the overflow
      }

      // Hard clamp
      if (val < meta.min) {
        val = meta.min;
        this.totalSafetyCorrections++;
      } else if (val > meta.max) {
        val = meta.max;
        this.totalSafetyCorrections++;
      }
      
      solved[k] = val;
    }

    // 3. Eyelid safety checks (prevent impossible asymmetric coordinates or extreme cross boundaries)
    // For example: if eyeLOpen is closed, it's not possible to have pupil size change wildly or pupil tracking eyeBallX shift insanely,
    // though in standard Live2D it's fine, we can check for impossible combinations:
    if (solved.eyeLOpen < 0.01 && solved.eyeROpen < 0.01) {
      // Eyelids fully closed, lock eyeballs to center to prevent hidden rapid eye movements
      solved.eyeBallX = solved.eyeBallX * 0.1;
      solved.eyeBallY = solved.eyeBallY * 0.1;
    }

    // 4. Velocity and Acceleration Clamping
    if (this.lastParameters !== null && dt > 0.0) {
      for (const key in solved) {
        const k = key as RigParameterId;
        const meta = PARAMETER_METADATA[k];
        
        const lastVal = this.lastParameters[k];
        const targetVal = solved[k];
        const lastVel = this.lastVelocities[k];

        // Current velocity required to reach the target
        let desiredVel = (targetVal - lastVal) / dt;

        // Apply acceleration limit
        const desiredAcc = (desiredVel - lastVel) / dt;
        const maxAcc = meta.maxAcceleration;
        let clampedAcc = desiredAcc;

        if (Math.abs(desiredAcc) > maxAcc) {
          clampedAcc = Math.sign(desiredAcc) * maxAcc;
          this.totalSafetyCorrections++;
        }

        // Derive clamped velocity
        let clampedVel = lastVel + clampedAcc * dt;

        // Apply velocity limit
        const maxVel = meta.maxVelocity;
        if (Math.abs(clampedVel) > maxVel) {
          clampedVel = Math.sign(clampedVel) * maxVel;
          this.totalSafetyCorrections++;
        }

        // Apply corrected position
        solved[k] = lastVal + clampedVel * dt;
        this.lastVelocities[k] = clampedVel;
      }
    }

    this.lastParameters = { ...solved };
    return solved;
  }
}
