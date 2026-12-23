import { CHARACTERS, CLASSIC_MAX, FAVOR_TO_WIN, MAX_PLAYERS, MIN_PLAYERS, cardTitle, copiesOf, needsTarget } from './rules.js';

const show = (card) => (card ? { id: card.id, key: card.key, value: card.value } : null);

/**
 * One game of Love Letter. The room calls this; it does not deal in timers or sockets.
 * `decks`, when given, are used in order (top card first) instead of a shuffled deck.
 * `rng` returns a number in [0, 1). It is used for the shuffle and for tie-breaks.
 */
export class Game {
  constructor(players, opts = {}) {
    if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
      throw new Error('Love Letter needs 2 to 6 players.');
    }
    this.edition = opts.edition === 'classic' ? 'classic' : 'full';
    this.theme = opts.theme === 'microfilm' ? 'microfilm' : 'court';
    if (this.edition === 'classic' && players.length > CLASSIC_MAX) {
      throw new Error('The classic deck is for 2 to 4 players.');
    }
    if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('Each player needs a distinct id.');

    this.rng = opts.rng ?? Math.random;
    this.ids = players.map((p) => p.id);
    this.names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    this.favorToWin = FAVOR_TO_WIN[players.length];
    this.queue = (opts.decks ?? []).map((deck) => deck.map((card) => ({ ...card })));
    this.tokens = Object.fromEntries(this.ids.map((id) => [id, 0]));
    this.hands = {};
    this.played = {};
    this.discarded = {};
    this.out = {};
    this.protected = {};
    this.notes = {};
    this.logLines = [];
    this.rounds = [];
    this.round = 0;
    this.step = 0;
    this.winners = [];
    this.reveal = null;
    this.nextFirst = null;
    this.phase = 'play';
    const first = opts.firstId && this.ids.includes(opts.firstId) ? opts.firstId : null;
    this.startRound(first);
  }

  currentId() {
    return this.ids[this.turn];
  }

  alive() {
    return this.ids.filter((id) => !this.out[id]);
  }

  /** A card the rules require you to play, or null. */
  forced(id) {
    const hand = this.hands[id] ?? [];
    if (hand.length !== 2) return null;
    const countess = hand.find((card) => card.key === 'countess');
    if (!countess) return null;
    return hand.some((card) => card.key === 'king' || card.key === 'prince') ? countess : null;
  }

  /** Players a card may choose. Derived from who is still in and who is veiled. */
  targetIds(actor, key) {
    if (!needsTarget(key)) return [];
    const others = this.ids.filter((id) => id !== actor && !this.out[id] && !this.protected[id]);
    if (key === 'prince') {
      if (!others.length && !this.out[actor]) return [actor];
      return this.out[actor] ? others : [...others, actor];
    }
    return others;
  }

  play(playerId, raw) {
    const body = raw && typeof raw === 'object' ? raw : {};
    if (this.phase === 'over') return fail('The game is over.');
    if (this.phase === 'reveal') return fail('This round is over.');
    if (this.phase === 'chancellor') return fail('Choose which letter to keep.');
    if (playerId !== this.currentId()) return fail('It is not your turn.');

    const hand = this.hands[playerId];
    const card = hand.find((item) => item.id === body.cardId);
    if (!card) return fail('That card is not in your hand.');
    const must = this.forced(playerId);
    if (must && card.id !== must.id) return fail(`The ${this.title('countess')} must be played while you hold the ${this.title('king')} or a ${this.title('prince')}.`);

    const options = this.targetIds(playerId, card.key);
    let target = null;
    if (needsTarget(card.key) && options.length) {
      if (!options.includes(body.targetId)) return fail(this.targetError(card.key, options, playerId));
      target = body.targetId;
    }
    if (card.key === 'guard' && options.length) {
      if (!GUESS_OK.has(body.guess)) return fail(`Name a character other than the ${this.title('guard')}.`);
    }

    this.hands[playerId] = hand.filter((item) => item.id !== card.id);
    this.played[playerId].push(card);
    this.resolve(playerId, card, target, body.guess);
    this.step += 1;
    return { ok: true };
  }

  chancellor(playerId, raw) {
    const body = raw && typeof raw === 'object' ? raw : {};
    if (this.phase !== 'chancellor') return fail('You are not putting cards back.');
    if (playerId !== this.currentId()) return fail('It is not your turn.');
    const hand = this.hands[playerId];
    const bury = hand.length - 1;
    const order = Array.isArray(body.bottom) ? body.bottom : [];
    if (!hand.some((card) => card.id === body.keepId)) return fail('Keep one of the cards you are holding.');
    if (order.length !== bury || new Set(order).size !== order.length || order.includes(body.keepId)) {
      return fail(bury === 1 ? 'Choose the card to put under the deck.' : 'Choose the order of the two cards that go under the deck.');
    }
    const returning = [];
    for (const id of order) {
      const card = hand.find((item) => item.id === id);
      if (!card) return fail('Those cards do not match your hand.');
      returning.push(card);
    }
    this.hands[playerId] = hand.filter((card) => card.id === body.keepId);
    // order[0] is drawn first: it sits above the cards placed after it.
    for (const card of returning) this.deck.push(card);
    this.phase = 'play';
    const paper = this.theme === 'microfilm' ? 'card' : 'letter';
    this.log(`${this.names[playerId]} puts ${bury === 1 ? `a ${paper}` : `two ${paper}s`} under the deck.`);
    this.finishTurn();
    this.step += 1;
    return { ok: true };
  }

  continue() {
    if (this.phase !== 'reveal') return fail('The next round is not ready.');
    this.startRound(this.nextFirst);
    return { ok: true };
  }

  title(key) {
    return cardTitle(key, this.theme);
  }

  view(playerId) {
    const mine = playerId;
    return {
      edition: this.edition,
      theme: this.theme,
      round: this.round,
      step: this.step,
      phase: this.phase,
      favorToWin: this.favorToWin,
      turn: this.phase === 'play' || this.phase === 'chancellor' ? this.currentId() : null,
      deck: this.deck.length,
      reserve: this.reserve ? { hidden: true } : null,
      removed: this.removed.map(show),
      winners: this.winners.slice(),
      reveal: this.reveal
        ? {
            reason: this.reveal.reason,
            roundWinners: this.reveal.roundWinners.slice(),
            spy: this.reveal.spy,
            hands: this.reveal.hands,
          }
        : null,
      results: this.rounds.slice(-8),
      log: this.logLines.slice(-40),
      players: this.ids.map((id) => ({
        id,
        name: this.names[id],
        tokens: this.tokens[id],
        out: this.out[id],
        protected: this.protected[id],
        handCount: this.hands[id].length,
        played: this.played[id].map(show),
        discarded: this.discarded[id].map(show),
      })),
      you: {
        id: mine,
        hand: (this.hands[mine] ?? []).map(show),
        must: this.forced(mine)?.id ?? null,
        targets: {
          guard: this.targetIds(mine, 'guard'),
          priest: this.targetIds(mine, 'priest'),
          baron: this.targetIds(mine, 'baron'),
          prince: this.targetIds(mine, 'prince'),
          king: this.targetIds(mine, 'king'),
        },
        notes: (this.notes[mine] ?? []).map((note) => ({ ...note, card: show(note.card) })),
        pending: this.phase === 'chancellor' && this.currentId() === mine ? { cards: this.hands[mine].map(show) } : null,
      },
    };
  }

  startRound(firstId) {
    this.round += 1;
    const deck = this.takeDeck();
    this.removed = this.ids.length === 2 ? [take(deck), take(deck), take(deck)] : [];
    this.reserve = take(deck);
    for (const id of this.ids) {
      this.hands[id] = [take(deck)];
      this.played[id] = [];
      this.discarded[id] = [];
      this.out[id] = false;
      this.protected[id] = false;
      this.notes[id] = [];
    }
    this.deck = deck;
    this.turn = firstId && this.ids.includes(firstId) ? this.ids.indexOf(firstId) : this.rand(this.ids.length);
    this.phase = 'play';
    this.reveal = null;
    const who = this.names[this.currentId()];
    if (this.removed.length) {
      const aside = this.removed.map((card) => this.title(card.key)).join(', ');
      this.log(`Round ${this.round}. Set aside faceup: ${aside}. ${who} writes first.`);
    } else {
      this.log(`Round ${this.round}. ${who} writes first.`);
    }
    this.beginTurn();
    this.step += 1;
  }

  beginTurn() {
    const id = this.currentId();
    this.protected[id] = false;
    if (!this.deck.length) {
      this.endRound('deck');
      return;
    }
    this.hands[id].push(this.deck.shift());
    this.phase = 'play';
  }

  finishTurn() {
    if (this.phase === 'reveal' || this.phase === 'over') return;
    const alive = this.alive();
    if (alive.length <= 1) {
      this.endRound(alive.length === 1 ? 'last' : 'none');
      return;
    }
    if (!this.deck.length) {
      this.endRound('deck');
      return;
    }
    this.turn = this.nextIndex(this.turn);
    this.beginTurn();
  }

  nextIndex(from) {
    let index = from;
    for (let n = 0; n < this.ids.length; n += 1) {
      index = (index + 1) % this.ids.length;
      if (!this.out[this.ids[index]]) return index;
    }
    return from;
  }

  endRound(reason) {
    if (this.phase === 'reveal' || this.phase === 'over') return;
    const alive = this.alive();
    let roundWinners = [];
    if (reason === 'last') roundWinners = alive.slice();
    else if (reason === 'deck') {
      const best = Math.max(-1, ...alive.map((id) => this.hands[id][0]?.value ?? -1));
      roundWinners = alive.filter((id) => (this.hands[id][0]?.value ?? -1) === best);
    }

    const hands = {};
    if (reason === 'deck') {
      for (const id of alive) hands[id] = show(this.hands[id][0]);
      const shown = alive.map((id) => `${this.names[id]} holds the ${this.hands[id][0] ? this.title(this.hands[id][0].key) : 'nothing'}`).join('; ');
      this.log(`The deck is empty. ${shown}.`);
    } else if (reason === 'last') {
      this.log(`${this.names[alive[0]]} is the last suitor in the round.`);
    } else {
      this.log('No one is left in the round.');
    }

    for (const id of roundWinners) this.tokens[id] += 1;
    if (roundWinners.length === 1) this.log(`${this.names[roundWinners[0]]} wins the round and takes a favor.`);
    else if (roundWinners.length > 1) {
      this.log(`${namesOf(this.names, roundWinners)} tie the round. Each takes a favor.`);
    }

    const spies = alive.filter((id) => this.spyTouched(id));
    const spy = spies.length === 1 ? spies[0] : null;
    if (spy) {
      this.tokens[spy] += 1;
      this.log(`Only ${this.names[spy]} played a ${this.title('spy')} and stayed in. They take a favor.`);
    }

    this.reveal = { reason, roundWinners, spy, hands };
    this.rounds.push({
      round: this.round,
      reason,
      winners: roundWinners.slice(),
      spy,
    });

    const champs = this.ids.filter((id) => this.tokens[id] >= this.favorToWin);
    if (champs.length) {
      this.winners = champs;
      this.phase = 'over';
      this.log(
        champs.length === 1
          ? `${this.names[champs[0]]} has ${this.tokens[champs[0]]} favor. The letter is accepted.`
          : `${namesOf(this.names, champs)} each have enough favor. They share the game.`,
      );
    } else {
      this.phase = 'reveal';
      if (roundWinners.length === 1) this.nextFirst = roundWinners[0];
      else if (roundWinners.length > 1) this.nextFirst = roundWinners[this.rand(roundWinners.length)];
      else this.nextFirst = this.ids[this.rand(this.ids.length)];
    }
  }

  resolve(actor, card, target, guess) {
    const name = this.names[actor];
    const title = this.title(card.key);
    if (card.key === 'princess') {
      this.out[actor] = true;
      this.protected[actor] = false;
      this.dropHand(actor);
      this.log(`${name} plays the ${this.title('princess')} and is out of the round.`);
      this.finishTurn();
      return;
    }
    if (card.key === 'countess' || card.key === 'spy') {
      this.log(`${name} plays the ${title}.`);
      this.finishTurn();
      return;
    }
    if (card.key === 'handmaid') {
      this.protected[actor] = true;
      this.log(this.theme === 'microfilm' ? `${name} is protected until their next turn.` : `${name} is veiled until their next turn.`);
      this.finishTurn();
      return;
    }
    if (card.key === 'chancellor') {
      this.openChancellor(actor, name);
      return;
    }
    if (!target) {
      this.log(`${name} plays the ${title}, but no one can be chosen.`);
      this.finishTurn();
      return;
    }
    const other = this.names[target];
    if (card.key === 'guard') {
      const held = this.hands[target][0];
      const named = this.title(guess);
      if (held?.key === guess) {
        this.log(`${name} names the ${named}. ${other} has it and is out.`);
        this.knockOut(target);
      } else {
        this.log(`${name} names the ${named}. ${other} does not have it.`);
        this.notes[actor].push({ round: this.round, step: this.step, kind: 'miss', targetId: target, guess });
      }
      this.finishTurn();
      return;
    }
    if (card.key === 'priest') {
      const seen = this.hands[target][0];
      if (seen) this.notes[actor].push({ round: this.round, step: this.step, kind: 'priest', targetId: target, card: { ...seen } });
      this.log(`${name} looks at ${other}'s hand.`);
      this.finishTurn();
      return;
    }
    if (card.key === 'baron') {
      const mine = this.hands[actor][0];
      const theirs = this.hands[target][0];
      const mineValue = mine?.value ?? -1;
      const theirValue = theirs?.value ?? -1;
      if (theirs) this.notes[actor].push({ round: this.round, step: this.step, kind: 'baron', otherId: target, card: { ...theirs } });
      if (mine) this.notes[target].push({ round: this.round, step: this.step, kind: 'baron', otherId: actor, card: { ...mine } });
      if (mineValue < theirValue) {
        this.log(`${name} and ${other} compare hands. ${name} is out.`);
        this.knockOut(actor);
      } else if (theirValue < mineValue) {
        this.log(`${name} and ${other} compare hands. ${other} is out.`);
        this.knockOut(target);
      } else {
        this.log(`${name} and ${other} compare hands. ${this.theme === 'microfilm' ? 'The cards are equal.' : 'The letters are equal.'}`);
      }
      this.finishTurn();
      return;
    }
    if (card.key === 'king') {
      const left = this.hands[actor].splice(0);
      const right = this.hands[target].splice(0);
      this.hands[actor].push(...right);
      this.hands[target].push(...left);
      this.log(`${name} trades hands with ${other}.`);
      this.finishTurn();
      return;
    }
    if (card.key === 'prince') {
      const discarded = this.dropHand(target);
      const lost = discarded.some((item) => item.key === 'princess');
      if (lost) {
        this.out[target] = true;
        this.protected[target] = false;
        this.log(`${name} makes ${other} discard the ${this.title('princess')}. ${other} is out.`);
      } else {
        const from = this.drawReplacement(target);
        const what = discarded[0] ? this.title(discarded[0].key) : 'a card';
        const drew = from === 'none' ? ' There is nothing left to draw.' : from === 'reserve' ? ` The set-aside ${this.theme === 'microfilm' ? 'card' : 'letter'} is drawn.` : '';
        this.log(`${name} makes ${other} discard the ${what} and draw again.${drew}`);
      }
      this.finishTurn();
    }
  }

  openChancellor(actor, name) {
    const n = Math.min(2, this.deck.length);
    if (n === 0) {
      this.log(`${name} plays the ${this.title('chancellor')}, and the deck is empty.`);
      this.finishTurn();
      return;
    }
    for (let i = 0; i < n; i += 1) this.hands[actor].push(this.deck.shift());
    this.phase = 'chancellor';
    const paper = this.theme === 'microfilm' ? 'card' : 'letter';
    this.log(n === 1 ? `${name} draws the last ${paper} and studies the hand.` : `${name} draws two ${paper}s and studies the hand.`);
  }

  drawReplacement(id) {
    if (this.deck.length) {
      this.hands[id].push(this.deck.shift());
      return 'deck';
    }
    if (this.reserve) {
      this.hands[id].push(this.reserve);
      this.reserve = null;
      return 'reserve';
    }
    return 'none';
  }

  knockOut(id) {
    this.out[id] = true;
    this.protected[id] = false;
    this.dropHand(id);
  }

  dropHand(id) {
    const cards = this.hands[id].splice(0);
    this.discarded[id].push(...cards);
    return cards;
  }

  spyTouched(id) {
    return [...this.played[id], ...this.discarded[id]].some((card) => card.key === 'spy');
  }

  takeDeck() {
    if (this.queue.length) return this.queue.shift();
    const cards = [];
    for (const spec of CHARACTERS) {
      const count = copiesOf(spec.key, this.edition);
      for (let i = 1; i <= count; i += 1) cards.push({ id: `${spec.key}-${i}`, key: spec.key, value: spec.value });
    }
    for (let i = cards.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  targetError(key, options, actor) {
    if (key === 'prince' && options.length === 1 && options[0] === actor) {
      return `Everyone else is veiled or out. The ${this.title('prince')} has to choose you.`;
    }
    return 'Choose a player who is still in the round and not veiled.';
  }

  log(text) {
    this.logLines.push(text);
    if (this.logLines.length > 80) this.logLines.shift();
  }

  rand(n) {
    return Math.floor(this.rng() * n);
  }
}

const GUESS_OK = new Set(CHARACTERS.filter((card) => card.key !== 'guard').map((card) => card.key));

function take(deck) {
  const card = deck.shift();
  if (!card) throw new Error('The deck ran out during setup.');
  return card;
}

function namesOf(names, ids) {
  const list = ids.map((id) => names[id]);
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, and ${list.at(-1)}`;
}

function fail(error) {
  return { ok: false, error };
}
