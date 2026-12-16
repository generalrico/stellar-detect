import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createVerifiedAuth } from '../lib/email-code-auth.mjs';
import { sqliteAdapter } from '../lib/hosted-db.mjs';
import { createGoogleAuth, googleOptions, verifiedGoogleIdentity } from '../lib/google-auth.mjs';
import { directorAccess } from '../lib/operator.mjs';

const cookie = c => c.split(';')[0];
const clientId = 'test-client.apps.googleusercontent.com';
function fixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON; CREATE TABLE orbit_profiles(user_id TEXT PRIMARY KEY,alias TEXT NOT NULL,updated_at TEXT NOT NULL)');
  return { sql, db: sqliteAdapter(sql) };
}

test('Google OAuth config and authoritative claims', () => {
  assert.equal(googleOptions({ GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: 'mock' }).enabled, true);
  assert.equal(googleOptions({ GOOGLE_CLIENT_ID: clientId }).enabled, false);
  assert.equal(googleOptions({ GOOGLE_CLIENT_ID: 'bad', GOOGLE_CLIENT_SECRET: 'mock' }).enabled, false);
  const payload = { sub: '123', email: 'OWNER@gmail.com', email_verified: true, nonce: 'test' };
  assert.deepEqual(verifiedGoogleIdentity(payload, 'test'), { subject: '123', email: 'owner@gmail.com' });
  assert.equal(verifiedGoogleIdentity({ ...payload, email_verified: false }, 'test'), null);
  assert.equal(verifiedGoogleIdentity(payload, 'wrong'), null);
  assert.equal(verifiedGoogleIdentity({ ...payload, email: 'owner@example.com' }, 'test'), null);
  assert.ok(verifiedGoogleIdentity({ ...payload, email: 'owner@example.com', hd: 'example.com' }, 'test'));
});

test('Google OAuth nonce, PKCE, one-use state, username onboarding, verified sessions and exact admin identity', async () => {
  const { sql, db } = fixture();
  let t = Date.now(), opts, exchange, verifyOptions, payload = { sub: 'google-user-1', email: 'owner@gmail.com', email_verified: true };
  const oauthClient = {
    generateAuthUrl(options) { opts = options; return 'https://accounts.google.com/o/oauth2/v2/auth?state=' + options.state; },
    async getToken(options) { exchange = options; return { tokens: { id_token: 'mock-id-token' } }; },
    async verifyIdToken(options) { verifyOptions = options; return { getPayload: () => ({ ...payload, nonce: opts.nonce }) }; },
  };
  const auth = await createVerifiedAuth(db, { secure: true, now: () => t });
  const google = await createGoogleAuth(db, { secure: true, origin: 'https://example.com', auth, clientId, clientSecret: 'mock', enabled: true, now: () => t, oauthClient });
  assert.equal(auth.configured, false);
  let begin = await google.start('/#career');
  assert.match(begin.cookies[0], /__Host-orbit_google_state=.*HttpOnly; SameSite=Lax; Secure/);
  assert.deepEqual(opts.scope, ['openid', 'email']);
  assert.equal(opts.code_challenge_method, 'S256');
  const headers = { cookie: cookie(begin.cookies[0]) };
  assert.equal((await google.callback({ state: opts.state, code: 'code', headers: {} })).status, 400);
  const state = opts.state;
  const callback = await google.callback({ state, code: 'code', headers });
  assert.equal(callback.location, '/auth/google/complete');
  assert.equal(exchange.redirect_uri, 'https://example.com/auth/google/callback');
  assert.equal(createHash('sha256').update(exchange.codeVerifier).digest('base64url'), opts.code_challenge);
  assert.deepEqual(verifyOptions, { audience: clientId, idToken: 'mock-id-token' });
  assert.equal((await google.callback({ state, code: 'code', headers })).status, 400);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM verified_accounts').get().n, 0);
  const setup = { cookie: cookie(callback.cookies[1]) };
  assert.equal(await auth.identity(setup), null);
  assert.equal((await google.complete({ username: 'a!', headers: setup })).status, 400);
  const done = await google.complete({ username: 'Owner_Rico', headers: setup });
  assert.equal(done.location, '/#career');
  assert.equal(done.status, 303);
  const session = { cookie: cookie(done.cookies[0]) };
  const identity = await auth.identity(session);
  assert.equal(identity.email, 'owner@gmail.com');
  assert.equal(identity.username, 'Owner_Rico');
  assert.equal((await google.complete({ username: 'Another', headers: setup })).status, 400);
  const request = new Request('https://example.com', { headers: { 'oai-authenticated-user-email': identity.email } });
  assert.equal((await directorAccess(request, db, identity.id, 'owner@gmail.com')).admin, true);
  assert.equal((await directorAccess(request, db, identity.id, 'other@gmail.com')).admin, false);
  assert.equal(sql.prepare('SELECT alias FROM orbit_profiles').get().alias, 'Owner_Rico');
  // A later login uses the same user and saved game data, not another account.
  begin = await google.start('/');
  const again = await google.callback({ state: opts.state, code: 'code', headers: { cookie: cookie(begin.cookies[0]) } });
  assert.equal(again.location, '/');
  assert.equal((await auth.identity({ cookie: cookie(again.cookies[0]) })).id, identity.id);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM verified_accounts').get().n, 1);
  // Changed email conflicts instead of silently inheriting the old admin address.
  payload = { ...payload, email: 'changed@gmail.com' };
  begin = await google.start('/');
  assert.equal((await google.callback({ state: opts.state, code: 'code', headers: { cookie: cookie(begin.cookies[0]) } })).status, 409);
  // Expired state is rejected.
  begin = await google.start('/'); t += 600001;
  assert.equal((await google.callback({ state: opts.state, code: 'code', headers: { cookie: cookie(begin.cookies[0]) } })).status, 400);
  sql.close();
});

test('Google can link an existing verified account without replacing the account or progress', async () => {
  const { sql, db } = fixture();
  const emails = [];
  const auth = await createVerifiedAuth(db, { secret: 'test-secret-long-enough-only-for-tests-12345', sendEmail: async (email, code) => emails.push({ email, code }) });
  const registration = await auth.begin({ mode: 'register', email: 'existing@gmail.com', username: 'ExistingUser' });
  const old = await auth.verify({ code: emails[0].code, headers: { cookie: cookie(registration.cookie) } });
  let opts, subject = 'google-existing';
  const oauthClient = { generateAuthUrl(options) { opts = options; return 'https://accounts.google.com'; }, async getToken() { return { tokens: { id_token: 'mock' } }; }, async verifyIdToken() { return { getPayload: () => ({ sub: subject, email: 'existing@gmail.com', email_verified: true, nonce: opts.nonce }) }; } };
  const google = await createGoogleAuth(db, { origin: 'https://example.com', auth, clientId, clientSecret: 'mock', enabled: true, oauthClient });
  let begin = await google.start('/');
  const linked = await google.callback({ state: opts.state, code: 'code', headers: { cookie: cookie(begin.cookies[0]) } });
  assert.equal(linked.user.id, old.user.id);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM verified_accounts').get().n, 1);
  subject = 'different-google-subject';
  begin = await google.start('/');
  assert.equal((await google.callback({ state: opts.state, code: 'code', headers: { cookie: cookie(begin.cookies[0]) } })).status, 409);
  sql.close();
});
