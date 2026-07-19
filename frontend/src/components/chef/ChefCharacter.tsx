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
  paramsRef?: React.RefObject<RigParameters | null>;
  showSkeleton?: boolean;
  activeCreature?: Creature | null;
  cameraZoom: number;
  cameraX: number;
  cameraY: number;
  onCameraChange?: (zoom: number, x: number, y: number) => void;
}

class Live2DRiggingHarness {
  private paramIndices: Record<string, number> = {};
  private writeMethod: 'wasm' | 'sdk' | 'fallback' = 'fallback';
  private wasmValues: Float32Array | null = null;
  private coreModel: any = null;

  constructor(model: any) {
    try {
      const coreModel = model.internalModel?.coreModel;
      if (!coreModel) {
        console.warn("RiggingHarness: coreModel not found, using fallback");
        return;
      }
      this.coreModel = coreModel;

      // Method B: SDK Index-based access
      if (typeof coreModel.getParameterCount === 'function' && typeof coreModel.setParameterValue === 'function') {
        const count = coreModel.getParameterCount();
        for (let i = 0; i < count; i++) {
          const idHandle = coreModel.getParameterId(i);
          const idStr = idHandle?.getString ? idHandle.getString() : (idHandle?.id || idHandle);
          if (idStr) {
            this.paramIndices[idStr] = i;
          }
        }
        this.writeMethod = 'sdk';
        console.log("RiggingHarness: Successfully initialized Method B (SDK Index)");
        return;
      }
    } catch (e) {
      console.error("Error initializing RiggingHarness:", e);
    }
    console.log("RiggingHarness: Falling back to Method C (String-based lookup)");
  }

  public setParameter(id: string, value: number) {
    if (this.writeMethod === 'wasm' && this.wasmValues) {
      const idx = this.paramIndices[id];
      if (idx !== undefined) {
        this.wasmValues[idx] = value;
        return;
      }
    }

    if (this.writeMethod === 'sdk' && this.coreModel) {
      const idx = this.paramIndices[id];
      if (idx !== undefined) {
        this.coreModel.setParameterValue(idx, value);
        return;
      }
    }

    // Fallback Method C: try various standard SDK methods
    if (this.coreModel) {
      if (typeof this.coreModel.setParameterValueById === 'function') {
        this.coreModel.setParameterValueById(id, value);
      } else if (typeof this.coreModel.setParameterValue === 'function') {
        this.coreModel.setParameterValue(id, value);
      }
    }
  }
}

export const ChefCharacter: React.FC<ChefCharacterProps> = ({ 
  params, 
  paramsRef: paramsRefProp,
  showSkeleton = false, 
  activeCreature = null,
  cameraZoom = 1.0,
  cameraX = 0,
  cameraY = 0,
  onCameraChange
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pixiAppRef = useRef<any>(null);
  const live2DModelRef = useRef<any>(null);
  const paramsRef = useRef(params);
  const riggingHarnessRef = useRef<Live2DRiggingHarness | null>(null);
  
  const cameraZoomRef = useRef(cameraZoom);
  const cameraXRef = useRef(cameraX);
  const cameraYRef = useRef(cameraY);

  const originalWidthRef = useRef<number>(0);
  const originalHeightRef = useRef<number>(0);

  // Dragging and zoom interaction states
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const cameraStartRef = useRef({ x: 0, y: 0 });

  const handleMouseDown = (e: React.MouseEvent) => {
    // Right click drag, or hold Shift + left click drag to pan camera
    if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      isDraggingRef.current = true;
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      cameraStartRef.current = { x: cameraXRef.current, y: cameraYRef.current };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDraggingRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      // Adjust panning sensitivity based on current zoom level
      const sensitivity = 1.0 / cameraZoomRef.current;
      const nextX = Math.max(-250, Math.min(250, cameraStartRef.current.x + dx * sensitivity));
      const nextY = Math.max(-300, Math.min(300, cameraStartRef.current.y + dy * sensitivity));
      onCameraChange?.(cameraZoomRef.current, nextX, nextY);
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    // Scroll to zoom
    const zoomStep = 0.05;
    const dir = e.deltaY < 0 ? 1 : -1;
    const nextZoom = Math.max(0.3, Math.min(2.5, cameraZoomRef.current + dir * zoomStep));
    // round to 2 decimal places to prevent float errors
    const roundedZoom = parseFloat(nextZoom.toFixed(2));
    onCameraChange?.(roundedZoom, cameraXRef.current, cameraYRef.current);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault(); // prevent context menu on right-click
  };

  // Keep params and camera refs up to date to prevent stale closures
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    cameraZoomRef.current = cameraZoom;
    cameraXRef.current = cameraX;
    cameraYRef.current = cameraY;
  }, [cameraZoom, cameraX, cameraY]);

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

      // Create the WebGL PixiJS Application (use transparent: true for PixiJS v5 compatibility)
      const app = new pixiGlobal.Application({
        view: canvas,
        autoStart: true,
        transparent: true,
        width: 400,
        height: 500,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true
      });
      pixiAppRef.current = app;

      // Load Hiyori Pro Live2D model to avoid the black box rendering bug of the free model
      pixiGlobal.live2d.Live2DModel.from('/hiyori_pro/hiyori_pro_t11.model3.json', { 
        autoUpdate: false, 
        autoInteract: false,
        idleMotionGroup: 'none' // Prevents default idle animations from starting on load
      }).then((model: any) => {
        if (isDestroyed || app.destroyed) return;

        live2DModelRef.current = model;

        // Store the original dimension values to prevent scale compounding
        originalWidthRef.current = model.width;
        originalHeightRef.current = model.height;

        const baseX = 200;
        const baseY = 300;

        model.anchor.set(0.5, 0.45);

        // Keep track of current interpolated camera coordinates to support smooth transitions
        let currentZoom = cameraZoomRef.current;
        let currentX = cameraXRef.current;
        let currentY = cameraYRef.current;

        app.stage.addChild(model);

        // Explicitly disable automatic rendering updates and stop motions AFTER adding to stage
        // to prevent the display lifecycle event from automatically starting background idle timelines.
        model.autoUpdate = false;
        if (model.internalModel && model.internalModel.motionManager) {
          const mm = model.internalModel.motionManager;
          mm.autoPlayIdle = false;
          if (mm.groups) {
            mm.groups.idle = '';
            mm.groups.Idle = '';
          }
          mm.stopAllMotions();
        }

        // Initialize direct parameters binding / custom rigging runtime
        riggingHarnessRef.current = new Live2DRiggingHarness(model);

        // Add tick callback to apply real-time manual and physical spring offsets
        app.ticker.add(() => {
          const harness = riggingHarnessRef.current;
          if (!harness) return;

          const currentParams = (paramsRefProp && paramsRefProp.current) ? paramsRefProp.current : paramsRef.current;

          // 1. Overwrite target parameters with our physical spring offsets first
          // Yaw/Pitch/Roll: Angles are -30 to 30 degrees in Live2D standard
          harness.setParameter('ParamAngleX', currentParams.headYaw * 30);
          harness.setParameter('ParamAngleY', currentParams.headPitch * 30);
          harness.setParameter('ParamAngleZ', currentParams.headRoll * 30);

          // Eyes Gaze: -1 to 1
          harness.setParameter('ParamEyeBallX', currentParams.eyeBallX);
          harness.setParameter('ParamEyeBallY', currentParams.eyeBallY);

          // Eyelids: 0 (closed) to 1 (open)
          harness.setParameter('ParamEyeLOpen', currentParams.eyeLOpen);
          harness.setParameter('ParamEyeROpen', currentParams.eyeROpen);

          // Mouth Open: 0 to 1; Mouth Form (Smile/Sad): -1 to 1
          harness.setParameter('ParamMouthOpenY', currentParams.mouthOpen);
          harness.setParameter('ParamMouthForm', currentParams.mouthForm);

          // Body Angle X/Y/Z: -10 to 10 in Live2D standard
          harness.setParameter('ParamBodyAngleX', currentParams.bodyYaw * 10);
          harness.setParameter('ParamBodyAngleY', currentParams.bodyPitch * 10);
          harness.setParameter('ParamBodyAngleZ', currentParams.bodyRoll * 10);

          // Blush: 0 to 1
          harness.setParameter('ParamCheek', currentParams.blush);

          // Ambient Breathing: 0 to 1
          harness.setParameter('ParamBreath', currentParams.chestBreath);

          // 2. Manually update the model's timeline (motion, internal physics, mesh deformation)
          // Running model.update() AFTER writing parameters ensures physics sways (hair/scarf)
          // and vertex deforms are computed based on our custom head/body angles!
          model.update(app.ticker.elapsedMS);

          // 3. Smoothly lerp camera zoom and panning coordinates towards targets
          const lerpSpeed = 0.12; // smooth operator camera slide
          currentZoom += (cameraZoomRef.current - currentZoom) * lerpSpeed;
          currentX += (cameraXRef.current - currentX) * lerpSpeed;
          currentY += (cameraYRef.current - currentY) * lerpSpeed;

          const baseScale = Math.min(400 / originalWidthRef.current, 500 / originalHeightRef.current) * 0.85;
          model.x = baseX + currentX;
          model.y = baseY + currentY;
          model.scale.set(baseScale * currentZoom);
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
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      style={{ 
        width: '400px', 
        height: '500px', 
        position: 'relative',
        background: 'transparent',
        cursor: isDraggingRef.current ? 'grabbing' : 'grab'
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

      {/* Real-time speech VU indicator */}
      {params.mouthOpen > 0.02 && (
        <div style={{
          position: 'absolute',
          bottom: '16px',
          left: '16px',
          display: 'flex',
          flexDirection: 'column-reverse',
          alignItems: 'center',
          gap: '3px',
          background: 'rgba(15, 23, 42, 0.65)',
          border: '1px solid rgba(6, 182, 212, 0.25)',
          padding: '6px 6px',
          borderRadius: '8px',
          zIndex: 8,
          pointerEvents: 'none',
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{ fontSize: '8px', color: 'var(--neon-cyan)', fontWeight: 'bold', fontFamily: 'monospace', textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: '2px' }}>
            VU
          </div>
          {new Array(6).fill(0).map((_, i) => {
            const active = params.mouthOpen > (i * 0.15);
            let barColor = 'rgba(255,255,255,0.08)';
            let glow = 'none';
            if (active) {
              if (i < 3) {
                barColor = 'var(--neon-cyan)';
                glow = '0 0 6px rgba(6,182,212,0.8)';
              } else if (i < 5) {
                barColor = 'var(--neon-purple)';
                glow = '0 0 6px rgba(168,85,247,0.8)';
              } else {
                barColor = 'var(--neon-pink)';
                glow = '0 0 6px rgba(236,72,153,0.8)';
              }
            }
            return (
              <div 
                key={i} 
                style={{
                  width: '12px',
                  height: '4px',
                  borderRadius: '1px',
                  background: barColor,
                  boxShadow: glow,
                  transition: 'all 0.05s ease'
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
