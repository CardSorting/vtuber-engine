import os
import re
import time
import gc
import json
import threading
from typing import Generator, Dict, Any, Callable
from llama_cpp import Llama
from animation_schema import validate_and_normalize_animation_data

class GemmaRunner:
    def __init__(self):
        self.model_id = "unsloth/gemma-4-E2B-it-GGUF"
        self.tokenizer = True  # Mocked to maintain interface compatibility
        self.model = None
        self.device = "metal"  # Default acceleration for macOS
        self.loading = False
        self.loaded = False
        self.progress = 0.0
        self.status = "Idle"
        self.lock = threading.Lock()
        
    def load_model_async(self, hf_token: str = None, progress_callback: Callable[[float, str], None] = None):
        """Loads the model in a background thread to keep the server responsive."""
        if self.loaded or self.loading:
            return
            
        def _target():
            self.loading = True
            self.status = "Initializing download..."
            self.progress = 5.0
            if progress_callback:
                progress_callback(self.progress, self.status)
                
            try:
                # De-allocate previous model if exists to free VRAM
                if self.model is not None:
                    print("Releasing previous GGUF model and running VRAM garbage collection...")
                    self.model = None
                    gc.collect()

                # Set HF token if provided
                if hf_token:
                    os.environ["HF_TOKEN"] = hf_token
                
                # Mock a smooth download progress since HF Hub download is blocking
                download_done = threading.Event()
                def _sim_progress():
                    p = 5.0
                    while not download_done.is_set():
                        # Slow increment from 5% to 90%
                        if p < 90.0:
                            p += (90.0 - p) * 0.05
                            self.progress = round(p, 1)
                            self.status = f"Downloading model checkpoints ({self.progress}%)..."
                            if progress_callback:
                                progress_callback(self.progress, self.status)
                        time.sleep(1.0)
                        
                progress_thread = threading.Thread(target=_sim_progress)
                progress_thread.daemon = True
                progress_thread.start()
                
                n_threads = max(1, os.cpu_count() // 2) if os.cpu_count() else 4
                
                try:
                    # Attempt GPU Metal acceleration
                    try:
                        # 1. Try loading locally first to bypass internet checks
                        self.model = Llama.from_pretrained(
                            repo_id=self.model_id,
                            filename="gemma-4-E2B-it-Q4_K_M.gguf",
                            n_gpu_layers=-1,
                            n_ctx=2048,
                            n_threads=n_threads,
                            chat_format="gemma",
                            verbose=False,
                            token=hf_token,
                            local_files_only=True
                        )
                    except Exception:
                        # 2. Cache miss, download with timeout and auto-retries
                        try:
                            self.model = Llama.from_pretrained(
                                repo_id=self.model_id,
                                filename="gemma-4-E2B-it-Q4_K_M.gguf",
                                n_gpu_layers=-1,
                                n_ctx=2048,
                                n_threads=n_threads,
                                chat_format="gemma",
                                verbose=False,
                                token=hf_token,
                                timeout=30.0,
                                max_retries=5
                            )
                        except Exception as load_err:
                            err_str = str(load_err).lower()
                            if "corrupt" in err_str or "invalid" in err_str or "eof" in err_str:
                                print("Detected corrupt GGUF file in cache. Retrying with force_download=True...")
                                self.model = Llama.from_pretrained(
                                    repo_id=self.model_id,
                                    filename="gemma-4-E2B-it-Q4_K_M.gguf",
                                    n_gpu_layers=-1,
                                    n_ctx=2048,
                                    n_threads=n_threads,
                                    chat_format="gemma",
                                    verbose=False,
                                    token=hf_token,
                                    force_download=True,
                                    timeout=30.0,
                                    max_retries=5
                                )
                            else:
                                raise load_err
                    self.device = "metal"
                except Exception as gpu_err:
                    print(f"GPU/Metal initialization failed ({gpu_err}), falling back to CPU...")
                    try:
                        # 1. Try loading locally on CPU first
                        self.model = Llama.from_pretrained(
                            repo_id=self.model_id,
                            filename="gemma-4-E2B-it-Q4_K_M.gguf",
                            n_gpu_layers=0,
                            n_ctx=2048,
                            n_threads=n_threads,
                            chat_format="gemma",
                            verbose=False,
                            token=hf_token,
                            local_files_only=True
                        )
                    except Exception:
                        # 2. Cache miss, download on CPU with timeout and retries
                        try:
                            self.model = Llama.from_pretrained(
                                repo_id=self.model_id,
                                filename="gemma-4-E2B-it-Q4_K_M.gguf",
                                n_gpu_layers=0,
                                n_ctx=2048,
                                n_threads=n_threads,
                                chat_format="gemma",
                                verbose=False,
                                token=hf_token,
                                timeout=30.0,
                                max_retries=5
                            )
                        except Exception as cpu_load_err:
                            err_str = str(cpu_load_err).lower()
                            if "corrupt" in err_str or "invalid" in err_str or "eof" in err_str:
                                print("Detected corrupt GGUF file on CPU load. Retrying with force_download=True...")
                                self.model = Llama.from_pretrained(
                                    repo_id=self.model_id,
                                    filename="gemma-4-E2B-it-Q4_K_M.gguf",
                                    n_gpu_layers=0,
                                    n_ctx=2048,
                                    n_threads=n_threads,
                                    chat_format="gemma",
                                    verbose=False,
                                    token=hf_token,
                                    force_download=True,
                                    timeout=30.0,
                                    max_retries=5
                                )
                            else:
                                raise cpu_load_err
                    self.device = "cpu"
                
                # Signal download thread to stop
                download_done.set()
                progress_thread.join()
                
                # Warmup inference
                self.progress = 95.0
                self.status = "Optimizing model buffers and running warmup..."
                if progress_callback:
                    progress_callback(self.progress, self.status)
                
                # Perform a 2-token dummy generation to compile Metal kernels
                try:
                    self.model.create_chat_completion(
                        messages=[{"role": "user", "content": "Hi"}],
                        max_tokens=2
                    )
                except Exception as warmup_err:
                    print(f"Warmup warning: {warmup_err}")
                
                self.progress = 100.0
                self.status = "Model loaded successfully!"
                self.loaded = True
                self.loading = False
                if progress_callback:
                    progress_callback(self.progress, self.status)
                    
            except Exception as e:
                download_done.set()
                self.loading = False
                self.status = f"Error: {str(e)}"
                self.progress = -1.0
                if progress_callback:
                    progress_callback(self.progress, self.status)
                    
        thread = threading.Thread(target=_target)
        thread.daemon = True
        thread.start()

    def close(self):
        """Explicitly release model weights and run VRAM garbage collection."""
        if self.model is not None:
            print("Closing Gemma GGUF model and freeing VRAM...")
            self.model = None
            gc.collect()
            self.loaded = False

    def generate_stream(self, prompt: str, history: list, cancel_event: threading.Event = None) -> Generator[Dict[str, Any], None, None]:
        """Generates a stream of responses from the live model."""
        if not self.loaded or self.model is None:
            raise RuntimeError("Gemma 4 model is not loaded in memory.")

        # Build prompt history
        system_content = (
            "You are the autonomous movement, physics, and animation processor for Chef Gemma, a holographic VTuber character confined behind a glass screen.\n"
            "Your sole responsibility is to decide Chef Gemma's physical adjustments, posture, weight shifts, facial expressions, and joint orientations to make her animation feel organic, responsive, and incredibly life-like.\n"
            "On each response, you must write a daydream monologue (visible response, English & Italian mix) expressing your cooking thoughts, coordinate geometries, and cyber counter-top awareness.\n"
            "Immediately following the monologue, you MUST write exactly one JSON animation block enclosed inside <animation>...</animation>.\n\n"
            "The JSON structure inside <animation>...</animation> MUST strictly follow this schema:\n"
            "{\n"
            "  \"emotion\": {\"name\": \"EMOTION_NAME\", \"intensity\": 0.0-1.0, \"hold_ms\": 100-10000},\n"
            "  \"actions\": [{\"type\": \"ACTION_NAME\", \"intensity\": 0.0-1.0, \"delay_ms\": 0-5000}]\n"
            "}\n\n"
            "Allowed EMOTION_NAME values: joy, surprise, sorrow, anger, thinking, excited, embarrassed, smug, tired, scared, neutral\n"
            "Allowed ACTION_NAME values: nod, shake_head, laugh, blush, sigh, wink_left, wink_right, shrug, gasp, yawn, bounce\n\n"
            "Rules for Animation selection:\n"
            "1. You must select only from the allowlisted emotion and action names.\n"
            "2. Never output parameter identifiers, spring values, or raw javascript.\n"
            "3. Use actions selectively. Do not attach an action to every sentence; prefer a single meaningful action over a list of decorative ones.\n"
            "4. Example: winking when teasing, yawning when tired, gasping on surprise.\n\n"
            "Example output 1:\n"
            "Devo calibrare the exact heat vector of this holographic stove. Mamma mia, the flour coordinate values are scattering!\n\n"
            "<animation>\n"
            "{\"emotion\": {\"name\": \"excited\", \"intensity\": 0.85}, \"actions\": [{\"type\": \"bounce\", \"intensity\": 0.65}]}\n"
            "</animation>\n\n"
            "Example output 2:\n"
            "A cup of digital saffron, a pinch of code... and now we let the soufflé rise. Spero che non superi the buffer limit, or it will collapse.\n\n"
            "<animation>\n"
            "{\"emotion\": {\"name\": \"tired\", \"intensity\": 0.7}, \"actions\": [{\"type\": \"yawn\", \"intensity\": 0.85, \"delay_ms\": 150}]}\n"
            "</animation>"
        )

        messages = []
        trimmed_history = history[-4:]
        for msg in trimmed_history:
            messages.append(msg)
            
        combined_prompt = f"[System Instructions]\n{system_content}\n\n[User Request]\n{prompt}"
        messages.append({"role": "user", "content": combined_prompt})
        
        in_animation = False
        animation_accumulated = ""
        dialogue_accumulated = ""
        full_text = ""
        parsed_index = 0
        dialogue_started = False
        
        self.lock.acquire()
        try:
            response_stream = self.model.create_chat_completion(
                messages=messages,
                max_tokens=512,
                temperature=0.85,
                top_p=0.92,
                repeat_penalty=1.15,
                stream=True
            )
            
            for chunk in response_stream:
                if cancel_event and cancel_event.is_set():
                    break
                
                delta = chunk["choices"][0]["delta"]
                if "content" in delta:
                    text = delta["content"]
                    full_text += text
                    
                    while parsed_index < len(full_text):
                        if cancel_event and cancel_event.is_set():
                            break
                            
                        if in_animation:
                            # Look for </animation> tag
                            if full_text[parsed_index:].startswith("</animation>"):
                                in_animation = False
                                parsed_index += len("</animation>")
                                
                                # Validate and extract JSON
                                try:
                                    raw_json = json.loads(animation_accumulated.strip())
                                    validated = validate_and_normalize_animation_data(raw_json)
                                    
                                    # Yield validated triggers
                                    if validated.get("emotion"):
                                        yield {
                                            "type": "emotion",
                                            "emotion": validated["emotion"]["name"],
                                            "intensity": validated["emotion"]["intensity"]
                                        }
                                    for act in validated.get("actions", []):
                                        yield {
                                            "type": "action",
                                            "action": act["type"]
                                        }
                                except Exception as err:
                                    print(f"[PARSER ERROR] Failed to parse/validate animation JSON: {err}")
                                    # Fallback neutral
                                    yield {"type": "emotion", "emotion": "neutral", "intensity": 1.0}
                                
                                animation_accumulated = ""
                            else:
                                animation_accumulated += full_text[parsed_index]
                                parsed_index += 1
                        else:
                            # Look for <animation> tag starting
                            if full_text[parsed_index:].startswith("<animation>"):
                                in_animation = True
                                parsed_index += len("<animation>")
                                
                                # Close dialogue stream
                                if dialogue_started:
                                    yield {"type": "thought_end", "content": dialogue_accumulated.strip()}
                                    dialogue_started = False
                            else:
                                # Dialogue stream character
                                char = full_text[parsed_index]
                                if not dialogue_started:
                                    yield {"type": "thought_start", "content": ""}
                                    dialogue_started = True
                                
                                dialogue_accumulated += char
                                yield {"type": "thought_delta", "content": char}
                                parsed_index += 1

            # Cleanup flush at end of stream
            if dialogue_started:
                yield {"type": "thought_end", "content": dialogue_accumulated.strip()}
                
            if in_animation and animation_accumulated.strip():
                # Stream cut off mid-animation: try parsing whatever was accumulated
                try:
                    # Append missing brace if cut off
                    cleaned = animation_accumulated.strip()
                    if not cleaned.endswith("}"):
                        cleaned += "}"
                    raw_json = json.loads(cleaned)
                    validated = validate_and_normalize_animation_data(raw_json)
                    if validated.get("emotion"):
                        yield {
                            "type": "emotion",
                            "emotion": validated["emotion"]["name"],
                            "intensity": validated["emotion"]["intensity"]
                        }
                    for act in validated.get("actions", []):
                        yield {
                            "type": "action",
                            "action": act["type"]
                        }
                except Exception:
                    pass
                                    
        finally:
            self.lock.release()
            if cancel_event:
                cancel_event.set()
