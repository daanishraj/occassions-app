# Feature: Advance Reminders

**Status:** Implemented on `feature/advance-reminders` (3 commits) · awaiting review
**UI mockup:** https://claude.ai/artifact/112SbLPw1cyhRFPELfy57a

## Open items
- **Cron time on Render** (owner: Daanish). Check what time the daily job runs. It affects how "N days before" feels in different timezones. Does not block implementation.
- **Deploy order on Render.** If the cron job runs the new script before the API deploy has migrated the DB, the query fails on a missing column and that day's SMS are not sent. Confirm that the migration runs first.
- **Twilio `From` number** in the local `apps/api/.env` was rejected (error 21659), so no real SMS has been verified end to end yet. Check the number is a Twilio number on this account and can send to +49.
- **ESLint is broken repo-wide**: the root `.eslintrc.cjs` extends `prettier`, but `eslint-config-prettier` is not installed. Already broken before this feature.
- **Node version:** local Node 24 vs pinned Node 20 (`.nvmrc`).
**Started:** 2026-12-15

## Summary
Today, users get an SMS only **on the day** of an occasion. This feature adds an optional **advance reminder** that is sent N days before, so the user has time to post a card, buy a gift or plan a call.

**Example:** "Mum's birthday, March 10" with a 3-day reminder
→ **Mar 7:** heads-up SMS ("Mum's birthday is in 3 days")
→ **Mar 10:** the usual on-the-day SMS

---

## Product decisions

| # | Question | Decision | Why |
|---|---|---|---|
| P1 | Who sets the lead time? | **Per occasion.** Each occasion has its own setting. | Simplest model; matches how people think ("Mum needs a week, a colleague needs nothing"). A per-user default could be added later. |
| P2 | How many advance reminders per occasion? | **One.** | Keeps it to a single column instead of a separate reminders table. |
| P3 | Allowed lead times | **Fixed choices: 1, 3, 7, 14 days.** | Simpler UI and validation; avoids odd values. |
| P4 | Is the on-the-day SMS still sent? | **Yes, always.** | The advance reminder is extra, not a replacement. |
| P5 | Default for existing and new occasions | **None (opt-in).** Behaviour stays as it is today unless the user sets a reminder. | No surprise extra texts; no extra Twilio cost. |
| P6 | Several texts due for one user on the same day | **One combined SMS** (e.g. "Today: Dad. Coming up: Mum in 3 days"). | Matches the product's "calm, no noise" idea. |
| P7 | Feb 29 occasions in non-leap years | **Treat as Feb 28.** Reminders count back from Feb 28. | Keeps the occasion in February. *(This also fixes a current bug: today, Feb 29 occasions never trigger in non-leap years.)* |
| P8 | Whose "today": server or user? | **Server time (UTC on Render).** | Good enough for now. See Known limitations. |
| P9 | Show the lead time in the occasions table? | **Yes**, as a small column (e.g. "3 days before" or "–"). | Users can see their reminder settings at a glance. |
| P10 | Sort the occasions table by month **and** day? | **Yes.** Today it sorts by month only. | Upcoming dates appear in true calendar order. A small fix that ships with this feature. |
| P11 | Label wording for the lead-time options | **"N days before"** (1, 3, 7, 14 days before). | Considered "1 week before", but settled on days for consistency across all options. |
| P12 | Wording of the heads-up in the SMS | **"Coming up: Mum's birthday in 3 days (March 10)"**, as in the mockup. | Clear and short; includes the actual date. |
| P13 | Wording for a 1-day lead time | **"tomorrow"** instead of "in 1 day" (e.g. "Coming up: Mum's birthday tomorrow (March 10)"). | Reads more naturally. |
| P14 | Cap the length of a combined SMS? | **No cap for now.** | Rarely long in practice; revisit if Twilio costs grow (long messages are billed as several segments). |

---

## Technical decisions
_To be filled in during design and implementation._

| # | Question | Decision | Why |
|---|---|---|---|
| T1 | How does the script find what's due today? | **Compute target dates in code, then run one query.** Targets: today (any occasion) plus today + N for N in 1/3/7/14 (matching `remindDaysBefore = N`). In non-leap years, a Feb 28 target also matches Feb 29 occasions (P7). Each result is labelled "on the day" or "heads-up", then grouped by user. Lives in a pure function that takes `today` as input, so it can be unit-tested. | Rejected: a precomputed reminder-date column (wrong in some years because of Feb 29; must be recomputed on every edit) and loading all rows to filter in code (scans the whole table daily). Only practical because P3 limits lead times to 4 values. |
| T2 | Data model | **Nullable `Int` column `remindDaysBefore` on `Occasion`**; `null` = no reminder. Allowed values (1/3/7/14) enforced in Zod. | Simplest model that fits P1–P3 and P5. A separate `Reminder` table is only worth it if several reminders per occasion are ever allowed. |
| T3 | Restructure the daily script or bolt the feature on? | **Restructure as "due first, then users"**: one query for everything due today → group by user → Clerk only for those users → one combined message (pure function) → Twilio. | Fewer Clerk calls, the combined SMS (P6) falls out naturally, and the logic becomes unit-testable. The cost is a larger change to working code. |
| T4 | Index for the daily lookup? | **Composite index on `(month, day)`**, added in the same migration. No index on `remindDaysBefore`. | Every daily query filters by month and day. Little gain at today's size, but it costs almost nothing and writes are rare. |
| T5 | Add vs Edit dialogs use different form patterns | **Wire the new field into both as they are.** | Keeps this feature small. Merging them into one shared form is a separate follow-up. |

---

## Design notes
_Explanations behind the technical decisions._

### Why not a precomputed "reminder date" column? (T1)
The idea is to store the send date when the user saves:
```
Mum · Mar 10 · 3 days  →  also store reminderMonth=March, reminderDay=7
Script: WHERE reminderMonth = today.month AND reminderDay = today.day
```
That makes the daily query trivial, but the right reminder date can depend on the year:
```
Occasion: Mar 2, remind 3 days before
  2027 (Feb has 28 days) → Feb 27
  2028 (Feb has 29 days) → Feb 28   ← the stored date is wrong one year in four
```
It must also be recomputed whenever the date or the lead time is edited (two fields to keep in sync). Computing the targets at run time avoids both problems.

### How the combined lookup works (T1)
Example run on **Mar 9**:
1. **Build the targets.** Each is a date plus the lead time an occasion on that date must have:
   ```
   Mar 9   any occasion          (on the day)
   Mar 10  remindDaysBefore = 1
   Mar 12  remindDaysBefore = 3
   Mar 16  remindDaysBefore = 7
   Mar 23  remindDaysBefore = 14
   ```
2. **Handle Feb 29 (P7).** In a non-leap year, any target that is Feb 28 also matches Feb 29 occasions.
3. **Run one query** that ORs the targets: `(Mar 9) OR (Mar 10 AND 1) OR (Mar 12 AND 3) …`
4. **Label each result.** Matched today's date → on-the-day text; otherwise → heads-up with N days to go.
5. **Group by user** and hand off to T3: Clerk → build message → Twilio.

---

## Known limitations / tech debt
- **Timezone (P8):** "today" is the server's date, not the user's. A user far from UTC may get texts a day early or late around midnight.
- **No send history:** if the cron job runs twice in one day, users get duplicate texts. Not addressed by this feature.
- **Two type sources (low priority, revisit later):** the API and UI use the shared Zod types (`packages/types`), while the daily script uses Prisma's generated types (`@prisma/client`). Enums such as `Month` and `OccasionType` are therefore defined twice: in `schema.prisma` and in `packages/types`. Nothing checks that the two copies match, so a value added to only one of them could slip through. For this feature, the allowed lead times (1/3/7/14) would live only in Zod, so the database would accept any integer and the script would trust whatever is stored. *Possible fixes:* a DB CHECK constraint, generating Zod from Prisma, or a test that compares the two enums.

## Out of scope (possible follow-ups)
- Per-user default lead time (P1 option c)
- Several reminders per occasion (P2 option b)
- Custom lead times beyond the fixed choices (P3 option b)
- Merge the Add and Edit dialogs into one shared form component (T5)

## Implementation notes
_Log of what was changed and where, added as we go._

Work happens on branch `feature/advance-reminders`, in three chunks with one commit each: **1 · Database → 2 · API (incl. daily script) → 3 · UI**.

### Chunk 1 · Database
- **Schema** (`apps/api/prisma/schema.prisma`): added `remindDaysBefore Int?` and `@@index([month, day])` (T2, T4).
- **Migration** `20261215121108_add_remind_days_before`: additive only, with `ADD COLUMN` (nullable, no default) and `CREATE INDEX`. Existing rows get `null`, so they keep today's behaviour (P5). Applied to the local dev DB: 7 rows, all `null`.
- **Tests** (`apps/api/tests/integration/db/occasion-schema.test.ts`), against the test DB:
  - the column is a nullable integer
  - it defaults to `null`
  - it can store a value and be cleared back to `null`
  - the index covers `(month, day)` in that order
- **Test config** (`apps/api/vitest.config.mts`): `fileParallelism: false`. All test files share one test DB, and each file's teardown truncates every table, so running files in parallel would let one file wipe another's data mid-run.
- **Result:** 10/10 API tests pass (6 existing + 4 new); type-check is clean.

### Chunk 2 · API and daily script
- **Shared types** (`packages/types`):
  - `REMINDER_OPTIONS = [1, 3, 7, 14]` is the single source of truth for the API, the UI and the script.
  - `remindDaysBefore` is one of those values or `null`. It's optional on Add (omitted means `null`) and optional on Edit (omitted leaves the stored value unchanged, so older clients keep working).
- **Controller:**
  - `addOccasion` now saves `parseResult.data` instead of `req.body`.
  - Both Add and Edit save the new field.
- **Script:** restructured "due first, then users" (T1, T3).
  - New `src/scripts/utils/due-occasions.ts` holds pure functions: `getDueTargets(today)`, `buildDueWhere`, `labelDueOccasions`, `groupByUser`, `buildMessage`, plus `findDueOccasions` (the one DB query).
  - Clerk is now called only for users who have something due.
  - Dates are computed in UTC.
  - Removed the unused `date-utils.ts`.
- **CLI flags:** `--dry-run`, `--date=YYYY-MM-DD` and `--user=<clerkId>`. With no flags, behaviour is unchanged.
- **Message format:**
  - Today's occasions come first, grouped by type. The existing wording is kept, except the stray space before the line break is removed.
  - Then a `Coming up:` section with heads-ups, soonest first (P6, P12, P13).
- **Tests (51 in total, all passing):**
  - Unit: date targets, including month and year rollover and Feb 29 in leap and non-leap years; labelling; grouping; message building; CLI parsing.
  - Integration: the real query against the test DB, including year wrap and Feb 29.
  - API: 1/3/7/14 accepted; 5/0/-3/"3"/3.5 rejected; null clears the reminder; an omitted field is left unchanged; GET returns the field.
- **Manual end-to-end** (dev DB, test Clerk instance, `--user` limited to Daanish's account; temporary reminders set, then reverted):
  - Dry run for Dec 23: "Coming up: Sophia Waldvogel's birthday tomorrow (December 24) / Gigi Bartha's birthday in 7 days (December 30)" ✓
  - Dry run for Dec 19: Markolf's 3-day heads-up ✓
  - **Real SMS failed at Twilio** (error 21659: the `From` number is not valid for this account or country). This is a local `.env` config issue, not the code; the script logged the failure and continued. See Open items.
- **Lint:** not run. ESLint fails to load the repo config (`eslint-config-prettier` missing). This was already broken before this work; see Open items.
- **Note:** at this commit the UI does not type-check, because `Occasion` now requires `remindDaysBefore`. Chunk 3 fixes it. This is a side effect of committing layer by layer.

### Chunk 3 · UI
- **Helpers** (`pages/occassions/types/index.tsx`):
  - `selectReminderOptions` (None + `REMINDER_OPTIONS`) and `formatReminder` ("1 day before", "3 days before", "–").
  - Converters between the select's string values and the API value (`"none"` ↔ `null`).
- **Add dialog:**
  - New "Remind me in advance" select with the hint "You'll also get a text on the day itself."
  - Defaults to None (P5) and sends `remindDaysBefore` as a number or `null`.
  - Wired into the existing `useState` pattern (T5).
- **Edit dialog:**
  - The same select, pre-filled from the saved value.
  - Wired into the existing `useForm` pattern (T5).
- **Table:**
  - New "Reminder" column (P9).
  - The edit icon now passes the whole occasion, so the reminder reaches the Edit dialog.
- **Sort:** by month, then by day (P10).
- **Tests:** 18 passing (3 skipped tests were already skipped before this work). 8 are new:
  - The Reminder column shows the lead time or "–".
  - Rows sort by month then day.
  - Add: defaults to None and sends `null`; sends a chosen value as a number; offers exactly the five options.
  - Edit: pre-filled; changing to None sends `null`; changing the value sends the new number.
- **Checks:** type-check clean; production build (`vite build`) succeeds; API suite still 51/51.
