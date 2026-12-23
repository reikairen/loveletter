import { BY_KEY, GUESSABLE, copiesOf } from './rules.js';

/**
 * A computer suitor. It receives the same view a person in that seat would see.
 */
export function botDecision(view, rng = Math.random) {
  if (!view?.you) return null;
  if (view.phase === 'chancellor' && view.you.pending) {
    const cards = view.you.pending.cards.slice();
    const keep = cards.reduce((best, card) => (card.value > best.value ? card : best));
    const rest = cards.filter((card) => card.id !== keep.id).sort((a, b) => a.value - b.value);
    return { t: 'chancellor', keepId: keep.id, bottom: rest.map((card) => card.id) };
  }
  if (view.phase !== 'play' || view.turn !== view.you.id) return null;
  const hand = view.you.hand ?? [];
  if (!hand.length) return null;
  const card = view.you.must ? hand.find((item) => item.id === view.you.must) : pickCard(view, hand);
  if (!card) return null;
  const targets = view.you.targets?.[card.key] ?? [];
  const decision = { t: 'play', cardId: card.id };
  if (targets.length) {
    decision.targetId = pickTarget(view, card, targets, rng);
    if (card.key === 'guard') decision.guess = pickGuess(view, decision.targetId, rng);
  }
  return decision;
}

function pickCard(view, hand) {
  const rest = (card) => hand.find((item) => item.id !== card.id);
  const find = (key) => hand.find((card) => card.key === key);
  const safe = hand.filter((card) => card.key !== 'princess');
  const pool = safe.length ? safe : hand;

  if (find('princess') && find('handmaid')) return find('handmaid');

  const spy = find('spy');
  if (spy && rest(spy) && rest(spy).value >= 3) return spy;

  const baron = find('baron');
  if (baron && rest(baron) && rest(baron).value >= 4) return baron;

  const king = find('king');
  if (king && rest(king) && rest(king).value <= 2) return king;

  const prince = find('prince');
  const princeTargets = view.you.targets?.prince ?? [];
  if (prince && rest(prince) && rest(prince).value <= 1 && princeTargets.includes(view.you.id)) return prince;

  const guard = find('guard');
  if (guard && rest(guard) && rest(guard).value >= guard.value) return guard;

  const priest = find('priest');
  const alreadyLooked = (view.you.notes ?? []).some((note) => note.kind === 'priest' && note.round === view.round && fresh(view, note));
  if (priest && !alreadyLooked) return priest;

  const handmaid = find('handmaid');
  if (handmaid && rest(handmaid) && rest(handmaid).value >= 6) return handmaid;

  return pool.reduce((low, card) => (card.value < low.value ? card : low));
}

function pickTarget(view, card, targets, rng) {
  const others = targets.filter((id) => id !== view.you.id);
  const pool = others.length ? others : targets;
  if (card.key === 'prince') {
    const caught = (view.you.notes ?? []).find(
      (note) => note.kind === 'priest' && note.card?.key === 'princess' && fresh(view, note) && pool.includes(note.targetId),
    );
    if (caught) return caught.targetId;
    const kept = view.you.hand.find((item) => item.id !== card.id);
    if (kept && kept.value <= 1 && targets.includes(view.you.id)) return view.you.id;
  }
  if (card.key === 'guard') {
    const read = (view.you.notes ?? []).find(
      (note) => note.kind === 'priest' && note.card?.key !== 'guard' && fresh(view, note) && pool.includes(note.targetId),
    );
    if (read) return read.targetId;
  }
  if (card.key === 'baron') {
    const mine = view.you.hand.find((item) => item.id !== card.id);
    const safe = pool.filter((id) => {
      const note = (view.you.notes ?? []).find((item) => item.kind === 'priest' && item.targetId === id && fresh(view, item));
      return !note || !mine || note.card.value <= mine.value;
    });
    const knownLower = (view.you.notes ?? []).find(
      (note) => note.kind === 'priest' && fresh(view, note) && pool.includes(note.targetId) && mine && note.card.value < mine.value,
    );
    if (knownLower) return knownLower.targetId;
    if (safe.length) return safe[Math.floor(rng() * safe.length)];
  }
  return pool[Math.floor(rng() * pool.length)];
}

function pickGuess(view, targetId, rng) {
  const read = (view.you.notes ?? []).find((note) => note.kind === 'priest' && note.targetId === targetId && fresh(view, note));
  if (read && read.card.key !== 'guard') return read.card.key;
  const left = remaining(view);
  const bag = [];
  for (const key of GUESSABLE) {
    const weight = Math.max(0, left[key] ?? 0);
    const extra = 1 + (BY_KEY[key]?.value ?? 0) / 9;
    const copies = Math.round(weight * extra * 4);
    for (let i = 0; i < copies; i += 1) bag.push(key);
  }
  if (!bag.length) return 'princess';
  return bag[Math.floor(rng() * bag.length)];
}

function remaining(view) {
  const left = {};
  for (const key of Object.keys(BY_KEY)) left[key] = copiesOf(key, view.edition);
  const seen = [];
  for (const player of view.players) seen.push(...player.played, ...player.discarded);
  seen.push(...view.removed, ...view.you.hand);
  for (const card of seen) if (card && left[card.key] > 0) left[card.key] -= 1;
  return left;
}

function fresh(view, note) {
  if (!note?.card || note.round !== view.round) return false;
  const gone = new Set();
  for (const player of view.players) {
    for (const card of [...player.played, ...player.discarded]) gone.add(card.id);
  }
  for (const card of view.removed) gone.add(card.id);
  for (const card of view.you.hand) gone.add(card.id);
  return !gone.has(note.card.id);
}
