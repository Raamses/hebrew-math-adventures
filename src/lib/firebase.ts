import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, setAnalyticsCollectionEnabled, type Analytics, isSupported } from 'firebase/analytics';

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// ================================================================
//  Parent Analytics Consent (opt-in only — default OFF)
// ================================================================

export const ANALYTICS_CONSENT_KEY = 'hma_analytics_consent';

/** True only when a parent explicitly opted in. Fails closed (false) on any storage error. */
export function hasAnalyticsConsent(): boolean {
    try {
        return localStorage.getItem(ANALYTICS_CONSENT_KEY) === 'true';
    } catch {
        return false;
    }
}

let app: FirebaseApp | undefined;
let analytics: Analytics | undefined;
let analyticsInit: Promise<Analytics | undefined> | undefined;

const initFirebaseApp = (): FirebaseApp | undefined => {
    if (app) return app;

    const existing = getApps();
    if (existing.length > 0) {
        app = existing[0];
        return app;
    }

    // Check if config is valid (at least apiKey and projectId are present)
    if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
        console.warn('Firebase Analytics: Missing configuration. Analytics will be disabled.');
        return undefined;
    }

    app = initializeApp(firebaseConfig);
    return app;
};

/**
 * Lazily initialize GA4 — ONLY after parent consent. `getAnalytics()` starts automatic
 * collection (page_view, first_visit, session_start, user_engagement), so it must never
 * run before opt-in. Concurrent callers share one in-flight init.
 */
export function getAnalyticsInstance(): Promise<Analytics | undefined> {
    if (!hasAnalyticsConsent()) return Promise.resolve(undefined);
    if (analytics) return Promise.resolve(analytics);

    if (!analyticsInit) {
        analyticsInit = (async (): Promise<Analytics | undefined> => {
            try {
                const firebaseApp = initFirebaseApp();
                if (!firebaseApp) return undefined;

                // Analytics is only supported in browser environments
                const supported = await isSupported();
                if (!supported) {
                    console.log('Firebase Analytics not supported in this environment');
                    return undefined;
                }

                // Consent may have been revoked while awaiting isSupported()
                if (!hasAnalyticsConsent()) return undefined;

                const instance = getAnalytics(firebaseApp);
                setAnalyticsCollectionEnabled(instance, true);
                analytics = instance;
                console.log('Firebase Analytics initialized');
                return instance;
            } catch (error) {
                console.error('Firebase initialization failed:', error);
                return undefined;
            }
        })();
        // Allow a later retry (e.g. consent re-granted) if this attempt produced no instance
        void analyticsInit.then((instance) => {
            if (!instance) analyticsInit = undefined;
        });
    }

    return analyticsInit;
}

/** Apply a consent change to GA4 collection (call on every toggle). */
export function syncAnalyticsCollection(enabled: boolean): void {
    if (analytics) {
        try {
            setAnalyticsCollectionEnabled(analytics, enabled);
        } catch (error) {
            console.warn('Failed to update analytics collection state:', error);
        }
        return;
    }
    if (enabled) void getAnalyticsInstance();
}

// Backward-compatible readiness promise — never touches GA4 without consent at load
const analyticsReady: Promise<Analytics | undefined> = hasAnalyticsConsent()
    ? getAnalyticsInstance()
    : Promise.resolve(undefined);

export { app, analytics, analyticsReady };
