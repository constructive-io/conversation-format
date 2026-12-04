import { ConvPlugin } from '../plugin';
import { time } from '../schema';

/**
 * Where a line was said in a recording, for a script written from one.
 *
 * `[source FILE]` says which recording the lines after it come from. A mark:
 * `{ "file": "talk.mp4" }`. A line's `start:` and `end:` say when, in that
 * recording, it starts and ends: `HOST[start:1:02.5, end:1:09]: …` (`from:` is
 * `start:`, as everywhere). A player
 * or an editor uses them to play, cut or find the line in the recording; a
 * renderer that says lines aloud ignores them. A `[`, `]` or `%` in the file
 * name is written `%5B`, `%5D` or `%25`; no other `%` is read specially.
 *
 * `[source take:NAME]` cuts from a take instead, several recordings of one moment on one timeline: a mark
 * `{ "take": "panel-01" }`, and `start:` and `end:` are in the take's time (§11.5). A file whose name starts
 * with `take:` is written `./take:…`.
 */
export function source(): ConvPlugin {
  return {
    name: 'source',
    keys: { line: { start: time(), end: time() } },
    directives: {
      source(args, ctx) {
        const file = args.trim().replace(/%(25|5B|5D)/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
        if (!file) return ctx.error('`[source]` needs the recording, e.g. `[source talk.mp4]`');
        // A take: several recordings of one moment, cameras and microphones, on one timeline (§11.5).
        if (/^take:/i.test(file)) {
          const take = file.slice(5).trim();
          if (!take) return ctx.error('`[source take:]` needs the take\'s name, e.g. `[source take:panel-01]`');
          return { take };
        }
        return { file };
      },
    },
    finalize(scene, ctx) {
      for (const item of scene.items) {
        if (item.type !== 'line') continue;
        const { start, end } = item.overrides as { start?: number; end?: number };
        if (start !== undefined && end !== undefined && end <= start) {
          ctx.problem(item, `\`end:\` (${end}) must come after \`start:\` (${start})`);
        }
        if ((start === undefined) !== (end === undefined)) {
          ctx.problem(item, 'a line placed in a recording needs both `start:` and `end:`');
        }
      }
    },
  };
}
