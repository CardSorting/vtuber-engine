import React, { useEffect, useRef } from 'react';
import type { RigParameters } from '../../harness/AnimationHarness';

export interface Creature {
  type: 'cat' | 'duck' | 'dog' | 'pig';
  x: number;
  y: number;
  scale: number;
}

interface ChefCharacterProps {
  params: RigParameters;
  showSkeleton?: boolean;
  activeCreature?: Creature | null;
}

export const ChefCharacter: React.FC<ChefCharacterProps> = ({ params, showSkeleton = false, activeCreature = null }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pixiAppRef = useRef<any>(null);
  const live2DModelRef = useRef<any>(null);
  const paramsRef = useRef(params);

  // Keep params ref up to date to prevent stale closures in the Pixi ticker
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    if (!containerRef.current) return;

    let isDestroyed = false;

    // Resolve PIXI and Live2DModel from the global window namespace
    const PIXI = (window as any).PIXI;
    if (!PIXI || !PIXI.live2d || !PIXI.live2d.Live2DModel) {
      console.warn("Live2D or PixiJS CDN scripts not fully loaded yet. Retrying in 100ms...");
      const checkTimer = setInterval(() => {
        const retryPIXI = (window as any).PIXI;
        if (retryPIXI && retryPIXI.live2d && retryPIXI.live2d.Live2DModel) {
          clearInterval(checkTimer);
          if (!isDestroyed) {
            initPixi(retryPIXI);
          }
        }
      }, 100);
      return () => {
        clearInterval(checkTimer);
        isDestroyed = true;
      };
    }

    initPixi(PIXI);

    function initPixi(pixiGlobal: any) {
      if (isDestroyed || !containerRef.current) return;

      const canvas = document.createElement('canvas');
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      containerRef.current.appendChild(canvas);

      // Create the WebGL PixiJS Application
      const app = new pixiGlobal.Application({
        view: canvas,
        autoStart: true,
        backgroundAlpha: 0, // Keep transparent for OBS Pop-out overlay
        width: 400,
        height: 500,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true
      });
      pixiAppRef.current = app;

      // Load Hiyori Live2D Cubism model with manual updates and manual interaction to prevent idle animation override
      pixiGlobal.live2d.Live2DModel.from('/hiyori/hiyori_free_t08.model3.json', { autoUpdate: false, autoInteract: false }).then((model: any) => {
        if (isDestroyed || app.destroyed) return;
        live2DModelRef.current = model;

        // Position model in center of 400x500 viewport
        model.x = 200;
        model.y = 300;
        model.anchor.set(0.5, 0.45);

        // Scale model to fit the viewport nicely
        const scaleX = 400 / model.width;
        const scaleY = 500 / model.height;
        const fitScale = Math.min(scaleX, scaleY) * 0.85;
        model.scale.set(fitScale);

        app.stage.addChild(model);

        // Add tick callback to apply real-time manual and physical spring offsets
        app.ticker.add(() => {
          if (!model.internalModel || !model.internalModel.coreModel) return;

          // 1. Manually update the model's timeline (motion, internal physics)
          model.update(app.ticker.elapsedMS);

          // 2. Overwrite target parameters with our physical spring offsets
          const currentParams = paramsRef.current;
          const coreModel = model.internalModel.coreModel;

          // Map RigParameters to Live2D standard parameters
          // Yaw/Pitch/Roll: Angles are -30 to 30 degrees in Live2D standard
          coreModel.setParameterValueById('ParamAngleX', currentParams.headYaw * 30);
          coreModel.setParameterValueById('ParamAngleY', currentParams.headPitch * 30);
          coreModel.setParameterValueById('ParamAngleZ', currentParams.headRoll * 30);

          // Eyes Gaze: -1 to 1
          coreModel.setParameterValueById('ParamEyeBallX', currentParams.eyeBallX);
          coreModel.setParameterValueById('ParamEyeBallY', currentParams.eyeBallY);

          // Eyelids: 0 (closed) to 1 (open)
          coreModel.setParameterValueById('ParamEyeLOpen', currentParams.eyeLOpen);
          coreModel.setParameterValueById('ParamEyeROpen', currentParams.eyeROpen);

          // Mouth Open: 0 to 1; Mouth Form (Smile/Sad): -1 to 1
          coreModel.setParameterValueById('ParamMouthOpenY', currentParams.mouthOpen);
          coreModel.setParameterValueById('ParamMouthForm', currentParams.mouthForm);

          // Body Angle X/Y/Z: -10 to 10 in Live2D standard
          coreModel.setParameterValueById('ParamBodyAngleX', currentParams.bodyYaw * 10);
          coreModel.setParameterValueById('ParamBodyAngleY', currentParams.bodyPitch * 10);
          coreModel.setParameterValueById('ParamBodyAngleZ', currentParams.bodyRoll * 10);

          // Blush: 0 to 1
          coreModel.setParameterValueById('ParamCheek', currentParams.blush);

          // Ambient Breathing: 0 to 1
          coreModel.setParameterValueById('ParamBreath', currentParams.chestBreath);
        });
      }).catch((err: any) => {
        console.error("Failed to load Live2D model:", err);
      });
    }

    return () => {
      isDestroyed = true;
      if (live2DModelRef.current) {
        live2DModelRef.current.destroy({ children: true, texture: true, baseTexture: true });
        live2DModelRef.current = null;
      }
      if (pixiAppRef.current) {
        pixiAppRef.current.destroy(true, { children: true, texture: true, baseTexture: true });
        pixiAppRef.current = null;
      }
    };
  }, []);

  return (
    <div 
      ref={containerRef} 
      className="vtuber-display-canvas-container" 
      style={{ 
        width: '400px', 
        height: '500px', 
        position: 'relative',
        background: 'transparent'
      }}
    >
      {/* Skeleton overlay / Telemetry HUD overlay in HTML */}
      {showSkeleton && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          border: '1px dashed rgba(6, 182, 212, 0.4)',
          pointerEvents: 'none',
          zIndex: 10,
          color: 'var(--neon-cyan)',
          fontFamily: 'monospace',
          fontSize: '11px',
          padding: '12px',
          background: 'rgba(6, 182, 212, 0.03)'
        }}>
          <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>HIYORI_FREE LIVE2D TELEMETRY</div>
          <div>YAW: {params.headYaw.toFixed(2)} (AngleX: {(params.headYaw * 30).toFixed(1)}°)</div>
          <div>PITCH: {params.headPitch.toFixed(2)} (AngleY: {(params.headPitch * 30).toFixed(1)}°)</div>
          <div>ROLL: {params.headRoll.toFixed(2)} (AngleZ: {(params.headRoll * 30).toFixed(1)}°)</div>
          <div>MOUTH_OPEN: {params.mouthOpen.toFixed(2)}</div>
          <div>MOUTH_FORM: {params.mouthForm.toFixed(2)}</div>
          <div>BLUSH: {params.blush.toFixed(2)}</div>
        </div>
      )}

      {/* Render active cute creature on the right counter */}
      {activeCreature && (
        <div style={{
          position: 'absolute',
          bottom: '20px',
          right: '20px',
          zIndex: 15,
          pointerEvents: 'none'
        }}>
          <svg width="100" height="100" viewBox="0 0 100 100" style={{ filter: 'drop-shadow(0 0 5px rgba(6, 182, 212, 0.5))' }}>
            {activeCreature.type === 'cat' && (
              <g fill="#a855f7">
                <circle cx="50" cy="60" r="18" />
                <circle cx="50" cy="35" r="12" />
                <polygon points="40,28 35,16 46,24" />
                <polygon points="60,28 65,16 54,24" />
                <circle cx="46" cy="33" r="1.5" fill="#fff" />
                <circle cx="54" cy="33" r="1.5" fill="#fff" />
                <path d="M 48 38 Q 50 39 52 38" fill="none" stroke="#fff" strokeWidth="1" />
              </g>
            )}
            {activeCreature.type === 'duck' && (
              <g fill="#f59e0b">
                <ellipse cx="50" cy="62" rx="18" ry="14" />
                <circle cx="62" cy="40" r="10" />
                <polygon points="68,40 78,42 68,46" fill="#ef4444" />
                <circle cx="60" cy="37" r="1.5" fill="#000" />
              </g>
            )}
            {activeCreature.type === 'dog' && (
              <g fill="#f97316">
                <circle cx="50" cy="60" r="18" />
                <circle cx="50" cy="36" r="13" />
                <ellipse cx="38" cy="36" rx="4" ry="10" />
                <ellipse cx="62" cy="36" rx="4" ry="10" />
                <circle cx="46" cy="33" r="1.5" fill="#fff" />
                <circle cx="54" cy="33" r="1.5" fill="#fff" />
                <polygon points="49,37 51,37 50,39" fill="#000" />
              </g>
            )}
            {activeCreature.type === 'pig' && (
              <g fill="#ec4899">
                <circle cx="50" cy="60" r="18" />
                <circle cx="50" cy="35" r="12" />
                <ellipse cx="50" cy="38" rx="4" ry="3" fill="#f472b6" />
                <circle cx="48" cy="38" r="0.6" fill="#000" />
                <circle cx="52" cy="38" r="0.6" fill="#000" />
                <circle cx="45" cy="32" r="1.2" fill="#000" />
                <circle cx="55" cy="32" r="1.2" fill="#000" />
              </g>
            )}
            <text x="50" y="92" fill="var(--neon-cyan)" fontSize="8" fontFamily="monospace" textAnchor="middle" opacity="0.8">
              {activeCreature.type.toUpperCase()}
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};
