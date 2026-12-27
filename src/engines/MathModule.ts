import type { IGameModule, GameFeedback } from './interfaces';
import type { UserCapabilityProfile } from '../types/progress';
import type { Problem } from '../lib/gameLogic';
import { ArithmeticFactory, AlgebraicFactory, ComparisonFactory, SeriesFactory, WordProblemFactory, type IProblemFactory } from './ProblemFactory';
import { Director } from './GameDirector';
import { LEVEL_PROGRESSION, BUBBLE_SUPPORTED_TYPES } from '../lib/worldConfig';

export class MathModule implements IGameModule {
    moduleId = 'math_core';

    private factories: Record<string, IProblemFactory> = {
        arithmetic: new ArithmeticFactory(),
        algebraic: new AlgebraicFactory(),
        comparison: new ComparisonFactory(),
        series: new SeriesFactory(),
        word: new WordProblemFactory()
    };

    generateProblem(profile: UserCapabilityProfile, params?: Record<string, any>): Problem {
        // 1. Determine Difficulty Level
        const level = params?.difficulty || profile.estimatedLevel || 1;

        // 2. Determine Problem Type (Manual Override -> Adaptive Selection)
        // W1.6b: a caller whitelist (Set or string[]) constrains ONLY the adaptive
        // pickProblemType selection. An explicit params.type (e.g. useInvaderEngine's
        // level >= 2 'series' roll) still overrides it.
        const rawSupported: unknown = params?.supportedTypes;
        const supportedTypes: ReadonlySet<string> | undefined = rawSupported instanceof Set
            ? (rawSupported as ReadonlySet<string>)
            : Array.isArray(rawSupported)
                ? new Set(rawSupported.filter((t): t is string => typeof t === 'string'))
                : undefined;
        const initialType = params?.type || this.pickProblemType(level, supportedTypes, params?.max);

        // 3. Apply AI Director Tuning (Adaptive Logic)
        const effectiveConfig = Director.tuneConfig(params || {}, profile);
        const finalType = effectiveConfig.type || initialType;

        // 4. Select Factory & Generate
        const factory = this.getFactoryForType(finalType);

        // 5. Anti-repeat: regenerate if signature matches excludeSignatures
        const excludeSignatures: string[] = params?.excludeSignatures || [];
        let problem: Problem;
        let attempts = 0;
        const maxAttempts = 5;

        do {
            problem = factory.generate(level, finalType, effectiveConfig);
            attempts++;
        } while (excludeSignatures.length > 0 && attempts < maxAttempts && this.signatureMatches(problem, excludeSignatures));

        return problem;
    }

    private signatureMatches(problem: Problem, signatures: string[]): boolean {
        const sig = this.problemSignature(problem);
        return signatures.includes(sig);
    }

    private problemSignature(p: Problem): string {
        if (p.type === 'arithmetic') {
            return `${p.type}:${p.num1}:${p.operator}:${p.num2}:${p.answer}`;
        }
        if (p.type === 'compare') {
            return `${p.type}:${p.num1}:${p.num2}`;
        }
        if (p.type === 'series') {
            return `${p.type}:${p.sequence.join(',')}:${p.answer}`;
        }
        if (p.type === 'word') {
            return `${p.type}:${p.questionKey}:${p.params?.n1}:${p.params?.n2}:${p.answer}`;
        }
        if (p.type === 'sensory') {
            return `${p.type}:${p.target}`;
        }
        // Fallback for any future problem types
        return `${(p as Problem).type}:${(p as Problem).id}`;
    }

    private getFactoryForType(type: string): IProblemFactory {
        if (type.startsWith('series')) return this.factories.series;
        if (type.startsWith('word')) return this.factories.word;
        if (type.includes('missing')) return this.factories.algebraic;
        // W1.6c: every compar* type -> ComparisonFactory: 'compare', 'comparison',
        // 'comparison_simple', 'comparison_complex' (live node n5_3).
        if (type.startsWith('compar')) return this.factories.comparison;
        return this.factories.arithmetic;
    }

    evaluate(problem: Problem, answer: string | number): GameFeedback {
        const isCorrect = this.checkAnswer(problem, answer);

        return {
            isCorrect,
            correctAnswer: problem.answer,
            xpGained: 0, // Deprecated, preserved for interface compat until full cleanup
            message: isCorrect ? 'feedback.correct' : 'feedback.defaultError'
        };
    }

    private checkAnswer(problem: Problem, answer: string | number): boolean {
        return problem.answer.toString() === answer.toString();
    }

    // Level Progression now imported from worldConfig (LEVEL_PROGRESSION)
    // Kept as private accessor for backward compat within this class.

    // BUBBLE_SUPPORTED_TYPES now imported from worldConfig
    static readonly BUBBLE_SUPPORTED_TYPES: ReadonlySet<string> = BUBBLE_SUPPORTED_TYPES;

    /** Types that always produce 3-digit operands — never offered to small-max nodes. */
    private static readonly THREE_DIGIT_TYPES: ReadonlySet<string> = new Set(['addition_carry', 'sub_borrow', 'sub_zero']);

    private pickProblemType(level: number, supportedTypes?: ReadonlySet<string>, maxLimit?: number): string {
        // Start with base types available at Level 0/1
        const availableTypes: string[] = ['addition_simple'];

        // Accumulate types from all levels up to the current one
        for (let l = 1; l <= level; l++) {
            const newTypes = LEVEL_PROGRESSION[l];
            if (newTypes) {
                availableTypes.push(...newTypes);
            }
        }

        // Filter to supported types if a whitelist is provided (e.g. bubble game)
        const filtered = supportedTypes
            ? availableTypes.filter(t => supportedTypes.has(t))
            : availableTypes;

        // Empty intersection: stay inside the whitelist, never re-admit excluded types.
        const basePool = filtered.length > 0
            ? filtered
            : supportedTypes
                ? (supportedTypes.size > 0 ? Array.from(supportedTypes) : ['addition_simple'])
                : availableTypes;

        // max: 10/20 nodes (ages 6-7) must never get 3-digit problems
        const sized = maxLimit !== undefined && maxLimit < 100
            ? basePool.filter(t => !MathModule.THREE_DIGIT_TYPES.has(t))
            : basePool;
        const pool = sized.length > 0 ? sized : ['addition_simple'];
        return pool[Math.floor(Math.random() * pool.length)];
    }
}
