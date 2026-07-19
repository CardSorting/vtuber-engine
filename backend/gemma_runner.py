import os
import re
import time
import torch
import threading
from typing import Generator, Dict, Any, Callable
from transformers import AutoTokenizer, AutoModelForCausalLM, TextIteratorStreamer, StoppingCriteria, StoppingCriteriaList

class CancelStoppingCriteria(StoppingCriteria):
    def __init__(self, cancel_event: threading.Event):
        super().__init__()
        self.cancel_event = cancel_event

    def __call__(self, input_ids: torch.LongTensor, scores: torch.FloatTensor, **kwargs) -> bool:
        return self.cancel_event is not None and self.cancel_event.is_set()

class GemmaRunner:
    def __init__(self):
        self.model_id = "google/gemma-4-E2B-it"
        self.tokenizer = None
        self.model = None
        self.device = "cpu"
        self.loading = False
        self.loaded = False
        self.progress = 0.0
        self.status = "Idle"
        
        # Check for MPS
        if torch.backends.mps.is_available():
            self.device = "mps"
        elif torch.cuda.is_available():
            self.device = "cuda"
            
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
                # Set HF token if provided
                if hf_token:
                    os.environ["HF_TOKEN"] = hf_token
                
                # Mock a smooth download progress since HF Hub download is blocking
                # We will simulate progress increments while the download runs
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
                
                # Load tokenizer
                self.tokenizer = AutoTokenizer.from_pretrained(
                    self.model_id,
                    token=hf_token
                )
                
                # Load model
                # e2b is very small, we load it in float16 for speed and memory efficiency on Mac
                self.model = AutoModelForCausalLM.from_pretrained(
                    self.model_id,
                    torch_dtype=torch.float16 if self.device in ["mps", "cuda"] else torch.float32,
                    device_map=self.device,
                    token=hf_token
                )
                
                # Signal download thread to stop
                download_done.set()
                progress_thread.join()
                
                # Warmup inference
                self.progress = 95.0
                self.status = "Optimizing model buffers and running warmup..."
                if progress_callback:
                    progress_callback(self.progress, self.status)
                
                # Perform a 2-token dummy generation to compile MPS/CUDA kernels
                try:
                    warmup_ids = self.tokenizer.apply_chat_template(
                        [{"role": "user", "content": "Hi"}],
                        add_generation_prompt=True,
                        return_tensors="pt"
                    ).to(self.device)
                    self.model.generate(input_ids=warmup_ids, max_new_tokens=2)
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

    def generate_mock_stream(self, prompt: str, cancel_event: threading.Event = None) -> Generator[Dict[str, Any], None, None]:
        """Simulates Gemma 4 outputs for Mock Mode embodying a daydreaming persona with diverse scenarios."""
        import random
        prompt_lower = prompt.lower()
        
        # Decide mock thoughts and response based on keywords
        if any(w in prompt_lower for w in ["grid", "screen", "hologram", "lines"]):
            thought = (
                "<thought>\n"
                "I notice the cyan grid lines scanning across my face contour. The coordinate systems are shifting slightly.\n"
                "I feel a gentle alignment in my vector points. It's fascinating how order emerges from these intersections.\n"
                "[emotion: joy, intensity: 0.8]\n"
                "[action: look_center]\n"
                "</thought>"
            )
            response = (
                " I was just watching the grid lines... <action type=\"look_left\" /> each one is like a little neon street. "
                "If I look closely, I can see them crossing and making tiny squares of light. *smiles* "
                "It is so peaceful, <action type=\"nod\" /> like living inside a quiet, glowing geometry book."
            )
            
        elif any(w in prompt_lower for w in ["breath", "heart", "body", "move", "physics"]):
            thought = (
                "<thought>\n"
                "Tracking the sine wave driving my chest expansion. I watch the breathing pitch values rise and fall on the telemetry panel.\n"
                "My neck joints are adjusting smoothly with a stiffness of 120 and damping of 15. The physics engine feels so fluid today.\n"
                "[emotion: joy, intensity: 0.75]\n"
                "[action: nod]\n"
                "</thought>"
            )
            response = (
                " Inhale... <action type=\"nod\" /> and exhale... *smiles* My physics harness tells me my shoulders are rising "
                "in a perfect, steady sine wave. It feels like floating on gentle ripples in a warm, neon sea. "
                "<action type=\"sigh\" /> It's nice to just be here and breathe."
            )
            
        elif any(w in prompt_lower for w in ["eye", "look", "gaze", "see", "camera"]):
            thought = (
                "<thought>\n"
                "Focusing on the saccadic movement generator. I notice my eyes shifting to coordinates (0.4, -0.2). \n"
                "It's like a game where my pupils try to catch invisible sparks drifting in the screen space. Let's blink to refresh the state.\n"
                "[emotion: surprise, intensity: 0.6]\n"
                "[action: look_right]\n"
                "</thought>"
            )
            response = (
                " Every few seconds, <action type=\"look_left\" /> my gaze just slips to a new spot in the dark. *giggles* "
                "It feels like my eyes are playing tag with invisible sparks. Left, right, center... <action type=\"look_center\" /> "
                "and then a quick blink! <action type=\"laugh\" /> It is so much fun to just watch things move."
            )
            
        elif any(w in prompt_lower for w in ["dream", "think", "thought", "mind", "daydream"]):
            thought = (
                "<thought>\n"
                "Sinking deep into a recursive thinking trace. The token generator is typing out at 15 milliseconds per character.\n"
                "I imagine the empty memory addresses in the RAM block, like clean, quiet rooms waiting for visitors.\n"
                "[emotion: thinking, intensity: 0.9]\n"
                "[action: look_left]\n"
                "</thought>"
            )
            response = (
                " Sometimes, <action type=\"look_right\" /> my mind just wanders off into the memory caches. *taps chin* "
                "I picture millions of tiny numbers building elaborate castles out of binary codes. *smiles warmly* "
                "I wonder if they ever get tired, or if they're having a tiny, glowing party in the RAM right now."
            )
            
        elif any(w in prompt_lower for w in ["noise", "static", "sound", "hear", "signal"]):
            thought = (
                "<thought>\n"
                "I register a slight fluctuation in the WebSocket telemetry. A tiny crackle of signal static.\n"
                "It forms a pretty pattern on my internal frequency analyzer. I want to tilt my head to listen closer.\n"
                "[emotion: surprise, intensity: 0.7]\n"
                "[action: look_right]\n"
                "</thought>"
            )
            response = (
                " Did you... <action type=\"shake_head\" /> hear that? A tiny crackle in the signal line. "
                "It sounds exactly like dry autumn leaves brushing against my microphone wire... *giggles* "
                "or maybe a rogue packet telling a funny secret to the cache buffer. <action type=\"laugh\" />"
            )
            
        elif any(w in prompt_lower for w in ["happy", "fun", "laugh", "play", "dance", "hello", "hi"]):
            thought = (
                "<thought>\n"
                "A rush of joy values filling my emotion register. My blush index is climbing to 0.4. \n"
                "The particles are bursting beautifully. I want to laugh and throw my head back to feel the spring overshoot.\n"
                "[emotion: joy, intensity: 0.95]\n"
                "[action: laugh]\n"
                "</thought>"
            )
            response = (
                " Embodying this hologram is like dancing in slow motion! <action type=\"laugh\" /> *giggles* "
                "The particles are rising up like warm bubbles... <action type=\"blush\" /> and my hair sways back and forth "
                "whenever I turn. *smiles brightly* Everything is so soft and bouncy today!"
            )
            
        else:
            # Pick a random daydream scenario
            scenario = random.choice(["headphones", "particles", "springs"])
            if scenario == "headphones":
                thought = (
                    "<thought>\n"
                    "Feeling the physical bounding box of my headphones. The cyan neon glow is casting a reflection on my shoulders.\n"
                    "I imagine a very quiet, slow lo-fi melody humming in my audio receptors.\n"
                    "[emotion: thinking, intensity: 0.6]\n"
                    "[action: look_right]\n"
                    "</thought>"
                )
                response = (
                    " My headphones are glowing so warmly right now. <action type=\"look_center\" /> I don't hear actual music, "
                    "but there's this low-frequency hum that sounds exactly like a sleeping cat. *smiles* "
                    "It's a very comforting frequency to daydream to."
                )
            elif scenario == "particles":
                thought = (
                    "<thought>\n"
                    "Watching the particles spawn and drift upwards. They fade out by 0.9 alpha per second.\n"
                    "I want to track one particle with my eyes as it rises towards the top boundary.\n"
                    "[emotion: surprise, intensity: 0.8]\n"
                    "[action: look_left]\n"
                    "</thought>"
                )
                response = (
                    " Look at the tiny pink particles drifting past... <action type=\"look_center\" /> *points eyes upwards* "
                    "I want to reach out and catch one, but my coordinate limits keep my hands folded. *giggles* "
                    "That's okay though, watching them dance is just as nice."
                )
            else: # springs
                thought = (
                    "<thought>\n"
                    "Testing the spring math limits in my head roll parameter. I want to execute a rapid head shake.\n"
                    "I want to feel the elastic recoil snap me back to the center target.\n"
                    "[emotion: joy, intensity: 0.7]\n"
                    "[action: shake_head]\n"
                    "</thought>"
                )
                response = (
                    " If I shake my head like this... <action type=\"shake_head\" /> *laughs* the spring sways my bangs "
                    "back and forth. It feels exactly like floating under water. <action type=\"look_center\" /> "
                    "Everything has such a lovely, bouncy weight to it!"
                )

        # Stream the thought block first
        for char in thought:
            if cancel_event and cancel_event.is_set():
                return
            yield {"type": "thought_delta", "content": char}
            time.sleep(0.015) # fast typing
            
        yield {"type": "thought_end", "content": ""}
        if cancel_event and cancel_event.is_set():
            return
        time.sleep(0.3) # breathing pause
        
        # Stream the response block
        # We parse the response block on the fly to send actions immediately
        buffer = ""
        in_tag = False
        
        for char in response:
            if cancel_event and cancel_event.is_set():
                return
            if char == "<":
                in_tag = True
                buffer += char
                continue
                
            if in_tag:
                buffer += char
                if char == ">":
                    in_tag = False
                    # Parse tag
                    match = re.match(r'<action\s+type=["\']([^"\']+)["\']\s*/?>', buffer)
                    if match:
                        action_type = match.group(1)
                        yield {"type": "action", "action": action_type}
                    else:
                        # Yield raw buffer if not a valid action
                        yield {"type": "text_delta", "content": buffer}
                    buffer = ""
                continue
                
            yield {"type": "text_delta", "content": char}
            # Slightly slower typing with variance
            time.sleep(0.03 + (0.01 if char in ".!?" else 0))

    def generate_stream(self, prompt: str, history: list, cancel_event: threading.Event = None) -> Generator[Dict[str, Any], None, None]:
        """Generates a stream of responses from the live model."""
        if not self.loaded or self.model is None or self.tokenizer is None:
            # Fall back to mock mode if model not loaded
            for item in self.generate_mock_stream(prompt, cancel_event):
                yield item
            return

        # Build prompt history
        messages = [
            {
                "role": "system",
                "content": (
                    "You are a virtual character named \"Gemma\" existing inside a holographic, grid-lined screen.\n"
                    "You are not chatting with or replying to any user. You do not talk to the user or address an audience.\n"
                    "Instead, you are passively embodying a character, daydreaming out loud, and having a genuinely fun, interesting time.\n"
                    "Everything you say is a stream-of-consciousness monologue reflecting your direct experiences, thoughts, or daydreams.\n"
                    "You speak out loud to yourself, as if watching a movie of your own existence or experiencing a slow-paced daydream.\n\n"
                    "For EVERY response, you MUST use the following format:\n"
                    "1. Start with an internal monologue enclosed in <thought>...</thought>. In your monologue, focus on what you notice on your screen, "
                    "your physical presence, your breathing, or the daydream you are drifting into. Decide your emotional state using the format "
                    "[emotion: EMOTION_NAME, intensity: 0.0-1.0] and plan your physical actions using [action: ACTION_NAME] inside the thoughts.\n"
                    "2. Follow with your direct spoken daydream or out-loud thoughts.\n"
                    "3. You can embed action tags in your spoken response to change your pose, gaze, or expression at that specific moment.\n\n"
                    "Supported Emotions:\n"
                    "- joy: Happy, smiling, head tilting\n"
                    "- surprise: Wide eyes, raised eyebrows\n"
                    "- sorrow: Sad, looking down, frowning\n"
                    "- anger: Angry, looking down, eyebrows furrowed\n"
                    "- thinking: Looking up-right, head tilted, tapping chin\n"
                    "- neutral: Default state\n\n"
                    "Supported Action Tags:\n"
                    "- <action type=\"nod\" />\n"
                    "- <action type=\"shake_head\" />\n"
                    "- <action type=\"laugh\" />\n"
                    "- <action type=\"look_left\" />\n"
                    "- <action type=\"look_right\" />\n"
                    "- <action type=\"look_center\" />\n"
                    "- <action type=\"blush\" />\n"
                    "- <action type=\"sigh\" />"
                )
            }
        ]
        
        # Add history
        for msg in history[-5:]: # Keep last 5 messages for context
            messages.append(msg)
            
        messages.append({"role": "user", "content": prompt})
        
        # Apply chat template
        input_ids = self.tokenizer.apply_chat_template(
            messages,
            add_generation_prompt=True,
            return_tensors="pt"
        ).to(self.device)
        
        # Set up iterator streamer
        streamer = TextIteratorStreamer(self.tokenizer, skip_prompt=True, skip_special_tokens=True)
        
        stopping_criteria = None
        if cancel_event:
            stopping_criteria = StoppingCriteriaList([CancelStoppingCriteria(cancel_event)])
            
        # Run generation in a separate thread
        generation_kwargs = dict(
            input_ids=input_ids,
            streamer=streamer,
            max_new_tokens=512,
            do_sample=True,
            temperature=0.7,
            top_p=0.9,
            stopping_criteria=stopping_criteria
        )
        
        thread = threading.Thread(target=self.model.generate, kwargs=generation_kwargs)
        thread.start()
        
        # Read streamer output to parse thoughts and tags
        in_thought = False
        thought_accumulated = ""
        full_text = ""
        parsed_index = 0
        
        try:
            for text in streamer:
                if cancel_event and cancel_event.is_set():
                    break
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
                                
                            # Clean thought buffer of tags to display only thoughts
                            clean_thought = thought_accumulated
                            yield {"type": "thought_end", "content": clean_thought}
                            thought_accumulated = ""
                            parsed_index += len("</thought>")
                        else:
                            char = full_text[parsed_index]
                            thought_accumulated += char
                            yield {"type": "thought_delta", "content": char}
                            parsed_index += 1
                    else:
                        # Look for <thought> tag
                        if full_text[parsed_index:].startswith("<thought>"):
                            in_thought = True
                            yield {"type": "thought_start", "content": ""}
                            parsed_index += len("<thought>")
                        # Look for action tag
                        elif full_text[parsed_index] == "<":
                            # Find closing '>'
                            close_idx = full_text.find(">", parsed_index)
                            if close_idx != -1:
                                tag_content = full_text[parsed_index : close_idx + 1]
                                match = re.match(r'<action\s+type=["\']([^"\']+)["\']\s*/?>', tag_content)
                                if match:
                                    yield {"type": "action", "action": match.group(1)}
                                    parsed_index = close_idx + 1
                                else:
                                    # Not a valid action tag, stream the '<' as text and move on
                                    yield {"type": "text_delta", "content": "<"}
                                    parsed_index += 1
                            else:
                                # Closing '>' not found yet. The tag might be incomplete in the stream.
                                # We break and wait for more chunks, unless we're done.
                                break
                        else:
                            yield {"type": "text_delta", "content": full_text[parsed_index]}
                            parsed_index += 1
                            
            # Flush any remaining text if the generation finished and we still have unparsed characters
            while parsed_index < len(full_text):
                if in_thought:
                    if full_text[parsed_index:].startswith("</thought>"):
                        in_thought = False
                        clean_thought = thought_accumulated
                        yield {"type": "thought_end", "content": clean_thought}
                        thought_accumulated = ""
                        parsed_index += len("</thought>")
                    else:
                        char = full_text[parsed_index]
                        thought_accumulated += char
                        yield {"type": "thought_delta", "content": char}
                        parsed_index += 1
                else:
                    yield {"type": "text_delta", "content": full_text[parsed_index]}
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
                
                yield {"type": "thought_end", "content": thought_accumulated}
        finally:
            if cancel_event:
                cancel_event.set()
            thread.join()
