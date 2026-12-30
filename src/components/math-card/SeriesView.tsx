import { ArrowRight } from "lucide-react";
import React from "react";
import { NumberInput } from "./NumberInput";
import { useOptionalYoungLearner } from "../../hooks/useOptionalYoungLearner";
import { cn } from "../../lib/utils";
import type { Problem } from "../../lib/gameLogic";

interface SeriesViewProps {
    problem: Problem;
    answer: string;
    setAnswer: (val: string) => void;
    isProcessing?: boolean;
    onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

export const SeriesView = React.memo(function SeriesView({
    problem,
    answer,
    setAnswer,
    isProcessing,
    onKeyDown,
}: SeriesViewProps) {
    const young = useOptionalYoungLearner();
    if (problem.type !== "series") return null;

    return (
        <div
            className="flex flex-nowrap items-center justify-start md:justify-center gap-1 sm:gap-2 w-full mb-8 px-1 sm:px-4 overflow-x-auto md:overflow-visible pb-4 md:pb-0 scrollbar-hide snap-x md:snap-none"
            dir="ltr"
        >
            {problem.sequence.map((num, idx) => (
                <React.Fragment key={idx}>
                    {idx > 0 && (
                        <ArrowRight className="text-slate-300 w-4 h-4 sm:w-8 sm:h-8 flex-shrink-0" />
                    )}
                    <div className={cn("flex-1 aspect-square min-w-0 flex items-center justify-center", young ? "max-w-[7.5rem]" : "max-w-[6rem]")}>
                        {idx === problem.missingIndex ? (
                            <NumberInput
                                value={answer}
                                onChange={setAnswer}
                                disabled={isProcessing}
                                autoFocus
                                onKeyDown={onKeyDown}
                                className={cn(
                                    "w-full h-full rounded-lg sm:rounded-2xl border-2 sm:border-4 focus:ring-2 sm:focus:ring-4 p-0 shadow-sm",
                                    young ? "text-2xl sm:text-5xl" : "text-lg sm:text-4xl"
                                )}
                            />
                        ) : (
                            <div
                                className={cn(
                                    "w-full h-full flex items-center justify-center font-bold text-slate-700 bg-white rounded-lg sm:rounded-2xl border-2 sm:border-4 border-slate-200 shadow-sm",
                                    young ? "text-2xl sm:text-5xl" : "text-lg sm:text-4xl"
                                )}
                            >
                                {num ?? '?'}
                            </div>
                        )}
                    </div>
                </React.Fragment>
            ))}
        </div>
    );
});
