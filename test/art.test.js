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

test('the microfilm deck has a webp and a png for every card', async () => {
  const keys = [...CHARACTERS.map((card) => card.key), 'back', 'out', 'guide'];
  for (const key of keys) {
    const webp = await readFile(resolve(root, 'public', 'theme', 'microfilm', `${key}.webp`));
    assert.equal(webp.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(webp.subarray(8, 12).toString('ascii'), 'WEBP');
    const png = await readFile(resolve(root, 'public', 'theme', 'microfilm', `${key}.png`));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const size = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
    assert.deepEqual(size, key === 'guide' ? { width: 756, height: 1056 } : { width: 640, height: 894 });
  }
});
