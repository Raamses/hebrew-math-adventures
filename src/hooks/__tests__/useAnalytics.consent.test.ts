// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderHook, render, screen, fireEvent } from '@testing-library/react';
import type { Analytics } from 'firebase/analytics';
import type { FirebaseApp } from 'firebase/app';
import type { UserProfile } from '@/types/user';

const m = vi.hoisted(() => ({
    firebaseLogEvent: vi.fn(),
    getAnalytics: vi.fn(),
    setCollection: vi.fn(),
    isSupported: vi.fn(async () => true),
    initializeApp: vi.fn(),
    getAnalyticsInstance: vi.fn(),
    syncAnalyticsCollection: vi.fn(),
    instance: { app: { name: 'test' } } as unknown as Analytics,
    app: { name: 'test' } as unknown as FirebaseApp,
    profile: {
        id: 'p1',
        name: 'נועה',
        age: 7,
        avatarId: '🦊',
        mascotId: 'fox',
        streak: 2,
    } as unknown as UserProfile,
}));

vi.mock('firebase/analytics', () => ({
    logEvent: m.firebaseLogEvent,
    getAnalytics: m.getAnalytics,
    setAnalyticsCollectionEnabled: m.setCollection,
    isSupported: m.isSupported,
}));

vi.mock('firebase/app', () => ({
    initializeApp: m.initializeApp,
    getApps: () => [],
}));

// Keep the real ANALYTICS_CONSENT_KEY / hasAnalyticsConsent; stub only the GA4 lifecycle.
vi.mock('@/lib/firebase', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/lib/firebase')>()),
    getAnalyticsInstance: m.getAnalyticsInstance,
    syncAnalyticsCollection: m.syncAnalyticsCollection,
}));

vi.mock('@/context/ProfileContext', () => ({
    useProfile: () => ({ allProfiles: [m.profile], deleteProfile: vi.fn(), updateProfile: vi.fn() }),
}));
vi.mock('@/features/giftedPrep/components/PrepToggle', () => ({ PrepToggle: () => null }));
vi.mock('@/features/giftedPrep/components/PrepParentProgress', () => ({ PrepParentProgress: () => null }));
vi.mock('@/components/parent/EditProfileModal', () => ({ EditProfileModal: () => null }));

import {
    ANALYTICS_CONSENT_KEY,
    hasAnalyticsConsent,
    setAnalyticsConsent,
    useAnalytics,
} from '../useAnalytics';
import { ProfileManager } from '@/components/parent/ProfileManager';

function getLogEvent() {
    const { result } = renderHook(() => useAnalytics());
    return result.current.logEvent;
}

beforeEach(() => {
    localStorage.clear();
    m.firebaseLogEvent.mockReset();
    m.getAnalytics.mockReset().mockReturnValue(m.instance);
    m.setCollection.mockReset();
    m.initializeApp.mockReset().mockReturnValue(m.app);
    m.getAnalyticsInstance.mockReset().mockResolvedValue(m.instance);
    m.syncAnalyticsCollection.mockReset();
});

describe('useAnalytics — parent consent gate (opt-in only)', () => {
    it('defaults to no consent and logs nothing when the key is unset', async () => {
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBeNull();
        expect(hasAnalyticsConsent()).toBe(false);

        await getLogEvent()('app_open');

        expect(m.getAnalyticsInstance).not.toHaveBeenCalled();
        expect(m.firebaseLogEvent).not.toHaveBeenCalled();
    });

    it('logs nothing when consent is explicitly "false"', async () => {
        localStorage.setItem(ANALYTICS_CONSENT_KEY, 'false');
        expect(hasAnalyticsConsent()).toBe(false);

        await getLogEvent()('node_start');

        expect(m.getAnalyticsInstance).not.toHaveBeenCalled();
        expect(m.firebaseLogEvent).not.toHaveBeenCalled();
    });

    it('logs events once the parent grants consent', async () => {
        setAnalyticsConsent(true);
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe('true');
        expect(hasAnalyticsConsent()).toBe(true);
        expect(m.syncAnalyticsCollection).toHaveBeenCalledWith(true);

        await getLogEvent()('app_open', { page_title: 'Test' });

        expect(m.firebaseLogEvent).toHaveBeenCalledTimes(1);
        expect(m.firebaseLogEvent).toHaveBeenCalledWith(m.instance, 'app_open', { page_title: 'Test' });
    });

    it('stops logging immediately after consent is revoked', async () => {
        setAnalyticsConsent(true);
        const logEvent = getLogEvent();
        await logEvent('app_open');
        expect(m.firebaseLogEvent).toHaveBeenCalledTimes(1);

        setAnalyticsConsent(false);
        expect(hasAnalyticsConsent()).toBe(false);
        expect(m.syncAnalyticsCollection).toHaveBeenLastCalledWith(false);

        await logEvent('node_start');
        await logEvent('question_answered', { is_correct: true });

        expect(m.firebaseLogEvent).toHaveBeenCalledTimes(1);
    });
});

describe('firebase.ts — GA4 is never initialized before consent', () => {
    const loadRealFirebase = () => vi.importActual<typeof import('@/lib/firebase')>('@/lib/firebase');

    beforeEach(() => {
        vi.resetModules();
        vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-api-key');
        vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('does not call getAnalytics at import when consent is unset', async () => {
        const fb = await loadRealFirebase();
        expect(await fb.analyticsReady).toBeUndefined();
        expect(await fb.getAnalyticsInstance()).toBeUndefined();
        expect(m.getAnalytics).not.toHaveBeenCalled();
        expect(m.setCollection).not.toHaveBeenCalled();
    });

    it('initializes GA4 once after consent and syncs collection on revoke', async () => {
        const fb = await loadRealFirebase();
        expect(m.getAnalytics).not.toHaveBeenCalled();

        localStorage.setItem(fb.ANALYTICS_CONSENT_KEY, 'true');
        const [a, b] = await Promise.all([fb.getAnalyticsInstance(), fb.getAnalyticsInstance()]);

        expect(a).toBe(m.instance);
        expect(b).toBe(m.instance);
        expect(m.getAnalytics).toHaveBeenCalledTimes(1);
        expect(m.getAnalytics).toHaveBeenCalledWith(m.app);
        expect(m.setCollection).toHaveBeenCalledWith(m.instance, true);

        fb.syncAnalyticsCollection(false);
        expect(m.setCollection).toHaveBeenLastCalledWith(m.instance, false);
    });
});

describe('ProfileManager — parent privacy toggle', () => {
    it('starts off and persists opt-in / opt-out to localStorage', () => {
        render(createElement(ProfileManager));
        const toggle = screen.getByTestId('analytics-consent-toggle');
        expect(toggle).toHaveAttribute('aria-checked', 'false');

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-checked', 'true');
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe('true');
        expect(m.syncAnalyticsCollection).toHaveBeenLastCalledWith(true);

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-checked', 'false');
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe('false');
        expect(m.syncAnalyticsCollection).toHaveBeenLastCalledWith(false);
    });
});
