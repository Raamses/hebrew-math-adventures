import { useEffect, useRef } from 'react';
import { useProfile } from '@/context/ProfileContext';
import { awardSessionCoins } from '@/components/PracticeMode';
import { usePrepT } from '../hooks/usePrepT';

function useOptionalProfileContext() {
    try {
        return useProfile();
    } catch {
        // Some tests mount Prep screens without ProfileProvider
        return null;
    }
}

/** Awards `correct` coins once per mount (only with an active profile) and shows a calm +N card. */
export function PrepCoinsReward({ correct }: { readonly correct: number }) {
    const { t } = usePrepT();
    const ctx = useOptionalProfileContext();
    const addCoins = ctx?.addCoins ?? null;
    const hasProfile = Boolean(ctx?.profile);
    const awardedRef = useRef(false);

    useEffect(() => {
        if (awardedRef.current || !addCoins || !hasProfile || correct <= 0) return;
        const awarded = awardSessionCoins(correct, addCoins);
        if (awarded > 0) {
            awardedRef.current = true;
        }
    }, [addCoins, hasProfile, correct]);

    if (correct <= 0) return null;
    return (
        <div
            data-testid="prep-summary-coins"
            className="inline-flex items-center gap-2 rounded-2xl bg-amber-50 border border-amber-200 px-5 py-2.5 text-lg font-bold text-amber-800"
        >
            <span aria-hidden="true">🪙</span>
            <bdi dir="ltr">+{correct}</bdi>
            <span>{t($ => $.shop.coins)}</span>
        </div>
    );
}
