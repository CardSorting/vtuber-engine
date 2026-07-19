import type { 
  RigParameters, 
  RigParameterId, 
  SpringState, 
  EmotionName, 
  PhysicalAction, 
  AudioFeatureFrame, 
  AnimationQuality, 
  TelemetryData 
} from "./AnimationTypes";
import { SPRING_PROFILES } from "./animationProfiles";
import { ParameterMixer } from "./ParameterMixer";
import { ConstraintSolver } from "./ConstraintSolver";
import { AnimationClock } from "./AnimationClock";
import { IdleMotionController } from "./IdleMotionController";
import { BlinkController } from "./BlinkController";
import { GazeController } from "./GazeController";
import { ActionScheduler } from "./ActionScheduler";
import { EmotionController } from "./EmotionController";
import { LipSyncController } from "./LipSyncController";
import { SpeechMotionController } from "./SpeechMotionController";
import { ParticleController } from "./ParticleController";
import type { Particle } from "./ParticleController";
import { AnimationTelemetry } from "./AnimationTelemetry";

export class AnimationRuntime {
  // Clock, Mixer, Constraints
  private clock: AnimationClock;
  private mixer: ParameterMixer;
  private solver: ConstraintSolver;
  private telemetry: AnimationTelemetry;
  
  // Controllers
  private idleController: IdleMotionController;
  private blinkController: BlinkController;
  private gazeController: GazeController;
  private actionScheduler: ActionScheduler;
  private emotionController: EmotionController;
  private lipSyncController: LipSyncController;
  private speechController: SpeechMotionController;
  private particleController: ParticleController;

  // Runtime physical state
  private states: Record<RigParameterId, SpringState>;
  private previousParameters: RigParameters;
  private currentParameters: RigParameters;

  // Speaking state
  public isSpeaking = false;
  private phonemeQueue: Array<{ char: string; duration: number }> = [];
  private phonemeTimeout = 0.0;
  private mouthCloseDelay = 0.0;

  // Manual Overrides
  private manualOverrides: Partial<Record<RigParameterId, number>> = {};
  private manualOverrideActive = false;

  constructor(quality: AnimationQuality = "standard") {
    this.clock = new AnimationClock(quality);
    this.mixer = new ParameterMixer();
    this.solver = new ConstraintSolver();
    this.telemetry = new AnimationTelemetry();

    this.idleController = new IdleMotionController();
    this.blinkController = new BlinkController();
    this.gazeController = new GazeController();
    this.actionScheduler = new ActionScheduler();
    this.emotionController = new EmotionController();
    this.lipSyncController = new LipSyncController();
    this.speechController = new SpeechMotionController();
    this.particleController = new ParticleController();

    this.states = {} as any;
    this.previousParameters = {} as any;
    this.currentParameters = {} as any;

    this.reset();
  }

  public destroy() {
    this.clock.destroy();
    this.telemetry.destroy();
  }

  public reset() {
    const keys: RigParameterId[] = [
      "headYaw", "headPitch", "headRoll",
      "bodyYaw", "bodyPitch", "bodyRoll",
      "eyeLOpen", "eyeROpen", "eyeBallX", "eyeBallY",
      "browLY", "browRY",
      "mouthOpen", "mouthForm",
      "blush",
      "hairSwayL", "hairSwayR", "hairSwayBangs",
      "hatSway", "scarfSway", "equalizerVolume",
      "armLY", "armRY", "utensilRot", "pupilSize", "chestBreath"
    ];

    for (const key of keys) {
      const defaultValue = key === "pupilSize" || key.includes("Open") ? 1.0 : 0.0;
      this.states[key] = {
        current: defaultValue,
        target: defaultValue,
        velocity: 0.0
      };
      this.previousParameters[key] = defaultValue;
      this.currentParameters[key] = defaultValue;
    }

    // Default overrides
    this.states["mouthForm"].current = 0.2;
    this.states["mouthForm"].target = 0.2;
    this.states["armLY"].current = 0.3;
    this.states["armLY"].target = 0.3;

    this.idleController.reset();
    this.blinkController.resetTimer();
    this.actionScheduler.reset();
    this.emotionController.reset();
    this.lipSyncController.reset();
    this.speechController.reset();
    this.particleController.clear();
    this.solver.reset();
    this.clock.reset(performance.now());
  }

  // Setters
  public speakPhoneme(char: string) {
    this.isSpeaking = true;
    this.phonemeQueue = [];
    this.phonemeTimeout = 0.25;
    this.applyPhonemeShape(char);
  }

  public speakWord(word: string, rate = 1.0) {
    this.isSpeaking = true;
    this.phonemeQueue = [];
    this.mouthCloseDelay = 0.0;
    
    const isVowelEmphasis = /^[aeiou]/i.test(word);
    this.triggerAction(isVowelEmphasis ? "nod" : "bounce", 0.4, "speech");

    const w = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return;

    const D_VOWEL = 0.09 / rate;
    const D_DIPHTHONG = 0.14 / rate;
    const D_CONSONANT = 0.05 / rate;
    const D_BILABIAL = 0.04 / rate;

    let i = 0;
    while (i < w.length) {
      if (i + 2 < w.length) {
        const triple = w.substr(i, 3);
        if (['cia', 'cio', 'ciu', 'cie', 'gia', 'gio', 'giu', 'gie'].includes(triple)) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.3 });
          i += 3;
          continue;
        }
        if (triple === 'gli') {
          this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
          i += 3;
          continue;
        }
      }

      if (i + 1 < w.length) {
        const pair = w.substr(i, 2);
        if (['ee', 'ea', 'ie'].includes(pair)) {
          this.phonemeQueue.push({ char: 'i', duration: D_DIPHTHONG });
          i += 2;
          continue;
        }
        if (['oo', 'ou', 'ui'].includes(pair)) {
          this.phonemeQueue.push({ char: 'u', duration: D_DIPHTHONG });
          i += 2;
          continue;
        }
        if (['oa', 'oe', 'ow', 'uo'].includes(pair)) {
          this.phonemeQueue.push({ char: 'o', duration: D_DIPHTHONG });
          i += 2;
          continue;
        }
        if (['ae', 'ai', 'ay', 'ei', 'ey'].includes(pair)) {
          this.phonemeQueue.push({ char: 'e', duration: D_DIPHTHONG });
          i += 2;
          continue;
        }
        if (['au', 'aw', 'oi', 'oy', 'ia', 'io', 'iu'].includes(pair)) {
          this.phonemeQueue.push({ char: 'a', duration: D_DIPHTHONG });
          i += 2;
          continue;
        }
        if (['ch', 'gh'].includes(pair)) {
          this.phonemeQueue.push({ char: 'k', duration: D_CONSONANT });
          i += 2;
          continue;
        }
        if (pair === 'sc' && ['e', 'i'].includes(w[i + 2] || '')) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }
        if (pair === 'gn') {
          this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
          i += 2;
          continue;
        }
        if (['ce', 'ci', 'ge', 'gi'].includes(pair)) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }
        if (['sh', 'zh'].includes(pair)) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }
        if (['th', 'ph'].includes(pair)) {
          this.phonemeQueue.push({ char: 'th', duration: D_CONSONANT });
          i += 2;
          continue;
        }
        if (['qu'].includes(pair)) {
          this.phonemeQueue.push({ char: 'w', duration: D_CONSONANT * 1.1 });
          i += 2;
          continue;
        }
        if (['mp', 'mb', 'bb', 'pp', 'mm'].includes(pair)) {
          this.phonemeQueue.push({ char: 'm', duration: D_BILABIAL * 1.3 });
          i += 2;
          continue;
        }
        if (['ff', 'vv'].includes(pair)) {
          this.phonemeQueue.push({ char: 'f', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }
        if (w[i] === w[i + 1]) {
          const char = w[i];
          const isVowel = /[aeiouy]/.test(char);
          this.phonemeQueue.push({
            char,
            duration: (isVowel ? D_VOWEL : D_CONSONANT) * 1.2
          });
          i += 2;
          continue;
        }
      }

      const char = w[i];
      if (/[aeiouy]/.test(char)) {
        this.phonemeQueue.push({ char, duration: D_VOWEL });
      } else if (['m', 'p', 'b'].includes(char)) {
        this.phonemeQueue.push({ char, duration: D_BILABIAL });
      } else if (['f', 'v'].includes(char)) {
        this.phonemeQueue.push({ char, duration: D_CONSONANT });
      } else if (['w'].includes(char)) {
        this.phonemeQueue.push({ char, duration: D_CONSONANT });
      } else if (['c', 's', 'z', 't', 'd', 'n', 'l', 'r'].includes(char)) {
        this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
      } else if (['k', 'g', 'h', 'j', 'q', 'x'].includes(char)) {
        this.phonemeQueue.push({ char: 'k', duration: D_CONSONANT });
      } else {
        this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
      }
      i++;
    }
    
    this.phonemeTimeout = 0.0;
  }

  private applyPhonemeShape(phoneme: string) {
    this.lipSyncController.setViseme(phoneme, 150);
  }
  public setEmotion(name: EmotionName, intensity = 1.0, fadeDurationMs = 400.0) {
    this.emotionController.setEmotion(name, intensity, fadeDurationMs);
  }

  public setLookAt(x: number, y: number) {
    this.gazeController.setLookAt(x, y);
  }

  public triggerAction(type: PhysicalAction, intensity = 1.0, source: "ai" | "manual" | "speech" | "system" = "manual", customDuration?: number): boolean {
    const ok = this.actionScheduler.trigger(type, intensity, source, customDuration);
    if (ok) {
      this.particleController.handleActionTrigger(type, this.currentParameters.headYaw, this.currentParameters.headPitch);
    }
    return ok;
  }

  public setManualOverride(active: boolean) {
    this.manualOverrideActive = active;
  }

  public setManualParameter(param: RigParameterId, value: number) {
    this.manualOverrides[param] = value;
  }

  public getParameters(): RigParameters {
    return this.currentParameters;
  }

  public getParticles(): Particle[] {
    return this.particleController.getParticles();
  }

  public getTelemetry(): TelemetryData {
    return this.telemetry.getTelemetry();
  }

  public setQuality(quality: AnimationQuality) {
    this.clock.setQuality(quality);
  }

  public setTheme(theme: string) {
    this.particleController.setTheme(theme);
  }

  /**
   * Main ticking driver. Call this once per requestAnimationFrame.
   */
  public update(timeMs: number, audioFeatures: AudioFeatureFrame | null = null) {
    // 1. Run fixed-step simulation loops
    this.clock.tick(timeMs, (subDt) => {
      const stepStart = performance.now();
      this.stepSimulation(subDt, audioFeatures);
      this.telemetry.recordStep(performance.now() - stepStart);
    });

    // 2. Linear Interpolate current render state between previous and current simulation step
    const renderStart = performance.now();
    const alpha = this.clock.getInterpolationAlpha();
    this.interpolateRenderState(alpha);
    this.telemetry.recordRender(performance.now() - renderStart);

    // 3. Update active particles positions (independent of frame rates)
    const dt = this.clock.getFixedDt();
    this.particleController.update(dt);

    // 4. Update Telemetry metrics
    this.telemetry.update(
      dt, 
      this.actionScheduler.getActiveActionsCount(),
      this.particleController.getParticles().length
    );

    this.telemetry.recordDroppedSteps(this.clock.getDroppedSteps());
  }

  /**
   * Executes a single fixed-frequency step of the simulation.
   */
  private stepSimulation(subDt: number, audioFeatures: AudioFeatureFrame | null) {
    // Process phoneme queue timings
    if (this.isSpeaking && audioFeatures === null) {
      if (this.phonemeTimeout > 0.0 || this.phonemeQueue.length > 0) {
        this.phonemeTimeout -= subDt;
        if (this.phonemeTimeout <= 0.0) {
          if (this.phonemeQueue.length > 0) {
            const next = this.phonemeQueue.shift();
            if (next) {
              this.applyPhonemeShape(next.char);
              this.phonemeTimeout = next.duration;
            }
          } else {
            this.mouthCloseDelay = 0.15;
            this.lipSyncController.reset();
          }
        }
      }

      if (this.mouthCloseDelay > 0.0) {
        this.mouthCloseDelay -= subDt;
        if (this.mouthCloseDelay <= 0.0) {
          this.isSpeaking = false;
        }
      }
    }

    // Spawn Ambient Hologram Stove Steam Particles
    if (Math.random() < 0.08) {
      const sx = 100 + Math.random() * 200;
      const sy = 460;
      this.particleController.spawnBurst("steam", sx, sy, 1);
    }

    // Save current parameters as previous step baseline
    for (const key in this.states) {
      const k = key as RigParameterId;
      this.previousParameters[k] = this.states[k].current;
    }

    // 1. Clear Mixer contributions
    this.mixer.clear();

    // 2. Emotion crossfading & state weights
    const emoStats = this.emotionController.update(subDt, this.mixer);
    const motionAmp = emoStats.motionAmplitude;
    const breathSpeed = emoStats.breathingSpeed;
    const breathAmp = emoStats.breathingAmplitude;

    // 3. Procedural sways
    this.idleController.update(subDt, this.mixer, motionAmp, breathSpeed, breathAmp);

    // 4. Eyelid blinking
    this.blinkController.update(subDt, this.mixer, this.isSpeaking, this.emotionController.getIntensity());

    // 5. Gaze controller (VOR requires previous solved head position)
    this.gazeController.update(
      subDt, 
      this.mixer, 
      this.blinkController, 
      this.states["headYaw"].current, 
      this.states["headPitch"].current,
      this.emotionController.getCurrentEmotion()
    );

    // 6. Audio visemes & Speech-nod sways
    this.lipSyncController.update(subDt, this.mixer, audioFeatures);
    this.speechController.update(subDt, this.mixer, audioFeatures, this.isSpeaking);

    // 7. Physical Action envelopes
    this.actionScheduler.update(subDt, this.mixer);

    // 8. Manual Overrides
    if (this.manualOverrideActive) {
      for (const [param, val] of Object.entries(this.manualOverrides)) {
        const k = param as RigParameterId;
        this.mixer.submit(k, val as number, 1.0, "manual", "set");
      }
    }

    // 9. Mix layers to solve target positions
    const tMix = performance.now();
    const mixedTargets = this.mixer.mix();
    this.telemetry.recordMixing(performance.now() - tMix);

    // Apply mixed targets to spring solvers
    for (const key in this.states) {
      const k = key as RigParameterId;
      this.states[k].target = mixedTargets[k];
    }

    // Apply immediate action schedule velocity kicks
    const impulses = this.actionScheduler.pullImpulses();
    for (const [param, kick] of Object.entries(impulses)) {
      const k = param as RigParameterId;
      if (this.states[k]) {
        this.states[k].velocity += kick as number;
      }
    }

    // Apply speech node velocity kicks
    const speechImpulses = this.speechController.pullImpulses();
    for (const [param, kick] of Object.entries(speechImpulses)) {
      const k = param as RigParameterId;
      if (this.states[k]) {
        this.states[k].velocity += kick as number;
      }
    }

    // 10. Spring solver simulation step
    for (const key in this.states) {
      const k = key as RigParameterId;
      const state = this.states[k];
      
      const spring = this.resolveSpringProfile(k);
      const solved = this.solveSpringAnalytical(
        state.current, 
        state.target, 
        state.velocity, 
        spring.stiffness, 
        spring.damping, 
        subDt
      );
      state.current = solved.current;
      state.velocity = solved.velocity;
    }

    // 11. Run final Constraint solver limits & clamping
    const solvedParams = {} as RigParameters;
    for (const key in this.states) {
      const k = key as RigParameterId;
      solvedParams[k] = this.states[k].current;
    }

    const tConst = this.solver.getCorrectionCount();
    const finalParameters = this.solver.solve(solvedParams, subDt);
    if (this.solver.getCorrectionCount() > tConst) {
      this.telemetry.recordCorrection();
    }

    // Write back final solved positions to state
    for (const key in this.states) {
      const k = key as RigParameterId;
      this.states[k].current = finalParameters[k];
    }
  }

  private resolveSpringProfile(param: RigParameterId) {
    if (param.startsWith("head")) return SPRING_PROFILES.head;
    if (param.startsWith("body")) return SPRING_PROFILES.body;
    if (param.startsWith("eyeBall")) return SPRING_PROFILES.eyes;
    if (param.startsWith("mouth")) return SPRING_PROFILES.mouth;
    if (param.startsWith("hair")) return SPRING_PROFILES.hair;
    if (param.startsWith("arm")) return SPRING_PROFILES.arms;
    if (param === "hatSway") return SPRING_PROFILES.hat;
    if (param === "scarfSway") return SPRING_PROFILES.scarf;
    return SPRING_PROFILES.general;
  }

  private solveSpringAnalytical(
    current: number,
    target: number,
    velocity: number,
    stiffness: number,
    damping: number,
    dt: number
  ): { current: number; velocity: number } {
    const x0 = current - target;
    const v0 = velocity;

    if (stiffness <= 0) {
      return { current: target, velocity: 0.0 };
    }

    const omega0 = Math.sqrt(stiffness);
    const zeta = damping / (2.0 * omega0);

    let xT: number;
    let vT: number;

    const expTerm = Math.exp(-zeta * omega0 * dt);

    if (zeta < 1.0) {
      // Underdamped
      const omegaD = omega0 * Math.sqrt(1.0 - zeta * zeta);
      const cosTerm = Math.cos(omegaD * dt);
      const sinTerm = Math.sin(omegaD * dt);

      const c1 = x0;
      const c2 = (v0 + zeta * omega0 * x0) / omegaD;

      xT = expTerm * (c1 * cosTerm + c2 * sinTerm);
      vT = -zeta * omega0 * xT + expTerm * (-omegaD * c1 * sinTerm + omegaD * c2 * cosTerm);
    } else if (zeta === 1.0) {
      // Critically damped
      const c1 = x0;
      const c2 = v0 + omega0 * x0;

      xT = expTerm * (c1 + c2 * dt);
      vT = expTerm * (v0 - omega0 * c2 * dt);
    } else {
      // Overdamped
      const beta = omega0 * Math.sqrt(zeta * zeta - 1.0);
      const coshTerm = Math.cosh(beta * dt);
      const sinhTerm = Math.sinh(beta * dt);

      const c1 = x0;
      const c2 = (v0 + zeta * omega0 * x0) / beta;

      xT = expTerm * (c1 * coshTerm + c2 * sinhTerm);
      vT = -zeta * omega0 * xT + expTerm * (beta * c1 * sinhTerm + beta * c2 * coshTerm);
    }

    return { current: xT + target, velocity: vT };
  }

  /**
   * Linearly interpolates parameters between the last step and the current step.
   * @param alpha Interpolation coefficient (0.0 to 1.0).
   */
  private interpolateRenderState(alpha: number) {
    const targetAlpha = Math.max(0.0, Math.min(1.0, alpha));
    
    for (const key in this.states) {
      const k = key as RigParameterId;
      const prev = this.previousParameters[k];
      const curr = this.states[k].current;
      
      this.currentParameters[k] = prev * (1.0 - targetAlpha) + curr * targetAlpha;
    }
  }
}
