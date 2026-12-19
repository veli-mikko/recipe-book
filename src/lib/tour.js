import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import '../tour.css';
import { tourSteps, tourText } from '../tourText.js';

let active = null;

// Starts the spotlight tour on the recipe list. driver.js (MIT licence) darkens the
// screen and highlights one part at a time. Nothing is sent anywhere.
export function startTour(lang) {
  if (active) return;
  const w = tourText[lang] ?? tourText.en;
  const steps = tourSteps(w);
  const d = driver({
    showProgress: true,
    progressText: w.progress,
    nextBtnText: w.next,
    prevBtnText: w.prev,
    doneBtnText: w.done,
    showButtons: ['next', 'previous'],
    allowClose: true,
    // A stray tap on the dark area does not end the tour; Skip and Done do.
    overlayClickBehavior: 'none',
    // The highlighted button cannot be tapped during the tour, so the tour is not left half-open.
    disableActiveInteraction: true,
    stagePadding: 6,
    stageRadius: 12,
    popoverClass: 'tour-popover',
    smoothScroll: true,
    steps: steps.map((s) => ({
      element: s.element,
      popover: { title: s.title, description: s.text, ...(s.element ? {} : { side: 'over', align: 'center' }) },
    })),
    // A "Skip" button on every step except the last.
    onPopoverRender: (popover, { driver: drv }) => {
      if (drv.isLastStep()) return;
      const skip = document.createElement('button');
      skip.type = 'button';
      skip.className = 'tour-skip';
      skip.textContent = w.skip;
      skip.addEventListener('click', () => drv.destroy());
      popover.footer.prepend(skip);
    },
    onDestroyed: () => {
      active = null;
    },
  });
  active = d;
  d.drive();
}

/** True while the tour is on screen. */
export function tourActive() {
  return !!active;
}

export function stopTour() {
  active?.destroy();
}
