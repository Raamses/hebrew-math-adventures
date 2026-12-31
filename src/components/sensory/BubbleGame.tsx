import React, { useEffect, useMemo, useState } from 'react';
import { BubbleGameContainer } from '../games/BubbleGameContainer';
import { MathBehaviorStrategy } from '../../engines/bubble/strategies/MathStrategy';
import { ComboFusionStrategy } from '../../engines/bubble/strategies/ComboFusionStrategy';
import type { GameConfig, ArcadeMode } from '../../engines/bubble/types';
import type { SensoryProblem } from '../../lib/gameLogic';
import { getArcadeModeConfig } from '../../lib/arcadeModes';
import { useSoundManager } from '../../hooks/useSoundManager';
import { GameMenuModal } from '../GameMenuModal';
import { SettingsModal } from '../SettingsModal';
import { Director } from '../../engines/GameDirector';
import type { UserCapabilityProfile } from '../../types/progress';

/** Sensory maxOnScreen by viewport width: <400px, <600px, otherwise. */
export const SENSORY_MAX_ON_SCREEN_BY_VIEWPORT = [8, 10, 14] as const;
export const SENSORY_DISTRACTOR_RATIO = 2;

interface BubbleGameProps {
    problem: SensoryProblem;
    onComplete: (success: boolean, correct: number, attempts: number) => void;
    onExit: () => void;
    title?: string;
    instruction?: string;
    profile?: UserCapabilityProfile;
    arcadeMode?: ArcadeMode;
}

export const BubbleGame: React.FC<BubbleGameProps> = ({ problem, onComplete, onExit, title, profile, arcadeMode }) => {
    const { isMuted, toggleMute } = useSoundManager();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [gameId, setGameId] = useState(0);

    // 1. Configure the Game Rule
    const baseConfig: GameConfig = {
        modeName: arcadeMode ? `${arcadeMode.charAt(0).toUpperCase() + arcadeMode.slice(1)} Mode` : "Blast Off",
        spawnIntervalMs: 700, // Faster spawn rate for better pacing
        maxOnScreen: typeof window !== 'undefined' && window.innerWidth < 400 ? SENSORY_MAX_ON_SCREEN_BY_VIEWPORT[0] : typeof window !== 'undefined' && window.innerWidth < 600 ? SENSORY_MAX_ON_SCREEN_BY_VIEWPORT[1] : SENSORY_MAX_ON_SCREEN_BY_VIEWPORT[2],
        distractorRatio: SENSORY_DISTRACTOR_RATIO, // ~33% Targets
        baseVelocity: 0.7,
        winCondition: {
            type: 'target_count',
            value: problem.items.filter(i => i.value === problem.target).length || 10
        },
        failCondition: {
            type: 'strikes',
            value: 3
        },
        difficultyScale: 'linear',
        levelMultiplier: 1.0,
        theme: 'space',
        vfxEnabled: true
    };

    // Apply arcade mode overrides if specified
    const config = useMemo(() => {
        let cfg = baseConfig;
        if (arcadeMode) {
            const modeOverrides = getArcadeModeConfig(arcadeMode);
            cfg = { ...cfg, ...modeOverrides };
        }
        if (profile) {
            return Director.tuneConfig(cfg, profile);
        }
        return cfg;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [problem, profile, arcadeMode]);

    // 2. Define Behavior — stable instance via useState, update problem in effect
    // Combo Fusion mode uses ComboFusionStrategy (extends MathBehaviorStrategy)
    // to inject fusion bubbles on 3+ streaks.
    const [behavior] = useState(() =>
        arcadeMode === 'fusion' ? new ComboFusionStrategy() : new MathBehaviorStrategy()
    );
    // Only set the problem directly for Saga/learning-path nodes (type==='sensory').
    // For arcade mode, let the strategy own problem generation via initializeLevel/regenerateProblem.
    // FIX(a): Guard against clobbering the problem during a boss fight. When the boss gate is
    // active, the strategy owns the problem (set via prepareBossGate). A new `problem` prop
    // from a parent re-render (e.g. updateProfile) must not overwrite it.
    useEffect(() => {
        if (problem.type === 'sensory') {
            // Skip if boss gate is active — strategy owns the problem during boss fights
            if (behavior instanceof MathBehaviorStrategy && behavior.isBossGateActive()) {
                return;
            }
            behavior.setProblem(problem);
        }
    }, [problem, behavior]);

    // Handlers
    const handlePause = () => setIsMenuOpen(true);

    return (
        <>
            <BubbleGameContainer
                key={gameId}
                config={config}
                behavior={behavior}
                onComplete={onComplete}
                title={title}
                arcadeMode={arcadeMode}

                // Settings Bindings
                isMuted={isMuted}
                onToggleMute={toggleMute}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onPause={handlePause}
                isPaused={isMenuOpen || isSettingsOpen}
            />

            {/* Modals */}
            <GameMenuModal
                isOpen={isMenuOpen}
                onClose={() => setIsMenuOpen(false)}
                onRestart={() => {
                    setGameId(prev => prev + 1);
                    setIsMenuOpen(false);
                }}
                onExit={onExit}
                onSettings={() => {
                    setIsMenuOpen(false);
                    setIsSettingsOpen(true);
                }}
            />

            <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
            />
        </>
    );
};
