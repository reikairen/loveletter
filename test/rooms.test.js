import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Identity } from '../server/identity.js';
import { Rooms } from '../server/rooms.js';

function conn(id, name = id) {
  const c = { playerId: id, name, msgs: [], send: (message) => c.msgs.push(message) };
  c.state = () => c.msgs.filter((message) => message.t === 'state').at(-1);
  c.errors = () => c.msgs.filter((message) => message.t === 'error').map((message) => message.message);
  return c;
}

test('a guest token round-trips and a forged one does not', () => {
  const identity = new Identity('table-secret');
  const issued = identity.issue();
  assert.equal(identity.verify(issued.token), issued.playerId);
  assert.equal(identity.verify(`${issued.token}x`), null);
  assert.equal(identity.verify('not-a-token'), null);
});

test('only the host deals, a seventh suitor is turned away, and hands stay private', () => {
  const rooms = new Rooms();
  const host = conn('host', 'Host');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  const others = ['a', 'b', 'c', 'd', 'e'].map((id) => conn(id, id.toUpperCase()));
  for (const seat of others) rooms.handle(seat, { t: 'join', code });
  const extra = conn('extra', 'Extra');
  rooms.handle(extra, { t: 'join', code });
  assert.match(extra.errors()[0], /full/);

  rooms.handle(others[0], { t: 'start' });
  assert.match(others[0].errors().at(-1), /host/);
  rooms.handle(host, { t: 'start' });

  const mine = host.state().view.game.you.hand.map((card) => card.id);
  const seen = JSON.stringify(others[0].state());
  for (const id of mine) assert.equal(seen.includes(id), false);
  assert.equal(host.state().view.game.reserve.hidden, true);

  const waiting = host.state().view.game.turn === host.playerId ? others[0] : host;
  rooms.handle(waiting, { t: 'play', cardId: 'nope' });
  assert.match(waiting.errors().at(-1), /not your turn/i);
  rooms.close();
});

test('the classic deck rejects a fifth suitor', () => {
  const rooms = new Rooms();
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  rooms.handle(guest, { t: 'join', code });
  rooms.handle(host, { t: 'config', change: { edition: 'classic' } });
  rooms.handle(host, { t: 'add-bot' });
  rooms.handle(host, { t: 'add-bot' });
  rooms.handle(host, { t: 'add-bot' });
  assert.equal(host.state().view.seats.length, 5);
  rooms.handle(host, { t: 'start' });
  assert.match(host.errors().at(-1), /classic/i);
  assert.equal(host.state().view.game, null);
  rooms.close();
});

test('the host chooses court or microfilm, and the deal keeps that choice', () => {
  const rooms = new Rooms();
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  assert.equal(host.state().view.settings.theme, 'court');
  rooms.handle(guest, { t: 'join', code });
  rooms.handle(guest, { t: 'config', change: { theme: 'microfilm' } });
  assert.equal(host.state().view.settings.theme, 'court');
  rooms.handle(host, { t: 'config', change: { theme: 'nope' } });
  assert.equal(host.state().view.settings.theme, 'court');
  rooms.handle(host, { t: 'config', change: { theme: 'microfilm' } });
  assert.equal(host.state().view.settings.theme, 'microfilm');
  rooms.handle(host, { t: 'start' });
  assert.equal(host.state().view.game.theme, 'microfilm');
  rooms.handle(host, { t: 'config', change: { theme: 'court' } });
  assert.equal(host.state().view.game.theme, 'microfilm');
  rooms.close();
});

test('a clock that runs out plays the current letter', async () => {
  const rooms = new Rooms();
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  rooms.handle(guest, { t: 'join', code });
  rooms.rooms.get(code).settings.timer = 0.05;
  rooms.handle(host, { t: 'start' });
  const step = host.state().view.game.step;
  assert.ok(host.state().view.deadline);
  await sleep(200);
  assert.ok(host.state().view.game.step > step);
  rooms.close();
});

test('a lobby seat is removed after the grace period', async () => {
  const rooms = new Rooms({ lobbyGraceMs: 30 });
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  rooms.handle(guest, { t: 'join', code });
  rooms.disconnect(guest);
  assert.equal(rooms.rooms.get(code).seats.has('guest'), true);
  await sleep(80);
  assert.equal(rooms.rooms.get(code).seats.has('guest'), false);
  rooms.close();
});

test('rejoining mid-game returns the same hand', () => {
  const rooms = new Rooms();
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  rooms.handle(guest, { t: 'join', code });
  rooms.handle(host, { t: 'start' });
  const hand = guest.state().view.game.you.hand.map((card) => card.id);
  rooms.disconnect(guest);
  const back = conn('guest', 'Guest');
  rooms.handle(back, { t: 'join', code });
  assert.deepEqual(back.state().view.game.you.hand.map((card) => card.id), hand);
  assert.equal(host.state().view.seats.find((seat) => seat.id === 'guest').auto, false);
  rooms.close();
});

test('computer suitors can finish a table', async () => {
  const rooms = new Rooms({ botDelayMs: [1, 2], revealMs: 5, dropGraceMs: 5 });
  const host = conn('host', 'Host');
  const guest = conn('guest', 'Guest');
  rooms.handle(host, { t: 'create' });
  const code = host.state().code;
  rooms.handle(guest, { t: 'join', code });
  rooms.handle(host, { t: 'start' });
  rooms.disconnect(host);
  rooms.disconnect(guest);
  const started = Date.now();
  let phase = '';
  while (Date.now() - started < 15000) {
    phase = rooms.rooms.get(code)?.game?.phase ?? '';
    if (phase === 'over') break;
    await sleep(20);
  }
  assert.equal(phase, 'over');
  assert.ok(rooms.rooms.get(code).game.winners.length >= 1);
  rooms.close();
});

function lobby(create = {}, opts = {}) {
  const rooms = new Rooms({ zone: true, ...opts });
  const a = conn('a', 'Ann');
  rooms.handle(a, { t: 'create', ...create });
  return { rooms, a, code: a.state().code };
}

test('a new table waits in Game Zone unless its host said no when creating it', () => {
  const open = lobby();
  assert.deepEqual(open.rooms.waitingTables(), [{ code: open.code, host: 'Ann', seats: 1, capacity: 6 }]);
  assert.equal(open.a.state().view.settings.listed, true);
  assert.equal(open.a.state().view.zone, true);
  open.rooms.close();
  const hidden = lobby({ listed: false });
  assert.deepEqual(hidden.rooms.waitingTables(), []);
  hidden.rooms.close();
});

test('only the host can show or hide the table, and other settings leave it alone', () => {
  const { rooms, a, code } = lobby();
  const b = conn('b');
  rooms.handle(b, { t: 'join', code });
  rooms.handle(b, { t: 'config', change: { listed: false } });
  assert.equal(rooms.waitingTables()[0].seats, 2);
  rooms.handle(a, { t: 'config', change: { listed: false } });
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.handle(a, { t: 'config', change: { timer: 60 } });
  rooms.handle(a, { t: 'config', change: { listed: 'yes' } });
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.handle(a, { t: 'config', change: { listed: true } });
  assert.equal(rooms.waitingTables().length, 1);
  rooms.close();
});

test('full and started tables are not waiting, and computer players fill seats', () => {
  const { rooms, a } = lobby();
  for (let i = 0; i < 4; i += 1) rooms.handle(a, { t: 'add-bot' });
  assert.equal(rooms.waitingTables()[0].seats, 5);
  rooms.handle(a, { t: 'add-bot' });
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.handle(a, { t: 'remove-bot', id: a.state().view.seats.find((s) => s.bot).id });
  assert.equal(rooms.waitingTables().length, 1);
  rooms.handle(a, { t: 'start' });
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.close();
});

test('a table whose host dropped is not shown until somebody present is host', async () => {
  const { rooms, a, code } = lobby({}, { lobbyGraceMs: 10 });
  rooms.handle(conn('b', 'Ben'), { t: 'join', code });
  rooms.disconnect(a);
  assert.deepEqual(rooms.waitingTables(), []);
  await sleep(40);
  assert.deepEqual(rooms.waitingTables(), [{ code, host: 'Ben', seats: 1, capacity: 6 }]);
  rooms.close();
});

test('a lobby left alone stops being shown, and the host sees why', async () => {
  const { rooms, a, code } = lobby({}, { quietLobbyMs: 60 });
  await sleep(40);
  rooms.handle(a, { t: 'add-bot' });
  await sleep(40);
  assert.equal(rooms.waitingTables().length, 1, 'using the lobby starts the wait again');
  rooms.disconnect(a);
  rooms.handle(a, { t: 'join', code });
  await sleep(35);
  assert.deepEqual(rooms.waitingTables(), [], 'reconnecting is not using it');
  assert.equal(a.state().view.settings.listed, false);
  assert.equal(a.state().view.quiet, true);
  rooms.handle(a, { t: 'config', change: { listed: true } });
  assert.equal(rooms.waitingTables().length, 1);
  assert.equal(a.state().view.quiet, false);
  rooms.close();
});

test('the lobby after a long game starts a fresh wait', async () => {
  const { rooms, a, code } = lobby({}, { quietLobbyMs: 30 });
  rooms.handle(a, { t: 'add-bot' });
  rooms.handle(a, { t: 'start' });
  await sleep(60);
  rooms.rooms.get(code).game.phase = 'over';
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.handle(a, { t: 'lobby' });
  assert.equal(rooms.waitingTables().length, 1);
  rooms.close();
});

test('a link to a missing, full or started table says so and marks it as gone', () => {
  const { rooms, a, code } = lobby();
  const refused = (id, to) => {
    const c = conn(id);
    rooms.handle(c, { t: 'join', code: to });
    return c.msgs.at(-1);
  };
  assert.equal(refused('x', 'ZZZZ').gone, true);
  for (let i = 0; i < 5; i += 1) rooms.handle(a, { t: 'add-bot' });
  assert.deepEqual(refused('y', code), { t: 'error', message: 'That game is full.', gone: true });
  rooms.handle(a, { t: 'start' });
  assert.deepEqual(refused('z', code), { t: 'error', message: 'That game has already started.', gone: true });
  rooms.close();
});

test('the classic deck counts as full at four', () => {
  const { rooms, a } = lobby();
  rooms.handle(a, { t: 'config', change: { edition: 'classic' } });
  assert.equal(rooms.waitingTables()[0].capacity, 4);
  for (let i = 0; i < 3; i += 1) rooms.handle(a, { t: 'add-bot' });
  assert.deepEqual(rooms.waitingTables(), []);
  rooms.close();
});
