// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, renderHook, cleanup } from '@testing-library/react';
import type { ReactNode } from 'react';

// Every module id mocked below, so each test starts from a clean registry
const MOCKED_MODULES = [
    '@/lib/firebase',
    'firebase/analytics',
    '../context/ProfileContext',
    '../context/ProgressContext',
    '../context/QuestContext',
    '../context/ThemeContext',
    '../components/map/SagaMap',
    '../components/mascot/MascotGreeting',
    '../components/pet/PetScreen',
    '../components/GameOrchestrator',
];

const Passthrough = ({ children }: { children: ReactNode }) => <>{children}</>;

describe('App lazy routes (W1.8)', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        cleanup();
        MOCKED_MODULES.forEach((id) => vi.doUnmock(id));
        vi.resetModules();
    });

    it('resolves the lazy PetScreen through Suspense when opened from the map', async () => {
        vi.doMock('@/lib/firebase', () => ({
            ANALYTICS_CONSENT_KEY: 'hma_analytics_consent',
            hasAnalyticsConsent: () => false,
            getAnalyticsInstance: () => Promise.resolve(undefined),
            syncAnalyticsCollection: () => undefined,
            analyticsReady: Promise.resolve(undefined),
        }));
        vi.doMock('../context/ProfileContext', () => ({
            ProfileProvider: Passthrough,
            useProfile: () => ({
                profile: { id: 'p1', name: 'Test', mascotId: 'owl', streak: 0 },
                logout: vi.fn(),
            }),
        }));
        vi.doMock('../context/ProgressContext', () => ({ ProgressProvider: Passthrough }));
        vi.doMock('../context/QuestContext', () => ({ QuestProvider: Passthrough }));
        vi.doMock('../context/ThemeContext', () => ({ ThemeProvider: Passthrough }));
        vi.doMock('../components/map/SagaMap', () => ({
            SagaMap: ({ onOpenPet }: { onOpenPet: () => void }) => (
                <button type="button" onClick={() => onOpenPet()}>
                    open-pet
                </button>
            ),
        }));
        vi.doMock('../components/mascot/MascotGreeting', () => ({ MascotGreeting: () => null }));
        vi.doMock('../components/pet/PetScreen', () => ({
            PetScreen: () => <div data-testid="pet-screen-loaded" />,
        }));
        // Map view prefetches the game chunk; keep it light in tests
        vi.doMock('../components/GameOrchestrator', () => ({ GameOrchestrator: () => null }));

        const { default: App } = await import('../App');
        render(<App />);

        fireEvent.click(screen.getByRole('button', { name: 'open-pet' }));

        expect(await screen.findByTestId('pet-screen-loaded')).toBeInTheDocument();
    });

    it('logEvent resolves even when the analytics chunk fails to load', async () => {
        vi.doMock('@/lib/firebase', () => ({
            ANALYTICS_CONSENT_KEY: 'hma_analytics_consent',
            hasAnalyticsConsent: () => true,
            getAnalyticsInstance: () => Promise.resolve({}),
            syncAnalyticsCollection: () => undefined,
            analyticsReady: Promise.resolve({}),
        }));
        vi.doMock('firebase/analytics', () => {
            throw new Error('chunk load failed');
        });

        const { useAnalytics } = await import('../hooks/useAnalytics');
        const { result } = renderHook(() => useAnalytics());

        await expect(result.current.logEvent('app_open')).resolves.toBeUndefined();
    });
});
