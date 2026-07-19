import type { 
  PhysicalAction, 
  ActionDefinition, 
  ActionInstance, 
  RigParameterId 
} from "./AnimationTypes";
import { ACTION_DEFINITIONS } from "./animationProfiles";
import { ParameterMixer } from "./ParameterMixer";

export class ActionScheduler {
  private activeActions: Map<string, {
    instance: ActionInstance;
    def: ActionDefinition;
    elapsedMs: number;
    velocityKicked: boolean;
  }> = new Map();

  private cooldowns: Map<PhysicalAction, number> = new Map();
  private pendingImpulses: Partial<Record<RigParameterId, number>> = {};

  constructor() {}

  /**
   * Tries to schedule a new action instance.
   * Enforces priorities, channel masks, and cooldowns.
   */
  public trigger(
    type: PhysicalAction,
    intensity = 1.0,
    source: "ai" | "manual" | "speech" | "system" = "manual",
    customDuration?: number
  ): boolean {
    const def = ACTION_DEFINITIONS[type];
    if (!def) return false;

    // 1. Cooldown validation
    const currentCd = this.cooldowns.get(type) || 0.0;
    if (currentCd > 0.0) return false;

    // 2. Channel check and priority arbitration
    const conflictingInstances: string[] = [];
    
    for (const [id, active] of this.activeActions.entries()) {
      // Check if there is any overlapping channel
      const overlap = active.def.channels.some(ch => def.channels.includes(ch));
      
      if (overlap) {
        // Enforce priority policy
        if (def.priority < active.def.priority) {
          // New action has lower priority: reject it
          return false;
        } else if (def.priority === active.def.priority) {
          // Equal priority: check interrupt policy
          if (def.interruptPolicy === "never") {
            return false;
          }
          conflictingInstances.push(id);
        } else {
          // Higher priority: interrupt the lower one
          conflictingInstances.push(id);
        }
      }
    }

    // Terminate interrupted lower priority actions
    for (const id of conflictingInstances) {
      this.activeActions.delete(id);
    }

    // Calculate random duration within min/max bounds
    const minDur = def.durationMs[0];
    const maxDur = def.durationMs[1];
    const duration = customDuration !== undefined 
      ? customDuration 
      : minDur + Math.random() * (maxDur - minDur);

    // 3. Create the instance
    const id = `${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const instance: ActionInstance = {
      id,
      type,
      intensity,
      startedAt: Date.now(),
      durationMs: duration,
      seed: Math.random(),
      source
    };

    this.activeActions.set(id, {
      instance,
      def,
      elapsedMs: 0,
      velocityKicked: false
    });

    // Start cooldown timer
    this.cooldowns.set(type, def.cooldownMs / 1000.0);

    return true;
  }

  /**
   * Retrieves pending spring impulses (velocity kicks) and clears the list.
   */
  public pullImpulses(): Partial<Record<RigParameterId, number>> {
    const impulses = { ...this.pendingImpulses };
    this.pendingImpulses = {};
    return impulses;
  }

  public getActiveActionsCount(): number {
    return this.activeActions.size;
  }

  public reset() {
    this.activeActions.clear();
    this.cooldowns.clear();
    this.pendingImpulses = {};
  }

  /**
   * Updates cooldowns and active actions, calculates envelope weights, and registers contributions to the mixer.
   * @param dt Timestep in seconds.
   */
  public update(dt: number, mixer: ParameterMixer) {
    const dtMs = dt * 1000.0;

    // 1. Cooldown timers countdown
    for (const [type, cd] of this.cooldowns.entries()) {
      const nextCd = cd - dt;
      if (nextCd <= 0.0) {
        this.cooldowns.delete(type);
      } else {
        this.cooldowns.set(type, nextCd);
      }
    }

    // 2. Update active actions envelopes
    for (const [id, active] of this.activeActions.entries()) {
      active.elapsedMs += dtMs;
      
      const totalMs = active.instance.durationMs;
      
      if (active.elapsedMs >= totalMs) {
        // Action complete: remove
        this.activeActions.delete(id);
        continue;
      }

      // Calculate envelope envelope phases
      const attackMs = totalMs * active.def.attackRatio;
      const holdMs = totalMs * active.def.holdRatio;
      const releaseMs = totalMs * active.def.releaseRatio;

      let weight = 0.0;
      if (active.elapsedMs < attackMs) {
        // Attack: fade in
        weight = active.elapsedMs / attackMs;
      } else if (active.elapsedMs < attackMs + holdMs) {
        // Hold: constant maximum
        weight = 1.0;
      } else {
        // Release: fade out
        const releaseElapsed = active.elapsedMs - (attackMs + holdMs);
        weight = 1.0 - (releaseElapsed / releaseMs);
      }

      // Clamp weight
      weight = Math.max(0.0, Math.min(1.0, weight)) * active.instance.intensity;

      // 3. Register velocity impulses once when starting (Hold weight > 0)
      if (!active.velocityKicked && active.def.springImpulses) {
        for (const [param, kick] of Object.entries(active.def.springImpulses)) {
          const k = param as RigParameterId;
          const currentKick = this.pendingImpulses[k] || 0.0;
          // Combine kicks (add them)
          this.pendingImpulses[k] = currentKick + (kick as number) * active.instance.intensity;
        }
        active.velocityKicked = true;
      }

      // 4. Submit target overrides to parameter mixer at "action" priority (5)
      if (active.def.targetOverrides) {
        for (const [param, val] of Object.entries(active.def.targetOverrides)) {
          const k = param as RigParameterId;
          mixer.submit(k, val as number, weight, "action", "set");
        }
      }
    }
  }
}
