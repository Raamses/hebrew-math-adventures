import React, { useRef, useEffect } from "react";
import { cn } from "../../lib/utils";
import { useProfile } from "../../context/ProfileContext";

/** W2.8b: age <= 6 gets a larger touch target. Safe outside ProfileProvider (returns false). */
function useOptionalYoungLearner(): boolean {
    try {
        return (useProfile().profile?.age ?? 8) <= 6;
    } catch {
        return false;
    }
}

interface NumberInputProps {
    /** Force large touch sizing on/off; defaults to the active profile's age (<= 6). */
    largeTouch?: boolean;
    value: string;
    onChange: (val: string) => void;
    disabled?: boolean;
    placeholder?: string;
    className?: string;
    autoFocus?: boolean;
    inputMode?: "numeric" | "text" | "tel" | "search" | "email" | "url" | "decimal" | "none";
    "aria-label"?: string;
    maxLength?: number;
    onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

// ⚡ Bolt: Wrapped in React.memo to prevent unnecessary re-renders when parent states
// (like `answer` in MathCard/ArithmeticView/SeriesView) change, reducing React reconciliation.
export const NumberInput = React.memo(function NumberInput({
    value,
    onChange,
    disabled = false,
    placeholder = "?",
    className,
    autoFocus = false,
    inputMode = "numeric",
    "aria-label": ariaLabel = "Enter number",
    maxLength = 10,
    onKeyDown,
    largeTouch
}: NumberInputProps) {
    const isYoungLearner = useOptionalYoungLearner();
    const isLarge = largeTouch ?? isYoungLearner;
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (autoFocus && !disabled) {
            // Small timeout to ensure the element is in the DOM and ready
            // especially during rapid transitions or animations
            const timer = setTimeout(() => {
                inputRef.current?.focus();
            }, 50);
            return () => clearTimeout(timer);
        }
    }, [autoFocus, disabled]);

    return (
        <input
            ref={inputRef}
            data-testid="math-input"
            data-large-touch={isLarge ? "true" : undefined}
            type="text"
            inputMode={inputMode}
            pattern="[0-9]*"
            value={value}
            onChange={(e) => {
                const val = e.target.value.replace(/[^0-9]/g, "");
                onChange(val.slice(0, maxLength));
            }}
            onKeyDown={onKeyDown}
            disabled={disabled}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className={cn(
                isLarge ? "w-24 h-24 sm:w-28 sm:h-28 text-3xl" : "w-16 h-16 sm:w-24 sm:h-24",
                "text-center font-bold text-indigo-600 bg-indigo-50",
                "rounded-2xl border-4 border-indigo-300",
                "focus:border-primary focus:ring-4 focus:ring-primary/20 outline-none transition-all",
                disabled && "opacity-50 cursor-not-allowed",
                className
            )}
        />
    );
});
