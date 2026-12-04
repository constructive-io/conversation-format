/**
 * Markers inside one line of dialogue:
 *
 *   DAN: calm about it <break 0.5> and then it hit me.
 *   DAN: I hear you, {excited: but this changes everything!}
 *   DAN: {whisper, reverb:cathedral: come here} <sfx DOOR> {firm: we need to talk}.
 *   DAN: Three things matter. <slide reasons step:1> The first is time.
 *   DAN: Our {CVSS|C V S S} score fell {19x|nineteen times}.
 */
// A span's prefix is a list of `key` / `key:value` tokens ended by ONE colon
// before the text. It is matched token by token: `reverb:cathedral` is itself
// a key:value, so "everything up to the first colon" would cut it in half.
const TOKEN = String.raw`[a-zA-Z_][\w.-]*(?::[a-zA-Z0-9_.+-]+)?`;
const PREFIX = String.raw`(?:${TOKEN}\s*,\s*)*${TOKEN}`;
const INLINE = String.raw`<break\s+([\d.]+)>|<([\d.]+)>|<sfx\s+([A-Z][A-Z0-9_-]*)(?:\s+([^>]*))?>|\{(${PREFIX}):([^{}]*)\}`;

// `{written|said}`: a word as it is shown, and as it is said. Not a marker: it
// never splits a line, and is read inside the text between markers.
const RESPELT = /\{([^{}|]*)\|([^{}|]*)\}/g;

/** Text as it is said, and as it is shown: `{CVSS|C V S S}` is "C V S S", and "CVSS". */
export function respelt(text: string): { said: string; shown: string } {
  if (!text.includes('|')) return { said: text, shown: text };
  const side = (which: 1 | 2) =>
    text
      .replace(RESPELT, (whole, written: string, said: string) =>
        !written.trim() && !said.trim() ? whole : (which === 1 ? written : said).trim())
      .split(/\s+/)
      .filter(Boolean)
      .join(' ');
  return { said: side(2), shown: side(1) };
}

/** A text segment, said as its respellings say, with `shown` when that differs. */
function textSegment(text: string, raw?: string): RawSegment {
  const { said, shown } = respelt(text);
  return { type: 'text', text: said, ...(raw !== undefined ? { raw } : {}), ...(shown !== said ? { shown } : {}) };
}

export interface RawSegment {
  type: 'text' | 'break' | 'sfx' | 'mark';
  text?: string;
  seconds?: number;
  sound?: string;
  /** the directive a mark is made by (`slide`) */
  kind?: string;
  /** span override text (`whisper, reverb:hall`), sfx play text, or what a mark's directive is given */
  raw?: string;
  /** a text segment as it is shown, when that is not as it is said (`{CVSS|C V S S}`) */
  shown?: string;
}

/**
 * `marks` are the directives that may be written inside a line (`<slide ID>`).
 * Any other `<word …>` stays what it always was: words.
 */
export function splitSegments(text: string, marks: string[] = []): RawSegment[] {
  const names = marks.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(names ? String.raw`${INLINE}|<(${names})(?:\s+([^>]*))?>` : INLINE, 'g');
  const out: RawSegment[] = [];
  let pos = 0;
  let m: RegExpExecArray | null;
  let any = false;
  while ((m = re.exec(text))) {
    any = true;
    const before = text.slice(pos, m.index);
    if (before.trim()) out.push(textSegment(before.trim()));
    const [, breakA, breakB, sfx, sfxArgs, spanKeys, spanText, mark, markArgs] = m;
    if (breakA !== undefined || breakB !== undefined) {
      out.push({ type: 'break', seconds: Number(breakA ?? breakB) });
    } else if (sfx !== undefined) {
      out.push({ type: 'sfx', sound: sfx, raw: sfxArgs ?? '' });
    } else if (mark !== undefined) {
      out.push({ type: 'mark', kind: mark, raw: (markArgs ?? '').trim() });
    } else if (spanText.trim()) {
      out.push(textSegment(spanText.trim(), spanKeys));
    }
    pos = m.index + m[0].length;
  }
  if (!any) return [textSegment(text)];
  const rest = text.slice(pos);
  if (rest.trim()) out.push(textSegment(rest.trim()));
  const folded = foldPunctuation(out);
  return folded.length ? folded : [textSegment(text)];
}

/**
 * A fragment of bare punctuation beside a span — the "." in `{firm: talk}.` —
 * joins the text before it rather than being spoken on its own. A mark takes
 * no room, so the text before a mark is the text before what follows it.
 */
function foldPunctuation(segments: RawSegment[]): RawSegment[] {
  const out: RawSegment[] = [];
  for (const seg of segments) {
    let at = out.length - 1;
    while (at >= 0 && out[at].type === 'mark') at--;
    const prev = out[at];
    if (seg.type === 'text' && !/[\p{L}\p{N}]/u.test(seg.text) && prev?.type === 'text') {
      const shown = prev.shown !== undefined || seg.shown !== undefined
        ? (prev.shown ?? prev.text) + (seg.shown ?? seg.text) : undefined;
      out[at] = { ...prev, text: prev.text + seg.text, ...(shown !== undefined ? { shown } : {}) };
      continue;
    }
    out.push(seg);
  }
  return out;
}

