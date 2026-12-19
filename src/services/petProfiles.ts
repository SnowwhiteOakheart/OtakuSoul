import type { PetPrefs } from './desktopPet';

/**
 * Ready-made mixes of the pet's many switches. A profile only sets the switches named here;
 * size, sounds, weather, nudging windows, battery, night and the like stay the user's own. Which
 * one is active is read from the switches, so a change in the pet's menu shows at once.
 */
export type PetProfile = 'quiet' | 'lively' | 'chatty';
export const PET_PROFILES: PetProfile[] = ['quiet', 'lively', 'chatty'];

const LIVELY = {
  idleActions: true,
  liveliness: 'lively',
  physics: true,
  rideWindows: true,
  chatBubbles: true,
  needs: true,
  knocks: true,
  innerLife: true,
  thoughts: true,
  company: true,
  chasePointer: true,
  traces: true,
  speakRemarks: true,
  // These ask the model.
  eventRemarks: false,
  commentPrograms: false,
  knockMemories: false,
} satisfies Partial<PetPrefs>;

export const PROFILE_PREFS: Record<PetProfile, Partial<PetPrefs>> = {
  quiet: {
    idleActions: true,
    liveliness: 'calm',
    rideWindows: false,
    needs: false,
    knocks: false,
    thoughts: false,
    chasePointer: false,
    traces: false,
    speakRemarks: false,
    eventRemarks: false,
    commentPrograms: false,
    knockMemories: false,
  },
  lively: LIVELY,
  chatty: { ...LIVELY, eventRemarks: true, commentPrograms: true, knockMemories: true },
};

/** The profile these switches amount to; `null` for a mix of one's own. */
export function profileOf(prefs: PetPrefs): PetProfile | null {
  return (
    PET_PROFILES.find((profile) =>
      Object.entries(PROFILE_PREFS[profile]).every(([key, value]) => prefs[key as keyof PetPrefs] === value),
    ) ?? null
  );
}
