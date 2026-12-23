// The app moved from kokkivihko.app to kokkivihko.ohjelma.app. Browsers store recipes per web address,
// so the old address stays usable and asks people to take their recipes along before the deadline.
import { useEffect, useState } from 'react';
import { tourActive } from './tour.js';

export const NEW_HOST = 'kokkivihko.ohjelma.app';
export const NEW_URL = `https://${NEW_HOST}/`;
const OLD_HOSTS = ['kokkivihko.app', 'www.kokkivihko.app', 'veli-mikko.github.io'];

/** The last day to move is 1 December 2027, until midnight on the user's own clock. */
export const LAST_DAY = new Date(2027, 11, 1);
const DEADLINE = new Date(2027, 11, 2).getTime();
export const MOVE_SNOOZE_DAYS = 7;

const K_READY = 'newAddressReady';
const K_SNOOZE = 'moveSnoozeUntil';
const DAY = 24 * 60 * 60 * 1000;

const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

export const isOldAddress = (host = location.hostname) => OLD_HOSTS.includes(host);
export const isNewAddress = (host = location.hostname) => host === NEW_HOST;
export const deadlinePassed = (now = Date.now()) => now >= DEADLINE;

export const moveSnoozed = (now = Date.now()) => Number(read(K_SNOOZE)) > now;
/** "Later": hides the notice for a week. */
export const snoozeMove = (now = Date.now()) => write(K_SNOOZE, String(now + MOVE_SNOOZE_DAYS * DAY));

/**
 * Nobody is sent to an address that does not work yet: the notice appears only after the new
 * address has answered once (its icon loads). The answer is remembered, so it also shows offline.
 */
function checkNewAddress() {
  if (read(K_READY) === '1') return Promise.resolve(true);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      write(K_READY, '1');
      resolve(true);
    };
    img.onerror = () => resolve(false);
    img.src = `${NEW_URL}icon.svg`;
  });
}

/** [has the new address answered?, show the notice?, hide it for a week] */
export function useMoveNotice() {
  const [ready, setReady] = useState(() => isOldAddress() && read(K_READY) === '1');
  const [snoozed, setSnoozed] = useState(() => moveSnoozed());
  useEffect(() => {
    if (!isOldAddress() || ready) return undefined;
    let alive = true;
    checkNewAddress().then((ok) => {
      // Appearing in the middle of the tour would move the highlighted parts; next opening is soon enough.
      if (alive && ok && !tourActive()) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [ready]);
  const later = () => {
    snoozeMove();
    setSnoozed(true);
  };
  return [ready, ready && !snoozed, later];
}
