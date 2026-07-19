import React, { useEffect, useRef, useState } from 'react';
import { AnimationHarness } from '../harness/AnimationHarness';
import type { RigParameters } from '../harness/AnimationHarness';
import { ChefCharacter } from './chef/ChefCharacter';
import { Monitor, Sliders } from 'lucide-react';

export const OverlayView: React.FC = () => {
  const harnessRef = useRef(new AnimationHarness());
  const requestRef = useRef<number | null>(null);
  const prevTimeRef = useRef<number | null>(null);

  // States
  const [params, setParams] = useState<RigParameters>(harnessRef.current.getParameters());
  const [bgType, setBgType] = useState<'green' | 'magenta' | 'blue' | 'transparent'>('green');
  const [characterScale, setCharacterScale] = useState<number>(1.0);
  const [showControls, setShowControls] = useState<boolean>(true);

  // Get background color based on type
  const getBgColor = () => {
    switch (bgType) {
      case 'green': return '#00ff00';
      case 'magenta': return '#ff00ff';
      case 'blue': return '#0000ff';
      case 'transparent': return 'transparent';
      default: return '#00ff00';
    }
  };

  // 1. Storage Sync Listener
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'gemma_rig_event' && e.newValue) {
        try {
          const event = JSON.parse(e.newValue);
          const harness = harnessRef.current;
          switch (event.type) {
            case 'speak':
              harness.speakPhoneme(event.phoneme);
              break;
            case 'isSpeaking':
              harness.isSpeaking = event.value;
              if (!event.value) {
                harness.setTarget('mouthOpen', 0);
                harness.setTarget('equalizerVolume', 0);
              }
              break;
            case 'emotion':
              harness.setEmotion(event.emotion, event.intensity);
              break;
            case 'action':
              harness.triggerAction(event.action);
              break;
            case 'reset':
              harness.reset();
              break;
          }
        } catch (err) {
          console.error("Failed to parse storage event:", err);
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // 2. Animation loop for character physics & sways
  const animate = (time: number) => {
    if (prevTimeRef.current !== null) {
      const dt = (time - prevTimeRef.current) / 1000;
      harnessRef.current.update(dt);
      setParams({ ...harnessRef.current.getParameters() });
    }
    prevTimeRef.current = time;
    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // Auto-hide controls bar after 3 seconds of mouse inactivity
  useEffect(() => {
    if (!showControls) return;
    const timer = setTimeout(() => {
      setShowControls(false);
    }, 4000);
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
          transition: 'transform 0.2s ease-out'
        }}
      >
        <ChefCharacter params={params} />
      </div>
    </div>
  );
};
