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
