# The `.conv` format

A `.conv` file is a play written for the ear: a cast list, a list of sounds, and
a script of dialogue, pauses and cues. It says **who** speaks, **what** they say,
**how** (emotion, effects), and **what is heard around them** (music, ambience,
sound effects) — and nothing about how any of it is produced. Voices, sound
generation, mixing and playback belong to whatever renders the file.

This document is the grammar. The reference parser is
[`@conversation/spec`](./packages/parser); the conformance fixtures in
[`__fixtures__/`](./__fixtures__) pin exactly what a parser must produce.

```
# attic.conv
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

## 1. Lines

The file is UTF-8 text, read one line at a time; each line is trimmed.

- A blank line is ignored.
- A line starting with `#` is a comment. Comments are whole lines only — `#` in
  the middle of dialogue is part of what is said.

## 2. Structure

A file has a **header** and a **body**, separated by a line holding only `---`.
The header declares; the body happens in order.

| Header line | Starts |
|---|---|
| `@characters` (or `@voices`) | character declarations |
| `@sounds` | sound declarations |
| `@tracks` | track declarations |
| `@include REF` | pulls `@sounds` and `@tracks` from a bank (§8) |

Blocks may come in any order and repeat. Any other line starting with `@` is an
error. The `---` is optional for a script that only has dialogue: the first
spoken line also starts the body.

## 3. Names

| Kind | Form | Example |
|---|---|---|
| character | `[A-Z][A-Z0-9_]*` | `ALICE`, `MARY_JANE` |
| sound | `[A-Z][A-Z0-9_-]*` | `RAIN`, `BED-2` |
| track | `[a-z][a-z0-9_-]*` | `music`, `remote` |

Case carries meaning in the body: an UPPERCASE head in brackets is a sound, a
lowercase head is a directive (a track, or a plugin's directive).

## 4. Declarations

Every declaration is `NAME: { key: value, … }` on one line.

- Pairs are separated by commas. A value may be quoted (`"…"` or `'…'`) to hold
  commas; the quotes are not part of the value.
- Keys are case-insensitive, and `-` and `_` are the same: `fade-in` is `fade_in`.
- Every key needs a value. Unknown keys are errors.

### Characters

```
ALICE: { persona: alice, emotion: warm, track: study, reverb: room }
```

| Key | Value | |
|---|---|---|
| `persona` | text | the voice identity a renderer resolves; `voice:` and `speaker:` are aliases |
| `emotion` | text | default emotion for every line |
| `track` | track | where this character's lines play (default `dialogue`) |
| `seed` | integer | default take |
| `gain` | dB, −60…24 | |
| `speed` | 0.5…2 | how fast every line is said: `1` is the voice's own pace, `0.9` a tenth slower |

Plus effect keys (§10) and any keys plugins add (`name:`, `title:` from §11.2).

### Sounds

```
GLASS: { prompt: "a wine glass shattering on tile", duration: 2 }
BED:   { file: music/bed.mp3 }
```

A sound needs exactly one source: `file:` (a path the renderer resolves) or
`prompt:` (a description a generator realises).

| Key | Value | |
|---|---|---|
| `file` / `prompt` | text | the source |
| `duration` | seconds, 0.05…3600 | |
| `seed` | integer | |
| `loop` | boolean | |
| `level` | dB RMS, −80…0 | normalisation target |
| `start` | time | offset into the source |
| `track` (or `layer`) | track | where a bare `[NAME]` cue plays (default `foreground`) |

### Tracks

```
remote: { compress: yes, reverb: room, gain: -2 }
crowd:  { kind: bed, level: -28, pan: 0.3, duck: -6, duck-under: speech }
```

| Key | Value | |
|---|---|---|
| `kind` | `bed` \| `oneshot` | a bed runs until stopped; a one-shot runs its length |
| `level` | dB, −80…0 | |
| `vol` | 0…4 | linear fader |
| `gain` | dB, −60…24 | |
| `pan` | −1…1 | |
| `duck` | dB, −60…0 | how far the track dips under its side-chain |
| `duck-under` | tracks | `a,b` or `a+b`; `speech` = every track dialogue reaches |
| `fade-in`, `fade-out`, `xfade`, `tail` | seconds | |
| `loop`, `exclusive` | boolean | |

Plus effect keys (§10). `pause`, `off`, `track` and every directive name are
reserved and cannot name a track.

## 5. The body

| Form | Meaning |
|---|---|
| `NAME: text` | a line of dialogue |
| `NAME[overrides]: text` | …with per-line overrides |
| `[pause N]` | N seconds of silence |
| `[SOUND …]` | a cue: play SOUND on its track (§6) |
| `[track …]` | a track directive (§7) |
| `[directive …]` | a plugin directive (§11) |

### Dialogue overrides

`NAME[excited, seed:303, reverb:hall]: …` — a comma list. A bareword is the
line's emotion (one per line); everything else is `key:value`.

| Key | |
|---|---|
| `emotion` | or a bareword: `[whisper]` |
| `seed` | integer |
| `track` | route this line to another track |
| `gain` | dB |
| `speed` | 0.5…2: how fast this line is said, in place of its character's |

Plus effect keys. `persona` can't change per line.

**Speed.** `speed` is a pace against the voice's own: `1` leaves it as it is,
`0.9` says the words a tenth slower, `1.1` a tenth faster. The nearest one
wins: a span's, then its line's, then the character's; with none, the voice's
own pace. It changes how long the words take and nothing else: not the pitch
of the voice, and not a `<break>`, which lasts what it says.

### Inline markers

Inside the text of a line:

| Form | Meaning |
|---|---|
| `<break N>` or `<N>` | N seconds of silence mid-line |
| `{emotion: text}` | a span in another emotion |
| `{whisper, reverb:hall: text}` | a span with overrides (same keys as a line, minus `track`) |
| `{speed:0.8: text}` | a span said at a speed of its own |
| `<sfx SOUND …>` | a cue that lands mid-line |
| `<slide ID step:N>` | a mark (§11) that falls mid-line |
| `{written\|said}` | a word as it is shown, and as it is said |

A line becomes a list of **segments**: text, breaks, sfx and marks. Text outside
spans has no overrides of its own. A fragment of bare punctuation after a span
joins the text before it (`{firm: talk}.` speaks "talk." once). A line with no
markers is exactly one text segment.

**Shown one way, said another.** `{written|said}` writes a word both ways: as it
is shown (a caption, a transcript, a page) and as it is said.

```
ALICE: Our {CVSS|C V S S} score fell {19x|nineteen times}.
ALICE: It was 1.5{M|} keys, {|um} really.
```

The first line is said "Our C V S S score fell nineteen times." and shown "Our
CVSS score fell 19x." Either side may be empty: `1.5{M|}` is shown "1.5M" and
said "1.5"; `{|um}` is said and never shown. A respelling is not a marker: it
never splits a line into segments. A text segment's `text` is what is said,
and it has `shown`, what is shown, only when the two differ; runs of spaces left
where a side was empty are one space. `{|}`, and anything with more than one
`|`, stays words. A respelling goes in the text of a line, outside a span: a
span's text cannot hold braces. A renderer of sound says `text`; anything that
puts the words on a screen shows `shown`, or `text` when there is none.

## 6. Cues and plays

`[GLASS]`, `[GLASS vol:0.9, pan:0.2 hold]` — tokens are separated by commas or
spaces. A bareword is a flag (`hold`, `loop`, `noloop`).

| Key | Value | |
|---|---|---|
| `at` | seconds | omitted: here in the flow. `at:+2` / `at:-2`: relative to here. `at:18.5`: from the start |
| `hold` | flag | the scene waits for the sound; otherwise it plays over what follows |
| `vol` | 0…4 | linear; `gain` is an alias here |
| `pan` | −1…1 | |
| `fade-in`, `fade-out`, `xfade` | seconds | |
| `duration` | seconds | |
| `start` | time | offset into the source (`from:` is an alias) |
| `for` | time | play at most this long (`length:` is an alias) |
| `level` | dB | |
| `seed` | integer | |
| `loop`, `noloop` | flag | |

Positions are relative by default so that editing a script never silently
moves every later cue. A **time** is seconds (`15`, `2.5`) or `m:ss` (`0:15`,
`1:02.5`). A sign before it is the whole time's: `-1:02` is 62 seconds before
zero.

## 7. Tracks

A sound says **what** plays; a track says **where**. Built-in tracks:

| Track | Usually |
|---|---|
| `dialogue` | speech |
| `foreground` | one-shots; where a bare cue plays |
| `ambience` | looping beds |
| `music` | an exclusive bed: a new song replaces the last |
| `transition` | stings between scenes |

Plugins may add built-in tracks (§11.3); `@tracks` declares more, and declaring
a built-in overrides its settings.

| Directive | Meaning |
|---|---|
| `[music BED fade-in:3]` | play a sound on the track (play keys, §6) |
| `[music off]` | stop everything on it (`none`, `stop` also work) |
| `[music off BED fade-out:4]` | stop one sound |
| `[music vol:0.5 ramp:2]` | set the track |
| `[music: path/to/file.mp3 vol:0.2]` | play a file directly on `music` |

Before the first line of the body, a set may use any track key. After it, only
`vol` (with `ramp:` seconds, and `at:`) can change — a fader move.

How a renderer realises tracks — levels, ducking, fades, loop crossfades — is up
to it. The format guarantees only that every cut, start and fader move is
explicit and ordered.

## 8. Banks (`@include`)

A **bank** is a `.sounds` file holding only `@sounds`, `@tracks` and further
`@include`s, shared between scripts.

```
@include studio          # a bank by name
@include ./room.sounds   # a path
```

- `@include` belongs in the header. How a reference becomes text is the host's
  choice (a directory of banks, paths relative to the including file, a fetch).
- **The script wins**: its own declaration replaces an included one.
- Two banks defining one name is an error, unless the script declares the name
  itself.
- A missing bank, a cycle, or a bank with characters or dialogue is an error.

## 9. Values

| Kind | Accepts | Becomes |
|---|---|---|
| text | anything non-empty | string |
| integer | `-?[0-9]+` | number |
| number | a decimal in range | number |
| boolean | `true yes on` / `false no off` | boolean |
| time | seconds or `m:ss` | number of seconds |
| enum | one of a set (case-insensitive) | lowercase string |
| track | a known track | string |
| tracks | `a,b` or `a+b` | list of strings |

## 10. Effects

On characters, lines, spans and tracks:

| Key | Value |
|---|---|
| `reverb` | a preset: `room`, `hall`, `cathedral`, `plate` (a renderer may offer more) |
| `reverb-mix` | 0…1 |
| `delay` | seconds, 0.01…5 |
| `delay-feedback` | 0…0.95 |
| `delay-mix` | 0…1 |
| `compress` | boolean |

## 11. Extensions

The core grammar is §1–§9. Everything else — including effects — is a
**plugin**, and the reference parser ships these by default. A plugin may:

- add keys to any context (character, line, span, sound, track, play, off, set);
- add values to a named enum (e.g. more reverb presets);
- add built-in tracks, with rules for directives on them;
- add body directives `[name …]`, which produce **marks**;
- check the finished scene.

A **mark** is silent and timeless: it occupies no time, and a renderer records
the moment it falls (for a deck, a video edit, a player's UI).

A directive that makes a mark can also be written **inside a line**, in angle
brackets: `<name …>` takes what `[name …]` takes.

```
ALICE: Three things matter. <slide reasons step:1> The first is time.
```

The mark falls where the words have reached, and the line is still said in one
breath: the words on either side of a mark are not two takes. In the parsed
scene it is a segment of the line, `{ "type": "mark", "kind": "slide", "data":
{ … } }`. A `<word …>` that names no directive is words, as it always was.

### 11.1 Slides

`[slide ID]`, `[slide ID step:N]` — show slide ID, and its Nth build, from here.
The id is lowercase. Mark: `{ "id": "problem", "step": 1 }`.

### 11.2 Speakers

`[speakers faces lower-third waveform captions]`, `[speakers all]`,
`[speakers off]` — which widgets a player shows for whoever is speaking.
`lower-third` introduces a person on their first line; `lower-third:always`
shows it on every line. `faces` shows the face with its mouth left alone
(`faces:still` means the same); `faces:talking` moves the mouth with the voice.
Characters gain `name:` and `title:` for it.
Mark: `{ "show": ["faces", "lower-third"] }`.

### 11.3 Video

`video` is a built-in track. `[video CLIP]` plays a clip that takes the screen:
it always holds, can't be placed with `at:`, can't be stopped or set, accepts
only `start:`, `for:` and `vol:`, and its sound must be a `file:`.

### 11.4 Source

For a script written from a recording. `[source FILE]` says which recording the
lines after it come from. Mark: `{ "file": "talk.mp4" }`. A line gains `start:`
and `end:`, when in that recording it begins and ends (`from:` is `start:`, as
everywhere):

```
[source panel.mp4]
HOST[start:1:02.5, end:1:09]: Welcome, everyone.
```

Both or neither, and `end` after `start`. A player or an editor uses them to play,
cut or find the line; a renderer that says lines aloud ignores them. A `[`, `]` or
`%` in the file name is written `%5B`, `%5D` or `%25` (`[source take %5B2%5D.mp4]`
is `take [2].mp4`); no other `%` is read specially.

`[source take:NAME]` names a take instead, several recordings of one moment
(§11.5): `{ "take": "panel-01" }`. A file whose name starts with `take:` is
written `[source ./take:1.mp4]`.

One line from another recording needs no mark of its own: `source:FILE` on the
line cuts that line from FILE, and the lines after it come from the `[source]`
before it again. It is written as in `[source]` (a comma, which parts a line's
keys, can't be in it: a file with one takes a `[source]` mark), needs `start:`
and `end:`, and is a file, never a take; in a script cut from a take, whose lines
are the take's, it is an error.

```
[source talk.mp4]
HOST[start:1:02.5, end:1:09]: Welcome, everyone.
GUEST[start:4.2, end:9, source:interview.mp4]: I said yes before I knew what it was.
HOST[start:1:12, end:1:15]: And here we are.
```

### 11.5 Edit

For cutting a recording into something shorter, as a script. The lines placed in
a recording (§11.4) are the cut list: they play in the order they are written,
each from its `start:` to its `end:`. The rest says how each is cut and shown,
so a short is changed by editing text and made again.

**Trims.** `in:` and `out:` (times in the recording) trim a placed line, inside
its `start:` and `end:`, `out:` after `in:`.

**Framing.** Four properties frame the picture:

| Property | Value |
|---|---|
| `follow` | who the frame stays on: a character, or `faces`, `group`, `centre`, `wide`, `fit` |
| `zoom` | 1…8: how close; 1 is as wide as the size allows |
| `x`, `y` | −1…1: where the frame sits in the room it has, left to right and top to bottom. `offset:X/Y` sets both |

They are set by keys. A key gives a property a value at a moment, and says how
it is reached from that property's last key: `linear`, `in`, `out`, `in-out`
(the default) or `hold`, which jumps to it, a cut rather than a move. A value
holds until the property's next key, across lines. A `follow` key is always a
cut. There are three ways to place keys, from most to least like a script:

- **At a word.** `<key zoom:1.25 offset:0.1/0 ease:in-out>` inside a line falls
  where the words have reached, before the next word. A renderer times it from
  the line's word timings, or else spreads the line's time across its letters.
  Trimming the line keeps a key with its word.
- **At seconds into the line.** `zoom:1@0 1.3@2.5 1.1@4` on a line (seconds from
  where it starts playing, after `in:`), with `ease:` for the moves between. A
  key at 0 sets the value there; a first key later than 0 is reached from the
  value before it with the ease.
- **From start to end.** `zoom:1→1.3` on a line is a key at its start and one at
  its end: a push-in over the line. `offset:-0.2/0→0.2/0` is a pan. `->` may be
  written for `→`. A plain `zoom:1.3` is one key at the start, held.

On a line, `follow:`, `zoom:`, `x:`, `y:`, `offset:` and `ease:` place keys this
way, and `hold:` (0…60 seconds) is how long a followed frame stays put before it
may move. On a line, `offset:` takes a slash (`-0.2/0`), since a comma separates
the keys there; inside a mark, `0.1,0` is read as `0.1/0`.

**The whole picture.** Where the picture is shown whole in a frame of another
shape (`follow:fit`, `wide`, or a shot a renderer finds no face in), `fit:` says
where it sits: `middle` (the default), `top` or `bottom`, which leave one band
the height of both below or above it, for captions; or `content`, its content
(what differs from its background, as the words on a slide) made as big as
fits, none of it cut off, in the middle; `content-top` and `content-bottom` set
that content high or low, leaving the one big band as `top` and `bottom` do. `[frame fit:top]` sets it for the lines after it,
`fit:` on a line for that line; it is not set at a word. Captions with no
`at:` of their own go in the larger band, a renderer's choice where.

`[frame …]` frames the picture from here on: a size (`9:16`, `1:1`, `4:5`,
`16:9`, `original`), `follow:WHO` (or `faces`, `group`, `centre`, `wide`, `fit`
alone), `zoom:`, `x:`, `y:`, `offset:`, one `ease:`, `hold:` and `fit:`. Its `zoom:1→1.4`
moves until the next frame. Inside a line, `<frame zoom:1.6>` punches in at that
word: a cut, not a move.

**Telling people apart.** To follow a character, a renderer has to know which
face is theirs. A character's `face:` says how to tell it from the others:

| `face:` | Their face is |
|---|---|
| `52.5`, `4:22` | the one seen at that moment of the recording (the biggest, when there are several) |
| `left`, `middle`, `right` | the one in that seat, left to right, in a shot that shows them all |
| `4:22 left` | the one in that seat at that moment |
| `faces/jo.jpg` | the one like this still (`.jpg`, `.jpeg`, `.png`, `.webp`), found from the script's folder and written as in `[source]` |

```
@characters
HOST:  { persona: host, face: left }
GUEST: { persona: guest, face: 4:22 middle }
---
[source panel.mp4]
GUEST[start:4:24.3, end:4:53.6, follow:GUEST]: As much as we could.
```

It is kept as `{ "at": 262, "seat": "middle" }`, `{ "seat": "left" }` or
`{ "file": "faces/jo.jpg" }`. A moment is in the recording of the script's first
`[source]` (in take time for a take). How a renderer matches the face across
shots, and what it shows while the character is out of view, are its own.

**Joins.** How the next line's picture follows the last:

| Mark | Join |
|---|---|
| `[cut]`, `[join cut]` | a cut (also what happens when nothing is said) |
| `[join dissolve for:0.4]` | `dissolve`, `fade`, `zoom`, `radial`, `blur`, `pixelize` |
| `[join dip:white]` | `dip:black` (the default) or `dip:white` |
| `[join whip:right]` | a quick blurred push, `whip:left` or `whip:right` |
| `[join slide:up]`, `[join wipe:left]` | `left`, `right`, `up`, `down` |
| `[join circle:open]` | `circle:open` or `circle:close` |

A join other than a cut takes `for:` seconds (0.5 unless given, up to 10). Any
join, a cut too, takes `lead:S` (a J-cut: the next line's sound starts S
seconds before its picture) or `trail:S` (an L-cut: this line's sound runs S
seconds over the next picture), up to 5. `transition` is a track (§6), so the
mark is `join`. A renderer maps each join to its own: in ffmpeg, `xfade`'s
transitions.

**Settling.** A recording made of slides often fades into each one as a line
starts, so a short that cuts to that line opens on the slide before it
dissolving away. Any join, a cut too, takes `settle`: the next line's picture
holds its first settled frame (the first after the picture stops changing)
from the line's start until then, while its sound and its words play as they
are. `settle:S` holds the frame for S seconds (above 0, up to 3) instead of
looking for it. On a line, `settle:` is `auto` (the same as `settle` on a
join), `no`, or seconds, and wins over the join before it; it is how the first
line, with no join before it, settles. The mark is
`{ "kind": "cut", "settle": "auto" }` (or a number); the line keeps
`settle: "auto"`, `"no"` or a number. How a renderer finds the settled frame,
and how far into the line it looks, is its own.

```
HOST[start:9:15.66, end:9:24.68, settle:auto]: Six years ago, they asked what it was.
[cut settle]
HOST[start:10:13.83, end:10:18.89]: That is why we build it.
```

**A take.** A moment is often recorded by several devices at once: cameras on
a panel, a microphone on each guest, a feed from the sound desk. A renderer may
know them as one **take**, each recording placed on the timeline of one of
them, the take's primary. `[source take:NAME]` cuts from the take called NAME,
and then a line's `start:` and `end:` are in take time: the primary's own, so a
moment before the primary started is before zero (`start:-62.5`). Two more
things say what each line is seen and heard through:

| Mark or key | Does |
|---|---|
| `[camera LABEL]` | the lines after it are seen through this recording of the take; `[camera auto]` (the default) leaves it to the renderer |
| `camera:LABEL` on a line | that line's camera, `auto` too |
| `[sound best]` | each line heard through its speaker's own microphone (the default) |
| `[sound mix]` | through the take's microphones mixed, the speaker's up and the rest down |
| `[sound LABEL]` | every line after it heard through this one recording |
| `sound:…` on a line | that line's sound, one of the three |
| `[sound FILE …]` | a file of sound on the take's timeline, `under:` and `at:` as below |
| `mic:LABEL` on a character | the microphone the character wore |

A LABEL names one recording of the take, as the renderer knows them (a label,
a file name), with `[`, `]` and `%` in it written as in `[source]`. In a mark,
one with a space is quoted (`[camera "CAM 2"]`); on a line, where nothing is
quoted, a label is one word. `best` and `mix` are words, any other is a label. The marks are
`{ "camera": "CAM2" }` and `{ "sound": "best" }`, and `auto`, `best` and `mix`
are kept in lower case. A camera and a sound are set between lines or on one,
not at a word, and only after `[source take:…]`: anywhere else they are
errors, but for `[sound FILE]` and `[sound best]` (a file of sound, below). Which recordings a take has is the renderer's to know, so a label it
lacks is the renderer's error, as is a line no camera of the take recorded.

```
@characters
HOST:  { persona: host, mic: LAV1 }
GUEST: { persona: guest, mic: LAV2 }
---
[source take:panel-01]
[output 9:16]
[camera WIDE]
HOST[start:12:04.5, end:12:09]: So what changed?
GUEST[start:12:09.2, end:12:21, camera:TIGHT]: We stopped shipping on Fridays.
[sound mix]
HOST[start:12:21, end:12:24]: And it stuck?
```

The host is seen through the wide camera and heard through their own
microphone; the guest's line is seen close; the last line is heard through the
microphones mixed. Which microphone is a character's when no `mic:` says, and
which camera `auto` picks, are the renderer's.

**A file of sound.** A recording's sound is often made again apart from it: the
voices cleaned, a mix from the sound desk, a stem. `[sound FILE]` hears the
lines after it through that file, laid on the recording's timeline (the file's
start is the recording's start, unless `at:` says), and `under:DB` (−60…0) plays
the recording's own sound that far below it, the room under cleaned voices.
`at:` is where the file starts on that timeline, seconds or m:ss, with a minus
for a file started before it: `[sound desk.wav at:1:02.5]` is heard from its
own 0:00 at 1:02.5 of the recording.

```
[source panel.mp4]
[sound cleaned/mix.wav under:-14]
HOST[start:12:04.5, end:12:09]: So what changed?
[sound best]
GUEST[start:12:09.2, end:12:21]: We stopped shipping on Fridays.
```

The mark is `{ "sound": "cleaned/mix.wav", "under": -14, "at": 62.5 }`, the file
found from the script's folder, its name written as in `[source]`. `[sound best]`
is the recording's own sound again, which is also where a later `[source]`
starts. `under:` and `at:` go only with a file. `[sound mix]` needs a take.

In a take, a file of sound is laid on the take's timeline (`at:` in take time),
and what `under:` plays is the take's own sound, each line as `[sound best]`
hears it. There a `[sound]` word is a label of one of the take's recordings
unless it is a file, so a file named with `under:` or `at:` ends with a sound
file's ending (`.wav`, `.mp3`, `.flac`, `.m4a`, `.aac`, `.aif`, `.aiff`, `.ogg`,
`.opus`, `.caf`) or is a path (`cleaned/mix`); without them, whether a word is a
recording or a file beside the script is the renderer's to say.

**What to look for, captions, name cards, overlays, looks, output.**

| Mark | Does |
|---|---|
| `[recipe NAME]`, `[recipe SIGNAL:WEIGHT …]` | what to look for in the picture and the sound, and how much each counts, 0…10: a renderer's named signals (`talking`, `laughing`, …) or words in quotes (`"someone pointing at a screen":0.4`) |
| `[captions …]` | a style: `pop`, `lines`, `card`, `chip` or `off`; and `font:`, `size:` (8…400), `colour:`, `accent:` (or `highlight:`), `box:` (`#rrggbb`), `upper` (or `upper:yes`, `upper:no`), `at:` and `shade:` |
| `caption:` on a line | that line's caption style, one of the five: `caption:chip`, or `caption:off` for none; the rest as `[captions]` says |
| `[name TITLE \| SUBTITLE …]` | a name card: a title and, after a bar, a subtitle; with `for:` (seconds, up to 60), `at:`, `accent:` (its bar), `colour:` (its words), `box:` (the bar set off behind it), `font:`, `upper:yes\|no` |
| `[names …]` | how the name cards after it look: the same options as `[name]`, and no title |
| `[overlay FILE …]` | a picture laid over the short (a logo, a mark), from here; with `at:`, `size:` (a share of the picture's width, above 0 and up to 1), `for:` (seconds; to the end unless given) and `opacity:` (0…1). `[overlay off]` ends the overlays showing |
| `[look FILE]` | a look: a file of `[captions]`, `[names]`, `[overlay]` and `[grade]` marks, read as if written here |
| `[grade …]` | the picture's colour from here: `log`, `lut:FILE`, `contrast:`, `saturation:`, `brightness:`, `warmth:`; `[grade off]` ends it |
| `[output …]` | what is made: a size, `size:WxH` (even numbers), `loud:` (−40…−5 LUFS) |

The caption styles: `pop` shows a few words at a time, the one being said in the
accent; `lines` is subtitles, a sentence or so at a time; `card` is a few words
on a solid box (`box:`) with a block of the accent behind it, the word being
said in the accent; `chip` is a few words with the one being said on a chip of
the accent. `upper` (or `upper:yes`) puts the words in capitals and `upper:no`
keeps them as written; on a name card `upper:no` keeps its title and subtitle
as written. `at:` is where on the picture, top to bottom (`at:upper` is a
place, not capitals): `upper`, `middle`,
`lower`, or a share of the height from the top, 0…1. `shade:` darkens the
bottom of the picture behind the captions so light words read on a light
background: `yes`, `no`, or how dark, 0…1. What each looks like, and its
defaults, is the renderer's.

A name card shows from where its mark is written (`<name …>` inside a line:
from that word) for `for:` seconds. A bar outside quotes parts the title from
the subtitle. A word with a colon that is not one of its options is an error;
quote text that needs one, or a bar: `[name "Note: draft"]`, `[name "A | B"]`.
A quote opens a word, or an option's value after its colon (`font:"Inter
Black"`); an apostrophe inside a word is kept (`O'Connor`).

An overlay shows from where its mark is written (`<overlay …>` inside a line:
from that word) for `for:` seconds, or to the end; `[overlay off]` (or
`<overlay off>`) ends every overlay showing there. Its `at:` is a corner or a
side, `top-left`, `top`, `top-right`, `left`, `middle`, `right`,
`bottom-left`, `bottom`, `bottom-right` (`top-right` unless given), or `X/Y`,
where its middle goes as shares of the width and height (`at:0.9/0.1`). The file
is the first word that is not one of its options (`logo:dark.png` is a file),
quoted if it has a space; `[`, `]` and `%` in it are written as in `[source]`
(§11.4).

**Grades.** `[grade …]` sets the colour of the picture of the lines after
it. `log` turns footage shot flat, in a camera's log profile, into a picture
for a screen: the renderer's own curve, the same for every camera.
`lut:FILE` runs it through a LUT, a `.cube` file, found as an overlay's
picture is. Then `contrast:` and `saturation:` (0…3, 1 leaves them),
`brightness:` and `warmth:` (−1…1, 0 leaves them, warmth from blue to
orange). A later `[grade]` changes what it names and keeps the rest;
`[grade off]` ends it. With `camera:LABEL`, after `[source take:…]`, it is
one camera's grade, over the rest for the lines seen through it:
`[grade log camera:WIDE]`, or `[grade off camera:SCREEN]` for a camera that
needs none. A line's `grade:` is its own: `off`, `log`, or a LUT file
(`grade:looks/warm.cube`). Parsed: `{ "log": true, "lut", "contrast",
"saturation", "brightness", "warmth", "camera" }`, or `{ "off": true }`. A
grade is set between lines or on one, not at a word.

**Looks.** A show's captions, name cards and overlays are often the same in
every short, so they can be kept in a file of their own, a **look**, and used
with one mark: `[look looks/show.look]`. A look is text in this format holding
only marks, one to a line, with `#` comments: `[captions …]`, `[names …]`,
`[overlay …]` and `[grade …]`. Its marks are read as if written where the `[look]` is, so a
mark written after it wins: `[captions chip]` after a look changes the style
and keeps the look's colours, `[name … accent:#2a6fdb]` changes one card, and
`[overlay off]` ends the look's overlays. A file named in a look (`font:`, an
overlay's picture) is found from the look's folder, as one named in a script is
from the script's. `[look]` and `[names]` go between lines, not inside one.
Reading the look is the renderer's, as `@include` is the host's (§8): it says
which file and line is wrong, and a look holding a line, another `[look]` or a
mark other than these four is an error.

```
# looks/show.look
[captions card accent:#e4572e font:fonts/Example-Black.ttf]
[names for:3 at:0.07]
[overlay logo.png at:top-right size:0.12 opacity:0.9]
```

```
[source panel.mp4]
[output 9:16 loud:-14]
[captions card accent:#e4572e]
[name Jo Example | Guest, Example Labs for:3]
[frame follow:GUEST]
GUEST[start:1:02.5, end:1:09, in:1:03, zoom:1→1.3]: Postgres was built at Berkeley.
[join dissolve for:0.4]
HOST[start:70, end:74.25, offset:-0.2/0→0.2/0, ease:linear]: Why does that still matter?
[cut lead:0.4]
GUEST[start:80, end:92]: Because the first <key zoom:1.25> version <key zoom:1.6 ease:hold> never had a test suite.
```

The guest's name card shows for the first three seconds, and the captions are
a few words at a time on a box. The guest pushes in over their line; the host's frame pans left to right; the
guest's voice comes 0.4 s before their picture, then the frame eases in to 1.25
at "version" and punches to 1.6 at "never".

**Parsed.** A placed line's keys are gathered on it as `keys`: first those set
by its own keys, in time order with its end last, then those at its words, in
word order. Each is `{ "property": "zoom", "value": 1.3, "at": AT, "ease": "in-out" }`,
where `AT` is `{ "word": N }` (before its Nth word, from 0), `{ "seconds": S }`
or `{ "end": true }`. The line keys they came from are gone from `overrides`;
an inline `<key>` also stays among the segments, as a mark with its `at`.
`[frame]` is a mark with only what was given, a move as
`{ "from": 1.2, "to": 1.5, "ease": "in-out" }`. A join is
`{ "kind": "dip", "way": "white", "for": 0.3, "trail": 0.2 }`; a cut has no
`for`. A recipe is `{ "name": … }` or `{ "weights": { … } }`; captions
`{ "style", "font", "size", "colour", "highlight", "box", "upper", "at", "shade" }`
(`accent:` is kept as `highlight`, `color:` as `colour`; `at` is a word or a
number, `shade` true, false or a number); a name card
`{ "title", "subtitle", "for", "at", "accent", "colour", "font", "upper" }`, and
`[names]` the same without the title; an overlay `{ "file", "at", "size", "for", "opacity" }`
(`at` a word or `{ "x", "y" }`), or `{ "off": true }`; a look `{ "file" }`; a camera `{ "camera" }` and a
sound `{ "sound" }`; output
`{ "aspect", "width", "height", "loud" }`.

A `follow:` names a declared character or one of its words, and a key placed by
seconds falls within the line. What a renderer does to find a character's face,
and what each signal measures, is its own.

## 12. Errors

**Report, don't drop.** A parser reports every problem in a script at once, in
order, each with its line number, the line, what is wrong and how to fix it — a
suggestion for a typo, the valid keys or values, the corrected form of an old
syntax. Nothing is silently ignored or defaulted: an unknown key, a bad value
and an undeclared sound are all errors.

**Defaults, not demands.** Anything with a sensible default needs no input.

## 13. The parsed scene

A parser produces a JSON-shaped scene. Keys are canonical (snake_case, aliases
resolved) and values coerced (§9).

```jsonc
{
  "characters": { "ALICE": { "persona": "alice" } },
  "sounds":     { "RAIN": { "file": "sounds/rain.wav", "loop": true, "track": "ambience" } },
  "tracks":     { "remote": { "compress": true } },     // declared only
  "items": [
    { "type": "line", "line": 12, "speaker": "BOB", "text": "…",
      "overrides": { "emotion": "excited" },
      "segments": [ { "type": "text", "text": "I did!", "overrides": {} },
                    { "type": "break", "seconds": 0.4 },
                    { "type": "sfx", "sound": "CREAK", "overrides": {} },
                    { "type": "mark", "kind": "slide", "data": { "id": "intro", "step": 1 } } ] },
    { "type": "pause", "line": 14, "seconds": 1.5 },
    { "type": "cue",   "line": 10, "sound": "RAIN", "track": "ambience", "overrides": {} },
    { "type": "track", "line": 15, "track": "music", "action": "play", "sound": "BED",
      "overrides": { "at": { "mode": "offset", "seconds": -2 }, "fade_in": 3 } },
    { "type": "mark",  "line": 16, "kind": "slide", "data": { "id": "intro", "step": 0 } }
  ],
  "problems": [],
  "index": { "character": {}, "sound": {}, "track": {}, "speaker": {}, "file": {} }
}
```

`index` records where each name was declared (or first spoken), with the
`include` it came from, so a renderer can point its own errors at a line.

## Conformance

`__fixtures__/scenes/*.conv` must parse to the matching `.json`;
`__fixtures__/errors/*.conv` must report the matching `.errors.json`. Banks
for both live in `__fixtures__/banks/`.
