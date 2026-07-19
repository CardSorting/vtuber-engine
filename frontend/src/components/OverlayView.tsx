import React, { useEffect, useRef, useState } from 'react';
import { ChefCharacter } from './chef/ChefCharacter';
import type { Creature } from './chef/ChefCharacter';
import { Monitor, Sliders } from 'lucide-react';

import { AnimationRuntime } from '../animation/AnimationRuntime';
import { BroadcastChannelTransport } from '../transport/BroadcastChannelTransport';
import { FallbackAnimationTransport } from '../transport/FallbackAnimationTransport';
import type { AnimationTransport } from '../transport/AnimationTransport';
import type { RigParameters } from '../animation/AnimationTypes';

export const OverlayView: React.FC = () => {
  // V2 Runtime — owns its own independent physics simulation for the OBS scene
  const runtimeRef = useRef(new AnimationRuntime());
  const transportRef = useRef<AnimationTransport | null>(null);
  const currentParamsRef = useRef<RigParameters | null>(null);
  const requestRef = useRef<number | null>(null);

  // States (throttled at 10 Hz)
  const [params, setParams] = useState<RigParameters>(runtimeRef.current.getParameters());
  const [bgType, setBgType] = useState<'green' | 'magenta' | 'blue' | 'transparent'>('green');
  const [characterScale, setCharacterScale] = useState<number>(1.0);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [latestThought, setLatestThought] = useState<string>('');
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [activeCreature, setActiveCreature] = useState<Creature | null>(null);

  // Synchronized Camera Settings (read from localStorage on mount, then synced by transport)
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

  const getBgColor = () => {
    switch (bgType) {
      case 'green':       return '#00ff00';
      case 'magenta':     return '#ff00ff';
      case 'blue':        return '#0000ff';
      case 'transparent': return 'transparent';
      default:            return '#00ff00';
    }
  };

  // 1. BroadcastChannel transport subscription — receives commands from the Dashboard window
  useEffect(() => {
    const transport: AnimationTransport = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannelTransport()
      : new FallbackAnimationTransport();

    transportRef.current = transport;
    const runtime = runtimeRef.current;

    const unsubscribe = transport.subscribe((msg) => {
      const { payload } = msg;

      switch (payload.type) {
        case 'emotion':
          runtime.setEmotion(
            payload.data.name,
            payload.data.intensity,
            payload.data.fadeInMs ?? 400
          );
          break;

        case 'action':
          runtime.triggerAction(payload.data.type as any, payload.data.intensity ?? 1.0);
          break;

        case 'manual':
          runtime.setManualParameter(payload.data.parameter as any, payload.data.value);
          break;

        case 'config':
          runtime.isSpeaking = !payload.data.enableMicLipSync;
          break;

        case 'snapshot':
          // Apply a full snapshot of params (used for initial-sync handshake)
          Object.entries(payload.data.parameters).forEach(([k, v]) => {
            runtime.setManualParameter(k as any, v as number);
          });
          break;

        case 'text':
          setLatestThought(payload.data.content);
          break;

        case 'thought_clear':
          setLatestThought('');
          break;

        case 'spawn_creature':
          setActiveCreature(payload.data);
          break;

        case 'despawn_creature':
          setActiveCreature(null);
          break;

        case 'reset':
          runtime.reset();
          setLatestThought('');
          setIsSpeaking(false);
          setActiveCreature(null);
          break;
      }
    });

    // Camera sync — still via localStorage storage events (cross-window camera panning)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'cameraZoom' && e.newValue) setCameraZoom(parseFloat(e.newValue));
      if (e.key === 'cameraX'    && e.newValue) setCameraX(parseInt(e.newValue));
      if (e.key === 'cameraY'    && e.newValue) setCameraY(parseInt(e.newValue));
    };

    window.addEventListener('storage', handleStorage);

    return () => {
      unsubscribe();
      transport.close();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // 2. Native-rate animation loop — decoupled from React renders
  const animate = (time: number) => {
    runtimeRef.current.update(time, null);
    currentParamsRef.current = runtimeRef.current.getParameters();
    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // 3. Throttled 10 Hz UI state sync
  useEffect(() => {
    const interval = setInterval(() => {
      setParams({ ...runtimeRef.current.getParameters() });
      setIsSpeaking(runtimeRef.current.isSpeaking);
    }, 100);
    return () => clearInterval(interval);
  }, []);

  // 4. Auto-hide controls bar after 4 seconds of mouse inactivity
  useEffect(() => {
    if (!showControls) return;
    const timer = setTimeout(() => setShowControls(false), 4000);
    return () => clearTimeout(timer);
  }, [showControls, bgType, characterScale]);

  return (
    <div 
      className="overlay-container" 
      style={{
        width: '100vw',
        height: '100vh',
        backgroundColor: getBgColor(),
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        cursor: showControls ? 'default' : 'none'
      }}
      onMouseMove={() => setShowControls(true)}
    >
      {/* Floating Control Hub */}
      {showControls && (
        <div 
          className="glass-panel" 
          style={{
            position: 'absolute',
            top: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            padding: '10px 18px',
            borderRadius: '12px',
            border: '1px solid rgba(255,255,255,0.15)',
            boxShadow: '0 8px 32px 0 rgba(0,0,0,0.3)',
            color: '#fff',
            fontSize: '13px',
            pointerEvents: 'auto'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Monitor size={15} className="text-cyan" />
            <strong style={{ letterSpacing: '0.05em' }}>OBS OVERLAY</strong>
          </div>
          
          <div style={{ width: '1px', height: '15px', background: 'rgba(255,255,255,0.2)' }} />

          {/* Chroma Screen Toggles */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>Screen:</span>
            {(['green', 'magenta', 'blue', 'transparent'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setBgType(type)}
                style={{
                  padding: '3px 8px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  border: bgType === type ? '1px solid #06b6d4' : '1px solid rgba(255,255,255,0.15)',
                  background: bgType === type ? 'rgba(6,182,212,0.25)' : 'rgba(255,255,255,0.05)',
                  color: bgType === type ? '#06b6d4' : '#fff',
                  cursor: 'pointer',
                  textTransform: 'capitalize'
                }}
              >
                {type}
              </button>
            ))}
          </div>

          <div style={{ width: '1px', height: '15px', background: 'rgba(255,255,255,0.2)' }} />

          {/* Scale Slider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Sliders size={13} />
            <span>Size:</span>
            <input 
              type="range"
              min="0.5"
              max="2.0"
              step="0.1"
              value={characterScale}
              onChange={(e) => setCharacterScale(parseFloat(e.target.value))}
              style={{ width: '80px', accentColor: '#06b6d4', cursor: 'pointer' }}
            />
            <span>{characterScale.toFixed(1)}x</span>
          </div>
        </div>
      )}

      {/* Character Viewport */}
      <div 
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          transform: `scale(${characterScale})`,
          transition: 'transform 0.2s ease-out',
          position: 'relative'
        }}
      >
        <ChefCharacter 
          params={params}
          paramsRef={currentParamsRef}
          activeCreature={activeCreature} 
          cameraZoom={cameraZoom}
          cameraX={cameraX}
          cameraY={cameraY}
        />

        {/* Floating Thought Bubble (Sync Overlay) */}
        {latestThought && (
          <div 
            className="thought-bubble glass-panel" 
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
              {latestThought}
            </p>
            
            {isSpeaking && (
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
    </div>
  );
};
