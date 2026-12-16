# Stellar Detect — Orbit Bureau

**Learn to trust the ledger, not the receipt.**

Stellar Detect is a game-based blockchain forensics academy. Players act as digital payment detectives, matching real, originally generated Stellar testnet records against fictional merchant invoices, identifying misleading claims, reconstructing split payments and tracing funds across accounts. It develops practical transaction-verification habits instead of teaching blockchain vocabulary alone.

[Play the live game](https://stellar-detect.onrender.com/) · [Original on-chain evidence](EVIDENCE.md) · [Architecture](#architecture) · [Run locally](#run-locally)

Built for **Stellar Hacks: Full Orbit**, December 2026.

## Three-minute judge walkthrough

1. Open the live game. As a guest, choose **Campaign preview** and solve the first case. Expand **Inspect on-chain record** to check the transaction directly on Horizon testnet.
2. Continue through the eight-case campaign. The tasks progress from memo/amount mismatches to replay, incomplete installments, trace ordering, and same-code different-issuer tokens.
3. Explore **Daily dispatch**: distinct question formats, one ranked submission per UTC day, limited field assistance, answer review after rollover, and server-authoritative points. Create an investigator account to retain your ranked record.
4. Open **Special operations** for the original testnet multi-step investigation. Use the in-context field guide or the detective partner for explanations without a direct answer.
5. Open **Judge case lab**, sign in, choose a scenario and generate a genuinely new investigation. The service funds temporary testnet accounts, signs new payments, submits them to Horizon, fetches the receipts and refuses to serve a case unless it is uniquely solvable and all evidence is verified. No wallet or real money is required.
6. Inspect the Investigator record, five progressive ranks, field tickets, streaks, and opt-in leaderboard. Bureau Control is restricted to the operator on the public site; the local judge demo exposes an isolated, disposable operator workspace.

## Why Stellar is essential

The evidence itself is the game: the issuer, asset code, memo, sender, recipient, ledger sequence, transaction hash, payment amount and confirmation status are read from Stellar. The engine uses integer stroops rather than floating point for exact monetary arithmetic. Fictional invoices and investigation narratives are clearly distinguished from real on-chain records.

The fresh lab and foundry use the Stellar JavaScript SDK, temporary accounts funded by Friendbot, the **Stellar testnet** network passphrase and Horizon. All payments are self-generated for the project; live verification checks hashes, expected sender and confirmed payment details. This project uses classic Stellar transactions rather than claiming a Soroban deployment or mainnet integration.

## Run locally

Requirements: Node.js 22.13 or later; npm; internet access to Horizon and Friendbot for live generation and live verification.

```bash
npm ci
npm start
```

Open http://127.0.0.1:4173. On Windows PowerShell, use `npm.cmd ci` and `npm.cmd start` if script execution is disabled. To select another port, set the PORT environment variable before running start.

The local adapter uses a single **isolated judge identity**, a loopback-only web server, and SQLite in `.local-demo/`. It does not access or change hosted users or hosted score records. Local Bureau Control is accessible for testing. Use its sandbox controls or stop the server and remove the local-demo directory to reset local test state. Do not deploy the local identity adapter on the public internet. The local and independent hosted builds read an optional .env file. No API keys are required for core gameplay. The detective partner uses its built-in contextual knowledge without a model API key; external-model enhancement is optional in the hosted adapter.

```bash
npm test
npm run verify
```

The test suite includes live Horizon verification, generation and grading properties, authorization, quotas, embargo rules, leaderboard privacy and an isolated operator mode. The verify command independently resolves original campaign, special-operation and separate fresh judge-case transaction records against Horizon.

## Independent hosting (no ChatGPT dependency)

```bash
npm ci
npm run start:hosted
```

This starts an independent Node HTTP server serving the complete game and its real Stellar testnet API. With no configured public origin, it listens only on loopback. It uses real per-user investigator accounts with salted scrypt password hashes and opaque, server-stored sessions. No wallet or third-party authentication account is required. The guest campaign preview works without registration.

Copy `.env.example` to `.env` for local configuration. The real `.env` is ignored by Git; only the safe template is committed. On Render, configure secrets in the service's Environment settings, not the Git repository.

Deploy as a **Node web service** from the root of this GitHub repository, branch main. Build command: `npm ci`. Start command: `npm run start:hosted`. Health check: `/healthz`. Node version is pinned in `.node-version`; Render provides PORT and RENDER_EXTERNAL_URL. On another provider, set PUBLIC_ORIGIN to its exact HTTPS origin.

| Environment variable | Purpose |
|---|---|
| PORT | Host-supplied port; defaults to 4173 locally |
| PUBLIC_ORIGIN | Public HTTPS origin; unnecessary on Render |
| ORBIT_DB_PATH | SQLite file outside public assets |
| ORBIT_PERSISTENT_STORAGE | Set to 1 only when the DB path is on durable storage |
| ORBIT_ADMIN_ACTIVATION_HASH | Optional SHA-256 hash for one-time operator activation |
| ORBIT_AUTO_PREPARE | Set 0 to disable background preparation, defaults to enabled |
| OPENAI_API_KEY / OPENAI_PARTNER_MODEL | Optional enhancement; not needed for the built-in partner |

For operator access, run `npm run admin:code` privately, store only the generated **hash** in the deployment environment, and retain the activation code privately. Register an investigator account and enter the code once in Bureau Control. Never commit passwords, activation codes or actual .env files. Without the activation hash, public Bureau Control stays inaccessible.

The free judging instance uses ephemeral SQLite; account progress can reset when it sleeps/restarts or redeploys. Use a persistent disk for durable production records. The standalone app is not a full production identity provider and has no password recovery in demo mode. The foundry runs on demand and prepares the next day's dispatch while the server is awake; it does not pretend to run while free hosting sleeps.

```bash
node scripts/smoke-hosted.mjs
```

This local integration test verifies independent signup and session rotation, private account records, protected Bureau Control, cross-origin write rejection and guest preview. Run it before deploying.

## Architecture

| Directory | Purpose |
|---|---|
| `ui/index.html`, `public/` | Responsive game shell, interactive case workspace, rank and progression, special operations, hints, contextual partner, social and lab interfaces |
| `lib/engine.mjs`, `lib/evidence.mjs` | Receipt fetching, validation, exact matching, chronological graph-path logic, unique-solution checks, verified snapshots |
| `lib/dispatch.mjs`, `lib/foundry.mjs`, `lib/foundry-jobs.mjs` | Procedurally authored puzzles, daily question delivery, retry and verified fallback, answer embargo |
| `lib/lab.mjs` | Real testnet transaction generation and fresh case verification |
| `lib/orbit-api.mjs`, `lib/director.mjs`, `lib/operator.mjs`, `lib/sandbox.mjs` | Server-side gameplay, identities, permissions, authoritative records and isolated operator QA |
| `drizzle/` | SQL schema migrations |
| `server.mjs` | Portable local-only HTTP and SQLite adapter |
| `hosted-server.mjs`, `lib/standalone-auth.mjs` | Independent public Node host and cookie-based account authentication |
| `app/`, `worker/`, `deployment/` | Hosted adapter and original deployment dependency manifests; hosted auth, secret bindings, scheduler and database must be configured by the deployment operator |
| `tests/`, `scripts/`, `evidence/` | Tests, verification and generation utilities, standalone original fresh-case proof |

The independent host authenticates users with its own SQLite account store and validates the session cookie; the legacy hosting adapter delegates identity to its hosting platform. Neither public adapter should accept client-provided identity headers. The production database, secrets, scheduler credentials and unrevealed future dispatch packs are intentionally excluded. The public repository includes the generator, verified campaign snapshot, and released demonstration evidence. To reproduce the hosted build, restore the dependency manifests from deployment into the project root and configure your own platform's D1-compatible database, authenticated identity headers, and environment bindings. The portable entry point is the recommended reproducibility path without hosted services.

## Scope and limitations

- No real funds, no custody, and no wallet signing by players. XP is game progress, not a tradable asset.
- Testnet can reset and public network services may rate-limit; existing verified snapshots are clearly labeled, and fresh lab generation fails safely when confirmation is unavailable.
- Daily puzzles prepare via on-demand server logic and the independent host's interval while the service is awake. Free-tier hibernation or testnet outages may delay fresh generation; verified fallback records are clearly labeled.
- The contextual partner explains mechanics and navigation, and avoids directly supplying current graded answers. The optional hosted model requires an operator-provided API key.
- The hosted public leaderboard is opt-in; personal onboarding survey answers and production data are not included in source.
- Current UI receipts are readable interpretations of actual Horizon transaction records, not screenshots or copies of an explorer interface.

Original project code: MIT. Third-party font and starter notices remain under their respective licenses.
