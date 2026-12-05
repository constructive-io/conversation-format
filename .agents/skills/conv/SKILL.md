---
name: conv
description: The `.conv` format — a plain-text screenplay for multi-voice audio. Use when asked to "write a .conv script", "write a scene", "write a dialogue for voices", "turn this into a .conv", "add music or sound effects to a script", "check a .conv file", "fix the errors in a script", "parse a .conv", or to build a tool that reads the format.
compatibility: Node.js 20+ for the reference parser and the `conv` command
metadata:
  author: constructive-io
  version: "0.4.0"
---

# The `.conv` format

A `.conv` file is a play written for the ear: a cast, a list of sounds, and a
script of dialogue, pauses and cues. It says who speaks, what they say, how,
and what is heard around them. It never says how any of it is produced: voices,
sound generation, mixing and playback belong to whatever renders the file.

The grammar is [SPEC.md](../../../SPEC.md). This page is how to write a script
that is right the first time, and how to check it.

## When to apply

- Writing a script: a conversation, a scene, a narrated deck, a podcast segment.
- Checking a script, or mending the problems a check reports.
- Reading a script in a program: the parser, its JSON, its plugins.
- Explaining what checks a script and what turns it into sound.

## How the pieces fit

| Piece | Where | What it does |
| --- | --- | --- |
| The format | [SPEC.md](../../../SPEC.md) | says what a script may hold |
| `@conversation/spec` | npm, and [`packages/parser`](../../../packages/parser) | reads a script: text in, a scene as JSON out |
| `@conversation/cli` | npm, and [`packages/cli`](../../../packages/cli) | the `conv` command: `conv check` and `conv parse` |
| A renderer | such as [Constructive Media](https://github.com/constructive-io/media-engine) | turns a script into sound |

Nothing in this repository makes a sound, and nothing in it calls a renderer.
A renderer reads the script itself, and gives the same answers as this parser
because both are held to the files in [`__fixtures__/`](../../../__fixtures__).
So the work goes: write the script, run `conv check` until it says `ok`, then
give the same file to a renderer.

## A script

```conv
ALICE: Did you hear that?
BOB: I did. It came from the attic.
```

That is a whole script. Declare the cast when a character needs more than a
name, and the sounds when anything but speech is heard:

```conv
@characters
ALICE: { persona: alice }
BOB:   { persona: bob, emotion: warm, reverb: room }

@sounds
CREAK: { prompt: "an old floorboard creaking", duration: 2 }
RAIN:  { file: sounds/rain.wav, loop: true, track: ambience }
---
[RAIN]
ALICE: Did you hear that?
BOB[excited]: I did! <break 0.4> It came from the attic.
[CREAK hold]
ALICE[whisper, seed:207]: Then we go up {firm: together}.
[pause 1.5]
```

Everything above `---` declares. Everything below it happens, in order.

## What to write

| Write | To get |
| --- | --- |
| `ALICE: { persona: alice, emotion: warm }` under `@characters` | a character, the voice identity that speaks it, and how it sounds by default |
| `RAIN: { file: sounds/rain.wav, loop: true, track: ambience }` under `@sounds` | a sound from a file |
| `CREAK: { prompt: "an old floorboard creaking", duration: 2 }` under `@sounds` | a sound from a description |
| `remote: { compress: yes, reverb: room, gain: -2 }` under `@tracks` | a track of your own |
| `---` | the end of the declarations |
| `ALICE: Did you hear that?` | a line |
| `ALICE[whisper]: ...` | a line in an emotion |
| `ALICE[whisper, seed:207, reverb:hall]: ...` | a line with its own emotion, take and effects |
| `speed: 0.9` on a character, `ALICE[speed:0.9]: ...`, `{speed:0.8: these words}` | a voice, a line or a few words said slower (under 1) or faster (over 1), from 0.5 to 2; the nearest one wins |
| `<break 0.4>` in a line | a silence in the middle of it |
| `{firm: together}` in a line | a few words in another emotion |
| `{CVSS\|C V S S}` in a line | a word shown one way and said another: captions show "CVSS", the voice says "C V S S"; `1.5{M\|}` is shown and not said |
| `<sfx CREAK>` in a line | a sound that lands in the middle of it |
| `[pause 1.5]` | a silence between lines |
| `[CREAK]` | a sound, played over what follows |
| `[CREAK hold]` | a sound the scene waits for |
| `[CREAK at:+0.5, pan:-0.4]` | a sound half a second from here, to the left |
| `[music BED fade-in:3]` | a sound started on a track |
| `[music vol:0.5 ramp:2]` | a track turned down over two seconds |
| `[music off fade-out:4]` | a track stopped |
| `# a note` on a line of its own | a comment |

The tracks that are always there are `dialogue`, `foreground`, `ambience`,
`music` and `transition`. Effects, on a character, a line, a span or a track,
are `reverb` (`room`, `hall`, `cathedral`, `plate`), `reverb-mix`, `delay`,
`delay-feedback`, `delay-mix` and `compress`.

Music under a conversation, brought in before the first line and taken out
after the last:

```conv
@characters
HOST:  { persona: host }
GUEST: { persona: guest, track: remote }

@sounds
INTRO: { file: music/intro.mp3 }
BED:   { file: music/bed.mp3 }

@tracks
remote: { compress: yes, reverb: room, gain: -2 }
---
[transition INTRO hold]
[music BED fade-in:3]
HOST: Welcome back to the show.
GUEST: Thanks for having me.
[music vol:0.5 ramp:2]
HOST: Let's begin where we left off.
[music off fade-out:4]
```

Sounds and tracks that several scripts share go in a bank, a `.sounds` file
holding only `@sounds`, `@tracks` and further includes. `@include studio` in a
script's header reads `banks/studio.sounds`, and the script's own declaration
of a name wins over the bank's. A bank brings in only what it holds or
includes itself: two banks are two `@include` lines. A bank that lives in a
library a renderer added is found by that renderer; `conv check` alone
reports it as not found.

## Rules that catch people out

- **Characters and sounds are UPPERCASE, tracks are lowercase.** In brackets
  the case decides: `[RAIN]` is a sound, `[music ...]` is a track.
- **A declaration is one line:** `NAME: { key: value, key: value }`. Quote a
  value that holds a comma.
- **A sound has `file:` or `prompt:`, never both** and never neither.
- **A line has one emotion.** `ALICE[whisper]:` and not `ALICE[whisper, sad]:`.
  Use a `{sad: span}` for a change inside the line.
- **`persona` belongs to the character,** not to a line.
- **A comment is a whole line.** A `#` after dialogue is spoken.
- **Every sound a cue names must be declared** under `@sounds` or in a bank.
- **Nothing is ignored.** An unknown key or a bad value is an error, with the
  valid ones listed.
- **Place sounds from here, not from the start.** `at:+2` and `at:-2` are
  measured from where the cue stands, so an edit earlier in the script does
  not move them. `at:18.5` is from the start; keep it for what must be.
- **After the first line, a track only takes a fader move:** `vol`, with
  `ramp:` and `at:`. Set everything else in `@tracks`.

## Writing for the ear

- One thought to a line. A long speech is several lines by the same character.
- Write what is said, as it is said: numbers and abbreviations as words when
  how they are spoken matters.
- Put a silence where a person would take one: `<break 0.3>` inside a line,
  `[pause 1]` between lines.
- Name an emotion only where it changes something. The character's default
  carries the rest.
- Give a line a `seed:` to keep a take of it you like.
- A voice that hurries is slowed with `speed:` on its character, not by
  rewriting its lines. A `<break>` is as long as it says at any speed.
- Say what is heard, not how it is made. No model names, voices' files or
  machine paths: a persona is a name the renderer resolves.

## Check it

```sh
npx @conversation/cli check scripts/*.conv              # every problem in every file; exit 1 if any
npx @conversation/cli parse scripts/attic.conv          # the scene as JSON
npx @conversation/cli parse scripts/attic.conv --compact
```

This needs only Node.js. `npm install -g @conversation/cli` puts the command on
the path, and then it is `conv check scripts/*.conv`. `--banks <dir>` says
where `@include NAME` finds `NAME.sounds`; without it, `banks/` beside the
script and then in the current folder.

Working on the format itself, in a clone of this repository, run the parser as
it stands in the tree:

```sh
pnpm install && pnpm build
node packages/cli/dist/cli.js check __fixtures__/errors/typos.conv
```

Every problem is reported at once, each with its line, what is wrong and how
to mend it. That last command prints:

```text
__fixtures__/errors/typos.conv: 5 problems

  line 9: [music BED fade-ot:3]
    unknown key `fade-ot` on a [music …] play. Did you mean `fade-out`?
      Valid keys: at, duration, fade-in, fade-out, for, hold, level, loop, noloop, pan, seed, start, vol, xfade

  line 10: [GLASS vol:loud]
    `vol:loud` — vol must be a number

  line 11: [GLAS]
    sound `GLAS` isn't declared under @sounds. Did you mean `GLASS`?
      Add it, e.g. `GLAS: { file: sounds/glas.wav }` or `GLAS: { prompt: "…", duration: 3 }`

  line 12: DAN[reverb:haul]: hi
    `reverb:haul` — not one of: room, hall, cathedral, plate. Did you mean `hall`?

  line 13: DAN[happy, sad]: hi
    `[happy, sad]` names 2 emotions (happy, sad) — a line has one. Pick one, e.g. `[happy]`
```

Mend every one and check again. A script is not finished until the check
says `ok`.

## Hear it

The format says nothing about how a script becomes sound; a renderer does that.
[Constructive Media](https://github.com/constructive-io/media-engine) is
an implementation: it reads a script with a parser held to this repository's
conformance files, says every line through a speech model you point it at,
listens back to each one, and mixes the scene.

```sh
media conv scene.conv                      # the same check, in the renderer
media voice alice a-voice-your-speech-server-knows --new
media say scene.conv out/scene.flac --stems  # the scene as sound
```

`media` is that engine's command, not this repository's: `conv` never makes a
sound. Setting it up is the `constructive-media` skill in that repository. Two things
it asks of a script today: every persona needs a voice, and a sound needs a
`file:`, since it does not yet make a sound from a `prompt:`.

## See it

A script can also say what is on screen while it is heard. Three marks do it.
They take no time; a renderer records the moment each one falls.

| Mark | Does |
| --- | --- |
| `[slide intro]`, `[slide intro step:2]` | shows the slide `intro`, and its second build, from here |
| `[speakers lower-third captions]` | what a player draws of whoever is speaking: any of `faces`, `lower-third`, `waveform`, `captions`; `all`; `off` |
| `[video CLIP]` | plays a clip that takes the screen. `CLIP` is declared with the sounds, with a `file:` |

```
@characters
NARRATOR: { persona: narrator, name: Ada Marsh, title: Keeper of the light }
---
[speakers lower-third captions]
[slide title]
NARRATOR: Three things are written down every night.
[slide what step:1]
NARRATOR: The first is when the lamp was lit.
```

A mark goes on the line before the words it belongs with. `name:` and `title:`
on a character are what a lower-third shows.

When a build belongs to a clause in the middle of a sentence, put the mark
inside the line, in angle brackets. It falls where the words have reached, and
the sentence is still said in one breath:

```
NARRATOR: The first is when the lamp was lit, <slide what step:2> and the second is the weather.
```

Do not cut a sentence into two lines to cue a build; the voice starts over at
every line.

Constructive Media films it: after `media say`, `media film out/scene.flac
out/scene.mp4 --page FOLDER` records a page of HTML whose elements carry the
same names (`data-slide="what"`, `data-step="1"`) following the sound. Starting
points with a page, a script and a `package.json` are in
[media-engine-boilerplates](https://github.com/constructive-io/media-engine-boilerplates): a
deck, a walkthrough, an animation, and a document that is read aloud.

## Cut it

A script written from a recording (`[source FILE]`, lines with `start:` and
`end:`) is also an edit: its lines play in the order they are written. These
say how a short is cut from it and shown:

| Mark or key | Does |
| --- | --- |
| `in:`, `out:` on a line | trim it, inside its `start:` and `end:` |
| `follow:`, `zoom:`, `offset:X/Y` on a line | frame it: who to stay on, how close, where |
| `zoom:1→1.3`, `offset:-0.2/0→0.2/0` | push in or pan over the line; `ease:linear\|in\|out\|in-out\|hold` |
| `zoom:1@0 1.3@2.5` | keys at seconds into the line |
| `<key zoom:1.25>` inside a line | a key at that word; `ease:hold` (or `<frame zoom:1.6>`) punches in |
| `[frame 9:16 follow:HOST zoom:1.3]` | framing from here on; `[frame wide]` alone |
| `[frame fit fit:top]`, `fit:content` on a line | where the whole picture sits: `middle`, `top` or `bottom` (one big band for captions), or its `content` made as big as fits (`content-top`, `content-bottom` to set it high or low) |
| `source:interview.mp4` on a line | that one line cut from another recording; the lines after it from the `[source]` before |
| `[cut]`, `[join dissolve for:0.4]` | how the next line follows: `dissolve`, `fade`, `dip:white`, `whip:left`, `slide:up`, `wipe:left`, `zoom`, `circle:open`, `radial`, `blur`, `pixelize` |
| `[cut lead:0.4]`, `[join dissolve trail:0.3]` | J-cut (sound first) and L-cut (sound runs over) |
| `[cut settle]`, `settle:auto` on a line | hold the line's first settled frame while a slide fades in under it (`settle:0.6` for a set time, `settle:no` on a line) |
| `[recipe conversation]`, `[recipe talking:1 "someone pointing at a screen":0.4]` | what to look for, and how much each counts |
| `[captions pop]`, `[captions card accent:#e4572e]`, `[captions chip at:0.7]` | captions: `pop`, `lines`, `card` (words on a box), `chip` (the said word on a chip) or `off`; `font:`, `size:`, `colour:`, `accent:`, `box:`, `upper`, `at:`, `shade:` |
| `caption:chip`, `caption:off` on a line | that line's caption style, the rest as `[captions]` says |
| `[name Jo Example \| Host for:3 at:upper]` | a name card from here, for `for:` seconds; `accent:`, `colour:`, `font:`, `upper:no` |
| `[names for:3 at:0.07 accent:#e4572e]` | how the name cards after it look: `[name]`'s options, no title |
| `[overlay logo.png at:top-right size:0.12]` | a picture over the short, from here; `for:`, `opacity:`, `at:0.9/0.1`; `[overlay off]` ends it, `<overlay …>` starts one at a word |
| `[look looks/show.look]` | a look kept in a file: its `[captions]`, `[names]`, `[overlay]` and `[grade]` marks, as if written here; marks after it win |
| `[grade log saturation:1.1]`, `[grade lut:looks/show.cube]` | the picture's colour from here: `log` for flat log footage, a `.cube` LUT, `contrast:`, `saturation:`, `brightness:`, `warmth:`; `camera:WIDE` for one camera of a take; `grade:off` on a line; `[grade off]` |
| `[output 9:16 loud:-14]` | what is made |

```
@characters
HOST: { persona: host }
GUEST: { persona: guest }
---
[source panel.mp4]
[output 9:16 loud:-14]
[captions pop]
[frame follow:GUEST]
GUEST[start:1:02.5, end:1:09, zoom:1->1.3]: Postgres was built at Berkeley.
[join dissolve for:0.4]
HOST[start:70, end:74.25, offset:-0.2/0->0.2/0]: Why does that still matter?
[cut lead:0.4]
GUEST[start:80, end:92]: Because the first <key zoom:1.25> version <key zoom:1.6 ease:hold> never had one.
```

A show's look goes in a file of its own, so every short uses it with one mark.
A look holds only `[captions]`, `[names]` and `[overlay]` marks; paths in it are
read from its folder:

```
# looks/show.look
[captions card accent:#e4572e font:fonts/Example-Black.ttf]
[names for:3 at:0.07]
[overlay logo.png at:top-right size:0.12 opacity:0.9]
```

A short can be cut from a whole shoot instead of one file: a **take**, several
cameras and microphones of one moment that the engine has placed on one
timeline. `[source take:NAME]` names it, and `start:`/`end:` are in its time
(before zero is allowed: `start:-62.5`).

| Mark or key | Does |
| --- | --- |
| `[camera WIDE]`, `camera:TIGHT` on a line | which camera the lines are seen through; `auto` is the engine's choice |
| `[sound best]` | each line through its speaker's own microphone (the default) |
| `[sound mix]`, `[sound LAV1]`, `sound:…` on a line | the microphones mixed, or one recording |
| `[sound mix.wav under:-14]` | the lines heard through another file on the recording's (or take's) timeline (cleaned voices, a stem), its own sound 14 dB under; `at:1:02.5` when the file starts later (`at:-3`, sooner); `[sound best]` is its own again |
| `HOST: { persona: host, mic: LAV1 }` | the microphone a character wore |
| `GUEST: { persona: guest, face: 4:22 middle }` | how to tell their face from the others, to follow them: a moment (`52.5`), a seat (`left`, `middle`, `right`), both, or a still (`faces/jo.jpg`) |

```
@characters
HOST: { persona: host, mic: LAV1 }
GUEST: { persona: guest, mic: LAV2 }
---
[source take:panel-01]
[camera WIDE]
HOST[start:12:04.5, end:12:09]: So what changed?
GUEST[start:12:09.2, end:12:21, camera:TIGHT]: We stopped shipping on Fridays.
```

`conv` checks the marks; which labels a take has is the engine's to say.

Then `[look ../looks/show.look]` at the top of a short, before the marks it
should give way to. `conv check` checks a script's `[look]` mark, not the file
it names; the renderer reads that and says which line of it is wrong.

`conv` only checks it. Making the video is an engine's job: Constructive Media,
from the release that reads edits, makes it with `media shorts render short.conv
out.mp4` (its `constructive-media` skill says how to set it up). Change a zoom,
a line's `in:`, or who the frame follows, and make it again.

## Before you call a script done

- **Run the check.** `conv check` says `ok` and exits 0. Do not judge a script
  by eye.
- **Know what the check cannot see.** It reads text. It does not open a sound's
  `file:`, and it does not know whether a persona has a voice. Both are found
  when the script is rendered, so say so if you have not rendered it.
- **Keep the script portable.** No model names, no voices' files, no paths that
  exist on one machine only.
- **Asked for sound, not a script?** Render it as above, and report what the
  renderer said, with every line it marked for a listen.

## Read it in a program

```ts
import { parse } from '@conversation/spec';

const scene = parse(text, { source: 'attic.conv' });   // throws ConvError listing every problem
for (const item of scene.items) {
  if (item.type === 'line') console.log(item.speaker, item.segments);
}
```

The scene's shape is in [SPEC.md §13](../../../SPEC.md#13-the-parsed-scene).
New keys, values, tracks and `[directives]` are added by a plugin, described in
[the parser's README](../../../packages/parser/README.md#plugins); slides,
on-screen speakers and video are plugins the parser ships with. Another
parser is held to the same answers by the files in
[`__fixtures__/`](../../../__fixtures__).

## Related skills

| Skill | Where | For |
| --- | --- | --- |
| `constructive-media` | [media-engine](https://github.com/constructive-io/media-engine) | Rendering a script: voices, the speech server, `media say`, `media film` |
| `media-workspace` | [media-engine-boilerplates](https://github.com/constructive-io/media-engine-boilerplates) | Starting a project of scripts and pages, and building it |
| `narrated-video` | the same | A script and a page to a video: decks, walkthroughs, animations |
| `narrated-document` | the same | A document that prints as a PDF and is filmed being read |
| `voice-library` | the same | A repository of voices, sounds and faces a renderer can add |
| `build-a-voice` | the same | From a recording of a person to a voice a persona can speak in |
| `media-engine-plugins` | [media-engine-plugins](https://github.com/constructive-io/media-engine-plugins) | Optional adapters for that engine, each a package of its own |
