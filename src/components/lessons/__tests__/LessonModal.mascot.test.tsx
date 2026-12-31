// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { getLessonForNode } from '../../../lessons';
import { LessonModal } from '../LessonModal';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../hooks/useAnalytics', () => ({
    useAnalytics: () => ({ logEvent: vi.fn() }),
}));

vi.mock('../InteractiveStoryScene', () => ({
    InteractiveStoryScene: () => <div data-testid="story-scene" />,
}));

vi.mock('../../mascot/SpeechBubble', () => ({
    SpeechBubble: () => <div data-testid="speech-bubble" />,
}));

describe('W2-polish-2 LessonModal mascot v4 suffix', () => {
    it('passes Tailwind v4 max-md:w-14! and max-md:h-14! to the mascot', () => {
        render(
            <LessonModal
                isOpen
                lesson={getLessonForNode('n1_2')}
                onClose={vi.fn()}
                onComplete={vi.fn()}
                nodeId="n1_2"
            />
        );
        const mascot = within(screen.getByTestId('lesson-mascot')).getByTestId('mascot-container');
        expect(mascot.classList.contains('max-md:w-14!')).toBe(true);
        expect(mascot.classList.contains('max-md:h-14!')).toBe(true);
        expect(mascot.classList.contains('max-md:!w-14')).toBe(false);
        expect(mascot.classList.contains('max-md:!h-14')).toBe(false);
    });
});
