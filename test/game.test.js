import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';
import { botDecision } from '../shared/bot.js';
import { BY_KEY, CHARACTERS, FAVOR_TO_WIN, GUESSABLE, deckSize } from '../shared/rules.js';

const A = { id: 'a', name: 'Ada' };
const B = { id: 'b', name: 'Ben' };
const C = { id: 'c', name: 'Cleo' };
const seat = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

function pile(keys) {
  const seen = {};
  return keys.map((key) => {
    const spec = BY_KEY[key];
    if (!spec) throw new Error(`unknown card ${key}`);
    seen[key] = (seen[key] ?? 0) + 1;
    return { id: `${key}-${seen[key]}`, key, value: spec.value };
  });
}

function game(keys, opts = {}) {
  const players = opts.players ?? [A, B];
  return new Game(players, {
    edition: opts.edition,
    rng: opts.rng ?? (() => 0),
    firstId: opts.firstId ?? players[0].id,
    decks: [pile(keys)],
  });
}

function games(decks, opts = {}) {
  const players = opts.players ?? [A, B];
  return new Game(players, {
    edition: opts.edition,
    rng: opts.rng ?? (() => 0),
    firstId: opts.firstId ?? players[0].id,
    decks: decks.map(pile),
  });
}

const card = (g, id, key) => g.hands[id].find((item) => item.key === key);

function accounted(g) {
  let n = g.deck.length + (g.reserve ? 1 : 0) + g.removed.length;
  for (const id of g.ids) n += g.hands[id].length + g.played[id].length + g.discarded[id].length;
  return n;
}

function assertNoLeak(g) {
  const publicIds = new Set();
  for (const id of g.ids) {
    for (const item of [...g.played[id], ...g.discarded[id]]) publicIds.add(item.id);
  }
  for (const item of g.removed) publicIds.add(item.id);
  if (g.reveal?.reason === 'deck') {
    for (const item of Object.values(g.reveal.hands)) if (item) publicIds.add(item.id);
  }
  for (const viewer of g.ids) {
    const view = g.view(viewer);
    const blob = JSON.stringify(view);
    const allowed = new Set([
      ...view.you.hand.map((item) => item.id),
      ...view.you.notes.map((note) => note.card?.id),
      ...(view.you.pending?.cards ?? []).map((item) => item.id),
    ]);
    const secret = [...g.deck];
    if (g.reserve) secret.push(g.reserve);
    for (const other of g.ids) if (other !== viewer) secret.push(...g.hands[other]);
    for (const item of secret) {
      if (!item || publicIds.has(item.id) || allowed.has(item.id)) continue;
      assert.equal(blob.includes(`"${item.id}"`), false, `leaked ${item.id} to ${viewer} during ${g.phase}`);
    }
  }
}

function assertHands(g) {
  for (const id of g.ids) {
    const n = g.hands[id].length;
    if (g.out[id]) {
      assert.equal(n, 0, `${id} is out and still holds a card`);
      continue;
    }
    if (g.phase === 'chancellor' && id === g.currentId()) assert.ok(n === 2 || n === 3);
    else if (g.phase === 'play' && id === g.currentId()) assert.equal(n, 2, `${id} should be choosing between two cards`);
    else assert.equal(n, 1, `${id} should hold one card in ${g.phase}`);
  }
}

test('the bag deck has 21 cards and the classic deck has 16', () => {
  assert.equal(deckSize('full'), 21);
  assert.equal(deckSize('classic'), 16);
  assert.equal(CHARACTERS.length, 10);
  assert.deepEqual(FAVOR_TO_WIN, { 2: 6, 3: 5, 4: 4, 5: 3, 6: 3 });
});

test('two players set three cards aside faceup; six players set aside only the facedown card', () => {
  const two = new Game([A, B], { rng: () => 0.3, firstId: 'a' });
  assert.equal(two.removed.length, 3);
  assert.equal(two.view('a').removed.length, 3);
  assert.deepEqual(two.view('a').reserve, { hidden: true });
  assert.equal(two.deck.length, 21 - 3 - 1 - 2 - 1);
  assert.equal(accounted(two), 21);

  const six = new Game(seat(6), { rng: () => 0.3, firstId: 'p0' });
  assert.equal(six.removed.length, 0);
  assert.equal(six.deck.length, 21 - 1 - 6 - 1);
  assert.equal(six.favorToWin, 3);
  assert.equal(accounted(six), 21);
});

test('the classic deck refuses a fifth player and omits the spies, the chancellors, and one guard', () => {
  assert.throws(() => new Game(seat(5), { edition: 'classic' }), /classic deck/);
  const classic = new Game([A, B], { edition: 'classic', rng: () => 0.2, firstId: 'a' });
  assert.equal(accounted(classic), 16);
  const keys = [
    ...classic.removed,
    classic.reserve,
    ...classic.deck,
    ...classic.ids.flatMap((id) => classic.hands[id]),
  ].map((card) => card.key);
  assert.equal(keys.filter((key) => key === 'spy').length, 0);
  assert.equal(keys.filter((key) => key === 'chancellor').length, 0);
  assert.equal(keys.filter((key) => key === 'guard').length, 5);
});

test('the Countess must be played with the King or a Prince, and may be played otherwise', () => {
  const forced = game(['spy', 'priest', 'baron', 'handmaid', 'countess', 'guard', 'king', 'prince']);
  assert.equal(forced.play('a', { cardId: card(forced, 'a', 'king').id }).ok, false);
  assert.match(forced.play('a', { cardId: card(forced, 'a', 'king').id }).error, /Countess/);
  assert.equal(forced.hands.a.length, 2);
  assert.equal(forced.play('a', { cardId: card(forced, 'a', 'countess').id }).ok, true);

  const free = game(['spy', 'priest', 'baron', 'handmaid', 'countess', 'guard', 'guard', 'prince']);
  assert.equal(free.play('a', { cardId: card(free, 'a', 'guard').id, targetId: 'b', guess: 'princess' }).ok, true);
});

test('a Guard cannot name a Guard, and a hit puts that player out', () => {
  const hit = game(['spy', 'priest', 'baron', 'handmaid', 'guard', 'princess', 'king', 'prince']);
  const guardId = card(hit, 'a', 'guard').id;
  assert.match(hit.play('a', { cardId: guardId, targetId: 'b', guess: 'guard' }).error, /other than the Guard/);
  assert.equal(hit.play('a', { cardId: guardId, targetId: 'b', guess: 'princess' }).ok, true);
  assert.equal(hit.out.b, true);
  assert.equal(hit.phase, 'reveal');
  assert.deepEqual(hit.winners, []);
  assert.equal(hit.tokens.a, 1);
  assert.equal(hit.reveal.reason, 'last');
  assert.equal(hit.reveal.hands.a, undefined);
  assertNoLeak(hit);
});

test('a missed Guard leaves the round going, and a Priest’s look is private', () => {
  const g = game(['spy', 'chancellor', 'baron', 'handmaid', 'priest', 'guard', 'princess', 'guard', 'king'], {
    players: [A, B, C],
  });
  assert.equal(g.play('a', { cardId: card(g, 'a', 'priest').id, targetId: 'b' }).ok, true);
  const secret = g.hands.b[0].id;
  assert.equal(g.view('a').you.notes[0].card.id, secret);
  assert.equal(JSON.stringify(g.view('c')).includes(`"${secret}"`), false);
  assert.equal(JSON.stringify(g.view('b').you.notes).includes(`"${secret}"`), false);
  assert.match(g.logLines.at(-1), /looks at/);
  assert.doesNotMatch(g.logLines.at(-1), /Princess|King/);
});

test('the Baron knocks out the lower hand, and a tie knocks out neither', () => {
  const lower = game(['spy', 'priest', 'chancellor', 'handmaid', 'baron', 'guard', 'princess', 'king']);
  assert.equal(lower.play('a', { cardId: card(lower, 'a', 'baron').id, targetId: 'b' }).ok, true);
  assert.equal(lower.out.b, true);
  assert.equal(lower.view('a').you.notes[0].card.key, 'guard');
  assert.equal(lower.discarded.b[0].key, 'guard');

  const tied = game(['spy', 'priest', 'chancellor', 'handmaid', 'baron', 'guard', 'guard', 'king']);
  assert.equal(tied.play('a', { cardId: card(tied, 'a', 'baron').id, targetId: 'b' }).ok, true);
  assert.equal(tied.out.a, false);
  assert.equal(tied.out.b, false);
  assert.equal(tied.hands.a[0].key, 'guard');
  assert.equal(JSON.stringify(tied.view('a')).includes('"guard-1"') || JSON.stringify(tied.view('a')).includes('"guard-2"'), true);
});

test('a Handmaid cannot be chosen, and a Prince must choose you when everyone else is veiled', () => {
  const g = game(
    ['spy', 'handmaid', 'handmaid', 'prince', 'guard', 'guard', 'guard', 'priest'],
    { players: [A, B, C] },
  );
  assert.equal(g.play('a', { cardId: card(g, 'a', 'handmaid').id }).ok, true);
  assert.equal(g.protected.a, true);
  assert.equal(g.play('b', { cardId: card(g, 'b', 'guard').id, targetId: 'a', guess: 'prince' }).ok, false);
  assert.equal(g.play('b', { cardId: card(g, 'b', 'guard').id, targetId: 'c', guess: 'priest' }).ok, true);
  assert.equal(g.out.c, false);

  const veiled = game(
    ['countess', 'handmaid', 'handmaid', 'prince', 'guard', 'guard', 'guard', 'king'],
    { players: [A, B, C] },
  );
  assert.equal(veiled.play('a', { cardId: card(veiled, 'a', 'handmaid').id }).ok, true);
  assert.equal(veiled.play('b', { cardId: card(veiled, 'b', 'handmaid').id }).ok, true);
  assert.deepEqual(veiled.targetIds('c', 'prince'), ['c']);
  assert.deepEqual(veiled.targetIds('c', 'guard'), []);
  assert.match(veiled.play('c', { cardId: card(veiled, 'c', 'prince').id, targetId: 'a' }).error, /Prince has to choose you/);
  assert.equal(veiled.play('c', { cardId: card(veiled, 'c', 'guard').id }).ok, true);
  assert.match(veiled.logLines.at(-1), /no one can be chosen/);
});

test('the Handmaid’s veil ends at the start of that player’s next turn', () => {
  const g = game(
    ['spy', 'handmaid', 'guard', 'guard', 'king', 'priest', 'baron', 'countess', 'prince', 'princess'],
    { players: [A, B, C] },
  );
  assert.equal(g.play('a', { cardId: card(g, 'a', 'handmaid').id }).ok, true);
  assert.equal(g.currentId(), 'b');
  assert.equal(g.protected.a, true);
  assert.equal(g.play('b', { cardId: card(g, 'b', 'priest').id, targetId: 'c' }).ok, true);
  assert.equal(g.protected.a, true);
  assert.equal(g.play('c', { cardId: card(g, 'c', 'baron').id, targetId: 'b' }).ok, true);
  assert.equal(g.currentId(), 'a');
  assert.equal(g.protected.a, false);
});

test('the Prince draws the facedown set-aside only when the deck is empty, and a discarded Princess draws nothing', () => {
  const empty = game(['spy', 'priest', 'baron', 'handmaid', 'prince', 'guard', 'king']);
  assert.equal(empty.deck.length, 0);
  assert.equal(empty.play('a', { cardId: card(empty, 'a', 'prince').id, targetId: 'b' }).ok, true);
  assert.equal(empty.reserve, null);
  assert.equal(empty.hands.b[0].key, 'handmaid');
  assert.equal(empty.reveal.reason, 'deck');

  const royal = game(['spy', 'priest', 'baron', 'handmaid', 'prince', 'princess', 'guard', 'king', 'countess']);
  const before = royal.deck.length;
  assert.equal(royal.play('a', { cardId: card(royal, 'a', 'prince').id, targetId: 'b' }).ok, true);
  assert.equal(royal.out.b, true);
  assert.equal(royal.deck.length, before);
  assert.equal(royal.reserve?.key, 'handmaid');
  assert.equal(royal.phase, 'reveal');
  assert.equal(royal.tokens.a, 1);
  assertNoLeak(royal);
});

test('the King trades hands, and the Chancellor buries the other cards in the chosen order', () => {
  const swapped = game(['spy', 'priest', 'baron', 'handmaid', 'king', 'princess', 'guard', 'countess']);
  assert.equal(swapped.play('a', { cardId: card(swapped, 'a', 'king').id, targetId: 'b' }).ok, true);
  assert.equal(swapped.hands.a[0].key, 'princess');
  assert.equal(swapped.hands.b[0].key, 'guard');
  assert.equal(JSON.stringify(swapped.view('a')).includes('"princess-1"'), true);
  assert.equal(JSON.stringify(swapped.view('b')).includes('"princess-1"'), false);
  assert.equal(JSON.stringify(swapped.view('a')).includes('"guard-1"'), false);

  const study = game(['spy', 'priest', 'baron', 'handmaid', 'chancellor', 'guard', 'king', 'prince', 'countess', 'princess']);
  assert.equal(study.play('a', { cardId: card(study, 'a', 'chancellor').id }).ok, true);
  assert.equal(study.phase, 'chancellor');
  assert.equal(study.hands.a.length, 3);
  assert.equal(JSON.stringify(study.view('b')).includes('"king-1"'), false);
  const keep = card(study, 'a', 'king').id;
  const rest = study.hands.a.filter((item) => item.id !== keep).map((item) => item.id);
  assert.equal(study.chancellor('a', { keepId: keep, bottom: rest }).ok, true);
  assert.deepEqual(study.deck.slice(-2).map((item) => item.id), rest);
  assert.equal(study.hands.a[0].key, 'king');
});

test('the Countess is not forced while the Chancellor is resolving, and an empty deck does nothing', () => {
  const mixed = game(['spy', 'priest', 'baron', 'handmaid', 'chancellor', 'guard', 'countess', 'king', 'prince']);
  assert.equal(mixed.play('a', { cardId: card(mixed, 'a', 'chancellor').id }).ok, true);
  assert.equal(mixed.hands.a.map((item) => item.key).sort().join(','), 'countess,king,prince');
  assert.equal(mixed.forced('a'), null);
  const keep = card(mixed, 'a', 'king').id;
  const rest = mixed.hands.a.filter((item) => item.id !== keep).map((item) => item.id);
  assert.equal(mixed.chancellor('a', { keepId: keep, bottom: rest }).ok, true);
  assert.equal(mixed.hands.a[0].key, 'king');

  const bare = game(['spy', 'priest', 'baron', 'handmaid', 'chancellor', 'guard', 'countess']);
  assert.equal(bare.deck.length, 0);
  assert.equal(bare.play('a', { cardId: card(bare, 'a', 'chancellor').id }).ok, true);
  assert.equal(bare.reveal?.reason, 'deck');
  assert.equal(bare.hands.a[0].key, 'countess');
});

test('one card left under the Chancellor is drawn and one card is put back', () => {
  const g = game(['spy', 'priest', 'baron', 'handmaid', 'chancellor', 'guard', 'princess', 'king']);
  assert.equal(g.deck.length, 1);
  assert.equal(g.play('a', { cardId: card(g, 'a', 'chancellor').id }).ok, true);
  assert.equal(g.hands.a.length, 2);
  const keep = card(g, 'a', 'princess').id;
  const back = g.hands.a.find((item) => item.id !== keep).id;
  assert.equal(g.chancellor('a', { keepId: keep, bottom: [back] }).ok, true);
  assert.equal(g.hands.a[0].key, 'princess');
  assert.equal(g.hands.b.at(-1).id, back);
});

test('a microfilm table names the Defector, and a court table still names the Princess', () => {
  const film = new Game([A, B], {
    theme: 'microfilm',
    rng: () => 0,
    firstId: 'a',
    decks: [pile(['spy', 'priest', 'baron', 'handmaid', 'princess', 'guard', 'king', 'countess'])],
  });
  assert.equal(film.play('a', { cardId: card(film, 'a', 'princess').id }).ok, true);
  const filmLog = film.logLines.join('\n');
  assert.match(filmLog, /plays the Defector/);
  assert.doesNotMatch(filmLog, /Princess/);
  assert.equal(film.view('a').theme, 'microfilm');

  const court = game(['spy', 'priest', 'baron', 'handmaid', 'princess', 'guard', 'king', 'countess']);
  assert.equal(court.play('a', { cardId: card(court, 'a', 'princess').id }).ok, true);
  assert.match(court.logLines.join('\n'), /plays the Princess/);
  assert.equal(court.view('a').theme, 'court');
});

test('playing the Princess puts you out, and the other card is not resolved', () => {
  const g = game(['spy', 'priest', 'baron', 'handmaid', 'princess', 'guard', 'king', 'countess']);
  assert.equal(g.play('a', { cardId: card(g, 'a', 'princess').id }).ok, true);
  assert.equal(g.out.a, true);
  assert.equal(g.discarded.a[0].key, 'king');
  assert.equal(g.phase, 'reveal');
  assert.deepEqual(g.winners, []);
  assert.equal(g.tokens.b, 1);
});

test('a Spy pays one favor only to the sole player still in who played or discarded one', () => {
  const only = game(['priest', 'baron', 'handmaid', 'prince', 'spy', 'guard', 'guard']);
  assert.equal(only.play('a', { cardId: card(only, 'a', 'spy').id }).ok, true);
  assert.equal(only.reveal.reason, 'deck');
  assert.equal(only.reveal.spy, 'a');
  assert.equal(only.tokens.a, 2);
  assert.equal(only.tokens.b, 1);

  const both = game(['priest', 'baron', 'handmaid', 'prince', 'spy', 'spy', 'guard', 'guard']);
  assert.equal(both.play('a', { cardId: card(both, 'a', 'spy').id }).ok, true);
  assert.equal(both.play('b', { cardId: card(both, 'b', 'spy').id }).ok, true);
  assert.equal(both.reveal.spy, null);
  assert.equal(both.tokens.a, 1);
  assert.equal(both.tokens.b, 1);

  const held = game(['priest', 'baron', 'handmaid', 'prince', 'spy', 'spy', 'guard', 'guard']);
  assert.equal(held.play('a', { cardId: card(held, 'a', 'guard').id, targetId: 'b', guess: 'princess' }).ok, true);
  assert.equal(held.play('b', { cardId: card(held, 'b', 'guard').id, targetId: 'a', guess: 'princess' }).ok, true);
  assert.equal(held.reveal.spy, null);
  assert.equal(held.hands.a[0].key, 'spy');

  const knocked = game(['priest', 'baron', 'handmaid', 'prince', 'baron', 'guard', 'spy', 'guard']);
  assert.equal(knocked.play('a', { cardId: card(knocked, 'a', 'spy').id }).ok, true);
  assert.equal(knocked.play('b', { cardId: card(knocked, 'b', 'guard').id, targetId: 'a', guess: 'baron' }).ok, true);
  assert.equal(knocked.out.a, true);
  assert.equal(knocked.reveal.spy, null);
  assert.equal(knocked.tokens.b, 1);
  assert.equal(knocked.tokens.a, 0);
});

test('two Spies played by the same suitor still pay a single favor', () => {
  const g = game(['guard', 'priest', 'baron', 'handmaid', 'spy', 'guard', 'prince', 'guard', 'spy', 'guard', 'priest', 'guard']);
  const playSpy = () => g.play('a', { cardId: card(g, 'a', 'spy').id });
  const playGuard = (id) => g.play(id, { cardId: card(g, id, 'guard').id, targetId: id === 'a' ? 'b' : 'a', guess: 'princess' });
  assert.equal(playSpy().ok, true);
  assert.equal(playGuard('b').ok, true);
  assert.equal(playSpy().ok, true);
  assert.equal(playGuard('b').ok, true);
  assert.equal(g.play('a', { cardId: card(g, 'a', 'priest').id, targetId: 'b' }).ok, true);
  assert.equal(playGuard('b').ok, true);
  assert.equal(g.reveal.reason, 'deck');
  assert.equal(g.reveal.spy, 'a');
  assert.equal(g.tokens.a, 2);
});

test('the highest card wins when the deck runs out, and a tie pays every tied player', () => {
  const high = game(['spy', 'priest', 'baron', 'handmaid', 'guard', 'guard', 'princess', 'countess']);
  assert.equal(high.play('a', { cardId: card(high, 'a', 'guard').id, targetId: 'b', guess: 'king' }).ok, true);
  assert.equal(high.play('b', { cardId: card(high, 'b', 'countess').id }).ok, true);
  assert.deepEqual(high.reveal.roundWinners, ['a']);
  assert.equal(high.reveal.hands.a.key, 'princess');
  assert.equal(high.tokens.a, 1);

  const tied = game(['spy', 'priest', 'baron', 'handmaid', 'guard', 'guard', 'prince', 'king']);
  assert.equal(tied.play('a', { cardId: card(tied, 'a', 'prince').id, targetId: 'b' }).ok, true);
  // Ben discarded the guard and drew the king. The deck is now empty, so the round ends on Ada's turn.
  assert.equal(tied.reveal.reason, 'deck');
  assert.equal(tied.reveal.hands.b.key, 'king');
});

test('a tied round picks the next lead at random from the tied players', () => {
  const decks = [['spy', 'priest', 'chancellor', 'handmaid', 'guard', 'guard', 'priest', 'baron']];
  const low = games(decks, { rng: () => 0 });
  assert.equal(low.play('a', { cardId: card(low, 'a', 'priest').id, targetId: 'b' }).ok, true);
  assert.equal(low.play('b', { cardId: card(low, 'b', 'baron').id, targetId: 'a' }).ok, true);
  assert.deepEqual(low.reveal.roundWinners, ['a', 'b']);
  assert.equal(low.nextFirst, 'a');

  const high = games(decks, { rng: () => 0.99 });
  assert.equal(high.play('a', { cardId: card(high, 'a', 'priest').id, targetId: 'b' }).ok, true);
  assert.equal(high.play('b', { cardId: card(high, 'b', 'baron').id, targetId: 'a' }).ok, true);
  assert.equal(high.nextFirst, 'b');
});

test('the game ends when players reach the favor for the table, including a shared win', () => {
  const deck = ['spy', 'handmaid', 'king', 'countess', 'guard', 'guard', 'priest', 'baron'];
  const shared = games(Array.from({ length: 6 }, () => deck));
  for (let round = 1; round <= 6; round += 1) {
    assert.equal(shared.play('a', { cardId: card(shared, 'a', 'priest').id, targetId: 'b' }).ok, true);
    assert.equal(shared.play('b', { cardId: card(shared, 'b', 'baron').id, targetId: 'a' }).ok, true);
    if (round < 6) {
      assert.equal(shared.phase, 'reveal');
      assert.equal(shared.continue().ok, true);
    }
  }
  assert.equal(shared.phase, 'over');
  assert.deepEqual(shared.winners, ['a', 'b']);
  assert.equal(shared.tokens.a, 6);
  assert.equal(shared.tokens.b, 6);
  assert.equal(shared.continue().ok, false);

  const four = new Game([A, B, C, { id: 'd', name: 'Dee' }], { rng: () => 0.4, firstId: 'a' });
  assert.equal(four.favorToWin, 4);
});

test('an out player is skipped', () => {
  const g = game(['spy', 'guard', 'princess', 'baron', 'king', 'countess'], { players: [A, B, C] });
  assert.equal(g.play('a', { cardId: card(g, 'a', 'guard').id, targetId: 'b', guess: 'princess' }).ok, true);
  assert.equal(g.out.b, true);
  assert.equal(g.currentId(), 'c');
});

test('random and computer suitors finish games without leaking hidden cards', () => {
  const rngFor = (seed) => {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const specs = [];
  for (const edition of ['full', 'classic']) {
    const max = edition === 'classic' ? 4 : 6;
    for (let n = 2; n <= max; n += 1) specs.push([n, edition]);
  }
  specs.forEach(([n, edition], index) => {
    const rng = rngFor(1000 + index * 17);
    const g = new Game(seat(n), { edition, rng });
    let steps = 0;
    while (g.phase !== 'over') {
      assertNoLeak(g);
      assertHands(g);
      assert.equal(accounted(g), edition === 'classic' ? 16 : 21);
      if (g.phase === 'reveal') {
        assert.equal(g.continue().ok, true);
      } else if (rng() < 0.5) {
        const decision = botDecision(g.view(g.currentId()), rng);
        assert.ok(decision);
        const result = decision.t === 'chancellor' ? g.chancellor(g.currentId(), decision) : g.play(g.currentId(), decision);
        assert.equal(result.ok, true, result.error);
      } else {
        const result = randomMove(g, rng);
        assert.equal(result.ok, true, result.error);
      }
      assert.ok(++steps < 2500, 'the game did not end');
    }
    assert.ok(g.winners.length >= 1);
    for (const id of g.winners) assert.ok(g.tokens[id] >= g.favorToWin);
    assertNoLeak(g);
    assert.equal(accounted(g), edition === 'classic' ? 16 : 21);
  });
});

function randomMove(g, rng) {
  const id = g.currentId();
  const view = g.view(id);
  if (view.phase === 'chancellor') {
    const cards = view.you.pending.cards.slice();
    for (let i = cards.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return g.chancellor(id, { keepId: cards[0].id, bottom: cards.slice(1).map((item) => item.id) });
  }
  const hand = view.you.hand.filter((item) => !view.you.must || item.id === view.you.must);
  const chosen = hand[Math.floor(rng() * hand.length)];
  const targets = view.you.targets[chosen.key] ?? [];
  const targetId = targets.length ? targets[Math.floor(rng() * targets.length)] : undefined;
  const guess = GUESSABLE[Math.floor(rng() * GUESSABLE.length)];
  return g.play(id, { cardId: chosen.id, targetId, guess });
}
