#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import {
  parseSrt, parseVtt, stringifySrt, stringifyVtt,
  shiftCues, scaleCues, resyncParams, mergeCues, splitCues, validateCues,
  parseTimestamp, parseAnchorPair, formatSrtTimestamp,
} from './srt.js';

const VERSION = '0.1.0';

const HELP = `srt-forge ${VERSION} — a small, dependency-free subtitle toolkit.

Usage:
  srt-forge to-vtt <in.srt> [-o out.vtt]        Convert SRT -> WebVTT
  srt-forge to-srt <in.vtt> [-o out.srt]        Convert WebVTT -> SRT
  srt-forge shift <ms> <file> [-o out]          Shift all cues by <ms> (may be negative)
  srt-forge resync <file> --from A,B --to C,D [-o out]
                                                Linear resync: cue at A moves to C, cue at B moves to D
                                                (times as SRT timestamps, e.g. 00:01:00,000)
  srt-forge merge <a> <b> [--offset-b <ms>] [-o out]
                                                Merge two subtitle files, sorted by start
  srt-forge split <file> --at <timestamp> [--rebase] --out-a <f> --out-b <f>
                                                Split into two files at a point in time
  srt-forge check <file>                        Validate timing/format; exit 1 on issues

Input format is auto-detected (WEBVTT header => VTT, otherwise SRT).
Output defaults to stdout.`;

function fail(msg) {
  console.error(`srt-forge: ${msg}`);
  process.exit(2);
}

function parseArgs(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (key === 'rebase') opts.rebase = true;
      else opts[key] = argv[++i];
    } else if (a === '-o') opts.o = argv[++i];
    else positional.push(a);
  }
  return { positional, opts };
}

function loadCues(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); }
  catch { fail(`cannot read ${file}`); }
  return /^WEBVTT/.test(text.replace(/^﻿/, '')) ? parseVtt(text) : parseSrt(text);
}

function isVttFile(file) { return /\.vtt$/i.test(file || ''); }

function emit(cues, inFile, opts) {
  const out = opts.o;
  const vtt = out ? isVttFile(out) : isVttFile(inFile);
  const text = vtt ? stringifyVtt(cues) : stringifySrt(cues);
  if (out) writeFileSync(out, text);
  else process.stdout.write(text.endsWith('\n') ? text : text + '\n');
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(HELP); return; }
  if (cmd === '--version') { console.log(VERSION); return; }
  const { positional, opts } = parseArgs(rest);

  switch (cmd) {
    case 'to-vtt': {
      const cues = loadCues(positional[0]);
      const text = stringifyVtt(cues);
      if (opts.o) writeFileSync(opts.o, text); else process.stdout.write(text);
      break;
    }
    case 'to-srt': {
      const cues = loadCues(positional[0]);
      const text = stringifySrt(cues);
      if (opts.o) writeFileSync(opts.o, text); else process.stdout.write(text);
      break;
    }
    case 'shift': {
      const ms = Number(positional[0]);
      if (!Number.isFinite(ms)) fail('shift amount must be a number of milliseconds');
      emit(shiftCues(loadCues(positional[1]), ms), positional[1], opts);
      break;
    }
    case 'resync': {
      if (!opts.from || !opts.to) fail('resync needs --from A,B and --to C,D');
      let fa, fb, ta, tb, factor, offset;
      try {
        [fa, fb] = parseAnchorPair(opts.from);
        [ta, tb] = parseAnchorPair(opts.to);
        ({ factor, offset } = resyncParams(fa, fb, ta, tb));
      } catch (e) {
        fail(`resync: ${e.message}`);
      }
      emit(scaleCues(loadCues(positional[0]), factor, offset), positional[0], opts);
      break;
    }
    case 'merge': {
      const a = loadCues(positional[0]);
      const b = loadCues(positional[1]);
      emit(mergeCues(a, b, Number(opts['offset-b'] || 0)), positional[0], opts);
      break;
    }
    case 'split': {
      if (!opts.at || !opts['out-a'] || !opts['out-b']) fail('split needs --at, --out-a and --out-b');
      const cues = loadCues(positional[0]);
      const [before, after] = splitCues(cues, parseTimestamp(opts.at), { rebase: !!opts.rebase });
      const vtt = isVttFile(positional[0]);
      writeFileSync(opts['out-a'], vtt ? stringifyVtt(before) : stringifySrt(before));
      writeFileSync(opts['out-b'], vtt ? stringifyVtt(after) : stringifySrt(after));
      console.error(`split at ${formatSrtTimestamp(parseTimestamp(opts.at))}: ${before.length} cues before, ${after.length} after`);
      break;
    }
    case 'check': {
      const cues = loadCues(positional[0]);
      const issues = validateCues(cues);
      if (issues.length === 0) {
        console.log(`OK: ${cues.length} cues, no issues found.`);
      } else {
        for (const i of issues) console.log(`${i.type}: ${i.message}`);
        console.log(`${issues.length} issue(s) in ${cues.length} cues.`);
        process.exit(1);
      }
      break;
    }
    default:
      fail(`unknown command: ${cmd} (try --help)`);
  }
}

main();
