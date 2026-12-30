/* Onyxx toggles, copied for the pages site from The-beast-box- main:
 * apps/beastbox-cloud/lib/companion/onyxx-toggles.mjs
 * (same code; imports ./onyxx-sensors.mjs from this same folder). */
/** Onyxx toggles: the wiring between the visible switches in the app shell
 * (Settings, panel 04) and the opt-in setters in onyxx-sensors.mjs.
 *
 * One tap flips one channel, stores the choice under beastbox.onyxx.v1,
 * and returns the new state. Loading reads the stored choice back, so a
 * reload restores what the user picked. Turning a channel off stops its
 * feed at once: the summaries go null (see onyxx-sensors.mjs) and an
 * event is announced so anything live can stop with it.
 *
 * No random-number calls, no media capture in this module. It only flips
 * and stores the choice; the camera and mic stay with the sense panels.
 */
import {getOptIn, setSightOptIn, setSoundOptIn, OPTIN_KEY} from './onyxx-sensors.mjs';

export {OPTIN_KEY};

export const SIGHT_ON_NOTE = 'Sight is on. Your camera is read on this device into brightness, colour, motion and gaze numbers only. No image is saved or sent. Turn it off any time and the feed stops at once.';
export const SOUND_ON_NOTE = 'Sound is on. Your microphone is read on this device into loudness and pitch numbers only. No audio is saved or sent. Turn it off any time and the feed stops at once.';

/** Read the stored choice on load. Both default off. */
export function loadOnyxxToggles(store) {
  return getOptIn(store);
}

/** One tap on the sight switch: flips it, stores the choice, returns the receipt. */
export function tapSightToggle(current, store) {
  return setSightOptIn(!(current && current.sight === true), store);
}

/** One tap on the sound switch: flips it, stores the choice, returns the receipt. */
export function tapSoundToggle(current, store) {
  return setSoundOptIn(!(current && current.sound === true), store);
}

/** Plain-words line shown while a channel is on; empty when it is off. */
export function onyxxNote(channel, on) {
  if (on !== true) return '';
  return channel === 'sight' ? SIGHT_ON_NOTE : SOUND_ON_NOTE;
}

/** Tell the page the opt-in changed, so a live feed can stop at once.
 * Returns true when an event went out. No window in node: no-op there. */
export function announceOnyxxOptIn(receipt) {
  try {
    const w = globalThis.window;
    if (w && typeof w.dispatchEvent === 'function') {
      w.dispatchEvent(new CustomEvent('beastbox:onyxx-optin', {detail: receipt}));
      return true;
    }
  } catch { /* no window: nothing to announce */ }
  return false;
}
