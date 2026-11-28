# srt-forge

**Fix, convert and retime subtitles from the command line — no dependencies, no GUI, no uploads.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

Every video creator knows the moment: the subtitles drift half a second late after a re-edit, the platform wants WebVTT but you only have an SRT, or a two-part release needs its captions merged. The usual answers are a heavyweight GUI editor, or a random online converter you have to trust with your files.

`srt-forge` is a small set of sharp CLI tools for exactly those jobs. It runs locally, in scripts, and in CI.

## Features

- **Convert** SRT ↔ WebVTT, losslessly, with format auto-detection
- **Shift** all cues by a fixed offset (e.g. `+250 ms` after a trimmed intro)
- **Resync** with two anchor points — a linear stretch/shrink for the classic "subtitles drift more and more toward the end" problem (PAL ↔ NTSC framerate mismatches)
- **Merge** two subtitle files into one timeline, with an offset for part 2
- **Split** a file at a timestamp (optionally rebasing the second half to zero)
- **Check** a file for overlapping cues, reversed ranges, empty text and out-of-order cues — with a CI-friendly exit code
- **Zero dependencies**, Node ≥ 18

## Quick start

```sh
# convert for the web / YouTube / HTML5 players
npx srt-forge to-vtt movie.srt -o movie.vtt

# subtitles run 1.2 s late
npx srt-forge shift 1200 movie.srt -o movie.fixed.srt

# subtitles start right but drift: cue at 00:01:00 should be at 00:01:02,
# cue at 00:40:00 should be at 00:40:48 (4% PAL speedup)
npx srt-forge resync movie.srt --from 00:01:00,000,00:40:00,000 --to 00:01:02,500,00:40:48,000

# join a two-part release
npx srt-forge merge part1.srt part2.srt --offset-b 2700000 -o full.srt

# sanity-check before publishing
npx srt-forge check movie.srt
```

## Library use

```js
import { parseSrt, shiftCues, stringifyVtt } from 'srt-forge/src/srt.js';

const cues = parseSrt(srtText);
const fixed = shiftCues(cues, 250);
console.log(stringifyVtt(fixed));
```

Cues are plain objects: `{ start, end, text }` with times in milliseconds.

## Why another subtitle tool?

Subtitle Edit is excellent but Windows/GUI-first; most npm subtitle packages do one thing (parse *or* convert) and pull in dependency trees. `srt-forge` covers the whole everyday fix-it workflow — convert, shift, resync, merge, split, validate — in one zero-dependency package you can drop into a render pipeline.

## License

MIT © Nguyen Duy Duc
