// Core subtitle parsing / conversion / timing library for srt-forge.
// Zero dependencies. Works with cue objects: { start, end, text } in ms.

const SRT_TS = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/;
const VTT_TS = /^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})$/;

export function parseTimestamp(str) {
  const s = String(str).trim();
  let m = SRT_TS.exec(s);
  if (m) return ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+m[4]);
  m = VTT_TS.exec(s);
  if (m) return (((+m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+m[4]);
  throw new Error(`Invalid timestamp: ${str}`);
}

// One timestamp inside an anchor pair: full SRT/VTT form (hours present),
// or the short VTT form MM:SS.mmm.
const ANCHOR_TS = /\d+:\d{2}:\d{2}[.,]\d{3}|\d{2}:\d{2}\.\d{3}/g;

// Parse a resync anchor pair ("--from A,B" / "--to C,D") into [msA, msB].
// The pair is comma-separated, but an SRT timestamp contains a comma itself
// (00:01:00,000), so the value cannot be split on commas blindly. Instead the
// two timestamps are extracted by pattern; both the SRT comma form and the
// VTT dot form are accepted, mixed forms too, separated by commas and/or
// whitespace. Anything else (wrong count, leftover junk) is a clean error.
export function parseAnchorPair(value) {
  const s = String(value);
  const tokens = s.match(ANCHOR_TS) || [];
  const rest = s.replace(ANCHOR_TS, '');
  if (tokens.length !== 2 || !/^[\s,;]*$/.test(rest)) {
    throw new Error(`Invalid anchor pair: "${value}" (expected two timestamps, e.g. 00:01:00,000,00:40:00,000)`);
  }
  return tokens.map(parseTimestamp);
}

function pad(n, w = 2) { return String(n).padStart(w, '0'); }

function splitMs(ms) {
  ms = Math.max(0, Math.round(ms));
  const h = Math.floor(ms / 3600000);
  const min = Math.floor((ms % 3600000) / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return { h, min, sec, milli };
}

export function formatSrtTimestamp(ms) {
  const { h, min, sec, milli } = splitMs(ms);
  return `${pad(h)}:${pad(min)}:${pad(sec)},${pad(milli, 3)}`;
}

export function formatVttTimestamp(ms) {
  const { h, min, sec, milli } = splitMs(ms);
  return `${pad(h)}:${pad(min)}:${pad(sec)}.${pad(milli, 3)}`;
}

const TIMING_LINE = /^(.+?)\s+-->\s+(.+?)(?:\s+.*)?$/;

function parseBlocks(text, { vtt }) {
  const normalized = String(text).replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const blocks = normalized.split(/\n{2,}/);
  const cues = [];
  for (const raw of blocks) {
    const block = raw.trim('\n');
    if (!block.trim()) continue;
    if (vtt && /^WEBVTT/.test(block)) continue;
    if (/^(NOTE|STYLE|REGION)\b/.test(block)) continue;
    const lines = block.split('\n');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti === -1) continue;
    const m = TIMING_LINE.exec(lines[ti].trim());
    if (!m) throw new Error(`Malformed timing line: ${lines[ti]}`);
    const start = parseTimestamp(m[1]);
    const end = parseTimestamp(m[2]);
    const body = lines.slice(ti + 1).join('\n').trim();
    cues.push({ start, end, text: body });
  }
  return cues;
}

export function parseSrt(text) { return parseBlocks(text, { vtt: false }); }
export function parseVtt(text) { return parseBlocks(text, { vtt: true }); }

export function stringifySrt(cues) {
  return cues
    .map((c, i) => `${i + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${c.text}\n`)
    .join('\n');
}

export function stringifyVtt(cues) {
  const body = cues
    .map((c) => `${formatVttTimestamp(c.start)} --> ${formatVttTimestamp(c.end)}\n${c.text}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function shiftCues(cues, deltaMs) {
  return cues.map((c) => ({
    ...c,
    start: Math.max(0, c.start + deltaMs),
    end: Math.max(0, c.end + deltaMs),
  }));
}

// Linear resync: the cue at `fromA` should land on `toA`, cue at `fromB` on `toB`.
export function resyncParams(fromA, fromB, toA, toB) {
  if (fromB === fromA) throw new Error('Anchor points must differ');
  const factor = (toB - toA) / (fromB - fromA);
  const offset = toA - factor * fromA;
  return { factor, offset };
}

export function scaleCues(cues, factor, offsetMs = 0) {
  return cues.map((c) => ({
    ...c,
    start: Math.max(0, Math.round(c.start * factor + offsetMs)),
    end: Math.max(0, Math.round(c.end * factor + offsetMs)),
  }));
}

export function mergeCues(a, b, offsetB = 0) {
  const shifted = offsetB ? shiftCues(b, offsetB) : b.map((c) => ({ ...c }));
  return [...a.map((c) => ({ ...c })), ...shifted].sort((x, y) => x.start - y.start);
}

// Split at a point in time. With rebase, the second part starts at 0.
export function splitCues(cues, atMs, { rebase = false } = {}) {
  const before = [];
  const after = [];
  for (const c of cues) {
    if (c.end <= atMs) before.push({ ...c });
    else if (c.start >= atMs) after.push(rebase ? { ...shiftCues([c], -atMs)[0] } : { ...c });
    else {
      before.push({ ...c, end: atMs });
      const tail = { ...c, start: atMs };
      after.push(rebase ? shiftCues([tail], -atMs)[0] : tail);
    }
  }
  return [before, after];
}

export function validateCues(cues) {
  const issues = [];
  cues.forEach((c, i) => {
    if (c.end <= c.start) {
      issues.push({ cue: i + 1, type: 'bad-range', message: `Cue ${i + 1}: end (${c.end}) is not after start (${c.start})` });
    }
    if (!c.text || !c.text.trim()) {
      issues.push({ cue: i + 1, type: 'empty-text', message: `Cue ${i + 1}: empty text` });
    }
    if (i > 0) {
      const prev = cues[i - 1];
      if (c.start < prev.start) {
        issues.push({ cue: i + 1, type: 'out-of-order', message: `Cue ${i + 1}: starts before the previous cue` });
      } else if (c.start < prev.end) {
        issues.push({ cue: i + 1, type: 'overlap', message: `Cue ${i + 1}: overlaps the previous cue` });
      }
    }
  });
  return issues;
}
