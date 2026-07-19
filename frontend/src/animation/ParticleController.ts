import type { PhysicalAction } from "./AnimationTypes";

export interface Particle {
  id: number;
  x: number;
  y: number;
  char: string;
  color: string;
  size: number;
  vx: number;
  vy: number;
  alpha: number;
  rotation: number;
  vRot: number;
  gravity?: number;
}

export class ParticleController {
  private particles: Particle[] = [];
  private nextId = 0;
  private maxParticles = 60;
  private activeTheme = "pink-cyan";

  constructor() {}

  public getParticles(): Particle[] {
    return this.particles;
  }

  public setTheme(theme: string) {
    this.activeTheme = theme;
  }

  public clear() {
    this.particles = [];
  }

  /**
   * Spawn a burst of particles at coordinates.
   */
  public spawnBurst(type: string, x: number, y: number, count = 6) {
    let options = ["✨", "🍳", "🧁", "⚡"];
    let color = "var(--neon-cyan)";
    let gravity = 30.0;

    if (type === "heart") {
      options = ["💖", "💝", "💕", "💗"];
      color = "var(--neon-pink)";
    } else if (type === "steam") {
      options = ["💨", "☁️", "💭"];
      color = "rgba(255,255,255,0.45)";
      gravity = -20.0; // steam rises!
    } else if (type === "music") {
      options = ["🎵", "🎶", "🎼", "🎹"];
      color = "var(--neon-purple)";
      gravity = 10.0;
    } else if (type === "sleep") {
      options = ["💤", "💤", "💭"];
      color = "rgba(168, 85, 247, 0.65)";
      gravity = -10.0;
    } else if (type === "question") {
      options = ["❓", "❔", "💬"];
      color = "var(--neon-cyan)";
    } else if (type === "exclamation") {
      options = ["❗️", "⚡", "💥"];
      color = "var(--neon-red)";
    } else if (type === "arrow") {
      options = ["⬆️", "🔼", "✨"];
      color = "var(--neon-green)";
      gravity = -40.0; // float up fast
    }

    const themeColor = this.activeTheme === "hacker-green" ? "var(--neon-green)" 
      : this.activeTheme === "solar-amber" ? "var(--neon-orange)" 
      : this.activeTheme === "ocean-blue" ? "var(--neon-blue)" 
      : color;

    // Constrain total active particles
    if (this.particles.length >= this.maxParticles) {
      this.particles = this.particles.slice(-this.maxParticles / 2);
    }

    for (let i = 0; i < count; i++) {
      const char = options[Math.floor(Math.random() * options.length)];
      this.particles.push({
        id: this.nextId++,
        x: x + (Math.random() - 0.5) * 20.0,
        y: y + (Math.random() - 0.5) * 15.0,
        char,
        color: themeColor,
        size: 12.0 + Math.random() * 14.0,
        vx: (Math.random() - 0.5) * 160.0,
        vy: type === "steam" || type === "sleep" ? -30.0 - Math.random() * 50.0 : -60.0 - Math.random() * 120.0,
        alpha: 1.0,
        rotation: Math.random() * 360.0,
        vRot: (Math.random() - 0.5) * 220.0,
        gravity
      });
    }
  }

  /**
   * Translates an action transition start event to a burst of matching particles.
   */
  public handleActionTrigger(action: PhysicalAction, headYaw: number, headPitch: number) {
    const hx = 200 + headYaw * 32;
    const hy = 220 - headPitch * 24;

    switch (action) {
      case "laugh":
        this.spawnBurst("music", hx, hy + 60, 8);
        break;
      case "sigh":
        this.spawnBurst("steam", hx, hy + 80, 6);
        break;
      case "blush":
        this.spawnBurst("heart", hx, hy + 40, 10);
        break;
      case "wink_left":
      case "wink_right":
        this.spawnBurst("heart", hx, hy + 20, 5);
        break;
      case "shrug":
        this.spawnBurst("question", hx, hy + 40, 6);
        break;
      case "gasp":
        this.spawnBurst("exclamation", hx, hy + 30, 8);
        break;
      case "yawn":
        this.spawnBurst("sleep", hx, hy + 70, 5);
        break;
      case "bounce":
        this.spawnBurst("arrow", hx, hy + 100, 7);
        break;
    }
  }

  /**
   * Updates all active particles' positions, applying gravity and alpha fades.
   */
  public update(dt: number) {
    this.particles = this.particles
      .map(p => {
        const grav = p.gravity !== undefined ? p.gravity : 30.0;
        return {
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          vy: p.vy + grav * dt,
          rotation: p.rotation + p.vRot * dt,
          alpha: p.alpha - 0.82 * dt
        };
      })
      .filter(p => p.alpha > 0.05);
  }
}
