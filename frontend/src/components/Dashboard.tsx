import React, { useEffect, useRef, useState } from 'react';
import { AnimationHarness } from '../harness/AnimationHarness';
import type { RigParameters } from '../harness/AnimationHarness';
import { ChefCharacter } from './chef/ChefCharacter';
import type { Creature } from './chef/ChefCharacter';
import { 
  Settings, Brain, Radio, 
  Cpu, Sliders, RefreshCw, Terminal, ExternalLink,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ZoomIn, ZoomOut
} from 'lucide-react';

interface Particle {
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
}

// ----------------------------------------------------
// TELEMETRY SCROLLING CHART (OSCILLOSCOPE)
// ----------------------------------------------------
interface TelemetryChartProps {
  value: number;
  min: number;
  max: number;
  color: string;
}

const TelemetryChart: React.FC<TelemetryChartProps> = ({ value, min, max, color }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<number[]>(new Array(45).fill(0));

  useEffect(() => {
    historyRef.current.push(value);
    historyRef.current.shift();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let resolvedColor = '#06b6d4';
    if (color.startsWith('var(')) {
      const varName = color.slice(4, -1);
      resolvedColor = getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || '#06b6d4';
    } else {
      resolvedColor = color;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();

    const points = historyRef.current.map((val, idx) => {
      const x = (idx / (historyRef.current.length - 1)) * canvas.width;
      const normalized = (val - min) / (max - min || 1);
      const y = canvas.height - (normalized * (canvas.height - 4) + 2);
      return { x, y };
    });

    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, `${resolvedColor}25`);
    gradient.addColorStop(1, `${resolvedColor}00`);
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height);
    points.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = resolvedColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.stroke();

    const lastPoint = points[points.length - 1];
    ctx.fillStyle = resolvedColor;
    ctx.shadowColor = resolvedColor;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(lastPoint.x, lastPoint.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }, [value, min, max, color]);

  return (
    <canvas 
      ref={canvasRef} 
      width={100} 
      height={30} 
      style={{ 
        width: '100px', 
        height: '30px', 
        borderRadius: '6px', 
        background: 'rgba(5, 5, 15, 0.4)', 
        border: '1px solid rgba(255,255,255,0.03)' 
      }} 
    />
  );
};

// ----------------------------------------------------
// MAIN DASHBOARD COMPONENT
// ----------------------------------------------------
export const Dashboard: React.FC = () => {
  // References
  const harnessRef = useRef(new AnimationHarness());
  const requestRef = useRef<number | null>(null);
  const prevTimeRef = useRef<number | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);
  const logScrollerRef = useRef<HTMLDivElement | null>(null);

  // Drag tracking refs
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastMousePosRef = useRef({ x: 0, y: 0, time: 0 });

  // Audio mic tracking refs (Worldclass Microphone Lip Sync addition)
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioBufferRef = useRef<any>(null);

  // Ambient Daydream Loop refs and states
  const [enableDaydreamLoop, setEnableDaydreamLoop] = useState(true);
  const [daydreamInterval, setDaydreamInterval] = useState(7);

  const daydreamTimerRef = useRef<any>(null);
  const bubbleTimeoutRef = useRef<any>(null);
  const enableDaydreamLoopRef = useRef(true);
  const daydreamIntervalRef = useRef(7);

  useEffect(() => { enableDaydreamLoopRef.current = enableDaydreamLoop; }, [enableDaydreamLoop]);
  useEffect(() => { daydreamIntervalRef.current = daydreamInterval; }, [daydreamInterval]);

  // Character State updated at 60 FPS
  const [params, setParams] = useState<RigParameters>(harnessRef.current.getParameters());

  // Creature companion state
  const [activeCreature, setActiveCreature] = useState<Creature | null>(null);

  // App UI States
  const [thoughtDelta, setThoughtDelta] = useState('');
  const [latestThought, setLatestThought] = useState<string>('Daydream loop initialized. Embodying Chef Gemma.');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [manualOverride, setManualOverride] = useState(false);
  const [enableCursorTracking, setEnableCursorTracking] = useState(true);
  const [enableMicLipSync, setEnableMicLipSync] = useState(false);

  // Persistent Camera Settings
  const [cameraZoom, setCameraZoom] = useState<number>(() => {
    const saved = localStorage.getItem('cameraZoom');
    return saved ? parseFloat(saved) : 1.0;
  });
  const [cameraX, setCameraX] = useState<number>(() => {
    const saved = localStorage.getItem('cameraX');
    return saved ? parseInt(saved) : 0;
  });
  const [cameraY, setCameraY] = useState<number>(() => {
    const saved = localStorage.getItem('cameraY');
    return saved ? parseInt(saved) : 0;
  });

  useEffect(() => {
    localStorage.setItem('cameraZoom', cameraZoom.toString());
  }, [cameraZoom]);

  useEffect(() => {
    localStorage.setItem('cameraX', cameraX.toString());
  }, [cameraX]);

  useEffect(() => {
    localStorage.setItem('cameraY', cameraY.toString());
  }, [cameraY]);

  // Settings & Connection States
  const enableMicLipSyncRef = useRef(false);
  useEffect(() => { enableMicLipSyncRef.current = enableMicLipSync; }, [enableMicLipSync]);
  const [activeTheme, setActiveTheme] = useState<'pink-cyan' | 'hacker-green' | 'solar-amber' | 'ocean-blue'>('pink-cyan');
  const [backendStatus, setBackendStatus] = useState({
    connected: false,
    loaded: false,
    loading: false,
    progress: 0.0,
    status: 'Disconnected',
    device: 'cpu'
  });
  const [hfToken, setHfToken] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  // Emotion/Action indicators
  const [currentEmotion, setCurrentEmotion] = useState('neutral');
  const [currentEmotionIntensity, setCurrentEmotionIntensity] = useState(1.0);
  const [lastAction, setLastAction] = useState('none');

  // Particles
  const [particles, setParticles] = useState<Particle[]>([]);
  const particleIdRef = useRef(0);

  // Live System Logs
  const [sysLogs, setSysLogs] = useState<string[]>([
    "[03:00:00] [SYS] Rigging system initialized.",
    "[03:00:01] [SYS] Neural processing pipeline loaded."
  ]);

  // Manual sliders
  const [manualSliders, setManualSliders] = useState({
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    eyeBallX: 0,
    eyeBallY: 0,
    mouthOpen: 0,
    mouthForm: 0.2,
    blush: 0
  });

  const sendRigEvent = (event: any) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('gemma_rig_event', JSON.stringify({
        ...event,
        timestamp: Date.now() + Math.random()
      }));
    }
  };

  const addSysLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    setSysLogs(prev => {
      const updated = [...prev, `[${timestamp}] ${msg}`];
      return updated.slice(-10);
    });
  };

  const triggerDaydream = () => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      addSysLog("[SYS] Autonomous daydream loop: triggering posture shift...");
      socketRef.current.send(JSON.stringify({
        type: 'animate',
        message: `Status: Idle in cyber kitchen. Current active companion: ${activeCreature ? activeCreature.type : 'none'}. Generate natural posture shift and visual scan.`
      }));
    } else {
      addSysLog("[SYS] Offline: simulating ambient daydream thought...");
      const mockThoughts = [
        "Calibrating micro-yaw sensors. The coordinate grid has a minor alignment drift on the Z-axis.",
        "Evaluating structural load on the counter workspace. Balancing the silver spatula at angle 0.15 rad.",
        "Monitoring holographic stove temperature. Applying spring recoil adjustments to keep posture balanced.",
        "Scanning vector flour distribution. Re-adjusting gaze to tracking coordinates."
      ];
      const randomThought = mockThoughts[Math.floor(Math.random() * mockThoughts.length)];
      setThoughtDelta(randomThought);
      sendRigEvent({ type: 'text', content: randomThought });
      
      if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
      bubbleTimeoutRef.current = setTimeout(() => {
        setThoughtDelta('');
        setLatestThought(randomThought);
        sendRigEvent({ type: 'thought_clear' });
        resetDaydreamTimer();
      }, 8000);
    }
  };

  const resetDaydreamTimer = () => {
    if (daydreamTimerRef.current) {
      clearTimeout(daydreamTimerRef.current);
    }
    
    if (!enableDaydreamLoopRef.current) return;
    
    daydreamTimerRef.current = setTimeout(() => {
      if (enableDaydreamLoopRef.current) {
        triggerDaydream();
      }
    }, daydreamIntervalRef.current * 1000);
  };

  useEffect(() => {
    if (logScrollerRef.current) {
      logScrollerRef.current.scrollTop = logScrollerRef.current.scrollHeight;
    }
  }, [sysLogs]);

  // 1. Establish WebSocket Connection
  const connectWebSocket = () => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.close();
    }

    addSysLog("[SYS] Connecting to FastAPI backend...");
    setBackendStatus(prev => ({ ...prev, status: 'Connecting...' }));
    
    const ws = new WebSocket('ws://localhost:8000/ws');
    socketRef.current = ws;

    ws.onopen = () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      addSysLog("[SYS] WebSocket signal connection established.");
      setBackendStatus(prev => ({ ...prev, connected: true, status: 'Connected to backend' }));
    };

    ws.onerror = () => {
      addSysLog("[ERROR] WebSocket connection failed or handshake refused.");
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      
      switch (msg.type) {
        case 'status':
          setBackendStatus(prev => ({
            ...prev,
            loaded: msg.loaded,
            loading: msg.loading,
            progress: msg.progress,
            device: msg.device,
            status: msg.loaded ? 'Model ready' : msg.loading ? 'Downloading...' : 'Model not loaded'
          }));
          break;
          
        case 'load_progress':
          setBackendStatus(prev => ({
            ...prev,
            loading: true,
            progress: msg.progress,
            status: msg.status
          }));
          break;
          
        case 'load_success':
          addSysLog("[NEURAL] Gemma 4 model loaded successfully.");
          break;
        case 'load_error':
          addSysLog(`[ERROR] HuggingFace loading failed: ${msg.message}`);
          break;

        case 'thought_start':
          if (daydreamTimerRef.current) {
            clearTimeout(daydreamTimerRef.current);
            daydreamTimerRef.current = null;
          }
          if (bubbleTimeoutRef.current) {
            clearTimeout(bubbleTimeoutRef.current);
            bubbleTimeoutRef.current = null;
          }
          setThoughtDelta('');
          harnessRef.current.setEmotion('thinking', 0.8);
          setCurrentEmotion('thinking');
          setCurrentEmotionIntensity(0.8);
          addSysLog("[NEURAL] Monologue generation initiated.");
          break;

        case 'thought_delta':
          setThoughtDelta(prev => {
            const next = prev + msg.content;
            sendRigEvent({ type: 'text', content: next });
            return next;
          });
          break;

        case 'thought_end':
          setLatestThought(msg.content || thoughtDelta);
          addSysLog("[NEURAL] Monologue stream completed.");
          resetDaydreamTimer();
          if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
          bubbleTimeoutRef.current = setTimeout(() => {
            setLatestThought('');
            sendRigEvent({ type: 'thought_clear' });
          }, 8000);
          break;

        case 'rig':
          harnessRef.current.setTarget(msg.parameter as any, msg.value);
          sendRigEvent({ type: 'rig', parameter: msg.parameter, value: msg.value });
          addSysLog(`[NEURAL] Rig adjustment: ${msg.parameter} -> ${msg.value}`);
          break;

        case 'emotion':
          harnessRef.current.setEmotion(msg.emotion, msg.intensity);
          setCurrentEmotion(msg.emotion);
          setCurrentEmotionIntensity(msg.intensity);
          spawnEmotionParticles(msg.emotion);
          sendRigEvent({ type: 'emotion', emotion: msg.emotion, intensity: msg.intensity });
          addSysLog(`[NEURAL] Emotion shifted to ${msg.emotion.toUpperCase()} (${(msg.intensity * 100).toFixed(0)}%)`);
          break;

        case 'action':
          harnessRef.current.triggerAction(msg.action);
          setLastAction(msg.action);
          sendRigEvent({ type: 'action', action: msg.action });
          addSysLog(`[IMPULSE] Physical action trigger received: ${msg.action.toUpperCase()}`);
          break;

        case 'speak':
          harnessRef.current.speakWord(msg.word, msg.rate || 1.0);
          sendRigEvent({ type: 'speak', word: msg.word, rate: msg.rate || 1.0 });
          addSysLog(`[SPEECH] Lipsync word: "${msg.word}"`);
          break;

        case 'isSpeaking':
          harnessRef.current.isSpeaking = msg.value;
          sendRigEvent({ type: 'isSpeaking', value: msg.value });
          if (!msg.value) {
            harnessRef.current.setTarget('mouthOpen', 0);
            harnessRef.current.setTarget('equalizerVolume', 0);
          }
          addSysLog(`[SPEECH] Speaking state shifted to ${msg.value ? 'ACTIVE' : 'IDLE'}`);
          break;

        case 'done':
          resetDaydreamTimer();
          addSysLog("[NEURAL] Movement response block complete.");
          break;
          
        case 'error':
          addSysLog(`[ERROR] Engine signal fault: ${msg.message}`);
          break;
      }
    };

    ws.onclose = () => {
      addSysLog("[SYS] WebSocket fault. Attempting reconnect loop...");
      setBackendStatus(prev => ({
        ...prev,
        connected: false,
        status: 'Disconnected',
        loaded: false,
        loading: false
      }));
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = setTimeout(connectWebSocket, 5000);
    };
  };

  useEffect(() => {
    connectWebSocket();
    
    const initTimer = setTimeout(() => {
      resetDaydreamTimer();
    }, 6000);

    return () => {
      clearTimeout(initTimer);
      if (socketRef.current) socketRef.current.close();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (daydreamTimerRef.current) clearTimeout(daydreamTimerRef.current);
      if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
      cleanupMicrophone();
    };
  }, []);

  // Randomized spawn loop for holographic creatures
  useEffect(() => {
    let creatureTimer: any = null;

    const scheduleNextSpawn = () => {
      // Spawn timer runs every 15 to 45 seconds randomly
      const delay = 15000 + Math.random() * 30000;
      creatureTimer = setTimeout(() => {
        const types: ('cat' | 'duck' | 'dog' | 'pig')[] = ['cat', 'duck', 'dog', 'pig'];
        const chosenType = types[Math.floor(Math.random() * types.length)];
        
        // Spawn right on the counter top at x=290, y=445
        const newCreature: Creature = {
          type: chosenType,
          x: 290,
          y: 445,
          scale: chosenType === 'duck' ? 1.0 : chosenType === 'cat' ? 1.1 : chosenType === 'dog' ? 1.15 : 1.1
        };
        
        setActiveCreature(newCreature);
        sendRigEvent({ type: 'spawn_creature', creature: newCreature });
        addSysLog(`[SYS] Holographic companion (${chosenType}) spawned on the cyber counter.`);

        // Keep active for 6 to 12 seconds, then despawn
        const activeDuration = 6000 + Math.random() * 6000;
        creatureTimer = setTimeout(() => {
          setActiveCreature(null);
          sendRigEvent({ type: 'despawn_creature' });
          addSysLog(`[SYS] Holographic companion (${chosenType}) dereferenced and faded out.`);
          
          // Schedule the next companion spawn
          scheduleNextSpawn();
        }, activeDuration);

      }, delay);
    };

    scheduleNextSpawn();

    return () => {
      if (creatureTimer) clearTimeout(creatureTimer);
    };
  }, []);

  // 2. Microphone Capture setup (Web Audio API analyzer for mic lip sync)
  const setupMicrophone = async () => {
    try {
      cleanupMicrophone();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      audioContextRef.current = audioContext;

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);

      audioBufferRef.current = new Uint8Array(analyser.frequencyBinCount);
      addSysLog("[SYS] Microphone tracking input initialized.");
    } catch (err) {
      addSysLog("[ERROR] Microphone permission rejected or not found.");
      setEnableMicLipSync(false);
    }
  };

  const cleanupMicrophone = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      if (audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    audioBufferRef.current = null;
  };

  useEffect(() => {
    if (enableMicLipSync) {
      setupMicrophone();
    } else {
      cleanupMicrophone();
      harnessRef.current.isSpeaking = false;
      harnessRef.current.setTarget('mouthOpen', 0);
      harnessRef.current.setTarget('equalizerVolume', 0);
      addSysLog("[SYS] Microphone tracking input disabled.");
    }
  }, [enableMicLipSync]);

  // Apply Theme Helper
  const applyTheme = (theme: typeof activeTheme) => {
    setActiveTheme(theme);
    const root = document.documentElement;
    if (theme === 'pink-cyan') {
      root.style.setProperty('--neon-pink', '#ec4899');
      root.style.setProperty('--neon-cyan', '#06b6d4');
      root.style.setProperty('--neon-purple', '#a855f7');
    } else if (theme === 'hacker-green') {
      root.style.setProperty('--neon-pink', '#10b981');
      root.style.setProperty('--neon-cyan', '#34d399');
      root.style.setProperty('--neon-purple', '#059669');
    } else if (theme === 'solar-amber') {
      root.style.setProperty('--neon-pink', '#f59e0b');
      root.style.setProperty('--neon-cyan', '#fbbf24');
      root.style.setProperty('--neon-purple', '#d97706');
    } else if (theme === 'ocean-blue') {
      root.style.setProperty('--neon-pink', '#2563eb');
      root.style.setProperty('--neon-cyan', '#60a5fa');
      root.style.setProperty('--neon-purple', '#1d4ed8');
    }
    addSysLog(`[SYS] Theme changed to: ${theme.toUpperCase()}`);
  };

  // 3. Modular Particle Spawning System
  const spawnParticlesAt = (type: string, x: number, y: number, count: number = 6) => {
    let options = ['✨', '🎂', '🧁', '🍪'];
    let color = 'var(--neon-cyan)';

    if (type === 'heart') {
      options = ['💖', '💝', '💕', '💗'];
      color = 'var(--neon-pink)';
    } else if (type === 'steam') {
      options = ['💨', '☁️', '💭'];
      color = 'rgba(255,255,255,0.45)';
    } else if (type === 'music') {
      options = ['🎵', '🎶', '🎼', '🎹'];
      color = 'var(--neon-purple)';
    } else if (type === 'code') {
      options = ['💡', '🍳', '✨', '⚡'];
      color = 'var(--neon-cyan)';
    }

    const newParticles: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const char = options[Math.floor(Math.random() * options.length)];
      newParticles.push({
        id: particleIdRef.current++,
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 15,
        char,
        color,
        size: 14 + Math.random() * 14,
        vx: (Math.random() - 0.5) * 150,
        vy: -75 - Math.random() * 120,
        alpha: 1.0,
        rotation: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 200
      });
    }
    setParticles(prev => [...prev, ...newParticles]);
  };

  const spawnEmotionParticles = (emotion: string) => {
    const x = 200 + params.headYaw * 32;
    const y = 220 - params.headPitch * 24;
    
    if (emotion === 'joy') spawnParticlesAt('heart', x, y, 7);
    else if (emotion === 'thinking') spawnParticlesAt('code', x, y, 6);
    else if (emotion === 'sorrow') spawnParticlesAt('steam', x, y, 6);
    else if (emotion === 'anger') spawnParticlesAt('steam', x, y, 8);
    else spawnParticlesAt('code', x, y, 6);
  };

  // 4. Interactive Mouse Gaze & Head Tracking with Window-Leave Recoil
  useEffect(() => {
    if (!enableCursorTracking || manualOverride || isDraggingRef.current) return;

    const handleMouseMove = (e: MouseEvent) => {
      const centerX = window.innerWidth / 2;
      const centerY = window.innerHeight / 2;
      
      const dx = e.clientX - centerX;
      const dy = e.clientY - centerY;
      
      const targetX = Math.max(-0.75, Math.min(0.75, dx / (window.innerWidth / 2)));
      const targetY = Math.max(-0.6, Math.min(0.6, -dy / (window.innerHeight / 2)));
      
      const harness = harnessRef.current;
      harness.setTarget('eyeBallX', targetX);
      harness.setTarget('eyeBallY', targetY);
      
      harness.setTarget('headYaw', targetX * 0.28);
      harness.setTarget('headPitch', targetY * 0.18);
    };

    const handleMouseLeave = () => {
      const harness = harnessRef.current;
      harness.setTarget('eyeBallX', 0);
      harness.setTarget('eyeBallY', 0);
      harness.setTarget('headYaw', 0);
      harness.setTarget('headPitch', 0);
    };

    window.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseleave', handleMouseLeave);
    
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [enableCursorTracking, manualOverride]);

  // 5. Interactive Click-and-Drag HUD Face Manipulator
  const handleViewportMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.header-bar') || target.closest('.settings-drawer') || target.closest('.speech-overlay')) return;

    isDraggingRef.current = true;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    lastMousePosRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    setManualOverride(true);
    addSysLog("[TRACKING] Direct viewport drag override activated.");
  };

  const handleViewportMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    
    const yaw = Math.max(-1.0, Math.min(1.0, dx / 110));
    const pitch = Math.max(-1.0, Math.min(1.0, -dy / 90));
    const roll = yaw * 0.45;
    
    setManualSliders(prev => ({
      ...prev,
      headYaw: yaw,
      headPitch: pitch,
      headRoll: roll,
      eyeBallX: yaw * 0.8,
      eyeBallY: pitch * 0.8
    }));

    lastMousePosRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  const handleViewportMouseUp = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    setManualOverride(false);

    harnessRef.current.reset();
    addSysLog("[TRACKING] Viewport drag released. Returning to spring stabilizer control.");
  };

  // 6. Animation Loop (60 FPS) with Mic Processing & Ambient Particles
  const animate = (time: number) => {
    if (prevTimeRef.current !== null) {
      const dt = (time - prevTimeRef.current) / 1000;
      const harness = harnessRef.current;
      
      // Calculate Microphone voice input mapping (bypass if extension is actively speaking)
      if (enableMicLipSync && analyserRef.current && audioBufferRef.current && !harness.isSpeaking) {
        analyserRef.current.getByteTimeDomainData(audioBufferRef.current);
        
        let maxVal = 0;
        for (let i = 0; i < audioBufferRef.current.length; i++) {
          const val = Math.abs(audioBufferRef.current[i] - 128);
          if (val > maxVal) maxVal = val;
        }
        
        const volume = maxVal / 128; // scale volume 0.0 to 1.0
        
        if (volume > 0.04) {
          harness.isSpeaking = true;
          // Scale and flap mouth open parameter
          harness.setTarget('mouthOpen', Math.min(1.0, volume * 3.6));
          harness.setTarget('mouthForm', 0.6); // Smile mouth shape when talking
          harness.setTarget('equalizerVolume', volume * 1.8);
          harness.setTarget('armRY', 0.55); // Raise spatula
          
          // Wave spatula procedurally based on mic input sways
          harness.setTarget('utensilRot', Math.sin(time * 0.01) * 0.2);
        } else {
          // Idle rest state if mic is silent
          harness.setTarget('mouthOpen', 0);
          harness.setTarget('equalizerVolume', 0);
          harness.isSpeaking = false;
        }
      }

      if (manualOverride) {
        Object.entries(manualSliders).forEach(([key, value]) => {
          harness.setTarget(key as keyof RigParameters, value);
        });
      }

      harness.update(dt);
      setParams(harness.getParameters());

      // Spawn Ambient Hologram Stove Steam Particles
      if (Math.random() < 0.08 && particles.length < 24) {
        const sx = 100 + Math.random() * 200;
        const sy = 460;
        setParticles(prev => [
          ...prev,
          {
            id: particleIdRef.current++,
            x: sx,
            y: sy,
            char: Math.random() < 0.55 ? '💨' : '✨',
            color: activeTheme === 'hacker-green' ? 'rgba(52, 211, 153, 0.18)' : activeTheme === 'solar-amber' ? 'rgba(251, 191, 36, 0.18)' : 'rgba(6, 182, 212, 0.15)',
            size: 8 + Math.random() * 8,
            vx: (Math.random() - 0.5) * 45,
            vy: -40 - Math.random() * 60,
            alpha: 0.7,
            rotation: Math.random() * 360,
            vRot: (Math.random() - 0.5) * 45
          }
        ]);
      }

      setParticles(prev => 
        prev
          .map(p => ({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vy: p.vy + 20 * dt,
            rotation: p.rotation + p.vRot * dt,
            alpha: p.alpha - 0.8 * dt
          }))
          .filter(p => p.alpha > 0)
      );
    }
    
    prevTimeRef.current = time;
    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [manualOverride, manualSliders, activeTheme, particles.length, enableMicLipSync]);

  // 8. Trigger Model Load
  const handleLoadModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'load_model',
        token: hfToken
      }));
    }
  };

  // 9. Interactive Click Zone Event Dispatchers
  const handleHatClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    harnessRef.current.triggerAction('nod');
    setLastAction('Hat Adjust');
    addSysLog("[TRIGGER] Hat zone click registered. Impulse node: nod");
    const hx = 200 + params.headYaw * 32;
    const hy = 110 - params.headPitch * 24;
    spawnParticlesAt('steam', hx, hy, 5);

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'animate',
        message: "Event: User tapped your chef hat. Respond with a startled or adjusting physical reaction."
      }));
    }
  };

  const handleCheeksClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    harnessRef.current.triggerAction('laugh');
    harnessRef.current.setTarget('blush', 0.95);
    setLastAction('Tickle Cheeks');
    addSysLog("[TRIGGER] Cheeks zone click registered. Impulse node: laugh + blush");
    
    const cx = 200 + params.headYaw * 32;
    const cy = 260 - params.headPitch * 24;
    spawnParticlesAt('heart', cx, cy, 12);

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'animate',
        message: "Event: User tickled your cheeks. Respond with a joyful, embarrassed blush or head shake physical reaction."
      }));
    }
  };

  const handleClipboardClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    harnessRef.current.triggerAction('sigh');
    setLastAction('Read Recipe');
    addSysLog("[TRIGGER] Clipboard zone click registered. Impulse node: sigh");
    spawnParticlesAt('code', 75, 420, 8);

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'animate',
        message: "Event: User tapped your clipboard. Respond with a thoughtful reading posture reaction."
      }));
    }
  };

  const getStatusColor = () => {
    if (!backendStatus.connected) return 'status-red';
    if (backendStatus.loaded) return 'status-green';
    if (backendStatus.loading) return 'status-orange';
    return 'status-blue';
  };

  return (
    <div className="vtuber-dashboard">
      {showGrid && <div className="grid-overlay" />}

      {/* HEADER BAR */}
      <header className="glass-panel header-bar">
        <div className="logo-group">
          <Radio className="pulse-icon text-pink" size={24} />
          <h1>GEMMA 4 <span className="neon-text">VTUBER ENGINE</span></h1>
        </div>

        <div className="status-widgets">
          <div className="status-badge glass-panel">
            <Cpu size={16} className="text-cyan" />
            <span>Device: <strong className="text-cyan uppercase">{backendStatus.device}</strong></span>
          </div>

          <div className={`status-badge glass-panel ${getStatusColor()}`}>
            <span className="dot" />
            <span>Status: <strong>{backendStatus.loaded ? 'LIVE' : 'OFFLINE'}</strong></span>
          </div>

          <button 
            className={`btn-icon ${showSettings ? 'active' : ''}`}
            onClick={() => setShowSettings(!showSettings)}
            title="Settings"
          >
            <Settings size={20} />
          </button>
          
          <button 
            className="btn-icon"
            onClick={() => {
              window.open(
                window.location.origin + window.location.pathname + '?mode=overlay',
                'GemmaOverlay',
                'width=600,height=600,menubar=no,status=no,toolbar=no'
              );
              addSysLog("[SYS] Pop-out streaming overlay window opened.");
            }}
            title="Pop Out Overlay for OBS"
          >
            <ExternalLink size={20} />
          </button>
        </div>
      </header>

      {/* SETTINGS DRAWER */}
      {showSettings && (
        <div className="settings-drawer glass-panel animation-slide">
          <h2>Engine Configuration</h2>
          <div className="divider" />
          


          {/* Theme Selector */}
          <div className="setting-group">
            <label>Holographic Theme Palette</label>
            <div className="theme-grid">
              <button 
                className={`theme-dot pink-cyan ${activeTheme === 'pink-cyan' ? 'active' : ''}`} 
                onClick={() => applyTheme('pink-cyan')}
                title="Neon Pink & Cyan"
              />
              <button 
                className={`theme-dot hacker-green ${activeTheme === 'hacker-green' ? 'active' : ''}`} 
                onClick={() => applyTheme('hacker-green')}
                title="Hacker Green"
              />
              <button 
                className={`theme-dot solar-amber ${activeTheme === 'solar-amber' ? 'active' : ''}`} 
                onClick={() => applyTheme('solar-amber')}
                title="Solar Amber"
              />
              <button 
                className={`theme-dot ocean-blue ${activeTheme === 'ocean-blue' ? 'active' : ''}`} 
                onClick={() => applyTheme('ocean-blue')}
                title="Ocean Blue"
              />
            </div>
          </div>

          {/* Ambient Daydream Loop Panel */}
          <div className="setting-group">
            <label>Ambient Daydream Loop</label>
            <div className="toggle-container" style={{ marginBottom: '8px' }}>
              <button 
                type="button"
                className={`toggle-btn ${enableDaydreamLoop ? 'selected' : ''}`}
                onClick={() => {
                  setEnableDaydreamLoop(true);
                  addSysLog("[SYS] Ambient daydream loop activated.");
                  setTimeout(() => resetDaydreamTimer(), 500);
                }}
              >
                Active
              </button>
              <button 
                type="button"
                className={`toggle-btn ${!enableDaydreamLoop ? 'selected' : ''}`}
                onClick={() => {
                  setEnableDaydreamLoop(false);
                  if (daydreamTimerRef.current) {
                    clearTimeout(daydreamTimerRef.current);
                    daydreamTimerRef.current = null;
                  }
                  addSysLog("[SYS] Ambient daydream loop deactivated.");
                }}
              >
                Disabled
              </button>
            </div>
            {enableDaydreamLoop && (
              <div className="animation-fade" style={{ marginTop: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', opacity: 0.8, marginBottom: '4px' }}>
                  <label>Interval Between Daydreams</label>
                  <span>{daydreamInterval}s</span>
                </div>
                <input 
                  type="range"
                  min="10"
                  max="120"
                  step="5"
                  value={daydreamInterval}
                  onChange={(e) => setDaydreamInterval(parseInt(e.target.value))}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
            )}
          </div>



          <div className="live-settings animation-fade">
            <form onSubmit={handleLoadModel} className="token-form">
              <label>Hugging Face API Token</label>
              <div className="input-with-btn">
                <input
                  type="password"
                  placeholder="hf_..."
                  value={hfToken}
                  onChange={(e) => setHfToken(e.target.value)}
                  className="glass-input"
                />
                <button type="submit" className="glass-btn btn-primary" disabled={backendStatus.loading}>
                  {backendStatus.loading ? <RefreshCw className="spin" size={16} /> : 'Load Model'}
                </button>
              </div>
            </form>

            {backendStatus.loading && (
              <div className="progress-container">
                <div className="progress-text">
                  <span>{backendStatus.status}</span>
                  <span>{backendStatus.progress}%</span>
                </div>
                <div className="progress-bar-bg">
                  <div className="progress-bar-fill" style={{ width: `${backendStatus.progress}%` }} />
                </div>
              </div>
            )}

            {backendStatus.loaded && (
              <div className="alert-box success">
                <Cpu size={16} />
                <span>Model cached and running!</span>
              </div>
            )}
          </div>

          <div className="setting-group">
            <label>Render Options</label>
            <div className="checkbox-row">
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={showSkeleton} 
                  onChange={(e) => setShowSkeleton(e.target.checked)} 
                />
                Show Rig Joint Skeleton
              </label>
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={showGrid} 
                  onChange={(e) => setShowGrid(e.target.checked)} 
                />
                Show Hologram Grid
              </label>
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={enableCursorTracking} 
                  onChange={(e) => setEnableCursorTracking(e.target.checked)} 
                />
                Interactive Cursor Gaze Tracking
              </label>
              <label className="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={enableMicLipSync} 
                  onChange={(e) => setEnableMicLipSync(e.target.checked)} 
                />
                <span className="text-pink">Microphone Voice Input Lip Sync</span>
              </label>
            </div>
          </div>

          <div className="setting-group">
            <label>Camera Coordinates & Zoom</label>
            <div className="range-row" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
              <div className="range-item" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="label-text" style={{ fontSize: '12px', color: '#94a3b8' }}>Scale Zoom: {(cameraZoom * 100).toFixed(0)}%</span>
                <input
                  type="range"
                  min="0.3"
                  max="2.5"
                  step="0.05"
                  value={cameraZoom}
                  onChange={(e) => setCameraZoom(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--color-primary)' }}
                />
              </div>
              <div className="range-item" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="label-text" style={{ fontSize: '12px', color: '#94a3b8' }}>Horizontal Pan (X): {cameraX}px</span>
                <input
                  type="range"
                  min="-250"
                  max="250"
                  step="1"
                  value={cameraX}
                  onChange={(e) => setCameraX(parseInt(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--color-cyan)' }}
                />
              </div>
              <div className="range-item" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="label-text" style={{ fontSize: '12px', color: '#94a3b8' }}>Vertical Pan (Y): {cameraY}px</span>
                <input
                  type="range"
                  min="-300"
                  max="300"
                  step="1"
                  value={cameraY}
                  onChange={(e) => setCameraY(parseInt(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--color-cyan)' }}
                />
              </div>
              <button 
                type="button" 
                onClick={() => {
                  setCameraZoom(1.0);
                  setCameraX(0);
                  setCameraY(0);
                }} 
                className="glass-btn btn-sec"
                style={{ alignSelf: 'flex-start', marginTop: '4px', padding: '6px 12px', fontSize: '12px' }}
              >
                Reset Camera
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <main className="main-content">
        
        {/* LEFT COLUMN: VIRTUAL VIEWPORT */}
        <section 
          className="viewport-section glass-panel"
          onMouseDown={handleViewportMouseDown}
          onMouseMove={handleViewportMouseMove}
          onMouseUp={handleViewportMouseUp}
          onMouseLeave={handleViewportMouseUp}
        >
          <div className="hud-corner top-left" />
          <div className="hud-corner top-right" />
          <div className="hud-corner bottom-left" />
          <div className="hud-corner bottom-right" />
          
          <div className="hud-scanline" />

          {/* Interactive Click Zones */}
          <div className="click-zone-hat" onMouseDown={handleHatClick} title="Tap to adjust Hat" />
          <div className="click-zone-face" onMouseDown={handleCheeksClick} title="Tap to tickle cheeks" />
          <div className="click-zone-clipboard" onMouseDown={handleClipboardClick} title="Tap to read recipe" />

          <div className="viewport-header">
            <div className="indicator">
              <span className="blink-dot" />
              <span className="text-pink">CYBER KITCHEN HOLOGRAM</span>
            </div>
            
            {currentEmotion !== 'neutral' && (
              <span className="emotion-tag text-purple border-purple glow-purple">
                {currentEmotion.toUpperCase()} ({Math.round(currentEmotionIntensity * 100)}%)
              </span>
            )}
            {lastAction !== 'none' && (
              <span className="action-tag text-cyan border-cyan glow-cyan">
                {lastAction.toUpperCase()}
              </span>
            )}
          </div>

          <div className="vtuber-display" style={{ position: 'relative' }}>
            <ChefCharacter 
              params={params} 
              showSkeleton={showSkeleton} 
              activeCreature={activeCreature}
              cameraZoom={cameraZoom}
              cameraX={cameraX}
              cameraY={cameraY}
              onCameraChange={(zoom, x, y) => {
                setCameraZoom(zoom);
                setCameraX(x);
                setCameraY(y);
              }}
            />

            {/* Camera Presets Toolbar */}
            <div 
              className="camera-presets-toolbar glass-panel" 
              style={{
                position: 'absolute',
                top: '16px',
                left: '16px',
                right: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 12px',
                borderRadius: '12px',
                background: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(168, 85, 247, 0.25)',
                boxShadow: '0 4px 20px 0 rgba(0, 0, 0, 0.4)',
                zIndex: 10,
                backdropFilter: 'blur(6px)'
              }}
            >
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setCameraZoom(1.8);
                    setCameraX(0);
                    setCameraY(120);
                  }}
                  className={`glass-btn ${cameraZoom === 1.8 && cameraX === 0 && cameraY === 120 ? 'btn-primary' : 'btn-sec'}`}
                  style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '6px', height: '26px' }}
                >
                  👤 Close Up
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraZoom(1.15);
                    setCameraX(0);
                    setCameraY(-20);
                  }}
                  className={`glass-btn ${cameraZoom === 1.15 && cameraX === 0 && cameraY === -20 ? 'btn-primary' : 'btn-sec'}`}
                  style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '6px', height: '26px' }}
                >
                  🧍 Medium
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraZoom(0.75);
                    setCameraX(0);
                    setCameraY(-70);
                  }}
                  className={`glass-btn ${cameraZoom === 0.75 && cameraX === 0 && cameraY === -70 ? 'btn-primary' : 'btn-sec'}`}
                  style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '6px', height: '26px' }}
                >
                  🎬 Full Body
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCameraZoom(1.0);
                  setCameraX(0);
                  setCameraY(0);
                }}
                className="glass-btn btn-sec"
                style={{ padding: '4px 8px', fontSize: '11px', borderRadius: '6px', height: '26px', display: 'flex', alignItems: 'center', gap: '3px' }}
                title="Reset Camera"
              >
                Reset
              </button>
            </div>

            {/* Instruction Tip overlay */}
            <div 
              style={{
                position: 'absolute',
                top: '56px',
                left: '0',
                width: '100%',
                display: 'flex',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: 9
              }}
            >
              <div 
                style={{
                  fontSize: '9.5px',
                  color: 'rgba(255,255,255,0.45)',
                  background: 'rgba(15, 23, 42, 0.55)',
                  padding: '3px 10px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  backdropFilter: 'blur(3px)'
                }}
              >
                🖱️ Right-Click + Drag to Pan | Scroll to Zoom
              </div>
            </div>

            {/* Particles */}
            {particles.map(p => (
              <div
                key={p.id}
                style={{
                  position: 'absolute',
                  left: p.x,
                  top: p.y,
                  fontSize: p.size,
                  color: p.color,
                  opacity: p.alpha,
                  pointerEvents: 'none',
                  textShadow: `0 0 8px ${p.color}`,
                  transform: `translate(-50%, -50%) rotate(${p.rotation}deg)`,
                  transition: 'opacity 0.05s linear'
                }}
              >
                {p.char}
              </div>
            ))}

            {/* Camera Floating HUD Controls */}
            <div 
              className="camera-hud-controls glass-panel" 
              style={{
                position: 'absolute',
                bottom: '16px',
                right: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                padding: '10px',
                borderRadius: '16px',
                background: 'rgba(15, 23, 42, 0.65)',
                border: '1px solid rgba(168, 85, 247, 0.3)',
                boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.5)',
                zIndex: 10,
                backdropFilter: 'blur(8px)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'center', fontSize: '10px', color: '#94a3b8', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '2px' }}>
                Camera
              </div>
              
              {/* Pan D-Pad */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', width: '90px', height: '90px' }}>
                <div />
                <button
                  type="button"
                  onClick={() => setCameraY(prev => Math.max(-300, prev - 10))}
                  title="Pan Up"
                  className="glass-btn btn-sec"
                  style={{ padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ArrowUp size={16} />
                </button>
                <div />
                
                <button
                  type="button"
                  onClick={() => setCameraX(prev => Math.max(-250, prev - 10))}
                  title="Pan Left"
                  className="glass-btn btn-sec"
                  style={{ padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ArrowLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraZoom(1.0);
                    setCameraX(0);
                    setCameraY(0);
                  }}
                  title="Reset Camera"
                  className="glass-btn btn-sec"
                  style={{ padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 'bold', borderRadius: '8px' }}
                >
                  RST
                </button>
                <button
                  type="button"
                  onClick={() => setCameraX(prev => Math.min(250, prev + 10))}
                  title="Pan Right"
                  className="glass-btn btn-sec"
                  style={{ padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ArrowRight size={16} />
                </button>
                
                <div />
                <button
                  type="button"
                  onClick={() => setCameraY(prev => Math.min(300, prev + 10))}
                  title="Pan Down"
                  className="glass-btn btn-sec"
                  style={{ padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ArrowDown size={16} />
                </button>
                <div />
              </div>

              {/* Zoom Buttons */}
              <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => setCameraZoom(prev => Math.max(0.3, parseFloat((prev - 0.1).toFixed(2))))}
                  title="Zoom Out"
                  className="glass-btn btn-sec"
                  style={{ flex: 1, height: '28px', padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ZoomOut size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setCameraZoom(prev => Math.min(2.5, parseFloat((prev + 0.1).toFixed(2))))}
                  title="Zoom In"
                  className="glass-btn btn-sec"
                  style={{ flex: 1, height: '28px', padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' }}
                >
                  <ZoomIn size={14} />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: CHAT & BRAIN STATS */}
        <section className="side-panels">
          
          {/* TOP CARD: SPLIT COGNITIVE MONOLOGUE & SYSTEM LOGS */}
          <div className="brain-panel glass-panel">
            <div className="panel-header">
              <Brain size={18} className="text-purple" />
              <h2>GEMMA'S INTERNAL MONOLOGUE</h2>
            </div>
            <div className="monologue-console">
              {thoughtDelta ? (
                <p className="thought-stream">
                  {thoughtDelta}
                  <span className="thought-cursor" />
                </p>
              ) : (
                <p className="thought-resting">{latestThought}</p>
              )}
            </div>

            {/* Retro Monospace System Log Logger Terminal */}
            <div className="panel-header border-top-glow">
              <Terminal size={15} className="text-cyan" />
              <h2>SYSTEM ENGINE REAL-TIME SIGNALS</h2>
            </div>
            <div className="log-console-block" ref={logScrollerRef}>
              {sysLogs.map((logLine, idx) => (
                <div key={idx} className="log-line">
                  {logLine}
                </div>
              ))}
            </div>
          </div>



          {/* BOTTOM CARD: TELEMETRY & TRIGGERS */}
          <div className="telemetry-panel glass-panel">
            <div className="panel-header">
              <Sliders size={18} className="text-cyan" />
              <h2>TELEMETRY RIG & MANUAL OVERRIDES</h2>
              <button 
                className={`override-toggle ${manualOverride ? 'active' : ''}`}
                onClick={() => {
                  if (!manualOverride) {
                    setManualSliders({
                      headYaw: params.headYaw,
                      headPitch: params.headPitch,
                      headRoll: params.headRoll,
                      eyeBallX: params.eyeBallX,
                      eyeBallY: params.eyeBallY,
                      mouthOpen: params.mouthOpen,
                      mouthForm: params.mouthForm,
                      blush: params.blush
                    });
                  } else {
                    harnessRef.current.reset();
                  }
                  setManualOverride(!manualOverride);
                }}
              >
                {manualOverride ? 'Manual Override Active' : 'Physics Harness Active'}
              </button>
            </div>

            <div className="sliders-grid">
              
              {/* TRIGGER BUTTONS GRID */}
              <div className="triggers-section">
                <h3>EMOTION PRESETS</h3>
                <div className="trigger-buttons-row">
                  {['joy', 'surprise', 'sorrow', 'anger', 'thinking', 'neutral'].map((emo) => (
                    <button 
                      key={emo} 
                      className={`trigger-action-btn ${currentEmotion === emo ? 'active' : ''}`}
                      onClick={() => {
                        harnessRef.current.setEmotion(emo, 1.0);
                        setCurrentEmotion(emo);
                        setCurrentEmotionIntensity(1.0);
                        spawnEmotionParticles(emo);
                      }}
                    >
                      {emo}
                    </button>
                  ))}
                </div>

                <h3>PHYSICAL IMPULSE ACTIONS</h3>
                <div className="trigger-buttons-row">
                  {['nod', 'shake_head', 'laugh', 'blush', 'sigh'].map((act) => (
                    <button 
                      key={act} 
                      className={`trigger-action-btn`}
                      onClick={() => {
                        harnessRef.current.triggerAction(act);
                        setLastAction(act);
                        
                        const hx = 200 + params.headYaw * 32;
                        const hy = 240 - params.headPitch * 24;
                        if (act === 'sigh') spawnParticlesAt('steam', hx, hy + 80, 7);
                        else if (act === 'laugh') spawnParticlesAt('music', hx, hy + 80, 8);
                        else if (act === 'blush') spawnParticlesAt('heart', hx, hy + 40, 9);
                      }}
                    >
                      {act.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {/* TELEMETRY CONTROLS */}
              <h3>RIG SENSORS (REAL-TIME SCROLLING OSCILLOSCOPES)</h3>
              {Object.keys(manualSliders).map((paramName) => {
                const k = paramName as keyof typeof manualSliders;
                const isClamped01 = k.includes('Open') || k === 'blush' || k === 'mouthOpen';
                const min = isClamped01 ? 0 : -1;
                const max = 1;
                const currentVal = params[k];
                
                let color = 'var(--neon-cyan)';
                if (k.startsWith('head')) color = 'var(--neon-purple)';
                else if (k.startsWith('mouth')) color = 'var(--neon-pink)';
                else if (k === 'blush') color = 'var(--neon-red)';
                
                return (
                  <div key={k} className="slider-row-layout">
                    <div className="slider-meta">
                      <span className="slider-title">{k}</span>
                      <span className="slider-val">{currentVal.toFixed(2)}</span>
                    </div>
                    
                    <div className="slider-chart-combo">
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step="0.05"
                        value={manualOverride ? manualSliders[k] : currentVal}
                        disabled={!manualOverride}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setManualSliders(prev => ({ ...prev, [k]: val }));
                        }}
                        className="rig-range-slider"
                      />
                      
                      <TelemetryChart 
                        value={currentVal} 
                        min={min} 
                        max={max} 
                        color={color} 
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </section>

      </main>
    </div>
  );
};
