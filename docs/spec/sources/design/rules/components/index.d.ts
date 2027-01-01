// Живые части дашборда. components/bundle.js кладёт их в window.Origo, стили лежат в components/bundle.css.
// Каждая ставится одной строкой: Origo.<Часть>(place, options). Часть встаёт внутрь place последней.
// Что передавать и чего не делать, сказано в README.md рядом с каждой частью.

export as namespace Origo;

/** Селектор или элемент. Если не сказать, часть встаёт в body. */
export type Place = string | Element | null | undefined;

/** Чьё это слово: сервера, устройства, обоих. '' и 'grey' – голос интерфейса. 'later' – место занято, но слов ещё нет. */
export type Ink = 'server' | 'device' | 'proven' | 'grey' | 'later' | '';

// ---------------------------------------------------------------- число

export interface NumberWords {
  /** Число строкой или клетки от shares(). Пробелы между тысячами не важны. */
  number: string | Cell[];
  /** Доля проверенного, от 0 до 1: толщина синего внутри оливы. */
  share?: number;
  /** Доказано всё, число чёрное. */
  proven?: boolean;
  /** Что устройство нашло вместо этого числа. '' – известно только, что оно ложное. */
  truth?: string;
  /** Сервер этого не говорил, число целиком синее. */
  mine?: boolean;
  /** Цифры, которые не изменились, остаются чёрными. Так приходит новый блок. */
  keep?: boolean;
  /** Под первой цифрой пусто, и ложь падает целиком. */
  free?: boolean;
}

/** Клетка числа, от последней цифры к первой: сама цифра, её ширина и просвет за ней в долях всей строки. */
export interface Cell { c: string; w: number; g: number }

export interface BigNumberHandle {
  el: SVGSVGElement;
  /** Меняет число. Отвечает, когда движение закончилось. */
  set(words: NumberWords & { /** Ложь начала падать. */ falls?: () => void }, ms?: number): Promise<unknown>;
  /** true раздвигает пластины до конца, false сдвигает. */
  rest(apart: boolean, ms?: number): Promise<unknown>;
  /** Ведёт пластины за пальцем, от -1 до 1. */
  pull(by: number): void;
  /** Полный ход пластин в px: на него делят путь пальца. */
  readonly most: number;
}

export interface BigNumberProps extends NumberWords {
  /** Высота в px, 140. */
  height?: number;
  /** Поле слева и справа в px, 32. */
  margin?: number;
  /** Пластины сразу раздвинуты. */
  apart?: boolean;
}
export function BigNumber(place: Place, options: BigNumberProps): BigNumberHandle;

export interface SmallNumberHandle {
  el: SVGSVGElement;
  /** Строка вокруг цифр, на ней записано, чьё это слово: root.dataset.ink. */
  root: HTMLSpanElement;
  write(number: string): void;
  /** true оставляет от цифр контур: число сейчас стоит на большом месте. */
  thin(up: boolean, ms?: number): void;
}

export interface SmallNumberProps {
  number: string;
  ink?: Ink;
  /** Число сейчас стоит на большом месте, здесь остался контур. */
  up?: boolean;
  /** Рост цифр в px, 20. */
  height?: number;
}
export function SmallNumber(place: Place, options: SmallNumberProps): SmallNumberHandle;

/** Клетки для нескольких чисел в одной строке: ширина каждого равна его доле. gap – просвет между ними. */
export function shares(list: { text: string; share: number }[], gap: number): Cell[];

// ---------------------------------------------------------------- экран

/** Подпись, ответ, чьё это слово, краска подписи. Ответом может быть Choice. */
export type Fact = [label: string, answer?: string | Node, ink?: Ink, labelInk?: Ink];

/** Строка доказательства: что, чему равно, чьё это слово. */
export type Line = [name: string, value: string, ink?: Ink];

/** Что экран говорит сейчас. Он не рисует, а отвечает: меняется только то, что стало другим. */
export interface View extends NumberWords {
  /** Как прочитать число вслух, если самих цифр мало. */
  label?: string;
  /** Левая фраза: слова сервера. Перенос строки – \n. */
  said?: string;
  saidInk?: Ink;
  /** Правая фраза: что нашло устройство. */
  found?: string;
  foundInk?: Ink;
  /** Серое пояснение: справа от фраз в широком окне, под числом в узком. */
  note?: string;
  noteInk?: Ink;
  /** Не больше пяти. */
  facts?: Fact[];
  /** Ширина каждого факта в долях строки, если он относится к своей части числа. */
  widths?: number[];
  /** Слева что прислал сервер, справа что проверило устройство. Без этого число не открывается. */
  proof?: () => { sent: Line[]; checked: Line[]; after?: Node };
}

type Value<T> = T | (() => T);

export interface Row {
  id: string;
  name: Value<string>;
  /** Подробность – текст или [текст, чьё слово, сколько колонок]. Без краски она берёт краску ряда. */
  cells?: Value<(string | [text: string, ink?: Ink, columns?: number])[]>;
  number?: Value<string>;
  /** Краска ряда. Если не сказать, он оливковый, пока его не проверили, потом чёрный. */
  ink?: Value<Ink>;
  /** Ряд ведёт на другой экран. */
  href?: string;
  /** Ряд что-то делает. */
  run?: () => unknown;
  /** Ряд только читают. */
  still?: boolean;
  /** Сколько колонок занимает имя. */
  wide?: number;
  /** Чьё слово само имя, если не то же, что ряд. */
  voice?: Ink;
  /** Число – это цена, оно всегда оливковое. */
  price?: Value<boolean>;
  /** Число остаётся сплошным, даже когда ряд выбран. */
  stays?: boolean;
  /** На телефоне перед подробностями не ставить слова из заголовка. */
  bare?: boolean;
}

export interface Group {
  /** Строка с заголовком и действиями: h('div.tools', h('h2', …), act(…)). */
  before?: Node;
  /** Заголовки столбцов. Второе слово встаёт перед ответом на телефоне. */
  head?: (string | [head: string, before: string])[];
  rows?: Row[];
  after?: Node;
  /** Как назвать таблицу вслух. */
  name?: string;
}

/** Один экран. Части Words, Facts, Rows и Proof – это он же, но показан один кусок. */
export interface Sheet {
  el: HTMLElement;
  /** Какой ряд стоит на большом месте. */
  chosen?: string;
  /** Проверенные ряды. */
  done: Set<string>;
  /** Кнопка «Show the proof»: экран сам меняет на ней слова. */
  shows?: HTMLButtonElement;
  proof: TrackHandle;
  extra: TrackHandle;
  choose(id: string): void;
  prove(open: boolean): void;
  list(groups: Group[]): void;
  /** Спрашивает view ещё раз. */
  paint(): void;
  /** Проверяет ряды по одному. */
  go(ids: string[], how: (id: string) => Promise<{ ok: boolean }>): Promise<boolean>;
}

export function Words(place: Place, view: View | (() => View)): Sheet;
export function Facts(place: Place, view: View | (() => View)): Sheet;
export function Rows(place: Place, groups: Group[]): Sheet;
export interface ProofProps {
  /** Слева: что прислал сервер. */
  sent: Line[];
  /** Справа: что из этого проверило устройство. */
  checked: Line[];
}
export function Proof(place: Place, sides: ProofProps): Sheet;

export interface ScreenProps {
  /** Высота числа в долях окна. */
  tall?: number;
  chosen?: string;
  view: (id: string | undefined, sheet: Sheet) => View;
  groups?: Group[] | ((sheet: Sheet) => Group[]);
  /** Ряды, которые устройство проверит по очереди. */
  check?: string[];
  /** Как проверить один ряд. */
  look?: (id: string) => Promise<{ ok: boolean }>;
}
export function Screen(place: Place, options: ScreenProps): Promise<Sheet & { /** Начинает проверку рядов. */ start(): Promise<boolean> }>;

/** Окно со своей прокруткой, шапкой и пустым main. В нём экран такой высоты, для какой он сделан. */
export function Window(...under: Node[]): HTMLElement;

export interface HeaderProps {
  /** Открытый экран, как в адресе: 'portfolio'. */
  at?: string;
  /** Последний блок по словам сервера. */
  said?: number;
  /** Последний блок, который проверило устройство. 0 – ещё никакой, логотип в двух красках. */
  proven?: number;
}
export function Header(place: Place, options?: HeaderProps): Promise<{
  el: HTMLElement;
  /** search.ask(text) пишет в поиск и показывает ответ. */
  search: { ask(text: string): void };
  live: { said: number; proven: number };
  height(): void;
  /** Две буквы логотипа сходятся в одну. */
  join(ms?: number): Promise<unknown>;
}>;

// ---------------------------------------------------------------- управление

export interface ActionProps {
  label: string;
  /** Сделать. Если нельзя, брось { said: 'почему' }: кнопка скажет это сама. */
  run?: () => unknown;
  /** Перейти. */
  href?: string;
  /** Скопировать. */
  text?: string | (() => string);
  disabled?: boolean;
}
export function Action(place: Place, options: ActionProps): HTMLButtonElement | HTMLAnchorElement;

export interface ChoiceProps<T extends string = string> {
  /** Вопрос, на который отвечает выбор. Его читает программа чтения с экрана. */
  name: string;
  options: (T | { value: T; label: string })[];
  value: T;
  pick?: (value: T) => void;
}
export function Choice<T extends string>(place: Place, options: ChoiceProps<T>): HTMLSpanElement & { set(value: T): void };

export interface FieldProps {
  id: string;
  /** Серая строка на месте ответа. */
  hint: string;
  /** Она же короче, для телефона. */
  thin?: string;
  value?: string;
  /** Остальное уходит в input. */
  [attribute: string]: unknown;
}
export function Field(place: Place, options: FieldProps): HTMLLabelElement & { input: HTMLInputElement };

export interface TrackHandle { el: HTMLDivElement; readonly on?: boolean; open(...nodes: Node[]): void; close(): void }
export function Track(place: Place, ...nodes: Node[]): TrackHandle;

// ---------------------------------------------------------------- дашборд целиком

/** Дашборд на нужном экране: '#check', '#portfolio', '#receipts', '#vaults-pools'… На странице он один, своих header и main у неё быть не должно. */
export function Dashboard(hash?: string, ...under: Node[]): Promise<HTMLElement>;
export function Check(...under: Node[]): Promise<HTMLElement>;
export function Lie(id?: 'inflated-balance' | 'hidden-coin' | 'forged-receipt' | 'changed-terms' | 'weaker-chain'): Promise<HTMLElement>;
export function Phone(hash?: string): Promise<HTMLElement>;

// ---------------------------------------------------------------- то, что уходит из приложения

export interface ShareCardProps {
  /** Большое число: то, что доказано. */
  number: string;
  /** На чёрном. */
  title: string;
  /** На оливе: что прислал сервер. */
  left: string;
  /** На ультрамарине: что сделало устройство. */
  right: string;
  /** Строка внизу справа, на чёрном. */
  foot: string;
}
/** Картинка для X: 1200×675 при удвоенной плотности. */
export function ShareCard(place: Place, card: ShareCardProps): Promise<HTMLCanvasElement>;

export interface CertificateProps {
  total: number;
  block: number;
  date: string;
  root: string;
  header: string;
  /** Адреса и контракты, показаны первые восемнадцать. */
  places: { note: string; address: string; holds: number; slots?: unknown[]; contract?: boolean; opens?: number }[];
}
/** Страница A4. */
export function Certificate(place: Place, about: CertificateProps): SVGSVGElement;

/** Строка для чужого сайта. */
export function Badge(place: Place, text?: string): Promise<HTMLElement>;

// ---------------------------------------------------------------- логотип и ролики

export interface WordmarkProps {
  /** Проверка закончена: стоит одна чёрная «o». */
  proven?: boolean;
  /** Белый, поверх краски. */
  white?: boolean;
  /** Высота картинки в px, 50. Строчные буквы занимают 46 % от неё. */
  height?: number;
}
export function Wordmark(place: Place, options?: WordmarkProps): {
  el: SVGSVGElement;
  /** Последняя буква едет на первую: проверка закончена. */
  join(ms?: number): Promise<unknown>;
  /** Снова две краски. */
  part(): void;
};

export interface MotionReelProps {
  src: string;
  width: number;
  height: number;
  /** Что на ролике, для программы чтения с экрана. */
  about: string;
}
export type LandingReelProps = MotionReelProps;
export function MotionReel(place: Place, film: MotionReelProps): HTMLVideoElement;
export function LandingReel(place: Place, film: LandingReelProps): HTMLVideoElement;

// ---------------------------------------------------------------- помощники

/** Строит элемент: h('div.tools', { id: 'x' }, 'текст', другойЭлемент). */
export function h(what: string, ...parts: unknown[]): HTMLElement;
export function act(label: string, run: () => unknown, attributes?: Record<string, unknown>): HTMLButtonElement;
export function link(label: string, href: string, attributes?: Record<string, unknown>): HTMLAnchorElement;
export function copy(label: string, text: string | (() => string), attributes?: Record<string, unknown>): HTMLButtonElement;
export function choice(name: string, options: (string | { value: string; label: string })[], value: string, pick: (value: string) => void): HTMLSpanElement;
export function field(id: string, hint: string, attributes?: Record<string, unknown>, thin?: string): HTMLLabelElement & { input: HTMLInputElement };

/** Для картинки, где части поставить нельзя: cut делит число на клетки, stems даёт толщину штрихов, digit – контур цифры для SVG или Path2D. */
export function cut(number: string, gap?: number, thousand?: number): Cell[];
export function stems(width: number, height: number): [vertical: number, horizontal: number];
export function digit(character: string, width: number, height: number, vertical: number, horizontal: number): string;

/** Ждёт, пока читатель увидит эту долю макета, чтобы движение не прошло без него. */
export function seen(share?: number): Promise<void>;
/** Запускает дашборд в макете ещё раз, с чистой памятью. */
export function afresh(): Promise<void>;

/** Числа, даты и сроки так, как их пишет приложение. */
export const format: {
  num(n: number): string;
  noid(n: number): string;
  /** o1zdnc9e…qhnp3t */
  short(address: string, head?: number, tail?: number): string;
  root(hash: string): string;
  many(n: number, one: string, more?: string): string;
  size(bytes: number): string;
  took(ms: number): string;
  date(block: number): string;
  when(block: number): string;
  full(block: number): string;
  span(blocks: number): string;
};

/** Кривые и движение. draw получает ход от 0 до 1. Новое движение с тем же key начинается вместо прежнего. */
export const motion: {
  STAGE(t: number): number; LEAVE(t: number): number; MERGE(t: number): number; QUICK(t: number): number; SWELL(t: number): number; DROP(t: number): number;
  play(key: object, ms: number, draw: (t: number) => void): Promise<unknown>;
  pause(ms: number): Promise<void>;
  /** Читатель просил меньше движения. */
  calm(): boolean;
  mix(from: number, to: number, t: number): number;
};

/** Выдуманные адрес и хэш для примеров. Одно слово даёт всегда один ответ. */
export function addressOf(word: string): string;
export function hashOf(word: string): string;
