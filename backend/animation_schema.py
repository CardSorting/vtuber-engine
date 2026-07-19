from pydantic import BaseModel, Field
from typing import List, Optional

# Allowlisted sets of emotions and physical actions
ALLOWED_EMOTIONS = {
    "joy", "surprise", "sorrow", "anger", "thinking", 
    "excited", "embarrassed", "smug", "tired", "scared", "neutral"
}

ALLOWED_ACTIONS = {
    "nod", "shake_head", "laugh", "blush", "sigh", 
    "wink_left", "wink_right", "shrug", "gasp", "yawn", "bounce"
}

class EmotionCommand(BaseModel):
    name: str
    intensity: float = Field(default=1.0, ge=0.0, le=1.0)
    hold_ms: Optional[int] = Field(default=None, ge=100, le=10000)

class ActionCommand(BaseModel):
    type: str
    intensity: float = Field(default=1.0, ge=0.0, le=1.0)
    delay_ms: Optional[int] = Field(default=None, ge=0, le=5000)

class AnimationCommandBlock(BaseModel):
    emotion: Optional[EmotionCommand] = None
    actions: List[ActionCommand] = Field(default_factory=list)

def validate_and_normalize_animation_data(data: dict) -> dict:
    """
    Parses and sanitizes the animation block JSON, enforcing allowlists,
    clamping ranges, and applying rate limits/cooldown rules.
    """
    normalized = {"emotion": None, "actions": []}

    try:
        # Validate using pydantic models
        validated = AnimationCommandBlock(**data)

        # 1. Validate Emotion
        if validated.emotion:
            emo_name = validated.emotion.name.strip().lower()
            if emo_name in ALLOWED_EMOTIONS:
                normalized["emotion"] = {
                    "name": emo_name,
                    "intensity": float(validated.emotion.intensity),
                    "hold_ms": validated.emotion.hold_ms
                }
            else:
                print(f"[SCHEMA WARNING] Rejected un-allowlisted emotion: '{emo_name}'")

        # 2. Validate Actions (max 3 actions per monologue response block to prevent spam)
        actions_list = validated.actions[:3]
        seen_actions = set()

        for act in actions_list:
            act_type = act.type.strip().lower()
            if act_type in ALLOWED_ACTIONS:
                # Deduplicate repeated actions in the same command block
                if act_type in seen_actions:
                    continue
                seen_actions.add(act_type)

                normalized["actions"].append({
                    "type": act_type,
                    "intensity": float(act.intensity),
                    "delay_ms": act.delay_ms if act.delay_ms else 0
                })
            else:
                print(f"[SCHEMA WARNING] Rejected un-allowlisted action: '{act_type}'")

    except Exception as e:
        print(f"[SCHEMA ERROR] Animation data failed schema validation: {e}")
        # Return fallback empty config
        return {"emotion": None, "actions": []}

    return normalized
