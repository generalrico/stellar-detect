import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { validUsername, normalizeEmail, maskEmail } from './email-code-auth.mjs';

const TTL = 10 * 60 * 1000;
const token = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const challenge = verifier => createHash('sha256').update(verifier).digest('base64url');
const randomToken = /^[A-Za-z0-9_-]{43}$/;
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fail = (status, error) => ({ status, error });

export function googleOptions(env = process.env) {
  const clientId = String(env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(env.GOOGLE_CLIENT_SECRET || '').trim();
  return { clientId, clientSecret, enabled: /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) && Boolean(clientSecret) };
}

// Gmail and verified Workspace identities are authoritative. Never use an
// unverified or third-party email claim to attach an existing account or assign admin.
export function verifiedGoogleIdentity(payload, expectedNonce) {
  if (!payload || !equal(payload.nonce, expectedNonce) || payload.email_verified !== true) return null;
  const email = normalizeEmail(payload.email), subject = payload.sub;
  if (typeof subject !== 'string' || !subject || subject.length > 255 || !/^[\x21-\x7e]+$/.test(subject)) return null;
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return null;
  if (!email.endsWith('@gmail.com') && !(typeof payload.hd === 'string' && payload.hd.length > 0)) return null;
  return { subject, email };
}

export async function createGoogleAuth(db, { secure = true, origin, auth, clientId, clientSecret, enabled = false, now = () => Date.now(), oauthClient } = {}) {
  if (!enabled) return { configured: false };
  const redirectUri = `${origin}/auth/google/callback`;
  const client = oauthClient || new OAuth2Client({ clientId, clientSecret, redirectUri });
  const stateName = secure ? '__Host-orbit_google_state' : 'orbit_google_state';
  const signupName = secure ? '__Host-orbit_google_signup' : 'orbit_google_signup';
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  const clear = name => cookie(name, '', 0);
  const read = (headers, name) => {
    const value = String(headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(name + '='))?.slice(name.length + 1);
    return randomToken.test(value || '') ? value : null;
  };
  const statement = (q, ...args) => db.prepare(q).bind(...args);
  const first = (q, ...args) => statement(q, ...args).first();
  const run = (q, ...args) => statement(q, ...args).run();
  const changes = result => Number(result.meta?.changes || 0);
  for (const query of [
    'CREATE TABLE IF NOT EXISTS google_oauth_requests(state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, return_to TEXT NOT NULL, expires_at INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS google_identities(subject TEXT PRIMARY KEY, account_id TEXT NOT NULL UNIQUE REFERENCES verified_accounts(id) ON DELETE CASCADE)',
    'CREATE TABLE IF NOT EXISTS google_signup_tickets(token_hash TEXT PRIMARY KEY, subject TEXT NOT NULL, email TEXT NOT NULL, return_to TEXT NOT NULL, expires_at INTEGER NOT NULL)',
  ]) await run(query);

  async function start(returnTo = '/') {
    const state = token(), verifier = token(), nonce = token(), t = now();
    await run('DELETE FROM google_oauth_requests WHERE expires_at<=?', t);
    await run('DELETE FROM google_signup_tickets WHERE expires_at<=?', t);
    const created = await run('INSERT INTO google_oauth_requests(state_hash,verifier,nonce,return_to,expires_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM google_oauth_requests)<1000', digest(state), verifier, nonce, returnTo, t + TTL);
    if (!changes(created)) return fail(429, 'Google sign-in is busy. Please retry shortly.');
    const location = client.generateAuthUrl({ scope: ['openid', 'email'], access_type: 'online', prompt: 'select_account', redirect_uri: redirectUri, state, nonce, code_challenge: challenge(verifier), code_challenge_method: 'S256' });
    return { status: 303, location, cookies: [cookie(stateName, state, TTL / 1000), clear(signupName)] };
  }

  async function linkedAccount(identity) {
    const linked = await first('SELECT a.id,a.username,a.email FROM google_identities g JOIN verified_accounts a ON a.id=g.account_id WHERE g.subject=?', identity.subject);
    // Do not retain a former email (and any administrative privileges) after an email change.
    if (linked) {
      if (linked.email !== identity.email) throw Error('identity_conflict');
      return linked;
    }
    const existing = await first('SELECT id,username,email FROM verified_accounts WHERE email=?', identity.email);
    if (!existing) return null;
    try { await run('INSERT INTO google_identities(subject,account_id) VALUES(?,?)', identity.subject, existing.id); }
    catch {
      const saved = await first('SELECT account_id FROM google_identities WHERE subject=?', identity.subject);
      if (saved?.account_id !== existing.id) throw Error('identity_conflict');
    }
    return existing;
  }

  async function callback({ state, code, error, headers = {} }) {
    const browserState = read(headers, stateName);
    if (!browserState || !randomToken.test(state || '') || !equal(state, browserState)) return fail(400, 'Google sign-in expired or was interrupted. Start again.');
    const t = now(), hash = digest(state);
    const request = await first('SELECT * FROM google_oauth_requests WHERE state_hash=? AND expires_at>?', hash, t);
    if (!request || !changes(await run('DELETE FROM google_oauth_requests WHERE state_hash=? AND expires_at>?', hash, t))) return fail(400, 'Google sign-in expired. Start again.');
    if (error || typeof code !== 'string' || !code || code.length > 4096) return fail(400, 'Google sign-in was cancelled. Try again when ready.');
    let identity;
    try {
      const { tokens } = await client.getToken({ code, redirect_uri: redirectUri, codeVerifier: request.verifier });
      if (!tokens.id_token) return fail(401, 'Google did not return an identity. Please retry.');
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
      identity = verifiedGoogleIdentity(ticket.getPayload(), request.nonce);
    } catch {
      console.warn('[google-auth] identity exchange or validation failed');
      return fail(502, 'Google sign-in could not be verified. Please start again.');
    }
    if (!identity) return fail(403, 'Use a verified Gmail or Google Workspace account.');
    let user;
    try { user = await linkedAccount(identity); }
    catch { return fail(409, 'This Google identity cannot be linked automatically. Contact support.'); }
    if (user) {
      const session = await auth.issueSession(user, headers);
      return { ...session, location: request.return_to, cookies: [...session.cookies, clear(stateName), clear(signupName)] };
    }
    const signup = token();
    await run('INSERT INTO google_signup_tickets VALUES(?,?,?,?,?)', digest(signup), identity.subject, identity.email, request.return_to, t + TTL);
    return { status: 303, location: '/auth/google/complete', cookies: [clear(stateName), cookie(signupName, signup, TTL / 1000)] };
  }

  async function signupRow(headers) {
    const value = read(headers, signupName);
    if (!value) return null;
    return first('SELECT * FROM google_signup_tickets WHERE token_hash=? AND expires_at>?', digest(value), now());
  }
  async function pending(headers) {
    const row = await signupRow(headers);
    return row ? { masked: maskEmail(row.email) } : null;
  }
  async function complete({ username, headers = {} }) {
    const row = await signupRow(headers), t = now();
    if (!row) return fail(400, 'Google registration expired. Sign in again.');
    username = typeof username === 'string' ? username.trim() : '';
    if (!validUsername(username)) return fail(400, 'Choose a username with 3–24 letters, numbers or underscores.');
    if (!await auth.availability(username)) return fail(409, 'That username is already taken. Choose another.');
    if (!changes(await run('DELETE FROM google_signup_tickets WHERE token_hash=? AND expires_at>?', row.token_hash, t))) return fail(400, 'Google registration expired. Sign in again.');
    const user = { id: randomUUID(), username, email: row.email };
    try {
      await db.batch([
        statement('INSERT INTO verified_accounts VALUES(?,?,?,?)', user.id, user.username, user.email, t),
        statement('INSERT INTO orbit_profiles(user_id,alias,updated_at) VALUES(?,?,?)', user.id, user.username, new Date(t).toISOString()),
        statement('INSERT INTO google_identities(subject,account_id) VALUES(?,?)', row.subject, user.id),
      ]);
    } catch (error) {
      if (/unique|constraint/i.test(String(error.message))) return fail(409, 'An account or username was created in another session. Start Google sign-in again.');
      throw error;
    }
    const session = await auth.issueSession(user, headers);
    return { ...session, location: row.return_to, cookies: [...session.cookies, clear(signupName)] };
  }

  return { configured: true, start, callback, pending, complete };
}
