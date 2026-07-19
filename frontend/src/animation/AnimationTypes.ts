export interface RigParameters {
  headYaw: number;
  headPitch: number;
  headRoll: number;
  
  bodyYaw: number;
  bodyPitch: number;
  bodyRoll: number;

  eyeLOpen: number;
  eyeROpen: number;
  eyeBallX: number;
  eyeBallY: number;
  
  browLY: number;
  browRY: number;
  
  mouthOpen: number;
  mouthForm: number;
  
  blush: number;
  
  hairSwayL: number;
  hairSwayR: number;
  hairSwayBangs: number;
  hatSway: number;
  scarfSway: number;
  equalizerVolume: number;

  armLY: number;
  armRY: number;
  utensilRot: number;
  pupilSize: number;
  chestBreath: number;
}

export type RigParameterId = keyof RigParameters;

export interface SpringState {
  current: number;
  target: number;
  velocity: number;
}

export type AnimationChannel =
  | "eyes"
  | "eyelids"
  | "eyebrows"
  | "pupils"
  | "mouth"
  | "head"
  | "shoulders"
  | "torso"
  | "arms"
  | "body"
  | "particles";

export type AnimationSource =
  | "base"
  | "idle"
  | "gaze"
  | "emotion"
  | "lipsync"
  | "action"
  | "manual"
  | "safety";

export type BlendMode = "set" | "add" | "multiply" | "max" | "min";

export interface ParameterContribution {
  parameter: RigParameterId;
  value: number;
  weight: number;
  priority: number;
  blendMode: BlendMode;
  source: AnimationSource;
}

export type EmotionName =
  | "joy"
  | "surprise"
  | "sorrow"
  | "anger"
  | "thinking"
  | "excited"
  | "embarrassed"
  | "smug"
  | "tired"
  | "scared"
  | "neutral";

export type PhysicalAction =
  | "nod"
  | "shake_head"
  | "laugh"
  | "blush"
  | "sigh"
  | "wink_left"
  | "wink_right"
  | "shrug"
  | "gasp"
  | "yawn"
  | "bounce";

export interface EmotionProfile {
  name: EmotionName;
  targets: Partial<Record<RigParameterId, number>>;
  breathingSpeedMultiplier?: number;
  breathingAmplitudeMultiplier?: number;
  motionAmplitude?: number;
}

export interface ActionDefinition {
  type: PhysicalAction;
  priority: number;
  channels: AnimationChannel[];
  durationMs: [number, number]; // [min, max]
  attackRatio: number;
  holdRatio: number;
  releaseRatio: number;
  cooldownMs: number;
  interruptPolicy: "never" | "higher-priority" | "same-or-higher" | "always";
  retriggerPolicy: "ignore" | "restart" | "extend" | "stack";
  springImpulses?: Partial<Record<RigParameterId, number>>;
  targetOverrides?: Partial<Record<RigParameterId, number>>;
}

export interface ActionInstance {
  id: string;
  type: PhysicalAction;
  intensity: number;
  startedAt: number;
  durationMs: number;
  seed: number;
  source: "ai" | "manual" | "speech" | "system";
}

export interface AudioFeatureFrame {
  timestamp: number;
  rms: number;
  peak: number;
  envelope: number;
  onsetStrength: number;
  voicedProbability?: number;
  spectralEnergyLow?: number;
  spectralEnergyHigh?: number;
}

export type AnimationQuality = "economy" | "standard" | "high";

export interface QualityProfile {
  simulationHz: number;
  maxSubSteps: number;
}

export interface TelemetryData {
  fps: number;
  stepsPerFrame: number;
  droppedSteps: number;
  simulationDuration: number;
  renderDuration: number;
  mixingDuration: number;
  audioFeatureAge: number;
  audioToMouthLatency: number;
  commandToActionLatency: number;
  activeActionCount: number;
  particleCount: number;
  invalidParameterCorrections: number;
  aiCommandParseFailures: number;
  transportSequenceGaps: number;
}

export interface EmotionIntent {
  name: EmotionName;
  intensity: number;
  fadeInMs: number;
  holdMs: number;
  fadeOutMs: number;
  source: "ai" | "manual" | "system";
}

export interface ActionIntent {
  type: PhysicalAction;
  intensity: number;
  durationMs?: number;
  delayMs?: number;
  source: "ai" | "manual" | "speech" | "system";
}

export interface ManualOverrideIntent {
  parameter: RigParameterId;
  value: number;
  active: boolean;
}

export interface ConfigurationIntent {
  enableMicLipSync: boolean;
  enableDaydreamLoop: boolean;
  quality: AnimationQuality;
  theme: string;
}

export interface StateSnapshot {
  timestamp: number;
  emotion: EmotionName;
  intensity: number;
  parameters: RigParameters;
}

export type AnimationBusPayload =
  | { type: "emotion"; data: EmotionIntent }
  | { type: "action"; data: ActionIntent }
  | { type: "manual"; data: ManualOverrideIntent }
  | { type: "config"; data: ConfigurationIntent }
  | { type: "snapshot"; data: StateSnapshot }
  | { type: "text"; data: { content: string } }
  | { type: "thought_clear" }
  | { type: "spawn_creature"; data: any }
  | { type: "despawn_creature" }
  | { type: "reset" };

export interface AnimationBusMessage {
  version: 1;
  sequence: number;
  issuedAt: number;
  sourceId: string;
  seed: number;
  payload: AnimationBusPayload;
}
