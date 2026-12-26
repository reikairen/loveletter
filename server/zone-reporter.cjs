'use strict';

/**
 * Tells Game Zone which tables are waiting for a player.
 * The original lives in the game-zone repo (reporter/zone-reporter.cjs). Change it there, then copy it.
 *
 * It asks the game for its waiting tables every 2 seconds, but only sends when something
 * changed, or every 30 seconds while a table waits. With nobody waiting it is silent, so
 * Game Zone can sleep. Nothing here can throw into the game.
 */
const CHECK_MS = 2_000;
const HEARTBEAT_MS = 30_000;
const TIMEOUT_MS = 60_000; // Game Zone may take up to a minute to wake.
const MAX_RETRY_MS = 30_000;
const EXPIRY_MS = 75_000; // Game Zone drops a silent game's tables after this long.
const MAX_TABLES = 50; // Game Zone refuses longer lists.
const EMPTY = '[]';

function readUrl(raw) {
  try {
    return new URL('/api/report', raw).href;
  } catch {
    return null;
  }
}

function startZoneReporter({
  game,
  getTables,
  url = process.env.GAME_ZONE_URL,
  key = process.env.GAME_ZONE_KEY,
  fetchFn = fetch,
  now = Date.now,
  tickMs = CHECK_MS,
  log = console.error,
}) {
  if (!url || !key) return null;
  const endpoint = readUrl(url.trim());
  if (!endpoint) {
    log('Game Zone: GAME_ZONE_URL is not a web address, so tables are not reported.');
    return null;
  }

  let delivered = EMPTY; // What Game Zone last confirmed. null means we cannot be sure.
  let sentAt = 0;
  let nonEmptyAt = 0;
  let retryAt = 0;
  let retryMs = 0;
  let busy = false;
  let failing = false;

  async function send(tables) {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key.trim()}` },
      body: `{"game":${JSON.stringify(game)},"tables":${tables}}`,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    // A sleeping service can answer with a loading page, so look for the real reply.
    const reply = await response.json();
    if (!reply || reply.ok !== true) throw new Error('unexpected reply');
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const tables = JSON.stringify(getTables().slice(0, MAX_TABLES));
      const time = now();
      if (tables === EMPTY && delivered === null && time - nonEmptyAt >= EXPIRY_MS) delivered = EMPTY;
      const due = tables !== delivered || (tables !== EMPTY && time - sentAt >= HEARTBEAT_MS);
      if (!due || time < retryAt) return;
      sentAt = time;
      try {
        await send(tables);
        delivered = tables;
        retryAt = 0;
        retryMs = 0;
        failing = false;
      } catch (err) {
        delivered = null;
        retryMs = Math.min(MAX_RETRY_MS, retryMs ? retryMs * 2 : CHECK_MS);
        retryAt = now() + retryMs;
        if (!failing) log(`Game Zone: could not report tables (${err.message}). Trying again quietly.`);
        failing = true;
      } finally {
        if (tables !== EMPTY) nonEmptyAt = now();
      }
    } catch (err) {
      if (!failing) log(`Game Zone: could not read tables (${err.message}).`);
      failing = true;
    } finally {
      busy = false;
    }
  }

  const timer = tickMs ? setInterval(tick, tickMs) : null;
  if (timer) timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}

module.exports = { startZoneReporter };
