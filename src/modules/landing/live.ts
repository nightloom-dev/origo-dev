// The small live parts between the words: the field for an address, the answer to a lost network,
// the lock of a vote, and the line of code to copy.
import { formatCount } from '../../ui/format';
import { readInput } from '../../ui/readInput';

/** What the page answers, and the same for a narrow screen. */
type Answer = [text: string, short: string];
const SECRET: Answer = ['That looks like a secret key. Origo never needs one, so it is cleared.', 'Origo never needs your secret key.'];
const UNKNOWN: Answer = ['This is not an address. To check a receipt, open Origo and choose its file.', 'This is not an address.'];

/** Starts the live parts. `open` leads to another page. Returns what stops them. */
export function startLive(page: Document, open = (url: string) => location.assign(url)): () => void {
  const stop = new AbortController(), { signal } = stop;
  const $ = <T extends HTMLElement>(s: string, root: ParentNode = page) => root.querySelector<T>(s)!;
  const $$ = <T extends HTMLElement>(s: string) => [...page.querySelectorAll<T>(s)];

  // ---------------------------------------------------------------- your own address

  const stage = $('.stage'), typed = $('.typed'), find = $<HTMLFormElement>('form.find');
  for (const form of [find, $<HTMLFormElement>('.address')]) {
    const input = $<HTMLInputElement>('input', form), status = $('[role=status]', form);
    const asks = form === find ? $$('.find .asks').map(el => [el, el.innerHTML] as const) : [];
    let later = 0;
    const answer = (says?: Answer) => {                    // the big field has a line for it, the small one says it in its own place
      clearTimeout(later);
      form.classList.toggle('answered', !!says);
      const html = says && `<span class="d">${says[0]}</span><span class="p">${says[1]}</span>`;
      if (form === find) status.textContent = says?.[0] ?? ''; else status.innerHTML = html ?? '';
      for (const [el, was] of asks) el.innerHTML = html ?? was;
    };
    const askAgain = () => {                               // once the reader has left the header, its question comes back
      if (form !== find || page.activeElement === input) return;
      clearTimeout(later);
      later = window.setTimeout(answer, 4000);
    };
    const mirror = () => {                                 // the same letters in white, for the moment when ink runs under them
      if (form !== find) return;
      typed.textContent = input.value;
      stage.classList.toggle('writing', !!input.value);
      stage.classList.toggle('typing-there', !!input.value && page.activeElement === input);
    };
    input.addEventListener('input', () => {                // a secret leaves the field at once, before anybody can press Enter
      answer();
      if (readInput(input.value).kind === 'secret') { input.value = ''; answer(SECRET); }
      mirror();
    }, { signal });
    input.addEventListener('focus', mirror, { signal });
    input.addEventListener('blur', () => { mirror(); askAgain(); }, { signal });
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!input.value.trim()) return;
      const read = readInput(input.value);
      if (read.kind === 'address') return open(`${form.getAttribute('action')}#find-${read.address}`);
      // The small field has no other place for the answer.
      if (form === find || read.kind === 'secret') input.value = '';
      mirror();
      answer(read.kind === 'secret' ? SECRET : UNKNOWN);
      askAgain();                                          // a click on the button took the focus before the answer came
    }, { signal });
    signal.addEventListener('abort', () => clearTimeout(later), { once: true });
  }
  $('.on-ink .find').addEventListener('click', () => $('#find').focus({ preventScroll: true }), { signal });

  // ---------------------------------------------------------------- a receipt holds without a network

  // The receipt here is an example, so nothing is checked and nothing turns black.
  const box = $('.try'), does = $('.do', box), before = does.innerHTML, news = $('[role=status]', box);
  addEventListener('offline', () => { news.textContent = does.textContent = 'No network. A receipt still holds.'; }, { signal });
  addEventListener('online', () => { does.innerHTML = before; news.textContent = ''; }, { signal });

  // ---------------------------------------------------------------- the lock of a vote

  const amount = $<HTMLInputElement>('#amount'), wide = amount.nextElementSibling!;
  const sum = (text: string) => {
    amount.value = text;
    wide.textContent = text || '0';                        // gives the field its width
  };
  amount.addEventListener('input', () => {
    const end = amount.value.length - amount.selectionEnd!;
    const digits = amount.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8);
    sum(digits && formatCount(Number(digits)));
    const at = Math.max(0, amount.value.length - end);
    amount.setSelectionRange(at, at);
  }, { signal });
  amount.addEventListener('blur', () => { if (!amount.value) sum('1'); }, { signal });
  amount.addEventListener('keydown', e => { if (e.key === 'Enter') amount.blur(); }, { signal });

  // ---------------------------------------------------------------- the sheet

  for (const b of $$('[data-copy]')) {
    const was = b.textContent;
    let back = 0;
    b.addEventListener('click', async () => {
      // A page without https has no clipboard.
      const clipboard = navigator.clipboard as Clipboard | undefined;
      const copied = await clipboard?.writeText(b.dataset.copy!).then(() => true, () => false);
      b.textContent = copied ? 'Copied' : 'Select it and copy it by hand';
      clearTimeout(back);
      if (!signal.aborted) back = window.setTimeout(() => { b.textContent = was; }, 1600);
    }, { signal });
    signal.addEventListener('abort', () => clearTimeout(back), { once: true });
  }

  return () => stop.abort();
}
