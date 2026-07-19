import json
import asyncio
import threading
import gc
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from gemma_runner import GemmaRunner

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: do nothing
    yield
    # Shutdown: clean up model references and clear cache
    print("Shutting down backend, cleaning up GPU memory...")
    if runner.model is not None:
        del runner.model
    if runner.tokenizer is not None:
        del runner.tokenizer
    import torch
    gc.collect()
    if torch.backends.mps.is_available():
        torch.mps.empty_cache()
    elif torch.cuda.is_available():
        torch.cuda.empty_cache()

app = FastAPI(title="Gemma 4 VTuber Engine Backend", lifespan=lifespan)

# Enable CORS for the frontend development server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Instantiate the model runner
runner = GemmaRunner()

# Async lock to serialize GPU inference requests
inference_lock = asyncio.Lock()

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
    await websocket.accept()
    print("WebSocket client connected.")
    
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
            
            if msg_type == "chat":
                prompt = message.get("message", "")
                mode = message.get("mode", "mock") # "mock" or "live"
                
                print(f"Received prompt (mode={mode}): {prompt}")
                
                cancel_event = threading.Event()
                
                async def run_generation():
                    full_response_text = ""
                    
                    if mode == "live" and runner.loaded:
                        async with inference_lock:
                            generator = runner.generate_stream(prompt, history, cancel_event)
                            async for chunk in async_generator_wrapper(generator, cancel_event):
                                await websocket.send_json(chunk)
                                if chunk["type"] == "text_delta":
                                    full_response_text += chunk["content"]
                    else:
                        generator = runner.generate_mock_stream(prompt, cancel_event)
                        async for chunk in async_generator_wrapper(generator, cancel_event):
                            await websocket.send_json(chunk)
                            if chunk["type"] == "text_delta":
                                full_response_text += chunk["content"]
                                
                    # Save context in history
                    history.append({"role": "user", "content": prompt})
                    history.append({"role": "model", "content": full_response_text})
                    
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
    except Exception as e:
        print(f"WebSocket error: {e}")
