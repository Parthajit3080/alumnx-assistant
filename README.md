# Alumnx Assistant

[Open the app](https://alumnx-assistant-parthajit.vercel.app) · [Watch the narrated and captioned walkthrough](https://alumnx-assistant-parthajit.vercel.app/walkthrough.mp4)

No test login is required. This evaluation app is for adults. Use synthetic data only. Alumnx organizers log model requests and replies. Keep personal and confidential information out of messages and documents. The walkthrough uses illustrated examples and labeled sample listings.

Run the app with Node.js 24 and npm from this folder.

```sh
npm ci
npm run check
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

Open http://127.0.0.1:3000. For development use npm run dev. Run node smoke.cjs in a second terminal with the production server in demo mode. This writes synthetic chat turns in an isolated session.

Run `node check-cloud.mjs https://your-deployment.example` after enabling Supabase. This creates two test guest identities and one synthetic question with a rating. It verifies history, duplicate handling, isolation and admin access restrictions.

## Local demo

No credentials are required. The app uses SQLite in .local, browser session cookies, a bundled Alumnx knowledge base, deterministic answers and labeled sample roles. The demo does not measure live model spend. Keep this mode on localhost.

Ask “What programs does Alumnx offer?”, select the Accelerator and ask “When are the live classes?” Open the source, rate the response and check My analytics. Start a new chat and ask “Find AI engineer jobs”. Try a synthetic résumé with selectable text in PDF, DOCX or DOC format under 4 MB. PDFs are limited to 25 pages. Review matched skills and gaps. The score measures evidence coverage, not a hiring probability. With 75% skill coverage, full experience credit and no other applicable criteria, (0.50 × 0.75 + 0.30) / 0.80 rounds to 84.38%.

## Live configuration

Use .env.example as a template for a private .env.local or server environment. Restart after changes. Never commit credentials, personal MCP links or local database files.

1. Apply supabase.sql to a dedicated Supabase project. Keep anonymous sign-ins disabled. Enable email authentication for existing users. Set GUEST_HISTORY_SECRET to 32 random bytes encoded as hex. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY together. Set ADMIN_EMAIL to the confirmed account allowed to view aggregate analytics.
2. Set GEMINI_FDE_TALENT_HUNT_KEY in the ignored .env.local file and as a sensitive production variable. The Google SDK uses the [Alumnx gateway](https://github.com/alumnx-ai-labs/fde-talent-hunt-key-instructions) at https://fde-talent-hunt-geminikeys.onrender.com for all four stages. Only text goes to the model. No direct Google key is used. When overriding GEMINI_MODEL, configure INPUT_PER_MILLION, CACHED_PER_MILLION and OUTPUT_PER_MILLION in USD.
3. Set ALUMNX_MCP_URL to the personal Alumnx Jobs endpoint. Treat it as a secret. Live mode may transmit questions, résumé content or extracted details to providers. Use synthetic data for validation.
4. Configure a random CRON_SECRET. The active chat checks for pending sentiment every minute. Unrated answers are eligible after five minutes. A daily Vercel job at 04:00 UTC also checks up to five pending items at /api/cron. Explicit ratings take precedence over inferred feedback.
5. Deploy the repository root as a Next.js project using Node 24. Confirm that sample results are disabled, sources open, usage is recorded and a second account cannot read the first account’s history.

For a Vercel deployment without Supabase, set GUEST_HISTORY_SECRET to a private random 32-byte key encoded as hex. Guest mode stores up to 15 recent encrypted replies (250 KB total) in the current browser, bound to a private session cookie. It uses the bundled section search, personal analytics and active-tab sentiment checks. No administrator view or cross-device sync is available. Clearing browser data or rotating the secret removes access. With Supabase enabled, signed-in users have database-backed history. Guest history stays in the browser.

For a staged rollout, set `SUPABASE_SEARCH_ONLY=true` together with the Supabase keys and the guest history secret. This activates PostgreSQL knowledge search while keeping chat history in the browser. Disable this flag and redeploy to enable account sign-in while keeping guests browser-only.

## Code map

- app/page.tsx contains the chat and analytics interface.
- app/api/chat handles session-scoped requests and feedback.
- lib/agent.ts routes requests and selects evidence from lib/knowledge.json.
- lib/resume.ts parses documents. lib/jobs.ts queries MCP and ranks results.
- lib/model.ts tracks model usage. lib/store.ts handles storage and access checks.

## How the assistant decides what to do

Every model call defaults to `gemini-3.1-flash-lite`. It handles four bounded tasks with JSON responses. Routing resolves references using up to five recent turns. A knowledge question gets a grounded answer. A valid attachment triggers extraction of short résumé facts. For an unrated turn, a separate sentiment check can run after five minutes. Greetings matched by the server need no model call. The database lookup, document readers, MCP calls, ranking, arithmetic and validation run in code.

The system instructions define the Alumnx AI Labs assistant role and treat chat history, uploaded text and tool output as untrusted. Ambiguous references get a clarification. The answering stage can cite only supplied passage IDs, must preserve plan and cohort details, and must indicate missing evidence. The server checks cited IDs and numeric evidence. The fallback reads “I couldn’t verify that detail in the Alumnx Knowledge Base.”

The 40 passages in `lib/knowledge.json` follow the source headings and topic boundaries. For example, the six curriculum weeks are separate passages while the plan comparison stays together. Each passage carries its ID, source section, title and body. Postgres full-text search indexes title and body. The server adds heading, body and topic matches and returns up to five passages. This small, structured corpus supports direct retrieval of named plans, fees and dates without embeddings or a vector database.

The server dispatches only `search_jobs_by_keyword` for a role or skill and `search_jobs_by_resume` for extracted qualifications, experience and skills. A request with both can call both. The model cannot post a job. Only links returned by the portal appear in live listings.

### Cost example

[Google’s standard text rates](https://aistudio.google.com/docs/pricing#gemini-3.1-flash-lite) are $0.25 per million uncached input tokens, $0.025 per million cached input tokens and $1.50 per million output tokens including thinking. The dashboard estimates equivalent API cost using provider usage metadata.

On Node 24, run `node --env-file=.env.local gateway-check.mjs --usage` to read the organizer's balance privately. Omit `--usage` to run a synthetic smoke test that consumes credit. The gateway enforces a shared $0.55 monthly allowance and 30 requests per minute. Each server instance also limits calls locally, caps replies at 4,096 tokens and reserves space below the 200 KB request limit. One chat may require several calls. Local retrieval remains available when model calls fail. Older conversations remain visible but pre-gateway messages are excluded from model context and automatic feedback analysis.

| Example stage | Input | Output | Estimated USD, no cache |
| --- | ---: | ---: | ---: |
| Routing | 400 | 60 | $0.00019 |
| Grounded answer | 1,800 | 140 | $0.00066 |
| Total for one knowledge query | 2,200 | 200 | $0.00085 |
| Optional later sentiment evaluation | 600 | 20 | $0.00018 |

These are planning estimates. Longer histories, attachments and generated thinking tokens change the totals.

