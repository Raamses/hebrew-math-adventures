import type { IGameBehavior, GameConfig, BubbleEntity, InstructionKey } from '../types';
import { MathModule } from '../../MathModule';
import { INITIAL_CAPABILITY_PROFILE } from '../../../types/progress';
import type { ArithmeticProblem, Problem, SensoryProblem } from '../../../lib/gameLogic';
import type { BossGate } from '../../../lib/bossGate';
import { SPAWN_CONFIG } from '../../../lib/worldConfig';

// Helper: compute the result of an arithmetic operation
function computeResult(num1: number, num2: number, operator: string): number {
    switch (operator) {
        case '+': return num1 + num2;
        case '-': return num1 - num2;
        case '*': return num1 * num2;
        case '/': return num2 !== 0 ? num1 / num2 : 0;
        default: return 0;
    }
}

export class MathBehaviorStrategy implements IGameBehavior {
    private currentProblem: ArithmeticProblem | SensoryProblem | null = null;
    private targetValue: number = 0;
    private readonly mathModule: MathModule;

    // Anti-repeat: track recent problem signatures to avoid duplicates
    private recentSignatures: string[] = [];
    // Now from SPAWN_CONFIG in worldConfig
    // Now from SPAWN_CONFIG in worldConfig

    // Spawn bag: guarantees target/distractor ratio over short windows
    private spawnBag: boolean[] = [];
    private lastRatio = -1;

    // Config override from regenerateProblem (for adaptive difficulty)
    private configOverride: GameConfig | null = null;

    // Passed from container to influence problem filtering
    private correctCount = 0;

    // Boss Gate state
    private bossGate: BossGate | null = null;
    private bossGateIndex = 0;

    // Config Constants
    // CHANCE_LARGE and CHANCE_MEDIUM now from SPAWN_CONFIG in worldConfig

    private FALLBACK_PROBLEM: ArithmeticProblem = {
        type: 'arithmetic',
        id: 'fallback',
        num1: 1,
        num2: 1,
        operator: '+',
        missing: 'answer',
        answer: 2
    };

    constructor() {
        this.mathModule = new MathModule();
    }

    initializeLevel(level: number, config: GameConfig): void {
        // If problem was already set (e.g. by setProblem), don't regenerate
        if (this.currentProblem) return;

        this.generateAndSetProblem(level, config);
    }

    regenerateProblem(level: number, config: GameConfig, correctCount?: number): void {
        // Force regeneration regardless of currentProblem state
        if (correctCount !== undefined) {
            this.correctCount = correctCount;
        }
        this.generateAndSetProblem(level, config, correctCount ?? this.correctCount);
    }


    private generateAndSetProblem(level: number, config: GameConfig, _correctCount?: number): void {
        // Store config override so generateNext can use the adaptive ratio
        this.configOverride = config;
        const profile = { ...INITIAL_CAPABILITY_PROFILE, estimatedLevel: level };

        let problem: Problem;
        let attempts = 0;
        let signature = '';

        // Anti-repeat: always exclude trivial signatures (0+0, 1-1, 0*N),
        // not just after correctCount >= 3, to prevent back-to-back duplicates.
        const trivialSignatures = this.collectTrivialSignatures();

        // Try up to MAX_REGEN_ATTEMPTS to get a non-repeating problem
        do {
            problem = this.mathModule.generateProblem(profile, {
                difficulty: level,
                supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
                excludeSignatures: [...this.recentSignatures, ...trivialSignatures],
            });
            signature = this.problemSignature(problem);
            attempts++;
        } while (this.recentSignatures.includes(signature) && attempts < SPAWN_CONFIG.MAX_REGEN_ATTEMPTS);

        // P0-4: Progressive anti-repeat relaxation (before level fallback)
        if (this.recentSignatures.includes(signature)) {
            let relaxed: Problem | null = null;
            let relaxedSig = '';
            // Try excluding only the last 8 signatures first (more permissive)
            for (const windowSize of [8, 1]) {
                const exclude = this.recentSignatures.slice(-windowSize);
                const relaxedProfile = { ...INITIAL_CAPABILITY_PROFILE, estimatedLevel: level };
                relaxed = this.mathModule.generateProblem(relaxedProfile, {
                    difficulty: level,
                    supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
                    excludeSignatures: [...exclude, ...trivialSignatures],
                });
                relaxedSig = this.problemSignature(relaxed);
                // If this relaxation level found a non-repeating problem, use it immediately
                if (!this.recentSignatures.includes(relaxedSig)) break;
            }
            if (relaxed && !this.recentSignatures.includes(relaxedSig)) {
                problem = relaxed;
                signature = relaxedSig;
            }
        }

        // P1-11: If still colliding after max attempts, try adjacent levels as fallback
        if (this.recentSignatures.includes(signature)) {
            const fallbackLevels = [level + 1, Math.max(1, level - 1), level + 2];
            for (const fallbackLevel of fallbackLevels) {
                const fallbackProfile = { ...INITIAL_CAPABILITY_PROFILE, estimatedLevel: fallbackLevel };
                problem = this.mathModule.generateProblem(fallbackProfile, {
                    difficulty: fallbackLevel,
                    supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
                    excludeSignatures: [...this.recentSignatures, ...trivialSignatures],
                });
                signature = this.problemSignature(problem);
                if (!this.recentSignatures.includes(signature)) break;
            }
        }

        // ADR 2026-08-zen-answer-race (Fix 2): final anti-repeat re-check.
        // If every fallback level still collided, force a perturbation so a
        // duplicate is never admitted to setProblem (the previous path could
        // pass the colliding problem through with no final check -> 0+0 repeats).
        if (this.recentSignatures.includes(signature) && problem.type === 'arithmetic') {
            const ap = problem as ArithmeticProblem;
            // Perturb: bump num2 by +1 / -1, recompute the answer (W1.6c, F1.7 —
            // never keep the stale answer), skip invalid division / negative or
            // fractional results, then re-validate against recent signatures.
            const nextNum2Candidates: number[] = [ap.num2 + 1, Math.max(0, ap.num2 - 1)];
            for (const nextNum2 of nextNum2Candidates) {
                if (ap.operator === '/' && (nextNum2 === 0 || ap.num1 % nextNum2 !== 0)) continue;
                const nextAnswer = computeResult(ap.num1, nextNum2, ap.operator);
                if (!Number.isInteger(nextAnswer) || nextAnswer < 0) continue;
                const cand: ArithmeticProblem = { ...ap, num2: nextNum2, answer: nextAnswer };
                const candSig = this.problemSignature(cand);
                if (!this.recentSignatures.includes(candSig)) {
                    problem = cand;
                    signature = candSig;
                    break;
                }
            }
        }

        // Ensure we only accept arithmetic/sensory problems for this strategy
        if (this.isSupportedProblem(problem)) {
            this.setProblem(problem);
        } else {
            // P0-4: Perturb FALLBACK_PROBLEM if it would repeat the last signature.
            // W1.6c: alternate 1+1 -> 1+2 -> 2+1 -> 1+2 ... (2+1 previously mapped
            // back to 2+1, repeating the fallback).
            const lastSig = this.recentSignatures[this.recentSignatures.length - 1];
            const fallbackSig = this.problemSignature(this.FALLBACK_PROBLEM);
            if (lastSig && lastSig === fallbackSig) {
                this.FALLBACK_PROBLEM =
                    this.FALLBACK_PROBLEM.num2 === 1
                        ? { ...this.FALLBACK_PROBLEM, num1: 1, num2: 2, answer: 3 }
                        : { ...this.FALLBACK_PROBLEM, num1: 2, num2: 1, answer: 3 };
            }
            this.setProblem(this.FALLBACK_PROBLEM);
        }

        // P0-8: Track the DISPLAYED signature (what the player actually sees),
        // not the generated one. If we fell back to FALLBACK_PROBLEM, track that
        // signature — otherwise duplicates of the fallback go undetected.
        const displayedSig = this.problemSignature(this.currentProblem as ArithmeticProblem | SensoryProblem);
        this.pushSignature(displayedSig);
    }

    private collectTrivialSignatures(): string[] {
        const sigs: string[] = [];
        // 0+0=0
        sigs.push(this.problemSignature({
            type: 'arithmetic',
            id: 'trivial-0+0',
            num1: 0,
            num2: 0,
            operator: '+',
            missing: 'answer',
            answer: 0,
        } as ArithmeticProblem));
        // 1-1=0
        sigs.push(this.problemSignature({
            type: 'arithmetic',
            id: 'trivial-1-1',
            num1: 1,
            num2: 1,
            operator: '-',
            missing: 'answer',
            answer: 0,
        } as ArithmeticProblem));
        // 0*N=0 for N=1..9
        for (let n = 1; n <= 9; n++) {
            sigs.push(this.problemSignature({
                type: 'arithmetic',
                id: `trivial-0x${n}`,
                num1: 0,
                num2: n,
                operator: '*',
                missing: 'answer',
                answer: 0,
            } as ArithmeticProblem));
        }
        return sigs;
    }

    private problemSignature(p: Problem | ArithmeticProblem | SensoryProblem): string {
        if (p.type === 'arithmetic') {
            return `${p.type}:${p.num1}:${p.operator}:${p.num2}:${p.answer}`;
        }
        if (p.type === 'sensory') {
            return `${p.type}:${p.target}`;
        }
        return `${p.type}:${(p as Problem).id}`;
    }

    private pushSignature(sig: string): void {
        this.recentSignatures.push(sig);
        if (this.recentSignatures.length > SPAWN_CONFIG.MAX_RECENT_SIGNATURES) {
            this.recentSignatures.shift();
        }
    }

    private isSupportedProblem(p: Problem): p is ArithmeticProblem | SensoryProblem {
        return p.type === 'arithmetic' || p.type === 'sensory';
    }

    setProblem(problem: ArithmeticProblem | SensoryProblem) {
        this.currentProblem = problem;
        if (problem.type === 'sensory') {
            this.targetValue = problem.target;
        } else {
            this.targetValue = Number(problem.answer);
        }
    }

    generateNext(config: GameConfig, opts?: { forceTarget?: boolean }): Partial<BubbleEntity> {
        // Merge any adaptive config override from regenerateProblem
        const effectiveConfig = this.configOverride ?? config;

        // CRITICAL: forceTarget bypasses the bag entirely and always spawns a target
        if (opts?.forceTarget) {
            const value = this.targetValue;
            return {
                content: value,
                internalValue: value,
                variant: this.determineVariant()
            };
        }

        // Rebuild bag if ratio changed
        if (effectiveConfig.distractorRatio !== this.lastRatio) {
            this.spawnBag = this.buildSpawnBag(effectiveConfig.distractorRatio);
            this.lastRatio = effectiveConfig.distractorRatio;
        }

        // Refill empty bag — use effectiveConfig ratio (m4 fix: was using base config.distractorRatio)
        if (this.spawnBag.length === 0) {
            this.spawnBag = this.buildSpawnBag(effectiveConfig.distractorRatio);
        }

        // Pop next target/distractor decision from shuffled bag
        const shouldBeTarget = this.spawnBag.pop()!;

        const value = shouldBeTarget ? this.targetValue : this.generateDistractor();

        return {
            content: value,
            internalValue: value,
            variant: this.determineVariant()
        };
    }

    private buildSpawnBag(ratio: number): boolean[] {
        // Convert fractional distractorRatio to integer proportions.
        // distractorRatio = distractors per target (ratio 2 = 2 distractors per 1 target)
        // true  = target, false = distractor
        // We want targetCount : distractorCount = 1 : ratio
        // So for ratio 2 → 1 target, 2 distractors → [true, false, false]
        // For ratio 0.8 → 5 targets, 4 distractors → [true×5, false×4]
        // For ratio 1.5 → 2 targets, 3 distractors → [true, true, false, false, false]
        const scale = 10;
        const distractorCount = Math.round(ratio * scale);
        const targetCount = scale;
        let bag: boolean[] = [];
        for (let i = 0; i < targetCount; i++) bag.push(true);
        for (let i = 0; i < distractorCount; i++) bag.push(false);

        // Scale down if total exceeds 15 while keeping proportions
        if (bag.length > 15) {
            const s = 15 / bag.length;
            const newTargets = Math.max(1, Math.round(targetCount * s));
            const newDistractors = Math.max(1, Math.round(distractorCount * s));
            bag = [];
            for (let i = 0; i < newTargets; i++) bag.push(true);
            for (let i = 0; i < newDistractors; i++) bag.push(false);
        }

        // Ensure at least one target and one distractor for valid ratios
        if (bag.length === 0 || bag.every(v => !v) || bag.every(v => v)) {
            bag = [true, false];
        }

        // Fisher-Yates shuffle
        for (let i = bag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [bag[i], bag[j]] = [bag[j], bag[i]];
        }

        return bag;
    }

    private generateDistractor(): number {
        const safeTarget = Math.max(1, this.targetValue);

        // P1-13: Pedagogical (misconception-based) distractors
        if (this.currentProblem && this.currentProblem.type === 'arithmetic' && Math.random() < 0.5) {
            const ap = this.currentProblem as ArithmeticProblem;
            const answer = Number(ap.answer);
            const candidates: number[] = [];

            // Off-by-one errors
            candidates.push(answer + 1, answer - 1);

            // Operation confusion
            if (ap.operator === '+') {
                candidates.push(ap.num1 * ap.num2);
            }
            if (ap.operator === '*') {
                candidates.push(ap.num1 + ap.num2);
            }
            if (ap.operator === '-') {
                candidates.push(ap.num1 + ap.num2);
            }

            // Digit swap for 2-digit answers (10-99)
            if (answer >= 10 && answer <= 99) {
                const swapped = (answer % 10) * 10 + Math.floor(answer / 10);
                candidates.push(swapped);
            }

            // Filter: remove answer, negatives, > 999, and distractors outside the
            // remediated range (Bubble Spawn Remediation: tight pedagogically-close distractors).
            // For target < 20: range = max(3, floor(target * 0.3))
            // For target >= 20: range = max(10, floor(target * 0.2))
            // Never more than 2x the answer away.
            const remediatedRange = safeTarget < 20
                ? Math.max(3, Math.floor(safeTarget * 0.3))
                : Math.max(10, Math.floor(safeTarget * 0.2));
            const maxDist = Math.min(remediatedRange, safeTarget * 2);
            const valid = candidates.filter(c =>
                c !== answer && c >= 0 && c <= 999 && Math.abs(c - answer) <= maxDist
            );

            if (valid.length > 0) {
                return valid[Math.floor(Math.random() * valid.length)];
            }
        }

        // Bubble Spawn Remediation: tighter distractor range based on target magnitude
        // For target < 20: range = max(3, floor(target * 0.3)) — close, plausible distractors
        // For target >= 20: range = max(10, floor(target * 0.2)) — tighter proportional range
        // Never generate distractors more than 2x the answer away
        const range = safeTarget < 20
            ? Math.max(3, Math.floor(safeTarget * 0.3))
            : Math.max(10, Math.floor(safeTarget * 0.2));
        // Clamp range to 2x target (never more than 2x the answer away)
        const maxRange = safeTarget * 2;
        const effectiveRange = Math.min(range, maxRange);
        const offset = Math.floor(effectiveRange / 2);
        let value: number;
        do {
            value = safeTarget + Math.floor(Math.random() * effectiveRange) - offset;
            // Clamp to >= 0 (no negative numbers for ages 4-8) and <= 999
            value = Math.max(0, Math.min(value, 999));
        } while (value === this.targetValue);
        return value;
    }

    private determineVariant(): 'small' | 'medium' | 'large' {
        const rand = Math.random();
        if (rand > SPAWN_CONFIG.CHANCE_LARGE) return 'large';
        if (rand > SPAWN_CONFIG.CHANCE_MEDIUM) return 'medium';
        return 'small';
    }

    /**
     * Returns the current target value. Used by the engine to snapshot
     * the target at the moment of a pop, so bubbles spawned before a
     * target rotation can be detected as stale and ignored.
     */
    getTargetValue(): number {
        return this.targetValue;
    }

    /**
     * Validate an entity against the CURRENT target (normal path).
     */
    validate(entity: BubbleEntity): boolean {
        return entity.internalValue === this.targetValue;
    }

    /**
     * Validate an entity against a SNAPSHOT target value.
     *
     * After a correct answer rotates the problem via regenerateProblem(),
     * already-spawned target bubbles still carry the OLD internalValue.
     * Using this method with a snapshot taken BEFORE the rotation lets the
     * engine distinguish:
     *   - bubble matches snapshot → stale (was correct before rotation) → ignore
     *   - bubble doesn't match snapshot → genuinely wrong → count as wrong
     */
    validateAgainst(entity: BubbleEntity, snapshotTarget: number): 'correct' | 'stale' | 'wrong' {
        if (entity.internalValue === this.targetValue) return 'correct';
        if (entity.internalValue === snapshotTarget) return 'stale';
        return 'wrong';
    }

    // --- Boss Gate Methods ---

    prepareBossGate(gate: BossGate): void {
        this.bossGate = gate;
        this.bossGateIndex = 0;
        if (gate.problems.length > 0) {
            this.setProblem(gate.problems[0]);
        }
    }

    advanceBossGateProblem(): boolean {
        if (!this.bossGate) return false;

        this.bossGateIndex++;
        if (this.bossGateIndex < this.bossGate.problems.length) {
            this.setProblem(this.bossGate.problems[this.bossGateIndex]);
            return true; // more problems remain
        }

        // Gate complete — clear it
        this.bossGate = null;
        this.bossGateIndex = 0;
        return false;
    }

    isBossGateActive(): boolean {
        return this.bossGate !== null;
    }

    /**
     * FIX(d): Clear all boss gate state. Called after boss defeat so that:
     * - isBossGateActive() returns false (guards in (a)/(b) stop blocking)
     * - bossGateIndex resets to 0 (next boss starts fresh)
     * - regenerateProblem is unblocked (post-boss problem can be generated)
     * Idempotent: safe to call when no gate is active.
     */
    clearBossGate(): void {
        this.bossGate = null;
        this.bossGateIndex = 0;
    }

    getBossGateIcon(): string {
        return this.bossGate?.icon ?? '🛡️';
    }

    getBossGateLabel(): string {
        return this.bossGate?.label ?? '';
    }

    getBossGateIndex(): number {
        return this.bossGateIndex;
    }

    getBossGateProblemCount(): number {
        return this.bossGate?.problems.length ?? 0;
    }

    getMathModule(): MathModule {
        return this.mathModule;
    }

    getInstructionKey(): InstructionKey {
        if (!this.currentProblem) return { key: 'bubble.popReady' };

        const p = this.currentProblem;

        if (p.type === 'sensory') {
            return { key: 'bubble.popNumber', params: { number: p.target } };
        }

        // Arithmetic
        const ap = p as ArithmeticProblem;

        // Handle missing operand rendering for boss gates
        if (ap.missing === 'num1') {
            const result = computeResult(ap.num1, ap.num2, ap.operator);
            return { key: 'bubble.solveEquation', params: { equation: `? ${ap.operator} ${ap.num2} = ${result}` } };
        }
        if (ap.missing === 'num2') {
            const result = computeResult(ap.num1, ap.num2, ap.operator);
            return { key: 'bubble.solveEquation', params: { equation: `${ap.num1} ${ap.operator} ? = ${result}` } };
        }

        return { key: 'bubble.solveEquation', params: { equation: `${ap.num1} ${ap.operator} ${ap.num2} = ?` } };
    }
}
