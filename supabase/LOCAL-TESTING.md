# Final task: Docker and the local Community rehearsal

This is the final technical rehearsal for version 1. No additional hosted Supabase project is needed. The prepared workspace is **not running yet**. Docker, the Supabase CLI runtime, local Auth, PostgREST and the Cron extension still need to be exercised together. Passing embedded PostgreSQL/DOM tests does not prove those integrations.

## Already prepared, without starting anything

From the Closure repository, `npm run prepare:local-test` creates `.closure-local-test/` with:

- A local-only Supabase config (`project_id = closure-community-local`).
- Every original migration copied byte-for-byte, with unique 14-digit version prefixes **only in the copies**. Two historical files share the `20261115` date; they cannot share a CLI migration version. The original filenames and SQL remain untouched. `migration-map.json` records each source/target and content hash.
- All seven rollback SQL test files copied unchanged.

This folder is ignored by Git. Preparation never reads/copies `.env.local`, links a hosted project, starts containers, runs SQL, resets a database or deploys anything. It refuses a conflicting existing file or a hosted `.temp/project-ref` link. If preparation fails, review the cause; do not delete an existing workspace containing data to make it pass.

The CLI has not yet validated the prepared config on this laptop. If it reports a config/version issue, stop and adjust the **local template** after reading the error. Do not point it at production to bypass the issue.

## 1. Install Docker Desktop, then check it

Use the [official Windows installer](https://docs.docker.com/desktop/setup/install/windows-install/), selecting Windows x86_64 for this laptop and WSL 2 when offered. Save work before a requested restart. Open Docker Desktop and wait until its engine is running. If it reports a WSL or virtualization problem, stop and share the exact error (no credentials).

In your own VS Code terminal:

```powershell
docker version
```

Expect both Client and Server details. You start and stop Docker yourself. Nothing in this repository auto-launches the app or Docker at login.

## 2. Start only the isolated local Supabase workspace

In the Closure project directory:

```powershell
cd C:\Users\AFOLAYAN\React-Project\closureAPP
npx supabase start --workdir .closure-local-test
```

The first run downloads the required container images and can take time. The config already exists, so no `supabase init`, hosted login or hosted link is needed. The local stack applies the copied migrations to its new local database. Inspect any printed target information: it must be local, never a hosted project reference. Stop if it names a remote target.

Do not append `--remote`, `--linked`, `--db-url` or a hosted connection string. Do not run `db push`, migration repair or any reset against the real Closure project. A local reset is also destructive to its disposable users/data and is not needed for the initial rehearsal. The isolated copied migration history must never be pushed into production.

Open the local Studio URL printed by the CLI, normally `http://127.0.0.1:54323`. Its API is normally `http://127.0.0.1:54321`. Keep all generated keys/passwords private; do not paste the CLI status output into chat.

See Supabase's [local-development instructions](https://supabase.com/docs/guides/local-development/cli/getting-started), [CLI reference](https://supabase.com/docs/reference/cli/introduction) and [config reference](https://supabase.com/docs/guides/local-development/cli/config). These describe the actual runtime; it is not provided by the PGlite tests.

## 3. Create a separate frontend test environment

Create `.env.community-test.local` in the main Closure folder. Do not change `.env.local` or Vercel variables. Fill the public key privately from the **local** CLI result:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=REPLACE_WITH_LOCAL_PUBLISHABLE_OR_ANON_KEY
VITE_VAPID_PUBLIC_KEY=
VITE_FEEDBACK_FORM_URL=
```

Only a publishable/anon key belongs here, never a service-role/secret key. This environment file is ignored by Git. The explicit test-mode guard requires that the file exists, checks the effective Vite environment (including terminal overrides), accepts only loopback port 54321, and rejects secret/service-role keys. It fails before starting the app if these checks fail. It does not verify that Docker is already up; a stopped local API will show a normal connection error.

Vite loads mode-specific files over `.env.local`, while inherited terminal values have priority. That is why the check uses the **effective** loaded values, not just the file contents. [Vite environment/mode rules](https://vite.dev/guide/env-and-mode).

Stop your ordinary app server with Ctrl+C first. Then **you** run:

```powershell
npm run dev:local-test
```

Open `http://127.0.0.1:5173`. The command uses strict port 5173: an occupied port is an error rather than a silent move to another project. Ctrl+C stops the app. Use `npm run dev` as usual later for your normal environment; `dev:local-test` alone selects the isolated mode. Do not add flags that change its mode/root/config. Use a fresh browser profile or private window for test accounts, rather than clearing real-account browser storage/drafts.

## 4. Rehearse with disposable accounts and synthetic words

1. In local Studio's SQL Editor, run each of the seven copied files under `.closure-local-test/supabase/tests/` as a whole, preserving its ROLLBACK. Expected Community results are “privacy and safety checks passed”, “member API checks passed”, and “moderation and retention checks passed”. These scripts use synthetic accounts and roll back their fixtures.
2. Confirm `community_enabled` is still false. The normal app stays usable; Community entry points stay hidden.
3. Create disposable email/password accounts through the local app: two members, one ordinary moderator and one owner. Use synthetic names/writing only. The test config disables local email confirmation; no Google provider, production emails or real private content is needed for the Community rehearsal.
4. Assign moderator/owner roles **only in local Studio** using the SQL examples in `../COMMUNITY-SETUP.md`. Use the UUIDs of these local disposable accounts, not real user IDs from production. Keep the operator owner distinct from a normal member.
5. Temporarily enable **only this local database**. Follow the member and moderator manual scenarios in `../COMMUNITY-SETUP.md`: consent, fresh posting, pending review, presets/custom encouragement, reporting/hiding, urgent Support, bans, account switching, leaving and the owner pause switch. Check direct nonmoderator RPC denial, not only hidden UI controls.
6. Confirm a pause blocks the next server action immediately. Other visible member screens remove entry points at the next ten-second/focus refresh; there is no instant cross-device broadcast. Paused members can still delete/leave.
7. Follow `community-retention-schedule.sql` only after enabling the local pg_cron extension, then inspect an actual scheduled run. If the local image does not have Cron configured, report that limit and do not mark the scheduler tested. Local SQL tests already exercise the cleanup logic, not the scheduler.
8. Finish with the local Community switch OFF. No code or data from this rehearsal enables the hosted project.

Use the real phone/keyboard/PWA checklist separately. Chrome viewport fixtures are not physical Android/iOS installation or push-delivery checks. Local email/password accounts test the Community integration; they do not prove production Google OAuth, real email delivery, the deployed Edge Functions or scheduled browser push. Those were not newly exercised by this release pass.

## 5. Stop when finished

Stop the app terminal with Ctrl+C. From the Closure project directory:

```powershell
npx supabase stop --workdir .closure-local-test
```

Do not add `--no-backup`; keep the disposable local data for later inspection. Quit Docker Desktop yourself when done. No app/database process should remain running on behalf of this repository.

## After the rehearsal

Record which checks actually passed. Staffing, verified support contacts/local-language rules, a real contact line and appropriate terms/privacy still need owner decisions **before publicly enabling Community**. The release can keep Community off while those decisions remain open. User-controlled push/deployment and live physical-device checks are separate from “code complete”; this guide does not mark them completed.
