# BootCamp — QA Pass Skill (browser QA → tiered fix handoff)

Cut the cost of bug fixing. A cheap visual QA pass produces a structured notes
file; fix sessions then read *only that file* instead of spending expensive
tokens re-discovering bugs visually every time.

**The pipeline:**

| Step | Who | Needs a browser? |
|---|---|---|
| 1 — Find & describe bugs | Browser-capable agent (Gemini/Antigravity, or Claude Code) | **Yes** — a logged-in session |
| 2A — Fix cosmetic + interaction | **Jules** (or any cheap async agent) | No |
| 2B — Fix sensitive (auth/data/RLS) | Claude Code / frontier model | No |
| 3 — Static sweep (optional) | **Jules** | No |

Step 1 can't be delegated to a repo-only agent — no browser, no session, no way
to judge rendered pixels. Every other step can, and **2A is where the savings
are**: most findings are cosmetic or interaction bugs that don't need a frontier
model.

> **Agent roles are a guess.** They're carried over from a sibling project. If
> you use different agents here, edit the table — handoffs pointing at agents
> that don't exist are worse than no pipeline.

---

## Why not "click every clickable"

- Most clicks change nothing worth capturing — you pay for screenshots of
  unchanged states.
- Purposeless clicking finds low-value bugs at the same rate as high-value ones,
  so cost doesn't track value.
- Digesting after every screenshot means constant small model calls narrating
  themselves instead of one focused pass of reasoning.

What follows tests real user flows, screenshots only on meaningful state change,
and digests **once per flow, not once per click**.

---

## STEP 1 — The browser QA pass (reusable prompt)

Run the app first (`npm run dev` → `http://localhost:3000`, or `npm run preview`
for the Cloudflare Worker build). **Keep each pass scoped to one feature area** —
messaging, channels, membership, auth — not the whole app.

```
You're doing a QA pass on BootCamp (a cohort chat app) using the integrated
browser at http://localhost:3000. Goal: produce a structured bug/UX notes file
another AI agent (which CANNOT see the browser) will use to fix things — so
precision and completeness of DESCRIPTION matters far more than volume of
screenshots.

FLOWS TO TEST THIS PASS (edit this list each time):
1. [e.g. Sign up -> create a bootcamp -> create a channel -> post a message
   -> react to it -> mark it helpful -> confirm it appears in the Helpful
   sidebar]
2. [e.g. Open a bootcamp -> invite/add a member -> change their role ->
   remove them -> confirm the members list updates]
3. [add more as needed]

SESSION RULES
- Do NOT sign out of the account already logged in unless a flow requires a
  second account. Use the active session.

- **ROLES HIDE BUGS.** Bootcamp owners and admins can do things ordinary
  members can't. If you test only as the account that created the bootcamp,
  you cannot observe what a plain member sees. Where an outcome depends on
  role, add:
      **Role caveat:** <what a non-owner/non-admin would see differently>
  Do NOT report "member management works" as a passing result if you tested
  it as the owner.

- **THIS IS THE LIVE SUPABASE PROJECT — THERE IS NO STAGING.** Anything you
  create is real data. **Keep a running CLEANUP LIST as you go**: every record
  you create, written down the moment you create it. You will delete all of it
  before you finish (see CLEANUP).

- **Row-level security in this project is far more permissive than the policy
  names suggest** (see MEMORY.md). Any signed-in user can read — and in some
  cases EDIT — data in bootcamps they never joined. So: never modify data you
  didn't create, even if the UI lets you. If you find you CAN edit someone
  else's message or channel, that is itself a finding — report it as
  `sensitive`, don't keep poking at it.

- **Name every test record so it's obvious and findable.** Prefix everything
  with `QA TEST` — `QA TEST Cohort`, `QA TEST #general`, `QA TEST message`.
  Never use realistic-looking names; if cleanup misses something, the owner
  needs to spot it instantly.

- **Don't generate sample files or scripts.** The repo root already has stray
  leftovers; don't add more. If a flow needs a fixture, say so in the notes.

HOW TO TEST
- Walk each flow like a real user, not clicking randomly.
- Screenshot ONLY on meaningful change: a new screen/modal, a submit, an
  error, or something visibly wrong (overlap, cut-off text, misalignment,
  missing scroll, broken image).
- Do NOT screenshot every click. Skip states that look correct and unchanged.
- Note anything wrong immediately: what screen, what element, expected vs.
  actual. One or two sentences — not a paragraph.
- **Do NOT guess at what code causes it.** You can't see the codebase; a guess
  misleads the fix session more than it helps. Describe the symptom and stop.
- Real-time matters here: this is a chat app. Where a flow involves a message
  or reaction appearing, note whether it appeared WITHOUT a manual refresh.
  "Works after reload" is a finding, not a pass.
- Test at desktop and 390px — layout bugs are often width-specific.

AFTER EACH FLOW (not after each screenshot)
Write ONE consolidated note per flow:

## Flow: <name>
**Tested at:** <width(s)>
**Result:** <"No issues found" OR the issues below>

### Issue <n>
- **Where:** <screen/step>
- **Element:** <component/button/field, as specifically as you can name it>
- **Expected:** <what should happen>
- **Actual:** <what happened>
- **Severity:** Blocking | Visual-only | Minor
- **Surface:** cosmetic | interaction | sensitive
- **Screenshot:** <describe it — the fix session may not see the image>
- **Role caveat:** <if the outcome depends on owner/admin/member>

SURFACE — this decides which agent fixes it, so don't skip it. Judge ONLY by
what the screen is doing:
- `cosmetic`    — styling, spacing, colour, copy, alignment, dark mode
- `interaction` — a control does nothing / the wrong thing, bad empty state,
                  a form field misbehaving, a list not updating
- `sensitive`   — ANYTHING touching: sign-up/sign-in/session, seeing or
                  editing data from a bootcamp you didn't join, message or
                  channel deletion, member roles and removal, or data that
                  vanished
If torn, pick the MORE sensitive one. Over-flagging costs minutes;
under-flagging sends a security bug to the wrong agent.

CLEANUP — BEFORE WRITING THE NOTES FILE. NOT OPTIONAL.
Work through your CLEANUP LIST:
- **Messages** you posted — delete them.
- **Reactions and helpful-votes** you added — remove them.
- **Channels** you created — delete them.
- **Bootcamps** you created — delete them (this should cascade to their
  channels, members and messages; VERIFY that it actually did).
- **Members** you added or whose role you changed — restore the original.
- **Accounts** you signed up — note them; you may not be able to delete a
  Supabase auth user from the app, and that's exactly the kind of leftover
  that must be reported rather than left silent.
- **Files** — delete anything you downloaded or created. The repo must have no
  new files because of this pass.

Then verify: search `QA TEST` in the app. It must return nothing.

End the notes file with a CLEANUP section stating exactly what you removed and
anything you could NOT remove and why. A known leftover beats a silent one.

When all flows are done AND cleanup is complete, output one file:
`QA-Notes-<feature-area>-<date>.md`
```

---

## STEP 2 — Split the notes by Surface, then hand off

| Surface | Goes to | Why |
|---|---|---|
| `cosmetic` | **Jules** (2A) | One component, zero risk |
| `interaction` | **Jules** (2A) | Specified execution — diagnosis is done |
| `sensitive` | **Claude Code** (2B) | Auth, RLS, data loss — needs root-cause reasoning |

**This is the money-saver.** Sending a Tailwind class change to a frontier model
is paying top rates for a one-line edit. Frontier cost is worth it only where a
wrong fix is expensive — and in this repo that means anything near RLS.

The Surface tag is a **hint from someone who couldn't see the code**, not a
verdict. Both prompts below say to escalate if the code is more entangled than
the symptom suggested.

---

### STEP 2A — Jules prompt (cosmetic + interaction)

```
Read QA-Notes-<feature-area>-<date>.md. Fix ONLY issues tagged
Surface: cosmetic or Surface: interaction. Ignore every `sensitive` issue —
a different agent handles those.

These bugs were found by a browser QA pass you weren't part of. Treat each
description as ground truth; you don't need to reproduce it visually first.

Read AGENTS.md before starting — project map, conventions, escalation list.
Follow it; don't ask about anything it already covers. Note especially the
Next.js 16 / React 19 warning at the top: check node_modules/next/dist/docs/
before writing App Router or caching code.

FOR EACH ISSUE
1. Grep for the named component from the Where/Element fields. Don't read
   broadly — src is small, so a targeted grep is enough.
2. Fix it, matching the surrounding code style exactly. State changes belong
   in the relevant Zustand store, not in component local state.
3. STOP and leave it unfixed if the fix would need any of: a change to
   schema.sql or an RLS policy, an auth change, a new dependency, or a change
   to build/deploy config. Say so and move on — this is the one thing worth
   interrupting for.
4. If you can't confidently locate the cause, mark it "couldn't locate, needs
   a screenshot" rather than guessing.
5. If a store's behaviour changed, add or update a test next to it
   (Vitest, matching src/store/bootcampStore.test.ts).

DELIVERABLE
List each issue number with: Fixed / Couldn't locate / Escalated (with the
reason). Terse — no narrated walkthrough. If several issues shared one root
cause, say so.

NOTE: this directory is not a git repository, so there is no branch and no
diff to review. Make focused edits; never bulk-rewrite a file.
```

---

### STEP 2B — Claude Code prompt (sensitive issues)

```
Read QA-Notes-<feature-area>-<date>.md — a structured list of bugs found
during a browser QA pass by a different agent. You were not present; treat
each description as the full ground truth, no need to re-verify visually.

Read AGENTS.md and MEMORY.md first. MEMORY.md documents that this project's
RLS policies are far weaker than their names imply — assume any "I could see
/ edit someone else's data" finding is real and reproducible.

SCOPE
Issues tagged Surface: sensitive, plus anything escalated from the 2A pass.
Skip cosmetic/interaction unless I say otherwise.

The Surface tag is a floor, not a ceiling: if a "sensitive" issue turns out
to be a one-line CSS fix, say so rather than over-engineering it.

GOAL
Fix every Blocking issue. Fix Visual-only/Minor ones too if the fix is small
and contained; if it looks like it'll touch more than the element described,
stop and tell me rather than expanding scope.

CONSTRAINT THAT OVERRIDES THE GOAL
Do NOT edit schema.sql or any RLS policy without telling me first and getting
an explicit yes. There is one Supabase project and no staging — a policy
change is live for real users the moment it runs. Diagnose it, write the
proposed SQL, explain the blast radius, and wait.

FOR EACH ISSUE
1. Locate the code via Where/Element — grep the named component first.
2. If you can't confidently locate the cause, say so and move on rather than
   guessing.
3. Fix it, matching existing style.
4. Note: Fixed / Couldn't locate / Skipped (with why) / Needs approval.

DELIVERABLE
Every Blocking issue fixed or clearly explained. Terse per-issue status. If
several shared one root cause, say so — that scopes the next pass. Write any
durable root cause into MEMORY.md as you find it, not at the end.

TOKEN DISCIPLINE
Don't ask me to re-describe an issue. If the notes aren't detailed enough,
mark it "needs a follow-up QA look" instead of asking mid-session.
```

---

## STEP 3 (optional) — Static sweep, no browser needed

Catches a class of bug the visual pass misses. Report-only, deliberately.

```
Read AGENTS.md first. This is a static QA sweep — no browser, no running the
app. Review src/ and report (don't fix):

1. Supabase queries whose result `error` is never checked, or whose loading /
   empty / error states aren't rendered. In a chat app these show up as "the
   screen is just blank".
2. Components that mutate Zustand state directly instead of through a store
   action, or hold server data in useState where a store already owns it.
3. Promises not awaited, and async handlers with no catch — these surface as
   an action that silently does nothing.
4. Interactive elements with a light-mode colour class and no dark variant, if
   this app supports dark mode.
5. Fixed pixel widths or min-widths that would overflow at 390px.
6. `any` types and non-null assertions (`!`) on Supabase results, which is
   where a null row turns into a runtime crash.
7. Anything importing from `.next/`, `.open-next/`, or `node_modules` directly.

Report as a list: file, line, what's wrong, your confidence. Change NO code —
some findings will be intentional. I'll say which to fix.
```

**Report-only is deliberate:** several findings will be false positives, and a
"helpful" auto-fix is how you get a subtle regression with no git history to
recover from.

---

## Cost-saving rules

- **Scope each pass to one feature area.** A focused notes file makes the fix
  session focused too.
- **Re-run QA only on what changed.** Keep past `QA-Notes` files until their
  fixes ship, so the next pass can skip flows already confirmed fixed.
- **Severity gates what gets fixed; Surface gates who fixes it.** Not every
  Minor issue earns a fix session — leave some as backlog. But a Minor cosmetic
  issue costs almost nothing to send to Jules.
- **Never send `sensitive` issues to the cheap agent, even trivial-looking
  ones.** In this repo "I can see another cohort's messages" looks like a UI
  filtering bug and is actually an RLS policy. Wrong guesses there are the
  expensive kind.
- **Don't let the QA agent diagnose code.** Symptoms only. That's what keeps
  the fix session cheap.
- **Every pass pollutes production unless cleanup is enforced.** There is one
  database. The two things always missed: **cascade deletes that didn't
  actually cascade**, and **auth users you signed up and can't remove**.
- **A pass run as a bootcamp owner cannot certify the member experience.** It
  produces false passes, because the owner is the one account for which
  permission-gated actions succeed. Make a plain member account and re-run
  role-sensitive flows there. Until then, treat every permission-related "no
  issues found" as untested rather than passing.
