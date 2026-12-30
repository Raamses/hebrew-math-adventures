import { useProfile } from '../context/ProfileContext';
import { isYoungLearner } from '../lib/progression';
import type { UserProfile } from '../types/user';

function useOptionalProfile(): UserProfile | null {
    try {
        return useProfile().profile;
    } catch {
        return null;
    }
}

/** True when the active profile is in the young-learner band (age <= 6). Safe outside ProfileProvider. */
export function useOptionalYoungLearner(): boolean {
    return isYoungLearner(useOptionalProfile());
}
