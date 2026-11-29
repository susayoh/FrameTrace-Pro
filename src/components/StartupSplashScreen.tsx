import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface BrandLogoMarkProps {
  size?: number;
  className?: string;
  spin?: boolean;
}

/**
 * Bespoke FrameTrace vector emblem designed for Reverse Video Search & Keyframe Forensics:
 * Combines a 12-spoke precision optical shutter / timecode rotor with an apricot-gold
 * cinema lens aperture ring and obsidian core so it reads clearly at small sizes and
 * looks crisp while spinning continuously.
 */
export const BrandLogoMark: React.FC<BrandLogoMarkProps> = ({
  size = 24,
  className = '',
  spin = false,
}) => {
  // 12 radial optical rotor spokes (alternating cardinal keyframe markers and diagonal shutter blades)
  const spokes = Array.from({ length: 12 }, (_, idx) => {
    const angle = idx * 30;
    const isCardinal = angle % 90 === 0;
    return {
      angle,
      innerRadius: isCardinal ? 19 : 21,
      outerRadius: isCardinal ? 43 : 37,
      strokeWidth: isCardinal ? 6.5 : 4.8,
      color: isCardinal ? '#E08262' : '#C96D4E',
    };
  });

  // 4 precision keyframe corner ticks around the inner iris ring
  const apertureNotches = [45, 135, 225, 315];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="FrameTrace Keyframe Forensics Emblem"
      data-testid="frametrace-brand-logo-svg"
      className={`shrink-0 select-none ${spin ? 'animate-spin' : ''} ${className}`}
      style={spin ? { animationDuration: '7s' } : undefined}
    >
      {/* Subtle segmented outer timecode track */}
      <circle
        cx="50"
        cy="50"
        r="45.5"
        stroke="#D97757"
        strokeOpacity="0.24"
        strokeWidth="1.5"
        strokeDasharray="6 6.5"
      />

      {/* 12 Radial Optical Shutter Spokes */}
      {spokes.map(({ angle, innerRadius, outerRadius, strokeWidth, color }) => {
        const rad = ((angle - 90) * Math.PI) / 180;
        const x1 = Number((50 + innerRadius * Math.cos(rad)).toFixed(2));
        const y1 = Number((50 + innerRadius * Math.sin(rad)).toFixed(2));
        const x2 = Number((50 + outerRadius * Math.cos(rad)).toFixed(2));
        const y2 = Number((50 + outerRadius * Math.sin(rad)).toFixed(2));
        return (
          <line
            key={angle}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        );
      })}

      {/* Warm Peach / Apricot Optical Aperture Ring */}
      <circle cx="50" cy="50" r="16.5" fill="#F2B89B" />

      {/* 4 Keyframe Calibration Notches on the Aperture Ring */}
      {apertureNotches.map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const cx = Number((50 + 13.2 * Math.cos(rad)).toFixed(2));
        const cy = Number((50 + 13.2 * Math.sin(rad)).toFixed(2));
        return <circle key={deg} cx={cx} cy={cy} r="1.4" fill="#141311" />;
      })}

      {/* Deep Obsidian Inner Core Aperture */}
      <circle cx="50" cy="50" r="9.6" fill="#08080A" />

      {/* Subtle Terracotta Optical Lens Reflex Dot */}
      <circle cx="47.2" cy="47.2" r="2.1" fill="#D97757" fillOpacity="0.85" />
    </svg>
  );
};

interface StartupSplashScreenProps {
  isVisible: boolean;
  onDismiss: () => void;
}

/**
 * Professional startup screen tailored for FrameTrace Forensics Engine
 * featuring a smaller, continuously spinning custom FrameTrace emblem.
 */
export const StartupSplashScreen: React.FC<StartupSplashScreenProps> = ({
  isVisible,
  onDismiss,
}) => {
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="frametrace-startup-splash"
          data-testid="startup-splash-screen"
          role="region"
          aria-label="FrameTrace Forensic Engine Startup Screen"
          onClick={onDismiss}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.01 }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[100] bg-[#050505] flex flex-col items-center justify-center px-6 select-none cursor-pointer overflow-hidden"
        >
          {/* Subtle Warm Radial Ambient Glow */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 44%, rgba(217, 119, 87, 0.07) 0%, rgba(15, 14, 12, 0.02) 38%, transparent 68%)',
            }}
          />

          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex flex-col items-center text-center max-w-lg w-full"
          >
            {/* Compact, Continuously Spinning Custom FrameTrace Logo */}
            <div className="relative mb-5 flex items-center justify-center">
              <motion.div
                data-testid="startup-spinning-logo"
                animate={{ rotate: 360 }}
                transition={{
                  duration: 4.5,
                  repeat: Infinity,
                  ease: 'linear',
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center"
              >
                <BrandLogoMark size={38} className="w-full h-full" />
              </motion.div>
            </div>

            {/* Ultra-Fine Terracotta Horizon Divider Line */}
            <div
              aria-hidden="true"
              className="w-36 sm:w-44 h-px mb-5"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(217, 119, 87, 0.5) 50%, transparent 100%)',
              }}
            />

            {/* Primary Engine Title & Version Tag */}
            <div className="flex flex-wrap items-baseline justify-center gap-2.5 sm:gap-3 mb-2.5">
              <h2 className="text-base sm:text-xl font-mono font-semibold tracking-[0.2em] text-[#F5F3EE] uppercase">
                FRAMETRACE FORENSICS ENGINE
              </h2>
              <span className="text-xs sm:text-sm font-mono font-medium tracking-widest text-[#D97757]">
                v2.4
              </span>
            </div>

            {/* Secondary Attribution Sub-Caption */}
            <p className="text-[10px] sm:text-[11px] font-mono tracking-[0.25em] text-[#8E8A82] uppercase leading-relaxed max-w-md">
              GENERATED BY FRAMETRACE ENGINE · MULTIMODAL KEYFRAME CORE
            </p>

            {/* Subtle Progress Hairline & Dismiss Hint */}
            <div className="mt-7 flex flex-col items-center gap-2">
              <div className="w-24 h-[2px] bg-[#1A1917] rounded-full overflow-hidden">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '0%' }}
                  transition={{ duration: 1.4, ease: 'easeInOut' }}
                  className="w-full h-full bg-[#D97757]"
                />
              </div>
              <span className="text-[10px] font-mono tracking-[0.18em] text-[#5C5953] uppercase">
                Click anywhere to enter studio
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
