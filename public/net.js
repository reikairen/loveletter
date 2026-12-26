// One socket to the table. It reconnects and sits back down when the line drops.
const KEY = 'll.';

export const load = (name, fallback) => {
  try {
    const value = localStorage.getItem(KEY + name);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
};

export const save = (name, value) => {
  try {
    localStorage.setItem(KEY + name, JSON.stringify(value));
  } catch {
    /* private mode: the value lasts for this page only */
  }
};

let pending;

/** The guest identity for this browser. Made on first need, with no account. */
export function ensureIdentity() {
  const existing = load('identity', null);
  if (existing?.token) return Promise.resolve(existing);
  pending ??= fetch('/api/guest', { method: 'POST' })
    .then(async (res) => {
      if (!res.ok) return null;
      const id = await res.json();
      save('identity', id);
      return id;
    })
    .catch(() => null)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export const getName = () => load('name', '');
export const setName = (name) => save('name', name);

export class GameSocket {
  constructor(onState) {
    this.onState = onState;
    this.state = { status: 'connecting', clockOffset: 0 };
    this.closed = false;
    this.retry = 0;
    this.afterHello = [];
    this.asleep = false;
    void this.open();
    // The browser may keep this page alive behind the next one, connection and all.
    // The table would then wait for somebody who has gone.
    addEventListener('pagehide', () => {
      this.asleep = true;
      const old = this.ws;
      this.ws = undefined;
      old?.close();
    });
    addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      this.asleep = false;
      void this.open();
    });
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    this.onState(this.state);
  }

  async open() {
    if (this.closed || this.asleep || this.ws?.readyState <= WebSocket.OPEN) return;
    this.set({ status: 'connecting' });
    const identity = await ensureIdentity();
    if (this.closed || this.asleep || this.ws?.readyState <= WebSocket.OPEN) return;
    if (!identity) {
      this.set({ status: 'closed', error: 'Cannot reach the table. Check your connection.' });
      return this.scheduleRetry();
    }
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', token: identity.token, name: getName() }));
    };
    ws.onmessage = (event) => this.receive(JSON.parse(String(event.data)));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.set(this.state.status === 'connecting' ? { status: 'closed', error: 'Cannot reach the table. Check your connection.' } : { status: 'closed' });
      this.scheduleRetry();
    };
  }

  scheduleRetry() {
    if (this.closed) return;
    setTimeout(() => void this.open(), Math.min(8000, 600 * 2 ** this.retry++));
  }

  receive(msg) {
    switch (msg.t) {
      case 'welcome': {
        this.set({ status: 'open', playerId: msg.playerId, zone: msg.zone === true, error: undefined });
        const queued = this.afterHello.splice(0);
        if (this.wantCode && !queued.some((item) => item.t === 'join' || item.t === 'create')) queued.unshift({ t: 'join', code: this.wantCode });
        for (const item of queued) this.ws.send(JSON.stringify(item));
        break;
      }
      case 'state':
        if (this.wantCode !== msg.code) save('table', msg.code);
        this.wantCode = msg.code;
        this.set({ code: msg.code, view: msg.view, clockOffset: msg.now - Date.now(), error: undefined });
        break;
      case 'left':
        this.wantCode = undefined;
        this.set({ code: undefined, view: undefined });
        break;
      case 'error':
        if (/recognise this player/.test(msg.message)) {
          save('identity', null);
          this.ws?.close();
          return;
        }
        // The seat is not there any more, so neither is the table on this screen.
        if (msg.gone) {
          this.wantCode = undefined;
          this.set({ code: undefined, view: undefined, error: msg.message });
        } else this.set({ error: msg.message });
        break;
      default:
        break;
    }
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN && this.state.status === 'open') this.ws.send(JSON.stringify(msg));
    else this.afterHello.push(msg);
  }

  rename() {
    void ensureIdentity().then((id) => {
      if (id && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'hello', token: id.token, name: getName() }));
    });
  }

  clearError() {
    if (this.state.error) this.set({ error: undefined });
  }

  close() {
    this.closed = true;
    this.ws?.close();
  }
}
