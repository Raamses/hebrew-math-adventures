'use client';
import { useCallback, useState } from 'react';
import type { PrepMockResult } from '../types';
import { buildMock, type MockPart } from '../engine/mock';
import { buildMockB, type MockPartB } from '../engine/mockB';
import { mulberry32, newSeed } from '../engine/prng';
import { usePrepProgress } from '../context/PrepProgressContext';
import { usePrepAnalytics } from '../hooks/usePrepAnalytics';
import type { SessionAnswer } from '../hooks/usePrepSession';
import { MockSection } from './MockSection';
import { MockSectionB } from './MockSectionB';
import { MockIntro, MockResults, type PartResult } from './MockScreens';
import { MockIntroB, MockResultsB, type PartResultB } from './MockResultsB';
import { PrepSummary } from './PrepSummary';
import { StrategyCards } from './StrategyCards';

interface MockRouteProps {
    /** Which practice test: Stage A (reading + math, default) or Stage B (verbal, quant, figural). */
    readonly track?: 'stageA' | 'stageB';
    readonly onAgain: () => void;
    readonly onExit: () => void;
}

type TrackProps = Omit<MockRouteProps, 'track'>;

type Phase = { readonly name: 'intro' } | { readonly name: 'part'; readonly index: number } | { readonly name: 'done' };

/** Practice test route; each track keeps its own state and screens. */
export function MockRoute({ track = 'stageA', onAgain, onExit }: MockRouteProps) {
    return track === 'stageB'
        ? <StageBMock onAgain={onAgain} onExit={onExit} />
        : <StageAMock onAgain={onAgain} onExit={onExit} />;
}

/** Stage-A practice test: intro → timed parts in booklet order → results (saved to prep progress). */
function StageAMock({ onAgain, onExit }: TrackProps) {
    const { progress, addMock } = usePrepProgress();
    const analytics = usePrepAnalytics();
    const [parts] = useState<readonly MockPart[]>(() => buildMock(mulberry32(newSeed()), new Set(progress.seenIds)));
    const [phase, setPhase] = useState<Phase>({ name: 'intro' });
    const [results, setResults] = useState<readonly PartResult[]>([]);
    const [startedAt, setStartedAt] = useState(0);

    const start = () => {
        setStartedAt(Date.now());
        analytics.sessionStart('mock', parts.map(p => p.section).join('+'), parts.reduce((n, p) => n + p.items.length, 0));
        setPhase({ name: 'part', index: 0 });
    };

    const partDone = useCallback((answers: readonly SessionAnswer[]) => {
        if (phase.name !== 'part') return;
        const part = parts[phase.index];
        const result: PartResult = {
            section: part.section,
            correct: answers.filter(a => a.correct).length,
            total: part.items.length,
            blank: answers.filter(a => a.chosen === null).length,
        };
        const all = [...results, result];
        setResults(all);
        if (phase.index + 1 < parts.length) {
            setPhase({ name: 'part', index: phase.index + 1 });
            return;
        }
        const sections: PrepMockResult['sections'] = Object.fromEntries(
            all.map(r => [r.section, { answered: r.total - r.blank, correct: r.correct, total: r.total }]),
        );
        addMock({ at: Date.now(), sections });
        const correct = all.reduce((n, r) => n + r.correct, 0), total = all.reduce((n, r) => n + r.total, 0);
        analytics.sessionEnd('mock', all.map(r => r.section).join('+'), correct, total, Math.round((Date.now() - startedAt) / 1000));
        setPhase({ name: 'done' });
    }, [phase, parts, results, addMock, analytics, startedAt]);

    if (phase.name === 'intro') return <MockIntro parts={parts} onStart={start} onBack={onExit} />;
    if (phase.name === 'part') {
        return (
            <MockSection
                key={phase.index}
                part={parts[phase.index]}
                partIndex={phase.index}
                partCount={parts.length}
                onDone={partDone}
                onQuit={onExit}
            />
        );
    }
    const correct = results.reduce((n, r) => n + r.correct, 0), total = results.reduce((n, r) => n + r.total, 0);
    return (
        <PrepSummary correct={correct} total={total} onAgain={onAgain} onHome={onExit}>
            <MockResults results={results} />
        </PrepSummary>
    );
}

/**
 * Stage-B practice test (Stage-B ADR §3): intro → verbal → quant → figural, each with its
 * example and own timer → results. The section index only moves forward: a finished section has no way back.
 * Stored mocks keep the schema-v1 shape `{ answered, correct, total }`; time used is shown, never stored.
 * Before the very first one the strategy cards come first (ADR §8, B7b); closing or finishing them persists `strategySeen`.
 */
function StageBMock({ onAgain, onExit }: TrackProps) {
    const { progress, addMock, strategySeen, markStrategySeen } = usePrepProgress();
    const analytics = usePrepAnalytics();
    const [parts] = useState<readonly MockPartB[]>(() => buildMockB(mulberry32(newSeed()), new Set(progress.seenIds)));
    const [phase, setPhase] = useState<Phase>({ name: 'intro' });
    const [results, setResults] = useState<readonly PartResultB[]>([]);
    const [startedAt, setStartedAt] = useState(0);

    const start = () => {
        if (parts.length === 0) { onExit(); return; }
        setStartedAt(Date.now());
        analytics.sessionStart('mock', parts.map(p => p.section).join('+'), parts.reduce((n, p) => n + p.items.length, 0));
        setPhase({ name: 'part', index: 0 });
    };

    const partDoneB = useCallback((answers: readonly SessionAnswer[], usedSeconds: number) => {
        if (phase.name !== 'part') return;
        const part = parts[phase.index];
        const result: PartResultB = {
            section: part.section,
            answered: answers.filter(a => a.chosen !== null).length,
            correct: answers.filter(a => a.correct).length,
            total: part.items.length,
            usedSeconds,
        };
        const all = [...results, result];
        setResults(all);
        if (phase.index + 1 < parts.length) {
            setPhase({ name: 'part', index: phase.index + 1 });
            return;
        }
        const sections: PrepMockResult['sections'] = Object.fromEntries(
            all.map(r => [r.section, { answered: r.answered, correct: r.correct, total: r.total }]),
        );
        addMock({ at: Date.now(), sections });
        const correct = all.reduce((n, r) => n + r.correct, 0), total = all.reduce((n, r) => n + r.total, 0);
        analytics.sessionEnd('mock', all.map(r => r.section).join('+'), correct, total, Math.round((Date.now() - startedAt) / 1000));
        setPhase({ name: 'done' });
    }, [phase, parts, results, addMock, analytics, startedAt]);

    if (phase.name === 'intro' && !strategySeen) return <StrategyCards onClose={markStrategySeen} onDone={markStrategySeen} />;
    if (phase.name === 'intro') return <MockIntroB parts={parts} onStart={start} onBack={onExit} />;
    if (phase.name === 'part') {
        return (
            <MockSectionB
                key={phase.index}
                part={parts[phase.index]}
                partIndex={phase.index}
                partCount={parts.length}
                onDone={partDoneB}
                onQuit={onExit}
            />
        );
    }
    return <MockResultsB results={results} onAgain={onAgain} onHome={onExit} />;
}
