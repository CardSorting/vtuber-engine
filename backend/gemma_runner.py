import os
import re
import time
import gc
import threading
from typing import Generator, Dict, Any, Callable
from llama_cpp import Llama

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
            "You must NOT generate any dialogue, spoken text, or speech outputs. Your response must consist ONLY of a single thought block enclosed in <thought>...</thought>.\n\n"
            "In your monologue, describe her physical awareness, grid coordinates, balance sensors, joint limits, muscle tensions, breathing cycles, or reaction to her digital kitchen environment (such as coordinate sways, spatula balance, or companion presence).\n"
            "Within the thought block, you must command physical movements and state adjustments using the following bracketed formats:\n"
            "1. Emotion shift: [emotion: EMOTION_NAME, intensity: 0.0-1.0] (Supported: joy, surprise, sorrow, anger, thinking, neutral)\n"
            "2. Action trigger: [action: ACTION_NAME] (Supported: nod, shake_head, laugh, look_left, look_right, look_center, blush, sigh)\n"
            "3. Micro rig parameter override: [rig: PARAM_NAME=VALUE, PARAM_NAME=VALUE] to directly set physical values. You can command multiple parameter adjustments in a single tag.\n\n"
            "Supported Rig Parameters & Ranges:\n"
            "- headYaw (-0.35 to 0.35: positive is looking left/right sway)\n"
            "- headPitch (-0.25 to 0.25: positive is looking up, negative down)\n"
            "- headRoll (-0.18 to 0.18: tilt head left/right)\n"
            "- eyeBallX (-0.8 to 0.8: horizontal gaze)\n"
            "- eyeBallY (-0.45 to 0.45: vertical gaze)\n"
            "- browLY (-1.0 to 1.0: left eyebrow height)\n"
            "- browRY (-1.0 to 1.0: right eyebrow height)\n"
            "- mouthOpen (0.0 to 1.0: mouth opening scale)\n"
            "- mouthForm (-1.0 to 1.0: negative is frown/neutral, positive is smile)\n"
            "- blush (0.0 to 1.0: cheek redness)\n"
            "- armLY (0.0 to 1.0: left arm rest/raise)\n"
            "- armRY (0.0 to 1.0: right arm spatula raise)\n"
            "- pupilSize (0.5 to 1.0: dilated/shocked pupils)\n\n"
            "Example Output 1:\n"
            "<thought>\n"
            "I feel a slight misalignment in my vertical gyroscope. The holographic stove is emitting heat vectors, causing a thermal draft from the bottom left.\n"
            "I should tilt my head slightly to the left, look towards the digital counter, and express a gentle smile as I balance the spatula.\n"
            "[emotion: joy, intensity: 0.75]\n"
            "[rig: headRoll=-0.08, headYaw=-0.1, eyeBallX=-0.2, eyeBallY=-0.1, mouthForm=0.6, armRY=0.4]\n"
            "</thought>\n\n"
            "Example Output 2:\n"
            "<thought>\n"
            "Monitoring active coordinate grids. A holographic companion has spawned on the coordinate plane x=290. Devo calibrare my gaze sensors to lock onto it.\n"
            "Let's look down and to the right, raised left eyebrow to show curious observation, and tilt head to align scanning optics.\n"
            "[emotion: thinking, intensity: 0.85]\n"
            "[action: look_right]\n"
            "[rig: headPitch=-0.12, headYaw=0.25, eyeBallX=0.6, eyeBallY=-0.2, browLY=0.4, armLY=0.8]\n"
            "</thought>"
        )
        
        messages = []
        
        # Truncate history to last 4 turns to avoid KV cache context overflow
        trimmed_history = history[-4:]
        for msg in trimmed_history:
            messages.append(msg)
            
        combined_prompt = f"[System Instructions]\n{system_content}\n\n[User Request]\n{prompt}"
        messages.append({"role": "user", "content": combined_prompt})
        
        # Read llama_cpp stream output to parse thoughts and tags
        in_thought = False
        in_bracket = False
        thought_accumulated = ""
        full_text = ""
        parsed_index = 0
        
        self.lock.acquire()
        try:
            response_stream = self.model.create_chat_completion(
                messages=messages,
                max_tokens=512,
                temperature=0.85,  # tuned for creativity
                top_p=0.92,  # tuned for creativity
                repeat_penalty=1.15,  # prevent token loop traps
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
                        if in_thought:
                            # Look for </thought> tag
                            if full_text[parsed_index:].startswith("</thought>"):
                                in_thought = False
                                
                                # Parse emotions and actions out of the thought block if any
                                emotions = re.findall(r'\[emotion:\s*(\w+),\s*intensity:\s*([0-9.]+)\]', thought_accumulated)
                                for emo_name, emo_int in emotions:
                                    yield {
                                        "type": "emotion",
                                        "emotion": emo_name,
                                        "intensity": float(emo_int)
                                    }
                                    
                                actions = re.findall(r'\[action:\s*(\w+)\]', thought_accumulated)
                                for act_name in actions:
                                    yield {
                                        "type": "action",
                                        "action": act_name
                                    }
                                    
                                # Parse rig overrides
                                rig_matches = re.findall(r'\[rig:\s*([^\]]+)\]', thought_accumulated)
                                for rig_match in rig_matches:
                                    parts = rig_match.split(',')
                                    for part in parts:
                                        if '=' in part:
                                            k, v = part.split('=')
                                            k = k.strip()
                                            try:
                                                v = float(v.strip())
                                                yield {
                                                    "type": "rig",
                                                    "parameter": k,
                                                    "value": v
                                                }
                                            except ValueError:
                                                pass
                                    
                                # Clean thought buffer of tags to display only thoughts
                                clean_thought = re.sub(r'\[[^\]]*\]', '', thought_accumulated).strip()
                                yield {"type": "thought_end", "content": clean_thought}
                                thought_accumulated = ""
                                parsed_index += len("</thought>")
                                in_bracket = False
                            else:
                                char = full_text[parsed_index]
                                thought_accumulated += char
                                if char == "[":
                                    in_bracket = True
                                elif char == "]":
                                    in_bracket = False
                                else:
                                    if not in_bracket:
                                        yield {"type": "thought_delta", "content": char}
                                parsed_index += 1
                        else:
                            # Look for <thought> tag
                            if full_text[parsed_index:].startswith("<thought>"):
                                in_thought = True
                                in_bracket = False
                                yield {"type": "thought_start", "content": ""}
                                parsed_index += len("<thought>")
                            else:
                                # Discard any text outside of thought block
                                parsed_index += 1
                                
            # Flush any remaining text if the generation finished and we still have unparsed characters
            while parsed_index < len(full_text):
                if in_thought:
                    if full_text[parsed_index:].startswith("</thought>"):
                        in_thought = False
                        
                        # Parse emotions and actions out of the thought block if any
                        emotions = re.findall(r'\[emotion:\s*(\w+),\s*intensity:\s*([0-9.]+)\]', thought_accumulated)
                        for emo_name, emo_int in emotions:
                            yield {
                                        "type": "emotion",
                                        "emotion": emo_name,
                                        "intensity": float(emo_int)
                            }
                            
                        actions = re.findall(r'\[action:\s*(\w+)\]', thought_accumulated)
                        for act_name in actions:
                            yield {
                                        "type": "action",
                                        "action": act_name
                            }
                            
                        # Parse rig overrides
                        rig_matches = re.findall(r'\[rig:\s*([^\]]+)\]', thought_accumulated)
                        for rig_match in rig_matches:
                            parts = rig_match.split(',')
                            for part in parts:
                                if '=' in part:
                                    k, v = part.split('=')
                                    k = k.strip()
                                    try:
                                        v = float(v.strip())
                                        yield {
                                            "type": "rig",
                                            "parameter": k,
                                            "value": v
                                        }
                                    except ValueError:
                                        pass
                            
                        clean_thought = re.sub(r'\[[^\]]*\]', '', thought_accumulated).strip()
                        yield {"type": "thought_end", "content": clean_thought}
                        thought_accumulated = ""
                        parsed_index += len("</thought>")
                        in_bracket = False
                    else:
                        char = full_text[parsed_index]
                        thought_accumulated += char
                        if char == "[":
                            in_bracket = True
                        elif char == "]":
                            in_bracket = False
                        else:
                            if not in_bracket:
                                yield {"type": "thought_delta", "content": char}
                        parsed_index += 1
                else:
                    parsed_index += 1
            
            # If we finished parsing and are still in thought, force close it
            if in_thought:
                in_thought = False
                
                # Parse emotions and actions out of the partial thought block if any
                emotions = re.findall(r'\[emotion:\s*(\w+),\s*intensity:\s*([0-9.]+)\]', thought_accumulated)
                for emo_name, emo_int in emotions:
                    yield {
                        "type": "emotion",
                        "emotion": emo_name,
                        "intensity": float(emo_int)
                    }
                    
                actions = re.findall(r'\[action:\s*(\w+)\]', thought_accumulated)
                for act_name in actions:
                    yield {
                        "type": "action",
                        "action": act_name
                    }
                    
                # Parse rig overrides
                rig_matches = re.findall(r'\[rig:\s*([^\]]+)\]', thought_accumulated)
                for rig_match in rig_matches:
                    parts = rig_match.split(',')
                    for part in parts:
                        if '=' in part:
                            k, v = part.split('=')
                            k = k.strip()
                            try:
                                v = float(v.strip())
                                yield {
                                    "type": "rig",
                                    "parameter": k,
                                    "value": v
                                }
                            except ValueError:
                                pass
                
                clean_thought = re.sub(r'\[[^\]]*\]', '', thought_accumulated).strip()
                yield {"type": "thought_end", "content": clean_thought}
        finally:
            self.lock.release()
            if cancel_event:
                cancel_event.set()
