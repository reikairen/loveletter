import { randomInt, randomUUID } from 'node:crypto';
import { Game } from '../shared/game.js';
import { botDecision } from '../shared/bot.js';
import { CLASSIC_MAX, MAX_PLAYERS, MIN_PLAYERS, THEMES, TIMER_CHOICES } from '../shared/rules.js';

// No vowels, so a code never spells a word, and none of the letters that get misread.
const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXZ';
const BOT_NAMES = ['Beedle', 'Kass', 'Malon', 'Hestu', 'Kilton'];

const QUIET_LOBBY_MS = 30 * 60_000;

/**
 * Seats, clocks, computer suitors, and reconnection.
 * The cards themselves live in shared/game.js.
 * A connection is { playerId, name, send(msg), room? }.
 */
export class Rooms {
  constructor(opts = {}) {
    this.rooms = new Map();
    this.now = opts.now ?? Date.now;
    this.maxRooms = opts.maxRooms ?? 2000;
    this.lobbyGraceMs = opts.lobbyGraceMs ?? 30_000;
    this.dropGraceMs = opts.dropGraceMs ?? 20_000;
    this.emptyRoomMs = opts.emptyRoomMs ?? 10 * 60_000;
    this.revealMs = opts.revealMs ?? 6_000;
    this.botDelayMs = opts.botDelayMs ?? [700, 1400];
    this.rng = opts.rng ?? Math.random;
    this.quietLobbyMs = opts.quietLobbyMs ?? QUIET_LOBBY_MS;
    /** True when this server tells Game Zone about waiting tables. */
    this.zone = opts.zone ?? false;
  }

  get roomCount() {
    return this.rooms.size;
  }

  /** Tables a stranger could sit down at now. Game Zone shows these. */
  waitingTables() {
    const waiting = [];
    for (const room of this.rooms.values()) {
      const capacity = room.settings.edition === 'classic' ? CLASSIC_MAX : MAX_PLAYERS;
      if (room.game || !room.settings.listed || room.seats.size >= capacity || !room.conns.has(room.hostId)) continue;
      waiting.push({ code: room.code, host: room.seats.get(room.hostId).name, seats: room.seats.size, capacity });
    }
    return waiting;
  }

  /** Someone used the lobby. A forgotten tab would otherwise keep it on show, and Game Zone awake, all night. */
  touch(room) {
    this.timer(room, 'quiet', this.quietLobbyMs, () => {
      if (room.game || !room.settings.listed) return;
      room.settings.listed = false;
      room.quiet = true;
      this.sync(room);
    });
  }

  handle(conn, msg) {
    try {
      this.dispatch(conn, msg);
    } catch (err) {
      console.error('room error', err);
      conn.send({ t: 'error', message: 'Something went wrong on the server.' });
    }
  }

  dispatch(conn, msg) {
    if (msg.t === 'create') return this.create(conn, msg.listed !== false);
    if (msg.t === 'join') return this.join(conn, typeof msg.code === 'string' ? msg.code.slice(0, 16) : '');
    const room = conn.room ? this.rooms.get(conn.room) : undefined;
    if (!room) return conn.send({ t: 'error', message: 'You are not at a table.' });
    const id = conn.playerId;
    const fail = (message) => conn.send({ t: 'error', message });
    const host = room.hostId === id;
    const game = room.game;
    this.touch(room);
    switch (msg.t) {
      case 'config': {
        if (!host || game) return fail('Only the host can change the settings, before the game starts.');
        const change = msg.change && typeof msg.change === 'object' ? msg.change : {};
        if (change.edition === 'full' || change.edition === 'classic') room.settings.edition = change.edition;
        if (THEMES.includes(change.theme)) room.settings.theme = change.theme;
        if (TIMER_CHOICES.includes(change.timer)) room.settings.timer = change.timer;
        if (typeof change.listed === 'boolean') {
          room.settings.listed = change.listed;
          room.quiet = false;
        }
        break;
      }
      case 'add-bot': {
        if (!host || game) return fail('Only the host can add a computer suitor, before the game starts.');
        if (room.seats.size >= MAX_PLAYERS) return fail('A table holds at most 6 players.');
        const used = new Set([...room.seats.values()].map((seat) => seat.name));
        const name = BOT_NAMES.find((item) => !used.has(item)) ?? 'Courtier';
        const botId = `bot-${randomUUID()}`;
        room.seats.set(botId, { id: botId, name, bot: true, connected: true, auto: true });
        break;
      }
      case 'remove-bot': {
        if (!host || game) return fail('Only the host can remove a computer suitor, before the game starts.');
        if (room.seats.get(msg.id)?.bot) room.seats.delete(msg.id);
        break;
      }
      case 'start': {
        if (!host) return fail('Only the host can start the game.');
        if (game && game.phase !== 'over') return fail('The game has already started.');
        if (game?.phase === 'over') this.dropAbsentees(room);
        if (!this.rooms.has(room.code)) return;
        if (room.seats.size < MIN_PLAYERS) return fail('Love Letter needs at least 2 players.');
        if (room.settings.edition === 'classic' && room.seats.size > CLASSIC_MAX) {
          return fail('The classic deck is for 2 to 4 players.');
        }
        this.startGame(room);
        break;
      }
      case 'play': {
        if (!game) return fail('The game has not started.');
        const result = game.play(id, {
          cardId: typeof msg.cardId === 'string' ? msg.cardId.slice(0, 40) : '',
          targetId: typeof msg.targetId === 'string' ? msg.targetId.slice(0, 80) : '',
          guess: typeof msg.guess === 'string' ? msg.guess.slice(0, 20) : '',
        });
        if (!result.ok) return fail(result.error);
        break;
      }
      case 'chancellor': {
        if (!game) return fail('The game has not started.');
        const bottom = Array.isArray(msg.bottom) ? msg.bottom.filter((item) => typeof item === 'string').slice(0, 2) : [];
        const result = game.chancellor(id, {
          keepId: typeof msg.keepId === 'string' ? msg.keepId.slice(0, 40) : '',
          bottom,
        });
        if (!result.ok) return fail(result.error);
        break;
      }
      case 'next': {
        if (!game || game.phase !== 'reveal') return fail('The round is not ready.');
        this.clear(room, 'reveal');
        game.continue();
        break;
      }
      case 'lobby': {
        if (!host || !game || game.phase !== 'over') return fail('Only the host can set the table again, once this game is over.');
        room.game = null;
        this.dropAbsentees(room);
        break;
      }
      case 'leave':
        return this.leave(conn, room);
      default:
        return fail('Unknown message.');
    }
    this.sync(room);
  }

  /** A second hello, usually a renamed guest. The name sticks in the lobby only. */
  rename(conn) {
    const room = conn.room ? this.rooms.get(conn.room) : undefined;
    if (!room || room.game) return;
    const seat = room.seats.get(conn.playerId);
    if (!seat || seat.bot) return;
    seat.name = uniqueName(room, seat.id, conn.name);
    this.touch(room);
    this.sync(room);
  }

  create(conn, listed) {
    this.detach(conn);
    if (this.rooms.size >= this.maxRooms) return conn.send({ t: 'error', message: 'Too many tables are open right now. Try again in a few minutes.' });
    let code;
    do {
      code = Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = {
      code,
      hostId: conn.playerId,
      seats: new Map(),
      conns: new Map(),
      settings: { edition: 'full', theme: 'court', timer: 0, listed },
      game: null,
      quiet: false,
      timers: new Map(),
      deadline: undefined,
      deadlineKey: undefined,
    };
    this.rooms.set(code, room);
    this.attach(conn, room);
  }

  join(conn, rawCode) {
    const code = rawCode.toUpperCase().replace(/[^A-Z]/g, '');
    const room = this.rooms.get(code);
    if (!room) return conn.send({ t: 'error', message: `There is no game with the code ${code || rawCode}.`, gone: true });
    if (conn.room !== code) this.detach(conn);
    this.attach(conn, room);
  }

  attach(conn, room) {
    let seat = room.seats.get(conn.playerId);
    if (!seat) {
      if (room.game) return conn.send({ t: 'error', message: 'That game has already started.', gone: true });
      if (room.seats.size >= MAX_PLAYERS) return conn.send({ t: 'error', message: 'That game is full.', gone: true });
      seat = { id: conn.playerId, name: conn.name, bot: false, connected: true, auto: false };
      room.seats.set(seat.id, seat);
      this.touch(room);
    }
    if (!room.game) seat.name = uniqueName(room, seat.id, conn.name);
    seat.connected = true;
    seat.auto = false;
    seat.gone = false;
    const previous = room.conns.get(conn.playerId);
    if (previous && previous !== conn) {
      previous.room = undefined;
      previous.send({ t: 'left' });
    }
    room.conns.set(conn.playerId, conn);
    conn.room = room.code;
    this.clear(room, `grace:${conn.playerId}`);
    this.clear(room, `drop:${conn.playerId}`);
    this.clear(room, 'empty');
    this.sync(room);
  }

  /** The connection dropped. Mid-game the seat is kept so the player can come back. */
  disconnect(conn) {
    const room = conn.room ? this.rooms.get(conn.room) : undefined;
    conn.room = undefined;
    if (!room || room.conns.get(conn.playerId) !== conn) return;
    room.conns.delete(conn.playerId);
    const seat = room.seats.get(conn.playerId);
    if (!seat) return;
    if (!room.game) {
      seat.connected = false;
      this.timer(room, `grace:${seat.id}`, this.lobbyGraceMs, () => {
        this.removeSeat(room, seat.id);
        if (this.rooms.get(room.code) === room) this.sync(room);
      });
    } else {
      this.timer(room, `drop:${seat.id}`, this.dropGraceMs, () => {
        seat.connected = false;
        seat.auto = true;
        this.sync(room);
      });
    }
    this.sync(room);
  }

  leave(conn, room) {
    room.conns.delete(conn.playerId);
    conn.room = undefined;
    conn.send({ t: 'left' });
    const seat = room.seats.get(conn.playerId);
    if (seat) {
      if (!room.game) {
        this.removeSeat(room, seat.id);
      } else {
        seat.connected = false;
        seat.auto = true;
        seat.gone = true;
        this.passHost(room);
      }
    }
    if (this.rooms.get(room.code) === room) this.sync(room);
  }

  detach(conn) {
    const room = conn.room ? this.rooms.get(conn.room) : undefined;
    if (room) this.leave(conn, room);
  }

  removeSeat(room, id) {
    room.seats.delete(id);
    this.passHost(room);
  }

  passHost(room) {
    const humans = [...room.seats.values()].filter((seat) => !seat.bot && !seat.gone);
    if (humans.length === 0) return this.destroy(room);
    if (!humans.some((seat) => seat.id === room.hostId)) room.hostId = (humans.find((seat) => seat.connected) ?? humans[0]).id;
  }

  dropAbsentees(room) {
    for (const seat of [...room.seats.values()]) {
      if (!seat.bot && (seat.gone || !seat.connected)) room.seats.delete(seat.id);
      else if (!seat.bot) seat.auto = false;
    }
    this.passHost(room);
  }

  startGame(room) {
    const roster = [...room.seats.values()].map((seat) => ({ id: seat.id, name: seat.name }));
    room.game = new Game(roster, { edition: room.settings.edition, theme: room.settings.theme, rng: this.rng });
    room.deadlineKey = undefined;
  }

  /** Send everyone their own view, and arm whatever clock the position needs. */
  sync(room) {
    const now = this.now();
    const game = room.game;
    if (game?.phase !== 'reveal') this.clear(room, 'reveal');

    const key = this.deadlineKey(game);
    if (key !== room.deadlineKey) {
      room.deadlineKey = key;
      this.clear(room, 'deadline');
      this.clear(room, 'bots');
      room.deadline = undefined;
      const ms = key ? room.settings.timer * 1000 : 0;
      if (ms > 0) {
        room.deadline = now + ms;
        this.timer(room, 'deadline', ms, () => this.expire(room, key));
      }
    }

    if (game?.phase === 'reveal' && !room.timers.has('reveal')) {
      const round = game.round;
      this.timer(room, 'reveal', this.revealMs, () => {
        const current = room.game;
        if (current?.phase === 'reveal' && current.round === round) current.continue();
        this.sync(room);
      });
    } else if ((game?.phase === 'play' || game?.phase === 'chancellor') && !room.timers.has('bots')) {
      const who = game.currentId();
      const seat = room.seats.get(who);
      if (seat?.bot || seat?.auto) {
        const step = game.step;
        const [lo, hi] = this.botDelayMs;
        this.timer(room, 'bots', lo + Math.floor(this.rng() * Math.max(1, hi - lo)), () => {
          const current = room.game;
          if (!current || current.step !== step) return;
          const seatNow = room.seats.get(current.currentId());
          if (!seatNow?.bot && !seatNow?.auto) return;
          this.actFor(current, current.currentId());
          this.sync(room);
        });
      }
    }

    for (const conn of room.conns.values()) conn.send(this.stateFor(room, conn.playerId, now));
    if (room.conns.size === 0) this.timer(room, 'empty', this.emptyRoomMs, () => this.destroy(room));
  }

  deadlineKey(game) {
    if (!game || game.phase === 'over' || game.phase === 'reveal') return undefined;
    return `${game.phase}:${game.round}:${game.step}:${game.currentId()}`;
  }

  expire(room, key) {
    const game = room.game;
    if (!game || this.deadlineKey(game) !== key) return;
    this.actFor(game, game.currentId());
    this.sync(room);
  }

  /** Play the way a computer suitor would. Used for bots, absent players, and a clock that ran out. */
  actFor(game, id) {
    if (!game || game.currentId() !== id) return;
    if (game.phase !== 'play' && game.phase !== 'chancellor') return;
    const decision = botDecision(game.view(id), this.rng);
    if (decision?.t === 'chancellor' && game.chancellor(id, decision).ok) return;
    if (decision?.t === 'play' && game.play(id, decision).ok) return;
    const view = game.view(id);
    if (view.phase === 'chancellor' && view.you.pending) {
      const cards = view.you.pending.cards;
      const keep = cards.reduce((best, card) => (card.value > best.value ? card : best));
      const bottom = cards.filter((card) => card.id !== keep.id).map((card) => card.id);
      if (game.chancellor(id, { keepId: keep.id, bottom }).ok) return;
    }
    const hand = view.you.hand ?? [];
    const card = hand.find((item) => item.id === view.you.must) ?? hand.find((item) => item.key !== 'princess') ?? hand[0];
    if (!card) return;
    const targetId = view.you.targets?.[card.key]?.[0];
    const result = game.play(id, { cardId: card.id, targetId, guess: 'priest' });
    if (!result.ok) console.error('autoplay failed', result.error);
  }

  stateFor(room, playerId, now) {
    return {
      t: 'state',
      code: room.code,
      now,
      view: {
        hostId: room.hostId,
        settings: room.settings,
        zone: this.zone,
        quiet: room.quiet,
        seats: [...room.seats.values()].map((seat) => ({
          id: seat.id,
          name: seat.name,
          bot: seat.bot,
          connected: seat.connected,
          auto: seat.auto && !seat.bot,
        })),
        deadline: room.deadline ?? null,
        game: room.game ? room.game.view(playerId) : null,
      },
    };
  }

  timer(room, name, ms, fn) {
    this.clear(room, name);
    const handle = setTimeout(() => {
      room.timers.delete(name);
      if (this.rooms.get(room.code) === room) fn();
    }, ms);
    handle.unref?.();
    room.timers.set(name, handle);
  }

  clear(room, name) {
    const handle = room.timers.get(name);
    if (handle) clearTimeout(handle);
    room.timers.delete(name);
  }

  destroy(room) {
    for (const handle of room.timers.values()) clearTimeout(handle);
    for (const conn of room.conns.values()) {
      conn.room = undefined;
      conn.send({ t: 'left' });
    }
    this.rooms.delete(room.code);
  }

  close() {
    for (const room of [...this.rooms.values()]) this.destroy(room);
  }
}

function uniqueName(room, id, wanted) {
  const taken = new Set([...room.seats.values()].filter((seat) => seat.id !== id).map((seat) => seat.name.toLowerCase()));
  let name = wanted;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${wanted.slice(0, 14)} ${n}`;
  return name;
}
