// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { LearningNode } from '../../../types/learningPath';
import type { UserProfile } from '../../../types/user';
import { SagaMap } from '../SagaMap';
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

vi.mock('../../../context/ProgressContext', () => ({
    useProgress: () => ({
        isNodeLocked: (nodeId: string) => nodeId !== UNLOCKED_NODE_ID,
        getStars: () => 0,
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
vi.mock('../../pet/PetAvatar', () => ({ PetAvatar: () => null }));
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
