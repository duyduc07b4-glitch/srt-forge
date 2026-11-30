import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSrt, parseVtt, stringifySrt, stringifyVtt,
  shiftCues, scaleCues, resyncParams, mergeCues, splitCues, validateCues,
  parseTimestamp, parseAnchorPair, formatSrtTimestamp, formatVttTimestamp,
} from '../src/srt.js';

const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:03,500
Hello world.

2
00:00:04,000 --> 00:00:06,000
Second line
with two rows.
`;

test('parses SRT cues with timestamps in ms', () => {
  const cues = parseSrt(SAMPLE_SRT);
  assert.equal(cues.length, 2);
  assert.deepEqual(cues[0], { start: 1000, end: 3500, text: 'Hello world.' });
  assert.equal(cues[1].text, 'Second line\nwith two rows.');
});

test('round-trips SRT -> cues -> SRT', () => {
  assert.equal(stringifySrt(parseSrt(SAMPLE_SRT)), SAMPLE_SRT);
});

test('converts SRT to VTT and back without losing cues', () => {
  const cues = parseSrt(SAMPLE_SRT);
  const vtt = stringifyVtt(cues);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:01.000 --> 00:00:03.500'));
  assert.deepEqual(parseVtt(vtt), cues);
});

test('parses VTT with short MM:SS.mmm timestamps and NOTE blocks', () => {
  const vtt = 'WEBVTT\n\nNOTE a comment\n\n00:01.500 --> 00:03.000\nHi\n';
  const cues = parseVtt(vtt);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].start, 1500);
});

test('timestamp helpers round-trip', () => {
  assert.equal(parseTimestamp('01:02:03,456'), 3723456);
  assert.equal(formatSrtTimestamp(3723456), '01:02:03,456');
  assert.equal(formatVttTimestamp(3723456), '01:02:03.456');
  assert.throws(() => parseTimestamp('soon'), /Invalid timestamp/);
});

test('shift moves cues and clamps at zero', () => {
  const cues = parseSrt(SAMPLE_SRT);
  const shifted = shiftCues(cues, 2000);
  assert.equal(shifted[0].start, 3000);
  const back = shiftCues(cues, -5000);
  assert.equal(back[0].start, 0);
  assert.equal(back[0].end, 0);
});

test('resync computes a linear map from two anchors', () => {
  const { factor, offset } = resyncParams(10000, 60000, 12000, 72000);
  assert.equal(factor, 1.2);
  assert.equal(offset, 0);
  const cues = scaleCues([{ start: 10000, end: 11000, text: 'x' }], factor, offset);
  assert.equal(cues[0].start, 12000);
});

test('parseAnchorPair accepts SRT comma-form anchors', () => {
  assert.deepEqual(parseAnchorPair('00:01:00,000,00:40:00,000'), [60000, 2400000]);
  assert.deepEqual(parseAnchorPair('00:01:02,500,00:40:48,000'), [62500, 2448000]);
});

test('parseAnchorPair accepts VTT dot-form anchors identically', () => {
  assert.deepEqual(parseAnchorPair('00:01:00.000,00:40:00.000'), [60000, 2400000]);
  assert.deepEqual(
    parseAnchorPair('00:01:00.000,00:40:00.000'),
    parseAnchorPair('00:01:00,000,00:40:00,000'),
  );
});

test('parseAnchorPair rejects malformed pairs with a clean error', () => {
  assert.throws(() => parseAnchorPair('soon,later'), /Invalid anchor pair/);
  assert.throws(() => parseAnchorPair('00:01:00,000'), /Invalid anchor pair/);
  assert.throws(() => parseAnchorPair('00:01:00,000,00:40:00,000,01:00:00,000'), /Invalid anchor pair/);
  assert.throws(() => parseAnchorPair('00:01:00,000,junk'), /Invalid anchor pair/);
});

test('merge sorts by start and can offset the second file', () => {
  const a = [{ start: 5000, end: 6000, text: 'a' }];
  const b = [{ start: 0, end: 1000, text: 'b' }];
  const merged = mergeCues(a, b, 10000);
  assert.deepEqual(merged.map((c) => c.text), ['a', 'b']);
  assert.equal(merged[1].start, 10000);
});

test('split cuts a straddling cue and can rebase the tail', () => {
  const cues = [
    { start: 0, end: 2000, text: 'one' },
    { start: 3000, end: 5000, text: 'two' },
  ];
  const [before, after] = splitCues(cues, 4000, { rebase: true });
  assert.equal(before.length, 2);
  assert.equal(before[1].end, 4000);
  assert.equal(after.length, 1);
  assert.equal(after[0].start, 0);
  assert.equal(after[0].end, 1000);
});

test('validate reports overlap, bad range and empty text', () => {
  const cues = [
    { start: 0, end: 2000, text: 'ok' },
    { start: 1000, end: 500, text: '' },
  ];
  const types = validateCues(cues).map((i) => i.type);
  assert.ok(types.includes('overlap'));
  assert.ok(types.includes('bad-range'));
  assert.ok(types.includes('empty-text'));
});

test('validate passes a clean file', () => {
  assert.deepEqual(validateCues(parseSrt(SAMPLE_SRT)), []);
});
