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

- **The RLS policy names lie — most of them are `USING (true)`, which is
  "anyone signed in", not "members only" (found 2026-07-22 by reading
  `schema.sql`).** `"Bootcamps viewable by members."` (line 146) is
  `FOR SELECT USING (true)`; it does not check membership at all. The same
  pattern runs through the file: `channels`, `messages`, `bootcamp_members` and
  every vote/reaction table are readable by **any authenticated user**, and
  `"Channels updatable."` (line 182) and `"Messages updatable."` (line 186) are
  `FOR UPDATE USING (true)` — so any signed-in user can edit **any** message or
  channel in **any** bootcamp, including ones they never joined. RLS being
  *enabled* on all 8 tables makes this look safe at a glance; it isn't. The
  symptom to watch for: private-looking data appearing across bootcamps, or an
  edit succeeding that should have been denied. **Do not cite a policy's name as
  evidence of what it enforces — read the `USING` clause.** Not yet fixed;
  tightening these is a schema change, so it's on the escalation list in
  `AGENTS.md`.

- **This repo has no `main` branch — the default branch is a Jules feature
  branch (confirmed 2026-07-22).** `caticatzax-del/BootCamp`'s default is
  `feature/bootcamp-chat-implementation-16429625682470087404`, and all 15
  branches are agent-generated with a random numeric suffix. There is no trunk,
  so "is this change released?" has no answer, and every new Jules task branches
  from whatever the default happened to be that day. Symptoms: PRs that merge
  into a feature branch rather than a release line, and no way to tell which
  branches are stale. **Establish a `main` and set it as the default before
  starting new work** — otherwise every branch compounds the problem.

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
