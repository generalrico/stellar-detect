# StellarDetect — Orbit Bureau

**Learn to trust the ledger, not the receipt.**

StellarDetect is a game-based blockchain forensics academy. Players act as digital payment detectives, matching real, originally generated Stellar testnet records against fictional merchant invoices, identifying misleading claims, reconstructing split payments and tracing funds across accounts. It develops practical transaction-verification habits instead of teaching blockchain vocabulary alone.

[Current live demo](https://stellar-detect.onrender.com/) · [Original on-chain evidence](EVIDENCE.md) · [Architecture](#architecture) · [Run locally](#run-locally)

Built for **Stellar Hacks: Full Orbit**, December 2026.

## Three-minute judge walkthrough

1. Open the live game. As a guest, choose **Campaign preview** and solve the first case. Expand **Inspect on-chain record** to check the transaction directly on Horizon testnet.
2. Use **Campaign practice** to rehearse the daily investigation formats with independent, fictional, shuffled receipts. The practice mode provides instant educational feedback and no ranked XP; sign in with Google to continue after three guest practice rounds.
3. **Field Test · Daily Dispatch is the main ranked game**: three questions using verifiable real Stellar testnet payments. Lock one submission before 00:00 UTC. Scores, XP, explanations and standings are sealed until the same shared deadline for all players. Each player receives deterministic, independently shuffled record and option order. The archive reveals prior answers, even for missed days (no score).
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

This runs an independent Node HTTP server, including the game and real Stellar testnet API. Without a public origin it binds only to loopback. New accounts verify a required email using a one-time six-digit code; subsequent logins use email codes rather than passwords. Codes expire in ten minutes, are HMAC-protected at rest, and can be used only once. Repeated sends and attempts are limited. Unique usernames are checked case-insensitively by the database and are used on the leaderboard. Emails stay private. Guests can file three practice verdicts on their browser; no guest practice XP is awarded to ranked accounts.

Copy the safe `.env.example` to `.env`. The actual .env is ignored by Git. Configure credentials only in Render Environment settings. Deploy a Node web service with build command `npm ci`, start command `npm run start:hosted`, health check `/healthz`. Node is pinned in .node-version. The previous demo's unverified username/password accounts cannot be transferred into verified identities automatically.

| Environment variable | Purpose |
|---|---|
| PUBLIC_ORIGIN | Exact public HTTPS origin; unnecessary on Render |
| ORBIT_DB_PATH | Local SQLite file outside public assets |
| TURSO_DATABASE_URL / TURSO_AUTH_TOKEN | Optional persistent external libSQL database; configure both |
| ORBIT_PERSISTENT_STORAGE | Set to 1 only for a local DB on a confirmed durable disk; external DB automatically reports durable |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Web OAuth client from Google Auth Platform; server validates identity tokens |
| ORBIT_EMAIL_LOGIN_ENABLED | Set 1 only to also offer email OTP when Google login is configured; off by default |
| ORBIT_EMAIL_PROVIDER | Optional: brevo or resend, only for email OTP |
| ORBIT_EMAIL_FROM | Provider-approved sending email address |
| BREVO_API_KEY / RESEND_API_KEY | Secret provider key, matching selected provider |
| ORBIT_OTP_SECRET | Random secret of at least 32 characters; generate with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` |
| ORBIT_ADMIN_EMAIL | Owner's private email; admin access requires verified ownership |
| ORBIT_AUTO_PREPARE | Set 0 to disable background preparation; defaults to enabled |
| OPENAI_API_KEY / OPENAI_PARTNER_MODEL | Optional model enhancement |

**Free persistent hosting setup:** Create a Turso cloud database; copy the libsql URL and create a database token. Add both to Render, not the repository. The SQLite-compatible remote adapter uses parameterized queries and atomic transactional batches. Migrations execute at application startup. If either variable is missing or the database cannot connect, the host fails rather than silently falling back to ephemeral SQLite.

**Google sign-in (recommended):** Create a Google Auth Platform project with External audience and a Web application OAuth client. The authorized origin is your deployed HTTPS origin, and the authorized redirect URI is `<origin>/auth/google/callback`. Use only basic identity scopes (`openid`, `email`). Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the server, and configure `ORBIT_ADMIN_EMAIL` to the owner's verified Google email. The first sign-in asks for a unique public investigator username; subsequent sign-ins keep the same account and progress. Google Gmail and verified Workspace identities are supported. The app uses authorization-code flow with state, PKCE, nonce and server-side token validation; it does not retain Google tokens or access Gmail. See `/privacy` for the account data notice. A custom email-sending domain is not needed for this flow, though Google's production branding and verification policies still apply.

**Optional email codes:** create a Brevo account and verify an approved sender; configure its transactional API key and sender address. Resend is also supported. Configure the private OTP secret. When Google is configured, email OTP is disabled by default; set `ORBIT_EMAIL_LOGIN_ENABLED=1` only if the email transport is working. For Google-only login you can remove `ORBIT_EMAIL_PROVIDER`, `ORBIT_EMAIL_FROM`, `BREVO_API_KEY`, `RESEND_API_KEY` and `ORBIT_OTP_SECRET` after testing. Do not place email addresses, inbox codes, client secrets, API keys or DB tokens in Git. Owner permissions are determined by verified server identity, never a form entry. Do not enable public accounts without durable storage. Guest preview is still available if neither provider is configured.

Check `/healthz` for `googleAuth`, `emailAuth` and `persistentStorage`. The foundry automatically checks today and tomorrow on startup and every five minutes while awake. It verifies every real payment, independently checks all answers, locks published dossiers and retries failures up to four times. If fresh generation fails, the independently graded verified original snapshot is an explicitly labelled fallback. No administrator approval is required; a sleeping free host can only resume work when it wakes. Free external database and provider usage limits still apply.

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
| `hosted-server.mjs`, `lib/email-code-auth.mjs`, `lib/hosted-db.mjs` | Independent public Node host, verified email accounts and persistent database adapter |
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

### Field Test and training separation

The public practice generator uses the same question assembly logic with independently generated simulated account names and receipt identifiers (SIM-…), never with real daily records or blockchain links. The production host no longer accepts ranked campaign verdicts; historical campaign XP is retained, and new ranked XP comes only from revealed Field Test scores. Station introductions are remembered per investigator in the browser and can be replayed. All answer visibility is based on server UTC, not a player's device clock.
