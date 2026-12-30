# Roadmap

What is planned and not yet built, in enough detail to be picked up cold.

Two rules govern this file, both learned the hard way and both recorded in
`DECISIONS.md`:

- **Nothing here is hinted at in the app until it exists.** A menu item leading
  nowhere is worse than an absence, and documentation describing software that
  does not exist is the same bug as a button that does nothing.
- **The README carries status, this file carries detail.** One line per
  milestone there, the plan here, so the two cannot drift apart into two
  different accounts of the same work.

When a milestone lands, its section moves out of here: the reasoning goes to
`DECISIONS.md` in prose, the status goes to the README table, and what is left
of the plan is deleted rather than left standing as a description of the past.

---

## Where this came from

Five requirements, stated by the owner:

1. Aim for a multi-user setup — prepare for it now, build it later.
2. Chord badges become **per song**, so every tune keeps its own best streak.
3. Track everything, and put it on a profile: badges, tunes practised, hours
   played.
4. A real chord editor for adding tunes. The current one is a text box that
   wants pipe characters and tells you what was wrong only after you save.
5. Offer the hosted instance to other people, for a small monthly fee.

Everything below is derived from those five. Where a requirement forced a choice
that was not in it, the choice is argued in `DECISIONS.md` rather than smuggled
in here.

Four of the five have been built: the editor as M11, the record and the seam as
M9, the profile as M10, and the demo as M14. Their reasoning is in
`DECISIONS.md` and their status is in the README, per the rules at the top of
this file. What is left here is the fifth requirement and what it costs — plus
one section that came from none of the five, because it came from playing the
thing and finding a gap.

That fifth one arrived after the others and rewrote the first. "Prepare for it
now, build it later" was written when the second player was hypothetical and
unhurried; a paid hosted instance is that player arriving ready to pay, and
_later_ now has a date on it. The seam M9 built does not change — it was the
right first move either way — but three questions it deliberately left open are
now answered by the requirement rather than by whoever gets there first, and two
milestones exist which did not exist before.

---

## M12 — Accounts

**Real per-player credentials, and every owned row actually owned.** This is the
milestone `SECURITY.md` already says is mandatory: multi-user cannot ship on a
shared password.

### Status: the family beta is in place

The part that can be tested without pretending the service is open to strangers
landed in August 2026:

- [x] Invite-only email/password accounts, provisioned by the operator.
- [x] Versioned scrypt hashes; no shared `APP_PASSWORD` remains in the app.
- [x] `cards`, `sessions`, custom charts, play records and every settings value
      resolve through the signed-in account.
- [x] The singleton settings row is the template for a new `user_prefs` row.
- [x] Cookies carry a revocation epoch; password changes and “sign out
      everywhere” bump it.
- [x] Existing history belongs to the original owner after migration, and an
      older valid cookie continues only until that owner is provisioned or
      revokes sessions.

This is deliberately **not M12 complete**. The operator can now add a few known
people and compare genuinely separate progress states. Opening registration to
strangers still requires the reset, abuse, deletion and export work below —
all of which has since landed; see the status update after it.

### Status: the safety work has landed too

Rate limiting, password reset, account deletion and data export all shipped
in the same slice, in that dependency order — reset needs rate limiting on
the requests it accepts, and deletion needed two real schema gaps fixed
first (`takes` and `repertoire` had no reliable owner to cascade from). The
reasoning for each is in `DECISIONS.md`.

- [x] Cross-account isolation, proven by an integration test that calls the
      real query functions the routes call — `loadHeadline`, `practiceTotals`,
      `loadSettings` and the rest — rather than asserting the schema merely
      could be scoped correctly.
- [x] Deleting an account leaves no row behind, in any owned table, proven by
      an integration test that seeds every table and counts rows before and
      after.
- [x] Exporting everything you own — raw rows, not the profile's aggregates —
      downloadable from `/profile`.
- [x] Sign-in and password-reset-request rate limiting, database-backed.
- [x] Self-service password reset over Maileroo: single-use token, one-hour
      expiry, every other outstanding token for the account burned when one
      is spent.
- [x] First-run "tour seen" moved from `localStorage` to `user_prefs` — a
      fact about the account, not the browser, as this file already said it
      should become.

One item is left, and it is the only one that cannot be closed from a
keyboard: an acceptance pass with two real family accounts, practising the
same evening, the operator confirming by eye that neither can see the
other's anything. The integration test proves the same claim in code; this
is that claim holding in the room the app is actually used in.

### This, not billing, is the hosting problem

Before the family slice, two subscribers would not have been two users. They
would have been two people typing
the same `APP_PASSWORD`, reading the same ladder position, grading each other's
flashcards, and editing each other's twelve pitch colours through
`/api/settings` — which patches a singleton row. That is four data-isolation
bugs on the day the second person signs in, and no amount of billing code in
front of it changes what is behind it.

There was a fifth, quieter one, and M9 has since fixed it: the play-along record
lived in `localStorage`, so a paid account would have stored nothing at all on
the server — sign in from the laptop and your badges were on the desktop. An
account whose contents live in one browser is not an account, which is why the
record had to come first and did.

M9 had fixed none of the other four on purpose, and was right not to. It built the
seam and writes the play-along record through it; the tables the rest of the app
writes — `cards`, `srs_state`, `reviews`, `sessions`, `session_blocks` — were
deferred because each posed a question that could not be answered honestly
without a second player. There is now a second player, and the questions get
answered here.

### The tables that were waiting

| Table                                                      | Gets `user_id` | Why                                                             |
| ---------------------------------------------------------- | -------------- | --------------------------------------------------------------- |
| `cards`                                                    | done, not null | Generated as a ladder is climbed. Two players climb differently |
| `sessions`                                                 | done, not null | A practice session belongs to whoever sat down                  |
| `srs_state`                                                | no             | Its primary key _is_ `card_id`; the card already knows          |
| `reviews`, `session_blocks`                                | no             | Cannot exist without their parent, and the parent knows         |
| `skills`                                                   | no             | Seeded curriculum. A definition, not data                       |
| `charts`                                                   | done           | Null is built-in and shared; a value is yours                   |
| `takes`, `repertoire`, `analysis_facts`, `transfer_events` | no             | Still parked, still nothing writes to them                      |

The rule is the one M9 set, applied further: a row that cannot exist without its
parent does not repeat the parent's owner, because the same fact stored twice
can disagree. The cost is a join on the profile queries, and it is worth it.

That settles the first half of open decision 2. **The skill graph is shared
because it is a definition; the cards generated from it are personal because
they are data.** One seeded copy of the curriculum, twelve cards per player per
rung, and re-seeding still matches on `code` without orphaning anybody's review
history.

The second half settles itself the moment strangers are involved: **charts you
typed in are private.** A hosted service where somebody else's tune appears in
your list is a bug, not a feature, and sharing is something nobody has asked
for.

### The room stops existing

This reverses M9, and the reversal is the interesting part. M9 argued that the
twelve colours and the wheel calibration are not preferences but _measurements
of the room_ — they match coloured stickers on real keys and a wheel somebody
built by hand, so two players at the same piano would want them identical. That
is why it left the singleton alone, and the argument was right for the room it
was made in.

Hosting removes the piano. A subscriber in another country shares no stickers,
no hand-built wheel, no MIDI cable and no laptop with anyone. **Every value in
the singleton is now the player's**, including both of the ones M9 flagged as
genuinely unresolved: latency belongs to a cable that belongs to exactly one
subscriber, and how wide a rolled chord may be belongs to one pair of hands.
The room-ownership question did not get decided so much as dissolved.

`user_prefs` now holds all of it — colour map, wheel config, MIDI device,
latency offset, cluster window, session length, reveal delay, ladder key and
rung — and the singleton is not deleted but re-employed: it becomes **the
defaults a new account is born with**. The check constraint pinning it to
`id = 1` still never has to be dropped, which was the cheapest possible outcome
and stays available for a reason nobody predicted.

`/api/settings` patches the caller's row rather than the singleton.
Nothing in the settings screens changes shape.

### Credentials

Email and a password are now hashed with `scrypt` from `node:crypto` — memory-hard,
already in the platform, no native module to break a deploy. The parameters go
in a constant with a comment saying when they were last raised.

Magic links were the real alternative and would have deleted a subsystem: no
hash, no reset flow, no credential stuffing. Passwords won because they degrade
better on the morning the mail provider is having a bad day. **E-mail still
becomes a hard dependency before public registration**, since a paid account
with no password reset is hostile.

The invite-only beta needs no email provider: the operator creates an account
and passes along its generated temporary password. Email delivery becomes the
first external service only when self-service reset opens to outside users.

### The cookie learns to be revoked

The payload M9 built was `userId.issuedAt.signature`. The family beta puts an epoch in front
of the timestamp — an integer on `users`, bumped by "sign out everywhere" and by
a password change — so a ninety-day cookie stops being permanent.

Verification is no longer self-sufficient: the epoch is read. That is one
user lookup per request, and it is the same lookup M13's entitlement check needs
anyway, so the cost is one query rather than two. `event.locals` ends up
carrying the user, not a boolean.

### What remains before accounts can open to strangers

Everything that could be built without a second real account now exists.
What is left is not a feature:

- **The acceptance pass itself** — two provisioned family accounts, practising
  the same evening, somebody actually looking to confirm neither can see the
  other's anything. Nobody has done this yet, because until this milestone
  there was only ever one real account to test it with.
- **Public self-registration**, which this milestone never attempted. Every
  account still exists because the operator ran `npm run account:create`.
  Opening that up is M13's problem as much as this one's — a sign-up form in
  front of nothing to pay for is a spam magnet, not a business.
- **The non-code half of M13** — a registered business, VAT, terms, a backup
  restore that has actually been run once. None of it is touched here.

### Done when

- [ ] Two provisioned family accounts practise the same rung on the same evening
      and an acceptance pass confirms neither can see the other's cards, charts,
      runs, badges or colours.
- [x] Signing out everywhere kills the cookie on the other machine by epoch.
- [x] Deleting an account leaves no row behind, proven by an integration test.
- [x] Sign-in/reset rate limits, reset email, export and deletion UI exist.
- [x] `npm run verify` passes for the family-beta slice.

---

## M13 — The subscription

**Money in, entitlement out.** One table, one accessor, and as little billing
code in this repo as can be managed.

### A seam that does not care which provider sits behind it

`provider` is a column and `entitled(userId)` is a single function. That is
deliberate: which company processes payment is a commercial decision, not an
architectural one, and the two should not have to move together. The
reasoning behind whichever provider is chosen — cost, settlement, the tax
mechanics of selling across borders — is tracked outside this repository,
because it changes on a timeline this file should not.

What the seam actually has to satisfy is narrower than "pick the cheapest
option": the provider needs to host its own subscribe, change and cancel
pages, so none of that UI has to be built and maintained here, and it needs
webhook retry behaviour this design does not quietly depend on being
generous — see _Webhooks are not allowed to be the only source of truth_,
below.

### Schema

```
subscriptions
  id                    uuid pk
  user_id               uuid not null -> users on delete cascade
  provider              text not null      -- e.g. a provider's identifier
  customer_ref          text not null      -- their customer id
  subscription_ref      text not null unique
  status                text not null      -- their vocabulary, untranslated
  current_period_end    timestamptz not null
  cancel_at_period_end  boolean not null default false
  checked_at            timestamptz not null  -- when this last agreed with them
  created_at            timestamptz not null
  updated_at            timestamptz not null
```

`status` keeps the provider's own word rather than a local enum. Translating
somebody else's state machine into your own means owning the translation forever
and being wrong about it during exactly the hours when the two disagree. It is
also what makes `provider` more than decoration: a second vocabulary can arrive
without the first one being rewritten.

```
billing_events
  id           text pk           -- their event id: the idempotency key
  type         text not null
  received_at  timestamptz not null
  payload      jsonb not null
```

Webhooks arrive more than once by design. Making their event id the primary key
turns a replay into `on conflict do nothing`, which is the same trick the run
flush already uses for the same reason.

### Webhooks are not allowed to be the only source of truth

This is the one place the provider choice reaches into the design, and it is
why the seam above cannot be indifferent to every property of a provider:
retry windows on a failed webhook vary a great deal, and some allow as little
as half an hour of tolerance for the endpoint being unreachable — less than
one bad deploy.

So `checked_at` exists and the rule is: **a subscription row older than a day
is not trusted, it is re-read from the provider.** Webhooks become an
optimisation that keeps the row fresh, rather than the only mechanism that
can ever make it true, and a missed event costs a lazy re-read instead of a
subscriber silently losing access. This would be worth doing on any provider.
On one with a narrow retry window it is not optional.

### The entitlement

One function — `entitled(userId)` — read once in `hooks.server.ts`, beside the
user lookup the cookie already needs. Everything else asks it and nothing else
computes it. That is `currentUserId()`'s discipline applied to the second thing
worth having exactly one answer to, and it is where the staleness check above
lives, so nothing else has to remember it.

Active, trialing and past-due all pass. Past-due passes deliberately: a
failed renewal should not lock somebody out of their own practice history
while it gets sorted out.

### What lapsing does, and does not do

**Read-only. Never locked out, never deleted.** Signing in keeps working. The
profile, the record, and every chart you typed in stay readable and
exportable. Starting a session and saving a run stop.

An app that has never once told anyone off does not open its commercial career
by holding a year of practice history hostage over a single missed renewal.

### The free tier is the source code

It is AGPL, self-hostable and documented, so the hosted instance can be paid-only
without taking anything from anyone: the free version is the one you run
yourself, and the fee buys somebody else running it. That is an honest offer and
it is the only one that does not require inventing a crippled tier.

A trial exists so the inside can be seen before paying. Fourteen days, no
free-of-commitment option — a trial with no commitment needs an abuse story,
and nobody wants to write one for a product priced this low.

### The licence asks for one link

Section 13 of the AGPL points both
ways: a hosted service running a **modified** version must prominently offer its
users that version's source. The hosted instance intends to run the same code as
the repository, which satisfies it — but "intends to" is not a mechanism, and
the obligation is on whoever is running it on the day.

So the app shell gains a source link, in the settings menu beside the profile.
One anchor, permanently correct, and the thing that keeps the promise honest if
a hotfix ever ships from a branch. It does not exist today because there is no
hosted service and no second user; it ships with this milestone.

### Two plans, and the prices are not in this file

There is a monthly plan and a yearly one. The yearly is the one to default to,
and the reason is structural rather than promotional: a fixed cost applies
per billing cycle regardless of amount, and at a few euros a month that fixed
cost is a large share of the take. Billing once a year pays it once instead
of twelve times and cannot churn mid-year.

That is everything the code needs to know. **The actual figures, the market they
were chosen against and the arithmetic behind them are commercial and live
outside this repository**, because a public roadmap is a strange place to
negotiate with yourself about what to charge. What belongs here is that there
are exactly two plans, that they differ only in billing period, and that neither
unlocks a feature the other does not.

### The part that is not code, and blocks launch anyway

None of this is a milestone, all of it is required, and it is written down here
because it is the half most likely to be discovered late:

- **The non-code prerequisites of accepting payment at all** — the kind of
  entity that can do it, and what tax follows from doing it across borders.
  Commercial and legal detail, tracked outside this repository the same way
  the pricing figures are; this line exists so the next reader knows it was
  considered rather than missed.
- **Terms and a privacy policy**, because you become the controller of other
  people's data the moment the second account exists. Export and deletion are
  built in M12 precisely so this is a page of text rather than a panic.
- **Backups with a restore that has actually been run once.** Somebody else's
  practice history is now in there.

### Done when

- A subscriber signs up, pays, practises, changes plan, cancels and comes back,
  with no billing interface in this repository.
- A webhook replayed by hand changes nothing the second time.
- A lapsed account can still read and export everything it ever recorded.

---

## What the readiness gate left open

A mission is set only on a tune whose chord shapes have been met and whose ways
out of the key have been travelled — `curriculum/vocabulary.ts`, with the
reasoning in `DECISIONS.md`. Five things were recorded here when it shipped.
Three have since been dealt with and are written up there; two are still open,
and one of them cannot be closed from a keyboard.

### The curriculum above the early rungs is unproven by playing

The tests prove the gate is _consistent_ and `walk.test.ts` proves the climb has
no cliff in it. Neither proves each step **feels** like one step, and only
playing through the ladder can.

The failure to watch for is a tune arriving that is one shape too big. When it
happens the diagnosis is one of two things and the songbook's own _wants_ line
says which: a fold in `shapeOf` being too generous — a sixth chord counted as its
triad, a fully-diminished seventh counted as the vii° — or a rung being credited
with more than it teaches. Both are one-line changes with a test beside them;
what is not cheap is noticing, so the thing to keep is a note of which tune and
which chord.

### Two shapes are still taught by nothing

`sus-resolution` and `line-cliche` were added to the library and between them
closed the suspended chord and the minor-major seventh. What remains unteachable
is the **augmented triad**, and the `unknown` shape a numeral this app cannot
parse takes. A chart of your own using either is never _set_ as a mission,
though it stays in the songbook and stays playable.

Two honest answers, pulling opposite ways, and no evidence yet to choose between
them:

- **Teach it.** One more progression carrying the augmented triad — `I – I+ – IV`
  is the obvious one and is real material. Cost: the library grows for a case
  almost nobody hits.
- **Let a chart of your own opt out.** You typed it in, so you know what is in
  it. Cost: the gate stops meaning one thing, and _yours_ becomes a hole in a
  rule whose whole value is having no holes.

The deciding evidence is whether anybody writes one down, which the record will
show.

### Two charts want a crossing nothing teaches

M17's fourth pass gave the gate a third axis — `crossings`, in
`curriculum/vocabulary.ts` — so a tune that genuinely modulates is judged on
having _travelled to a key_ rather than misfiled as a fistful of `chromatic`
chords. The four near relations it added are taught from the first morning of
an account; a fifth answer, `other`, names everything further out and is taught
by nothing, on purpose — see `DECISIONS.md`.

Walking the full songbook against full mastery found two built-in charts that
land there: `bird-blues` and `indiana`. Both are, by their own notes, unbroken
chains of secondary ii–Vs, and each resolves at least once onto a chord too far
from home to be a named relation. They are pinned in `walk.test.ts` and
`vocabulary.test.ts` rather than hidden — both charts stay in the songbook and
stay playable by choice, and neither is ever set as an automatic mission until
one of two things happens:

- **A far-crossing exercise gets built.** The same shape as `key_hear`, asking
  about a modulation the near four do not cover — real additional scope, not a
  tweak.
- **`other` stops gating readiness.** Cheaper, and a real loss: the whole point
  of this axis was refusing to wave a distant modulation through on the
  strength of an unrelated `chromatic` device. Loosening it for these two loosens
  it for every tune that ever lands there.

The deciding evidence is the same shape as the augmented triad's, above: whether
either chart is missed enough that somebody asks.

### A note on stored verdicts

`session_blocks.result_json` holds verdicts computed under the old chorus rule,
where a loop could add up to a chorus. They are frozen JSON and are not
recomputed, so an old verdict and a fresh evaluation of the same rows can
disagree. Nothing reads them expecting to agree; this is written down so that
whoever first notices does not go looking for a bug.

---

## What this changes about the parked milestones

### M6 — partly unparked

The reason recorded for parking M6 was that the vault and the blind-spot report
"could work sooner, but not without the capture habit that the transfer piece
was supposed to justify". That is now out of date. Play along judges every chord
occurrence against the sounding chord, and M9 writes those judgements down —
which is the capture habit, arriving from a different direction and without a
single recorded take.

So it splits:

- **The blind-spot report** is unblocked, and the rows it needs are being
  written. It is a `GROUP BY` over `chord_attempts`, and the profile's "where
  the time went" panel is its first draft: same two groupings, reported as
  counts and accuracy rather than as a finding. What is left is the part that
  says something — noticing that a quality is landing well everywhere except in
  three keys, and saying so without turning it into a telling-off.

  One thing changed under it since this was written. A cold spot steers which
  tune a mission is set on, but it now steers **within what the readiness gate
  has already allowed** rather than across the whole chart list — so a cold
  dominant cannot pull somebody towards a blues before the blues has been
  taught. Anything built on top of the report inherits that ordering: the gate
  decides what is eligible, and the blind spots decide which of the eligible.

- **The vault** (record takes, browse, name, promote to repertoire) stays
  parked. Nothing above produces recorded MIDI, and `midi/smf.ts` still waits.
- **Transfer detection** stays parked, unchanged: its consumer, the mastery
  gate, is still deleted, so it would feed a report and nothing else.

### M8 — smaller than it was, and most of it now exists

Asked directly whether the chart editor was what songwriting mode was about: no.
M11 was for entering a chart that already exists on paper; M8 is for inventing
one that does not. They share a grid and nothing else, which is why M11 built
that grid as a component rather than a page.

That component — `ChartEditor.svelte` over `curriculum/editor.ts` — is now most
of M8. What is left is a blank one, a way to keep what you are writing without
naming it a tune yet, and export. And export has gained a second meaning it did
not have: there is now a record worth taking with you, not just charts.

---

## M17 — Crossings: the curriculum stops being one key at a time

**Status: done.** All four passes landed. Everything below is the whole
argument — the longer write-up it came from is a private working document and
this file does not depend on it. Sources are named inline so the claims can be
checked.

The complaint that started it: the app feels siloed in one scale, and the ladder
implies you must _finish_ a key before meeting the next. That reading is
correct. `nextPosition` increments the rung and only then the key, so a position
is a point on a single walk and `reachedSoFar` is a **prefix** of it. Three
things follow, none of them a bug:

- The second key costs seven steps of the first. The last key's first rung is
  step 78 of 84.
- `cardsForReached` generates only for reached cells, so there is nothing in
  another key to interleave _with_.
- `spreadByKey` — the one interleaving mechanism in the app, which exists
  precisely so eight questions touch eight keys — has one key to spread across
  on rung two. The workout is at its most blocked when the learner is newest.

And a fourth: nothing in the curriculum knows that keys are _related_. `Stage`
carries accidentals, a sentence and a relative minor. The readiness gate's
`Device` axis is about leaving the key for a chord and coming back, which is
colour rather than travel — so a tune that genuinely modulates is filed under
`chromatic`, beside the tritone sub.

### What the evidence supports, and what it does not

Interleaving beats blocking on retention and transfer and loses on acquisition;
that trade is the mechanism rather than a side effect. The music-specific
studies are few and small — Stambaugh's beginning clarinettists show the classic
shape (no difference during practice, a difference at 24 hours), Carter and
Grahn's ten advanced players point the same way with weak inter-rater agreement.
The closest evidence to this particular problem is not about retention at all:
Kornell and Bjork on inductive category learning, where interleaving improves
the ability to classify unseen examples, and Birnbaum et al. showing the active
ingredient is **discrimination** — juxtaposing confusable categories — rather
than spacing.

Telling C from G is a discrimination between two highly confusable categories.

The papers, so the claims can be checked: Stambaugh, _When repetition isn't the
best practice strategy_ (JRME 2011); Carter and Grahn, _Optimizing music
learning_ (Frontiers in Psychology 7:1251, 2016); Mathias and Goldman, _How does
increasing contextual interference in a musical practice session affect
acquisition and retention?_ (JRME 2025) — design only, the results are paywalled
and unread; Kornell and Bjork, _Learning concepts and categories: is spacing the
"enemy of induction"?_ (Psychological Science 2008); Birnbaum, Kornell, Bjork and
Bjork, _Why interleaving enhances inductive learning_ (Memory & Cognition 2013);
Krumhansl and Kessler (Psychological Review 1982) for the key torus; Cuddy and
Thompson (Psychological Research 1992) for the asymmetry of perceived key
movement; Gordon's Music Learning Theory for tonality against keyality.

What the evidence does **not** support is abolishing the ladder. The note at the
top of `ladder.ts` records why it exists, and that judgement stands. M17 is a
ramp, not a flip: the first widening is gated on the same `looksSolid` the path
strip already trusts, and widening never introduces a new _rung_ — only a key
you have already met the idea in.

### Three engines already built, wired to nothing

This is why the milestone is cheap, and it is the part worth knowing before
anyone touches these files:

- `fifthsDistance` in `music/key.ts` carries a doc comment calling it "the
  number the curriculum uses to order modulations by difficulty". The curriculum
  has never called it. `relativeKey` is exported and used nowhere at all.
- `modulationOverlay` in `wheel/overlays.ts` returns, for any two keys, their
  distance, their shared notes and **every pivot chord with its numeral in both
  keys**. Its only caller is its own test file. That return value is exactly the
  payload a pivot exercise needs.
- `detectModulations` in `music/analyse.ts` already finds a key change and walks
  backwards for the pivot — "the chord where the ear has already changed key
  without knowing it yet". It feeds the study panel. The readiness gate has
  never asked it anything.

### Shape of the work

Four passes, each shippable alone, in this order:

1. **`curriculum/crossing.ts`** — a `Relation` type and a near-first ordering,
   pure and consumed by nothing, the way `vocabulary.ts` arrived.
2. **The frontier** — `Position` becomes depth-per-rung plus a key horizon per
   rung. A stored position maps exactly onto the frontier it implies, so the
   migration is clean. The home page's path becomes a map rather than a line.
   _Landed._ Deepening widens every rung above it, so the staircase builds
   itself; one move in, the ear task already spans two keys. See `DECISIONS.md`
   for the two faults only running it found — the migration sitting on the write
   path, and a "wider" that could refuse with legal widenings available.
3. **The crossing exercises** — `key_hear` ("where are we?"), `key_moved` ("what
   changed?"), `pivot_play` ("turn the corner"), and a fifth task kind beside
   ear, function, mission and one new thing. This pass needs a migration:
   `card_direction` is a Postgres enum. Ship `key_hear` on its own first.
   _Landed, all three_, with the `crossing` task kind, migrations `0014` and
   `0015`, and the `crossing:key-centre` skill they share — **which means a
   deploy needs `npm run db:seed` as well as `db:migrate`, or no crossing cards
   are created.** `pivot_play` waits for the `all-sevenths` rung in its key; the
   other two are open from the first morning. See `DECISIONS.md` for the four
   page-level misses, every one of them the same shape: a task kind or a
   direction added to the composer and not to every `kind ===` in the view.
4. **Crossings in the songbook** — `Demand` gains a third axis fed by
   `detectModulations`, so the gate can say _this one goes to the dominant and
   you have practised that_ instead of refusing it for a reason that is not the
   real one. `walk.test.ts` is the check that this has not put a cliff in.
   _Landed._ Shipping it exposed a real double-count: a chord inside a passage
   that had genuinely modulated was still being judged against the tune's
   _original_ key, so a full modulation demanded both the crossing and a stale
   `chromatic`/`secondary` device for the same bars — one true fact, counted
   twice, one of the two counts unteachable. `deviceOf` now takes the _active_
   key a chord is actually in, walking the same modulation boundaries
   `keyChangesIn` found; `walk.test.ts`'s "everything eventually opens" is what
   caught the double-count before it shipped. Two charts, `bird-blues` and
   `indiana`, still land on a relation nothing teaches — see "Two charts want a
   crossing nothing teaches," above, for why that is a real and deliberate gap
   rather than a bug.

### The number to watch, decided in advance

Per-session accuracy **will fall** when one rung starts arriving in three keys.
That is the effect working, and it is the moment somebody reverts the change. The
figure that matters is accuracy on a key's _first-ever_ question — transfer — and
`reviews` already stores every graded answer with its card, key and timestamp, so
this is measurable without building anything new.

### Where it sits

After M12 and M13. It changes what daily practice is, which is M15's kind of
work rather than M12's, and it must not be interleaved with billing.

---

## Recipe stops in the daily workout

`/games/recipes` exists and keeps its own record. The next step is letting a day's
workout call at one of its stops, so the theory a teacher drills before a
lesson lands in the same departure as the playing.

### What is already shaped for it

- **A stop is a pure, seeded function.** `itemsFor(spec)` in
  `src/lib/recipes/round.ts` returns the same items for the same seed, so a
  workout composed in the morning can carry `{ stop, seed }` and serve exactly
  that round when the task opens — the same property the workout's card queues
  rely on.
- **Marking is pure too.** `hear`, `serve`, `resultOf` and `replay` have no
  page in them. A workout task can drive them from the session page's existing
  `onNote` subscription; the recipe page's components (`RecipeCard`,
  `HopBand`, `CircleTrack`) take plain props and can be dropped into a task
  body as they are.
- **The record already answers "what next".** `loadLineRecord` gives each
  stop's rounds and best clean share; the first stop with no rounds is the
  page's own suggestion, and is the obvious default for a workout too.

### Shape of the work

1. A `recipe` task kind beside `sight`, `quality` and the rest, carrying a
   `RoundSpec`. Its goal is the round, not a count of questions.
2. The composer offers it only when the record says a stop is unridden or
   below a clean share — never as padding, and inside the existing task
   ceiling, not on top of it.
3. Finishing the task saves through the same `/api/recipes` path, so the
   recipe page and the workout agree about the record without a second table.

### Not decided

Whether a recipe task replaces a drill slot or the discovery slot, and whether
stops should be scheduled by FSRS at all. The rounds are short and the stops
are few; a "ride it again after a week" rule may be all they need, and nothing
should be wired to the scheduler until that has been watched in use.

---

## Order

**M12 → M13.** M15 and M16 have landed, and M14, M9 and M10 before them, with
M11 before those.

- M16 followed M15 and not the other way round, because its best vehicle is a
  mission and missions did not exist until M15. Its reasoning is in
  `DECISIONS.md` and its status in the README, per the rules at the top of this
  file.
- M15 went first because it was the only item here that changed what daily use
  feels like now, and because it touches the tables M12 will stamp with owners
  — `sessions`, `session_blocks`, `cards` — so M12 migrates the new shape once
  rather than the old shape and then the new one. Its reasoning is in
  `DECISIONS.md` and its status in the README, per the rules at the top of this
  file.

- M14 went first, which was a change. It depended on nothing — no persistence,
  no account, no database — so it was not waiting for M9, and it was the only
  item here that answered a question rather than adding a capability. The order
  that puts a payment page in front of software nobody has been able to try is
  the order that spends three months learning nothing.
- M9 was the foundation and nothing else here could start without it. It is
  also, and this was not its original justification, the thing that makes a paid
  account hold anything: without it the record lives in one browser.
- M10 followed it rather than shipping alongside, because a profile released the
  same week as the log that feeds it is an empty page with headings on it.
  Written to M9's rule, it needs no rewriting when M12 lands.
- M12 before M13, and not negotiably. Billing in front of a shared password sells
  access to a room everybody is already standing in.
- M11 went first of all because it was independent of everything and fixed
  something that hurt every time a tune was typed in.

The non-code work in M13 runs
alongside from the start of M12, because it is the half with other people's
timelines in it.

### The release where the app stops being what it says it is

Four places stopped being true with family accounts, and changed in the same
slice: `SECURITY.md`'s threat model, `.env.example`, the README's opening claim,
and the landing copy in `LandingPage.svelte`. M9 had deliberately left them
alone because the app must not hint at what it cannot do.

The family beta has now made the first edit honestly: the software is
self-hostable, carries separate invite-only accounts, and makes no claim that
public hosting exists. The later replacement can still say **run it yourself,
or let somebody else run it for you** when M13 makes the second half true.

## The writing that has to come out of the interface

Not a milestone, a standing job with a growing list. **The app explains itself in
prose, in the places where it is being used**, and the explanations are good —
they are the reason the confusing behaviour became legible — but a paragraph that
changes under a toggle is a layout that moves when you press something, and a
screen that has to be read before it can be used is a screen that has stopped
being an instrument.

So the rule from here: **the drawing says it, or it goes in the writing.** The
board's calling points now say _which of these are on the leading line_ in track
rather than in a sentence — stops on a piece of track, stops elsewhere standing
off it — and the map says _this run is held at one station_ by receding and
capping the line, rather than by a paragraph underneath. Neither needed words
once the diagram was asked to carry it.

What is needed is somewhere for the words to go. Three surfaces, none of which
exists yet:

- **FAQ.** Short answers to the questions the app actually gets asked.
- **How to use the app.** The one read-through: what a station is, what a line
  is, what a run is made of, what the marks mean.
- **Notes / blog.** `/notes` already exists and is public and static — the
  natural home for the longer arguments, and it already holds three of them.

### Taken out of the interface, and owed a page

Written down here because they were true and useful, and deleting them without a
record would lose the only clear statement of each.

1. **Why a pinned exercise still calls at other keys.** A pin _leads_ the queue
   and does not narrow it — at most half the questions go to what you chose, and
   the rest come from every open cell. So pinning the relative minor, which may
   be open in C and nowhere else, composes a run that starts there and carries
   on into F and G on lines that do call there. This is the single most
   confusing thing the app does and the FAQ's first entry.

2. **What "stay at this station" does.** Every question comes from that station
   and its relative minor. There is no key question on such a run, because that
   exercise is about telling confusable places apart and one place is nothing to
   tell apart. The play-along goes to the same stop, and a minor tune with
   nowhere minor to go is not set at all.

3. **The wheel and the network are two drawings with two jobs.** The wheel on
   Explore is the terrain: twelve keys laid out by the intervals between them,
   with nothing about you in it. The network on Today is what the curriculum has
   built across that terrain. This is why there are not two circles of fifths in
   the app, and it belongs in the how-to rather than as a sentence on each page.

4. **Why the stop list is not the exact queue.** The previews are composed before
   anything is pinned — recomposing them on every press of the map would be a
   round trip for a line of text — so the tasks are the shape of the day and
   their sub-lines name the keys an unpinned run would touch.

### Still in the interface, and candidates for the same move

Listed in rough order of how much room they take and how little they are read:

- Today's _Press a station to depart from that key, a line to lead with that
  idea, or a crossing of the two_ — three gestures, three sentences, above a
  diagram that is already the argument for pressing it.
- The station panel's _the run above is already composed, so this changes
  nothing in it_ — a true and rarely needed answer about a rare press.
- The board's _the map is pinned to …, the run above was composed already_ —
  same shape, same rarity.
- The workout's _open next_ paragraph, which explains what going deeper means
  every time it offers it.
- The _play-along next_ paragraph on the board, which is a curriculum
  explanation standing in a departure board.

The map's own legend is **not** on this list. A legend is part of a diagram, not
prose about one, and a reader who needs it needs it where the diagram is.

### Done when

The three surfaces exist and are linked from somewhere obvious; the four
paragraphs above have a home; and Today, the workout and the profile carry no
paragraph whose job is to explain a mark that is already on the screen.

---

## Decisions still open

One question, flagged here rather than settled by whoever happens to be
typing:

1. **Retention of `chord_attempts`** — the recommendation is to keep everything
   forever, at a few thousand rows an hour, because it cannot be reconstructed.
   The table exists now and is filling, so this is a live question rather than a
   hypothetical one; nothing prunes it and nothing should until somebody decides
   it should.

**Settled since the last revision, by the hosting requirement rather than by
argument:**

- Passwords, not magic links. The invite-only beta exercises the credential and
  revocation model without making email delivery the only way into the app.
- `chordClusterWindowMs` and `midiLatencyOffsetMs` are the player's. So is
  everything else in the singleton, because hosting deletes the shared room.
- The seeded skill graph is shared, being a definition; the cards generated from
  it are per-player, being data.
- Charts you typed in are private to you.

**Settled earlier:** slash chords carry their bass note. Arabic after the slash
is a degree of the key, Roman stays an applied dominant, and the walking bass
plays what the chart names. Reasoning in `DECISIONS.md`.
