import json
import asyncio
import threading
import gc
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from gemma_runner import GemmaRunner

# Instantiate the model runner
runner = GemmaRunner()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Automatically check for saved HF token and trigger background loading
    token = None
    
    # 1. Check environment
    import os
    if "HF_TOKEN" in os.environ:
        token = os.environ["HF_TOKEN"]
        print("Found HF_TOKEN in environment variables.")
        
    # 2. Check local token.txt
    token_file_path = os.path.join(os.path.dirname(__file__), "token.txt")
    if not token and os.path.exists(token_file_path):
        try:
            with open(token_file_path, "r") as f:
                token = f.read().strip()
                if token:
                    print("Found saved HF token in token.txt.")
                else:
                    token = None
        except Exception as e:
            print(f"Error reading saved token: {e}")
            
    # Trigger model load in the background at startup
    print("Auto-triggering Gemma model load at startup...")
    runner.load_model_async(hf_token=token)
    
    yield
    # Shutdown: clean up model references and clear cache
    print("Shutting down backend, cleaning up GPU memory...")
    try:
        runner.close()
    except Exception as shutdown_err:
        print(f"Runner shutdown close warning: {shutdown_err}")
    import gc
    gc.collect()

app = FastAPI(title="Gemma 4 VTuber Engine Backend", lifespan=lifespan)

# Enable CORS for the frontend development server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Async lock to serialize GPU inference requests
inference_lock = asyncio.Lock()

# Connection manager to broadcast speech/animation events to multiple clients (Dashboard, OBS overlays, etc.)
class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                pass

manager = ConnectionManager()

# Pydantic models for incoming POST payloads
from pydantic import BaseModel
from typing import Optional

class SpeakRequest(BaseModel):
    word: str
    rate: Optional[float] = 1.0

class SpeakStatusRequest(BaseModel):
    isSpeaking: bool

class BroadcastRequest(BaseModel):
    type: str
    parameter: Optional[str] = None
    value: Optional[float] = None
    emotion: Optional[str] = None
    intensity: Optional[float] = None
    action: Optional[str] = None
    word: Optional[str] = None
    rate: Optional[float] = None
    value_bool: Optional[bool] = None

@app.post("/speak")
async def post_speak(req: SpeakRequest):
    await manager.broadcast({
        "type": "speak",
        "word": req.word,
        "rate": req.rate
    })
    return {"status": "ok"}

@app.post("/speak_status")
async def post_speak_status(req: SpeakStatusRequest):
    await manager.broadcast({
        "type": "isSpeaking",
        "value": req.isSpeaking
    })
    return {"status": "ok"}

@app.post("/broadcast")
async def post_broadcast(req: BroadcastRequest):
    # Convert payload to dict and exclude null values
    payload = req.dict(exclude_none=True)
    if "value_bool" in payload:
        payload["value"] = payload.pop("value_bool")
    await manager.broadcast(payload)
    return {"status": "ok"}


async def async_generator_wrapper(sync_generator, cancel_event):
    """Bridges a synchronous generator running on a background thread to the async event loop."""
    loop = asyncio.get_running_loop()
    q = asyncio.Queue()
    
    def producer():
        try:
            for item in sync_generator:
                if cancel_event.is_set():
                    break
                loop.call_soon_threadsafe(q.put_nowait, item)
        except Exception as e:
            loop.call_soon_threadsafe(q.put_nowait, e)
        finally:
            loop.call_soon_threadsafe(q.put_nowait, None)
            
    task = asyncio.create_task(asyncio.to_thread(producer))
    
    try:
        while True:
            item = await q.get()
            if item is None:
                break
            if isinstance(item, Exception):
                raise item
            yield item
    finally:
        cancel_event.set()
        await task

@app.get("/status")
def get_status():
    return {
        "loaded": runner.loaded,
        "loading": runner.loading,
        "progress": runner.progress,
        "status": runner.status,
        "device": runner.device,
        "model_id": runner.model_id
    }

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    print(f"WebSocket client connected. Total clients: {len(manager.active_connections)}")
    
    # Store chat history for the session
    history = []
    
    # Send initial status
    await websocket.send_json({
        "type": "status",
        "loaded": runner.loaded,
        "loading": runner.loading,
        "progress": runner.progress,
        "status": runner.status,
        "device": runner.device
    })
    
    try:
        while True:
            data = await websocket.receive_text()
            message = json.loads(data)
            msg_type = message.get("type")
            
            if msg_type in ("chat", "animate"):
                prompt = message.get("message", "")
                
                print(f"Received prompt: {prompt}")
                
                cancel_event = threading.Event()
                
                async def run_generation():
                    if not runner.loaded or runner.model is None:
                        await websocket.send_json({
                            "type": "error",
                            "message": "Gemma 4 model is not loaded in backend memory."
                        })
                        return

                    full_response_text = ""
                    async with inference_lock:
                        generator = runner.generate_stream(prompt, history, cancel_event)
                        async for chunk in async_generator_wrapper(generator, cancel_event):
                            await websocket.send_json(chunk)
                            if chunk["type"] == "thought_delta":
                                full_response_text += chunk["content"]
                            elif chunk["type"] == "thought_end":
                                if chunk.get("content"):
                                    full_response_text = chunk["content"]
                                
                    # Save context in history
                    history.append({"role": "user", "content": prompt})
                    history.append({"role": "model", "content": f"<thought>{full_response_text}</thought>"})
                    
                    # Notify generation is done
                    await websocket.send_json({"type": "done"})

                try:
                    await run_generation()
                except WebSocketDisconnect:
                    cancel_event.set()
                    raise
                except Exception as e:
                    print(f"Generation error: {e}")
                    cancel_event.set()
                    try:
                        await websocket.send_json({"type": "error", "message": str(e)})
                    except Exception:
                        pass
                    
            elif msg_type == "load_model":
                token = message.get("token", None)
                print(f"Triggering model load...")
                
                # Save token to local token.txt so it persists across restarts
                if token:
                    try:
                        import os
                        token_file_path = os.path.join(os.path.dirname(__file__), "token.txt")
                        with open(token_file_path, "w") as f:
                            f.write(token.strip())
                        print("Saved Hugging Face token persistently to token.txt")
                    except Exception as save_err:
                        print(f"Failed to save token to file: {save_err}")
                
                def on_progress(progress_val, status_msg):
                    # We send progress updates back to the WebSocket client
                    try:
                        import asyncio
                        
                        if progress_val == 100.0:
                            # Send load_success event
                            asyncio.run_coroutine_threadsafe(
                                websocket.send_json({
                                    "type": "load_success"
                                }),
                                loop
                            )
                            # Send updated status payload to finalize loaded state
                            payload = {
                                "type": "status",
                                "loaded": True,
                                "loading": False,
                                "progress": 100.0,
                                "status": "Model loaded successfully!",
                                "device": runner.device
                            }
                        elif progress_val < 0:
                            # Send load_error event
                            asyncio.run_coroutine_threadsafe(
                                websocket.send_json({
                                    "type": "load_error",
                                    "message": status_msg
                                }),
                                loop
                            )
                            # Send updated status payload to finalize error state
                            payload = {
                                "type": "status",
                                "loaded": False,
                                "loading": False,
                                "progress": progress_val,
                                "status": status_msg,
                                "device": runner.device
                            }
                        else:
                            # Send intermediate load progress
                            payload = {
                                "type": "load_progress",
                                "progress": progress_val,
                                "status": status_msg
                            }
                        
                        asyncio.run_coroutine_threadsafe(
                            websocket.send_json(payload),
                            loop
                        )
                    except Exception as e:
                        pass
                
                import asyncio
                loop = asyncio.get_running_loop()
                
                if runner.loaded:
                    await websocket.send_json({
                        "type": "load_success"
                    })
                    await websocket.send_json({
                        "type": "status",
                        "loaded": True,
                        "loading": False,
                        "progress": 100.0,
                        "status": "Model already loaded!",
                        "device": runner.device
                    })
                else:
                    runner.load_model_async(hf_token=token, progress_callback=on_progress)
                    
    except WebSocketDisconnect:
        print("WebSocket client disconnected.")
        manager.disconnect(websocket)
    except Exception as e:
        print(f"WebSocket error: {e}")
        manager.disconnect(websocket)
