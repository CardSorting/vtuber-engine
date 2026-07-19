import React from 'react';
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
  // Local animation clock for creatures (60 FPS)
  const [animTime, setAnimTime] = React.useState(0);
  React.useEffect(() => {
    let reqId: number;
    const tick = (t: number) => {
      setAnimTime(t * 0.001);
      reqId = requestAnimationFrame(tick);
    };
    reqId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(reqId);
  }, []);

  // Rig parameter mapping to pixel offsets
  const headX = params.headYaw * 32;
  const headY = -params.headPitch * 24;
  const headAngle = params.headRoll * 14;

  const bodyX = params.bodyYaw * 14;
  const bodyY = -params.bodyPitch * 8;
  const bodyAngle = params.bodyRoll * 4;

  // Face parallax (shifts fastest inside head container)
  const faceX = params.headYaw * 14;
  const faceY = -params.headPitch * 9;

  // Ears parallax (shifts slowest inside head container, creating cylindrical rotation)
  const earLX = -params.headYaw * 5;
  const earLY = params.headPitch * 2;
  const earRX = -params.headYaw * 5;
  const earRY = params.headPitch * 2;

  // Eye gaze translation
  const pupilX = params.eyeBallX * 9;
  const pupilY = -params.eyeBallY * 6;

  // Eyebrow heights & angles (Eyebrow roll tilt added for extra expression focus)
  const browLOffset = -params.browLY * 9 + (params.headPitch * 2);
  const browROffset = -params.browRY * 9 + (params.headPitch * 2);
  const browLAngle = params.browLY * 6 - (params.headRoll * 8);
  const browRAngle = -params.browRY * 6 - (params.headRoll * 8);

  // Mouth paths
  const mouthOpen = params.mouthOpen;
  const mouthForm = params.mouthForm;

  const mouthBaseY = 320;
  
  // Dynamic mouth width based on mouthForm: stretch wide on smile/spread vowels, narrow on rounded vowels (o, u)
  const baseHalfWidth = 20;
  const mouthWidthModifier = mouthForm >= 0 ? mouthForm * 4 : mouthForm * 8;
  const currentHalfWidth = baseHalfWidth + mouthWidthModifier;

  const mLeftX = 200 + faceX + headX - currentHalfWidth;
  const mRightX = 200 + faceX + headX + currentHalfWidth;
  const mCenterY = mouthBaseY + faceY + headY;
  const mControlX = 200 + faceX + headX; // Dynamic center for parallax correctness
  
  const mouthSmile = mouthForm * 8;
  const mouthH = mouthOpen * 25;
  
  const mSmileY = mCenterY + mouthSmile;
  const mOpenY = mSmileY + mouthH;
  
  // Outer mouth contour path with dynamic X-control points for correct parallax sways
  const mouthPath = `M ${mLeftX} ${mCenterY} Q ${mControlX} ${mSmileY} ${mRightX} ${mCenterY} Q ${mControlX} ${mOpenY} ${mLeftX} ${mCenterY}`;

  // Blinking scaling (eyelids) - gaze height modifies squint
  const eyeLScaleY = params.eyeLOpen * Math.max(0.0, Math.min(1.2, 1.0 + params.eyeBallY * 0.12));
  const eyeRScaleY = params.eyeROpen * Math.max(0.0, Math.min(1.2, 1.0 + params.eyeBallY * 0.12));

  // Blush opacity
  const blushOpacity = params.blush;

  // --- 3D PERSPECTIVE FORESHORTENING ---
  const eyeLScaleX = 1.0 - (params.headYaw > 0 ? params.headYaw * 0.15 : -params.headYaw * 0.05);
  const eyeRScaleX = 1.0 - (params.headYaw < 0 ? -params.headYaw * 0.15 : params.headYaw * 0.05);

  // Offset eyes positions slightly closer to nose during turns
  const eyeLTurnOffset = params.headYaw * 3;
  const eyeRTurnOffset = params.headYaw * 3;

  // --- SQUEEZE/SMILE EYES ---
  const isSmilingEyes = mouthForm > 0.75;

  // --- PHYSICS SWAYS ---
  const hairSwayL = params.hairSwayL * 15;
  const hairSwayR = params.hairSwayR * 15;
  const hairSwayBangs = params.hairSwayBangs * 10;
  const hatSway = params.hatSway * 14;
  const scarfSway = params.scarfSway * 18;

  // --- PARALLAX SHADOWS & LIGHTS ---
  const neckShadowY = -params.headPitch * 8;
  const neckShadowAngle = params.headRoll * 6;
  const lightReflectX = -params.headYaw * 8;
  const lightReflectY = params.headPitch * 4;

  // --- DUAL-PLANE PARALLAX SHIFTS ---
  const bgX = -bodyX * 0.55;
  const bgY = -bodyY * 0.35;
  const fgX = bodyX * 0.2;
  const fgY = bodyY * 0.15;

  // --- DYNAMIC GESTURING ARMS MATH ---
  const armLAngle = -15 + params.armLY * 12 + params.bodyRoll * 2;
  const isThinkingArm = params.armRY > 0.85;
  const armRAngle = isThinkingArm 
    ? 135 
    : 10 + params.armRY * 45 + params.utensilRot * 15;

  // --- TWINKLING EYE STAR ROTATION ---
  const starRotation = params.utensilRot * 60;

  // --- DYNAMIC EYELASH MORPHING ---
  const controlLY = 252 - (eyeLScaleY * 17);
  const controlRY = 252 - (eyeRScaleY * 17);

  // --- PROCEDURAL CHEST BREATHING INHALE SCALE ---
  const chestScaleX = 1.0 + params.chestBreath * 0.12;
  const chestScaleY = 1.0 + params.chestBreath * 0.22;

  // --- DYNAMIC EMOTION OVERLAY STATES ---
  const isAngry = params.browLY < -0.5 && params.mouthForm < 0.0;
  const isSurprised = params.pupilSize < 0.75;
  const isSad = params.browLY < -0.3 && params.mouthForm < -0.4 && params.pupilSize >= 0.75;

  // --- SQUASH AND STRETCH JIGGLE (Worldclass Jiggle pass) ---
  const hatJiggleX = 1.0 + Math.sin(params.utensilRot * 5) * 0.04 + Math.abs(params.hatSway) * 0.04;
  const hatJiggleY = 1.0 - Math.sin(params.utensilRot * 5) * 0.04 - Math.abs(params.hatSway) * 0.04;

  const hairJiggleLY = 1.0 + Math.abs(params.hairSwayL) * 0.08;
  const hairJiggleRY = 1.0 + Math.abs(params.hairSwayR) * 0.08;

  // --- SCARF TAILS RIPPLE WAVE & BLUSH PULSATION ---
  const scarfWaveL = Math.sin(params.utensilRot * 10) * 16;
  const scarfWaveR = Math.cos(params.utensilRot * 9) * 12;
  const blushScale = 1.0 + params.chestBreath * 0.08;

  // --- JIGGLY SCARF & BLUSH HIGHLIGHTS ---
  const scarfJiggleX = 1.0 + Math.sin(params.utensilRot * 4) * 0.05 + Math.abs(scarfSway) * 0.02;
  const scarfJiggleY = 1.0 - Math.sin(params.utensilRot * 4) * 0.05 - Math.abs(scarfSway) * 0.02;

  const cheekHighlightLX = Math.sin(params.chestBreath * 7) * 2;
  const cheekHighlightLY = Math.cos(params.chestBreath * 7) * 1.5;
  const cheekHighlightRX = Math.cos(params.chestBreath * 7) * 2;
  const cheekHighlightRY = Math.sin(params.chestBreath * 7) * 1.5;

  // --- LIQUID SLOSHING JIGGLE IN MIXING BOWL ---
  const sloshWave = Math.sin(params.utensilRot * 8) * 3;

  // --- EYE HIGHLIGHT JIGGLE & SPATULA METAL WOBBLE ---
  const eyeHighlightLX = Math.sin(params.utensilRot * 6) * 1.5;
  const eyeHighlightLY = Math.cos(params.utensilRot * 6) * 1.5;
  const eyeHighlightRX = Math.cos(params.utensilRot * 6) * 1.5;
  const eyeHighlightRY = Math.sin(params.utensilRot * 6) * 1.5;

  const spatulaJiggleAngle = Math.sin(params.utensilRot * 12) * 12 * params.armRY;

  // --- EXTRA JIGGY CLIPBOARD WIGGLE & HOLOGRAM GRID FLOATS ---
  const clipboardJiggle = Math.sin(params.utensilRot * 8) * 6 * params.armLY;
  const bgScaleX = 1.0 + Math.sin(params.utensilRot * 3) * 0.03;
  const bgScaleY = 1.0 + Math.cos(params.utensilRot * 3) * 0.03;

  // --- MICRO-VIBRATION COAT PIN & PLASMA SEAMS JIGGLES ---
  const pinWobble = Math.sin(params.utensilRot * 9) * 15;
  const hatLogoJiggleY = Math.sin(params.utensilRot * 10) * 3;
  const seamJiggleY = Math.sin(params.utensilRot * 8) * 3;
  // Draw creature helper
  // Draw creature helper
  const renderCreature = () => {
    if (!activeCreature) return null;
    const { type, x, y, scale } = activeCreature;
    
    // Smooth 60fps organic animations driven by animTime
    // Cat Animations
    const catTailSway = Math.sin(animTime * 6) * 16;
    const catBreath = 1.0 + Math.sin(animTime * 3.5) * 0.04;
    const catHeadTilt = Math.sin(animTime * 4) * 8;
    const catEarWiggle = Math.cos(animTime * 8) * 5;
    const catBlink = (Math.sin(animTime * 0.7) > 0.94) ? 0.1 : 1.0;

    // Duck Animations
    const duckWaddleX = Math.sin(animTime * 7) * 8;
    const duckBobY = Math.abs(Math.sin(animTime * 7)) * -6;
    const duckHeadBob = Math.cos(animTime * 7) * 8;
    const duckBeakOpen = 1.0 + Math.abs(Math.sin(animTime * 11)) * 0.4;
    const duckWingAngle = Math.sin(animTime * 16) * 22;

    // Dog Animations
    const dogTailAngle = Math.sin(animTime * 22) * 28;
    const dogBreath = 1.0 + Math.sin(animTime * 4.5) * 0.03;
    const dogHeadTilt = Math.sin(animTime * 5) * 9;
    const dogEarL = Math.sin(animTime * 8) * 14;
    const dogTongueY = Math.abs(Math.sin(animTime * 12)) * 3;

    // Pig Animations
    const pigSnoutX = Math.sin(animTime * 14) * 1.5;
    const pigSnoutY = Math.cos(animTime * 14) * 1.0;
    const pigTailSway = Math.sin(animTime * 16) * 18;
    const pigHeadTilt = Math.sin(animTime * 3.5) * 7;
    const pigScaleY = 1.0 + Math.sin(animTime * 3) * 0.04;
    
    return (
      <g transform={`translate(${x}, ${y}) scale(${scale})`} style={{ transition: 'opacity 0.5s ease-in-out' }}>
        {type === 'cat' && (
          <g>
            {/* Tail */}
            <path 
              d="M -10 10 Q -22 15 -15 -18" 
              fill="none" 
              stroke="#f43f5e" 
              strokeWidth="4" 
              strokeLinecap="round" 
              transform={`rotate(${catTailSway} -10 10)`} 
            />
            {/* Body */}
            <ellipse cx="0" cy="10" rx="18" ry={12 * catBreath} fill="#fda4af" stroke="#f43f5e" strokeWidth="1.5" />
            {/* Head */}
            <g transform={`translate(0, ${(catBreath - 1) * -8}) rotate(${catHeadTilt} 10 -4)`}>
              <circle cx="10" cy="-4" r="12" fill="#fda4af" stroke="#f43f5e" strokeWidth="1.5" />
              {/* Ears */}
              <polygon points="2,-13 -4,-22 6,-15" fill="#f43f5e" transform={`rotate(${catEarWiggle} 2 -13)`} />
              <polygon points="14,-13 18,-24 10,-15" fill="#f43f5e" transform={`rotate(${-catEarWiggle} 14 -13)`} />
              {/* Eyes */}
              <ellipse cx="6" cy="-6" rx="1.5" ry={2 * catBlink} fill="#0f172a" />
              <ellipse cx="14" cy="-6" rx="1.5" ry={2 * catBlink} fill="#0f172a" />
              {/* Nose & Whiskers */}
              <circle cx="10" cy="-3" r="1" fill="#f43f5e" />
              <line x1="8" y1="-2" x2="3" y2="-4" stroke="#f43f5e" strokeWidth="0.8" />
              <line x1="8" y1="-1" x2="2" y2="-1" stroke="#f43f5e" strokeWidth="0.8" />
              <line x1="12" y1="-2" x2="17" y2="-4" stroke="#f43f5e" strokeWidth="0.8" />
              <line x1="12" y1="-1" x2="18" y2="-1" stroke="#f43f5e" strokeWidth="0.8" />
            </g>
            {/* Paws */}
            <ellipse cx="-8" cy="20" rx="4" ry="3" fill="#f43f5e" />
            <ellipse cx="8" cy="20" rx="4" ry="3" fill="#f43f5e" />
          </g>
        )}
        
        {type === 'duck' && (
          <g transform={`translate(${duckWaddleX}, ${duckBobY})`}>
            {/* Body */}
            <ellipse cx="0" cy="10" rx="18" ry="12" fill="#fef08a" stroke="#eab308" strokeWidth="1.5" />
            {/* Wing */}
            <ellipse cx="-2" cy="10" rx="8" ry="5" fill="#facc15" transform={`rotate(${duckWingAngle} -2 10)`} />
            {/* Head */}
            <g transform={`rotate(${duckHeadBob} 12 -4)`}>
              <circle cx="12" cy="-4" r="10" fill="#fef08a" stroke="#eab308" strokeWidth="1.5" />
              {/* Beak */}
              <path d="M 20 -6 L 27 -4 L 20 -2 Q 22 -4 20 -6" fill="#f97316" stroke="#ea580c" strokeWidth="1" transform={`scaleY(${duckBeakOpen})`} />
              {/* Eye */}
              <circle cx="14" cy="-6" r="1.5" fill="#0f172a" />
            </g>
            {/* Feet */}
            <path d="M -6 20 L -8 24 L -4 24 Z" fill="#f97316" />
            <path d="M 6 20 L 4 24 L 8 24 Z" fill="#f97316" />
          </g>
        )}
        
        {type === 'dog' && (
          <g>
            {/* Tail */}
            <path 
              d="M -12 12 Q -18 18 -22 10" 
              fill="none" 
              stroke="#d97706" 
              strokeWidth="3" 
              strokeLinecap="round" 
              transform={`rotate(${dogTailAngle} -12 12)`} 
            />
            {/* Body */}
            <ellipse cx="0" cy="10" rx="20" ry={13 * dogBreath} fill="#f59e0b" stroke="#d97706" strokeWidth="1.5" />
            {/* Head */}
            <g transform={`translate(0, ${(dogBreath - 1) * -8}) rotate(${dogHeadTilt} 12 -4)`}>
              <ellipse cx="12" cy="-4" rx="11" ry="11" fill="#f59e0b" stroke="#d97706" strokeWidth="1.5" />
              {/* Floppy Ear */}
              <path d="M 8 -12 Q 2 -8 4 2" fill="none" stroke="#d97706" strokeWidth="4.5" strokeLinecap="round" transform={`rotate(${dogEarL} 8 -12)`} />
              {/* Eyes */}
              <circle cx="10" cy="-6" r="1.5" fill="#0f172a" />
              <circle cx="17" cy="-6" r="1.5" fill="#0f172a" />
              {/* Snout */}
              <ellipse cx="16" cy="-2" rx="4" ry="3" fill="#fef3c7" />
              <circle cx="17" cy="-3" r="1.2" fill="#0f172a" />
              {/* Panting tongue */}
              <path d="M 16 -1 Q 18 4 19 2 Z" fill="#f43f5e" transform={`translate(0, ${dogTongueY})`} />
            </g>
            {/* Feet */}
            <ellipse cx="-8" cy="21" rx="4" ry="3" fill="#d97706" />
            <ellipse cx="8" cy="21" rx="4" ry="3" fill="#d97706" />
          </g>
        )}
        
        {type === 'pig' && (
          <g>
            {/* Curly Tail */}
            <path 
              d="M -12 10 Q -20 12 -15 4 Q -10 0 -17 -2" 
              fill="none" 
              stroke="#db2777" 
              strokeWidth="1.8" 
              transform={`rotate(${pigTailSway} -12 10)`} 
            />
            {/* Body */}
            <ellipse cx="0" cy="10" rx="19" ry="14 * pigScaleY" fill="#fbcfe8" stroke="#db2777" strokeWidth="1.5" />
            {/* Head */}
            <g transform={`translate(0, ${(pigScaleY - 1) * -8}) rotate(${pigHeadTilt} 12 -2)`}>
              <circle cx="12" cy="-2" r="11" fill="#fbcfe8" stroke="#db2777" strokeWidth="1.5" />
              {/* Ears */}
              <polygon points="5,-11 0,-18 9,-13" fill="#db2777" transform={`rotate(${pigTailSway * 0.4} 5 -11)`} />
              <polygon points="15,-11 18,-19 12,-13" fill="#db2777" transform={`rotate(${-pigTailSway * 0.4} 15 -11)`} />
              {/* Eyes */}
              <circle cx="9" cy="-4" r="1" fill="#0f172a" />
              <circle cx="16" cy="-4" r="1" fill="#0f172a" />
              {/* Snout twitch */}
              <g transform={`translate(${pigSnoutX}, ${pigSnoutY})`}>
                <ellipse cx="14" cy="-1" rx="4" ry="3" fill="#f472b6" stroke="#db2777" strokeWidth="1" />
                <circle cx="13" cy="-1" r="0.6" fill="#0f172a" />
                <circle cx="15" cy="-1" r="0.6" fill="#0f172a" />
              </g>
            </g>
            {/* Feet */}
            <rect x="-8" y="20" width="4" height="4" fill="#db2777" rx="1" />
            <rect x="6" y="20" width="4" height="4" fill="#db2777" rx="1" />
          </g>
        )}
      </g>
    );
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative' }}>
      <svg
        viewBox="0 0 400 500"
        style={{
          width: '100%',
          height: '100%',
          maxHeight: '500px',
          filter: 'drop-shadow(0 18px 40px rgba(0,0,0,0.5))'
        }}
      >
        <defs>
          {/* Cyber Chef Gradients */}
          <linearGradient id="hairBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#120e2e" />
            <stop offset="50%" stopColor="#250b2c" />
            <stop offset="100%" stopColor="#080c16" />
          </linearGradient>
          
          <linearGradient id="hairFgGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--neon-pink)" />
            <stop offset="60%" stopColor="var(--neon-purple)" />
            <stop offset="100%" stopColor="var(--neon-cyan)" />
          </linearGradient>

          <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fff2e8" />
            <stop offset="100%" stopColor="#ffd8be" />
          </linearGradient>

          <linearGradient id="eyeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--neon-cyan)" />
            <stop offset="50%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="var(--neon-pink)" />
          </linearGradient>

          <linearGradient id="jacketGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f1f5f9" />
            <stop offset="25%" stopColor="#ffffff" />
            <stop offset="75%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>

          <linearGradient id="scarfGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--neon-pink)" />
            <stop offset="100%" stopColor="var(--neon-purple)" />
          </linearGradient>

          <linearGradient id="buttonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>

          <linearGradient id="hatBodyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="60%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>

          <linearGradient id="hatBandGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="50%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>

          <linearGradient id="counterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>

          {/* Eye Blinking Clip Paths */}
          <clipPath id="chefEyeLClip">
            <ellipse cx="150" cy="250" rx="17" ry={23 * eyeLScaleY} />
          </clipPath>
          <clipPath id="chefEyeRClip">
            <ellipse cx="250" cy="250" rx="17" ry={23 * eyeRScaleY} />
          </clipPath>

          {/* Dynamic Mouth Interior Masking Clip Path */}
          <clipPath id="chefMouthClip">
            <path d={mouthPath} />
          </clipPath>
        </defs>

        {/* ================= BACKGROUND PLANE (Hologram Ring Jiggles) ================= */}
        <g transform={`translate(${bgX}, ${bgY}) translate(200, 230) scale(${bgScaleX}, ${bgScaleY}) translate(-200, -230)`}>
          {/* Cyber Kitchen Holographic Wall Grid */}
          <rect x="-50" y="50" width="500" height="400" fill="none" stroke="rgba(255,255,255,0.015)" strokeWidth="1" />
          <circle cx="200" cy="230" r="140" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" strokeDasharray="3, 15" opacity="0.1" />
          
          <ellipse cx="200" cy="460" rx="180" ry="30" fill="none" stroke="var(--neon-pink)" strokeWidth="2" opacity="0.15" style={{ filter: 'drop-shadow(0 0 6px var(--neon-pink))' }} />
          <ellipse cx="200" cy="460" rx="130" ry="20" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" opacity="0.12" />
        </g>

        {/* ================= BACKGROUND HAIR ================= */}
        <g transform={`translate(${bodyX - headX * 0.08}, ${bodyY - headY * 0.08}) rotate(${bodyAngle - headAngle * 0.08} 200 400)`}>
          <path
            d="M 115 260 C 80 180, 60 110, 200 95 C 340 110, 320 180, 285 260 C 320 340, 80 340, 115 260 Z"
            fill="url(#hairBgGrad)"
          />
          <path d={`M 100 290 Q ${75 + hairSwayL * 0.5} 320 60 300 Q 85 270 100 290`} fill="url(#hairBgGrad)" />
          <path d={`M 300 290 Q ${325 + hairSwayR * 0.5} 320 340 300 Q 315 270 300 290`} fill="url(#hairBgGrad)" />
        </g>

        {/* ================= JACKET & BODY ================= */}
        <g transform={`translate(${bodyX}, ${bodyY}) rotate(${bodyAngle} 200 450) translate(200, 450) scale(${chestScaleX}, ${chestScaleY}) translate(-200, -450)`}>
          {/* Neck base skin */}
          <path
            d="M 175 330 L 225 330 L 220 395 L 180 395 Z"
            fill="url(#skinGrad)"
            stroke="#ffd8be"
            strokeWidth="1.5"
          />

          {/* Neck Shadow */}
          <path
            d="M 180 340 Q 200 365 220 340 L 215 375 Q 200 390 185 375 Z"
            fill="rgba(224, 149, 117, 0.35)"
            transform={`translate(0, ${neckShadowY}) rotate(${neckShadowAngle} 200 350)`}
          />

          {/* Neckerchief (Scarf with dynamic fabric squash/stretch jiggling & ripples) */}
          <g transform={`rotate(${scarfSway} 200 385) translate(200, 385) scale(${scarfJiggleX}, ${scarfJiggleY}) translate(-200, -385)`}>
            <path
              d="M 170 350 Q 200 375 230 350 Q 235 375 200 395 Q 165 375 170 350 Z"
              fill="url(#scarfGrad)"
              stroke="#701a75"
              strokeWidth="1"
              style={{ filter: 'drop-shadow(0 0 4px var(--neon-pink-40))' }}
            />
            {/* Bezier rippling tails */}
            <path d={`M 195 385 Q 200 405 ${215 + scarfWaveL} 420 Q 200 425 195 425 Z`} fill="url(#scarfGrad)" />
            <path d={`M 205 385 Q 212 405 ${185 + scarfWaveR} 435 Q 178 420 175 420 Z`} fill="url(#scarfGrad)" opacity="0.85" />
          </g>

          {/* Double-Breasted White Jacket */}
          <path
            d="M 95 440 C 115 395, 140 385, 200 385 C 260 385, 285 395, 305 440 L 325 500 L 75 500 Z"
            fill="url(#jacketGrad)"
            stroke="#cbd5e1"
            strokeWidth="2"
          />
          <path d="M 225 385 C 225 420, 240 460, 240 500" fill="none" stroke="#94a3b8" strokeWidth="2.5" />

          {/* Buttons */}
          <circle cx="165" cy="415" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />
          <circle cx="165" cy="445" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />
          <circle cx="165" cy="475" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />

          <circle cx="215" cy="415" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />
          <circle cx="215" cy="445" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />
          <circle cx="215" cy="475" r="5.5" fill="url(#buttonGrad)" stroke="#0f172a" strokeWidth="1" />

          {/* Glowing chef seams (plasma seam wave jiggles applied) */}
          <path d={`M 95 440 C 120 ${405 + seamJiggleY}, 140 400, 170 398`} fill="none" stroke="var(--neon-pink)" strokeWidth="2.5" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 3px var(--neon-pink))' }} />
          <path d={`M 305 440 C 280 ${405 - seamJiggleY}, 260 400, 230 398`} fill="none" stroke="var(--neon-pink)" strokeWidth="2.5" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 3px var(--neon-pink))' }} />

          {/* Cyber Spatula Pin (chest pin lapel wiggles applied) */}
          <g transform={`translate(118, 415) rotate(${pinWobble}) scale(0.7)`} style={{ filter: 'drop-shadow(0 0 2px var(--neon-cyan))' }}>
            <rect x="0" y="0" width="3" height="15" fill="var(--neon-cyan)" rx="1.5" />
            <rect x="-2" y="-3" width="7" height="6" fill="var(--neon-cyan)" rx="1" />
            <line x1="0" y1="-1" x2="0" y2="2" stroke="#0f172a" strokeWidth="0.8" />
            <line x1="2" y1="-1" x2="2" y2="2" stroke="#0f172a" strokeWidth="0.8" />
          </g>
          
          {/* Gesturing Left Arm */}
          <g transform={`translate(100, 440) rotate(${armLAngle} 0 0)`}>
            <path d="M -15 0 L -38 55 L -10 60 L 5 0 Z" fill="url(#jacketGrad)" stroke="#cbd5e1" strokeWidth="1.5" />
            <rect x="-28" y="55" width="14" height="25" fill="url(#skinGrad)" rx="3" />
            
            {/* Clipboard */}
            <g transform={`translate(-52, 75) rotate(${clipboardJiggle}) scale(0.85)`} style={{ filter: 'drop-shadow(0 0 4px var(--neon-cyan))' }}>
              <rect x="0" y="0" width="48" height="65" fill="rgba(5, 10, 25, 0.9)" stroke="var(--neon-cyan)" strokeWidth="1.8" rx="6" />
              <line x1="8" y1="12" x2="40" y2="12" stroke="var(--neon-cyan)" strokeWidth="2" strokeLinecap="round" />
              <line x1="8" y1="24" x2="32" y2="24" stroke="rgba(255,255,255,0.7)" strokeWidth="1" />
              <line x1="8" y1="32" x2="36" y2="32" stroke="rgba(255,255,255,0.7)" strokeWidth="1" />
              <line x1="8" y1="40" x2="24" y2="40" stroke="rgba(255,255,255,0.7)" strokeWidth="1" />
              <circle cx="36" cy="50" r="3.5" fill="var(--neon-pink)" />
            </g>
          </g>

          {/* Gesturing Right Arm */}
          <g transform={`translate(300, 440) rotate(${-armRAngle} 0 0)`}>
            <path d="M 15 0 L 38 55 L 10 60 L -5 0 Z" fill="url(#jacketGrad)" stroke="#cbd5e1" strokeWidth="1.5" />
            <rect x="14" y="55" width="14" height="25" fill="url(#skinGrad)" rx="3" />

            {/* Spatula */}
            <g transform={`translate(21, 75) rotate(${165 + spatulaJiggleAngle}) scale(1.15)`} style={{ filter: 'drop-shadow(0 0 3px var(--neon-pink))' }}>
              <rect x="-1.5" y="0" width="3" height="35" fill="var(--neon-pink)" rx="1" />
              <path d="M -7 35 L 7 35 L 5 56 L -5 56 Z" fill="var(--neon-pink)" />
              <line x1="-2" y1="40" x2="-2" y2="50" stroke="#0f172a" strokeWidth="1.2" />
              <line x1="2" y1="40" x2="2" y2="50" stroke="#0f172a" strokeWidth="1.2" />
            </g>
          </g>
        </g>

        {/* ================= HEAD GROUP ================= */}
        <g transform={`translate(${bodyX + headX}, ${bodyY + headY}) rotate(${bodyAngle + headAngle} 200 300)`}>
          
          {/* 3D Cylindrical Ear Depth Layers */}
          <g>
            <path 
              d="M 124 235 C 111 235, 107 257, 124 270 Z" 
              fill="url(#skinGrad)" 
              stroke="#ffd8be" 
              strokeWidth="1.2"
              transform={`translate(${earLX}, ${earLY})`}
            />
            <path 
              d="M 122 242 C 115 243, 113 253, 122 260" 
              fill="none" 
              stroke="rgba(224, 149, 117, 0.45)" 
              strokeWidth="1.5" 
              strokeLinecap="round"
              transform={`translate(${earLX}, ${earLY})`}
            />

            <path 
              d="M 276 235 C 289 235, 293 257, 276 270 Z" 
              fill="url(#skinGrad)" 
              stroke="#ffd8be" 
              strokeWidth="1.2"
              transform={`translate(${earRX}, ${earRY})`}
            />
            <path 
              d="M 278 242 C 285 243, 287 253, 278 260" 
              fill="none" 
              stroke="rgba(224, 149, 117, 0.45)" 
              strokeWidth="1.5" 
              strokeLinecap="round"
              transform={`translate(${earRX}, ${earRY})`}
            />
          </g>

          {/* Skin Head Outline */}
          <path
            d="M 120 220 C 110 295, 138 355, 200 355 C 262 355, 290 295, 280 220 C 270 140, 130 140, 120 220 Z"
            fill="url(#skinGrad)"
            stroke="#ffd8be"
            strokeWidth="1.5"
          />

          {/* Blush (Cheeks - Breathing blush scale applied) */}
          <g style={{ opacity: blushOpacity }} transform={`translate(${faceX}, ${faceY}) scale(${blushScale}) translate(${-faceX}, ${-faceY})`}>
            <ellipse cx={152 + faceX} cy={285 + faceY} rx="15" ry="8" fill="var(--neon-pink)" filter="blur(4px)" />
            <ellipse cx={248 + faceX} cy={285 + faceY} rx="15" ry="8" fill="var(--neon-pink)" filter="blur(4px)" />
            
            {/* Anime Diagonal Blushing Lines */}
            <g stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" opacity="0.8">
              <line x1={144 + faceX} y1={289 + faceY} x2={149 + faceX} y2={281 + faceY} />
              <line x1={150 + faceX} y1={289 + faceY} x2={155 + faceX} y2={281 + faceY} />
              <line x1={156 + faceX} y1={289 + faceY} x2={161 + faceX} y2={281 + faceY} />
              
              <line x1={240 + faceX} y1={289 + faceY} x2={245 + faceX} y2={281 + faceY} />
              <line x1={246 + faceX} y1={289 + faceY} x2={251 + faceX} y2={281 + faceY} />
              <line x1={252 + faceX} y1={289 + faceY} x2={257 + faceX} y2={281 + faceY} />
            </g>

            {/* Jiggly Glossy Cheek Highlights */}
            <circle cx={142 + faceX + cheekHighlightLX} cy={280 + faceY + cheekHighlightLY} r="2.2" fill="#ffffff" opacity="0.9" />
            <circle cx={238 + faceX + cheekHighlightRX} cy={280 + faceY + cheekHighlightRY} r="2.2" fill="#ffffff" opacity="0.9" />
          </g>

          {/* Face features (with parallax shift) */}
          <g transform={`translate(${faceX}, ${faceY})`}>
            
            {/* Eyebrows */}
            <g>
              <path
                d={`M 132 ${218 + browLOffset} Q 150 ${208 + browLOffset} 168 ${218 + browLOffset}`}
                fill="none"
                stroke="#475569"
                strokeWidth="3.5"
                strokeLinecap="round"
                transform={`rotate(${browLAngle} 150 210)`}
              />
              <path
                d={`M 232 ${218 + browROffset} Q 250 ${208 + browROffset} 268 ${218 + browROffset}`}
                fill="none"
                stroke="#475569"
                strokeWidth="3.5"
                strokeLinecap="round"
                transform={`rotate(${browRAngle} 250 210)`}
              />
            </g>

            {/* Left Eye */}
            {isSmilingEyes && eyeLScaleY > 0.2 ? (
              <path 
                d="M 133 252 Q 150 233 167 252" 
                fill="none" 
                stroke="#1e293b" 
                strokeWidth="4.8" 
                strokeLinecap="round" 
                transform={`translate(${eyeLTurnOffset}, 0)`}
              />
            ) : (
              <g>
                <path 
                  d={`M 130 250 C 135 ${controlLY}, 165 ${controlLY}, 170 250`} 
                  fill="none" 
                  stroke="#1e293b" 
                  strokeWidth="3.5" 
                  strokeLinecap="round" 
                  transform={`translate(${eyeLTurnOffset}, 0)`}
                />
                <g 
                  transform={`translate(${150 + eyeLTurnOffset}, 250) scale(${eyeLScaleX}, 1) translate(-150, -250)`}
                  clipPath="url(#chefEyeLClip)"
                >
                  <ellipse cx="150" cy="250" rx="17" ry="23" fill="#ffffff" />
                  <ellipse cx="150" cy="235" rx="18" ry="10" fill="rgba(15,23,42,0.15)" />
                  <ellipse cx={150 + pupilX} cy={250 + pupilY} rx="13" ry="18" fill="url(#eyeGrad)" />
                  <circle cx={150 + pupilX} cy={250 + pupilY} r={5.5 * params.pupilSize} fill="#0f172a" />
                  
                  {/* Twinkling Star Eye Highlight */}
                  {mouthForm > 0.45 ? (
                    <polygon 
                      points="145,240 147,243 150,244 147,245 145,248 143,245 140,244 143,243" 
                      fill="#ffffff"
                      transform={`translate(${pupilX * 0.8 + eyeHighlightLX}, ${pupilY * 0.8 + eyeHighlightLY}) rotate(${starRotation} 145 244)`} 
                    />
                  ) : (
                    <circle cx={145 + pupilX * 0.8 + eyeHighlightLX} cy={244 + pupilY * 0.8 + eyeHighlightLY} r="3.2" fill="#ffffff" />
                  )}
                  <circle cx={154 + pupilX * 0.9} cy={255 + pupilY * 0.9} r="1.5" fill="#ffffff" />
                </g>
              </g>
            )}

            {/* Right Eye */}
            {isSmilingEyes && eyeRScaleY > 0.2 ? (
              <path 
                d="M 233 252 Q 250 233 267 252" 
                fill="none" 
                stroke="#1e293b" 
                strokeWidth="4.8" 
                strokeLinecap="round" 
                transform={`translate(${eyeRTurnOffset}, 0)`}
              />
            ) : (
              <g>
                <path 
                  d={`M 230 250 C 235 ${controlRY}, 265 ${controlRY}, 270 250`} 
                  fill="none" 
                  stroke="#1e293b" 
                  strokeWidth="3.5" 
                  strokeLinecap="round" 
                  transform={`translate(${eyeRTurnOffset}, 0)`}
                />
                <g 
                  transform={`translate(${250 + eyeRTurnOffset}, 250) scale(${eyeRScaleX}, 1) translate(-250, -250)`}
                  clipPath="url(#chefEyeRClip)"
                >
                  <ellipse cx="250" cy="250" rx="17" ry="23" fill="#ffffff" />
                  <ellipse cx="250" cy="235" rx="18" ry="10" fill="rgba(15,23,42,0.15)" />
                  <ellipse cx={250 + pupilX} cy={250 + pupilY} rx="13" ry="18" fill="url(#eyeGrad)" />
                  <circle cx={250 + pupilX} cy={250 + pupilY} r={5.5 * params.pupilSize} fill="#0f172a" />
                  
                  {/* Twinkling Star Eye Highlight */}
                  {mouthForm > 0.45 ? (
                    <polygon 
                      points="245,240 247,243 250,244 247,245 245,248 243,245 240,244 243,243" 
                      fill="#ffffff"
                      transform={`translate(${pupilX * 0.8 + eyeHighlightRX}, ${pupilY * 0.8 + eyeHighlightRY}) rotate(${starRotation} 245 244)`} 
                    />
                  ) : (
                    <circle cx={245 + pupilX * 0.8 + eyeHighlightRX} cy={244 + pupilY * 0.8 + eyeHighlightRY} r="3.2" fill="#ffffff" />
                  )}
                  <circle cx={254 + pupilX * 0.9} cy={255 + pupilY * 0.9} r="1.5" fill="#ffffff" />
                </g>
              </g>
            )}

            {/* Nose */}
            <path 
              d={`M ${200 + params.headYaw * 4} 274 L ${202 + params.headYaw * 5} 284 Q ${200 + params.headYaw * 4} 287 ${198 + params.headYaw * 4} 284 Z`} 
              fill="#e09575" 
            />

            {/* Mouth with Masked Clipping Group */}
            <g>
              <g clipPath="url(#chefMouthClip)">
                <rect x={mControlX - 60} y={280 + faceY + headY} width={120} height={100} fill="#4c0519" />
                <rect x={mLeftX - 10} y={mCenterY - 1} width={mRightX - mLeftX + 20} height={8 * (1.0 - mouthOpen * 0.3)} fill="#ffffff" rx="1.5" />
                <ellipse cx={mControlX} cy={mOpenY + 4} rx={13 + mouthOpen * 3} ry={10 + mouthOpen * 4} fill="var(--neon-pink)" />
              </g>
              <path d={mouthPath} fill="none" stroke="#1e293b" strokeWidth="2.5" strokeLinejoin="round" />
            </g>

            {/* ================= DYNAMIC EMOTION HUD SYMBOLS ================= */}
            {/* Anime Sweat Drop */}
            {(isSurprised || isSad) && (
              <path 
                d="M 0 0 C 3 -3, 5 1, 0 6 C -5 1, -3 -3, 0 0" 
                fill="var(--neon-cyan)" 
                stroke="#0891b2"
                strokeWidth="0.5"
                style={{ filter: 'drop-shadow(0 0 3px var(--neon-cyan))' }}
                transform={`translate(${98}, ${22} + ${earLY}) scale(1.5)`} 
              />
            )}

            {/* Anime Pop-Vein Cross */}
            {isAngry && (
              <g transform={`translate(${62}, ${14}) scale(1.1)`} style={{ filter: 'drop-shadow(0 0 4px var(--neon-pink))' }}>
                <path d="M -6 -6 Q 0 -3 6 -6 M -6 6 Q 0 3 6 6 M -6 -6 Q -3 0 -6 6 M 6 -6 Q 3 0 6 6" fill="none" stroke="var(--neon-pink)" strokeWidth="2" strokeLinecap="round" />
              </g>
            )}

          </g>

          {/* Front Hair */}
          <g>
            <g transform={`translate(${faceX * 1.2}, ${faceY * 1.1}) translate(125, 160) rotate(${hairSwayL}) scale(1.0, ${hairJiggleLY}) translate(-125, -160)`}>
              <path d="M 125 160 C 110 200, 90 260, 115 310 C 120 325, 128 310, 123 280 C 120 220, 130 190, 130 160 Z" fill="url(#hairFgGrad)" stroke="#701a75" strokeWidth="0.5" />
              <path d="M 122 180 Q 110 230 114 270" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1" />
            </g>
            
            <g transform={`translate(${faceX * 1.2}, ${faceY * 1.1}) translate(275, 160) rotate(${hairSwayR}) scale(1.0, ${hairJiggleRY}) translate(-275, -160)`}>
              <path d="M 275 160 C 290 200, 310 260, 285 310 C 280 325, 272 310, 277 280 C 280 220, 270 190, 270 160 Z" fill="url(#hairFgGrad)" stroke="#701a75" strokeWidth="0.5" />
              <path d="M 278 180 Q 290 230 286 270" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1" />
            </g>
            
            <g transform={`translate(${faceX * 1.25 + hairSwayBangs}, ${faceY * 1.15})`}>
              <path d="M 123 162 Q 160 155 167 205 C 169 215, 173 215, 176 205 Q 186 150 220 165 Q 225 200 230 210 C 232 215, 237 215, 239 205 Q 254 150 277 162 L 260 135 C 200 120, 150 125, 123 162 Z" fill="url(#hairFgGrad)" />
              <path
                d="M 135 170 Q 165 165 175 180 Q 180 183 185 176 Q 200 165 220 172 Q 235 178 250 174 Q 262 171 270 173"
                fill="none"
                stroke="rgba(255, 255, 255, 0.45)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="15, 8, 20, 6, 12, 10"
                style={{ filter: 'drop-shadow(0 0 2px rgba(255,255,255,0.6))' }}
                transform={`translate(${lightReflectX}, ${lightReflectY})`}
              />
            </g>
          </g>

          {/* Chef Hat Toque */}
          <g transform={`translate(${faceX * 0.95 + hatSway}, ${faceY * 0.75}) translate(200, 120) rotate(${-headAngle * 0.15 + hatSway * 0.6}) scale(${hatJiggleX}, ${hatJiggleY}) translate(-200, -120)`}>
            <path
              d="M 125 120 C 105 110, 85 70, 115 45 C 115 15, 175 10, 185 30 C 200 5, 265 10, 275 45 C 305 70, 285 110, 265 120 Z"
              fill="url(#hatBodyGrad)"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            <path d="M 155 120 C 150 90, 160 50, 165 35" fill="none" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M 185 120 C 185 90, 185 50, 185 32" fill="none" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M 215 120 C 220 90, 215 50, 210 35" fill="none" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M 245 120 C 255 95, 245 60, 235 45" fill="none" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />

            {/* Hat band */}
            <path d="M 130 115 Q 195 105 260 115 L 263 135 Q 195 125 127 135 Z" fill="url(#hatBandGrad)" stroke="#0f172a" strokeWidth="2" />
            <path d="M 132 130 Q 195 120 258 130" fill="none" stroke="var(--neon-cyan)" strokeWidth="2" style={{ filter: 'drop-shadow(0 0 3px var(--neon-cyan))' }} />

            {/* Knife/fork logo (Hat emblem jiggle Y offset applied) */}
            <g transform={`translate(195, ${113 + hatLogoJiggleY}) scale(0.65)`} style={{ filter: 'drop-shadow(0 0 3px var(--neon-cyan))' }}>
              <circle cx="8" cy="8" r="10" fill="#0f172a" stroke="var(--neon-cyan)" strokeWidth="1.5" />
              <path d="M 3 2 L 6 7 L 6 13 M 4 2 L 4 6 M 8 2 L 8 6 M 5 13 L 7 13" stroke="var(--neon-cyan)" strokeWidth="1" strokeLinecap="round" fill="none" />
              <path d="M 11 2 L 13 4 L 10 7 L 10 13 M 13 13 L 9 13" stroke="var(--neon-cyan)" strokeWidth="1" strokeLinecap="round" fill="none" />
            </g>
          </g>

        </g>

        {/* ================= INTERACTIVE TRACKING HUD BOX ================= */}
        <g transform={`translate(${headX + faceX}, ${headY + faceY})`}>
          {/* Tracking brackets */}
          <path d="M 95 110 L 80 110 L 80 125" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" opacity="0.6" />
          <path d="M 305 110 L 320 110 L 320 125" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" opacity="0.6" />
          <path d="M 95 330 L 80 330 L 80 315" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" opacity="0.6" />
          <path d="M 305 330 L 320 330 L 320 315" fill="none" stroke="var(--neon-cyan)" strokeWidth="1.5" opacity="0.6" />
          
          {/* Target telemetry tracking logs */}
          <text x="325" y="112" fill="var(--neon-cyan)" fontSize="6" fontFamily="monospace" letterSpacing="0.5" opacity="0.8">FACE_LOCK: OK</text>
          <text x="325" y="122" fill="var(--neon-cyan)" fontSize="5" fontFamily="monospace" opacity="0.6">{`YAW: ${params.headYaw >= 0 ? '+' : ''}${params.headYaw.toFixed(2)}`}</text>
          <text x="325" y="130" fill="var(--neon-cyan)" fontSize="5" fontFamily="monospace" opacity="0.6">{`PIT: ${params.headPitch >= 0 ? '+' : ''}${params.headPitch.toFixed(2)}`}</text>
          <text x="325" y="138" fill="var(--neon-cyan)" fontSize="5" fontFamily="monospace" opacity="0.6">{`ROL: ${params.headRoll >= 0 ? '+' : ''}${params.headRoll.toFixed(2)}`}</text>
          
          <text x="80" y="103" fill="var(--neon-cyan)" fontSize="5.5" fontFamily="monospace" letterSpacing="0.3" opacity="0.8">GEMMA_CHEF_4.vrm</text>
          <line x1="80" y1="106" x2="160" y2="106" stroke="var(--neon-cyan)" strokeWidth="0.8" opacity="0.5" />
        </g>

        {/* ================= FOREGROUND DUAL-PLANE PARALLAX COUNTER SANDWICH ================= */}
        <g transform={`translate(${fgX}, ${fgY})`}>
          {/* Holographic counter top table bar */}
          <path d="M -50 465 L 450 465 L 450 510 L -50 510 Z" fill="url(#counterGrad)" stroke="var(--neon-cyan)" strokeWidth="1.2" opacity="0.9" />
          {/* Glowing trim */}
          <line x1="-50" y1="465" x2="450" y2="465" stroke="var(--neon-cyan)" strokeWidth="2.5" style={{ filter: 'drop-shadow(0 0 3px var(--neon-cyan))' }} />

          {/* Glowing cyberpunk mixing bowl on the counter (sloshing jiggle applied) */}
          <g transform="translate(170, 435) scale(0.9)" style={{ filter: 'drop-shadow(0 0 3px var(--neon-pink))' }}>
            <path d="M 0 10 C 0 38, 60 38, 60 10 Z" fill="rgba(236, 72, 153, 0.1)" stroke="var(--neon-pink)" strokeWidth="1.8" />
            
            {/* Jiggly wavy cake batter liquid */}
            <path 
              d={`M 0 10 Q 15 ${10 + sloshWave} 30 10 Q 45 ${10 - sloshWave} 60 10 C 60 38, 0 38, 0 10 Z`} 
              fill="rgba(236, 72, 153, 0.45)" 
              stroke="var(--neon-pink)" 
              strokeWidth="1.2" 
            />

            <ellipse cx="30" cy="10" rx="30" ry="4" fill="none" stroke="var(--neon-pink)" strokeWidth="1.5" />
            {/* Glowing recipe progress code readout */}
            <text x="-45" y="22" fill="var(--neon-cyan)" fontSize="4.5" fontFamily="monospace" opacity="0.7">RECIPE: HOLOGRAPHIC_CAKE</text>
            <text x="-45" y="29" fill="var(--neon-cyan)" fontSize="4" fontFamily="monospace" opacity="0.5">ENGINE_TEMP: 38.5C</text>
          </g>
          {/* Render active cute creature on the right counter */}
          {renderCreature()}
        </g>

        {/* ================= SKELETON DEBUG OVERLAY ================= */}
        {showSkeleton && (
          <g style={{ pointerEvents: 'none' }}>
            <circle cx="200" cy="400" r="4" fill="#ef4444" />
            <text x="210" y="405" fill="#ef4444" fontSize="10">Shoulder Joint</text>
            
            <circle cx="200" cy="350" r="4" fill="#3b82f6" />
            <line x1="200" y1="400" x2="200" y2="350" stroke="#94a3b8" strokeDasharray="3,3" strokeWidth="2" />
            <text x="210" y="355" fill="#3b82f6" fontSize="10">Neck Joint</text>

            <circle cx={200 + bodyX + headX} cy={300 + bodyY + headY} r="4" fill="#10b981" />
            <line x1="200" y1="350" x2={200 + bodyX + headX} y2={300 + bodyY + headY} stroke="#94a3b8" strokeDasharray="3,3" strokeWidth="2" />
            <text x={210 + bodyX + headX} y={305 + bodyY + headY} fill="#10b981" fontSize="10">Head Pivot</text>

            <circle cx={200 + bodyX + headX + faceX} cy={250 + bodyY + headY + faceY} r="3" fill="#a855f7" />
            <line x1={200 + bodyX + headX} y1={300 + bodyY + headY} x2={200 + bodyX + headX + faceX} y2={250 + bodyY + headY + faceY} stroke="#94a3b8" strokeDasharray="1,2" strokeWidth="1.5" />
            <text x={210 + bodyX + headX + faceX} y={253 + bodyY + headY + faceY} fill="#a855f7" fontSize="10">Gaze/Face Pivot</text>

            <line x1="20" y1="480" x2="380" y2="480" stroke="#ef4444" strokeWidth="1" />
            <text x="25" y="475" fill="#ef4444" fontSize="9">GROUND PLANE</text>
          </g>
        )}
      </svg>
    </div>
  );
};
