/** Brings the page of `index.html` to life. Without it the page is still readable. */
export function startLanding(page: Document): void {
  page.documentElement.dataset.landing = 'on';
}
