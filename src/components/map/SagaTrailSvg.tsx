import type { LearningNode } from '../../types/learningPath';

/** Vertical distance between node centres. Shared by the trail path and node placement in SagaMap. */
export const NODE_STEP_PX = 150;

interface SagaTrailSvgProps {
    readonly unitId: string;
    readonly nodes: readonly LearningNode[];
}

const SCENERY: Readonly<Record<string, readonly string[]>> = {
    unit_1: ['🐚', '🌊', '☀️'],
    unit_2: ['🌲', '🍄', '🍃'],
    unit_3: ['⛰️', '☁️', '🦅'],
    unit_4: ['🌵', '🏜️', '✨'],
    unit_5: ['🪐', '⭐', '🚀'],
};
const FALLBACK_SCENERY: readonly string[] = ['✨'];

/** Builds a smooth vertical-tangent cubic Bezier path through all nodes (viewBox x is 0-100). */
export function buildUnitTrailPath(nodes: readonly LearningNode[]): string {
    if (nodes.length < 2) return '';
    const point = (node: LearningNode, i: number) => ({ x: node.position.x, y: NODE_STEP_PX * (i + 0.5) });
    const start = point(nodes[0], 0);
    let d = `M ${start.x} ${start.y}`;
    for (let i = 1; i < nodes.length; i++) {
        const p0 = point(nodes[i - 1], i - 1);
        const p1 = point(nodes[i], i);
        const midY = (p0.y + p1.y) / 2;
        d += ` C ${p0.x} ${midY} ${p1.x} ${midY} ${p1.x} ${p1.y}`;
    }
    return d;
}

export function SagaTrailSvg({ unitId, nodes }: SagaTrailSvgProps) {
    const height = nodes.length * NODE_STEP_PX + 100;
    const d = buildUnitTrailPath(nodes);
    const icons = Object.prototype.hasOwnProperty.call(SCENERY, unitId) ? SCENERY[unitId] : FALLBACK_SCENERY;
    // Alternate sides, spread down the unit, so the accents sit softly beside the trail.
    const spots = ['top-[8%] start-3', 'top-[38%] end-3', 'top-[68%] start-4'];

    return (
        <>
            <div data-testid="saga-world-scenery" aria-hidden="true" className="absolute inset-0 pointer-events-none">
                {icons.map((icon, i) => (
                    <span
                        key={`${unitId}-${icon}`}
                        className={`absolute select-none text-3xl ${i % 2 === 0 ? 'opacity-30' : 'opacity-25'} ${spots[i % spots.length]}`}
                    >
                        {icon}
                    </span>
                ))}
            </div>
            <svg
                aria-hidden="true"
                data-testid="saga-trail-svg"
                viewBox={`0 0 100 ${height}`}
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
            >
                {d && (
                    <path
                        data-testid="saga-trail-path"
                        d={d}
                        fill="none"
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeDasharray="10 10"
                        vectorEffect="non-scaling-stroke"
                        className={unitId === 'unit_5' ? 'stroke-slate-400/50' : 'stroke-slate-400/60'}
                    />
                )}
            </svg>
        </>
    );
}
