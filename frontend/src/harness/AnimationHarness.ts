export interface RigParameters {
  headYaw: number;      // -1.0 (left) to 1.0 (right)
  headPitch: number;    // -1.0 (down) to 1.0 (up)
  headRoll: number;     // -1.0 (tilt left) to 1.0 (tilt right)
  
  bodyYaw: number;
  bodyPitch: number;
  bodyRoll: number;

  eyeLOpen: number;     // 0.0 (closed) to 1.0 (open)
  eyeROpen: number;     // 0.0 (closed) to 1.0 (open)
  eyeBallX: number;     // -1.0 (left) to 1.0 (right)
  eyeBallY: number;     // -1.0 (down) to 1.0 (up)
  
  browLY: number;       // -1.0 (lowered) to 1.0 (raised)
  browRY: number;       // -1.0 (lowered) to 1.0 (raised)
  
  mouthOpen: number;    // 0.0 (closed) to 1.0 (fully open)
  mouthForm: number;    // -1.0 (sad/frown) to 1.0 (smile)
  
  blush: number;        // 0.0 to 1.0
  
  // Secondary sways
  hairSwayL: number;
  hairSwayR: number;
  hairSwayBangs: number;
  hatSway: number;
  scarfSway: number;
  equalizerVolume: number;

  // Gesturing arms & interactive parameters
  armLY: number;        // Left arm position (0.0 resting, 1.0 raised holding clipboard)
  armRY: number;        // Right arm position (0.0 resting, 1.0 raised with spatula)
  utensilRot: number;   // Rotation sway of spatula
  pupilSize: number;    // Pupil scale (0.5 shocked, 1.0 normal)
  chestBreath: number;  // Chest breathing scale (-0.05 to 0.05)
}

interface SpringState {
  current: number;
  target: number;
  velocity: number;
}

export class AnimationHarness {
  private springSettings = {
    head: { stiffness: 125, damping: 8.5 },
    body: { stiffness: 70, damping: 6.5 },
    eyes: { stiffness: 220, damping: 11.5 },
    mouth: { stiffness: 210, damping: 8.5 },
    hair: { stiffness: 85, damping: 3.8 },
    hat: { stiffness: 70, damping: 3.2 },
    scarf: { stiffness: 90, damping: 3.5 },
    arms: { stiffness: 55, damping: 8.5 },
    general: { stiffness: 90, damping: 12 }
  };

  private states: Record<keyof RigParameters, SpringState>;
  
  // Procedural timers
  private breathPhase = 0;
  private blinkTimer = 0;
  private blinkDuration = 0;
  private blinkState: 'open' | 'closing' | 'opening' = 'open';
  
  private saccadeTimer = 0;
  private microMoveTimer = 0;
  
  // Speaking status
  public isSpeaking = false;
  private phonemeTimeout = 0;
  private spatulaWavePhase = 0; // waves when speaking or happy

  // Track velocity
  private lastHeadRoll = 0;
  private lastHeadYaw = 0;
  private lastBodyRoll = 0;
  private lastBodyYaw = 0;

  constructor() {
    this.states = {} as any;
    this.reset();
  }

  public reset() {
    const keys: Array<keyof RigParameters> = [
      'headYaw', 'headPitch', 'headRoll',
      'bodyYaw', 'bodyPitch', 'bodyRoll',
      'eyeLOpen', 'eyeROpen', 'eyeBallX', 'eyeBallY',
      'browLY', 'browRY',
      'mouthOpen', 'mouthForm',
      'blush',
      'hairSwayL', 'hairSwayR', 'hairSwayBangs',
      'hatSway', 'scarfSway', 'equalizerVolume',
      'armLY', 'armRY', 'utensilRot', 'pupilSize', 'chestBreath'
    ];
    
    for (const key of keys) {
      this.states[key] = {
        current: key === 'pupilSize' || key.includes('Open') ? 1.0 : 0.0,
        target: key === 'pupilSize' || key.includes('Open') ? 1.0 : 0.0,
        velocity: 0
      };
    }
    
    this.states['mouthForm'].current = 0.2;
    this.states['mouthForm'].target = 0.2;
    this.states['armLY'].current = 0.3; // standard resting state holding recipe
    this.states['armLY'].target = 0.3;
    
    this.breathPhase = Math.random() * Math.PI * 2;
    this.blinkTimer = Math.random() * 4 + 2;
    this.saccadeTimer = Math.random() * 2 + 1;
    this.microMoveTimer = Math.random() * 3 + 1;
    
    this.lastHeadRoll = 0;
    this.lastHeadYaw = 0;
    this.lastBodyRoll = 0;
    this.lastBodyYaw = 0;
    this.phonemeTimeout = 0;
    this.spatulaWavePhase = 0;
  }

  public setTarget(param: keyof RigParameters, value: number) {
    if (this.states[param]) {
      this.states[param].target = value;
    }
  }

  public getParameters(): RigParameters {
    const params = {} as RigParameters;
    for (const key in this.states) {
      params[key as keyof RigParameters] = this.states[key as keyof RigParameters].current;
    }
    return params;
  }

  public speakPhoneme(char: string) {
    const c = char.toLowerCase();
    this.isSpeaking = true;
    this.phonemeTimeout = 0.25;

    if (/[aeiouy]/.test(c)) {
      if (c === 'a') {
        this.states['mouthOpen'].target = 0.95;
        this.states['mouthForm'].target = 0.5;
      } else if (c === 'o') {
        this.states['mouthOpen'].target = 0.7;
        this.states['mouthForm'].target = -0.6;
      } else if (c === 'i') {
        this.states['mouthOpen'].target = 0.35;
        this.states['mouthForm'].target = 0.95;
      } else if (c === 'e') {
        this.states['mouthOpen'].target = 0.60;
        this.states['mouthForm'].target = 0.8;
      } else if (c === 'u') {
        this.states['mouthOpen'].target = 0.25;
        this.states['mouthForm'].target = -0.7;
      }
      this.states['equalizerVolume'].target = 0.85 + Math.random() * 0.15;
    } else if (/[bcdfghjklmnpqrstvwxz]/.test(c)) {
      this.states['mouthOpen'].target = 0.18;
      this.states['mouthForm'].target = 0.2;
      this.states['equalizerVolume'].target = 0.3 + Math.random() * 0.25;
    }
  }

  public update(dt: number) {
    dt = Math.min(dt, 0.1);

    // 1. Procedural Breathing (Sine wave)
    this.breathPhase += dt * 1.8;
    const breathingPitch = Math.sin(this.breathPhase + 0.5) * 0.04;
    const breathingBodyY = Math.sin(this.breathPhase) * 0.02;
    this.states['chestBreath'].target = Math.sin(this.breathPhase) * 0.04;
    
    // 2. Periodic Blinking
    this.updateBlinking(dt);

    // 3. Eye Saccades
    this.updateSaccades(dt);

    // 4. Micro-movements
    this.updateMicroMovements(dt);

    // 5. Lip Sync & Speaking Gestures
    if (this.isSpeaking) {
      this.phonemeTimeout -= dt;
      
      // Wave spatula when speaking
      this.spatulaWavePhase += dt * 12;
      this.states['utensilRot'].target = Math.sin(this.spatulaWavePhase) * 0.25;
      this.states['armRY'].target = 0.6; // Raise arm when talking

      if (this.phonemeTimeout <= 0) {
        this.states['mouthOpen'].target = 0.0;
        this.states['equalizerVolume'].target = 0.0;
        this.isSpeaking = false;
      }
    } else {
      // Return to lazy resting sways
      this.states['utensilRot'].target = Math.sin(this.breathPhase * 0.5) * 0.05;
      
      // If happy, raise spatula slightly
      if (this.states['mouthForm'].target > 0.6) {
        this.states['armRY'].target = 0.5;
        this.spatulaWavePhase += dt * 8;
        this.states['utensilRot'].target = Math.sin(this.spatulaWavePhase) * 0.15;
      } else {
        this.states['armRY'].target = 0.1;
      }
    }

    // 6. Rig Velocities and Secondary Physics
    const headRollCurrent = this.states['headRoll'].current;
    const headYawCurrent = this.states['headYaw'].current;
    const bodyRollCurrent = this.states['bodyRoll'].current;
    const bodyYawCurrent = this.states['bodyYaw'].current;
    
    const rollSpeed = (headRollCurrent - this.lastHeadRoll) / dt;
    const yawSpeed = (headYawCurrent - this.lastHeadYaw) / dt;
    const bodyRollSpeed = (bodyRollCurrent - this.lastBodyRoll) / dt;
    const bodyYawSpeed = (bodyYawCurrent - this.lastBodyYaw) / dt;
    
    this.lastHeadRoll = headRollCurrent;
    this.lastHeadYaw = headYawCurrent;
    this.lastBodyRoll = bodyRollCurrent;
    this.lastBodyYaw = bodyYawCurrent;
    
    this.states['hairSwayL'].target = -headRollCurrent * 0.7 - headYawCurrent * 0.4 + Math.sin(this.breathPhase * 1.5) * 0.05;
    this.states['hairSwayR'].target = -headRollCurrent * 0.7 - headYawCurrent * 0.4 - Math.sin(this.breathPhase * 1.5) * 0.05;
    this.states['hairSwayBangs'].target = -headRollCurrent * 0.3 - headYawCurrent * 0.2 + Math.cos(this.breathPhase * 1.3) * 0.03;
    
    this.states['hatSway'].target = -headRollCurrent * 0.65 - headYawCurrent * 0.25 + Math.sin(this.breathPhase) * 0.02;
    this.states['scarfSway'].target = -bodyRollCurrent * 0.8 - bodyYawCurrent * 0.3;
    
    // Add velocity impulses
    this.states['hairSwayL'].velocity += rollSpeed * 0.15 - yawSpeed * 0.05;
    this.states['hairSwayR'].velocity += rollSpeed * 0.15 - yawSpeed * 0.05;
    this.states['hairSwayBangs'].velocity += rollSpeed * 0.08 - yawSpeed * 0.03;
    this.states['hatSway'].velocity += rollSpeed * 0.25 - yawSpeed * 0.08;
    this.states['scarfSway'].velocity += bodyRollSpeed * 0.22 - bodyYawSpeed * 0.06;

    // 7. Solve all springs
    for (const key in this.states) {
      const k = key as keyof RigParameters;
      const state = this.states[k];
      
      let settings = this.springSettings.general;
      if (k.startsWith('head')) settings = this.springSettings.head;
      else if (k.startsWith('body')) settings = this.springSettings.body;
      else if (k.startsWith('eyeBall')) settings = this.springSettings.eyes;
      else if (k.startsWith('mouth')) settings = this.springSettings.mouth;
      else if (k.startsWith('hair')) settings = this.springSettings.hair;
      else if (k.startsWith('arm')) settings = this.springSettings.arms;
      else if (k === 'hatSway') settings = this.springSettings.hat;
      else if (k === 'scarfSway') settings = this.springSettings.scarf;
      
      let target = state.target;
      if (k === 'headPitch') target += breathingPitch;
      if (k === 'bodyPitch') target += breathingBodyY;
      
      const solved = this.solveSpring(state.current, target, state.velocity, settings.stiffness, settings.damping, dt);
      state.current = solved.current;
      state.velocity = solved.velocity;
      
      if (k.includes('Open') || k === 'blush' || k === 'mouthOpen' || k === 'equalizerVolume' || k === 'pupilSize') {
        state.current = Math.max(0, Math.min(1.2, state.current)); // allow pupil scaling range
      } else {
        state.current = Math.max(-1.5, Math.min(1.5, state.current));
      }
    }
  }

  private solveSpring(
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
      return { current: target, velocity: 0 };
    }

    const omega0 = Math.sqrt(stiffness);
    const zeta = damping / (2 * omega0);

    let xT: number;
    let vT: number;

    const expTerm = Math.exp(-zeta * omega0 * dt);

    if (zeta < 1) {
      // Underdamped
      const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
      const cosTerm = Math.cos(omegaD * dt);
      const sinTerm = Math.sin(omegaD * dt);

      const c1 = x0;
      const c2 = (v0 + zeta * omega0 * x0) / omegaD;

      xT = expTerm * (c1 * cosTerm + c2 * sinTerm);
      vT = -zeta * omega0 * xT + expTerm * (-omegaD * c1 * sinTerm + omegaD * c2 * cosTerm);
    } else if (zeta === 1) {
      // Critically damped
      const c1 = x0;
      const c2 = v0 + omega0 * x0;

      xT = expTerm * (c1 + c2 * dt);
      vT = expTerm * (v0 - omega0 * c2 * dt);
    } else {
      // Overdamped
      const beta = omega0 * Math.sqrt(zeta * zeta - 1);
      const coshTerm = Math.cosh(beta * dt);
      const sinhTerm = Math.sinh(beta * dt);

      const c1 = x0;
      const c2 = (v0 + zeta * omega0 * x0) / beta;

      xT = expTerm * (c1 * coshTerm + c2 * sinhTerm);
      vT = -zeta * omega0 * xT + expTerm * (beta * c1 * sinhTerm + beta * c2 * coshTerm);
    }

    return { current: xT + target, velocity: vT };
  }

  private updateBlinking(dt: number) {
    this.blinkTimer -= dt;
    
    if (this.blinkState === 'open') {
      if (this.blinkTimer <= 0) {
        this.blinkState = 'closing';
        this.states['eyeLOpen'].target = 0.0;
        this.states['eyeROpen'].target = 0.0;
        this.blinkDuration = 0.07;
      }
    } else if (this.blinkState === 'closing') {
      this.blinkDuration -= dt;
      if (this.blinkDuration <= 0) {
        this.blinkState = 'opening';
        this.states['eyeLOpen'].target = 1.0;
        this.states['eyeROpen'].target = 1.0;
        this.blinkDuration = 0.10;
      }
    } else if (this.blinkState === 'opening') {
      this.blinkDuration -= dt;
      if (this.blinkDuration <= 0) {
        this.blinkState = 'open';
        this.blinkTimer = Math.random() * 3.5 + 2.5;
      }
    }
  }

  private updateSaccades(dt: number) {
    this.saccadeTimer -= dt;
    if (this.saccadeTimer <= 0) {
      const rand = Math.random();
      if (rand < 0.65) {
        this.states['eyeBallX'].target = 0.0;
        this.states['eyeBallY'].target = 0.0;
      } else if (rand < 0.90) {
        this.states['eyeBallX'].target = (Math.random() - 0.5) * 0.45;
        this.states['eyeBallY'].target = (Math.random() - 0.5) * 0.25;
      } else {
        this.states['eyeBallX'].target = (Math.random() - 0.5) * 0.9;
        this.states['eyeBallY'].target = (Math.random() - 0.5) * 0.45;
      }
      this.saccadeTimer = Math.random() * 2.2 + 0.8;
    }
  }

  private updateMicroMovements(dt: number) {
    this.microMoveTimer -= dt;
    if (this.microMoveTimer <= 0) {
      this.states['headYaw'].target += (Math.random() - 0.5) * 0.12;
      this.states['headPitch'].target += (Math.random() - 0.5) * 0.08;
      this.states['headRoll'].target += (Math.random() - 0.5) * 0.06;
      
      this.states['bodyYaw'].target = this.states['headYaw'].target * 0.25;
      this.states['bodyRoll'].target = -this.states['headRoll'].target * 0.15;
      
      this.states['headYaw'].target = Math.max(-0.35, Math.min(0.35, this.states['headYaw'].target));
      this.states['headPitch'].target = Math.max(-0.25, Math.min(0.25, this.states['headPitch'].target));
      this.states['headRoll'].target = Math.max(-0.18, Math.min(0.18, this.states['headRoll'].target));
      
      this.microMoveTimer = Math.random() * 1.8 + 1.2;
    }
  }

  public setEmotion(emotion: string, intensity: number = 1.0) {
    this.states['browLY'].target = 0.0;
    this.states['browRY'].target = 0.0;
    this.states['mouthForm'].target = 0.2;
    this.states['blush'].target = 0.0;
    this.states['eyeLOpen'].target = 1.0;
    this.states['eyeROpen'].target = 1.0;
    this.states['pupilSize'].target = 1.0;
    this.states['armRY'].target = 0.1;
    this.states['armLY'].target = 0.3;

    switch (emotion) {
      case 'joy':
        this.states['mouthForm'].target = 0.95 * intensity;
        this.states['browLY'].target = 0.25 * intensity;
        this.states['browRY'].target = 0.25 * intensity;
        this.states['headRoll'].target = 0.16 * intensity;
        this.states['blush'].target = 0.45 * intensity;
        break;
      case 'surprise':
        this.states['browLY'].target = 0.85 * intensity;
        this.states['browRY'].target = 0.85 * intensity;
        this.states['eyeLOpen'].target = 1.0;
        this.states['eyeROpen'].target = 1.0;
        this.states['headPitch'].target = 0.12 * intensity;
        this.states['pupilSize'].target = 0.55; // contract pupils on shock!
        break;
      case 'sorrow':
        this.states['mouthForm'].target = -0.85 * intensity;
        this.states['browLY'].target = -0.45 * intensity;
        this.states['browRY'].target = -0.45 * intensity;
        this.states['eyeBallY'].target = -0.35 * intensity;
        this.states['headPitch'].target = -0.16 * intensity;
        break;
      case 'anger':
        this.states['mouthForm'].target = -0.55 * intensity;
        this.states['browLY'].target = -0.85 * intensity;
        this.states['browRY'].target = -0.85 * intensity;
        this.states['headPitch'].target = -0.12 * intensity;
        this.states['blush'].target = 0.25 * intensity;
        break;
      case 'thinking':
        this.states['browLY'].target = 0.25 * intensity;
        this.states['browRY'].target = -0.35 * intensity;
        this.states['eyeBallX'].target = 0.55 * intensity;
        this.states['eyeBallY'].target = 0.35 * intensity;
        this.states['headYaw'].target = 0.22 * intensity;
        this.states['headPitch'].target = 0.08 * intensity;
        this.states['headRoll'].target = -0.12 * intensity;
        this.states['armRY'].target = 0.95; // Lift arm to touch chin!
        break;
      case 'neutral':
      default:
        break;
    }
  }

  public triggerAction(action: string) {
    const headS = this.states['headYaw'];
    const pitchS = this.states['headPitch'];
    const rollS = this.states['headRoll'];

    switch (action) {
      case 'nod':
        pitchS.velocity = 6.5;
        break;
      case 'shake_head':
        headS.velocity = 8.5;
        break;
      case 'laugh':
        pitchS.velocity = 5.5;
        rollS.velocity = 4.5;
        this.states['mouthForm'].target = 1.0;
        this.states['mouthOpen'].target = 0.85;
        this.states['armRY'].target = 0.8;
        this.spatulaWavePhase = 0;
        break;
      case 'look_left':
        this.states['eyeBallX'].target = -0.8;
        this.states['headYaw'].target = -0.35;
        break;
      case 'look_right':
        this.states['eyeBallX'].target = 0.8;
        this.states['headYaw'].target = 0.35;
        break;
      case 'look_center':
        this.states['eyeBallX'].target = 0.0;
        this.states['eyeBallY'].target = 0.0;
        this.states['headYaw'].target = 0.0;
        this.states['headPitch'].target = 0.0;
        this.states['headRoll'].target = 0.0;
        break;
      case 'blush':
        this.states['blush'].target = 0.95;
        break;
      case 'sigh':
        pitchS.velocity = -3.5;
        this.states['mouthOpen'].target = 0.45;
        setTimeout(() => { this.states['mouthOpen'].target = 0; }, 450);
        break;
      default:
        break;
    }
  }
}
