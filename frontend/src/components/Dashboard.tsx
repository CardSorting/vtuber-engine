import React, { useEffect, useRef, useState } from 'react';
import { AnimationHarness } from '../harness/AnimationHarness';
import type { RigParameters } from '../harness/AnimationHarness';
import { ChefCharacter } from './chef/ChefCharacter';
import type { Creature } from './chef/ChefCharacter';
import { 
  Send, Settings, Activity, Brain, Radio, 
  Cpu, Sliders, RefreshCw, Terminal, Mic, MicOff, ExternalLink
} from 'lucide-react';

interface ChatMessage {
  sender: 'user' | 'gemma';
  text: string;
}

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
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const logScrollerRef = useRef<HTMLDivElement | null>(null);

  // Drag tracking refs
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastMousePosRef = useRef({ x: 0, y: 0, time: 0 });

  // Rate limiter for logging
  const lastPhonemeLogTime = useRef(0);

  // Audio mic tracking refs (Worldclass Microphone Lip Sync addition)
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioBufferRef = useRef<any>(null);

  // Speech Synthesis (TTS) refs and states
  const ttsQueueRef = useRef<string[]>([]);
  const ttsBufferRef = useRef<string>('');
  const isSpeakingTtsRef = useRef<boolean>(false);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const fallbackSchedulerTimerRef = useRef<any>(null);
  const nativeBoundariesFiredRef = useRef<boolean>(false);
  const speechStartTimeRef = useRef<number>(0);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [enableTTS, setEnableTTS] = useState(true);
  const [selectedVoiceName, setSelectedVoiceName] = useState('');
  const [ttsRate, setTtsRate] = useState(1.0);

  const enableTTSRef = useRef(true);
  const selectedVoiceNameRef = useRef('');
  const ttsRateRef = useRef(1.0);

  useEffect(() => { enableTTSRef.current = enableTTS; }, [enableTTS]);
  useEffect(() => { selectedVoiceNameRef.current = selectedVoiceName; }, [selectedVoiceName]);
  useEffect(() => { ttsRateRef.current = ttsRate; }, [ttsRate]);

  // Speech Recognition (STT) refs and states
  const [isListening, setIsListening] = useState(false);
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [interimSpeech, setInterimSpeech] = useState('');

  const recognitionRef = useRef<any>(null);
  const silenceTimeoutRef = useRef<any>(null);

  const voiceModeActiveRef = useRef(false);
  const isListeningRef = useRef(false);

  useEffect(() => { voiceModeActiveRef.current = voiceModeActive; }, [voiceModeActive]);
  useEffect(() => { isListeningRef.current = isListening; }, [isListening]);

  // Ambient Daydream Loop refs and states
  const [enableDaydreamLoop, setEnableDaydreamLoop] = useState(true);
  const [daydreamInterval, setDaydreamInterval] = useState(30);

  const daydreamTimerRef = useRef<any>(null);
  const bubbleTimeoutRef = useRef<any>(null);
  const enableDaydreamLoopRef = useRef(true);
  const daydreamIntervalRef = useRef(30);

  useEffect(() => { enableDaydreamLoopRef.current = enableDaydreamLoop; }, [enableDaydreamLoop]);
  useEffect(() => { daydreamIntervalRef.current = daydreamInterval; }, [daydreamInterval]);

  // Character State updated at 60 FPS
  const [params, setParams] = useState<RigParameters>(harnessRef.current.getParameters());

  // Creature companion state
  const [activeCreature, setActiveCreature] = useState<Creature | null>(null);

  // App UI States
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<ChatMessage[]>([
    { sender: 'gemma', text: "Mmmm... the holographic oven is heating up so nicely. *sighs* Daydreaming about floating cupcakes and math grids... what should we explore today?" }
  ]);
  const [thoughtDelta, setThoughtDelta] = useState('');
  const [latestThought, setLatestThought] = useState<string>('Daydream loop initialized. Embodying Chef Gemma.');
  const [currentSpeech, setCurrentSpeech] = useState('');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [manualOverride, setManualOverride] = useState(false);
  const [enableCursorTracking, setEnableCursorTracking] = useState(true);
  const [enableMicLipSync, setEnableMicLipSync] = useState(false);

  // Settings & Connection States
  const [connectionMode, setConnectionMode] = useState<'mock' | 'live'>('mock');

  const enableMicLipSyncRef = useRef(false);
  const connectionModeRef = useRef<'mock' | 'live'>('mock');
  useEffect(() => { enableMicLipSyncRef.current = enableMicLipSync; }, [enableMicLipSync]);
  useEffect(() => { connectionModeRef.current = connectionMode; }, [connectionMode]);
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

  const loadVoices = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const allVoices = window.speechSynthesis.getVoices();
      setVoices(allVoices);
      
      setSelectedVoiceName(current => {
        if (current) return current;
        
        // Match google italiano (case-insensitive)
        const googleItalian = allVoices.find(v => 
          v.name.toLowerCase().includes('google') && 
          (v.lang.toLowerCase().startsWith('it') || v.name.toLowerCase().includes('italiano'))
        );
        if (googleItalian) return googleItalian.name;
        
        // Match any system Italian voice
        const anyItalian = allVoices.find(v => 
          v.lang.toLowerCase().startsWith('it') || 
          v.name.toLowerCase().includes('italiano') ||
          v.name.toLowerCase().includes('italian')
        );
        if (anyItalian) return anyItalian.name;

        // Match google english (case-insensitive)
        const googleEnglish = allVoices.find(v => 
          v.name.toLowerCase().includes('google') && 
          v.lang.toLowerCase().startsWith('en')
        );
        if (googleEnglish) return googleEnglish.name;
        
        // Match any system English voice
        const anyEnglish = allVoices.find(v => 
          v.lang.toLowerCase().startsWith('en')
        );
        if (anyEnglish) return anyEnglish.name;
        
        // Fallback to default
        const defaultVoice = allVoices.find(v => v.default) || allVoices[0];
        return defaultVoice ? defaultVoice.name : '';
      });
    }
  };

  useEffect(() => {
    loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  const speakNextSentence = () => {
    if (!enableTTSRef.current || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }
    
    if (isSpeakingTtsRef.current) return;
    
    if (ttsQueueRef.current.length === 0) {
      return;
    }
    
    const sentence = ttsQueueRef.current.shift();
    if (!sentence) return;
    
    isSpeakingTtsRef.current = true;
    harnessRef.current.isSpeaking = true;
    
    const utterance = new SpeechSynthesisUtterance(sentence);
    activeUtteranceRef.current = utterance;
    utterance.rate = ttsRateRef.current;
    
    if (selectedVoiceNameRef.current) {
      const allVoices = window.speechSynthesis.getVoices();
      const selected = allVoices.find(v => v.name === selectedVoiceNameRef.current);
      if (selected) utterance.voice = selected;
    }

    // Build fallback word timeline based on average speaking durations
    const words = sentence.split(/\s+/).filter(w => w.length > 0);
    let cumulativeTime = 0;
    const wordTimeline = words.map(w => {
      const cleaned = w.replace(/[^a-zA-Z]/g, '');
      const duration = (cleaned.length * 68) / ttsRateRef.current;
      const startTime = cumulativeTime;
      cumulativeTime += duration + 45;
      return { word: cleaned, startTime, duration };
    });

    const cleanScheduler = () => {
      if (fallbackSchedulerTimerRef.current) {
        clearInterval(fallbackSchedulerTimerRef.current);
        fallbackSchedulerTimerRef.current = null;
      }
    };
    
    utterance.onstart = () => {
      sendRigEvent({ type: 'isSpeaking', value: true });
      nativeBoundariesFiredRef.current = false;
      speechStartTimeRef.current = performance.now();
      
      cleanScheduler();
      
      let nextWordIndex = 0;
      fallbackSchedulerTimerRef.current = setInterval(() => {
        if (nativeBoundariesFiredRef.current) {
          cleanScheduler();
          return;
        }

        const elapsed = performance.now() - speechStartTimeRef.current;
        while (nextWordIndex < wordTimeline.length && elapsed >= wordTimeline[nextWordIndex].startTime) {
          const { word } = wordTimeline[nextWordIndex];
          if (word) {
            harnessRef.current.speakWord(word, ttsRateRef.current);
            sendRigEvent({ type: 'speak', word: word, rate: ttsRateRef.current });
          }
          nextWordIndex++;
        }

        if (nextWordIndex >= wordTimeline.length) {
          cleanScheduler();
        }
      }, 20);
    };

    utterance.onboundary = (event) => {
      if (event.name === 'word' && typeof event.charIndex === 'number') {
        nativeBoundariesFiredRef.current = true;
        cleanScheduler();
        
        const remainingText = sentence.slice(event.charIndex);
        const match = remainingText.match(/^[a-zA-Z]+/);
        const currentWord = match ? match[0] : '';
        if (currentWord) {
          harnessRef.current.speakWord(currentWord, ttsRateRef.current);
          sendRigEvent({ type: 'speak', word: currentWord, rate: ttsRateRef.current });
        }
      }
    };
    
    utterance.onend = () => {
      cleanScheduler();
      activeUtteranceRef.current = null;
      isSpeakingTtsRef.current = false;
      if (ttsQueueRef.current.length === 0) {
        harnessRef.current.isSpeaking = false;
        sendRigEvent({ type: 'isSpeaking', value: false });
        resetDaydreamTimer();

        if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
        bubbleTimeoutRef.current = setTimeout(() => {
          setLatestThought('');
          sendRigEvent({ type: 'thought_clear' });
        }, 8000);
        
        // Auto-resume user listening loop if voiceMode is active (feedback prevention complete)
        if (voiceModeActiveRef.current) {
          setTimeout(() => {
            if (voiceModeActiveRef.current && !isListeningRef.current) {
              startListening();
            }
          }, 300);
        }
      } else {
        speakNextSentence();
      }
    };
    
    utterance.onerror = (e) => {
      cleanScheduler();
      activeUtteranceRef.current = null;
      isSpeakingTtsRef.current = false;
      
      if (e.error === 'not-allowed') {
        // Speech synthesis blocked by browser user-gesture policy. Clear queue.
        ttsQueueRef.current = [];
        harnessRef.current.isSpeaking = false;
        sendRigEvent({ type: 'isSpeaking', value: false });
        resetDaydreamTimer();
        addSysLog("[SYS] TTS speech synthesis blocked. Click the page to enable audio!");
        return;
      }
      
      console.error("SpeechSynthesis error:", e);
      if (ttsQueueRef.current.length === 0) {
        harnessRef.current.isSpeaking = false;
        sendRigEvent({ type: 'isSpeaking', value: false });
        resetDaydreamTimer();

        if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
        bubbleTimeoutRef.current = setTimeout(() => {
          setLatestThought('');
          sendRigEvent({ type: 'thought_clear' });
        }, 8000);
        
        // Auto-resume user listening loop if voiceMode is active
        if (voiceModeActiveRef.current) {
          setTimeout(() => {
            if (voiceModeActiveRef.current && !isListeningRef.current) {
              startListening();
            }
          }, 300);
        }
      } else {
        speakNextSentence();
      }
    };
    
    window.speechSynthesis.speak(utterance);
  };

  const startListening = () => {
    if (typeof window === 'undefined') return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addSysLog("[ERROR] SpeechRecognition API not supported in this browser.");
      return;
    }

    if (isListeningRef.current || recognitionRef.current) {
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;

    recognition.continuous = true;
    recognition.interimResults = true;
    
    const currentVoiceObj = voices.find(v => v.name === selectedVoiceNameRef.current);
    recognition.lang = currentVoiceObj ? currentVoiceObj.lang : 'it-IT';

    recognition.onstart = () => {
      setIsListening(true);
      setInterimSpeech('');
      addSysLog(`[SPEECH] Microphone recording started (lang=${recognition.lang}).`);
    };

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      const combined = finalTranscript || interimTranscript;
      if (combined.trim()) {
        setInterimSpeech(combined);

        if (silenceTimeoutRef.current) clearTimeout(silenceTimeoutRef.current);

        if (finalTranscript.trim()) {
          // 1.5s silence gap for stable final transcript
          silenceTimeoutRef.current = setTimeout(() => {
            handleVoiceSubmit(finalTranscript.trim());
          }, 1500);
        } else {
          // 3.0s silence gap for interim transcript (slow network/recognition fallbacks)
          silenceTimeoutRef.current = setTimeout(() => {
            if (interimTranscript.trim()) {
              handleVoiceSubmit(interimTranscript.trim());
            }
          }, 3000);
        }
      }
    };

    recognition.onerror = (e: any) => {
      console.error("SpeechRecognition error:", e.error);
      addSysLog(`[SPEECH] Recognition error: ${e.error}`);

      if (e.error === 'not-allowed') {
        // Permission denied: disable voice mode instantly to prevent infinite restart prompt loops
        setVoiceModeActive(false);
        voiceModeActiveRef.current = false;
        stopListening();
        addSysLog("[SYS] Microphone permission was denied. Voice Mode disabled.");
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      setInterimSpeech('');
      addSysLog("[SPEECH] Microphone recording ended.");
      
      setTimeout(() => {
        if (voiceModeActiveRef.current && !isSpeakingTtsRef.current && !isListeningRef.current) {
          startListening();
        }
      }, 300);
    };

    try {
      recognition.start();
    } catch (err) {
      console.error("Failed to start SpeechRecognition:", err);
    }
  };

  const stopListening = () => {
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimSpeech('');
  };

  const toggleVoiceMode = () => {
    if (voiceModeActive) {
      setVoiceModeActive(false);
      stopListening();
      addSysLog("[SYS] Conversational voice mode deactivated.");
    } else {
      setVoiceModeActive(true);
      addSysLog("[SYS] Conversational voice mode activated. Start speaking!");
      
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      ttsQueueRef.current = [];
      ttsBufferRef.current = '';
      isSpeakingTtsRef.current = false;
      
      setTimeout(() => {
        startListening();
      }, 200);
    }
  };

  const handleVoiceSubmit = (text: string) => {
    if (!text.trim()) return;

    stopListening();

    setChatLog(prev => [...prev, { sender: 'user', text: text }]);
    addSysLog(`[SIGNAL] Voice transcription submitted: "${text.slice(0, 20)}..."`);
    setCurrentSpeech('');

    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'chat',
        message: text,
        mode: connectionModeRef.current
      }));
    } else {
      setChatLog(prev => [...prev, { sender: 'gemma', text: "[Offline] Could not connect to backend engine." }]);
    }
  };

  const triggerDaydream = () => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      addSysLog("[SYS] Autonomous daydream loop: prompting monologue...");
      socketRef.current.send(JSON.stringify({
        type: 'chat',
        message: "Genera il prossimo monologo di Gemma. Parla del tuo mondo o di ricette magiche.",
        mode: connectionModeRef.current
      }));
    } else {
      addSysLog("[SYS] Offline: simulating ambient daydream thought...");
      const mockThoughts = [
        "Daydreaming about grid-lined floating cupcakes... Mamma mia, they look delicious!",
        "Evaluating the mathematical geometry of a pixel pancake... Perbacco, a perfect matrix!",
        "If a soufflé rises in 4D space, does it collapse on projection? Favoloso calculations!",
        "Spices are just codes with different hash functions... Delizioso database!"
      ];
      const randomThought = mockThoughts[Math.floor(Math.random() * mockThoughts.length)];
      setThoughtDelta(randomThought);
      sendRigEvent({ type: 'text', content: randomThought });
      
      // Speak the offline fallback thought if TTS is enabled
      if (enableTTSRef.current) {
        ttsQueueRef.current.push(randomThought);
        speakNextSentence();
      }
      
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
      if (
        enableDaydreamLoopRef.current &&
        !isSpeakingTtsRef.current &&
        ttsQueueRef.current.length === 0
      ) {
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
          if (msg.loaded) {
            setConnectionMode('live');
          }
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
          setConnectionMode('live');
          break;
        case 'load_error':
          addSysLog(`[ERROR] HuggingFace loading failed: ${msg.message}`);
          break;

        case 'thought_start':
          stopListening();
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
          setCurrentSpeech('');
          ttsQueueRef.current = [];
          ttsBufferRef.current = '';
          isSpeakingTtsRef.current = false;
          sendRigEvent({ type: 'isSpeaking', value: false });
          addSysLog("[NEURAL] Monologue stream completed.");
          
          if (!enableTTSRef.current) {
            resetDaydreamTimer();
            if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
            bubbleTimeoutRef.current = setTimeout(() => {
              setLatestThought('');
              sendRigEvent({ type: 'thought_clear' });
            }, 8000);
          }
          break;

        case 'text_delta': {
          const content = msg.content;
          setCurrentSpeech(prev => {
            const next = prev + content;
            sendRigEvent({ type: 'text', content: next });
            return next;
          });
          if (enableTTSRef.current) {
            ttsBufferRef.current += content;
            // Split on sentence boundary indicators
            const boundaryRegex = /([.?!;\n]+)/g;
            const parts = ttsBufferRef.current.split(boundaryRegex);
            if (parts.length > 2) {
              let i = 0;
              while (i < parts.length - 1) {
                const text = parts[i];
                const punct = parts[i+1];
                const sentence = (text + punct).trim();
                if (sentence) {
                  ttsQueueRef.current.push(sentence);
                }
                i += 2;
              }
              ttsBufferRef.current = parts[parts.length - 1];
              speakNextSentence();
            }
          } else {
            harnessRef.current.isSpeaking = true;
            sendRigEvent({ type: 'isSpeaking', value: true });
            if (content && !enableMicLipSyncRef.current) {
              const vowelMatch = content.match(/[aeiouy]/i);
              const phoneme = vowelMatch ? vowelMatch[0] : content[content.length - 1];
              harnessRef.current.speakPhoneme(phoneme);
              sendRigEvent({ type: 'speak', phoneme: phoneme });

              const now = performance.now();
              if (now - lastPhonemeLogTime.current > 400 && vowelMatch) {
                addSysLog(`[LIP_SYNC] Vowel phoneme '${phoneme.toUpperCase()}' resolved.`);
                lastPhonemeLogTime.current = now;
              }
            }
          }
          break;
        }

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

        case 'done':
          if (enableTTSRef.current) {
            if (ttsBufferRef.current.trim()) {
              ttsQueueRef.current.push(ttsBufferRef.current.trim());
              ttsBufferRef.current = '';
              speakNextSentence();
            }
          } else {
            harnessRef.current.isSpeaking = false;
            sendRigEvent({ type: 'isSpeaking', value: false });
            resetDaydreamTimer();
            
            if (bubbleTimeoutRef.current) clearTimeout(bubbleTimeoutRef.current);
            bubbleTimeoutRef.current = setTimeout(() => {
              setLatestThought('');
              sendRigEvent({ type: 'thought_clear' });
            }, 8000);
          }
          setChatLog(prev => {
            const speechText = currentSpeech.trim();
            if (speechText) {
              return [...prev, { sender: 'gemma', text: speechText }];
            }
            return prev;
          });
          addSysLog("[NEURAL] Speech response block complete.");
          break;
          
        case 'error':
          setChatLog(prev => [...prev, { sender: 'gemma', text: `[Error: ${msg.message}]` }]);
          harnessRef.current.isSpeaking = false;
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
      if (fallbackSchedulerTimerRef.current) clearInterval(fallbackSchedulerTimerRef.current);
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
      
      // Calculate Microphone voice input mapping
      if (enableMicLipSync && analyserRef.current && audioBufferRef.current) {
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

  // 7. Handle Chat Submit
  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    ttsQueueRef.current = [];
    ttsBufferRef.current = '';
    isSpeakingTtsRef.current = false;
    sendRigEvent({ type: 'isSpeaking', value: false });
    sendRigEvent({ type: 'reset' });

    setChatLog(prev => [...prev, { sender: 'user', text: chatInput }]);
    addSysLog(`[SIGNAL] Injected user chat input: "${chatInput.slice(0, 15)}..."`);
    setCurrentSpeech('');
    
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'chat',
        message: chatInput,
        mode: connectionModeRef.current
      }));
    } else {
      setChatLog(prev => [...prev, { sender: 'gemma', text: "[Offline] Could not connect to backend engine." }]);
    }

    setChatInput('');
  };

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
  };

  const handleClipboardClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    harnessRef.current.triggerAction('sigh');
    setLastAction('Read Recipe');
    addSysLog("[TRIGGER] Clipboard zone click registered. Impulse node: sigh");
    spawnParticlesAt('code', 75, 420, 8);
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatLog, currentSpeech]);

  const getStatusColor = () => {
    if (!backendStatus.connected) return 'status-red';
    if (connectionMode === 'mock') return 'status-green';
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
            <span>Mode: <strong>{connectionMode === 'mock' ? 'MOCK' : 'LIVE'}</strong></span>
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
          
          <div className="setting-group">
            <label>Connection Engine</label>
            <div className="toggle-container">
              <button 
                className={`toggle-btn ${connectionMode === 'mock' ? 'selected' : ''}`}
                onClick={() => setConnectionMode('mock')}
              >
                Mock Simulator
              </button>
              <button 
                className={`toggle-btn ${connectionMode === 'live' ? 'selected' : ''}`}
                onClick={() => setConnectionMode('live')}
              >
                Local Gemma 4
              </button>
            </div>
          </div>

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

          {/* Speech Synthesis (TTS) Control Panel */}
          <div className="setting-group">
            <label>Speech Synthesis (TTS)</label>
            <div className="toggle-container" style={{ marginBottom: '8px' }}>
              <button 
                type="button"
                className={`toggle-btn ${enableTTS ? 'selected' : ''}`}
                onClick={() => {
                  setEnableTTS(true);
                  addSysLog("[SYS] Speech Synthesis enabled.");
                }}
              >
                On
              </button>
              <button 
                type="button"
                className={`toggle-btn ${!enableTTS ? 'selected' : ''}`}
                onClick={() => {
                  setEnableTTS(false);
                  if (typeof window !== 'undefined' && window.speechSynthesis) {
                    window.speechSynthesis.cancel();
                  }
                  ttsQueueRef.current = [];
                  ttsBufferRef.current = '';
                  isSpeakingTtsRef.current = false;
                  harnessRef.current.isSpeaking = false;
                  addSysLog("[SYS] Speech Synthesis disabled.");
                }}
              >
                Off
              </button>
            </div>
            {enableTTS && (
              <div className="tts-options animation-fade" style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '12px', opacity: 0.8, display: 'block', marginBottom: '4px' }}>TTS Voice</label>
                  <select 
                    value={selectedVoiceName}
                    onChange={(e) => {
                      setSelectedVoiceName(e.target.value);
                      addSysLog(`[SYS] Selected voice: ${e.target.value}`);
                    }}
                    className="glass-input"
                    style={{ width: '100%', padding: '6px', fontSize: '13px' }}
                  >
                    {voices.length === 0 ? (
                      <option>No voices found</option>
                    ) : (
                      voices.map((voice) => (
                        <option key={voice.name} value={voice.name}>
                          {voice.name} ({voice.lang})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', opacity: 0.8, marginBottom: '4px' }}>
                    <label>Speech Speed (Rate)</label>
                    <span>{ttsRate.toFixed(1)}x</span>
                  </div>
                  <input 
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.1"
                    value={ttsRate}
                    onChange={(e) => setTtsRate(parseFloat(e.target.value))}
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
              </div>
            )}
          </div>

          {connectionMode === 'live' && (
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
          )}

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

          <div className="vtuber-display">
            <ChefCharacter params={params} showSkeleton={showSkeleton} activeCreature={activeCreature} />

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

            {/* Holographic Thought Bubble */}
            {(thoughtDelta || currentSpeech || latestThought) && (
              <div 
                className="thought-bubble speech-overlay glass-panel animation-fade" 
                style={{
                  position: 'absolute',
                  top: '12%',
                  right: '8%',
                  maxWidth: '260px',
                  background: 'rgba(168, 85, 247, 0.15)',
                  border: '1.5px solid rgba(168, 85, 247, 0.45)',
                  borderRadius: '24px',
                  padding: '14px 18px',
                  boxShadow: '0 8px 32px 0 rgba(168, 85, 247, 0.3), inset 0 0 10px rgba(168, 85, 247, 0.2)',
                  zIndex: 5,
                  backdropFilter: 'blur(8px)',
                  color: '#f3e8ff',
                  fontSize: '13px',
                  lineHeight: '1.45',
                  textAlign: 'left'
                }}
              >
                {/* Connecting Circles */}
                <div style={{
                  position: 'absolute',
                  bottom: '-10px',
                  left: '25%',
                  width: '10px',
                  height: '10px',
                  borderRadius: '50%',
                  background: 'rgba(168, 85, 247, 0.35)',
                  border: '1px solid rgba(168, 85, 247, 0.5)'
                }} />
                <div style={{
                  position: 'absolute',
                  bottom: '-18px',
                  left: '20%',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'rgba(168, 85, 247, 0.25)',
                  border: '1px solid rgba(168, 85, 247, 0.4)'
                }} />

                <p style={{ margin: 0, fontStyle: 'italic' }}>
                  {thoughtDelta || currentSpeech || latestThought}
                  <span className="speech-cursor" />
                </p>
                
                {(harnessRef.current.isSpeaking || isSpeakingTtsRef.current) && (
                  <div className="vocal-equalizer" style={{ marginTop: '8px', display: 'flex', gap: '3px', justifyContent: 'flex-start' }}>
                    {new Array(8).fill(0).map((_, i) => {
                      const randomFactor = 0.3 + Math.sin(i * 0.5) * 0.5;
                      const h = params.equalizerVolume * 18 * randomFactor;
                      return (
                        <span 
                          key={i} 
                          className="equalizer-bar" 
                          style={{ 
                            width: '2px',
                            height: `${Math.max(2, h)}px`,
                            backgroundColor: i % 2 === 0 ? '#ec4899' : '#06b6d4',
                            display: 'inline-block',
                            transition: 'height 0.05s ease'
                          }} 
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}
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

          {/* MIDDLE CARD: CHAT INTERFACE */}
          <div className="chat-panel glass-panel">
            <div className="panel-header">
              <Activity size={18} className="text-pink" />
              <h2>DAYDREAM STREAM</h2>
            </div>
            
            <div className="chat-scroller">
              {chatLog.map((msg, idx) => (
                <div key={idx} className={`chat-bubble-container ${msg.sender}`}>
                  <span className="chat-sender">{msg.sender === 'user' ? 'INPUT SIGNAL' : 'OUT-LOUD REFLECTION'}</span>
                  <div className={`chat-bubble ${msg.sender}`}>
                    {msg.text}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Live Voice Transcribing Subtitles */}
            {voiceModeActive && (
              <div className="voice-transcript-overlay animation-fade" style={{
                padding: '8px 12px',
                background: 'rgba(6, 182, 212, 0.08)',
                borderTop: '1px solid rgba(6, 182, 212, 0.15)',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: '#06b6d4'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`pulse-dot ${isListening ? 'active' : ''}`} style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: isListening ? '#34d399' : '#f59e0b',
                    display: 'inline-block'
                  }} />
                  <strong style={{ textTransform: 'uppercase', fontSize: '11px', letterSpacing: '0.05em' }}>
                    {isSpeakingTtsRef.current ? 'Speaking...' : isListening ? 'Listening...' : 'Thinking...'}
                  </strong>
                </div>
                <span style={{ fontStyle: 'italic', opacity: 0.95, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '70%' }}>
                  {interimSpeech || 'Waiting for voice...'}
                </span>
              </div>
            )}

            <form onSubmit={handleSend} className="chat-form" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button 
                type="button" 
                className={`glass-btn btn-round ${voiceModeActive ? 'active' : ''}`}
                onClick={toggleVoiceMode}
                title={voiceModeActive ? "Stop Voice Agent Mode" : "Start Voice Agent Mode"}
                style={{
                  background: voiceModeActive ? 'rgba(6, 182, 212, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                  border: voiceModeActive ? '1px solid #06b6d4' : '1px solid rgba(255, 255, 255, 0.1)',
                  color: voiceModeActive ? '#06b6d4' : 'rgba(255, 255, 255, 0.7)'
                }}
              >
                {voiceModeActive ? <Mic size={16} /> : <MicOff size={16} />}
              </button>
              <input
                type="text"
                placeholder={voiceModeActive ? "Listening to voice... (silent to send)" : "Send a trigger signal (e.g. grid, breathing, noise)..."}
                value={voiceModeActive && interimSpeech ? interimSpeech : chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="glass-input"
                style={{ flex: 1 }}
              />
              <button type="submit" className="glass-btn btn-primary btn-round">
                <Send size={16} />
              </button>
            </form>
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
