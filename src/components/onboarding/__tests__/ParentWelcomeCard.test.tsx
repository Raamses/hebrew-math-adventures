import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from '../../../i18n';
import he from '../../../i18n/locales/he.json';
import en from '../../../i18n/locales/en.json';
import type { useProfile } from '../../../context/ProfileContext';
import { ProfileSelector } from '../ProfileSelector';

type Profiles = ReturnType<typeof useProfile>['allProfiles'];

const holder = vi.hoisted(() => ({ profiles: [] as unknown[] }));

vi.mock('../../../context/ProfileContext', () => ({
    useProfile: () => ({ allProfiles: holder.profiles, switchProfile: vi.fn() }),
}));
vi.mock('../../mascot/Mascot', () => ({ Mascot: () => null }));
vi.mock('../../mascot/SpeechBubble', () => ({ SpeechBubble: () => null }));
vi.mock('../../ProfileSetup', () => ({ ProfileSetup: () => null }));

const setProfiles = (profiles: unknown[]) => {
    holder.profiles = profiles as Profiles;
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
        setProfiles([]);
    });

    it('is expanded with all 3 Hebrew bullets when there are no profiles', () => {
        render(<ProfileSelector onParentAccess={vi.fn()} />);
        expect(screen.getByTestId('parent-welcome-toggle')).toHaveAttribute('aria-expanded', 'true');
        const card = screen.getByTestId('parent-welcome-card');
        expect(card).toBeVisible();
        expect(card.querySelectorAll('li')).toHaveLength(3);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.private);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.thinkingAcademy);
        expect(card).toHaveTextContent(he.onboarding.parentWelcome.weeklySummary);
    });

    it('is collapsed when a profile already exists', () => {
        setProfiles([{ id: 'p1', name: 'Dana', avatarId: '🦊', streak: 0 }]);
        render(<ProfileSelector onParentAccess={vi.fn()} />);
        expect(screen.getByTestId('parent-welcome-toggle')).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByTestId('parent-welcome-card')).not.toBeInTheDocument();
    });

    it('toggles the card open and closed on click', () => {
        setProfiles([{ id: 'p1', name: 'Dana', avatarId: '🦊', streak: 0 }]);
        render(<ProfileSelector onParentAccess={vi.fn()} />);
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
        render(<ProfileSelector onParentAccess={onParentAccess} />);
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
