import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from '../../../i18n';
import he from '../../../i18n/locales/he.json';
import en from '../../../i18n/locales/en.json';
import { ProfileProvider } from '../../../context/ProfileContext';
import { STORAGE_KEYS } from '../../../lib/worldConfig';
import type { UserProfile } from '../../../types/user';
import { ProfileSelector } from '../ProfileSelector';

vi.mock('../../mascot/Mascot', () => ({ Mascot: () => null }));
vi.mock('../../mascot/SpeechBubble', () => ({ SpeechBubble: () => null }));
vi.mock('../../ProfileSetup', () => ({ ProfileSetup: () => null }));

const SAMPLE_CHILD = {
    id: 'p1',
    name: 'Dana',
    age: 7,
    avatarId: '🦊',
    mascotId: 'owl',
    themeId: 'default',
    createdAt: 1000,
    lastPlayedAt: 2000,
    streak: 0,
    settings: { musicVolume: 0.5, sfxVolume: 0.5, isMuted: false },
} satisfies UserProfile;

const renderWithProfiles = (profiles: readonly UserProfile[], onParentAccess = vi.fn()) => {
    localStorage.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(profiles));
    return render(
        <ProfileProvider>
            <ProfileSelector onParentAccess={onParentAccess} />
        </ProfileProvider>
    );
};

describe('ParentWelcomeCard (ProfileSelector)', () => {
    let previousLang: string;

    beforeAll(async () => {
        previousLang = i18n.language;
        await i18n.changeLanguage('he');
    });

    afterAll(async () => {
        await i18n.changeLanguage(previousLang);
    });

    beforeEach(() => {
        localStorage.clear();
    });

    it('is expanded with aria-controls and all 3 Hebrew bullets when there are no profiles', () => {
        renderWithProfiles([]);
        const toggle = screen.getByTestId('parent-welcome-toggle');
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(toggle).toHaveAttribute('aria-controls', 'parent-welcome-panel');
        const card = screen.getByTestId('parent-welcome-card');
        expect(card).toHaveAttribute('id', 'parent-welcome-panel');
        expect(card).toBeVisible();
        expect(card.querySelectorAll('li')).toHaveLength(3);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.private);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.thinkingAcademy);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.weeklySummary);
    });

    it('is collapsed when a profile already exists', () => {
        renderWithProfiles([SAMPLE_CHILD]);
        expect(screen.getByTestId('parent-welcome-toggle')).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByTestId('parent-welcome-card')).not.toBeInTheDocument();
    });

    it('toggles the card open and closed on click', () => {
        renderWithProfiles([SAMPLE_CHILD]);
        const toggle = screen.getByTestId('parent-welcome-toggle');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByTestId('parent-welcome-card')).toBeInTheDocument();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByTestId('parent-welcome-card')).not.toBeInTheDocument();
    });

    it('calls onParentAccess once when "open parent zone" is clicked', () => {
        const onParentAccess = vi.fn();
        renderWithProfiles([], onParentAccess);
        fireEvent.click(screen.getByTestId('parent-welcome-open-zone'));
        expect(onParentAccess).toHaveBeenCalledTimes(1);
    });

    it('contains no banned words in he/en copy', () => {
        const text = [
            ...Object.values(he.onboarding.parentWelcome),
            ...Object.values(en.onboarding.parentWelcome),
        ].join('\n');
        expect(text).not.toContain('מבחן');
        expect(text).not.toContain('מחוננ');
        expect(text).not.toMatch(/\bexam\b/i);
        expect(text).not.toMatch(/\bgifted\b/i);
    });
});
