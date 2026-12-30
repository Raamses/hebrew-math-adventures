// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import type { LearningNode } from '../../../types/learningPath';
import type { UserProfile } from '../../../types/user';
import { CURRICULUM } from '../../../data/learningPath';
import { SagaMap } from '../SagaMap';
import { buildUnitTrailPath, NODE_STEP_PX } from '../SagaTrailSvg';
import { TreasureShop } from '../../shop/TreasureShop';

const UNLOCKED_NODE_ID = 'n1_1';
const LOCKED_NODE_ID = 'n1_2';

const testProfile = {
    id: 'test-profile',
    name: 'Test',
    age: 8,
    avatarId: 'avatar_1',
    mascotId: 'owl',
    themeId: 'default',
    createdAt: 0,
    lastPlayedAt: 0,
    settings: { musicVolume: 0.5, sfxVolume: 0.5, isMuted: false },
    streak: 0,
    coins: 60,
    gems: 0,
    ownedItems: ['mascot_fox'],
    equippedItems: {},
} satisfies UserProfile;

const profileState: { profile: UserProfile } = {
    profile: testProfile,
};

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, fallback?: string) => fallback ?? key,
        i18n: {
            language: 'he',
            dir: () => 'rtl',
            changeLanguage: vi.fn(),
        },
    }),
}));

const progressState: { unlocked: string[]; stars: Record<string, number> } = {
    unlocked: [UNLOCKED_NODE_ID],
    stars: {},
};

vi.mock('../../../context/ProgressContext', () => ({
    useProgress: () => ({
        isNodeLocked: (nodeId: string) => !progressState.unlocked.includes(nodeId),
        getStars: (nodeId: string) => progressState.stars[nodeId] ?? 0,
    }),
}));

vi.mock('../../../context/ProfileContext', () => ({
    useProfile: () => ({
        profile: profileState.profile,
        buyItem: vi.fn(() => true),
        equipItem: vi.fn(),
    }),
}));

vi.mock('../../../context/QuestContext', () => ({
    useQuest: () => ({
        todayChallenge: { mode: 'addition', target: 5 },
    }),
}));

vi.mock('../../../hooks/useAnalytics', () => ({
    useAnalytics: () => ({ logEvent: vi.fn() }),
}));

vi.mock('../../quests/QuestPanel', () => ({ QuestPanel: () => null }));
vi.mock('../../badges/BadgeCollection', () => ({ BadgeCollection: () => null }));
vi.mock('../../pet/PetAvatar', () => ({
    PetAvatar: ({ className }: { className?: string }) => <span data-testid="pet-avatar-spy" className={className} />,
}));
vi.mock('../../../features/giftedPrep/components/PrepTile', () => ({ PrepTile: () => null }));

class IntersectionObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
        return [];
    }
}

const renderMap = () => {
    const onNodeSelect = vi.fn<(node: LearningNode) => void>();
    render(
        <SagaMap
            onNodeSelect={onNodeSelect}
            onLogout={vi.fn()}
            onArcadeMode={vi.fn()}
            onOpenPet={vi.fn()}
        />
    );
    return { onNodeSelect };
};

describe('SagaMap keyboard accessibility (W1.4)', () => {
    beforeEach(() => {
        vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('exposes an unlocked node as an enabled, focusable button', () => {
        renderMap();
        const node = screen.getByTestId(`saga-node-${UNLOCKED_NODE_ID}`);
        expect(node.getAttribute('role')).toBe('button');
        expect(node.getAttribute('tabindex')).toBe('0');
        expect(node.getAttribute('aria-disabled')).toBe('false');
    });

    it('activates an unlocked node with Enter and Space', () => {
        const { onNodeSelect } = renderMap();
        const node = screen.getByTestId(`saga-node-${UNLOCKED_NODE_ID}`);

        fireEvent.keyDown(node, { key: 'Enter' });
        fireEvent.keyDown(node, { key: ' ' });

        expect(onNodeSelect).toHaveBeenCalledTimes(2);
    });

    it('does not select a locked node, and shakes it briefly instead', () => {
        vi.useFakeTimers();
        const { onNodeSelect } = renderMap();
        const node = screen.getByTestId(`saga-node-${LOCKED_NODE_ID}`);
        expect(node.getAttribute('aria-disabled')).toBe('true');
        // The mock t() returns the key when no fallback is passed, so this proves
        // SagaMap uses the localized saga.locked key with no hardcoded fallback.
        expect(node.getAttribute('aria-label')).toContain('saga.locked');
        expect(node.getAttribute('data-shaking')).toBeNull();

        fireEvent.click(node);
        expect(node.getAttribute('data-shaking')).toBe('true');

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(node.getAttribute('data-shaking')).toBeNull();

        fireEvent.keyDown(node, { key: 'Enter' });
        expect(node.getAttribute('data-shaking')).toBe('true');

        act(() => {
            vi.advanceTimersByTime(500);
        });
        expect(node.getAttribute('data-shaking')).toBeNull();
        expect(onNodeSelect).not.toHaveBeenCalled();
    });
});

const makeNode = (id: string, x: number): LearningNode => ({
    id,
    unitId: 'unit_1',
    title: id,
    description: '',
    type: 'LESSON',
    position: { x, y: 0 },
});

describe('buildUnitTrailPath (W2.2)', () => {
    it('returns an empty path for fewer than two nodes', () => {
        expect(buildUnitTrailPath([])).toBe('');
        expect(buildUnitTrailPath([makeNode('a', 50)])).toBe('');
    });

    it('builds a cubic Bezier path through every node centre', () => {
        const d = buildUnitTrailPath([makeNode('a', 50), makeNode('b', 30), makeNode('c', 70)]);
        const y0 = NODE_STEP_PX * 0.5;
        const y1 = NODE_STEP_PX * 1.5;
        const y2 = NODE_STEP_PX * 2.5;
        expect(d).toBe(
            `M 50 ${y0} C 50 ${(y0 + y1) / 2} 30 ${(y0 + y1) / 2} 30 ${y1}` +
            ` C 30 ${(y1 + y2) / 2} 70 ${(y1 + y2) / 2} 70 ${y2}`
        );
        expect(d).toMatch(/^M [\d.]+ [\d.]+( C [\d.]+ [\d.]+ [\d.]+ [\d.]+ [\d.]+ [\d.]+){2}$/);
    });
});

describe('SagaMap trail, scenery and "you are here" marker (W2.2)', () => {
    beforeEach(() => {
        vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
        progressState.unlocked = [UNLOCKED_NODE_ID];
        progressState.stars = {};
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        progressState.unlocked = [UNLOCKED_NODE_ID];
        progressState.stars = {};
    });

    it('renders a trail svg, path and scenery for every curriculum unit', () => {
        renderMap();
        expect(screen.getAllByTestId('saga-trail-svg')).toHaveLength(CURRICULUM.length);
        expect(screen.getAllByTestId('saga-trail-path')).toHaveLength(CURRICULUM.length);
        const scenery = screen.getAllByTestId('saga-world-scenery');
        expect(scenery).toHaveLength(CURRICULUM.length);
        for (const el of scenery) {
            expect(el.getAttribute('aria-hidden')).toBe('true');
        }
    });

    it('anchors the mascot marker inside the first unlocked, uncompleted node', () => {
        renderMap();
        const marker = screen.getByTestId('saga-you-are-here');
        expect(screen.getByTestId(`saga-node-${UNLOCKED_NODE_ID}`).contains(marker)).toBe(true);
        const mascot = within(marker).getByTestId('mascot-container');
        expect(mascot.getAttribute('data-character')).toBe('owl');
        expect(mascot.getAttribute('data-emotion')).toBe('happy');
        for (const cls of ['w-12!', 'h-12!', 'md:w-14!', 'md:h-14!']) {
            expect(mascot.classList.contains(cls)).toBe(true);
        }
    });

    it('passes Tailwind v4 text-lg! suffix to the pet badge inside pet-button', () => {
        const previousProfile = profileState.profile;
        profileState.profile = {
            ...previousProfile,
            pet: { species: 'owl', name: 'Buddy', happiness: 60, unlockedTricks: [], lastFedDate: null },
        };
        try {
            renderMap();
            const petAvatar = within(screen.getByTestId('pet-button')).getByTestId('pet-avatar-spy');
            expect(petAvatar.classList.contains('text-lg!')).toBe(true);
            expect(petAvatar.classList.contains('!text-lg')).toBe(false);
        } finally {
            profileState.profile = previousProfile;
        }
    });

    it('moves the marker to the next node once the current one has stars', () => {
        progressState.unlocked = ['n1_1', 'n1_2'];
        progressState.stars = { n1_1: 1 };
        renderMap();
        const markers = screen.getAllByTestId('saga-you-are-here');
        expect(markers).toHaveLength(1);
        expect(screen.getByTestId('saga-node-n1_2').contains(markers[0])).toBe(true);
        expect(screen.getByTestId('saga-node-n1_1').contains(markers[0])).toBe(false);
    });

    it('places the marker on the physical left (start-full) in RTL for right-edge nodes', () => {
        // n1_3b sits at physical x=80% (near right edge) -> in RTL start-full pushes physically left
        progressState.unlocked = ['n1_3b'];
        renderMap();
        const rightMarker = screen.getByTestId('saga-you-are-here');
        expect(rightMarker.className).toContain('start-full ms-2');
        expect(rightMarker.getAttribute('aria-label')).toBeNull();
    });

    it('places the marker on the physical right (end-full) in RTL for left-edge nodes', () => {
        // n1_3a sits at physical x=25% (near left edge) -> in RTL end-full pushes physically right
        progressState.unlocked = ['n1_3a'];
        renderMap();
        const leftMarker = screen.getByTestId('saga-you-are-here');
        expect(leftMarker.className).toContain('end-full me-2');
    });
});

describe('TreasureShop touch targets (W1.4)', () => {
    it('renders Buy and Equip buttons with a 44px minimum height', () => {
        render(<TreasureShop open={true} onClose={vi.fn()} />);

        const equipButton = screen.getByText('shop.equip').closest('button');
        expect(equipButton).not.toBeNull();
        expect(equipButton?.className).toContain('min-h-[44px]');

        const buyButtons = screen
            .getAllByRole('button')
            .filter((button) => (button.textContent ?? '').trim().startsWith('🪙'));
        expect(buyButtons.length).toBeGreaterThan(0);
        for (const button of buyButtons) {
            expect(button.className).toContain('min-h-[44px]');
        }
    });
});
