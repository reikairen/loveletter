/**
 * One real table: health, a page, two guests, private hands, a full game, and a reconnect.
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';
import { botDecision } from '../shared/bot.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = createApp({
  root,
  brand: { name: 'Love Letter', tagline: 'A letter for the princess.', themeColor: '#10262b' },
  sessionSecret: 'smoke',
  roomOptions: { revealMs: 4000 },
});

const fail = (message) => {
  console.error(message);
  process.exitCode = 1;
};

await new Promise((ready) => app.server.listen(0, '127.0.0.1', ready));
const port = app.server.address().port;
const base = `http://127.0.0.1:${port}`;

try {
  const health = await fetch(`${base}/healthz`);
  const body = await health.json();
  if (!health.ok || body.ok !== true) fail(`health ${health.status}`);
  const page = await fetch(base);
  const html = await page.text();
  if (!html.includes('Love Letter') || !html.includes('closedby="any"')) fail('home page is missing the table or the rules dialog');

  const guest = async () => {
    const res = await fetch(`${base}/api/guest`, { method: 'POST' });
    if (!res.ok) fail('guest identity failed');
    return res.json();
  };

  const openSeat = (token, name) =>
    new Promise((ready, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const seat = { ws, states: [], errors: [], send: (msg) => ws.send(JSON.stringify(msg)), last: () => seat.states.at(-1) };
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token, name })));
      ws.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.t === 'welcome' && !seat.welcomed) {
          seat.welcomed = true;
          ready(seat);
        } else if (msg.t === 'state') seat.states.push(msg);
        else if (msg.t === 'error') seat.errors.push(msg.message);
      });
      ws.on('error', reject);
    });

  const one = await guest();
  const two = await guest();
  const a = await openSeat(one.token, 'One');
  const b = await openSeat(two.token, 'Two');
  a.send({ t: 'create' });
  await sleep(40);
  const code = a.last()?.code;
  if (!code) fail('the table did not open');
  b.send({ t: 'join', code });
  await sleep(40);
  a.send({ t: 'start' });
  await sleep(40);

  const hand = a.last().view.game.you.hand.map((card) => card.id);
  const other = JSON.stringify(b.last());
  if (hand.some((id) => other.includes(id))) fail('a hand leaked to the other suitor');

  a.ws.close();
  await sleep(40);
  const back = await openSeat(one.token, 'One');
  back.send({ t: 'join', code });
  await sleep(40);
  const restored = back.last()?.view?.game?.you?.hand?.map((card) => card.id) ?? [];
  if (restored.join() !== hand.join()) fail(`reconnect hand ${restored.join()} wanted ${hand.join()}`);

  const seats = [back, b];
  const seen = new Set();
  let over = false;
  for (let n = 0; n < 500 && !over; n += 1) {
    for (const seat of seats) {
      const game = seat.last()?.view?.game;
      if (!game) continue;
      if (game.phase === 'over') over = true;
      if (game.phase === 'reveal') {
        const key = `reveal:${game.round}`;
        if (!seen.has(key)) {
          seen.add(key);
          seat.send({ t: 'next' });
        }
        continue;
      }
      if (game.turn !== game.you.id) continue;
      const key = `${game.phase}:${game.round}:${game.step}:${game.you.id}`;
      if (seen.has(key)) continue;
      const decision = botDecision(game);
      if (!decision) continue;
      seen.add(key);
      seat.send(
        decision.t === 'chancellor'
          ? { t: 'chancellor', keepId: decision.keepId, bottom: decision.bottom }
          : { t: 'play', cardId: decision.cardId, targetId: decision.targetId ?? '', guess: decision.guess ?? '' },
      );
    }
    await sleep(20);
  }
  if (!over) fail('the smoke game did not finish');
  const unexpected = seats.flatMap((seat) => seat.errors).filter((message) => !/round is not ready/i.test(message));
  if (unexpected.length) fail(`unexpected errors: ${unexpected.join(' | ')}`);
  console.log(`smoke ok on :${port} table ${code}`);
} finally {
  await app.close();
}

if (process.exitCode) process.exit(process.exitCode);
