/**
 * Who the voice belongs to right now: the companion's pet (default) or the guest pet, while the
 * guest reads its own answer. There is one player (`streamingTts`, `audioPlayer`); its sentences
 * and mouth frames go to the window of whoever speaks, so the other figure keeps its mouth shut.
 */
let guestSpeaks = false;

export const voiceIsGuests = () => guestSpeaks;

export function setVoiceToGuest(on: boolean) {
  guestSpeaks = on;
}
