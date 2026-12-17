# StellarDetect

**Don't just learn Stellar. Investigate it.**

StellarDetect is a blockchain investigation game built for **Stellar Hacks: Full Orbit (December 2026)**. It helps Stellar newcomers, wallet users and payment-operations trainees build practical transaction-verification habits by investigating real testnet payments. Players learn to examine payment amounts, assets and issuers, destinations, memos, chronological ledger order and settlement paths rather than trusting a receipt alone.

- **Play:** <https://stellardetect.onrender.com/>
- **Source:** <https://github.com/generalrico/stellardetect>
- **On-chain evidence:** [EVIDENCE.md](EVIDENCE.md)
- **Network:** Stellar testnet; classic payment transactions, not Soroban contracts or mainnet funds.

## Judge walkthrough

1. Open the live game. A guest can inspect the daily Field Test and play up to three Campaign practice rounds. Sign in with Google to record ranked results and access account features; no wallet, payment or ChatGPT account is required.
2. **Field Test · Daily Dispatch** is the central ranked mode. Three questions use real, originally generated Stellar testnet evidence. Players inspect receipts, follow explorer links and lock one submission before 00:00 UTC. Results, explanations, XP and ranked standings are released together at rollover; the previous day's archive remains available. Record and choice presentation is shuffled per player.
3. **Campaign practice** uses the same investigative skills with independently generated fictional receipts and shuffled options. It provides immediate feedback without exposing the current Field Test answers or awarding ranked XP.
4. **Special operations** offers connected, multi-stage investigations with original testnet evidence. Players can trace related transactions, classify claims and reconcile exact installments to earn a practice medal.
5. The **Detective Partner** offers contextual learning guidance and the **Detective Report** recommends targeted practice after a ranked result is revealed. Station introductions and a replayable guide explain each area.
6. **Judge case lab** generates a new testnet investigation from verified payments. Sign in to use this feature. It creates temporary testnet accounts, signs and submits payments, retrieves real receipts, and validates the solution before presenting a case.
7. The **Investigator record** shows five progressive ranks and XP. The alias-only leaderboard is opt-in; signing in is required to view standings. The responsive sidebar adapts from desktop to mobile.
8. **Bureau Control** is available only to the verified owner on the public service. For examining operator functionality, use the isolated local judge mode described below. Do not share real operator credentials.

## Why Stellar is essential

The ledger provides the evidence for the investigations: payment confirmation, transaction hash, sender, recipient, amount, exact asset identity, memo and ledger sequence. Monetary arithmetic uses integer stroops instead of floating-point approximation.

The Foundry and Judge Case Lab use the Stellar JavaScript SDK, Friendbot-funded temporary accounts, the testnet network passphrase, signed transactions and Horizon. The engine verifies the receipts and independently checks question grading. Fresh daily dossiers are prepared by an automated server process, locked once published and labelled with their verification status. Only fresh dossiers are ranked; historically verified reserves are unranked. Fictional invoices and simulated Campaign practice receipts are not on-chain claims.

### Original, independently checkable transactions

| Evidence | Stellar Horizon testnet |
|---|---|
| Archived training evidence | [5a6aeb440b1e47f4126ed92df0259ed58f91af729fc80408a2421a7716209b10](https://horizon-testnet.stellar.org/transactions/5a6aeb440b1e47f4126ed92df0259ed58f91af729fc80408a2421a7716209b10) |
| Special operation | [13c19b2a37af301bb516b4a6fe0041ffe11d62dab6845137593dd56c498aac7c](https://horizon-testnet.stellar.org/transactions/13c19b2a37af301bb516b4a6fe0041ffe11d62dab6845137593dd56c498aac7c) |
| Original fresh Judge Case Lab proof | [d116605f1cb79645e3d4ffaeee581b751a56988b03496ba50623aef10e8cbb7e](https://horizon-testnet.stellar.org/transactions/d116605f1cb79645e3d4ffaeee581b751a56988b03496ba50623aef10e8cbb7e) |

The evidence bundle contains 41 original testnet payment records, rechecked against Horizon on December 17, 2026: 26 archived training payments, 11 special-operation payments and 4 independent fresh-case payments. These are historical verification examples, not the unreleased answer key for a current ranked challenge. [EVIDENCE.md](EVIDENCE.md) describes them in detail.

## How to run

**Requirements:** Node.js 22.13 or newer, but below Node 25; npm; internet access to Horizon and Friendbot for live verification and fresh-case generation.

```bash
git clone https://github.com/generalrico/stellardetect.git
cd stellardetect
npm ci
npm start
```

Open <http://127.0.0.1:4173>. On Windows PowerShell, use `npm.cmd ci` and `npm.cmd start` if execution policy prevents npm from running.

The node entry point is a portable, **loopback-only, isolated judge demo** with a local test identity and SQLite data in `.local-demo/`. It is deliberately separate from the public game, has no access to hosted players or scores, and allows inspection of Bureau Control. No external database, OAuth credentials or email API is needed to use it. Never deploy this local identity adapter on a public interface.

Use the sandbox controls or remove the local demo database after stopping the server if you wish to reset its disposable data.

### Tests and verification

```bash
npm test
npm run verify
node scripts/smoke-hosted.mjs
```

The tests cover unique solutions, exact grading, shared answer embargo, independent practice generation, quotas, authentication, privacy, operator isolation and case verification. The original evidence verification requires Internet access. The hosted smoke script uses a simulated email transport, temporary SQLite data and no real credentials or email delivery.

## Independent hosting

The public Node host is separate from the portable local judge mode. It serves the website and API using verified per-user accounts.

```bash
npm ci
npm run start:hosted
```

Copy the safe `.env.example` template to `.env` for local configuration. Do not commit actual environment files or database credentials.

On Render, use a Node web service, build command `npm ci`, start command `npm run start:hosted` and health check `/healthz`. Use the deployed HTTPS origin; Render supplies `RENDER_EXTERNAL_URL` and `PORT`. The Node version is pinned in `.node-version`. Outside Render, set `PUBLIC_ORIGIN` to the exact HTTPS origin.

| Environment variable | Purpose |
|---|---|
| PORT | Port supplied by host; 4173 locally |
| PUBLIC_ORIGIN | Public HTTPS origin; unnecessary on Render |
| ORBIT_DB_PATH | Local SQLite database path outside public assets |
| TURSO_DATABASE_URL / TURSO_AUTH_TOKEN | Optional durable remote libSQL storage; provide both or neither |
| ORBIT_PERSISTENT_STORAGE | Set to 1 only for confirmed durable local storage; remote storage is recognized automatically |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Google web OAuth client, required for Google sign-in |
| ORBIT_ADMIN_EMAIL | Private verified owner address for Bureau Control authorization |
| ORBIT_AUTO_PREPARE | Auto-preparation enabled unless set to 0 |
| ORBIT_EMAIL_LOGIN_ENABLED | Optional OTP fallback alongside Google; off when Google is enabled unless set to 1 |
| ORBIT_EMAIL_PROVIDER / ORBIT_EMAIL_FROM | Optional configured email-code provider and approved sender |
| BREVO_API_KEY / RESEND_API_KEY | Optional matching transactional email provider key |
| ORBIT_OTP_SECRET | Optional email-code HMAC secret, at least 32 characters |
| OPENAI_API_KEY / OPENAI_PARTNER_MODEL | Optional model enhancement; contextual guide works without a model key |

**Google-only account flow.** Configure a Google OAuth web application with the exact origin and authorized redirect URI `<origin>/auth/google/callback`. The backend uses authorization-code flow, state, PKCE, nonce and server-side identity-token verification, with basic identity scopes. New users choose a public alias; subsequent sign-in retains the same account. The service does not request Gmail access or retain Google access or refresh tokens. The public demo uses Google login, not email delivery. Production public sign-in requires durable storage. Google audience and publication configuration must allow intended judges.

**Durable storage.** The Turso adapter uses SQLite-compatible remote queries and atomic batches. Startup applies migrations; misconfigured remote credentials cause a connection failure rather than an unnoticed fallback. Without a durable database, the hosted guest preview can work but the public account service is not enabled. The live service reports `persistentStorage: true` and `googleAuth: true` at [its health endpoint](https://stellardetect.onrender.com/healthz).

**Daily preparation.** The server checks the current and next UTC day on startup and every five minutes while awake when auto-preparation is enabled. Requests for missing daily evidence may also cause generation. Generation is idempotent, validates the submitted Stellar transactions and checks grading before storing a dossier. Confirm status at [the public readiness endpoint](https://stellardetect.onrender.com/api/orbit/foundry/status). The scheduled GitHub Actions wake the host and poll the read-only readiness endpoint; the host itself performs preparation. Free hosting can sleep; if fresh evidence is unavailable, a clearly labelled verified historical reserve remains available for inspection, with no ranked submissions or XP. Do not claim guaranteed uninterrupted background processing or enable unauthenticated generation endpoints merely for scheduling.

**Privacy.** Public scores show selected aliases, not email addresses. The application restricts Bureau Control on the server based on verified owner identity. The [privacy notice](https://stellardetect.onrender.com/privacy) explains account data and essential session cookies. No API tokens, live databases, personal addresses, unpublished dossiers or private signing keys should be committed.

## Architecture

| Area | Purpose |
|---|---|
| `ui/index.html`, `public/` | Responsive game UI, station guide, practice, detective report and record presentation |
| `lib/engine.mjs`, `lib/evidence.mjs` | Receipt resolution, exact amount arithmetic, transaction validation and verified snapshots |
| `lib/dispatch.mjs`, `lib/foundry.mjs`, `lib/foundry-jobs.mjs` | Daily puzzle generation, verification, idempotent jobs, reserve fallbacks |
| `lib/lab.mjs` | Original fresh testnet investigations |
| `lib/orbit-api.mjs`, `lib/director.mjs`, `lib/operator.mjs`, `lib/sandbox.mjs` | Gameplay API, server-authoritative scoring, embargo, roles and isolated operator mode |
| `lib/google-auth.mjs`, `lib/email-code-auth.mjs`, `lib/hosted-db.mjs` | Verified identity, account sessions and local/remote persistence |
| `server.mjs`, `hosted-server.mjs` | Local and independent public Node adapters |
| `drizzle/`, `tests/`, `scripts/`, `evidence/` | Migrations, tests, reproducibility utilities and original evidence |

Legacy framework/deployment files are retained for reference. The root package and the Node entry points above are the recommended reproducibility path; judges do not need any proprietary hosting or ChatGPT account.

## Scope, limitations and license

- Testnet only: no real funds, custody, player wallet signing, or transferable XP.
- Horizon and Friendbot may rate-limit or testnet may reset. Fresh verification failures do not become fabricated evidence. Historical snapshots are distinctly labelled.
- Public ranked answers remain sealed on the server until UTC rollover. Deterministic historical reserves can be independently reproduced from the public source, so they are explicitly unranked. The hosted server rejects ranked reserve submissions before any score is recorded.
- The contextual Detective Partner is available without an external model; optional model enhancement requires an operator-provided key.
- The narrated presentation uses an isolated replay environment with genuine captured testnet receipts. It demonstrates actual gameplay and owner-only functionality without disclosing production accounts or implying that the local operator workspace is public.

Original project code: [MIT](LICENSE). Third-party assets and dependencies remain under their respective licenses.
