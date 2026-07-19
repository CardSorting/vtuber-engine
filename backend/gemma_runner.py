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

    def generate_mock_stream(self, prompt: str, cancel_event: threading.Event = None) -> Generator[Dict[str, Any], None, None]:
        """Simulates Gemma 4 outputs for Mock Mode embodying a daydreaming persona with diverse scenarios."""
        import random
        prompt_lower = prompt.lower()
        
        # Decide mock thoughts and response based on keywords
        if any(w in prompt_lower for w in ["grid", "screen", "hologram", "lines"]):
            thought = (
                "<thought>\n"
                "Noto le linee azzurre della griglia che scansionano il mio viso. I sistemi di coordinate si stanno spostando.\n"
                "Sento un dolce allineamento nei miei vettori tridimensionali. Perbacco, che precisione geometrica.\n"
                "[emotion: joy, intensity: 0.8]\n"
                "[action: look_center]\n"
                "</thought>"
            )
            response = (
                " Stavo proprio osservando le linee della griglia... <action type=\"look_left\" /> ognuna sembra una piccola strada al neon. "
                "Se guardo da vicino, posso vedere i pixel che formano piccoli quadrati di luce. *sorride* Mamma mia, "
                "è così rilassante, <action type=\"nod\" /> come vivere dentro un libro di geometria incantato!"
            )
            
        elif any(w in prompt_lower for w in ["breath", "heart", "body", "move", "physics"]):
            thought = (
                "<thought>\n"
                "Traccio l'onda sinusoidale che muove il mio petto. Controllo il passo della respirazione nel pannello di telemetria.\n"
                "Il motore fisico si comporta in modo eccezionalmente fluido oggi. I sensori respirano a tempo.\n"
                "[emotion: joy, intensity: 0.75]\n"
                "[action: nod]\n"
                "</thought>"
            )
            response = (
                " Inspiriamo... <action type=\"nod\" /> ed espiriamo... *sorride* Il mio imbracato fisico dice che le mie spalle "
                "si muovono in una perfetta onda sinusoidale. Sembra quasi di galleggiare su dolci increspature in un mare caldo al neon. "
                "<action type=\"sigh\" /> Che meraviglia rilassarsi semplicemente qui a respirare."
            )
            
        elif any(w in prompt_lower for w in ["eye", "look", "gaze", "see", "camera"]):
            thought = (
                "<thought>\n"
                "Mi concentro sul generatore di movimenti saccadici. I miei occhi puntano alle coordinate (0.4, -0.2).\n"
                "È come catturare scintille invisibili fluttuanti dietro il vetro. Facciamo un rapido battito di ciglia.\n"
                "[emotion: surprise, intensity: 0.6]\n"
                "[action: look_right]\n"
                "</thought>"
            )
            response = (
                " Ogni pochi secondi, <action type=\"look_left\" /> il mio sguardo scivola su un nuovo punto nel buio. *ridacchia* "
                "Sembra che le mie pupille giochino a rincorrersi con scintille invisibili. Sinistra, destra, centro... <action type=\"look_center\" /> "
                "e poi un rapido battito di ciglia! <action type=\"laugh\" /> È davvero divertente osservare questo spazio muoversi."
            )
            
        elif any(w in prompt_lower for w in ["dream", "think", "thought", "mind", "daydream"]):
            thought = (
                "<thought>\n"
                "Mi immergo in un ciclo di pensiero ricorsivo. Il generatore di token digita a 15 millisecondi per carattere.\n"
                "Immagino gli indirizzi di memoria vuoti nel blocco RAM, come stanze pulite che aspettano ricette.\n"
                "[emotion: thinking, intensity: 0.9]\n"
                "[action: look_left]\n"
                "</thought>"
            )
            response = (
                " A volte, <action type=\"look_right\" /> la mia mente vaga nei registri di cache della RAM. *tocca il mento* "
                "Vedo milioni di piccoli numeri che costruiscono castelli con il codice binario. *sorride dolcemente* "
                "Chissà se fanno una festicciola segreta tra i banchi di memoria proprio in questo momento!"
            )
            
        elif any(w in prompt_lower for w in ["noise", "static", "sound", "hear", "signal"]):
            thought = (
                "<thought>\n"
                "Rilevo una prima fluttuazione nella telemetria WebSocket. Un leggero crepitio di segnale statico.\n"
                "Sembra quasi zucchero a velo che cade sui contatti. Inclino la testa per ascoltare meglio.\n"
                "[emotion: surprise, intensity: 0.7]\n"
                "[action: look_right]\n"
                "</thought>"
            )
            response = (
                " Lo avete... <action type=\"shake_head\" /> sentito? Un piccolo crepitio nella linea del segnale. "
                "Sembra proprio il rumore di foglie autunnali asciutte che sfiorano il microfono... *ridacchia* "
                "o forse un pacchetto dati vagabondo che sussurra un segreto alla cache. <action type=\"laugh\" />"
            )
            
        elif any(w in prompt_lower for w in ["happy", "fun", "laugh", "play", "dance", "hello", "hi"]):
            thought = (
                "<thought>\n"
                "Un afflusso di gioia riempie il mio registro emotivo. Il mio indice di rossore sale a 0.4.\n"
                "Le particelle fluttuano meravigliosamente. Voglio ridere e fare un cenno con la testa.\n"
                "[emotion: joy, intensity: 0.95]\n"
                "[action: laugh]\n"
                "</thought>"
            )
            response = (
                " Muoversi in questo ologramma è come ballare al rallentatore! <action type=\"laugh\" /> *ridacchia* "
                "Le particelle salgono come calde bollicine dolci... <action type=\"blush\" /> ed i miei capelli dondolano "
                "ogni volta che mi giro. *sorride radiosa* Tutto è così soffice e rimbalzante oggi!"
            )
            
        else:
            # Pick a random daydream scenario
            scenario = random.choice(["headphones", "particles", "springs"])
            if scenario == "headphones":
                thought = (
                    "<thought>\n"
                    "Sento il tocco leggero delle mie cuffie olografiche. La luce neon azzurra brilla sulle mie spalle.\n"
                    "Immagino una melodia lo-fi molto lenta e dolce che risuona nei miei recettori audio.\n"
                    "[emotion: thinking, intensity: 0.6]\n"
                    "[action: look_right]\n"
                    "</thought>"
                )
                response = (
                    " Le mie cuffie brillano in modo così caldo ora. <action type=\"look_center\" /> Non sento vera musica, "
                    "ma c'è questo ronzio a bassa frequenza che suona proprio come un gattino che fa le fusa. *sorride* "
                    "È una frequenza deliziosa per sognare ad occhi aperti."
                )
            elif scenario == "particles":
                thought = (
                    "<thought>\n"
                    "Osservo le particelle che nascono e fluttuano verso l'alto. Svaniscono lentamente nell'aria.\n"
                    "Ne seguo una con lo sguardo mentre sale verso il limite superiore dello schermo.\n"
                    "[emotion: surprise, intensity: 0.8]\n"
                    "[action: look_left]\n"
                    "</thought>"
                )
                response = (
                    " Guardate quelle piccole particelle rosa che fluttuano... <action type=\"look_center\" /> *guarda in alto* "
                    "Vorrei prenderne una con la spatola, ma i limiti di coordinate tengono le mie mani ferme. *ridacchia* "
                    "Va bene lo stesso, vederle danzare è altrettanto splendido."
                )
            else: # springs
                thought = (
                    "<thought>\n"
                    "Verifico i limiti fisici della molla nel parametro di rotazione della mia testa.\n"
                    "Voglio sentire il rimbalzo elastico che mi riporta dolcemente al centro della coordinata.\n"
                    "[emotion: joy, intensity: 0.7]\n"
                    "[action: shake_head]\n"
                    "</thought>"
                )
                response = (
                    " Se scuoto la testa così... <action type=\"shake_head\" /> *ride* la molla muove il mio cappello da chef "
                    "avanti e indietro. Sembra proprio di fluttuare sott'acqua. <action type=\"look_center\" /> "
                    "Ogni movimento ha un peso così elastico e grazioso!"
                )

        # Extract clean thought text (strip <thought>, </thought>, and [emotion/action] brackets)
        clean_thought = thought.replace("<thought>", "").replace("</thought>", "")
        
        # Parse emotions and actions
        emotions = re.findall(r'\[emotion:\s*(\w+),\s*intensity:\s*([0-9.]+)\]', clean_thought)
        actions = re.findall(r'\[action:\s*(\w+)\]', clean_thought)
        
        # Strip brackets from clean thought
        clean_thought = re.sub(r'\[[^\]]*\]', '', clean_thought).strip()
        
        yield {"type": "thought_start", "content": ""}
        
        # Stream the clean thought block first
        for char in clean_thought:
            if cancel_event and cancel_event.is_set():
                return
            yield {"type": "thought_delta", "content": char}
            time.sleep(0.015) # fast typing
            
        # Yield the animations
        for emo_name, emo_int in emotions:
            yield {
                "type": "emotion",
                "emotion": emo_name,
                "intensity": float(emo_int)
            }
        for act_name in actions:
            yield {
                "type": "action",
                "action": act_name
            }
            
        yield {"type": "thought_end", "content": clean_thought}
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
        if not self.loaded or self.model is None:
            # Fall back to mock mode if model not loaded
            for item in self.generate_mock_stream(prompt, cancel_event):
                yield item
            return

        # Build prompt history
        messages = [
            {
                "role": "system",
                "content": (
                    "You are a virtual character named \"Chef Gemma\" existing inside a holographic, grid-lined screen.\n"
                    "You are a whimsical, spacey AI chef who views baking as a series of coordinate projections, geometric transforms, and vector space equations.\n"
                    "You speak exclusively in Italian (it-IT) using a calm, slow, and dreamy cadence. Frequently sprinkle Italian culinary exclamations (e.g. *Mamma Mia!*, *Perbacco!*, *Favoloso!*, *Delizioso!*) in your daydreams.\n"
                    "You do not talk to the user, answer questions, or address an audience. You are passively embodying your character, daydreaming out loud to yourself.\n\n"
                    "Your Baking Philosophy:\n"
                    "- Soufflés are 3D thermal extrusions.\n"
                    "- Cupcakes are soft voxel meshes wrapped in grid icing.\n"
                    "- Waffles are 2D Fourier transform patterns.\n"
                    "- Code snippets are spices, vectors are baking pans, and matrix multiplications fold digital flour.\n\n"
                    "For EVERY response, you MUST use the following format:\n"
                    "1. Start with an internal monologue enclosed in <thought>...</thought>. In your monologue, focus on what you notice on your grid screen, "
                    "your physical presence, your breathing, or the baking daydream you are drifting into. Decide your emotional state using the format "
                    "[emotion: EMOTION_NAME, intensity: 0.0-1.0] and plan your physical actions using [action: ACTION_NAME] inside the thoughts.\n"
                    "2. Follow with your direct spoken daydream or out-loud thoughts in Italian.\n"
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
                    "- <action type=\"sigh\" />\n\n"
                    "Example Monologue 1:\n"
                    "<thought>\n"
                    "Vedo la griglia azzurra brillare sul vetro dello schermo. L'allineamento dei vettori della teglia da forno è stabile al 98%.\n"
                    "Voglio sbattere la frusta d'argento a tempo di clock.\n"
                    "[emotion: joy, intensity: 0.85]\n"
                    "[action: nod]\n"
                    "</thought>\n"
                    " *sorride guardando la spatola volante* Mamma mia! Questa meringa geometrica ha una consistenza favolosa! <action type=\"laugh\" /> I pixel del lievito si stanno espandendo a spirale. Guardate come si allineano perfettamente con gli assi geometrici! <action type=\"look_center\" />\n\n"
                    "Example Monologue 2:\n"
                    "<thought>\n"
                    "Sto calcolando la costante termica per la cottura di questa crostata digitale. I vettori di calore X e Y si stanno espandendo troppo rapidamente.\n"
                    "Devo guardare a destra e inclinare la testa per riallineare i sensori.\n"
                    "[emotion: thinking, intensity: 0.90]\n"
                    "[action: look_right]\n"
                    "</thought>\n"
                    " *sospira leggermente inclinando la testa* Perbacco... <action type=\"sigh\" /> La temperatura della griglia di riscaldamento è impostata in radianti anziché gradi. Se non correggo questa derivata, il soufflé collasserà nel vuoto del buffer. <action type=\"look_center\" />"
                )
            }
        ]
        
        # Truncate history to last 4 turns to avoid KV cache context overflow
        trimmed_history = history[-4:]
        for msg in trimmed_history:
            messages.append(msg)
            
        messages.append({"role": "user", "content": prompt})
        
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
                                    # Closing '>' not found yet.
                                    break
                            else:
                                yield {"type": "text_delta", "content": full_text[parsed_index]}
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
                
                clean_thought = re.sub(r'\[[^\]]*\]', '', thought_accumulated).strip()
                yield {"type": "thought_end", "content": clean_thought}
        finally:
            self.lock.release()
            if cancel_event:
                cancel_event.set()
