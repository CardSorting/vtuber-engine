import { AnimationRuntime } from "../animation/AnimationRuntime";
import type { RigParameters, RigParameterId, EmotionName, PhysicalAction } from "../animation/AnimationTypes";

export type { RigParameters };

export class AnimationHarness {
  private runtime: AnimationRuntime;
  
  // Backward compatibility phoneme queue
  private phonemeQueue: Array<{ char: string; duration: number }> = [];
  private phonemeTimeout = 0.0;
  private mouthCloseDelay = 0.0;

  constructor() {
    this.runtime = new AnimationRuntime();
  }

  public get isSpeaking(): boolean {
    return this.runtime.isSpeaking;
  }

  public set isSpeaking(value: boolean) {
    this.runtime.isSpeaking = value;
  }

  public reset() {
    this.runtime.reset();
    this.phonemeQueue = [];
    this.phonemeTimeout = 0.0;
    this.mouthCloseDelay = 0.0;
  }

  public setTarget(param: keyof RigParameters, value: number) {
    this.runtime.setManualParameter(param as RigParameterId, value);
  }

  public getParameters(): RigParameters {
    return this.runtime.getParameters();
  }

  public speakPhoneme(char: string) {
    this.runtime.isSpeaking = true;
    this.phonemeQueue = [];
    this.phonemeTimeout = 0.25;
    this.applyPhonemeShape(char);
  }

  public speakWord(word: string, rate = 1.0) {
    this.runtime.isSpeaking = true;
    this.phonemeQueue = [];
    this.mouthCloseDelay = 0;
    
    // Add natural head-nod and posture emphasis impulse on word start
    const isVowelEmphasis = /^[aeiou]/i.test(word);
    this.runtime.triggerAction(isVowelEmphasis ? "nod" : "bounce", 0.5, "speech");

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
    // Forward viseme translation to runtime LipSyncController
    this.runtime["lipSyncController"].setViseme(phoneme, 150);
  }

  /**
   * Translates update ticks.
   */
  public update(dt: number) {
    // Handle phoneme queue timing compatible behavior
    if (this.runtime.isSpeaking) {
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
            this.mouthCloseDelay = 0.15;
            this.runtime["lipSyncController"].reset();
          }
        }
      }

      if (this.mouthCloseDelay > 0) {
        this.mouthCloseDelay -= dt;
        if (this.mouthCloseDelay <= 0) {
          this.runtime.isSpeaking = false;
        }
      }
    }

    // Call update on the new runtime (which will run the fixed steps/accumulator under the hood)
    // Uses performance.now() to maintain real-world clock time
    this.runtime.update(performance.now(), null);
  }

  public setEmotion(emotion: string, intensity = 1.0) {
    // Map string emotion to typed target
    let mapped = emotion.toLowerCase();
    if (mapped === "joy") mapped = "joy";
    this.runtime.setEmotion(mapped as EmotionName, intensity);
  }

  public triggerAction(action: string) {
    let mapped = action.toLowerCase();
    this.runtime.triggerAction(mapped as PhysicalAction);
  }
}
