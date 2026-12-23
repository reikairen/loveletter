/**
 * Love Letter (bag edition): 21 cards, 2 to 6 suitors.
 * Effect lines are a short original summary of the rules, for the cards and the bot.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const CLASSIC_MAX = 4;

/** Favor a player needs. Keyed by the number of players at the table. */
export const FAVOR_TO_WIN = { 2: 6, 3: 5, 4: 4, 5: 3, 6: 3 };

export const TIMER_CHOICES = [0, 30, 45, 60, 90];

export const CHARACTERS = [
  {
    value: 0,
    key: 'spy',
    name: 'Spy',
    character: 'Sheik',
    count: 2,
    classicCut: 2,
    blurb: 'No effect. At the end, if you are the only one still in who played or discarded a Spy, take a favor.',
  },
  {
    value: 1,
    key: 'guard',
    name: 'Guard',
    character: 'Link',
    count: 6,
    classicCut: 1,
    blurb: 'Name a character other than the Guard. If that player holds it, they are out.',
  },
  {
    value: 2,
    key: 'priest',
    name: 'Priest',
    character: 'Impa',
    count: 2,
    blurb: 'Look at another player’s hand.',
  },
  {
    value: 3,
    key: 'baron',
    name: 'Baron',
    character: 'Ganondorf',
    count: 2,
    blurb: 'Compare hands. The lower card is out. A tie changes nothing.',
  },
  {
    value: 4,
    key: 'handmaid',
    name: 'Handmaid',
    character: 'Midna',
    count: 2,
    blurb: 'Until your next turn, other players cannot choose you.',
  },
  {
    value: 5,
    key: 'prince',
    name: 'Prince',
    character: 'Sidon',
    count: 2,
    blurb: 'A chosen player discards and draws. Discarding the Princess puts them out.',
  },
  {
    value: 6,
    key: 'chancellor',
    name: 'Chancellor',
    character: 'Purah',
    count: 2,
    classicCut: 2,
    blurb: 'Draw two, keep one, and put the rest on the bottom in any order.',
  },
  {
    value: 7,
    key: 'king',
    name: 'King',
    character: 'King Rhoam',
    count: 1,
    blurb: 'Trade hands with another player.',
  },
  {
    value: 8,
    key: 'countess',
    name: 'Countess',
    character: 'Urbosa',
    count: 1,
    blurb: 'No effect. You must play her if your other card is the King or a Prince.',
  },
  {
    value: 9,
    key: 'princess',
    name: 'Princess',
    character: 'Zelda',
    count: 1,
    blurb: 'If you play or discard her, you are out of the round.',
  },
];

export const BY_KEY = Object.fromEntries(CHARACTERS.map((c) => [c.key, c]));

/** Characters a Guard is allowed to name. */
export const GUESSABLE = CHARACTERS.filter((c) => c.key !== 'guard').map((c) => c.key);

const NEEDS = new Set(['guard', 'priest', 'baron', 'prince', 'king']);
export const needsTarget = (key) => NEEDS.has(key);

export function copiesOf(key, edition) {
  const card = BY_KEY[key];
  return card.count - (edition === 'classic' ? card.classicCut ?? 0 : 0);
}

export function deckSize(edition) {
  return CHARACTERS.reduce((sum, card) => sum + copiesOf(card.key, edition), 0);
}

export const THEMES = ['court', 'microfilm'];

/** Names printed on the Microfilm cards. The ranks are the court deck's ranks. */
export const MICROFILM = {
  spy: 'Sleeper',
  guard: 'Counterintelligence',
  priest: 'Wiretap',
  baron: 'Checkpoint',
  handmaid: 'Safe House',
  prince: 'Handler',
  chancellor: 'Cipher Clerk',
  king: 'Double Agent',
  countess: 'Ambassador',
  princess: 'Defector',
};

export function cardTitle(key, theme) {
  const card = BY_KEY[key];
  if (!card) return 'a card';
  return theme === 'microfilm' ? MICROFILM[key] : card.name;
}
