import { Game } from './game.js';
import { BY_KEY, cardTitle } from './rules.js';

const YOU = { id: 'you', name: 'You' };
const THEM = { id: 'them', name: 'Rival' };

function pile(keys) {
  const seen = {};
  return keys.map((key) => {
    const spec = BY_KEY[key];
    seen[key] = (seen[key] ?? 0) + 1;
    return { id: `${key}-${seen[key]}`, key, value: spec.value };
  });
}

/** Two-player deal. You lead. The array's first cards are set aside, then dealt, then drawn. */
export function openHand({ theme, aside, reserve, you, rival, rest = [] }) {
  const deck = pile([...aside, reserve, you[0], rival, you[1], ...rest]);
  return new Game([YOU, THEM], { theme, firstId: 'you', rng: () => 0, decks: [deck] });
}

function playKey(game, id, key, extra = {}) {
  const card = game.hands[id].find((item) => item.key === key);
  if (!card) throw new Error(`${id} has no ${key}`);
  const result = game.play(id, { cardId: card.id, ...extra });
  if (!result.ok) throw new Error(result.error || `${id} could not play ${key}`);
}

function cardOf(view, body) {
  const cards = view.phase === 'chancellor' ? view.you.pending?.cards ?? [] : view.you.hand;
  return cards.find((card) => card.id === body.cardId || card.id === body.keepId);
}

function named(view, key) {
  return cardTitle(key, view.theme);
}

/**
 * Play the priest, let the rival play one safe card, and stop on your next decision.
 * `youKeep` is the card still in your hand after the look. `drawn` arrives on the next turn.
 */
function afterLook({ youKeep, rivalHold, rivalPlay, drawn, aside = ['guard', 'baron', 'handmaid'], reserve = 'countess' }) {
  return (theme) => {
    const game = openHand({
      theme,
      aside,
      reserve,
      you: ['priest', youKeep],
      rival: rivalHold,
      rest: [rivalPlay, drawn].filter(Boolean),
    });
    playKey(game, 'you', 'priest', { targetId: 'them' });
    if (rivalPlay && game.phase === 'play' && game.currentId() === 'them') playKey(game, 'them', rivalPlay);
    return game;
  };
}

function must(view, body, key, why) {
  const card = cardOf(view, body);
  return card?.key === key ? '' : why;
}

export const LESSONS = [
  {
    id: 'princess',
    kicker: 'Opening hands',
    title: 'The Princess stays',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'priest', 'baron'],
      reserve: 'handmaid',
      you: ['princess', 'guard'],
      rival: 'spy',
    }),
    beats: [
      {
        prompt: (theme) => `You hold the ${cardTitle('princess', theme)} and a ${cardTitle('guard', theme)}. One of them wins the round by staying in your hand. The other one can be played.`,
        accept(view, body) {
          return must(view, body, 'guard', `Playing the ${named(view, 'princess')} puts you out at once. She wins by staying in your hand. Play the ${named(view, 'guard')}.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'guard').id, targetId: 'them', guess: 'priest' }),
        hold: (theme) => `You still hold the ${cardTitle('princess', theme)}. She wins a showdown by staying there.`,
      },
    ],
    debrief: (game) => {
      const title = cardTitle('princess', game.theme);
      if (game.reveal?.reason === 'last') return `Naming their card put them out, and you never played the ${title}. She wins by staying in your hand.`;
      return `The deck was empty, so the higher card still held takes the round. You kept the ${title}. Playing her would have put you out and given the round away.`;
    },
  },
  {
    id: 'countess',
    kicker: 'Opening hands',
    title: 'The Countess leaves quietly',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'priest', 'baron'],
      reserve: 'handmaid',
      you: ['countess', 'king'],
      rival: 'guard',
      rest: ['spy'],
    }),
    beats: [
      {
        prompt: (theme) => `You hold the ${cardTitle('countess', theme)} and the ${cardTitle('king', theme)}. The rules make you play the ${cardTitle('countess', theme)}. They do not make you show the other card.`,
        accept(view, body) {
          return must(view, body, 'countess', `The ${named(view, 'countess')} has to be played. You do not name the card that forced her.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'countess').id }),
        hold: (theme) => `You played the ${cardTitle('countess', theme)}. The other card stayed hidden. People may suspect the ${cardTitle('king', theme)} or a ${cardTitle('prince', theme)}. You do not confirm it.`,
      },
    ],
    debrief: () => 'Playing her because you must, and playing her as a bluff, look the same from across the table. Say nothing about the card you kept.',
  },
  {
    id: 'look',
    kicker: 'Facts',
    title: 'Look before you spend a guess',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'baron', 'handmaid'],
      reserve: 'countess',
      you: ['priest', 'spy'],
      rival: 'princess',
      rest: ['spy', 'prince'],
    }),
    beats: [
      {
        prompt: (theme) => `You have a ${cardTitle('priest', theme)} and no idea what they hold. A guess can wait. A look cannot be taken back.`,
        accept(view, body) {
          return must(view, body, 'priest', `Play the ${named(view, 'priest')}. Guessing now spends the card before you know anything.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'priest').id, targetId: 'them' }),
        reply(game) {
          if (game.phase === 'play' && game.currentId() === 'them') playKey(game, 'them', 'spy');
        },
        hold: (theme) => `You saw Rival holding the ${cardTitle('princess', theme)}.`,
      },
    ],
    debrief: (game) => `You saw the ${cardTitle('princess', game.theme)}. You cannot play a second card on the same turn. On their next turn they draw one more and play one of the two. If the ${cardTitle('princess', game.theme)} is not on the table after that, they still hold it. That is the fact to keep.`,
  },
  {
    id: 'spend',
    kicker: 'Facts',
    title: 'Spend a fact before it goes stale',
    build: afterLook({ youKeep: 'guard', rivalHold: 'princess', rivalPlay: 'spy', drawn: 'baron' }),
    beats: [
      {
        prompt: (theme) => `Last turn you saw the ${cardTitle('princess', theme)}. They have played a ${cardTitle('spy', theme)}, and the ${cardTitle('princess', theme)} is not on the table. Your ${cardTitle('guard', theme)} can name it. Comparing your other card would lose.`,
        accept(view, body) {
          const card = cardOf(view, body);
          if (card?.key !== 'guard') return `Play the ${named(view, 'guard')} and name the ${named(view, 'princess')}. A comparison against her, with a low card kept, puts you out.`;
          if (body.guess !== 'princess') return `Name the ${named(view, 'princess')}. You saw it, and they have not played it.`;
          return '';
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'guard').id, targetId: 'them', guess: 'princess' }),
        hold: (theme) => `The ${cardTitle('princess', theme)} you saw was still in their hand, so naming it put them out.`,
      },
    ],
    debrief: (game) => `They discarded the ${cardTitle('princess', game.theme)} and drew nothing. A look is not a trophy. It is a card you mean to spend on your next turn, if the card you saw is still hidden.`,
  },
  {
    id: 'visible',
    kicker: 'Facts',
    title: 'Read what is already face up',
    build: (theme) => openHand({
      theme,
      aside: ['princess', 'guard', 'guard'],
      reserve: 'handmaid',
      you: ['guard', 'spy'],
      rival: 'countess',
      rest: ['baron'],
    }),
    beats: [
      {
        prompt: (theme) => `The only ${cardTitle('princess', theme)} is in the face-up set-aside. Name a card that can still be in their hand. A miss is still worth writing down.`,
        accept(view, body) {
          const card = cardOf(view, body);
          if (card?.key !== 'guard') return `Play the ${named(view, 'guard')}. This decision is about the name.`;
          if (body.guess === 'princess') return `The only ${named(view, 'princess')} is already face up. That name cannot hit.`;
          return '';
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'guard').id, targetId: 'them', guess: 'priest' }),
        hold: () => 'A missed name is a fact: they did not hold that card. It lasts until they draw again.',
      },
    ],
    debrief: (game) => {
      const hit = game.logLines.some((line) => line.includes('has it and is out'));
      const paper = game.theme === 'microfilm' ? 'card' : 'letter';
      if (hit) return `You named the ${paper} they held. You could, because you ignored the ${cardTitle('princess', game.theme)} that was already face up.`;
      return `You missed, and the miss stays in the list. They did not hold that ${paper}. They draw a new one at the start of their next turn, so do not treat the miss as permanent. Naming the ${cardTitle('princess', game.theme)} could not have worked.`;
    },
  },
  {
    id: 'baron',
    kicker: 'Comparing',
    title: 'Compare when you are ahead',
    build: (theme) => openHand({
      theme,
      aside: ['priest', 'priest', 'handmaid'],
      reserve: 'spy',
      you: ['baron', 'king'],
      rival: 'guard',
      rest: ['spy'],
    }),
    beats: [
      {
        prompt: (theme) => `They hold a ${cardTitle('guard', theme)}. You can see that from the cards still possible, and this deal puts it in their hand. Your other card is the ${cardTitle('king', theme)}. Comparing removes the lower hand.`,
        accept(view, body) {
          return must(view, body, 'baron', `Play the ${named(view, 'baron')}. Trading with the ${named(view, 'king')} would give away a 7 and take a ${named(view, 'guard')}.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'baron').id, targetId: 'them' }),
        hold: (theme) => `A ${cardTitle('baron', theme)} is safe when the card you keep is higher than theirs, and dangerous when it is lower.`,
      },
    ],
    debrief: (game) => `Their ${cardTitle('guard', game.theme)} lost to your ${cardTitle('king', game.theme)}. The same ${cardTitle('baron', game.theme)} with a ${cardTitle('spy', game.theme)} or a ${cardTitle('guard', game.theme)} kept would have put you out. Compare when you are ahead, not when you are hoping.`,
  },
  {
    id: 'handmaid',
    kicker: 'Shelter',
    title: 'Shelter the card you must keep',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'priest', 'baron'],
      reserve: 'spy',
      you: ['handmaid', 'princess'],
      rival: 'prince',
      rest: ['guard'],
    }),
    beats: [
      {
        prompt: (theme) => `You hold the ${cardTitle('princess', theme)}. They are holding a ${cardTitle('prince', theme)} in this deal, and a ${cardTitle('prince', theme)} aimed at you would make you discard her. You have a ${cardTitle('handmaid', theme)}.`,
        accept(view, body) {
          return must(view, body, 'handmaid', `Play the ${named(view, 'handmaid')}. Playing the ${named(view, 'princess')} puts you out by your own hand.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'handmaid').id }),
        hold: (theme) => `The ${cardTitle('handmaid', theme)} lasts until the start of your next turn, and it drops before you draw.`,
      },
    ],
    debrief: (game) => `You cannot be chosen until your next turn starts. The protection ends before that draw, so it does not cover the card you play next. It does stop a ${cardTitle('guard', game.theme)}, ${cardTitle('priest', game.theme)}, ${cardTitle('baron', game.theme)}, ${cardTitle('prince', game.theme)}, or ${cardTitle('king', game.theme)} from choosing you while the ${cardTitle('princess', game.theme)} is in your hand.`,
  },
  {
    id: 'prince',
    kicker: 'A known Princess',
    title: 'Make them discard her',
    build: afterLook({ youKeep: 'prince', rivalHold: 'princess', rivalPlay: 'spy', drawn: 'guard' }),
    beats: [
      {
        prompt: (theme) => `You saw the ${cardTitle('princess', theme)}, and they played a ${cardTitle('spy', theme)} instead of her. A ${cardTitle('prince', theme)} makes them discard. They do not draw a replacement if that discard is the ${cardTitle('princess', theme)}.`,
        accept(view, body) {
          const card = cardOf(view, body);
          if (card?.key !== 'prince') return `Play the ${named(view, 'prince')} on Rival. A ${named(view, 'guard')} can also name her, but this lesson is the discard.`;
          if (body.targetId === 'you') return `Do not choose yourself. You would discard a card and draw, and you might be holding the ${named(view, 'princess')} at another table. Choose Rival.`;
          return '';
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'prince').id, targetId: 'them' }),
        hold: (theme) => `A ${cardTitle('prince', theme)} on a known ${cardTitle('princess', theme)} removes them with no redraw.`,
      },
    ],
    debrief: (game) => `They are out, and the ${cardTitle('princess', game.theme)} never got a replacement. Choosing yourself is how you throw away a bad card. Never do it when the other card might be the ${cardTitle('princess', game.theme)}. If the deck is empty, that self-draw is the hidden set-aside.`,
  },
  {
    id: 'king',
    kicker: 'Trading',
    title: 'Take the card you have seen',
    build: afterLook({ youKeep: 'king', rivalHold: 'princess', rivalPlay: 'spy', drawn: 'guard' }),
    beats: [
      {
        prompt: (theme) => `You saw the ${cardTitle('princess', theme)} and they still hold her. A ${cardTitle('king', theme)} trades hands. You would give away the other card and take hers.`,
        accept(view, body) {
          return must(view, body, 'king', `Play the ${named(view, 'king')}. You want the ${named(view, 'princess')}, and you do not want to give one away.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'king').id, targetId: 'them' }),
        hold: (theme) => `The ${cardTitle('king', theme)} takes a card you have seen, or gives away a card you do not want. Do not trade the ${cardTitle('princess', theme)} away.`,
      },
    ],
    debrief: (game) => `The ${cardTitle('princess', game.theme)} is yours. Trading the other way, when you are the one holding her, hands them the highest card in the round.`,
  },
  {
    id: 'chancellor',
    kicker: 'The extra cards',
    title: 'Keep the best and bury the threat',
    build: (theme) => openHand({
      theme,
      aside: ['baron', 'priest', 'handmaid'],
      reserve: 'countess',
      you: ['chancellor', 'spy'],
      rival: 'guard',
      rest: ['princess', 'guard'],
    }),
    beats: [
      {
        prompt: (theme) => `Two cards are still in the deck. The ${cardTitle('chancellor', theme)} lets you draw them, keep one, and choose the order of the rest.`,
        accept(view, body) {
          return must(view, body, 'chancellor', `Play the ${named(view, 'chancellor')}. The ${named(view, 'spy')} can wait. You want the choice of cards.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'chancellor').id }),
      },
      {
        prompt: (theme) => `Keep the card that wins a showdown. The first card you put back is the next one drawn. A ${cardTitle('guard', theme)} can name the ${cardTitle('princess', theme)}. A ${cardTitle('spy', theme)} cannot.`,
        accept(view, body) {
          const cards = view.you.pending?.cards ?? [];
          const keep = cards.find((card) => card.id === body.keepId);
          const order = (body.bottom ?? []).map((id) => cards.find((card) => card.id === id)?.key);
          if (keep?.key !== 'princess') return `Keep the ${named(view, 'princess')}. She is higher than anything they can still hold.`;
          if (order[0] !== 'spy' || order[1] !== 'guard') {
            return `Put the ${named(view, 'spy')} back first and the ${named(view, 'guard')} second. They draw the ${named(view, 'spy')}. The ${named(view, 'guard')}, which could name your ${named(view, 'princess')}, stays deeper.`;
          }
          return '';
        },
        solution: (view) => {
          const cards = view.you.pending.cards;
          const id = (key) => cards.find((card) => card.key === key).id;
          return { keepId: id('princess'), bottom: [id('spy'), id('guard')] };
        },
        hold: (theme) => `From the ${cardTitle('chancellor', theme)}, you kept the ${cardTitle('princess', theme)} and handed over the ${cardTitle('spy', theme)} before the ${cardTitle('guard', theme)}.`,
      },
    ],
    debrief: () => 'The first card returned is drawn sooner. Use that order to hand the next player the card that is less able to knock you out.',
  },
  {
    id: 'spy',
    kicker: 'The extra favor',
    title: 'A Spy is a token, not the round',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'priest', 'baron'],
      reserve: 'handmaid',
      you: ['spy', 'princess'],
      rival: 'guard',
    }),
    beats: [
      {
        prompt: (theme) => `The deck is empty after this play. You hold a ${cardTitle('spy', theme)} and the ${cardTitle('princess', theme)}. Playing the ${cardTitle('spy', theme)} does nothing by itself. At the end, if you are the only one still in who played one, you take an extra favor.`,
        accept(view, body) {
          return must(view, body, 'spy', `Play the ${named(view, 'spy')} and keep the ${named(view, 'princess')}. An unplayed ${named(view, 'spy')} scores nothing, and playing the ${named(view, 'princess')} puts you out.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'spy').id }),
        hold: (theme) => `A played ${cardTitle('spy', theme)} scores one extra favor only if you are the only player still in who played or discarded one.`,
      },
    ],
    debrief: (game) => `You won the showdown with the ${cardTitle('princess', game.theme)}, and the ${cardTitle('spy', game.theme)} added one favor because Rival never played one. That extra favor does not decide who leads the next round, and one favor is not the match. If you had both played a ${cardTitle('spy', game.theme)}, nobody would take it. A ${cardTitle('spy', game.theme)} played by someone who is knocked out does not count. Holding one, and never playing it, does not count either.`,
  },
  {
    id: 'round',
    kicker: 'A full round',
    title: 'Look, hold the fact, then strike',
    build: (theme) => openHand({
      theme,
      aside: ['guard', 'baron', 'handmaid'],
      reserve: 'countess',
      you: ['priest', 'guard'],
      rival: 'princess',
      rest: ['spy', 'prince'],
    }),
    beats: [
      {
        prompt: 'You do not know their card yet. Look first.',
        accept(view, body) {
          return must(view, body, 'priest', `Play the ${named(view, 'priest')}. A guess before the look is a guess in the dark.`);
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'priest').id, targetId: 'them' }),
        reply(game) {
          if (game.phase === 'play' && game.currentId() === 'them') playKey(game, 'them', 'spy');
        },
        hold: (theme) => `Rival holds the ${cardTitle('princess', theme)} until you see it played.`,
      },
      {
        prompt: (theme) => `Rival played a ${cardTitle('spy', theme)}. The ${cardTitle('princess', theme)} is still hidden, so the fact held. You drew a ${cardTitle('prince', theme)}. Make them discard her.`,
        accept(view, body) {
          const card = cardOf(view, body);
          if (card?.key !== 'prince') return `Play the ${named(view, 'prince')} on Rival. The fact is still true.`;
          if (body.targetId !== 'them') return 'Choose Rival.';
          return '';
        },
        solution: (view) => ({ cardId: view.you.hand.find((card) => card.key === 'prince').id, targetId: 'them' }),
        hold: () => 'You spent the fact on the same round you learned it.',
      },
    ],
    debrief: () => 'That is the shape of a round. Learn something the table cannot see, keep it until their next card is on the table, and spend a card on it while it is still true.',
    closing: (theme) => [
      `The highest card still held wins a showdown. The ${cardTitle('princess', theme)} wins by staying in your hand.`,
      `The ${cardTitle('countess', theme)} leaves without you showing the ${cardTitle('king', theme)} or a ${cardTitle('prince', theme)}.`,
      'A look, a comparison, and a missed name last until that player draws, discards, or trades. Write the fact down, then spend it.',
      'Do not name a card that is already fully visible.',
      'Compare when the card you keep is higher. A low card makes the comparison lose.',
      'Protection ends at the start of your next turn, before you draw. Use it to shelter a card you must keep.',
      `A ${cardTitle('prince', theme)} on a known ${cardTitle('princess', theme)} removes them with no redraw. Do not choose yourself while you might hold her.`,
      `A ${cardTitle('king', theme)} takes a card you have seen, or gives away a card you do not want.`,
      `From the ${cardTitle('chancellor', theme)}, keep the best card. The first card you put back is drawn next.`,
      `A ${cardTitle('spy', theme)} scores one extra favor only for the sole player still in who played or discarded one. It is not, by itself, the round.`,
    ],
  },
];

/** Apply one practice decision. A wrong line leaves the game untouched. */
export function judge(lesson, beatIndex, game, body) {
  const beat = lesson.beats[beatIndex];
  const why = beat.accept(game.view('you'), body);
  if (why) return { ok: false, why };
  const result = body.keepId ? game.chancellor('you', body) : game.play('you', body);
  if (!result.ok) return { ok: false, why: result.error };
  if (typeof beat.reply === 'function') beat.reply(game);
  return { ok: true };
}
