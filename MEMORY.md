# BootCamp — Memory (gotchas, root causes, decisions)

The **"what we learned"** layer. How to work + the project map live in
`AGENTS.md`. This file is everything with a *why* behind it — things that cost
someone time and must never cost it again.

**Writing an entry:** lead with the claim in bold, use absolute dates, and name
the *symptom* as well as the cause (the symptom is all the next agent will
have). Edit and replace superseded entries rather than stacking new bullets.
Delete anything that turns out to be wrong. Write it the moment you find it —
not when the task wraps up, because long sessions get compacted and exact error
text is the first thing lost.

**What doesn't belong here:** anything `grep` answers in one call, structural
facts (→ `AGENTS.md`), or a narration of work done. "Fixed the send button" is a
commit message. "The send button silently no-ops when X, because Y" is memory.

---

## Gotchas & root causes

- **A typed message that "does nothing" was saved to the database the whole
  time — the app only ever rendered messages via Realtime (root-caused
  2026-07-22).** `sendMessage` inserted the row and returned without touching
  local state; the only thing that put a message on screen was the
  `postgres_changes` INSERT subscription in `ChatArea.tsx`. Tables created by
  running `schema.sql` are **not** added to the `supabase_realtime` publication
  — that is not a default — so the subscription never fired and every sent
  message vanished silently. Proof it was a display bug, not a write bug: both
  test messages, including one reading *"my messages are not getting in"*, were
  sitting in `messages` and came straight back over the REST API. The symptom is
  brutal to diagnose because a page reload *would* have shown them (fetch works
  fine) — but nobody reloads, they just retype. **Fixed on two axes: `reset.sql`
  adds the tables to the publication, and `sendMessage` now does
  `.insert().select().single()` and renders the row itself, so the UI no longer
  depends on Realtime at all.** `addMessage` dedups by id, so the echo is a
  no-op when Realtime is live. Never let a write path depend solely on a
  Realtime echo for its own feedback.

- **A `STABLE` SECURITY DEFINER function must never read the same table its
  policy guards — `INSERT ... RETURNING` will fail with a misleading error
  (cost a debugging cycle 2026-07-22).** `channels_select` was
  `USING (can_access_channel(id))`, and that function does
  `SELECT ... FROM channels WHERE id = ...`. STABLE means it evaluates against
  the snapshot taken at the *start of the statement*, which does not contain the
  row being inserted, so the EXISTS found nothing and creating any channel died
  with **"new row violates row-level security policy for table \"channels\""**.
  That message names WITH CHECK, but the WITH CHECK was fine — the SELECT policy
  on the RETURNING clause was failing. **Diagnostic that pins it in one shot:
  re-run the INSERT without `RETURNING`. If it succeeds, the SELECT policy is
  the culprit, not WITH CHECK.** Fix: spell the condition out against the row's
  own columns (`is_private`, `bootcamp_id`) and only call helpers that read
  *other* tables. `bootcamps_select` survived the same pattern purely by luck —
  its first disjunct is `owner_id = auth.uid()`, which short-circuits before the
  self-referencing call.

- **Postgres refuses `DELETE FROM storage.objects`** — a trigger raises
  *"Direct deletion from storage tables is not allowed. Use the Storage API
  instead." (storage.protect_delete)*. Because the SQL editor runs a script as
  one transaction, putting such a delete in a cleanup script **rolls back the
  entire wipe**, which reads as "the reset silently did nothing". Empty a bucket
  from the dashboard or the Storage API, never in SQL.

- **`is_private` on `channels` was decorative — every "private" channel was
  readable by the whole bootcamp (found 2026-07-22).** Both the original
  `USING (true)` policies and the first tightened rewrite keyed off *bootcamp*
  membership only and never consulted `is_private` or the `channel_members`
  roster, which existed for exactly this and was used for nothing. The UI shows
  a padlock next to these channels, so it actively promised privacy it did not
  have. Fixed by `can_access_channel()` in `schema.sql`, which every
  channel/message/roster policy now goes through. **When a column only
  influences an icon and never appears in a policy, it is decoration — grep the
  policies for it before believing it.** Caveat: attachments live in a *public*
  storage bucket, so a file posted in a private channel is still reachable by
  anyone holding its URL; fixing that needs signed URLs.

- **The built-in Supabase SMTP allows only ~2 signup emails per hour, and the
  3rd returns `over_email_send_rate_limit` / "email rate limit exceeded" (hit
  2026-07-22 during e2e testing).** With email confirmation ON this is a hard
  cap on account creation: the 3rd person to sign up in an hour gets an error
  and **no account at all**. Fine for solo testing, fatal for onboarding a
  cohort. Fixing it means configuring a real SMTP provider (Resend, SendGrid,
  Postmark) under Auth → Emails → SMTP Settings, or turning confirmation off.
  Note the failure is on *send*, so it also silently caps `resend()`.

- **Realtime reports `SUBSCRIBED` before it actually starts matching WAL rows —
  inserting immediately after that callback loses the event (2026-07-22).**
  This cost a bogus test failure: an insert fired right after `SUBSCRIBED` was
  never delivered, which looked exactly like "the publication fix didn't work".
  Adding a ~2s settle made the same test pass every time. Two consequences:
  never conclude Realtime is broken from a subscribe-then-immediately-write
  test, and in the app `ChatArea` re-fetches once inside the `SUBSCRIBED`
  callback so messages landing in that window aren't lost until reload.

- **Every table was readable by `anon` — no login required (found
  2026-07-22).** A Supabase policy written without a `TO` clause defaults to
  `PUBLIC`, which includes the `anon` role. Since all the SELECT policies were
  `USING (true)` with no `TO`, the anon key — which is embedded in the client
  bundle and public by design — was enough to dump every profile, bootcamp and
  message. Verified with a plain `curl` carrying only the anon key and no user
  session. **`USING (true)` is not "any signed-in user", it is "anyone at all";
  write `TO authenticated` explicitly.** `reset.sql` rebuilds every policy with
  that clause and adds real membership checks.

- **`channel_members` had RLS enabled and zero policies, which denies
  everything (found 2026-07-22).** Creating a *private* channel calls
  `channelStore.createChannel`, which inserts the creator into
  `channel_members` — that insert always failed silently, so private channels
  were created with nobody in them. RLS on + no policy is a deny-all, and it
  looks identical to "correctly locked down" in the dashboard.

- **A policy on `bootcamp_members` that sub-selects `bootcamp_members` causes
  `infinite recursion detected in policy for relation bootcamp_members`.** The
  original `"Bootcamp members updatable."` did exactly this. The fix is to do
  the membership lookup inside a `SECURITY DEFINER` function
  (`is_bootcamp_member` / `is_bootcamp_moderator` in `reset.sql`), which
  bypasses RLS and breaks the loop. It only errors when the policy is actually
  evaluated, so the schema installs cleanly and fails later at runtime.

- **`next lint` was removed in Next 16 — it errors with "Invalid project
  directory provided, no such directory: …/lint"**, because it now parses
  `lint` as a path argument. That message reads like a broken working
  directory, not a removed command. `package.json` already uses plain
  `eslint`; run `npx eslint src`.

- **"Invalid login credentials" can mean a stale client bundle, not a wrong
  password (cost ~an hour on 2026-07-22).** `NEXT_PUBLIC_SUPABASE_URL` is
  inlined into the client bundle **at build time**, so after correcting it in
  `.env.local` the browser kept using the old value from cache and sent auth
  requests to a malformed endpoint. supabase-js reported that routing failure
  as "Invalid login credentials" — indistinguishable from a bad password. The
  giveaway: it started working the moment DevTools was opened, because Chrome
  disables the HTTP cache while DevTools is open. **After changing any
  `NEXT_PUBLIC_*` value: restart the dev server AND hard-reload the browser
  (Ctrl+Shift+R); delete `.next/` if it persists.** Restarting the server alone
  is not enough.

- **`NEXT_PUBLIC_SUPABASE_URL` must be the bare project URL, with no path.**
  It was once set to `https://<project>.supabase.co/rest/v1/`; supabase-js
  appends `/rest/v1/` and `/auth/v1/` itself, so every request went to a doubled
  path and returned 404. Two traps this creates: the app fails in ways that look
  like auth or missing-table errors rather than a config error, and a `curl`
  probe built from that variable reports **every table as 404**, which reads as
  "the database is empty" when it is fully provisioned. A PostgREST 404 means
  "no route", which is not the same as "no table" — confirm with
  `/auth/v1/settings` (200 = reachable) before concluding anything about schema.

- **The RLS policy names lie — read the `USING` clause, never the name.**
  `"Bootcamps viewable by members."` was `FOR SELECT USING (true)` and checked
  membership nowhere; `"Channels updatable."` and `"Messages updatable."` were
  `FOR UPDATE USING (true)`, letting any signed-in user rewrite anyone's message
  in any bootcamp. RLS being *enabled* on all 8 tables made this look safe at a
  glance. **Superseded by `reset.sql` (2026-07-22)**, which drops every policy
  and rebuilds them `TO authenticated` with real membership checks. Kept here
  because the lesson outlives the fix: a policy's name is documentation, and
  documentation lies.

- **Pinning can't go through the `messages` UPDATE policy.** That policy is
  deliberately author-only (`auth.uid() = user_id`) so nobody can put words in
  someone else's mouth — but pinning is a *moderator* action on *other people's*
  messages, so it broke. Postgres RLS can't scope a policy to one column, so
  pinning goes through the `toggle_pin_message` `SECURITY DEFINER` RPC, which
  checks the caller's bootcamp role and touches `is_pinned` only. The same trap
  bit `reactionStore`, which used to "refresh" a message by writing to its
  `updated_at` — that write is denied on anyone else's message, so reacting to
  another user's post never updated the count.

- **`main` now exists and is the trunk (as of 2026-07-22) — the older note that
  this repo had no `main` is obsolete.** It was created because the default
  branch was `feature/bootcamp-chat-implementation-16429625682470087404` and all
  15 branches were agent-generated with random numeric suffixes, so "is this
  change released?" had no answer. Branch from `main`. The remaining Jules
  branches predate it and are not a release line.

- **Three unmerged branches fix the RLS holes described above (2026-07-22).**
  `security/fix-messages-rls-policy-…`, `fix-channel-rls-policy-…` and
  `fix-bootcamp-member-update-rls-…` are pushed to GitHub but **not merged into
  the default branch**, so the running app still has the permissive policies.
  `fix/rls-message-deletion-…` and `fix/rls-policy-bootcamp-members-…` ARE
  merged — which is why message *deletion* is properly scoped while message
  *update* is still `USING (true)`. Check these branches before writing a new
  RLS fix; the work may already exist.

- **The working copy was originally a ZIP download, not a clone (2026-07-22).**
  It lived in `BootCamp-feature-bootcamp-chat-implementation-<digits>/` with no
  `.git`, so it had no history, no remote, and no way to tell agent edits from
  hand edits. Replaced by a real clone at `Zax's Workspace/BootCamp/`. Only one
  file had diverged from the branch — `src/lib/supabase.ts`, where the local
  copy throws a clear error on missing env vars instead of falling back to empty
  strings; that improvement was carried across and is still uncommitted. The
  stray root files (`debug.tsx`, `diff_test.txt`, `patch_chat.sh`,
  `patch_render_reactions.sh`, `dev_server.log`) turned out to be **committed on
  the branch**, not local leftovers — they're Jules's scratch output that got
  committed, and they're safe to delete in a normal commit.

- **Next.js 16 + React 19 are newer than most model training data, and wrong
  answers here are confident ones.** The repo ships a machine-generated warning
  at the top of `AGENTS.md` for exactly this reason. App Router conventions,
  caching semantics and Server Component rules have all moved. The symptom is
  code that looks idiomatic, passes typecheck, and behaves wrongly at runtime.
  **Check `node_modules/next/dist/docs/` for the API you're touching before
  writing it** — the installed version's own docs are the only trustworthy
  source here.

- **There is no service-role key in this project — everything goes through RLS
  as the signed-in user.** `.env.local` has only
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. So any feature
  needing privileged access (moderation, admin views, cross-user reads) cannot
  be built client-side by "just querying it" — it needs a policy that permits it
  or a server-side route with elevated credentials. Worth knowing before
  designing an admin feature around a query that will simply return nothing.

## Decisions made (architecture/product, not just code)

<!-- Record the rejected alternative and why, or it gets re-proposed. -->

*(empty — first real decision goes here)*
