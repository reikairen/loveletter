import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARACTERS } from '../shared/rules.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('every letter has an original portrait, and the deck has a back', async () => {
  const keys = [...CHARACTERS.map((card) => card.key), 'back'];
  for (const key of keys) {
    const svg = await readFile(resolve(root, 'public', 'art', `${key}.svg`), 'utf8');
    assert.match(svg, /<svg/);
    assert.match(svg, /viewBox="0 0 240 320"/);
  }
});
