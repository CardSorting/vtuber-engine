import type { 
  EmotionName, 
  EmotionProfile, 
  PhysicalAction, 
  ActionDefinition, 
  AnimationQuality, 
  QualityProfile 
} from "./AnimationTypes";

export const SPRING_PROFILES = {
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

export const QUALITY_PROFILES: Record<AnimationQuality, QualityProfile> = {
  economy: {
    simulationHz: 60,
    maxSubSteps: 3,
  },
  standard: {
    simulationHz: 120,
    maxSubSteps: 6,
  },
  high: {
    simulationHz: 240,
    maxSubSteps: 8,
  },
};

export const EMOTION_PROFILES: Record<EmotionName, EmotionProfile> = {
  neutral: {
    name: "neutral",
    targets: {
      browLY: 0.0,
      browRY: 0.0,
      mouthForm: 0.2,
      blush: 0.0,
      eyeLOpen: 1.0,
      eyeROpen: 1.0,
      pupilSize: 1.0,
      armRY: 0.1,
      armLY: 0.3
    },
    breathingSpeedMultiplier: 1.0,
    breathingAmplitudeMultiplier: 1.0,
    motionAmplitude: 1.0
  },
  joy: {
    name: "joy",
    targets: {
      mouthForm: 0.95,
      browLY: 0.25,
      browRY: 0.25,
      headRoll: 0.16,
      blush: 0.45,
      eyeLOpen: 1.0,
      eyeROpen: 1.0,
      pupilSize: 1.05
    },
    breathingSpeedMultiplier: 1.15,
    breathingAmplitudeMultiplier: 1.2,
    motionAmplitude: 1.25
  },
  surprise: {
    name: "surprise",
    targets: {
      browLY: 0.85,
      browRY: 0.85,
      eyeLOpen: 1.15,
      eyeROpen: 1.15,
      headPitch: 0.12,
      pupilSize: 0.55
    },
    breathingSpeedMultiplier: 1.4,
    breathingAmplitudeMultiplier: 1.5,
    motionAmplitude: 1.3
  },
  sorrow: {
    name: "sorrow",
    targets: {
      mouthForm: -0.85,
      browLY: -0.45,
      browRY: -0.45,
      eyeBallY: -0.35,
      headPitch: -0.16
    },
    breathingSpeedMultiplier: 0.75,
    breathingAmplitudeMultiplier: 0.8,
    motionAmplitude: 0.65
  },
  anger: {
    name: "anger",
    targets: {
      mouthForm: -0.55,
      browLY: -0.85,
      browRY: -0.85,
      headPitch: -0.12,
      blush: 0.25
    },
    breathingSpeedMultiplier: 1.6,
    breathingAmplitudeMultiplier: 1.4,
    motionAmplitude: 1.1
  },
  thinking: {
    name: "thinking",
    targets: {
      browLY: 0.25,
      browRY: -0.35,
      eyeBallX: 0.55,
      eyeBallY: 0.35,
      headYaw: 0.22,
      headPitch: 0.08,
      headRoll: -0.12,
      armRY: 0.95
    },
    breathingSpeedMultiplier: 0.85,
    breathingAmplitudeMultiplier: 0.75,
    motionAmplitude: 0.7
  },
  excited: {
    name: "excited",
    targets: {
      mouthForm: 1.0,
      browLY: 0.7,
      browRY: 0.7,
      eyeLOpen: 1.1,
      eyeROpen: 1.1,
      pupilSize: 1.1,
      blush: 0.6,
      headPitch: 0.1,
      headRoll: 0.2
    },
    breathingSpeedMultiplier: 1.5,
    breathingAmplitudeMultiplier: 1.6,
    motionAmplitude: 1.5
  },
  embarrassed: {
    name: "embarrassed",
    targets: {
      blush: 0.95,
      eyeBallX: -0.4,
      eyeBallY: -0.5,
      headPitch: -0.15,
      headRoll: -0.2,
      browLY: -0.15,
      browRY: -0.15,
      mouthForm: 0.4
    },
    breathingSpeedMultiplier: 1.3,
    breathingAmplitudeMultiplier: 1.1,
    motionAmplitude: 0.8
  },
  smug: {
    name: "smug",
    targets: {
      eyeLOpen: 0.78,
      eyeROpen: 0.78,
      browLY: 0.4,
      browRY: -0.2,
      mouthForm: 0.75,
      headRoll: 0.15,
      headPitch: 0.15,
      headYaw: -0.1
    },
    breathingSpeedMultiplier: 0.9,
    breathingAmplitudeMultiplier: 0.85,
    motionAmplitude: 0.9
  },
  tired: {
    name: "tired",
    targets: {
      eyeLOpen: 0.55,
      eyeROpen: 0.55,
      browLY: -0.3,
      browRY: -0.3,
      headPitch: -0.18,
      bodyPitch: -0.15,
      mouthForm: -0.1
    },
    breathingSpeedMultiplier: 0.65,
    breathingAmplitudeMultiplier: 0.6,
    motionAmplitude: 0.5
  },
  scared: {
    name: "scared",
    targets: {
      pupilSize: 0.5,
      eyeLOpen: 1.2,
      eyeROpen: 1.2,
      browLY: 0.65,
      browRY: 0.65,
      headPitch: -0.1,
      headYaw: -0.15,
      bodyPitch: -0.1,
      blush: 0.1
    },
    breathingSpeedMultiplier: 1.8,
    breathingAmplitudeMultiplier: 1.3,
    motionAmplitude: 1.4
  }
};

export const ACTION_DEFINITIONS: Record<PhysicalAction, ActionDefinition> = {
  nod: {
    type: "nod",
    priority: 3,
    channels: ["head", "body"],
    durationMs: [350, 450],
    attackRatio: 0.25,
    holdRatio: 0.25,
    releaseRatio: 0.5,
    cooldownMs: 800,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "restart",
    springImpulses: { headPitch: 6.5 }
  },
  shake_head: {
    type: "shake_head",
    priority: 3,
    channels: ["head", "body"],
    durationMs: [450, 550],
    attackRatio: 0.2,
    holdRatio: 0.3,
    releaseRatio: 0.5,
    cooldownMs: 1000,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "restart",
    springImpulses: { headYaw: 8.5 }
  },
  laugh: {
    type: "laugh",
    priority: 4,
    channels: ["head", "mouth", "arms"],
    durationMs: [800, 1200],
    attackRatio: 0.15,
    holdRatio: 0.5,
    releaseRatio: 0.35,
    cooldownMs: 1500,
    interruptPolicy: "higher-priority",
    retriggerPolicy: "restart",
    springImpulses: { headPitch: 5.5, headRoll: 4.5 },
    targetOverrides: { mouthForm: 1.0, mouthOpen: 0.85, armRY: 0.8 }
  },
  blush: {
    type: "blush",
    priority: 2,
    channels: ["particles"],
    durationMs: [1200, 2000],
    attackRatio: 0.2,
    holdRatio: 0.6,
    releaseRatio: 0.2,
    cooldownMs: 2000,
    interruptPolicy: "always",
    retriggerPolicy: "extend",
    targetOverrides: { blush: 0.95 }
  },
  sigh: {
    type: "sigh",
    priority: 3,
    channels: ["head", "mouth"],
    durationMs: [700, 900],
    attackRatio: 0.3,
    holdRatio: 0.3,
    releaseRatio: 0.4,
    cooldownMs: 1200,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "restart",
    springImpulses: { headPitch: -3.5 },
    targetOverrides: { mouthOpen: 0.45 }
  },
  wink_left: {
    type: "wink_left",
    priority: 5,
    channels: ["eyelids", "eyes"],
    durationMs: [300, 400],
    attackRatio: 0.2,
    holdRatio: 0.4,
    releaseRatio: 0.4,
    cooldownMs: 800,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "ignore",
    targetOverrides: { eyeLOpen: 0.0, eyeROpen: 1.0, eyeBallX: 0.1 }
  },
  wink_right: {
    type: "wink_right",
    priority: 5,
    channels: ["eyelids", "eyes"],
    durationMs: [300, 400],
    attackRatio: 0.2,
    holdRatio: 0.4,
    releaseRatio: 0.4,
    cooldownMs: 800,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "ignore",
    targetOverrides: { eyeROpen: 0.0, eyeLOpen: 1.0, eyeBallX: -0.1 }
  },
  shrug: {
    type: "shrug",
    priority: 3,
    channels: ["shoulders", "torso", "arms", "head"],
    durationMs: [800, 1100],
    attackRatio: 0.25,
    holdRatio: 0.4,
    releaseRatio: 0.35,
    cooldownMs: 1500,
    interruptPolicy: "same-or-higher",
    retriggerPolicy: "restart",
    targetOverrides: { armLY: 0.75, armRY: 0.65, bodyPitch: -0.08, headRoll: 0.1 }
  },
  gasp: {
    type: "gasp",
    priority: 5,
    channels: ["head", "eyes", "eyelids", "mouth", "torso"],
    durationMs: [600, 900],
    attackRatio: 0.15,
    holdRatio: 0.4,
    releaseRatio: 0.45,
    cooldownMs: 1200,
    interruptPolicy: "higher-priority",
    retriggerPolicy: "restart",
    springImpulses: { headPitch: 4.0, headRoll: -1.5 },
    targetOverrides: { eyeLOpen: 1.2, eyeROpen: 1.2, mouthOpen: 0.8, mouthForm: -0.5, bodyPitch: -0.1 }
  },
  yawn: {
    type: "yawn",
    priority: 3,
    channels: ["head", "eyelids", "mouth", "torso"],
    durationMs: [1500, 2200],
    attackRatio: 0.3,
    holdRatio: 0.45,
    releaseRatio: 0.25,
    cooldownMs: 3000,
    interruptPolicy: "higher-priority",
    retriggerPolicy: "ignore",
    springImpulses: { headPitch: 2.5 },
    targetOverrides: { eyeLOpen: 0.0, eyeROpen: 0.0, mouthOpen: 0.9, mouthForm: -0.2, bodyPitch: -0.05 }
  },
  bounce: {
    type: "bounce",
    priority: 2,
    channels: ["body", "torso"],
    durationMs: [500, 700],
    attackRatio: 0.2,
    holdRatio: 0.2,
    releaseRatio: 0.6,
    cooldownMs: 1000,
    interruptPolicy: "always",
    retriggerPolicy: "stack",
    springImpulses: { chestBreath: 0.08, bodyPitch: 3.5 }
  }
};
