import { ConvPlugin, DirectiveContext } from '../plugin';
import { num, str, time } from '../schema';

/** The sizes a short is made at: tall, square, a little tall, wide, or the recording's own. */
export const ASPECTS = ['9:16', '1:1', '4:5', '16:9', 'original'];
/** Who a frame follows when it isn't a character: every face, the group, the middle, the whole picture. */
export const FOLLOWS = ['faces', 'group', 'centre', 'wide', 'fit'];
/** How one line joins the next. */
export const JOINS = ['cut', 'dissolve', 'dip', 'whip'];
/** How captions are shown. */
export const CAPTIONS = ['pop', 'lines', 'off'];

const FRAME_KEYS = ['follow', 'zoom', 'x', 'y', 'hold'];

/** Words split on spaces and commas outside quotes, the quotes taken off: `"a b":1` is one word. */
function words(args: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quote: string | null = null;
  for (const ch of args) {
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

/** `key:value`, split on the last colon so a quoted phrase may hold one. A size like `9:16` is not a key. */
function keyed(word: string): [string, string] | null {
  if (/^\d+:\d+$/.test(word)) return null;
  const i = word.lastIndexOf(':');
  if (i <= 0) return null;
  return [word.slice(0, i), word.slice(i + 1)];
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

function seconds(value: string): number {
  if (value.includes(':')) {
    return value.split(':').reduce((total, part) => (part.trim() === '' ? NaN : total * 60 + Number(part)), 0);
  }
  return value.trim() === '' ? NaN : Number(value);
}

/** The keys a frame takes, on `[frame …]` and on a line: who it follows, how close, where, how long it holds. */
function frameKey(key: string, value: string, ctx: DirectiveContext, out: Record<string, unknown>): void {
  if (key === 'follow') out.follow = value;
  else if (key === 'zoom') out.zoom = number(value, 1, 8, 'zoom', ctx) ?? undefined;
  else if (key === 'x' || key === 'y') out[key] = number(value, -1, 1, key, ctx) ?? undefined;
  else if (key === 'hold') out.hold = number(value, 0, 60, 'hold', ctx) ?? undefined;
}

/**
 * Cutting a recording, as a script: the lines placed in it (`[source FILE]`, `start:`, `end:`) are the
 * cut list, in the order they are written, and these say how each is shown.
 *
 * - `in:` / `out:` on a line trim it, inside its `start:` and `end:`.
 * - `[frame 9:16 follow:HOST zoom:1.3 x:-0.2 y:0 hold:2]` frames the picture from here on; `wide`, `fit`,
 *   `faces`, `group` and `centre` may stand alone for `follow:`. The same keys go on a line for that line.
 * - `[cut]`, `[join dissolve for:0.4]` — how the next line follows the last (`transition` is a track).
 * - `[recipe conversation]`, `[recipe talking:1 laughing:0.6 "someone pointing at a screen":0.4]` — what
 *   to look for in the picture and the sound, by name or in words, and how much each counts.
 * - `[captions pop font:"Inter Bold" size:72 colour:#ffffff highlight:#01a1ff]`, `[captions off]`.
 * - `[output 9:16 size:1080x1920 loud:-14]` — what is made.
 */
export function edit(): ConvPlugin {
  return {
    name: 'edit',
    keys: {
      line: {
        in: time(),
        out: time(),
        follow: str(),
        zoom: num(1, 8),
        x: num(-1, 1),
        y: num(-1, 1),
        hold: num(0, 60),
      },
    },
    directives: {
      frame(args, ctx) {
        const out: Record<string, unknown> = {};
        for (const word of words(args)) {
          const pair = keyed(word);
          if (pair) {
            const [key, value] = pair;
            if (!FRAME_KEYS.includes(key)) {
              ctx.error(
                `\`${key}:\` isn't a frame option` + ctx.suggest(key, FRAME_KEYS) +
                  ` — use ${FRAME_KEYS.map((k) => `\`${k}:\``).join(', ')}`
              );
            } else {
              frameKey(key, value, ctx, out);
            }
          } else if (ASPECTS.includes(word.toLowerCase()) && !('aspect' in out)) {
            out.aspect = word.toLowerCase();
          } else if (/^\d+:\d+$/.test(word)) {
            ctx.error(`\`${word}\` isn't a size — sizes: ${ASPECTS.join(', ')}`);
          } else if (FOLLOWS.includes(word.toLowerCase()) && !('follow' in out)) {
            out.follow = word.toLowerCase();
          } else {
            ctx.error(
              `\`${word}\` — a frame takes a size (${ASPECTS.join(', ')}), one of ${FOLLOWS.join(', ')}, ` +
                `or \`follow:WHO\`, \`zoom:N\`, \`x:N\`, \`y:N\`, \`hold:S\``
            );
          }
        }
        for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
        if (!words(args).length) {
          ctx.error('`[frame]` needs how to frame, e.g. `[frame 9:16 follow:HOST]`, `[frame wide]` or `[frame zoom:1.4]`');
        }
        return out;
      },
      cut(args, ctx) {
        if (args.trim()) ctx.error('`[cut]` stands alone; for anything else use `[join dissolve for:0.4]`');
        return { kind: 'cut' };
      },
      join(args, ctx) {
        let kind: string | null = null;
        let length: number | undefined;
        for (const word of words(args)) {
          const pair = keyed(word);
          if (pair && pair[0] === 'for') {
            const s = seconds(pair[1]);
            if (!Number.isFinite(s) || s <= 0 || s > 10) ctx.error(`\`for:${pair[1]}\` — seconds, above 0 and up to 10`);
            else length = s;
          } else if (pair) {
            ctx.error(`\`${pair[0]}:\` isn't a join option — use \`[join dissolve for:0.4]\``);
          } else if (JOINS.includes(word.toLowerCase()) && kind === null) {
            kind = word.toLowerCase();
          } else {
            ctx.error(`\`${word}\` isn't a join` + ctx.suggest(word.toLowerCase(), JOINS) + ` — joins: ${JOINS.join(', ')}`);
          }
        }
        if (kind === null) {
          if (!words(args).length) ctx.error(`\`[join]\` needs how, e.g. \`[join dissolve for:0.4]\` — joins: ${JOINS.join(', ')}`);
          return;
        }
        if (kind === 'cut') {
          if (length !== undefined) ctx.error('a cut takes no time: `[cut]` or `[join cut]`');
          return { kind };
        }
        return { kind, for: length ?? 0.5 };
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
          const pair = keyed(word);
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
            else ctx.error(`\`${word}\` isn't a caption style` + ctx.suggest(word.toLowerCase(), CAPTIONS) + ` — styles: ${CAPTIONS.join(', ')}`);
            continue;
          }
          const [key, value] = pair;
          if (key === 'font') out.font = value;
          else if (key === 'size') out.size = number(value, 8, 400, 'size', ctx) ?? undefined;
          else if (key === 'colour' || key === 'color' || key === 'highlight') {
            if (!/^#?[0-9a-f]{6}$/i.test(value)) ctx.error(`\`${key}:${value}\` — a colour is six hex digits, e.g. \`#01a1ff\``);
            else out[key === 'highlight' ? 'highlight' : 'colour'] = '#' + value.replace('#', '').toLowerCase();
          } else {
            ctx.error(`\`${key}:\` isn't a caption option` + ctx.suggest(key, ['font', 'size', 'colour', 'highlight']) +
              ' — use `font:`, `size:`, `colour:`, `highlight:`');
          }
        }
        for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
        if (!words(args).length) ctx.error(`\`[captions]\` needs a style or options — styles: ${CAPTIONS.join(', ')}`);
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
      for (const item of scene.items) {
        if (item.type === 'mark' && item.kind === 'frame') {
          const follow = (item.data as { follow?: string }).follow;
          if (follow !== undefined && !FOLLOWS.includes(follow) && !names.has(follow)) {
            ctx.problem(item, `\`follow:${follow}\` — follow a character (${[...names].join(', ') || 'none declared'}) ` +
              `or one of ${FOLLOWS.join(', ')}`);
          }
          continue;
        }
        if (item.type !== 'line') continue;
        const o = item.overrides as { start?: number; end?: number; in?: number; out?: number; follow?: string };
        if ((o.in !== undefined || o.out !== undefined) && (o.start === undefined || o.end === undefined)) {
          ctx.problem(item, '`in:` and `out:` trim a line placed in a recording: give it `start:` and `end:` too');
          continue;
        }
        const first = o.in ?? o.start;
        const last = o.out ?? o.end;
        if (o.start !== undefined && first !== undefined && first < o.start) {
          ctx.problem(item, `\`in:\` (${first}) is before the line's \`start:\` (${o.start})`);
        }
        if (o.end !== undefined && last !== undefined && last > o.end) {
          ctx.problem(item, `\`out:\` (${last}) is after the line's \`end:\` (${o.end})`);
        }
        if ((o.in !== undefined || o.out !== undefined) && first !== undefined && last !== undefined && last <= first) {
          ctx.problem(item, `\`out:\` (${last}) must come after \`in:\` (${first})`);
        }
        if (o.follow !== undefined && !FOLLOWS.includes(o.follow) && !names.has(o.follow)) {
          ctx.problem(item, `\`follow:${o.follow}\` — follow a character (${[...names].join(', ')}) or one of ${FOLLOWS.join(', ')}`);
        }
      }
    },
  };
}
