import { BY_KEY, CHARACTERS, FAVOR_TO_WIN, GUESSABLE, TIMER_CHOICES, needsTarget } from '/shared/rules.js';
import { GameSocket, getName, setName } from './net.js';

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

function blankChoice() {
  return { cardId: null, targetId: null, guess: null, keepId: null, bury: [] };
}

function fillRules() {
  const cards = CHARACTERS.map(
    (card) => `<article class="rule-card">
      <img src="/art/${card.key}.svg" alt="" width="240" height="320">
      <div>
        <h2>${card.value}. ${esc(card.character)}, the ${esc(card.name)}</h2>
        <p>${esc(card.blurb)} ${card.count} in the full deck${card.classicCut ? `. The classic game removes ${card.classicCut}.` : '.'}</p>
      </div>
    </article>`,
  ).join('');
  document.querySelector('#rules-body').innerHTML = `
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

fillRules();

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
const socket = new GameSocket((state) => render(state));
if (invited) socket.wantCode = invited;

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
  if (event.target.id !== 'name') return;
  setName(event.target.value);
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => socket.rename(), 300);
});

app.addEventListener('change', (event) => {
  const el = event.target;
  if (el.name === 'edition') socket.send({ t: 'config', change: { edition: el.value } });
  if (el.id === 'timer') socket.send({ t: 'config', change: { timer: Number(el.value) } });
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
    const name = document.querySelector('#name');
    if (name) setName(name.value);
    socket.rename();
    socket.send({ t: 'create' });
    return;
  }
  if (data.act === 'join') {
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
    const cards = game?.you.pending?.cards ?? [];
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
    socket.send({ t: 'play', cardId: choice.cardId, targetId: choice.targetId ?? '', guess: choice.guess ?? '' });
    return;
  }
  if (data.act === 'bury-play') {
    socket.send({ t: 'chancellor', keepId: choice.keepId, bottom: choice.bury });
    return;
  }
  if (data.act === 'again' || data.act === 'start') return socket.send({ t: 'start' });
  if (data.act === 'add-bot' || data.act === 'next' || data.act === 'lobby' || data.act === 'leave') {
    socket.send({ t: data.act === 'add-bot' ? 'add-bot' : data.act });
  }
  if (data.act === 'remove-bot') socket.send({ t: 'remove-bot', id: data.id });
}

function render(state) {
  syncUrl(state);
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

function gate(state) {
  const error = state.error ? `<p class="error-line">${esc(state.error)}</p>` : '';
  return `<main class="gate">
    <img class="mark" src="/icon.svg" alt="">
    <h1>${esc(brand)}</h1>
    <p class="lede">${esc(tagline)}</p>
    ${error}
    <form class="stack">
      <label>Your name <input id="name" name="name" maxlength="18" autocomplete="nickname" placeholder="Suitor" value="${esc(getName())}"></label>
      <button type="submit" data-act="create">Open a table</button>
    </form>
    <form class="stack">
      <label>Table code <input id="code" name="code" maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
      <button type="submit" data-act="join">Sit down</button>
    </form>
    <p class="row"><button type="button" class="quiet" data-act="rules">How to play</button></p>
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
  const controls = host
    ? `<fieldset class="field">
        <legend>Deck</legend>
        <label><input type="radio" name="edition" value="full" ${view.settings.edition === 'full' ? 'checked' : ''}> Full deck, 2 to 6</label>
        <label><input type="radio" name="edition" value="classic" ${view.settings.edition === 'classic' ? 'checked' : ''}> Classic deck, 2 to 4</label>
      </fieldset>
      <label>Turn clock <select id="timer">${timers}</select></label>
      <p class="row">
        <button type="button" data-act="add-bot" ${count >= 6 ? 'disabled' : ''}>Add a computer suitor</button>
        <button type="button" data-act="start" ${count < 2 || classicBlocked ? 'disabled' : ''}>Deal the cards</button>
      </p>
      ${classicBlocked ? '<p>The classic deck is for 2 to 4 players. Remove a suitor, or switch to the full deck.</p>' : ''}`
    : '<p>Waiting for the host to deal.</p>';
  return `<main class="lobby">
    <div class="bar">
      <img class="mark" src="/icon.svg" alt="">
      <p class="row">
        <button type="button" class="quiet" data-act="rules">How to play</button>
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
  const reserve = game.reserve ? `<img class="back" src="/art/back.svg" alt="One letter set aside face down" width="240" height="320">` : '';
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
      <h2>What happened</h2>
      <ol>${game.log.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>
    </section>
  </main>`;
}

function heading(game) {
  if (game.phase === 'over') return 'The letter is accepted';
  if (game.phase === 'reveal') return `Round ${game.round} is over`;
  return `Round ${game.round}`;
}

function turnLine(game, playerId) {
  if (game.phase === 'over') {
    const names = game.winners.map((id) => nameOf(game, id));
    return names.length > 1 ? `${names.join(' and ')} share the game.` : `${names[0]} has the favor of the court.`;
  }
  if (game.phase === 'reveal') return 'Look at the round, then deal the next one.';
  if (game.phase === 'chancellor' && game.turn === playerId) return 'Keep one letter and put the rest under the deck.';
  if (game.turn === playerId) return 'Your letter.';
  return `Waiting for ${nameOf(game, game.turn)}.`;
}

function banner(game, state) {
  if (game.phase !== 'reveal' && game.phase !== 'over') return '';
  const reveal = game.reveal;
  const names = (reveal?.roundWinners ?? []).map((id) => esc(nameOf(game, id)));
  const winners = names.join(', ');
  const verb = names.length > 1 ? 'take' : 'takes';
  const spy = reveal?.spy ? `<p>${esc(nameOf(game, reveal.spy))} takes the Spy’s favor.</p>` : '';
  let hands = '';
  if (reveal?.reason === 'deck') {
    hands = `<div class="minis">${Object.entries(reveal.hands)
      .map(([id, card]) => `<figure class="mini"><img src="/art/${card.key}.svg" alt="" width="240" height="320"><figcaption>${esc(nameOf(game, id))} holds ${esc(BY_KEY[card.key].character)}</figcaption></figure>`)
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
    player.out ? 'out of the round' : '',
    player.protected ? 'veiled' : '',
  ].filter(Boolean);
  const gems = Array.from({ length: Math.max(game.favorToWin, player.tokens) }, (_, index) =>
    `<span class="gem${index < player.tokens ? '' : ' empty'}"></span>`,
  ).join('');
  const played = player.played.map((card) => mini(card)).join('');
  const discarded = player.discarded.map((card) => mini(card)).join('');
  const hidden = player.id === playerId
    ? ''
    : Array.from({ length: player.handCount }, (_, index) =>
        `<img class="back" src="/art/back.svg" alt="${index === 0 ? 'Face down letter' : ''}" width="240" height="320">`,
      ).join('');
  return `<li class="seat ${classes}">
    <h2>${esc(player.name)}</h2>
    ${extra.length ? `<p>${extra.join(', ')}</p>` : ''}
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
    .map((card) => {
      const locked = you.must && card.id !== you.must;
      return `<button type="button" class="letter" data-act="card" data-id="${esc(card.id)}" data-focus="card-${esc(card.id)}" aria-pressed="${choice.cardId === card.id}" ${locked ? 'disabled' : ''}>
        ${portrait(card)}
      </button>`;
    })
    .join('');
  const selected = you.hand.find((card) => card.id === choice.cardId);
  let follow = '';
  if (selected && needsTarget(selected.key)) {
    const targets = you.targets[selected.key] ?? [];
    if (!targets.length) follow += '<p>Everyone else is veiled, so this letter has nowhere to go.</p>';
    else {
      follow += `<div class="choices">${targets
        .map((id) => `<button type="button" class="choice" data-act="target" data-id="${esc(id)}" data-focus="target-${esc(id)}" aria-pressed="${choice.targetId === id}">${esc(id === playerId ? 'Yourself' : nameOf(game, id))}</button>`)
        .join('')}</div>`;
    }
    if (selected.key === 'guard' && targets.length) {
      follow += `<div class="guesses">${GUESSABLE.map((key) => {
        const card = BY_KEY[key];
        return `<button type="button" class="choice" data-act="guess" data-key="${key}" data-focus="guess-${key}" aria-pressed="${choice.guess === key}">${esc(card.character)}, the ${esc(card.name)}</button>`;
      }).join('')}</div>`;
    }
  }
  const ready = canPlay(selected, you);
  const label = selected?.key === 'princess' ? 'Play the Princess and leave the round' : 'Play this letter';
  return `<section class="play">
    <h2>Your hand</h2>
    ${you.must ? '<p>The Countess has to be played while you hold the King or a Prince.</p>' : ''}
    <div class="hand">${cards}</div>
    ${follow}
    <button type="button" data-act="play" data-focus="play" ${ready ? '' : 'disabled'}>${label}</button>
    ${noteList(game)}
  </section>`;
}

function chancellor(game) {
  const cards = game.you.pending.cards;
  const buttons = cards
    .map((card) => `<button type="button" class="letter" data-act="keep" data-id="${esc(card.id)}" data-focus="keep-${esc(card.id)}" aria-pressed="${choice.keepId === card.id}">${portrait(card)}</button>`)
    .join('');
  const rest = cards.filter((card) => card.id !== choice.keepId);
  let order = '';
  if (choice.keepId && rest.length > 1) {
    order = `<p>Choose the letter that will be drawn sooner, then the other.</p><div class="choices">${rest
      .map((card) => {
        const place = choice.bury.indexOf(card.id);
        const text = place === -1 ? 'Put under the deck' : place === 0 ? 'Drawn sooner' : 'Drawn later';
        return `<button type="button" class="choice" data-act="bury" data-id="${esc(card.id)}" data-focus="bury-${esc(card.id)}" aria-pressed="${place >= 0}" ${place >= 0 ? 'disabled' : ''}>${esc(BY_KEY[card.key].character)}: ${text}</button>`;
      })
      .join('')}</div>`;
  }
  if (choice.keepId && rest.length === 1) {
    order = `<p>${esc(BY_KEY[rest[0].key].character)} goes back under the deck.</p>`;
  }
  const ready = choice.keepId && choice.bury.length === cards.length - 1;
  return `<section class="play">
    <h2>The Chancellor</h2>
    <p>Keep one letter. The first letter you put back is the one drawn sooner.</p>
    <div class="hand">${buttons}</div>
    ${order}
    <button type="button" data-act="bury-play" data-focus="bury-play" ${ready ? '' : 'disabled'}>Keep this letter</button>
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
  const notes = game.you.notes ?? [];
  if (!notes.length) return '';
  const lines = notes
    .map((note) => {
      const who = nameOf(game, note.targetId || note.otherId);
      const card = BY_KEY[note.card.key];
      return `<li>You saw ${esc(who)} holding ${esc(card.character)}, the ${esc(card.name)}.</li>`;
    })
    .join('');
  return `<ul class="notes">${lines}</ul>`;
}

function portrait(card) {
  const info = BY_KEY[card.key];
  return `<img src="/art/${card.key}.svg" alt="" width="240" height="320">
    <span class="rank">${info.value}</span>
    <span class="who">${esc(info.character)}</span>
    <span class="role">${esc(info.name)}</span>
    <span class="blurb">${esc(info.blurb)}</span>`;
}

function mini(card) {
  const info = BY_KEY[card.key];
  return `<figure class="mini"><img src="/art/${card.key}.svg" alt="" width="240" height="320"><figcaption>${esc(info.character)}</figcaption></figure>`;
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
  if (!state.code && invited && state.status !== 'open' && !state.error) return;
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
  const el = saved.key.startsWith('name') || saved.key === 'code' || saved.key === 'timer'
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
