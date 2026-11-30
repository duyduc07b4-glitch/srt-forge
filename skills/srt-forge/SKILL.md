---
name: srt-forge
description: Fix, convert and retime subtitle files from the command line. Convert SRT to WebVTT and back, shift all cues by a fixed offset, linearly resync drifting subtitles from two anchor points, merge two files with an offset for the second part, split a file at a timestamp, and validate cue timing with a CI-friendly exit code. Use when subtitles drift after a re-edit, a platform requires WebVTT, or a two-part release must be joined into one timeline. Never use it for subtitle formats other than SRT and WebVTT, or to edit the text content of cues, since it only processes timing and format.
---

# srt-forge

`srt-forge` is a small set of sharp CLI tools for the
everyday subtitle fix-it jobs: subtitles that drift half a
second late after a re-edit, a platform that wants WebVTT
while you only have an SRT, a two-part release whose
captions need merging. It covers convert, shift, resync,
merge, split and validate in one package that runs
locally, in scripts and in CI — no GUI, no uploads.

Requires Node.js ≥ 18. Zero dependencies, fully offline.
Not on npm — run it in place from a clone of the repository
(the `npx srt-forge` form in the README only works once the
package is published; from a clone use the
`node src/cli.js` form below).

## When to use

- Converting SRT ↔ WebVTT for the web, YouTube or HTML5
  players (format is auto-detected from the input).
- Shifting all cues by a fixed offset, e.g. after a
  trimmed intro.
- Resyncing subtitles that start right but drift more and
  more toward the end (the classic PAL ↔ NTSC framerate
  mismatch), using two anchor points.
- Merging a two-part release into one timeline, or
  splitting one file at a timestamp.
- Sanity-checking a file before publishing — `check`
  reports overlapping cues, reversed ranges, empty text
  and out-of-order cues, and exits 1 when it finds any.

## When NOT to use

- Formats other than SRT and WebVTT — there is no ASS/SSA
  or other format support.
- Editing cue text (translation, spell-checking, styling)
  — srt-forge only processes timing and format.
- Styling or positioning WebVTT cues — conversion keeps
  cue text and timing, nothing fancier.

## Commands

Run from the repository clone:

```bash
node src/cli.js to-vtt movie.srt -o movie.vtt        # SRT -> WebVTT
node src/cli.js to-srt movie.vtt -o movie.srt        # WebVTT -> SRT
node src/cli.js shift 1200 movie.srt -o fixed.srt    # shift all cues by <ms> (may be negative)
node src/cli.js resync movie.srt --from 00:01:00,000,00:40:00,000 --to 00:01:02,500,00:40:48,000
node src/cli.js merge part1.srt part2.srt --offset-b 2700000 -o full.srt
node src/cli.js split movie.srt --at 00:05:00,000 --rebase --out-a a.srt --out-b b.srt
node src/cli.js check movie.srt                      # exit 1 on issues
node src/cli.js --version                            # 0.1.0
node src/cli.js --help                               # help
```

Output defaults to stdout when `-o` is omitted. Input
format is auto-detected (a `WEBVTT` header means VTT,
otherwise SRT).

**Resync anchors:** the `--from` and `--to` values each
hold two anchor timestamps. Both timestamp styles work —
the SRT comma form (`00:01:00,000,...`, as in the example
above and in the README) and the VTT dot form
(`00:01:00.000,...`) — and they may be mixed; the two
anchors are separated by a comma and/or whitespace.
Malformed anchor values are rejected with a clean error
message and exit 2. The `--at` value of `split` is a
single timestamp and accepts either form too.

Exit codes, verified below: `0` success, or `check` found
no issues; `1` `check` found issues (each printed); `2`
usage errors such as an unknown command, missing
required options or malformed resync anchors.

## Verified behavior (smoke-tested 30/11/2026, fictional data)

- `to-vtt` on a fictional 3-cue SRT exited 0 and printed a
  `WEBVTT` header with dot-style timestamps; feeding that
  VTT back through `to-srt` reproduced the original SRT
  byte for byte.
- `shift 1200` moved every cue exactly 1.2 s later
  (00:00:01,000 → 00:00:02,200).
- `resync` with dot-form anchors landed the anchors
  exactly: the cue at 00:01:00,000 moved to 00:01:02,500
  and the cue at 00:40:00,000 to 00:40:48,000, with the
  earlier cue scaled proportionally; exit 0.
- `resync` with the comma-form anchors printed in the
  README also lands the same anchors exactly and
  produces output byte-identical to the dot form; exit
  0. (Fixed 30/11/2026: the anchor value used to be split
  on commas, which shredded the SRT timestamps and
  crashed the command with `Invalid timestamp:
  00:01:00`.)
- `resync` with malformed anchors (`banana,split`) or
  two identical anchors printed a one-line error
  (`Invalid anchor pair: …` / `Anchor points must
  differ`) with no stack trace and exited 2.
- `merge --offset-b 2700000` appended part 2 shifted by
  45 minutes (its 00:00:01,000 cue landed at 00:45:01,000)
  and kept the merged timeline sorted by start.
- `split --at 00:05:00,000 --rebase` wrote 2 cues before
  and 1 cue after the cut, the second file rebased to zero
  (the 00:40:00,000 cue became 00:35:00,000); exit 0.
- `check` on a clean file printed `OK: 3 cues, no issues
  found.` and exited 0; on a file with a reversed range
  and an out-of-order cue it printed both issues
  (`bad-range: …`, `out-of-order: …`) and exited 1.
- An unknown command exited 2 with a usage message;
  `--version` printed `0.1.0`.
- Library calls verified: `parseSrt` parsed the sample
  into 3 cue objects, `shiftCues(cues, 250)` moved the
  first cue's start to 1250, and `stringifyVtt` produced
  output starting with `WEBVTT`.

## Library use

```js
import { parseSrt, shiftCues, stringifyVtt, parseAnchorPair } from './src/srt.js';

const cues = parseSrt(srtText);        // [{ start, end, text }] — times in ms
const fixed = shiftCues(cues, 250);
console.log(stringifyVtt(fixed));
parseAnchorPair('00:01:00,000,00:40:00,000');  // [60000, 2400000] — comma or dot form
```

## Limitations

Honest list:

- SRT and WebVTT only — no ASS/SSA or other formats, and
  no cue-text editing.
- Resync anchor errors are reported cleanly (exit 2),
  but some other invalid inputs — a malformed timing
  line inside a subtitle file, a bad `split --at`
  value — still surface as uncaught exceptions with a
  stack trace rather than a clean error message.
- `check` validates timing and basic structure only; it
  says nothing about translation quality or readability.
