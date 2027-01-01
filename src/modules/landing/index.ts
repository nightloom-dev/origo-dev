/** Starts the page. Only the first scene stands until the film is here: the sheet follows right under it. */
export function startLanding(page: Document): void {
  page.documentElement.dataset.landing = 'on';
  const stage = page.querySelector<HTMLElement>('.stage');
  const main = stage?.parentElement;
  if (!stage || !main) return;
  for (const scene of stage.querySelectorAll('section:not(.hero)')) scene.classList.add('dry');
  main.style.height = 'auto';
  stage.classList.add('on');
}
