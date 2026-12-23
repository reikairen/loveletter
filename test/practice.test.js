import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, judge } from '../shared/practice.js';
import { notebookFacts } from '../shared/notebook.js';
import { Game } from '../shared/game.js';
import { BY_KEY } from '../shared/rules.js';

test('every practice lesson can be played the taught way', () => {
  assert.ok(LESSONS.length >= 8);
  for (const theme of ['court', 'microfilm']) {
    for (const lesson of LESSONS) {
      const game = lesson.build(theme);
      for (let index = 0; index < lesson.beats.length; index += 1) {
        const body = lesson.beats[index].solution(game.view('you'));
        const result = judge(lesson, index, game, body);
        assert.equal(result.ok, true, `${theme} ${lesson.id} beat ${index}: ${result.why}`);
      }
      const text = lesson.debrief(game);
      assert.equal(typeof text, 'string');
      assert.ok(text.length > 40, lesson.id);
      if (theme === 'microfilm') assert.doesNotMatch(text, /Princess|Countess|Handmaid/);
    }
  }
});

test('playing the Princess in practice is refused and the hand stays', () => {
  const lesson = LESSONS.find((item) => item.id === 'princess');
  const game = lesson.build('court');
  const before = game.view('you').you.hand.map((card) => card.id);
  const princess = game.view('you').you.hand.find((card) => card.key === 'princess');
  const result = judge(lesson, 0, game, { cardId: princess.id });
  assert.equal(result.ok, false);
  assert.match(result.why, /Princess/);
  assert.deepEqual(game.view('you').you.hand.map((card) => card.id), before);
});

test('the notebook keeps a look, a miss, and says when the card has moved', () => {
  const seen = {};
  const pile = (keys) => keys.map((key) => {
    const spec = BY_KEY[key];
    seen[key] = (seen[key] ?? 0) + 1;
    return { id: `${key}-${seen[key]}`, key, value: spec.value };
  });
  const game = new Game(
    [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Beedle' }],
    { firstId: 'a', rng: () => 0, decks: [pile(['spy', 'baron', 'handmaid', 'countess', 'priest', 'princess', 'guard', 'guard', 'king'])] },
  );
  assert.equal(game.play('a', { cardId: game.hands.a.find((card) => card.key === 'priest').id, targetId: 'b' }).ok, true);
  const look = notebookFacts(game.view('a'));
  assert.match(look[0].text, /Beedle holding the Princess/);
  assert.match(look[0].shelf, /draw one more/);

  assert.equal(game.play('b', { cardId: game.hands.b.find((card) => card.key === 'guard').id, targetId: 'a', guess: 'king' }).ok, true);
  const missed = notebookFacts(game.view('b'));
  assert.match(missed.at(-1).text, /did not hold the King/);
  assert.match(missed.at(-1).shelf, /next turn/);

  const stale = notebookFacts({
    theme: 'court',
    players: [{ id: 'b', name: 'Beedle', out: true, played: [], discarded: [{ id: 'princess-1', key: 'princess', value: 9 }] }],
    you: { hand: [], notes: [{ kind: 'priest', targetId: 'b', card: { id: 'princess-1', key: 'princess', value: 9 } }] },
  });
  assert.match(stale[0].shelf, /out of the round/);
});
