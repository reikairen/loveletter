import { BY_KEY, CHARACTERS, FAVOR_TO_WIN, GUESSABLE, TIMER_CHOICES, cardTitle, needsTarget } from '/shared/rules.js';
import { LESSONS, judge } from '/shared/practice.js';
import { notebookFacts } from '/shared/notebook.js';
import { GameSocket, getName, load, save, setName } from './net.js';

const app = document.querySelector('#app');
const announce = document.querySelector('#announce');
const alertBox = document.querySelector('#alert');
const rules = document.querySelector('#rules');
const brand = app.dataset.brand || 'Love Letter';
const tagline = app.dataset.tagline || '';

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

let choice = blankChoice();
let choiceKey = '';
let lastSpoken = '';
let lastLog = '';
let lastTurn = null;
let nameTimer = 0;
let deckTheme = 'court';
let rulesTheme = '';
let rememberChoice = load('notebook', null);
let forgotten = new Set();
let notebookRound = 0;
let practice = null;
let practiceStamp = '';

const FILM_LINES = [
  ['princess', 'Play or discard this and you are out.'],
  ['countess', 'Must be played with a 7 or a 5. It may be played as a bluff.'],
  ['king', 'Swap hands with an opponent.'],
  ['chancellor', 'Draw 2, keep 1, and bury the rest in any order.'],
  ['prince', 'Anyone, even you, discards and redraws.'],
  ['handmaid', 'Protected until your next turn starts.'],
  ['baron', 'Compare in secret. The lower card is out.'],
  ['priest', 'Secretly look at an opponent’s card.'],
  ['guard', 'Guess any other rank. A hit knocks them out.'],
  ['spy', 'The sole surviving player who used one gains 1 bonus token.'],
];

function blankChoice() {
  return { cardId: null, targetId: null, guess: null, keepId: null, bury: [] };
}

function courtRules() {
  const cards = CHARACTERS.map(
    (card) => `<article class="rule-card">
      <img src="/art/${card.key}.svg" alt="" width="240" height="320">
      <div>
        <h2>${card.value}. ${esc(card.character)}, the ${esc(card.name)}</h2>
        <p>${esc(card.blurb)} ${card.count} in the full deck${card.classicCut ? `. The classic game removes ${card.classicCut}.` : '.'}</p>
      </div>
    </article>`,
  ).join('');
  return `
    <p>Each suitor holds one letter, draws a second, and plays one of them. Played letters stay face up. A suitor who is out discards the letter still in hand, face up, and that letter’s effect does not happen. The Princess is the exception: playing her, or discarding her, puts that suitor out at once.</p>
    <p>The round ends when one suitor is left, or when someone finishes a turn and the deck is empty. An empty deck is won by the highest letter still held. A tie gives each of those suitors a favor. The last suitor in a round wins it, and does not show the letter they still hold.</p>
    <p>If exactly one suitor who is still in the round played or discarded a Spy, that suitor takes one extra favor. Holding a Spy is not enough, and a Spy favor is not a round win.</p>
    <p>Favor to win the game is 6 with two players, 5 with three, 4 with four, and 3 with five or six. With two players, three letters are set aside face up and one face down. With more players, only one letter is set aside face down.</p>
    <p>The Countess must be played when the other letter is the King or a Prince. That rule is for the play itself. It does not decide which letter the Chancellor keeps.</p>
    <p>The Handmaid veils you until the start of your next turn. If everyone else is veiled, the Guard, Priest, Baron, and King do nothing, and the Prince must choose you.</p>
    <p>The classic game is for two to four players. It removes one Guard, both Chancellors, and both Spies.</p>
    ${cards}
    <p class="fine">Unofficial fan game. Love Letter is published by Z-Man Games. These portraits are original drawings of characters from The Legend of Zelda, Nintendo. This table is not affiliated with either of them.</p>
  `;
}

function filmRules() {
  const lines = FILM_LINES.map(([key, line]) => {
    const card = BY_KEY[key];
    return `<li>${card.value}. ${esc(cardTitle(key, 'microfilm'))}, ${card.count} in the full deck. ${esc(line)}</li>`;
  }).join('');
  return `
    <p>Each agent holds one card, draws a second, and plays one of them. Played cards stay face up. An agent whose cover is blown discards the card still in hand, face up, and that card’s effect does not happen. The Defector is the exception: playing or discarding that card puts the agent out at once.</p>
    <p>The round ends when one agent is left, or when someone finishes a turn and the deck is empty. An empty deck is won by the highest card still held. A tie gives each of those agents a favor. The last agent in a round wins it, and does not show the card they still hold.</p>
    <p>If exactly one agent who is still in the round played or discarded a Sleeper, that agent takes one extra favor. Holding a Sleeper is not enough, and a Sleeper favor is not a round win.</p>
    <p>Favor to win the game is 6 with two players, 5 with three, 4 with four, and 3 with five or six. With two players, three cards are set aside face up and one face down. With more players, only one card is set aside face down.</p>
    <p>The Ambassador must be played when the other card is the Double Agent or a Handler. That rule is for the play itself. It does not decide which card the Cipher Clerk keeps.</p>
    <p>Safe House protects you until the start of your next turn. If everyone else is protected, Counterintelligence, Wiretap, Checkpoint, and the Double Agent do nothing, and the Handler must choose you.</p>
    <p>The classic game is for two to four players. It removes one Counterintelligence, both Cipher Clerks, and both Sleepers.</p>
    <figure class="guide">
      ${face('guide', { alt: '', lazy: true })}
      <figcaption class="sr"><p>Microfilm field guide.</p><ul>${lines}</ul><p>Favor to win: 2 players need 6, 3 need 5, 4 need 4, 5 need 3, and 6 need 3.</p></figcaption>
    </figure>
    <p class="fine">Unofficial fan game. Love Letter is published by Z-Man Games. Microfilm is an extra set of cards for this table.</p>
  `;
}

function syncRules(theme) {
  if (theme === rulesTheme) return;
  rulesTheme = theme;
  document.querySelector('#rules-body').innerHTML = theme === 'microfilm' ? filmRules() : courtRules();
}

syncRules('court');

if (!('closedBy' in HTMLDialogElement.prototype)) {
  let pressedOutside = false;
  const outside = (event) => {
    const rect = rules.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  rules.addEventListener('pointerdown', (event) => {
    pressedOutside = outside(event);
  });
  rules.addEventListener('pointerup', (event) => {
    if (pressedOutside && outside(event)) rules.close();
  });
}

const invited = location.pathname.match(/^\/g\/([A-Za-z]{4})\/?$/)?.[1]?.toUpperCase() ?? '';
// Someone new gives a name before sitting down. A seat this browser already has comes straight back.
let asking = Boolean(invited) && !getName().trim() && load('table', null) !== invited;
let codeDraft = invited;
let listed = load('listed', true);
const socket = new GameSocket((state) => render(state));
if (invited && !asking) socket.wantCode = invited;

app.addEventListener('click', (event) => {
  const el = event.target.closest('[data-act]');
  if (!el || !app.contains(el)) return;
  if (el.closest('form') && el.type === 'submit') return;
  act(el.dataset);
});

app.addEventListener('submit', (event) => {
  event.preventDefault();
  const el = event.submitter;
  if (el?.dataset.act) act(el.dataset);
});

app.addEventListener('input', (event) => {
  if (event.target.id === 'code') codeDraft = event.target.value;
  if (event.target.id !== 'name') return;
  setName(event.target.value);
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => socket.rename(), 300);
});

app.addEventListener('change', (event) => {
  const el = event.target;
  if (el.name === 'edition') socket.send({ t: 'config', change: { edition: el.value } });
  if (el.name === 'theme') socket.send({ t: 'config', change: { theme: el.value } });
  if (el.id === 'timer') socket.send({ t: 'config', change: { timer: Number(el.value) } });
  if (el.id === 'listed') {
    listed = el.checked;
    save('listed', listed);
    if (socket.state.view) socket.send({ t: 'config', change: { listed } });
  }
  if (el.id === 'remember') {
    rememberChoice = el.checked;
    save('notebook', el.checked);
    if (practice) practice.remember = el.checked;
    render(socket.state);
  }
});

setInterval(paintClock, 250);

function act(data) {
  const state = socket.state;
  const game = state.view?.game;
  if (data.act === 'rules') {
    if (!rules.open) rules.showModal();
    return;
  }
  if (data.act === 'create') {
    asking = false;
    const name = document.querySelector('#name');
    if (name) setName(name.value);
    socket.rename();
    socket.send({ t: 'create', listed });
    return;
  }
  if (data.act === 'join') {
    asking = false;
    const name = document.querySelector('#name');
    const code = document.querySelector('#code');
    if (name) setName(name.value);
    socket.rename();
    const joined = (code?.value || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (joined) socket.send({ t: 'join', code: joined });
    return;
  }
  if (data.act === 'copy') {
    const url = `${location.origin}/g/${state.code}`;
    navigator.clipboard?.writeText(url).then(
      () => speak('Link copied.'),
      () => speak(url),
    );
    return;
  }
  if (data.act === 'card') {
    choice = { ...blankChoice(), cardId: data.id };
    render(state);
    return;
  }
  if (data.act === 'target') {
    choice.targetId = data.id;
    render(state);
    return;
  }
  if (data.act === 'guess') {
    choice.guess = data.key;
    render(state);
    return;
  }
  if (data.act === 'keep') {
    const cards = (practice ? practice.game.view('you') : game)?.you.pending?.cards ?? [];
    const rest = cards.filter((card) => card.id !== data.id);
    choice.keepId = data.id;
    choice.bury = rest.length === 1 ? rest.map((card) => card.id) : [];
    render(state);
    return;
  }
  if (data.act === 'bury') {
    if (!choice.bury.includes(data.id)) choice.bury = [...choice.bury, data.id];
    render(state);
    return;
  }
  if (data.act === 'play') {
    if (practice) return submitPractice({ cardId: choice.cardId, targetId: choice.targetId ?? '', guess: choice.guess ?? '' });
    socket.send({ t: 'play', cardId: choice.cardId, targetId: choice.targetId ?? '', guess: choice.guess ?? '' });
    return;
  }
  if (data.act === 'bury-play') {
    if (practice) return submitPractice({ keepId: choice.keepId, bottom: choice.bury });
    socket.send({ t: 'chancellor', keepId: choice.keepId, bottom: choice.bury });
    return;
  }
  if (data.act === 'practice') return startPractice(socket.state.view?.settings?.theme === 'microfilm' ? 'microfilm' : 'court');
  if (data.act === 'practice-leave') {
    practice = null;
    practiceStamp = '';
    render(socket.state);
    return;
  }
  if (data.act === 'practice-next') return advancePractice();
  if (data.act === 'forget') {
    (practice ? practice.forgotten : forgotten).add(data.id);
    render(socket.state);
    return;
  }
  if (data.act === 'again' || data.act === 'start') return socket.send({ t: 'start' });
  if (data.act === 'add-bot' || data.act === 'next' || data.act === 'lobby' || data.act === 'leave') {
    socket.send({ t: data.act === 'add-bot' ? 'add-bot' : data.act });
  }
  if (data.act === 'remove-bot') socket.send({ t: 'remove-bot', id: data.id });
}

function render(state) {
  if (state.code) codeDraft = '';
  syncUrl(state);
  if (practice) {
    deckTheme = practice.theme === 'microfilm' ? 'microfilm' : 'court';
    syncRules(deckTheme);
    syncChoice(practice.game.view('you'));
    const savedPractice = captureFocus();
    app.innerHTML = practiceView();
    restoreFocus(savedPractice);
    focusPractice();
    return;
  }
  const round = state.view?.game?.round ?? 0;
  if (round !== notebookRound) {
    notebookRound = round;
    forgotten = new Set();
  }
  const nextTheme = state.view?.game?.theme || state.view?.settings?.theme;
  deckTheme = nextTheme === 'microfilm' ? 'microfilm' : 'court';
  syncRules(deckTheme);
  syncChoice(state.view?.game);
  const saved = captureFocus();
  const connection = state.status === 'closed' || (state.status === 'connecting' && state.view);
  setAlert(connection ? 'The connection dropped. Reconnecting.' : '');
  if (!state.view) {
    app.innerHTML = gate(state);
  } else if (!state.view.game) {
    app.innerHTML = lobby(state);
  } else {
    app.innerHTML = table(state);
    paintClock();
    narrate(state);
  }
  restoreFocus(saved);
}

/** The host's choice is remembered, so a private table is never shown, even for a moment. */
function zoneSwitch(checked, quiet) {
  return `<div class="choice-row">
      <input type="checkbox" id="listed" ${checked ? 'checked' : ''} aria-describedby="listed-hint">
      <label for="listed">Show in Game Zone</label>
    </div>
    <p id="listed-hint">${quiet
      ? 'Turned off because this table was quiet for 30 minutes. Turn it on to be seen again.'
      : 'Anyone there can see your name and take a free seat. Turn this off to play by code only.'}</p>`;
}

function gate(state) {
  const error = state.error ? `<p class="error-line">${esc(state.error)}</p>` : '';
  const name = `<label>Your name <input id="name" name="name" maxlength="18" autocomplete="nickname" placeholder="Suitor" value="${esc(getName())}"></label>`;
  const open = `<form class="stack">
      ${asking ? '' : name}
      ${state.zone ? zoneSwitch(listed) : ''}
      <button type="submit" data-act="create">Open a table</button>
    </form>`;
  // Someone who came by a link means to join, so Enter after the name must not open a table.
  const join = `<form class="stack">
      ${asking ? name : ''}
      <label>Table code <input id="code" name="code" maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(codeDraft)}"></label>
      <button type="submit" data-act="join">Sit down</button>
    </form>`;
  return `<main class="gate">
    <img class="mark" src="/icon.svg" alt="">
    <h1>${esc(brand)}</h1>
    <p class="lede">${esc(tagline)}</p>
    ${error}
    ${asking ? `<p>Enter your name, then sit down at table ${esc(invited)}.</p>` : ''}
    ${asking ? join + open : open + join}
    <p class="row">
      <button type="button" class="quiet" data-act="rules">How to play</button>
      <button type="button" class="quiet" data-act="practice">Practice a round</button>
    </p>
    <p class="fine">Unofficial fan game. Love Letter is published by Z-Man Games. The portraits are original drawings of Zelda characters, and this table is not affiliated with Nintendo.</p>
  </main>`;
}

function lobby(state) {
  const view = state.view;
  const host = view.hostId === state.playerId;
  const count = view.seats.length;
  const classicBlocked = view.settings.edition === 'classic' && count > 4;
  const seats = view.seats
    .map((seat) => {
      const who = `${esc(seat.name)}${seat.bot ? ', computer' : ''}${seat.id === state.playerId ? ', you' : ''}`;
      const remove = host && seat.bot ? `<button type="button" class="quiet" data-act="remove-bot" data-id="${esc(seat.id)}">Remove</button>` : '';
      return `<li><span>${who}</span>${remove}</li>`;
    })
    .join('');
  const timers = TIMER_CHOICES.map((seconds) => {
    const label = seconds === 0 ? 'No clock' : `${seconds} seconds`;
    return `<option value="${seconds}" ${view.settings.timer === seconds ? 'selected' : ''}>${label}</option>`;
  }).join('');
  const error = state.error ? `<p class="error-line">${esc(state.error)}</p>` : '';
  const theme = view.settings.theme === 'microfilm' ? 'microfilm' : 'court';
  const cardChoice = host
    ? `<fieldset class="field">
        <legend>Cards</legend>
        <div class="choice-row">
          <input type="radio" id="theme-court" name="theme" value="court" ${theme === 'court' ? 'checked' : ''}>
          <label for="theme-court">Court</label>
        </div>
        <div class="choice-row">
          <input type="radio" id="theme-film" name="theme" value="microfilm" ${theme === 'microfilm' ? 'checked' : ''}>
          <label for="theme-film">Microfilm</label>
        </div>
        <div class="preview">${face('back', { alt: theme === 'microfilm' ? 'Microfilm card back' : 'Court cards' })}</div>
      </fieldset>`
    : `<p>Cards: ${theme === 'microfilm' ? 'Microfilm' : 'Court'}</p>`;
  const controls = host
    ? `<fieldset class="field">
        <legend>Deck</legend>
        <label><input type="radio" name="edition" value="full" ${view.settings.edition === 'full' ? 'checked' : ''}> Full deck, 2 to 6</label>
        <label><input type="radio" name="edition" value="classic" ${view.settings.edition === 'classic' ? 'checked' : ''}> Classic deck, 2 to 4</label>
      </fieldset>
      ${cardChoice}
      ${view.zone ? zoneSwitch(view.settings.listed, view.quiet) : ''}
      <label>Turn clock <select id="timer">${timers}</select></label>
      <p class="row">
        <button type="button" data-act="add-bot" ${count >= 6 ? 'disabled' : ''}>Add a computer suitor</button>
        <button type="button" data-act="start" ${count < 2 || classicBlocked ? 'disabled' : ''}>Deal the cards</button>
      </p>
      ${classicBlocked ? '<p>The classic deck is for 2 to 4 players. Remove a suitor, or switch to the full deck.</p>' : ''}`
    : `<p>Waiting for the host to deal.</p>${cardChoice}`;
  return `<main class="lobby">
    <div class="bar">
      <img class="mark" src="/icon.svg" alt="">
      <p class="row">
        <button type="button" class="quiet" data-act="rules">How to play</button>
        <button type="button" class="quiet" data-act="practice">Practice a round</button>
        <button type="button" class="quiet" data-act="leave">Leave the table</button>
      </p>
    </div>
    <h1>Table ${esc(state.code)}</h1>
    <p class="lede">${count} of 6 seated. ${favorLine(count)}</p>
    <label>Your name <input id="name" name="name" maxlength="18" autocomplete="nickname" placeholder="Suitor" value="${esc(getName())}"></label>
    ${error}
    <p class="row"><button type="button" data-act="copy">Copy the link</button></p>
    <ul class="roster">${seats}</ul>
    ${controls}
  </main>`;
}

function table(state) {
  const view = state.view;
  const game = view.game;
  const seatById = new Map(view.seats.map((seat) => [seat.id, seat]));
  const seats = game.players
    .map((player) => seatBlock(player, seatById.get(player.id), game, state.playerId))
    .join('');
  const removed = game.removed.map((card) => mini(card)).join('');
  const aside = deckTheme === 'microfilm' ? 'One card set aside face down' : 'One letter set aside face down';
  const reserve = game.reserve ? `<div class="back">${face('back', { alt: aside })}</div>` : '';
  const error = state.error ? `<p class="error-line">${esc(state.error)}</p>` : '';
  return `<main class="table">
    <div class="board">
      <div class="bar">
        <img class="mark" src="/icon.svg" alt="">
        <p class="row">
          <button type="button" class="quiet" data-act="rules">How to play</button>
          <button type="button" class="quiet" data-act="leave">Leave the table</button>
        </p>
      </div>
      <h1>${esc(heading(game))}</h1>
      <p class="lede">${esc(turnLine(game, state.playerId))} <span id="clock"></span></p>
      ${error}
      ${banner(game, state)}
      <div class="felt">
        <ol class="seats">${seats}</ol>
        <div class="center">
          <p>${game.deck} still in the deck</p>
          ${reserve}
          ${removed ? `<div class="minis">${removed}</div>` : ''}
        </div>
      </div>
      ${actions(game, state.playerId)}
    </div>
    <section class="log">
      ${memoryControl()}
      ${remembering() ? notebookBlock(game) : ''}
      <h2>What happened</h2>
      <ol>${game.log.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>
    </section>
  </main>`;
}

function heading(game) {
  if (game.phase === 'over') return deckTheme === 'microfilm' ? 'The game is won' : 'The letter is accepted';
  if (game.phase === 'reveal') return `Round ${game.round} is over`;
  return `Round ${game.round}`;
}

function turnLine(game, playerId) {
  if (game.phase === 'over') {
    const names = game.winners.map((id) => nameOf(game, id));
    return names.length > 1 ? `${names.join(' and ')} share the game.` : `${names[0]} has the favor of the court.`;
  }
  if (game.phase === 'reveal') return 'Look at the round, then deal the next one.';
  if (game.phase === 'chancellor' && game.turn === playerId) return `Keep one ${paper()} and put the rest under the deck.`;
  if (game.turn === playerId) return deckTheme === 'microfilm' ? 'Your card.' : 'Your letter.';
  return `Waiting for ${nameOf(game, game.turn)}.`;
}

function banner(game, state) {
  if (game.phase !== 'reveal' && game.phase !== 'over') return '';
  const reveal = game.reveal;
  const names = (reveal?.roundWinners ?? []).map((id) => esc(nameOf(game, id)));
  const winners = names.join(', ');
  const verb = names.length > 1 ? 'take' : 'takes';
  const spy = reveal?.spy ? `<p>${esc(nameOf(game, reveal.spy))} takes the ${esc(cardTitle('spy', deckTheme))}’s favor.</p>` : '';
  let hands = '';
  if (reveal?.reason === 'deck') {
    hands = `<div class="minis">${Object.entries(reveal.hands)
      .map(([id, card]) => {
        const caption = deckTheme === 'microfilm' ? cardTitle(card.key, deckTheme) : BY_KEY[card.key].character;
        return `<figure class="mini">${face(card.key, { alt: '', lazy: true })}<figcaption>${esc(nameOf(game, id))} holds ${esc(caption)}</figcaption></figure>`;
      })
      .join('')}</div>`;
  }
  const host = state.view.hostId === state.playerId;
  const next = game.phase === 'reveal' ? `<button type="button" data-act="next">Deal the next round</button>` : '';
  const done = game.phase === 'over' && host
    ? `<p class="row"><button type="button" data-act="again">Deal another game</button><button type="button" class="quiet" data-act="lobby">Back to the table settings</button></p>`
    : '';
  const waiting = game.phase === 'over' && !host ? '<p>Waiting for the host.</p>' : '';
  return `<section class="banner"><p>${winners || 'No one'} ${verb} the round.</p>${spy}${hands}${next}${done}${waiting}</section>`;
}

function seatBlock(player, seat, game, playerId) {
  const classes = [player.id === playerId ? 'you' : '', player.id === game.turn ? 'turn' : '', player.out ? 'out' : ''].filter(Boolean).join(' ');
  const extra = [
    seat?.bot ? 'computer' : '',
    seat?.auto ? 'played by the table' : '',
    player.out ? (deckTheme === 'microfilm' ? 'cover blown' : 'out of the round') : '',
    player.protected ? (deckTheme === 'microfilm' ? 'protected' : 'veiled') : '',
  ].filter(Boolean);
  const gems = Array.from({ length: Math.max(game.favorToWin, player.tokens) }, (_, index) =>
    `<span class="gem${index < player.tokens ? '' : ' empty'}"></span>`,
  ).join('');
  const played = player.played.map((card) => mini(card)).join('');
  const discarded = player.discarded.map((card) => mini(card)).join('');
  const down = deckTheme === 'microfilm' ? 'Face down card' : 'Face down letter';
  const hidden = player.id === playerId
    ? ''
    : Array.from({ length: player.handCount }, (_, index) =>
        `<div class="back">${face('back', { alt: index === 0 ? down : '', lazy: true })}</div>`,
      ).join('');
  const blown = player.out && deckTheme === 'microfilm'
    ? `<div class="minis"><figure class="mini">${face('out', { alt: '', lazy: true })}</figure></div>`
    : '';
  return `<li class="seat ${classes}">
    <h2>${esc(player.name)}</h2>
    ${extra.length ? `<p>${extra.join(', ')}</p>` : ''}
    ${blown}
    <p class="gems" aria-label="${player.tokens} of ${game.favorToWin} favor">${gems}</p>
    ${played ? `<p>Played</p><div class="minis">${played}</div>` : ''}
    ${discarded ? `<p>Discarded</p><div class="minis">${discarded}</div>` : ''}
    ${hidden ? `<p>In hand</p><div class="minis">${hidden}</div>` : ''}
  </li>`;
}

function actions(game, playerId) {
  if (game.phase === 'chancellor' && game.turn === playerId) return chancellor(game);
  if (game.phase !== 'play' || game.turn !== playerId) {
    const notes = noteList(game);
    return notes ? `<section class="play">${notes}</section>` : '';
  }
  const you = game.you;
  if (you.must) choice.cardId = you.must;
  const cards = you.hand
    .map((card, index) => {
      const locked = you.must && card.id !== you.must;
      return `<button type="button" class="letter${deckTheme === 'microfilm' ? ' film' : ''}" data-act="card" data-id="${esc(card.id)}" data-focus="card-${esc(card.id)}" aria-pressed="${choice.cardId === card.id}" ${locked ? 'disabled' : ''}>
        ${portrait(card, { priority: index === 0 })}
      </button>`;
    })
    .join('');
  const selected = you.hand.find((card) => card.id === choice.cardId);
  let follow = '';
  if (selected && needsTarget(selected.key)) {
    const targets = you.targets[selected.key] ?? [];
    if (!targets.length) follow += `<p>Everyone else is ${deckTheme === 'microfilm' ? 'protected' : 'veiled'}, so this ${paper()} has nowhere to go.</p>`;
    else {
      follow += `<div class="choices">${targets
        .map((id) => `<button type="button" class="choice" data-act="target" data-id="${esc(id)}" data-focus="target-${esc(id)}" aria-pressed="${choice.targetId === id}">${esc(id === playerId ? 'Yourself' : nameOf(game, id))}</button>`)
        .join('')}</div>`;
    }
    if (selected.key === 'guard' && targets.length) {
      follow += `<div class="guesses">${GUESSABLE.map((key) => {
        const card = BY_KEY[key];
        const name = deckTheme === 'microfilm' ? cardTitle(key, deckTheme) : `${card.character}, the ${card.name}`;
        return `<button type="button" class="choice" data-act="guess" data-key="${key}" data-focus="guess-${key}" aria-pressed="${choice.guess === key}">${esc(name)}</button>`;
      }).join('')}</div>`;
    }
  }
  const ready = canPlay(selected, you);
  const label = selected?.key === 'princess'
    ? `Play the ${cardTitle('princess', deckTheme)} and leave the round`
    : `Play this ${paper()}`;
  const forced = `The ${cardTitle('countess', deckTheme)} has to be played while you hold the ${cardTitle('king', deckTheme)} or a ${cardTitle('prince', deckTheme)}.`;
  return `<section class="play">
    <h2>Your hand</h2>
    ${you.must ? `<p>${esc(forced)}</p>` : ''}
    <div class="hand">${cards}</div>
    ${follow}
    <button type="button" data-act="play" data-focus="play" ${ready ? '' : 'disabled'}>${label}</button>
    ${noteList(game)}
  </section>`;
}

function chancellor(game) {
  const cards = game.you.pending.cards;
  const noun = paper();
  const buttons = cards
    .map((card, index) => `<button type="button" class="letter${deckTheme === 'microfilm' ? ' film' : ''}" data-act="keep" data-id="${esc(card.id)}" data-focus="keep-${esc(card.id)}" aria-pressed="${choice.keepId === card.id}">${portrait(card, { priority: index === 0 })}</button>`)
    .join('');
  const rest = cards.filter((card) => card.id !== choice.keepId);
  const labelOf = (card) => (deckTheme === 'microfilm' ? cardTitle(card.key, deckTheme) : BY_KEY[card.key].character);
  let order = '';
  if (choice.keepId && rest.length > 1) {
    order = `<p>Choose the ${noun} that will be drawn sooner, then the other.</p><div class="choices">${rest
      .map((card) => {
        const place = choice.bury.indexOf(card.id);
        const text = place === -1 ? 'Put under the deck' : place === 0 ? 'Drawn sooner' : 'Drawn later';
        return `<button type="button" class="choice" data-act="bury" data-id="${esc(card.id)}" data-focus="bury-${esc(card.id)}" aria-pressed="${place >= 0}" ${place >= 0 ? 'disabled' : ''}>${esc(labelOf(card))}: ${text}</button>`;
      })
      .join('')}</div>`;
  }
  if (choice.keepId && rest.length === 1) {
    order = `<p>${esc(labelOf(rest[0]))} goes back under the deck.</p>`;
  }
  const ready = choice.keepId && choice.bury.length === cards.length - 1;
  const clerk = cardTitle('chancellor', deckTheme);
  return `<section class="play">
    <h2>The ${esc(clerk)}</h2>
    <p>Keep one ${noun}. The first ${noun} you put back is the one drawn sooner.</p>
    <div class="hand">${buttons}</div>
    ${order}
    <button type="button" data-act="bury-play" data-focus="bury-play" ${ready ? '' : 'disabled'}>Keep this ${noun}</button>
  </section>`;
}

function canPlay(card, you) {
  if (!card) return false;
  const targets = you.targets[card.key] ?? [];
  if (needsTarget(card.key) && targets.length && !choice.targetId) return false;
  if (card.key === 'guard' && targets.length && !choice.guess) return false;
  return true;
}

function noteList(game) {
  if (remembering()) return '';
  const notes = (game.you?.notes ?? []).filter((note) => note.card);
  if (!notes.length) return '';
  const lines = notes
    .map((note) => {
      const who = nameOf(game, note.targetId || note.otherId);
      const card = BY_KEY[note.card.key];
      const seen = deckTheme === 'microfilm'
        ? `holding the ${cardTitle(note.card.key, deckTheme)}`
        : `holding ${card.character}, the ${card.name}`;
      return `<li>You saw ${esc(who)} ${esc(seen)}.</li>`;
    })
    .join('');
  return `<ul class="notes">${lines}</ul>`;
}

function paper() {
  return deckTheme === 'microfilm' ? 'card' : 'letter';
}

function face(key, opts = {}) {
  const alt = esc(opts.alt ?? '');
  const lazy = opts.lazy ? ' loading="lazy"' : '';
  const priority = opts.priority ? ' fetchpriority="high"' : '';
  if (deckTheme === 'microfilm') {
    const wide = key === 'guide' ? 756 : 640;
    const tall = key === 'guide' ? 1056 : 894;
    return `<picture><source type="image/webp" srcset="/theme/microfilm/${key}.webp"><img src="/theme/microfilm/${key}.png" alt="${alt}" width="${wide}" height="${tall}"${lazy}${priority}></picture>`;
  }
  return `<img src="/art/${key}.svg" alt="${alt}" width="240" height="320"${lazy}${priority}>`;
}

function portrait(card, opts = {}) {
  const info = BY_KEY[card.key];
  if (deckTheme === 'microfilm') {
    const line = Object.fromEntries(FILM_LINES)[card.key] ?? info.blurb;
    const alt = `${info.value}. ${cardTitle(card.key, deckTheme)}. ${line}`;
    return face(card.key, { alt, priority: opts.priority });
  }
  return `${face(card.key, { alt: '', priority: opts.priority })}
    <span class="rank">${info.value}</span>
    <span class="who">${esc(info.character)}</span>
    <span class="role">${esc(info.name)}</span>
    <span class="blurb">${esc(info.blurb)}</span>`;
}

function mini(card) {
  const info = BY_KEY[card.key];
  const caption = deckTheme === 'microfilm' ? cardTitle(card.key, deckTheme) : info.character;
  return `<figure class="mini">${face(card.key, { alt: '', lazy: true })}<figcaption>${esc(caption)}</figcaption></figure>`;
}

function nameOf(game, id) {
  return game.players.find((player) => player.id === id)?.name ?? 'A suitor';
}

function favorLine(count) {
  if (count < 2) return 'Add a suitor, then deal.';
  return `${FAVOR_TO_WIN[count] ?? 3} favor wins.`;
}

function syncChoice(game) {
  const key = game ? `${game.round}:${game.step}:${game.phase}` : '';
  if (key === choiceKey) return;
  choiceKey = key;
  choice = blankChoice();
}

function narrate(state) {
  const game = state.view.game;
  const line = game.log.at(-1) ?? '';
  const yours = (game.phase === 'play' || game.phase === 'chancellor') && game.turn === state.playerId && game.turn !== lastTurn;
  lastTurn = game.turn;
  let message = '';
  if (line && line !== lastLog) message = line;
  lastLog = line;
  if (yours) message = message ? `Your turn. ${message}` : 'Your turn.';
  if (state.error) message = state.error;
  if (message) speak(message);
}

function speak(text) {
  if (!text || text === lastSpoken) return;
  lastSpoken = text;
  announce.textContent = '';
  setTimeout(() => {
    announce.textContent = text;
  }, 40);
}

function setAlert(text) {
  if (alertBox.textContent !== text) alertBox.textContent = text;
}

function paintClock() {
  const el = document.getElementById('clock');
  if (!el) return;
  const deadline = socket.state.view?.deadline;
  if (!deadline) {
    el.textContent = '';
    return;
  }
  const left = Math.max(0, Math.ceil((deadline - (Date.now() + (socket.state.clockOffset || 0))) / 1000));
  const text = left === 1 ? '1 second left.' : `${left} seconds left.`;
  if (el.textContent !== text) el.textContent = text;
}

function syncUrl(state) {
  if (!state.code && invited && (state.status !== 'open' || asking) && !state.error) return;
  const want = state.code ? `/g/${state.code}` : '/';
  const here = location.pathname.replace(/\/$/, '') || '/';
  if (here !== want && (state.code || here.startsWith('/g/'))) history.replaceState(null, '', want);
}

function captureFocus() {
  const el = document.activeElement;
  if (!el || !app.contains(el)) return null;
  const key = el.id || el.getAttribute('data-focus');
  if (!key) return null;
  return { key, start: el.selectionStart, end: el.selectionEnd };
}

function restoreFocus(saved) {
  if (!saved) return;
  const byId = saved.key === 'name' || saved.key === 'code' || saved.key === 'timer' || saved.key === 'remember' || saved.key === 'listed' || saved.key === 'practice-title' || saved.key.startsWith('theme-');
  const el = byId
    ? document.getElementById(saved.key)
    : app.querySelector(`[data-focus="${CSS.escape(saved.key)}"]`);
  if (!el) return;
  el.focus();
  if (typeof saved.start === 'number' && el.setSelectionRange) {
    try {
      el.setSelectionRange(saved.start, saved.end);
    } catch {
      /* some inputs refuse a selection */
    }
  }
}

function remembering() {
  if (practice) return practice.remember;
  return rememberChoice === true;
}

function startPractice(theme) {
  const deck = theme === 'microfilm' ? 'microfilm' : 'court';
  const saved = load('notebook', null);
  practice = {
    index: 0,
    beat: 0,
    done: false,
    feedback: '',
    holds: [],
    forgotten: new Set(),
    theme: deck,
    remember: saved === null ? true : Boolean(saved),
    game: LESSONS[0].build(deck),
  };
  choice = blankChoice();
  choiceKey = '';
  render(socket.state);
}

function advancePractice() {
  if (!practice) return;
  if (practice.index + 1 >= LESSONS.length) {
    practice = null;
    practiceStamp = '';
    render(socket.state);
    return;
  }
  practice.index += 1;
  practice.beat = 0;
  practice.done = false;
  practice.feedback = '';
  practice.holds = [];
  practice.forgotten = new Set();
  practice.game = LESSONS[practice.index].build(practice.theme);
  choice = blankChoice();
  choiceKey = '';
  render(socket.state);
}

function submitPractice(body) {
  const lesson = LESSONS[practice.index];
  const result = judge(lesson, practice.beat, practice.game, body);
  if (!result.ok) {
    practice.feedback = result.why;
    speak(result.why);
    render(socket.state);
    return;
  }
  const beat = lesson.beats[practice.beat];
  if (beat.hold) practice.holds.push(beat.hold(practice.theme));
  practice.beat += 1;
  practice.feedback = '';
  if (practice.beat >= lesson.beats.length) {
    practice.done = true;
    const text = lesson.debrief(practice.game);
    practice.feedback = text;
    speak(text);
  }
  render(socket.state);
}

function focusPractice() {
  if (!practice) return;
  const stamp = `${practice.index}:${practice.beat}:${practice.done}`;
  if (stamp === practiceStamp) return;
  practiceStamp = stamp;
  document.getElementById('practice-title')?.focus();
}

function memoryControl() {
  return `<div class="choice-row">
    <input type="checkbox" id="remember" ${remembering() ? 'checked' : ''}>
    <label for="remember">Remember this round</label>
  </div>`;
}

function notebookBlock(view, holds = [], bag = forgotten) {
  const taught = holds.map((text, index) => ({
    id: `hold-${index}`,
    text,
    shelf: 'From this lesson. It lasts for this deal.',
  }));
  const facts = [...taught, ...notebookFacts(view)].filter((fact) => fact && !bag.has(fact.id));
  const body = facts.length
    ? `<ul class="notebook">${facts.map((fact) => `<li>
        <p>${esc(fact.text)}</p>
        <p class="shelf">${esc(fact.shelf)}</p>
        <button type="button" class="quiet" data-act="forget" data-id="${esc(fact.id)}">Let this go</button>
      </li>`).join('')}</ul>`
    : '<p class="shelf">Nothing to hold yet. A look, a comparison, or a missed name will land here.</p>';
  return `<section class="notebook-wrap" aria-labelledby="notebook-title">
    <h2 id="notebook-title">What you know</h2>
    ${body}
  </section>`;
}

const YOU_VERBS = {
  writes: 'write',
  holds: 'hold',
  puts: 'put',
  plays: 'play',
  names: 'name',
  looks: 'look',
  draws: 'draw',
  wins: 'win',
  trades: 'trade',
  makes: 'make',
  is: 'are',
};

function asYou(line) {
  if (!line.includes('You')) return line;
  const next = line.replace(/\bYou (writes|holds|puts|plays|names|looks|draws|wins|trades|makes|is)\b/g, (_, verb) => `You ${YOU_VERBS[verb]}`);
  return next.startsWith('You ')
    ? next.replace(' and is out', ' and are out').replace(' and studies', ' and study').replace(' and takes', ' and take')
    : next;
}

function practiceView() {
  const lesson = LESSONS[practice.index];
  const view = practice.game.view('you');
  const total = LESSONS.length;
  const number = practice.index + 1;
  const beat = lesson.beats[Math.min(practice.beat, lesson.beats.length - 1)];
  const prompt = typeof beat.prompt === 'function' ? beat.prompt(practice.theme) : beat.prompt;
  const lede = practice.done ? practice.feedback : prompt;
  const coach = !practice.done && practice.feedback ? `<p class="coach wrong">${esc(practice.feedback)}</p>` : '';
  const closing = practice.done && typeof lesson.closing === 'function'
    ? `<ul class="closing">${lesson.closing(practice.theme).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
    : '';
  const last = number >= total;
  const next = practice.done
    ? `<p class="row"><button type="button" data-act="practice-next">${last ? 'Leave practice' : 'Next lesson'}</button></p>`
    : '';
  const removed = view.removed.map((card) => mini(card)).join('');
  const aside = practice.theme === 'microfilm' ? 'One card set aside face down' : 'One letter set aside face down';
  const reserve = view.reserve ? `<div class="back">${face('back', { alt: aside })}</div>` : '';
  const seats = view.players.map((player) => seatBlock(player, null, view, 'you')).join('');
  const memory = remembering()
    ? notebookBlock(view, practice.holds, practice.forgotten)
    : '<p class="shelf">Facts from this deal stay in your head. Turn this on to keep them written down.</p>';
  const log = view.log.map((line) => `<li>${esc(asYou(line))}</li>`).join('');
  return `<main class="table practice">
    <div class="board">
      <div class="bar">
        <p class="kicker">${esc(lesson.kicker)}</p>
        <p class="row">
          <button type="button" class="quiet" data-act="rules">How to play</button>
          <button type="button" class="quiet" data-act="practice-leave">Leave practice</button>
        </p>
      </div>
      <h1 id="practice-title" tabindex="-1">${esc(lesson.title)}</h1>
      <p id="lesson-label">Lesson ${number} of ${total}</p>
      <progress id="lesson-progress" max="${total}" value="${practice.index + (practice.done ? 1 : 0)}" aria-labelledby="lesson-label"></progress>
      <p class="lede">${esc(lede)}</p>
      ${coach}
      ${closing}
      ${next}
      <div class="felt">
        <ol class="seats">${seats}</ol>
        <div class="center">
          <p>${view.deck} still in the deck</p>
          ${reserve}
          ${removed ? `<div class="minis">${removed}</div>` : ''}
        </div>
      </div>
      ${practice.done ? '' : actions(view, 'you')}
    </div>
    <aside class="log">
      ${memoryControl()}
      ${memory}
      <h2>What happened</h2>
      <ol>${log}</ol>
    </aside>
  </main>`;
}
