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
    head: { stiffness: 95, damping: 9.0 },
    body: { stiffness: 50, damping: 7.5 },
    eyes: { stiffness: 260, damping: 15.0 },
    mouth: { stiffness: 180, damping: 15.0 },
    hair: { stiffness: 55, damping: 2.8 },
    hat: { stiffness: 45, damping: 2.5 },
    scarf: { stiffness: 60, damping: 3.0 },
    arms: { stiffness: 45, damping: 9.0 },
    general: { stiffness: 80, damping: 10.0 }
  };

  private states: Record<keyof RigParameters, SpringState>;
  
  // Procedural timers & ambient variables
  private breathPhase = 0;
  private blinkTimer = 0;
  private blinkDuration = 0;
  private blinkState: 'open' | 'closing' | 'opening' = 'open';
  
  private saccadeTimer = 0;
  private microMoveTimer = 0;

  // Ambient attention offsets & Lissajous variables
  private ambientHeadYaw = 0;
  private ambientHeadPitch = 0;
  private ambientHeadRoll = 0;
  private targetHeadYawOffset = 0;
  private targetHeadPitchOffset = 0;
  private targetHeadRollOffset = 0;
  private ambientBodyYaw = 0;
  private ambientBodyPitch = 0;
  private targetBodyYawOffset = 0;
  private targetBodyPitchOffset = 0;
  private ambientEyeX = 0;
  private ambientEyeY = 0;
  
  // Speaking status
  public isSpeaking = false;
  private phonemeTimeout = 0;
  private spatulaWavePhase = 0; // waves when speaking or happy
  private phonemeQueue: Array<{ char: string; duration: number }> = [];
  private mouthCloseDelay = 0;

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
    
    this.ambientHeadYaw = 0;
    this.ambientHeadPitch = 0;
    this.ambientHeadRoll = 0;
    this.targetHeadYawOffset = 0;
    this.targetHeadPitchOffset = 0;
    this.targetHeadRollOffset = 0;
    this.ambientBodyYaw = 0;
    this.ambientBodyPitch = 0;
    this.targetBodyYawOffset = 0;
    this.targetBodyPitchOffset = 0;
    this.ambientEyeX = 0;
    this.ambientEyeY = 0;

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
    this.isSpeaking = true;
    this.phonemeQueue = []; // Clear current word queue
    this.phonemeTimeout = 0.25;
    this.applyPhonemeShape(char);
  }

  public speakWord(word: string, rate: number = 1.0) {
    this.isSpeaking = true;
    this.phonemeQueue = [];
    this.mouthCloseDelay = 0; // Cancel close delay on new word
    
    // Add natural head-nod and posture emphasis impulse on word start
    const isVowelEmphasis = /^[aeiou]/i.test(word);
    this.states['headPitch'].current += (isVowelEmphasis ? 0.08 : 0.04);
    this.states['headYaw'].current += (Math.random() - 0.5) * 0.03;
    this.states['bodyYaw'].current -= (Math.random() - 0.5) * 0.02;

    const w = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return;

    // Durations adjusted by speed rate
    const D_VOWEL = 0.09 / rate;
    const D_DIPHTHONG = 0.14 / rate;
    const D_CONSONANT = 0.05 / rate;
    const D_BILABIAL = 0.04 / rate;

    let i = 0;
    while (i < w.length) {
      // 1. Italian & English Complex digraphs/rules (3-character check)
      if (i + 2 < w.length) {
        const triple = w.substr(i, 3);
        // Italian soft C/G (e.g. cia, gio) -> "ch" / "j" sound
        if (['cia', 'cio', 'ciu', 'cie', 'gia', 'gio', 'giu', 'gie'].includes(triple)) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.3 });
          i += 3;
          continue;
        }
        // Italian gli (e.g. tag-lia-telle)
        if (triple === 'gli') {
          this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
          i += 3;
          continue;
        }
      }

      if (i + 1 < w.length) {
        const pair = w.substr(i, 2);
        
        // Vowel digraphs (English & Italian)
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
        
        // Italian hard CH/GH (e.g. che, chi, ghe, ghi -> pronounced 'k', 'g')
        if (['ch', 'gh'].includes(pair)) {
          this.phonemeQueue.push({ char: 'k', duration: D_CONSONANT });
          i += 2;
          continue;
        }
        
        // Italian soft SC (e.g. sce, sci -> pronounced 'sh')
        if (pair === 'sc' && ['e', 'i'].includes(w[i + 2] || '')) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }

        // Italian gn (e.g. gnocchi -> palatal nasal)
        if (pair === 'gn') {
          this.phonemeQueue.push({ char: 's', duration: D_CONSONANT });
          i += 2;
          continue;
        }

        // Italian soft C/G (e.g. ce, ci, ge, gi -> pronounced 'ch', 'j')
        if (['ce', 'ci', 'ge', 'gi'].includes(pair)) {
          this.phonemeQueue.push({ char: 'ch', duration: D_CONSONANT * 1.2 });
          i += 2;
          continue;
        }

        // Standard English consonant digraphs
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
        
        // Double letters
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
    
    this.phonemeTimeout = 0; // Trigger immediately in update loop
  }

  public applyPhonemeShape(phoneme: string) {
    const c = phoneme.toLowerCase();
    
    // Check vowels
    if (/[aeiouy]/.test(c[0])) {
      const first = c[0];
      if (first === 'a') {
        this.states['mouthOpen'].target = 0.95;
        this.states['mouthForm'].target = 0.4;
      } else if (first === 'o') {
        this.states['mouthOpen'].target = 0.75;
        this.states['mouthForm'].target = -0.6;
      } else if (first === 'i') {
        this.states['mouthOpen'].target = 0.35;
        this.states['mouthForm'].target = 0.95;
      } else if (first === 'e') {
        this.states['mouthOpen'].target = 0.65;
        this.states['mouthForm'].target = 0.8;
      } else if (first === 'u') {
        this.states['mouthOpen'].target = 0.25;
        this.states['mouthForm'].target = -0.85;
      } else if (first === 'y') {
        this.states['mouthOpen'].target = 0.35;
        this.states['mouthForm'].target = 0.6;
      }
      this.states['equalizerVolume'].target = 0.85 + Math.random() * 0.15;
    } else {
      switch (c) {
        case 'm':
          this.states['mouthOpen'].target = 0.02; // pressed closed lips
          this.states['mouthForm'].target = 0.15;
          break;
        case 'f':
          this.states['mouthOpen'].target = 0.12;
          this.states['mouthForm'].target = 0.25;
          break;
        case 'w':
          this.states['mouthOpen'].target = 0.2;
          this.states['mouthForm'].target = -0.5;
          break;
        case 'ch':
          this.states['mouthOpen'].target = 0.28;
          this.states['mouthForm'].target = -0.15;
          break;
        case 's':
        case 'th':
          this.states['mouthOpen'].target = 0.18;
          this.states['mouthForm'].target = 0.35;
          break;
        case 'k':
        default:
          this.states['mouthOpen'].target = 0.22;
          this.states['mouthForm'].target = 0.25;
          break;
      }
      this.states['equalizerVolume'].target = 0.3 + Math.random() * 0.15;
    }
  }

  public update(dt: number) {
    dt = Math.min(dt, 0.1);

    // 1. Procedural Breathing (Sine wave with organic speed variance)
    const breathSpeed = 1.8 + Math.sin(this.breathPhase * 0.15) * 0.3;
    this.breathPhase += dt * breathSpeed;
    const breathingPitch = Math.sin(this.breathPhase + 0.5) * 0.04;
    const breathingBodyY = Math.sin(this.breathPhase) * 0.02;
    this.states['chestBreath'].target = Math.sin(this.breathPhase) * 0.04;
    
    // 2. Periodic Blinking
    this.updateBlinking(dt);

    // 3. Eye Saccades (creates minor ambient micro-adjustments)
    this.updateSaccades(dt);

    // 4. Micro-movements (attention shifts)
    this.updateMicroMovements(dt);

    // 5. Lip Sync & Speaking Gestures
    if (this.isSpeaking) {
      // Wave spatula when speaking
      this.spatulaWavePhase += dt * 12;
      this.states['utensilRot'].target = Math.sin(this.spatulaWavePhase) * 0.25;
      this.states['armRY'].target = 0.6; // Raise arm when talking

      // Only handle automatic phoneme timeouts if they were scheduled
      if (this.phonemeTimeout > 0 || this.phonemeQueue.length > 0) {
        this.phonemeTimeout -= dt;
        if (this.phonemeTimeout <= 0) {
          if (this.phonemeQueue.length > 0) {
            const next = this.phonemeQueue.shift();
            if (next) {
              this.applyPhonemeShape(next.char);
              this.phonemeTimeout = next.duration;
            }
          } else {
            // Initiate co-articulation close delay to prevent mouth slamming shut
            this.mouthCloseDelay = 0.15;
            this.states['mouthOpen'].target = 0.08; // slightly relaxed open
            this.states['equalizerVolume'].target = 0.0;
          }
        }
      }

      // Count down co-articulation delay
      if (this.mouthCloseDelay > 0) {
        this.mouthCloseDelay -= dt;
        if (this.mouthCloseDelay <= 0) {
          this.states['mouthOpen'].target = 0.0;
          this.states['equalizerVolume'].target = 0.0;
          this.isSpeaking = false;
        }
      }

      // Apply vocal micro-tremors (speech jiggle) to simulate speech muscle/jaw oscillation
      if (this.states['mouthOpen'].target > 0.1 && this.mouthCloseDelay <= 0) {
        const speechWobble = Math.sin(this.breathPhase * 6.5) * 0.035 + (Math.random() - 0.5) * 0.02;
        this.states['mouthOpen'].target += speechWobble;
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
      
      // Combine base target with smooth procedural and ambient offsets
      let target = state.target;
      
      if (k === 'headYaw') {
        target += this.ambientHeadYaw + Math.sin(this.breathPhase * 0.3) * 0.03;
      }
      if (k === 'headPitch') {
        target += this.ambientHeadPitch + breathingPitch + Math.cos(this.breathPhase * 0.25) * 0.02;
      }
      if (k === 'headRoll') {
        target += this.ambientHeadRoll + Math.sin(this.breathPhase * 0.17) * 0.02;
      }
      if (k === 'bodyYaw') {
        // Body trails head yaw smoothly and responds to ambient body yaw offsets
        target += this.ambientBodyYaw + this.states['headYaw'].current * 0.2 + Math.sin(this.breathPhase * 0.2) * 0.02;
      }
      if (k === 'bodyPitch') {
        // Body trails ambient pitch offsets
        target += this.ambientBodyPitch + breathingBodyY + Math.cos(this.breathPhase * 0.15) * 0.01;
      }
      if (k === 'bodyRoll') {
        // Body rolls opposite of head roll to maintain weight center of gravity (and offsets by ambient head roll in opposition!)
        target += -this.states['headRoll'].current * 0.15 + (this.ambientHeadRoll * -0.5);
      }
      if (k === 'eyeBallX') {
        target += this.ambientEyeX;
      }
      if (k === 'eyeBallY') {
        target += this.ambientEyeY;
      }
      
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
      // Tiny micro-saccades around the base gaze point
      const rand = Math.random();
      if (rand < 0.7) {
        this.ambientEyeX = 0;
        this.ambientEyeY = 0;
      } else {
        // Very small gaze shifts
        this.ambientEyeX = (Math.random() - 0.5) * 0.12;
        this.ambientEyeY = (Math.random() - 0.5) * 0.08;
      }
      this.saccadeTimer = Math.random() * 2.5 + 1.0;
    }
  }

  private updateMicroMovements(dt: number) {
    this.microMoveTimer -= dt;
    if (this.microMoveTimer <= 0) {
      // Soft ambient attention shifts (looking slightly around)
      const rand = Math.random();
      if (rand < 0.2) {
        this.targetHeadYawOffset = 0;
        this.targetHeadPitchOffset = 0;
        this.targetHeadRollOffset = 0;
        this.targetBodyYawOffset = 0;
        this.targetBodyPitchOffset = 0;
      } else {
        // High-frequency, expressive micro yaw, pitch, roll and body offsets sways
        this.targetHeadYawOffset = (Math.random() - 0.5) * 0.32;
        this.targetHeadPitchOffset = (Math.random() - 0.5) * 0.20;
        this.targetHeadRollOffset = this.targetHeadYawOffset * -0.25;
        this.targetBodyYawOffset = this.targetHeadYawOffset * 0.35;
        this.targetBodyPitchOffset = this.targetHeadPitchOffset * 0.25;
      }
      // Shuffle sways every 1.2 to 2.8 seconds for an extremely active and responsive resting posture
      this.microMoveTimer = Math.random() * 1.6 + 1.2;
    }

    // Smoothly low-pass filter all the ambient attention offsets with faster interpolation speed
    const interpSpeed = dt * 4.5;
    this.ambientHeadYaw += (this.targetHeadYawOffset - this.ambientHeadYaw) * interpSpeed;
    this.ambientHeadPitch += (this.targetHeadPitchOffset - this.ambientHeadPitch) * interpSpeed;
    this.ambientHeadRoll += (this.targetHeadRollOffset - this.ambientHeadRoll) * interpSpeed;
    this.ambientBodyYaw += (this.targetBodyYawOffset - this.ambientBodyYaw) * interpSpeed;
    this.ambientBodyPitch += (this.targetBodyPitchOffset - this.ambientBodyPitch) * interpSpeed;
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
