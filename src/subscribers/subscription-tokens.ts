import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/*
 * Token helpers for the subscription flow.
 *
 * Confirmation token: 32 random bytes (base64url, 43 chars). Only its SHA-256
 * hash is stored in `subscribers.verification_token`, with an expiry.
 *
 * Unsubscribe token: `<subscriberId>.<HMAC-SHA256(secret, "unsubscribe:<id>")>`.
 * It is stateless (no extra column), cannot be forged without
 * SUBSCRIPTION_TOKEN_SECRET, and stays valid for the subscriber's lifetime.
 * Rotating the secret invalidates all previously sent unsubscribe links.
 */

export const CONFIRMATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateConfirmationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function unsubscribeSignature(subscriberId: string, secret: string): string {
  return createHmac('sha256', secret).update(`unsubscribe:${subscriberId}`).digest('base64url');
}

export function createUnsubscribeToken(subscriberId: string, secret: string): string {
  return `${subscriberId}.${unsubscribeSignature(subscriberId, secret)}`;
}

/** Returns the subscriber id if the token is authentic, otherwise null. */
export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;
  const subscriberId = token.slice(0, separator);
  const given = Buffer.from(token.slice(separator + 1));
  const expected = Buffer.from(unsubscribeSignature(subscriberId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return subscriberId;
}
