import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url));

function run(args, opts = {}) {
  return execFileSync('node', [CLI, ...args], { encoding: 'utf8', ...opts });
}

function tmpFile(name, content) {
  const dir = mkdtempSync(join(tmpdir(), 'srt-forge-'));
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
}

const SRT = '1\n00:00:01,000 --> 00:00:02,000\nHello\n';

test('CLI converts SRT to VTT on stdout', () => {
  const f = tmpFile('in.srt', SRT);
  const out = run(['to-vtt', f]);
  assert.ok(out.startsWith('WEBVTT'));
  assert.ok(out.includes('00:00:01.000 --> 00:00:02.000'));
});

test('CLI shift writes a shifted file with -o', () => {
  const f = tmpFile('in.srt', SRT);
  const out = join(mkdtempSync(join(tmpdir(), 'srt-forge-')), 'out.srt');
  run(['shift', '1500', f, '-o', out]);
  assert.ok(readFileSync(out, 'utf8').includes('00:00:02,500 --> 00:00:03,500'));
});

test('CLI check exits 0 on a clean file and 1 on issues', () => {
  const good = tmpFile('good.srt', SRT);
  assert.ok(run(['check', good]).includes('no issues'));
  const bad = tmpFile('bad.srt', '1\n00:00:02,000 --> 00:00:01,000\nOops\n');
  assert.throws(() => run(['check', bad]), (e) => e.status === 1);
});
