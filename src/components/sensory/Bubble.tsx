import React, { useMemo, useRef, useEffect } from 'react';
import { motion, MotionConfig, useAnimationControls } from 'framer-motion';
import { UI_CONFIG, bubbleHitAreaCss, bubbleVisualSizeCss } from '../../lib/worldConfig';

// --- Constants & Config ---

type BubbleVariant = 'small' | 'medium' | 'large';

// `hitArea` (outer wrapper) and `size` (inner button) both come from
// worldConfig — they are shared with useGameEngine's spawn-X clamp, which needs
// BOTH to compute the button's true right edge:
//     x + (hitArea - size)/2 + size      (button is flex-centered in wrapper)
// These MUST stay in sync or bubbles overflow the viewport edge.
// See the BUBBLE_HIT_AREA docblock in worldConfig.ts.
const BUBBLE_SIZES: Record<BubbleVariant, { size: string; hitArea: string; fontSize: string }> = {
    small: { size: bubbleVisualSizeCss('small'), hitArea: bubbleHitAreaCss('small'), fontSize: 'text-lg sm:text-xl' },
    medium: { size: bubbleVisualSizeCss('medium'), hitArea: bubbleHitAreaCss('medium'), fontSize: 'text-2xl sm:text-3xl' },
    large: { size: bubbleVisualSizeCss('large'), hitArea: bubbleHitAreaCss('large'), fontSize: 'text-3xl sm:text-4xl' }
};

const BUBBLE_THEMES: Record<BubbleVariant, React.CSSProperties> = {
    small: {
        background: 'linear-gradient(135deg, rgba(255, 99, 71, 0.6) 0%, rgba(255, 69, 0, 0.8) 100%)',
    },
    large: {
        background: 'linear-gradient(135deg, rgba(72, 209, 204, 0.6) 0%, rgba(32, 178, 170, 0.8) 100%)',
    },
    medium: { // Default
        background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.6) 0%, rgba(240, 248, 255, 0.8) 100%)',
    }
};

const COMMON_STYLE: React.CSSProperties = {
    border: '2px solid rgba(255, 255, 255, 0.6)',
    boxShadow: '0 4px 15px rgba(0,0,0,0.15), inset 0 0 15px rgba(255,255,255,0.4)',
    background: 'rgba(255, 255, 255, 0.35)',
    borderRadius: '50%'
};

// --- Power-Up Visual Style (Frenzy Star) ---
// Distinct golden "star" look: larger, brighter gold glow + pulsing ring.
const POWER_UP_STYLE: React.CSSProperties = {
    border: '3px solid rgba(255, 215, 0, 0.95)',
    boxShadow: '0 0 24px rgba(255, 215, 0, 0.8), 0 0 48px rgba(255, 180, 0, 0.5), 0 0 80px rgba(255, 140, 0, 0.3), inset 0 0 24px rgba(255, 255, 200, 0.6)',
    background: 'linear-gradient(135deg, rgba(255, 215, 0, 0.8) 0%, rgba(255, 165, 0, 0.9) 50%, rgba(255, 140, 0, 0.95) 100%)',
    borderRadius: '50%',
};

// --- Boss Bubble Style ---

const BOSS_STYLE: React.CSSProperties = {
    border: '4px solid rgba(147, 51, 234, 0.9)',
    boxShadow: '0 0 25px rgba(147, 51, 234, 0.7), 0 0 50px rgba(220, 38, 38, 0.4), inset 0 0 25px rgba(255, 255, 255, 0.3)',
    background: 'linear-gradient(135deg, rgba(147, 51, 234, 0.8) 0%, rgba(220, 38, 38, 0.85) 50%, rgba(190, 24, 93, 0.9) 100%)',
    borderRadius: '50%',
};

// --- Fusion Bubble Style (Combo Fusion mode) ---
// Cyan/violet gradient with a pulsing aura to signal a mergeable bubble.
const FUSION_STYLE: React.CSSProperties = {
    border: '3px solid rgba(34, 211, 238, 0.9)',
    boxShadow: '0 0 20px rgba(34, 211, 238, 0.7), 0 0 40px rgba(139, 92, 246, 0.4), inset 0 0 20px rgba(255, 255, 255, 0.4)',
    background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.75) 0%, rgba(139, 92, 246, 0.85) 50%, rgba(217, 70, 239, 0.9) 100%)',
    borderRadius: '50%',
};

// Multiplier badge colors per tier (1=1.5×, 2=2×, 3=3×, 4=5×)
const FUSION_TIER_COLORS: Record<number, string> = {
    1: 'bg-cyan-500',
    2: 'bg-violet-500',
    3: 'bg-fuchsia-500',
    4: 'bg-amber-500',
};

const FUSION_TIER_LABELS: Record<number, string> = {
    1: '1.5×',
    2: '2×',
    3: '3×',
    4: '5×',
};


interface BubbleProps {
    id: string;
    value: number | string;
    onClick: (id: string, value: number | string, x: number, y: number) => void;
    onOffScreen: (id: string) => void;
    x: number;
    delay: number;
    isPopped?: boolean;
    /** W1.5a: freezes the rise, off-screen detection and input while the game is paused. */
    isPaused?: boolean;
    variant?: BubbleVariant;
    speedMultiplier?: number;
    isPowerUp?: boolean;
    isBoss?: boolean;
    bossHealth?: number;
    bossMaxHealth?: number;
    isFusion?: boolean;
    fusionTier?: 0 | 1 | 2 | 3 | 4;
}

// Memoized Bubble for stability and performance
export const Bubble: React.FC<BubbleProps> = React.memo(({ id, value, onClick, onOffScreen, x, delay, isPopped, isPaused = false, variant = 'medium', speedMultiplier = 1.0, isPowerUp = false, isBoss = false, bossHealth, bossMaxHealth, isFusion = false, fusionTier = 0 }) => {
    const bubbleRef = useRef<HTMLButtonElement>(null);

    // Stable random duration based on variant
    const randomDuration = useMemo(() => {
        const base = (variant === 'small' ? 7 : variant === 'large' ? 13 : 10) / (speedMultiplier || 1);
        const range = variant === 'small' ? 4 : variant === 'large' ? 4 : 4;
        return base + Math.random() * range;
    }, [variant, speedMultiplier]);

    // Boss bubbles get larger size and special style
    const bossScale = isBoss ? UI_CONFIG.BOSS_SIZE_MULTIPLIER : 1;

    // W1.5a: the rise is driven imperatively so a pause freezes the bubble in place and a
    // resume continues over the REMAINING duration (no restart of the full fall, no jump).
    const controls = useAnimationControls();
    const remainingMsRef = useRef<number>(randomDuration * 1000);
    const startedAtRef = useRef<number | null>(null);
    const hasStartedRef = useRef(false);

    useEffect(() => {
        if (isPopped) {
            startedAtRef.current = null;
            void controls.start({
                scale: 2,
                opacity: 0,
                transition: { duration: 0.3, ease: 'easeOut' },
            });
            return;
        }
        // Bank the time already spent rising (pause, or a re-run while running).
        if (startedAtRef.current !== null) {
            const elapsedMs = Math.max(0, Date.now() - startedAtRef.current);
            remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsedMs);
            startedAtRef.current = null;
        }
        if (isPaused) {
            controls.stop();
            return;
        }
        const durationSec = Math.max(0.05, remainingMsRef.current / 1000);
        const initialDelay = !hasStartedRef.current ? delay : 0;
        hasStartedRef.current = true;
        startedAtRef.current = Date.now() + initialDelay * 1000;
        void controls.start({
            y: '-20vh',
            opacity: 1,
            scale: isBoss ? bossScale : 1,
            transition: {
                y: { duration: durationSec, ease: 'linear', delay: initialDelay },
                opacity: { duration: 0.5, delay: initialDelay },
                scale: { duration: 0.5, delay: initialDelay },
            },
        });
    }, [isPopped, isPaused, controls, delay, isBoss, bossScale]);

    // Off-Screen Detection
    // We keep the IntersectionObserver because Framer Motion's onViewportLeave is for *layout* elements,
    // and we want precise logic for game cleanup. Disconnected while paused; a fresh observer on
    // resume reports the current position, so nothing is lost.
    useEffect(() => {
        if (isPopped || isPaused) return;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting) {
                    const rect = entry.boundingClientRect;
                    if (rect.top < 0) {
                        onOffScreen(id);
                    }
                }
            },
            { threshold: 0 }
        );

        if (bubbleRef.current) {
            observer.observe(bubbleRef.current);
        }

        return () => observer.disconnect();
    }, [id, onOffScreen, isPopped, isPaused]);

    const handleClick = (e: React.MouseEvent<HTMLElement>) => {
        if (!isPopped && !isPaused) {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            onClick(id, value, rect.left + rect.width / 2, rect.top + rect.height / 2);
        }
    };

    const config = BUBBLE_SIZES[variant];
    const themeStyle = BUBBLE_THEMES[variant];

    // Power-up bubbles get a special golden style and sparkle animation
    const bubbleStyle = isPowerUp ? POWER_UP_STYLE : isBoss ? BOSS_STYLE : isFusion ? FUSION_STYLE : { ...COMMON_STYLE, ...themeStyle };

    return (
        // WCAG 2.3.3 essential motion: the rise (y: "110vh" -> "-20vh") IS the gameplay. The app root's
        // reducedMotion="user" would make it skip straight off-screen, so opt this subtree out.
        <MotionConfig reducedMotion="never">
        <div
            className="absolute flex items-center justify-center select-none"
            style={{
                left: `${x}vw`,
                top: 0,
                width: isBoss ? `calc(${config.hitArea} * ${bossScale})` : config.hitArea,
                height: isBoss ? `calc(${config.hitArea} * ${bossScale})` : config.hitArea,
                zIndex: isPopped ? 0 : isBoss ? 100 : 50,
                pointerEvents: isPopped || isPaused ? 'none' : 'auto'
            }}
        >
            {/* The Visual Bubble - Animates independently */}
            <motion.button
                ref={bubbleRef}
                data-testid={isFusion ? `fusion-bubble-${value}` : `bubble-${value}`}
                onClick={handleClick}
                aria-label={isPowerUp ? `Pop power-up bubble: ${value}` : isBoss ? `Pop boss bubble with value ${value}` : `Pop bubble with value ${value}`}
                initial={{ y: "110vh", opacity: 0, scale: 0.5 }}
                animate={controls}
                className={`flex items-center justify-center cursor-pointer hover:brightness-110 hover:shadow-lg transition-colors outline-none focus-visible:ring-4 focus-visible:ring-white/50 ${isPowerUp && !isPaused ? 'animate-pulse' : ''} ${isBoss ? 'cursor-crosshair' : ''} ${isFusion && !isPaused ? 'animate-pulse' : ''}`}
                style={{
                    ...bubbleStyle,
                    width: isBoss ? `calc(${config.size} * ${bossScale})` : config.size,
                    height: isBoss ? `calc(${config.size} * ${bossScale})` : config.size,
                }}
                whileHover={{ scale: (isBoss ? bossScale : 1) * 1.05 }}
                whileTap={{ scale: (isBoss ? bossScale : 1) * 0.95 }}
            >
                {isBoss && (
                    <>
                        {/* Pulsing aura ring */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-8px',
                                border: '3px solid rgba(220, 38, 38, 0.5)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.2, 1],
                                opacity: [0.4, 0.8, 0.4],
                            }}
                            transition={{
                                duration: 1.2,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                        {/* Outer glow ring */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-16px',
                                border: '2px solid rgba(147, 51, 234, 0.3)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.3, 1],
                                opacity: [0.2, 0.5, 0.2],
                            }}
                            transition={{
                                duration: 2,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                    </>
                )}
                {isPowerUp && (
                    <>
                        {/* Sparkle ring effect for power-ups */}
                        <motion.div
                            className="absolute inset-0 rounded-full pointer-events-none"
                            style={{
                                border: '2px dashed rgba(255, 255, 255, 0.7)',
                            }}
                            animate={{ rotate: 360 }}
                            transition={{
                                duration: 3,
                                repeat: Infinity,
                                ease: "linear",
                            }}
                        />
                        {/* Golden glow pulse ring (Frenzy Star) */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-6px',
                                border: '3px solid rgba(255, 215, 0, 0.7)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.25, 1],
                                opacity: [0.5, 1, 0.5],
                            }}
                            transition={{
                                duration: 1.1,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                        {/* Outer golden halo */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-14px',
                                border: '2px solid rgba(255, 180, 0, 0.4)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.35, 1],
                                opacity: [0.3, 0.7, 0.3],
                            }}
                            transition={{
                                duration: 1.8,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                    </>
                )}
                {isFusion && (
                    <>
                        {/* Pulsing aura ring for fusion bubbles */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-10px',
                                border: '3px solid rgba(34, 211, 238, 0.6)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.25, 1],
                                opacity: [0.5, 1, 0.5],
                            }}
                            transition={{
                                duration: 1,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                        {/* Outer violet glow */}
                        <motion.div
                            className="absolute rounded-full pointer-events-none"
                            style={{
                                inset: '-18px',
                                border: '2px solid rgba(139, 92, 246, 0.4)',
                                borderRadius: '50%',
                            }}
                            animate={{
                                scale: [1, 1.3, 1],
                                opacity: [0.3, 0.6, 0.3],
                            }}
                            transition={{
                                duration: 1.4,
                                repeat: Infinity,
                                ease: "easeInOut",
                            }}
                        />
                    </>
                )}
                <span className={`font-bold drop-shadow-sm font-fredoka ${config.fontSize} ${isPowerUp ? 'text-white' : isBoss ? 'text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]' : isFusion ? 'text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]' : 'text-slate-800'}`} style={isBoss ? { fontSize: 'clamp(1.5rem, 8vw, 2.5rem)' } : undefined}>
                    {value}
                </span>
                {isFusion && fusionTier && fusionTier > 0 && !isPopped && (
                    <div className="absolute -top-3 -right-3 z-20">
                        <span className={`${FUSION_TIER_COLORS[fusionTier]} text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow-md border border-white/60`}>
                            {FUSION_TIER_LABELS[fusionTier]}
                        </span>
                    </div>
                )}
                {isBoss && bossHealth !== undefined && bossMaxHealth !== undefined && !isPopped && (
                    <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 flex gap-1 z-10">
                        {Array.from({ length: bossMaxHealth }).map((_, i) => (
                            <div
                                key={i}
                                className="w-4 h-4 rounded-full border-2 border-white/80 transition-all duration-300"
                                style={{
                                    background: i < bossHealth
                                        ? 'linear-gradient(135deg, #ef4444, #dc2626)'
                                        : 'rgba(255,255,255,0.2)',
                                    boxShadow: i < bossHealth
                                        ? '0 0 8px rgba(239,68,68,0.8)'
                                        : 'none',
                                }}
                            />
                        ))}
                    </div>
                )}
            </motion.button>
        </div>
        </MotionConfig>
    );
}, (prev, next) => {
    return prev.isPopped === next.isPopped && prev.isPaused === next.isPaused && prev.id === next.id && prev.value === next.value && prev.bossHealth === next.bossHealth && prev.isFusion === next.isFusion && prev.fusionTier === next.fusionTier;
});