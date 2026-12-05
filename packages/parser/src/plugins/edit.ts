import { ConvPlugin, DirectiveContext } from '../plugin';
import { num, oneOf, str, time } from '../schema';
import { FrameKey, Item, KeyAt, LineItem } from '../types';

/** The sizes a short is made at: tall, square, a little tall, wide, or the recording's own. */
export const ASPECTS = ['9:16', '1:1', '4:5', '16:9', 'original'];
/** Who a frame follows when it isn't a character: every face, the group, the middle, the whole picture. */
export const FOLLOWS = ['faces', 'group', 'centre', 'wide', 'fit'];
/**
 * How one line's picture gives way to the next's, and the ways each may go (the first is the default).
 * A renderer maps each to its own: in ffmpeg, xfade's transitions.
 */
export const JOINS: Record<string, string[]> = {
  cut: [],
  dissolve: [],
  fade: [],
  dip: ['black', 'white'],
  whip: ['left', 'right'],
  slide: ['left', 'right', 'up', 'down'],
  wipe: ['left', 'right', 'up', 'down'],
  zoom: [],
  circle: ['open', 'close'],
  radial: [],
  blur: [],
  pixelize: [],
};
/** How captions are shown. */
export const CAPTIONS = ['pop', 'lines', 'card', 'chip', 'off'];
/** Where on the picture captions and name cards go, top to bottom, as well as a share of its height. */
export const PLACES = ['upper', 'middle', 'lower'];
/** Where an overlay sits on the picture, as well as `X/Y`, shares of its width and height. */
export const CORNERS = ['top-left', 'top', 'top-right', 'left', 'middle', 'right', 'bottom-left', 'bottom', 'bottom-right'];
/** The marks a look file holds. */
export const LOOK_MARKS = ['captions', 'names', 'overlay', 'grade'];
/**
 * How the lines of a take are heard, as well as through one recording of it by its label: each through its
 * speaker's own microphone, or the take's microphones mixed to follow whoever speaks.
 */
export const SOUNDS = ['best', 'mix'];
/** Where a character sits, left to right, as a wide shot of them all shows it: how their `face:` may be told. */
export const SEATS = ['left', 'middle', 'right'];
/** A still of a face, as a character's `face:` names one. */
const STILL = /\.(jpe?g|png|webp)$/i;
/** The camera a renderer chooses, which is what a take's lines are seen through until a camera is named. */
export const AUTO = 'auto';
/**
 * Where the whole picture sits when it is shown whole (`follow:fit`, `wide`, or a shot with no face): in the
 * middle, high or low to leave one big band below or above it, or its content (what differs from its background)
 * made as big as fits: in the middle, or high or low (`content-top`, `content-bottom`).
 */
export const FITS = ['middle', 'top', 'bottom', 'content', 'content-top', 'content-bottom'];
/** How a key is reached from the last of its kind: tweened, or jumped to (`hold`, a cut). */
export const EASES = ['linear', 'in', 'out', 'in-out', 'hold'];

type Ease = FrameKey['ease'];
const RANGES: Record<string, [number, number]> = { zoom: [1, 8], x: [-1, 1], y: [-1, 1] };
const FRAME_KEYS = ['follow', 'zoom', 'x', 'y', 'offset', 'ease', 'hold', 'fit'];
const KEY_KEYS = ['follow', 'zoom', 'x', 'y', 'offset', 'ease'];
const CAPTION_KEYS = ['font', 'size', 'colour', 'accent', 'box', 'upper', 'at', 'shade'];
const NAME_KEYS = ['for', 'at', 'accent', 'colour', 'box', 'font', 'upper'];
const OVERLAY_KEYS = ['at', 'size', 'for', 'opacity'];
const SOUND_KEYS = ['under', 'at'];
/**
 * A file of sound, as a take's `[sound]` names one to hear its lines through: a sound file's own ending, or a path.
 * Anything else in a take is one of its recordings, by label.
 */
const SOUND_FILE = /(\.(wav|mp3|flac|m4a|aac|aiff?|ogg|opus|caf)$)|\//i;
/** A grade's knobs, and the values each takes: 1 (or 0) leaves the picture as it is. */
const GRADE_KNOBS: Record<string, [number, number]> = {
  contrast: [0, 3],
  saturation: [0, 3],
  brightness: [-1, 1],
  warmth: [-1, 1],
};
const GRADE_KEYS = ['lut', ...Object.keys(GRADE_KNOBS), 'camera'];
/** A LUT file, as a line's `grade:` names one. */
const LUT = /\.cube$/i;
const NUMBER = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;
const ARROW = /→|->/;

/** A value held, or moved from one to another: on a `[frame]`, until the next frame. */
export type Moving = number | { from: number; to: number; ease: string };

/**
 * Words split on spaces and commas outside quotes, the quotes taken off: `"a b":1` is one word. A comma
 * between two numbers stays, so a mark's `offset:0.1,0` reads as `offset:0.1/0`.
 */
function words(args: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quote: string | null = null;
  for (const [i, ch] of [...args].entries()) {
    if (!quote && ch === ',' && /\d$/.test(buf) && /^[-+.\d]/.test(args.slice(i + 1))) {
      buf += '/';
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else buf += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/[\s,]/.test(ch)) {
      if (buf) out.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf) out.push(buf);
  return out;
}

/** `key:value`, split on the first colon. A size like `9:16` is not a key. */
function keyed(word: string): [string, string] | null {
  if (/^\d+:\d+$/.test(word)) return null;
  const i = word.indexOf(':');
  if (i <= 0) return null;
  return [word.slice(0, i), word.slice(i + 1)];
}

/** A recipe's `"a phrase":0.4`: the weight is after the last colon. */
function weighted(word: string): [string, string] | null {
  const i = word.lastIndexOf(':');
  return i <= 0 ? null : [word.slice(0, i), word.slice(i + 1)];
}

function number(value: string, min: number, max: number, what: string, ctx: DirectiveContext): number | null {
  const n = value.trim() === '' ? NaN : Number(value);
  if (!Number.isFinite(n)) {
    ctx.error(`\`${what}:${value}\` — ${what} must be a number`);
    return null;
  }
  if (n < min || n > max) {
    ctx.error(`\`${what}:${value}\` — out of range; use ${min} to ${max}`);
    return null;
  }
  return n;
}

/** `#rrggbb`, lowercased, or null after saying what is wrong. */
function colourOf(key: string, value: string, ctx: DirectiveContext): string | null {
  if (!/^#?[0-9a-f]{6}$/i.test(value)) {
    ctx.error(`\`${key}:${value}\` — a colour is six hex digits, e.g. \`#01a1ff\``);
    return null;
  }
  return '#' + value.replace('#', '').toLowerCase();
}

function yesNo(key: string, value: string, ctx: DirectiveContext): boolean | null {
  if (['yes', 'no'].includes(value.toLowerCase())) return value.toLowerCase() === 'yes';
  ctx.error(`\`${key}:${value}\` — \`${key}:yes\` or \`${key}:no\``);
  return null;
}

/** Where on the picture, top to bottom: `upper`, `middle`, `lower`, or a share of the height, 0…1. */
function placed(value: string, ctx: DirectiveContext): string | number | null {
  if (PLACES.includes(value.toLowerCase())) return value.toLowerCase();
  const n = NUMBER.test(value) ? Number(value) : NaN;
  if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
  ctx.error(`\`at:${value}\` — ${PLACES.join(', ')}, or a share of the height from the top, 0 to 1`);
  return null;
}

/**
 * A name card's words, split on spaces outside quotes, each with whether it was quoted (then it is text). A quote
 * opens only at the start of a word or after an option's colon (`font:"Inter Black"`), so an apostrophe inside a
 * name (`O'Connor`) is kept as it is. A quoted word ends at its closing quote.
 */
function nameWords(args: string): [string, boolean][] {
  const out: [string, boolean][] = [];
  let buf = '';
  let quote: string | null = null;
  let quoted = false;
  let started = false;
  for (const ch of args) {
    if (quote) {
      if (ch !== quote) buf += ch;
      else {
        quote = null;
        // A quoted word ends at its closing quote: what follows (`"A | B"|C`) is a word of its own.
        if (quoted) {
          out.push([buf, true]);
          buf = '';
          quoted = false;
          started = false;
        }
      }
    } else if ((ch === '"' || ch === "'") && (!buf || buf.endsWith(':'))) {
      quote = ch;
      quoted = quoted || !buf;
      started = true;
    } else if (/\s/.test(ch) || ch === '|') {
      // A bar outside quotes is a word of its own, so a quote may open right after it.
      if (started) out.push([buf, quoted]);
      if (ch === '|') out.push(['|', false]);
      buf = '';
      quoted = false;
      started = false;
    } else {
      buf += ch;
      started = true;
    }
  }
  if (started) out.push([buf, quoted]);
  return out;
}

/** One of a name card's options (`for:`, `at:`, `accent:`, `colour:`, `box:`, `font:`, `upper:`), into `out`. */
function nameOption(key: string, value: string, out: Record<string, unknown>, ctx: DirectiveContext): void {
  if (key === 'for') {
    const s = seconds(value);
    if (!Number.isFinite(s) || s <= 0 || s > 60) ctx.error(`\`for:${value}\` — seconds, above 0 and up to 60`);
    else out.for = s;
  } else if (['accent', 'colour', 'color', 'box'].includes(key)) {
    const colour = colourOf(key, value, ctx);
    if (colour !== null) out[key === 'color' ? 'colour' : key] = colour;
  } else if (key === 'at') {
    const at = placed(value, ctx);
    if (at !== null) out.at = at;
  } else if (key === 'font') {
    out.font = value;
  } else if (key === 'upper') {
    const yes = yesNo(key, value, ctx);
    if (yes !== null) out.upper = yes;
  } else {
    ctx.error(`\`${key}:\` isn't a name card option` + ctx.suggest(key, NAME_KEYS) +
      ' — use ' + NAME_KEYS.map((k) => `\`${k}:\``).join(', '));
  }
}

/** A file named in a mark: `%5B`, `%5D` and `%25` are `[`, `]` and `%`, as in `[source]`. */
function fileName(said: string): string {
  return said.trim().replace(/%(25|5B|5D)/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** Where an overlay goes: a corner or side (`top-right`), `middle`, or `X/Y`, shares of the width and height. */
function overlayAt(value: string, ctx: DirectiveContext): string | { x: number; y: number } | null {
  if (CORNERS.includes(value.toLowerCase())) return value.toLowerCase();
  const two = value.split('/');
  const [x, y] = two.map((v) => (NUMBER.test(v) ? Number(v) : NaN));
  if (two.length === 2 && [x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) return { x, y };
  ctx.error(`\`at:${value}\` — ${CORNERS.join(', ')}, or \`X/Y\`, shares of the width and height, 0 to 1` +
    ctx.suggest(value.toLowerCase(), CORNERS));
  return null;
}

/**
 * A character's `face:`: a moment in the recording it is seen at (`52`, `1:02.5`), where it sits in a wide shot of
 * them all (`left`, `middle`, `right`), a moment and a seat (`4:22 left`: the face on the left then), or a still
 * of it (`faces/jo.jpg`, written as in `[source]`). A message instead, when it is none of them.
 */
export function faceOf(said: string): { at?: number; seat?: string; file?: string } | string {
  const parts = said.trim().split(/\s+/);
  const seat = parts.length <= 2 && SEATS.includes(parts[parts.length - 1].toLowerCase())
    ? parts[parts.length - 1].toLowerCase() : undefined;
  const when = seat !== undefined ? parts.slice(0, -1) : parts;
  if (when.length === 1 && /^[\d:.]+$/.test(when[0])) {
    const at = seconds(when[0]);
    if (Number.isFinite(at) && at >= 0) return seat === undefined ? { at } : { at, seat };
  }
  if (!when.length && seat !== undefined) return { seat };
  if (seat === undefined && STILL.test(fileName(said))) return { file: fileName(said) };
  return `\`face:${said.trim()}\` — a moment the face is seen (seconds or m:ss), where it sits (${SEATS.join(', ')}), ` +
    'both (`face: 4:22 left`), or a still of it (`face: faces/jo.jpg`)';
}

/** The one recording a `[camera]` or `[sound]` names, or null after saying what is wrong. */
function oneRecording(mark: string, args: string, example: string, ctx: DirectiveContext): string | null {
  const given = words(args);
  if (given.length === 1 && fileName(given[0])) return fileName(given[0]);
  ctx.error(given.length > 1
    ? `\`[${mark} ${args.trim()}]\` — one recording at a time, e.g. \`${example}\`; quote a label with spaces`
    : `\`[${mark}]\` needs a recording of the take, e.g. \`${example}\``);
  return null;
}

/** Seconds or m:ss, with a minus before them for a moment before zero. */
function signedSeconds(value: string): number {
  const said = value.trim();
  const sign = said.startsWith('-') ? -1 : 1;
  const rest = /^[+-]/.test(said) ? said.slice(1) : said;
  // One sign at most: `--3` is no time.
  if (/^\s*[+-]/.test(rest)) return NaN;
  return sign * seconds(rest);
}

function seconds(value: string): number {
  if (value.includes(':')) {
    return value.split(':').reduce((total, part) => (part.trim() === '' ? NaN : total * 60 + Number(part)), 0);
  }
  return value.trim() === '' ? NaN : Number(value);
}

function inRange(key: string, text: string, shown: string): number | string {
  const [min, max] = RANGES[key];
  const n = text.trim() === '' ? NaN : Number(text);
  if (!Number.isFinite(n)) return `\`${shown}\` — ${key} must be a number`;
  if (n < min || n > max) return `\`${shown}\` — ${text} is out of range for ${key}; use ${min} to ${max}`;
  return n;
}

/**
 * The keys a line's `zoom:`, `x:` or `y:` sets: `1.3` (held, from its start), `1→1.3` (from its start to
 * its end), or `1@0 1.3@2.5 1.1@4` (at seconds into it). A message instead, when it is wrong.
 */
export function keysOf(key: 'zoom' | 'x' | 'y', text: string, ease: Ease): FrameKey[] | string {
  const shown = `${key}:${text}`;
  const timed = text.trim().split(/\s+/);
  if (timed.length > 1 || text.includes('@')) {
    const keys: FrameKey[] = [];
    for (const [i, part] of timed.entries()) {
      const [value, at, ...rest] = part.split('@');
      if (at === undefined || rest.length) return `\`${shown}\` — each key is VALUE@SECONDS, e.g. \`${key}:1@0 1.3@2.5\``;
      const n = inRange(key, value, shown);
      if (typeof n === 'string') return n;
      const s = seconds(at);
      if (!Number.isFinite(s) || s < 0) return `\`${shown}\` — \`@${at}\` must be seconds into the line, 0 or more`;
      if (keys.length && s <= (keys[keys.length - 1].at as { seconds: number }).seconds) {
        return `\`${shown}\` — keys go in time order: \`@${at}\` comes after an earlier key`;
      }
      // A key at the line's start is where its value is set; any later one is reached with the ease.
      keys.push({ property: key, value: n, at: { seconds: s }, ease: i === 0 && s === 0 ? 'hold' : ease });
    }
    return keys;
  }
  const parts = text.split(ARROW).map((p) => p.trim());
  if (parts.length > 2) return `\`${shown}\` — a move has one start and one end, e.g. \`${key}:1→1.3\``;
  const values: number[] = [];
  for (const part of parts) {
    const n = inRange(key, part, shown);
    if (typeof n === 'string') return n;
    values.push(n);
  }
  if (values.length === 1) return [{ property: key, value: values[0], at: { seconds: 0 }, ease: 'hold' }];
  return [
    { property: key, value: values[0], at: { seconds: 0 }, ease: 'hold' },
    { property: key, value: values[1], at: { end: true }, ease },
  ];
}

/**
 * `offset:X/Y`, `offset:X/Y→X/Y` or `offset:X/Y@0 X/Y@2.5`: where the frame sits, as keys on x and on y. A
 * slash between the two, since a comma already parts the keys on a line.
 */
export function offsetKeys(text: string, ease: Ease): FrameKey[] | string {
  const pairOf = (p: string): [string, string] | null => {
    const two = p.split('/');
    return two.length === 2 ? [two[0].trim(), two[1].trim()] : null;
  };
  const bad = `\`offset:${text}\` — an offset is \`X/Y\`, a pan like \`offset:-0.2/0→0.2/0\`, or keys like ` +
    '`offset:0/0@0 0.2/0@3` (a slash, since a comma parts the keys)';
  const timed = text.trim().split(/\s+/);
  let xs: string;
  let ys: string;
  if (timed.length > 1 || text.includes('@')) {
    const xp: string[] = [];
    const yp: string[] = [];
    for (const part of timed) {
      const [pair, at, ...rest] = part.split('@');
      const found = pairOf(pair);
      if (!found || at === undefined || rest.length) return bad;
      xp.push(`${found[0]}@${at}`);
      yp.push(`${found[1]}@${at}`);
    }
    xs = xp.join(' ');
    ys = yp.join(' ');
  } else {
    const parts = text.split(ARROW).map((p) => pairOf(p.trim()));
    if (parts.some((p) => !p) || parts.length > 2) return bad;
    xs = parts.map((p) => p![0]).join('→');
    ys = parts.map((p) => p![1]).join('→');
  }
  const x = keysOf('x', xs, ease);
  if (typeof x === 'string') return x.replace(/`x:[^`]*`/, `\`offset:${text}\``);
  const y = keysOf('y', ys, ease);
  if (typeof y === 'string') return y.replace(/`y:[^`]*`/, `\`offset:${text}\``);
  return [...x, ...y];
}

function easeIn(given: string[], ctx: DirectiveContext): Ease {
  let found: Ease | null = null;
  for (const word of given) {
    const pair = keyed(word);
    if (!pair || pair[0] !== 'ease') continue;
    const ease = pair[1].toLowerCase();
    if (!EASES.includes(ease)) {
      ctx.error(`\`ease:${pair[1]}\` — one of ${EASES.join(', ')}` + ctx.suggest(ease, EASES));
    } else if (found !== null) {
      ctx.error(`\`ease:${pair[1]}\` — one ease to a mark; it is already \`ease:${found}\``);
    } else {
      found = ease as Ease;
    }
  }
  return found ?? 'in-out';
}

const isJoin = (name: string) => Object.prototype.hasOwnProperty.call(JOINS, name);

/** A `[frame]`'s zoom, x or y: held, or moved until the next frame. */
function frameValue(key: string, value: string, ease: Ease, ctx: DirectiveContext): Moving | null {
  const parts = value.split(ARROW).map((p) => p.trim());
  if (parts.length > 2) {
    ctx.error(`\`${key}:${value}\` — a move has one start and one end, e.g. \`${key}:1→1.3\``);
    return null;
  }
  const values: number[] = [];
  for (const part of parts) {
    const n = inRange(key, part, `${key}:${value}`);
    if (typeof n === 'string') {
      ctx.error(n);
      return null;
    }
    values.push(n);
  }
  return values.length === 1 ? values[0] : { from: values[0], to: values[1], ease };
}

/** The longest a line's first frame may be held while its picture settles, in seconds. */
const SETTLE_MOST = 3;

/**
 * How long a line's picture is held at its first settled frame: `auto` (the renderer finds when the picture
 * stops changing) or seconds, above 0 and up to SETTLE_MOST; null when it can't be read.
 */
function settled(value: string): 'auto' | number | null {
  if (value.trim().toLowerCase() === 'auto') return 'auto';
  const s = seconds(value);
  return Number.isFinite(s) && s > 0 && s <= SETTLE_MOST ? s : null;
}

/** `lead:S` and `trail:S`, for a J-cut or an L-cut: how far the sound runs ahead of, or past, the cut. */
function overlap(key: string, value: string, ctx: DirectiveContext, out: Record<string, unknown>): boolean {
  if (key !== 'lead' && key !== 'trail') return false;
  const s = seconds(value);
  if (!Number.isFinite(s) || s <= 0 || s > 5) ctx.error(`\`${key}:${value}\` — seconds, above 0 and up to 5`);
  else out[key] = s;
  return true;
}

function joined(args: string, outer: DirectiveContext, fixed?: string): Record<string, unknown> | void {
  const out: Record<string, unknown> = {};
  let told = false;
  const ctx: DirectiveContext = {
    ...outer,
    error: (message: string) => {
      told = true;
      outer.error(message);
    },
  };
  let kind: string | null = fixed ?? null;
  for (const word of words(args)) {
    const pair = keyed(word);
    if (!pair && word.toLowerCase() === 'settle') {
      out.settle = 'auto';
      continue;
    }
    if (pair && pair[0] === 'settle') {
      const held = settled(pair[1]);
      if (held === null) {
        ctx.error(`\`settle:${pair[1]}\` — seconds, above 0 and up to ${SETTLE_MOST}, or \`settle\` alone for when the picture settles`);
      } else out.settle = held;
      continue;
    }
    if (pair && pair[0] === 'for') {
      const s = seconds(pair[1]);
      if (!Number.isFinite(s) || s <= 0 || s > 10) ctx.error(`\`for:${pair[1]}\` — seconds, above 0 and up to 10`);
      else out.for = s;
      continue;
    }
    if (pair && overlap(pair[0], pair[1], ctx, out)) continue;
    const [name, way] = pair ?? [word, undefined];
    const lower = name.toLowerCase();
    if (kind === null && isJoin(lower)) {
      kind = lower;
      const ways = JOINS[lower];
      if (way !== undefined) {
        if (!ways.includes(way.toLowerCase())) {
          ctx.error(ways.length
            ? `\`${word}\` — a ${lower} goes ${ways.join(', ')}`
            : `\`${word}\` — a ${lower} has no way to go; write \`${lower}\``);
        } else {
          out.way = way.toLowerCase();
        }
      } else if (ways.length) {
        out.way = ways[0];
      }
      continue;
    }
    if (pair && !isJoin(lower)) {
      ctx.error(`\`${pair[0]}:\` isn't a join option — use \`for:\`, \`lead:\`, \`trail:\` or \`settle\``);
      continue;
    }
    ctx.error(`\`${word}\` isn't a join` + ctx.suggest(lower, Object.keys(JOINS)) +
      ` — joins: ${Object.entries(JOINS).map(([k, w]) => (w.length ? `${k}:${w.join('|')}` : k)).join(', ')}`);
  }
  if (kind === null) {
    if (!told) ctx.error(`\`[join]\` needs how, e.g. \`[join dissolve for:0.4]\` — joins: ${Object.keys(JOINS).join(', ')}`);
    return;
  }
  if (kind === 'cut') {
    if (out.for !== undefined) ctx.error('a cut takes no time: `[cut]`, or `[cut lead:0.4]` for the sound to come first');
    delete out.for;
    return { kind, ...out };
  }
  return { kind, ...out, for: out.for ?? 0.5 };
}

/**
 * Cutting a recording, as a script: the lines placed in it (`[source FILE]`, `start:`, `end:`) are the
 * cut list, in the order they are written, and these say how each is shown. See SPEC §11.5.
 */
export function edit(): ConvPlugin {
  return {
    name: 'edit',
    keys: {
      line: {
        in: time(),
        out: time(),
        follow: str(),
        zoom: str(),
        x: str(),
        y: str(),
        offset: str(),
        ease: oneOf(...EASES),
        hold: num(0, 60),
        fit: oneOf(...FITS),
        source: str(),
        caption: oneOf(...CAPTIONS),
        camera: str(),
        sound: str(),
        grade: str(),
        settle: str(),
      },
      character: { mic: str(), face: str() },
    },
    directives: {
      frame(args, ctx) {
        const out: Record<string, unknown> = {};
        const given = words(args);
        const ease = easeIn(given, ctx);
        for (const word of given) {
          const pair = keyed(word);
          if (pair) {
            const [key, value] = pair;
            if (!FRAME_KEYS.includes(key)) {
              ctx.error(`\`${key}:\` isn't a frame option` + ctx.suggest(key, FRAME_KEYS) +
                ` — use ${FRAME_KEYS.map((k) => `\`${k}:\``).join(', ')}`);
            } else if (key === 'follow') {
              out.follow = value;
            } else if (key === 'hold') {
              const n = number(value, 0, 60, 'hold', ctx);
              if (n !== null) out.hold = n;
            } else if (key === 'fit') {
              if (FITS.includes(value.toLowerCase())) out.fit = value.toLowerCase();
              else ctx.error(`\`fit:${value}\` — where the whole picture sits: \`middle\`, \`top\`, \`bottom\`, \`content\`, ` +
                '`content-top` or `content-bottom`' + ctx.suggest(value.toLowerCase(), FITS));
            } else if (key === 'offset') {
              const parts = value.split(ARROW).map((p) => p.split('/'));
              if (parts.length > 2 || parts.some((p) => p.length !== 2)) {
                ctx.error(`\`offset:${value}\` — an offset is \`X/Y\`, or a pan like \`offset:-0.2/0→0.2/0\``);
              } else {
                const x = frameValue('x', parts.map((p) => p[0]).join('→'), ease, ctx);
                const y = frameValue('y', parts.map((p) => p[1]).join('→'), ease, ctx);
                if (x !== null) out.x = x;
                if (y !== null) out.y = y;
              }
            } else if (key !== 'ease') {
              const v = frameValue(key, value, ease, ctx);
              if (v !== null) out[key] = v;
            }
          } else if (ASPECTS.includes(word.toLowerCase()) && !('aspect' in out)) {
            out.aspect = word.toLowerCase();
          } else if (/^\d+:\d+$/.test(word)) {
            ctx.error(`\`${word}\` isn't a size — sizes: ${ASPECTS.join(', ')}`);
          } else if (FOLLOWS.includes(word.toLowerCase()) && !('follow' in out)) {
            out.follow = word.toLowerCase();
          } else {
            ctx.error(`\`${word}\` — a frame takes a size (${ASPECTS.join(', ')}), one of ${FOLLOWS.join(', ')}, ` +
              'or `follow:WHO`, `zoom:N` (`zoom:1→1.3` to move), `offset:X/Y`, `x:N`, `y:N`, `ease:`, `hold:S`');
          }
        }
        if (!given.length) {
          ctx.error('`[frame]` needs how to frame, e.g. `[frame 9:16 follow:HOST]`, `[frame wide]` or `[frame zoom:1.4]`');
        }
        return out;
      },
      key(args, ctx) {
        const given = words(args);
        const ease = easeIn(given, ctx);
        const keys: Array<Omit<FrameKey, 'at'>> = [];
        for (const word of given) {
          const pair = keyed(word);
          if (!pair || !KEY_KEYS.includes(pair[0])) {
            ctx.error(`\`${word}\` — a key sets ${KEY_KEYS.filter((k) => k !== 'ease').map((k) => `\`${k}:\``).join(', ')} ` +
              '(and `ease:`), e.g. `<key zoom:1.25 offset:0.1/0>`' + (pair ? ctx.suggest(pair[0], KEY_KEYS) : ''));
            continue;
          }
          const [key, value] = pair;
          if (key === 'ease') continue;
          if (key === 'follow') {
            keys.push({ property: 'follow', value, ease: 'hold' });
          } else if (key === 'offset') {
            const found = value.split('/');
            if (found.length !== 2 || ARROW.test(value)) {
              ctx.error(`\`offset:${value}\` — a key's offset is one \`X/Y\`; the move comes from the keys around it`);
              continue;
            }
            for (const [axis, text] of [['x', found[0]], ['y', found[1]]] as const) {
              const n = inRange(axis, text, `offset:${value}`);
              if (typeof n === 'string') ctx.error(n);
              else keys.push({ property: axis, value: n, ease });
            }
          } else {
            const n = inRange(key, value, `${key}:${value}`);
            if (typeof n === 'string') ctx.error(n);
            else keys.push({ property: key as FrameKey['property'], value: n, ease });
          }
        }
        if (!given.length) ctx.error('`<key>` needs what it sets, e.g. `<key zoom:1.25>`');
        return { keys };
      },
      cut(args, ctx) {
        return joined(args, ctx, 'cut');
      },
      join(args, ctx) {
        return joined(args, ctx);
      },
      recipe(args, ctx) {
        const given = words(args);
        if (!given.length) {
          ctx.error('`[recipe]` needs a name or what to look for, e.g. `[recipe conversation]` or `[recipe talking:1 laughing:0.5]`');
          return;
        }
        const weights: Record<string, number> = {};
        let name: string | null = null;
        for (const word of given) {
          const pair = weighted(word);
          if (!pair) {
            if (name === null && /^[a-z0-9][a-z0-9_-]*$/.test(word) && given.length === 1) name = word;
            else ctx.error(`\`${word}\` — a recipe is a name alone (\`[recipe conversation]\`) or signals with weights (\`talking:1\`, \`"a phrase":0.5\`)`);
            continue;
          }
          const weight = number(pair[1], 0, 10, pair[0], ctx);
          if (weight !== null) weights[pair[0]] = weight;
        }
        return name !== null ? { name } : { weights };
      },
      captions(args, ctx) {
        const out: Record<string, unknown> = {};
        for (const word of words(args)) {
          const pair = keyed(word);
          if (!pair) {
            if (CAPTIONS.includes(word.toLowerCase()) && !('style' in out)) out.style = word.toLowerCase();
            else if (word.toLowerCase() === 'upper' && !('upper' in out)) out.upper = true;
            else ctx.error(`\`${word}\` isn't a caption style` + ctx.suggest(word.toLowerCase(), CAPTIONS) + ` — styles: ${CAPTIONS.join(', ')}`);
            continue;
          }
          const [key, value] = pair;
          if (key === 'font') out.font = value;
          else if (key === 'size') {
            const n = number(value, 8, 400, 'size', ctx);
            if (n !== null) out.size = n;
          } else if (['colour', 'color', 'highlight', 'accent', 'box'].includes(key)) {
            const colour = colourOf(key, value, ctx);
            if (colour !== null) out[key === 'color' ? 'colour' : key === 'accent' ? 'highlight' : key] = colour;
          } else if (key === 'upper') {
            const yes = yesNo(key, value, ctx);
            if (yes !== null) out.upper = yes;
          } else if (key === 'at') {
            const at = placed(value, ctx);
            if (at !== null) out.at = at;
          } else if (key === 'shade') {
            if (['yes', 'no'].includes(value.toLowerCase())) out.shade = value.toLowerCase() === 'yes';
            else {
              const n = NUMBER.test(value) ? Number(value) : NaN;
              if (!Number.isFinite(n) || n < 0 || n > 1) ctx.error(`\`shade:${value}\` — \`shade:yes\`, \`shade:no\`, or how dark at the bottom, 0 to 1`);
              else out.shade = n;
            }
          } else {
            ctx.error(`\`${key}:\` isn't a caption option` + ctx.suggest(key, CAPTION_KEYS) +
              ' — use ' + CAPTION_KEYS.map((k) => `\`${k}:\``).join(', '));
          }
        }
        if (!words(args).length) ctx.error(`\`[captions]\` needs a style or options — styles: ${CAPTIONS.join(', ')}`);
        return out;
      },
      name(args, ctx) {
        const out: Record<string, unknown> = {};
        // The title and the subtitle: a bar outside quotes parts them; a quoted word is kept whole.
        const parts: string[][] = [[]];
        for (const [word, quoted] of nameWords(args)) {
          const found = quoted ? null : /^([a-z]+):(.+)$/.exec(word);
          if (!found && !quoted && word.includes(':')) {
            ctx.error(`\`${word}\` — a word with a colon is a name card option; quote text that has one, e.g. \`[name "Note: draft"]\``);
            continue;
          }
          if (!found) {
            if (quoted) parts[parts.length - 1].push(word);
            else {
              word.split('|').forEach((piece, i) => {
                if (i) parts.push([]);
                if (piece) parts[parts.length - 1].push(piece);
              });
            }
            continue;
          }
          nameOption(found[1], found[2], out, ctx);
        }
        const [title, subtitle, ...more] = parts.map((p) => p.join(' ').trim());
        if (more.length) {
          ctx.error('a name card is a title and one subtitle: `[name TITLE | SUBTITLE]`');
          return;
        }
        if (!title) {
          ctx.error('`[name]` needs a title, e.g. `[name Jo Example | Host for:3]`');
          return;
        }
        return { title, ...(subtitle ? { subtitle } : {}), ...out };
      },
      names(args, ctx) {
        const out: Record<string, unknown> = {};
        const given = nameWords(args);
        const text: string[] = [];
        for (const [word, quoted] of given) {
          const found = quoted ? null : /^([a-z]+):(.+)$/.exec(word);
          if (!found && !quoted && word.includes(':')) {
            ctx.error(`\`${word}\` — an option needs a value, e.g. \`for:3\``);
            continue;
          }
          if (!found) {
            text.push(word);
            continue;
          }
          nameOption(found[1], found[2], out, ctx);
        }
        if (text.length) {
          ctx.error(`\`${text.join(' ')}\` — \`[names]\` sets how the name cards after it look, so it takes only options; a card is \`[name TITLE | SUBTITLE]\``);
        }
        if (!given.length) ctx.error('`[names]` needs options, e.g. `[names accent:#01a1ff at:upper for:3]`');
        return out;
      },
      look(args, ctx) {
        const file = fileName(args);
        if (!file) return ctx.error('`[look]` needs a look file, e.g. `[look looks/show.look]`');
        return { file };
      },
      overlay(args, ctx) {
        const out: Record<string, unknown> = {};
        let file: string | undefined;
        for (const word of words(args)) {
          // The picture is the first word that isn't one of the options, a colon in its name or not.
          const pair = file === undefined && !OVERLAY_KEYS.includes(keyed(word)?.[0] ?? '') ? null : keyed(word);
          if (!pair) {
            if (file === undefined) file = fileName(word);
            else ctx.error(`\`${word}\` — an overlay is one picture, e.g. \`[overlay logo.png at:top-right size:0.12]\`; quote a name with spaces`);
            continue;
          }
          const [key, value] = pair;
          if (key === 'at') {
            const at = overlayAt(value, ctx);
            if (at !== null) out.at = at;
          } else if (key === 'size') {
            const n = NUMBER.test(value) ? Number(value) : NaN;
            if (!Number.isFinite(n) || n <= 0 || n > 1) ctx.error(`\`size:${value}\` — a share of the picture's width, above 0 and up to 1`);
            else out.size = n;
          } else if (key === 'for') {
            const s = seconds(value);
            if (!Number.isFinite(s) || s <= 0) ctx.error(`\`for:${value}\` — seconds, above 0`);
            else out.for = s;
          } else if (key === 'opacity') {
            const n = number(value, 0, 1, 'opacity', ctx);
            if (n !== null) out.opacity = n;
          } else {
            ctx.error(`\`${key}:\` isn't an overlay option` + ctx.suggest(key, OVERLAY_KEYS) +
              ' — use ' + OVERLAY_KEYS.map((k) => `\`${k}:\``).join(', '));
          }
        }
        if (!file) {
          return ctx.error('`[overlay]` needs a picture, e.g. `[overlay logo.png at:top-right size:0.12]`, or `[overlay off]`');
        }
        if (file.toLowerCase() === 'off') {
          if (Object.keys(out).length) ctx.error('`[overlay off]` ends the overlays showing; it takes no options');
          return { off: true };
        }
        return { file, ...out };
      },
      camera(args, ctx) {
        const camera = oneRecording('camera', args, '[camera CAM2]', ctx);
        return camera === null ? undefined : { camera: camera.toLowerCase() === AUTO ? AUTO : camera };
      },
      sound(args, ctx) {
        // The recording is the first word that isn't `under:` or `at:`, a colon in its name or not.
        const out: Record<string, unknown> = {};
        const named: string[] = [];
        for (const word of words(args)) {
          const pair = !named.length && !SOUND_KEYS.includes(keyed(word)?.[0] ?? '') ? null : keyed(word);
          if (!pair) {
            named.push(word);
            continue;
          }
          const [key, value] = pair;
          if (key === 'under') {
            const n = number(value, -60, 0, 'under', ctx);
            if (n !== null) out.under = n;
          } else if (key === 'at') {
            // Where the file starts on the recording's timeline (the take's, in a take): seconds or m:ss, before
            // the recording's start with a minus.
            const n = signedSeconds(value);
            if (Number.isFinite(n)) out.at = n;
            else ctx.error(`\`at:${value}\` — where the file starts on the recording's timeline: seconds or m:ss, e.g. ` +
              '`at:12.5`, or `at:-3` for a file started before it');
          } else {
            ctx.error(`\`${key}:\` isn't a sound option` + ctx.suggest(key, SOUND_KEYS) + ' — use `under:` or `at:`');
          }
        }
        if (named.length !== 1 || !fileName(named[0])) {
          ctx.error(named.length > 1
            ? `\`[sound ${args.trim()}]\` — one recording at a time, e.g. \`[sound best]\`; quote a label with spaces`
            : '`[sound]` needs a recording, e.g. `[sound best]`, or a file of sound: `[sound mix.wav under:-14]`');
          return undefined;
        }
        const sound = fileName(named[0]);
        return { sound: SOUNDS.includes(sound.toLowerCase()) ? sound.toLowerCase() : sound, ...out };
      },
      grade(args, ctx) {
        const out: Record<string, unknown> = {};
        const given = words(args);
        for (const word of given) {
          const pair = keyed(word);
          if (!pair) {
            const bare = word.toLowerCase();
            if ((bare === 'log' || bare === 'off') && !(bare in out)) out[bare] = true;
            else ctx.error(`\`${word}\` — a grade is \`log\`, \`off\`, \`lut:FILE.cube\`, or ` +
              GRADE_KEYS.filter((k) => k !== 'lut').map((k) => `\`${k}:\``).join(', ') + ctx.suggest(bare, ['log', 'off']));
            continue;
          }
          const [key, value] = pair;
          if (key === 'lut') {
            if (!fileName(value)) ctx.error('`lut:` needs a LUT file, e.g. `lut:looks/warm.cube`');
            else out.lut = fileName(value);
          } else if (key === 'camera') {
            if (!fileName(value)) ctx.error('`camera:` needs a recording of the take, e.g. `camera:CAM2`');
            else out.camera = fileName(value);
          } else if (key in GRADE_KNOBS) {
            const [min, max] = GRADE_KNOBS[key];
            const n = number(value, min, max, key, ctx);
            if (n !== null) out[key] = n;
          } else {
            ctx.error(`\`${key}:\` isn't a grade option` + ctx.suggest(key, GRADE_KEYS) +
              ' — use ' + GRADE_KEYS.map((k) => `\`${k}:\``).join(', ') + ', `log` or `off`');
          }
        }
        if (!given.length) {
          ctx.error('`[grade]` needs how, e.g. `[grade log]`, `[grade lut:looks/warm.cube]`, `[grade saturation:1.2]` or `[grade off]`');
          return;
        }
        if (out.off && Object.keys(out).some((k) => k !== 'off' && k !== 'camera')) {
          ctx.error('`[grade off]` ends the grade; it takes no other options than `camera:`');
          return;
        }
        return out;
      },
      output(args, ctx) {
        const out: Record<string, unknown> = {};
        for (const word of words(args)) {
          const pair = keyed(word);
          if (!pair) {
            if (ASPECTS.includes(word.toLowerCase()) && !('aspect' in out)) out.aspect = word.toLowerCase();
            else ctx.error(`\`${word}\` isn't a size — sizes: ${ASPECTS.join(', ')}`);
            continue;
          }
          const [key, value] = pair;
          if (key === 'size') {
            const found = /^(\d+)x(\d+)$/i.exec(value);
            if (!found || Number(found[1]) % 2 || Number(found[2]) % 2) {
              ctx.error(`\`size:${value}\` — two even numbers of pixels, e.g. \`size:1080x1920\``);
            } else {
              out.width = Number(found[1]);
              out.height = Number(found[2]);
            }
          } else if (key === 'loud') {
            const n = number(value, -40, -5, 'loud', ctx);
            if (n !== null) out.loud = n;
          } else {
            ctx.error(`\`${key}:\` isn't an output option` + ctx.suggest(key, ['size', 'loud']) + ' — use `size:WxH` and `loud:LUFS`');
          }
        }
        if (!words(args).length) ctx.error('`[output]` needs what to make, e.g. `[output 9:16 loud:-14]`');
        return out;
      },
    },
    finalize(scene, ctx) {
      const names = new Set(Object.keys(scene.characters));
      const roster = [...names].join(', ') || 'none declared';
      const whoOk = (who: string) => FOLLOWS.includes(who) || names.has(who);
      const whoHint = (who: string) => `\`follow:${who}\` — follow a character (${roster}) or one of ${FOLLOWS.join(', ')}`;
      const add = (to: FrameKey[], more: FrameKey[]) => {
        for (const k of more) to.push(k);
      };
      // Cameras and microphones are a take's: they are named after `[source take:NAME]`.
      let take = false;
      const needsTake = (said: string) =>
        `\`${said}\` — cameras and microphones are recordings of a take: cut from one first, \`[source take:NAME]\``;
      // A character's microphone is a label like any other: `[`, `]` and `%` written as in `[source]`.
      for (const character of Object.values(scene.characters) as Array<{ mic?: unknown }>) {
        if (typeof character.mic === 'string') character.mic = fileName(character.mic);
      }
      // A character's face, to tell it from the others by: a moment it is seen, where it sits, both, or a still.
      for (const [name, character] of Object.entries(scene.characters) as Array<[string, { face?: unknown }]>) {
        if (typeof character.face !== 'string') continue;
        const face = faceOf(character.face);
        if (typeof face === 'string') {
          const line = scene.index.character[name]?.line ?? 1;
          ctx.problem({ type: 'mark', line, kind: 'face', data: {} } as unknown as Item, face);
        } else character.face = face;
      }
      // A script cut from a take anywhere takes no line from a file of its own, wherever that line is.
      const takeScript = scene.items.some((item) => item.type === 'mark' && item.kind === 'source' && 'take' in item.data);
      for (const item of scene.items) {
        if (item.type === 'mark' && item.kind === 'source') take = 'take' in item.data;
        if (item.type === 'mark' && !take && item.kind === 'camera') {
          ctx.problem(item, needsTake(`[camera ${(item.data as { camera: string }).camera}]`));
        }
        // Outside a take, `[sound FILE]` is a file of sound on the recording's timeline, and `[sound best]` the
        // recording's own sound again; mixing microphones is a take's.
        // In a take, `[sound FILE]` with `under:` or `at:` is a file of sound on the take's timeline, named by its
        // ending or its path; a label is one of the take's own recordings, which take neither.
        if (item.type === 'mark' && item.kind === 'sound') {
          const data = item.data as { sound: string; under?: number; at?: number };
          const unfiled = SOUNDS.includes(data.sound) || (take && !SOUND_FILE.test(data.sound));
          const own = take ? "the take's own sound" : "the recording's own sound";
          const named = take && !SOUNDS.includes(data.sound)
            ? `; \`${data.sound}\` is read as a recording of the take: name a file of sound with its ending (\`.wav\`)` : '';
          if (!take && data.sound === 'mix') ctx.problem(item, needsTake('[sound mix]'));
          else if (data.under !== undefined && unfiled) {
            ctx.problem(item, `\`under:${data.under}\` plays ${own} under a file of sound, as in ` +
              '`[sound mix.wav under:-14]`' + named);
          }
          if (data.at !== undefined && unfiled) {
            ctx.problem(item, `\`at:${data.at}\` says where a file of sound starts on the ${take ? "take's" : "recording's"} ` +
              'timeline, as in `[sound mix.wav at:12.5]`' + named);
          }
        }
        if (item.type === 'mark' && !take && item.kind === 'grade' && (item.data as { camera?: string }).camera !== undefined) {
          ctx.problem(item, needsTake(`camera:${(item.data as { camera: string }).camera}`));
        }
        if (item.type === 'line') {
          const o = item.overrides as { camera?: string; sound?: string };
          // A label on a line is one word, with `[`, `]` and `%` written as in `[source]`.
          if (typeof o.camera === 'string') o.camera = o.camera.toLowerCase() === AUTO ? AUTO : fileName(o.camera);
          if (typeof o.sound === 'string') {
            o.sound = SOUNDS.includes(o.sound.toLowerCase()) ? o.sound.toLowerCase() : fileName(o.sound);
          }
          for (const key of ['camera', 'sound'] as const) {
            if (!take && o[key] !== undefined) ctx.problem(item, needsTake(`${key}:${o[key]}`));
            else if (typeof o[key] === 'string' && /\s/.test(o[key] as string)) {
              const label = o[key] as string;
              ctx.problem(item, `\`${key}:${label}\` — a label on a line is one word: quote it in a mark ` +
                `(\`[${key} "${label}"]\`), or write a pattern that fits it (\`${key}:${label.replace(/\s+/g, '.')}\`)`);
            }
          }
          if (typeof (o as { grade?: unknown }).grade === 'string') {
            const g = (o as { grade: string }).grade;
            if (['off', 'log'].includes(g.toLowerCase())) (o as { grade: string }).grade = g.toLowerCase();
            else if (LUT.test(fileName(g))) (o as { grade: string }).grade = fileName(g);
            else ctx.problem(item, `\`grade:${g}\` — a line's grade is \`off\`, \`log\` or a LUT file, e.g. \`grade:looks/warm.cube\``);
          }
          if (typeof (o as { settle?: unknown }).settle === 'string') {
            // How long the line's first settled frame is held: `auto`, `no`, or seconds.
            const said = (o as { settle: string }).settle;
            const held = said.trim().toLowerCase() === 'no' ? 'no' : settled(said);
            if (held === null) {
              ctx.problem(item, `\`settle:${said}\` — a line's settle is \`auto\` (hold its first frame until the picture ` +
                `settles), \`no\`, or seconds above 0 and up to ${SETTLE_MOST}`);
            } else (o as { settle: unknown }).settle = held;
          }
          if (typeof (o as { source?: unknown }).source === 'string') {
            // One line cut from another recording, written as in `[source]`: a file, not a take.
            const said = (o as { source: string }).source;
            const t = o as { start?: number; end?: number };
            if (/^take:/i.test(said.trim())) {
              ctx.problem(item, `\`source:${said}\` — a line's own source is a recording file; a take is the script's ` +
                '`[source take:NAME]`');
            } else if (takeScript) {
              ctx.problem(item, `\`source:${said}\` — a short is cut from a take or from recordings, not both: this ` +
                "script's lines are the take's");
            } else if (t.start === undefined || t.end === undefined) {
              ctx.problem(item, `\`source:${said}\` names the recording a line is cut from: give it \`start:\` and \`end:\` too`);
            } else (o as { source: string }).source = fileName(said);
          }
          for (const segment of item.segments) {
            if (segment.type === 'mark' && segment.kind === 'grade') {
              ctx.problem(item, 'a grade is set between lines (`[grade …]`) or on a line (`grade:`), not at a word');
            }
            if (segment.type === 'mark' && (segment.kind === 'camera' || segment.kind === 'sound')) {
              ctx.problem(item, `a ${segment.kind} is set between lines (\`[${segment.kind} …]\`) or on a line ` +
                `(\`${segment.kind}:…\`), not at a word`);
            }
          }
        }
        if (item.type === 'mark') {
          if (item.kind === 'key') ctx.problem(item, 'a key belongs inside a line, before the word it falls at: `HOST: and then <key zoom:1.3> this`');
          const follow = (item.data as { follow?: string }).follow;
          if (item.kind === 'frame' && follow !== undefined && !whoOk(follow)) ctx.problem(item, whoHint(follow));
          continue;
        }
        if (item.type !== 'line') continue;
        const line = item as LineItem;
        const o = line.overrides as Record<string, unknown>;
        const ease = ((o.ease as string | undefined) ?? 'in-out') as Ease;
        const keys: FrameKey[] = [];
        // A line's own keys: held, moved from start to end, or pinned to seconds into it.
        for (const key of ['zoom', 'x', 'y'] as const) {
          if (typeof o[key] !== 'string') continue;
          const found = keysOf(key, o[key] as string, ease);
          if (typeof found === 'string') ctx.problem(item, found);
          else add(keys, found);
          delete o[key];
        }
        if (typeof o.offset === 'string') {
          if (keys.some((k) => k.property === 'x' || k.property === 'y')) ctx.problem(item, 'give a line `offset:` or `x:`/`y:`, not both');
          const found = offsetKeys(o.offset, ease);
          if (typeof found === 'string') ctx.problem(item, found);
          else add(keys, found);
          delete o.offset;
        }
        delete o.ease;
        if (typeof o.follow === 'string') {
          if (!whoOk(o.follow)) ctx.problem(item, whoHint(o.follow));
          keys.push({ property: 'follow', value: o.follow, at: { seconds: 0 }, ease: 'hold' });
          delete o.follow;
        }
        // The line's own keys in time order, its end last (a stable sort keeps zoom, x, y, follow in that order).
        const when = (k: FrameKey) => ('seconds' in k.at ? k.at.seconds : Infinity);
        keys.sort((a, b) => (when(a) === when(b) ? 0 : when(a) < when(b) ? -1 : 1));
        // Then keys pinned to words, in word order: each falls before the word its mark stands before.
        let said = 0;
        for (const segment of line.segments) {
          if (segment.type === 'text') said += segment.text.split(/\s+/).filter(Boolean).length;
          if (segment.type === 'mark' && (segment.kind === 'look' || segment.kind === 'names')) {
            ctx.problem(item, segment.kind === 'look'
              ? 'a look is set between lines, not inside one: `[look looks/show.look]` on a line of its own'
              : 'how name cards look is set between lines, not inside one: `[names for:3]` on a line of its own');
          }
          if (segment.type === 'mark' && segment.kind === 'frame') {
            const follow = (segment.data as { follow?: string }).follow;
            if (follow !== undefined && !whoOk(follow)) ctx.problem(item, whoHint(follow));
            if ((segment.data as { fit?: string }).fit !== undefined) {
              ctx.problem(item, 'where the whole picture sits is set between lines (`[frame fit:top]`) or on a line (`fit:top`), not at a word');
            }
          }
          if (segment.type !== 'mark' || segment.kind !== 'key') continue;
          const at: KeyAt = { word: said };
          segment.data.at = at;
          for (const k of (segment.data.keys as Array<Omit<FrameKey, 'at'>>) ?? []) {
            if (k.property === 'follow' && !whoOk(String(k.value))) ctx.problem(item, whoHint(String(k.value)));
            keys.push({ property: k.property, value: k.value, at, ease: k.ease });
          }
        }
        if (keys.length) line.keys = keys;
        const t = o as { start?: number; end?: number; in?: number; out?: number };
        if ((t.in !== undefined || t.out !== undefined) && (t.start === undefined || t.end === undefined)) {
          ctx.problem(item, '`in:` and `out:` trim a line placed in a recording: give it `start:` and `end:` too');
          continue;
        }
        const first = t.in ?? t.start;
        const last = t.out ?? t.end;
        if (t.in !== undefined && t.start !== undefined && t.in < t.start) {
          ctx.problem(item, `\`in:\` (${t.in}) is before the line's \`start:\` (${t.start})`);
        }
        if (t.out !== undefined && t.end !== undefined && t.out > t.end) {
          ctx.problem(item, `\`out:\` (${t.out}) is after the line's \`end:\` (${t.end})`);
        }
        if ((t.in !== undefined || t.out !== undefined) && first !== undefined && last !== undefined && last <= first) {
          ctx.problem(item, `\`out:\` (${last}) must come after \`in:\` (${first})`);
        }
        // One message for keys past the end, however many there are.
        const late = keys.find((k) => 'seconds' in k.at && first !== undefined && last !== undefined && k.at.seconds > last - first);
        if (late && 'seconds' in late.at && first !== undefined && last !== undefined) {
          ctx.problem(item, `a key at ${late.at.seconds} s falls after the line ends (it plays ${+(last - first).toFixed(3)} s)`);
        }
      }
    },
  };
}
