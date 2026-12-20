import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:[cm]?[jt]sx?)$/.test(entry.name)
      && !/\.test\.[cm]?[jt]sx?$/.test(entry.name)
      && !/\.spec\.[cm]?[jt]sx?$/.test(entry.name)
      ? [path]
      : [];
  }));
  return nested.flat();
}

test('client code does not persist credential-like values or use dangerous HTML/eval sinks', async () => {
  const sourceRoot = fileURLToPath(new URL('../../', import.meta.url));
  const files = await sourceFiles(sourceRoot);
  const violations = [];

  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const storageCalls = source.matchAll(/\b(?:localStorage|sessionStorage)\s*\.\s*(?:getItem|setItem)\s*\(([^)]*)\)/gs);
    for (const [, args] of storageCalls) {
      if (/\b(?:token|jwt|auth)\b/i.test(args)) violations.push(`${file}: credential storage`);
    }
    if (/\bsessionStorage\s*\.\s*setItem\s*\(/.test(source)) {
      violations.push(`${file}: sessionStorage writes`);
    }
    if (/dangerouslySetInnerHTML|\.innerHTML\b|\bnew\s+Function\b|\beval\s*\(/.test(source)) {
      violations.push(`${file}: unsafe HTML or dynamic code`);
    }
  }

  assert.deepEqual(violations, []);
});
