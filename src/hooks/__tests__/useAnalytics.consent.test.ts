// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Analytics } from 'firebase/analytics';

const { firebaseLogEventMock, mockInstance } = vi.hoisted(() => ({
    firebaseLogEventMock: vi.fn(),
    mockInstance: {} as Analytics,
}));

vi.mock('firebase/analytics', () => ({
    logEvent: firebaseLogEventMock,
}));

vi.mock('@/lib/firebase', () => ({
    analyticsReady: Promise.resolve(mockInstance),
}));

import {
    ANALYTICS_CONSENT_KEY,
    hasAnalyticsConsent,
    setAnalyticsConsent,
    useAnalytics,
} from '../useAnalytics';

function getLogEvent() {
    const { result } = renderHook(() => useAnalytics());
    return result.current.logEvent;
}

describe('useAnalytics — parent consent gate (opt-in only)', () => {
    beforeEach(() => {
        localStorage.clear();
        firebaseLogEventMock.mockReset();
    });

    it('defaults to no consent and logs nothing when the key is unset', async () => {
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBeNull();
        expect(hasAnalyticsConsent()).toBe(false);

        const logEvent = getLogEvent();
        await logEvent('app_open');

        expect(firebaseLogEventMock).not.toHaveBeenCalled();
    });

    it('logs nothing when consent is explicitly "false"', async () => {
        localStorage.setItem(ANALYTICS_CONSENT_KEY, 'false');
        expect(hasAnalyticsConsent()).toBe(false);

        const logEvent = getLogEvent();
        await logEvent('node_start');

        expect(firebaseLogEventMock).not.toHaveBeenCalled();
    });

    it('logs events once the parent grants consent', async () => {
        setAnalyticsConsent(true);
        expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe('true');
        expect(hasAnalyticsConsent()).toBe(true);

        const logEvent = getLogEvent();
        await logEvent('app_open', { page_title: 'Test' });

        expect(firebaseLogEventMock).toHaveBeenCalledTimes(1);
        expect(firebaseLogEventMock).toHaveBeenCalledWith(mockInstance, 'app_open', { page_title: 'Test' });
    });

    it('stops logging immediately after consent is revoked', async () => {
        setAnalyticsConsent(true);
        const logEvent = getLogEvent();
        await logEvent('app_open');
        expect(firebaseLogEventMock).toHaveBeenCalledTimes(1);

        setAnalyticsConsent(false);
        expect(hasAnalyticsConsent()).toBe(false);

        await logEvent('node_start');
        await logEvent('question_answered', { is_correct: true });

        expect(firebaseLogEventMock).toHaveBeenCalledTimes(1);
    });
});
