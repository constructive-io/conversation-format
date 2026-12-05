# @conversation/spec

<p align="center" width="100%">
  <img height="250" src="https://raw.githubusercontent.com/constructive-io/constructive/refs/heads/main/assets/outline-logo.svg" />
</p>

<p align="center" width="100%">
  <a href="https://github.com/constructive-io/conversation-format/actions/workflows/run-tests.yaml">
    <img height="20" src="https://github.com/constructive-io/conversation-format/actions/workflows/run-tests.yaml/badge.svg" />
  </a>
  <a href="https://github.com/constructive-io/conversation-format/blob/main/LICENSE"><img height="20" src="https://img.shields.io/badge/license-MIT-blue.svg"/></a>
  <a href="https://www.npmjs.com/package/@conversation/spec"><img height="20" src="https://img.shields.io/github/package-json/v/constructive-io/conversation-format?filename=packages%2Fparser%2Fpackage.json"/></a>
</p>

The reference parser for [`.conv`](../../SPEC.md): text in, a JSON-shaped scene
out. No dependencies, no filesystem, runs anywhere.

## Install

```sh
npm install @conversation/spec
```

## Parse

```ts
import { ConvError, parse } from '@conversation/spec';

try {
  const scene = parse(text, { source: 'attic.conv' });
  scene.characters; // { ALICE: { persona: 'alice' }, … }
  scene.sounds;     // { RAIN: { file: 'sounds/rain.wav', loop: true, track: 'ambience' }, … }
  scene.items;      // lines, pauses, cues, track directives and marks, in order
} catch (e) {
  if (e instanceof ConvError) console.error(e.message); // every problem, with fixes
}
```

| Option | |
|---|---|
| `source` | a name for messages; also the `from` passed to the include resolver |
| `strict` | `true` (default) throws `ConvError`; `false` returns problems in `scene.problems` |
| `plugins` | defaults to `defaultPlugins` |
| `include` | an `IncludeResolver` for `@include` |

The scene's shape is described in [SPEC.md §13](../../SPEC.md#13-the-parsed-scene)
and typed in `Scene`, `Item` and `Segment`.

## Includes

The parser never reads files. `@include` goes through a resolver you pass in:

```ts
import { memoryResolver, parse } from '@conversation/spec';

parse(text, { include: memoryResolver({ studio: studioBankText }) });
```

A resolver is one function — `resolve(ref, from)` returns `{ id, text }` or
`{ tried }` — plus an optional `list()` for suggestions. The CLI package has a
filesystem one.

## Plugins

Everything beyond the core grammar is a plugin. The defaults:

| Plugin | Adds |
|---|---|
| `effects()` | `reverb`, `reverb-mix`, `delay`, `delay-feedback`, `delay-mix`, `compress` |
| `slides()` | `[slide ID step:N]`, and `<slide ID step:N>` inside a line |
| `edit()` | cutting a recording: `in:`/`out:` and framing keys (`follow:`, `zoom:`, `x:`, `y:`, `offset:`, `ease:`, `hold:`) and `fit:` on lines, `source:` and `caption:` on lines, `<key …>` at a word; `[frame …]`, `[cut]`, `[join …]` (with `settle`; `settle:` on lines), `[recipe …]`, `[captions …]`, `[name …]`, `[names …]`, `[overlay …]`, `[look …]`, `[grade …]`, `[output …]`; for a take (`[source take:NAME]`), `camera:` and `sound:` on lines, `mic:` on characters, `[camera …]` and `[sound best\|mix\|LABEL]`; `[sound FILE under:DB at:T]`, in a take too; `grade:` on lines; `face:` on characters (a moment, a seat, both, or a still) |
| `speakers()` | `[speakers …]`; `name:` and `title:` on characters |
| `video()` | the `video` track and `[video CLIP]` |

Pass your own alongside them:

```ts
import { ConvPlugin, defaultPlugins, edit, effects, num, parse, slides, source, speakers, str, video } from '@conversation/spec';

const chapters: ConvPlugin = {
  name: 'chapters',
  // [chapter The Attic] -> { type: 'mark', kind: 'chapter', data: { title: 'The Attic' } }
  directives: {
    chapter(args, ctx) {
      if (!args) return ctx.error('`[chapter]` needs a title');
      return { title: args };
    },
  },
  // DAN[rate:0.9]: …  — validated, coerced, in line.overrides
  keys: { line: { rate: num(0.5, 2) }, character: { engine: str() } },
};

parse(text, { plugins: [...defaultPlugins, chapters] });

// configure a default: a renderer with its own reverb presets
parse(text, { plugins: [effects({ reverbPresets: ['room', 'hall', 'spring'] }), slides(), source(), speakers(), video(), edit()] });
```

A `ConvPlugin` can contribute:

| Field | |
|---|---|
| `keys` | keys per context: `character`, `line`, `span`, `sound`, `track`, `play`, `off`, `set` |
| `enums` | values for a named enum; plugins naming the same enum add to it |
| `tracks` | built-in tracks |
| `reserved` | words that can't name a track (directive names are reserved automatically) |
| `directives` | `[name …]` handlers that return a mark's data; the same handler reads `<name …>` inside a line |
| `trackRules` | checks for directives on a named track |
| `finalize` | a pass over the finished scene that can report problems |

Key types: `str()`, `int()`, `num(min, max)`, `bool()`, `time()`,
`oneOf(...values)`, `named(enumName)`, `track()`, `tracks()`.
