import { startLie } from './lie';
import { startLive } from './live';
import { Frames } from './time';

/**
 * Starts the page and returns what stops it. Only the first scene is here until the scroll can call the others:
 * the sheet follows right under it.
 */
export function startLanding(page: Document): () => void {
  page.documentElement.dataset.landing = 'on';
  const stage = page.querySelector<HTMLElement>('.stage')!, frames = new Frames(), life = new AbortController();
  for (const scene of stage.querySelectorAll('section:not(.hero)')) scene.classList.add('dry');
  stage.parentElement!.style.height = 'auto';
  startLie(page, { animate: step => frames.animate(step) }, life.signal);
  const stopLive = startLive(page);
  return () => {
    life.abort();
    frames.stop();
    stopLive();
  };
}
