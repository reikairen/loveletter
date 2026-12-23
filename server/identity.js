import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Guest identity with no account and nothing stored.
 * The token is "<playerId>.<signature>". SESSION_SECRET keeps it valid across a restart.
 */
export class Identity {
  constructor(secret) {
    this.secret = secret || randomBytes(32).toString('hex');
  }

  sign(playerId) {
    return createHmac('sha256', this.secret).update(playerId).digest('base64url');
  }

  issue() {
    const playerId = randomUUID();
    return { playerId, token: `${playerId}.${this.sign(playerId)}` };
  }

  /** The player id a token belongs to, or null if this server did not issue it. */
  verify(token) {
    if (typeof token !== 'string' || token.length > 200) return null;
    const dot = token.indexOf('.');
    if (dot < 1) return null;
    const playerId = token.slice(0, dot);
    const a = Buffer.from(token.slice(dot + 1));
    const b = Buffer.from(this.sign(playerId));
    return a.length === b.length && timingSafeEqual(a, b) ? playerId : null;
  }
}
