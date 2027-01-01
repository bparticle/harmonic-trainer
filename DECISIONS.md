# Decisions

Every non-obvious choice, with the reasoning. Newest milestone last.

---

## M0 — foundation

### The CONFIG block changed before any code was written

The brief specified SQLite via `better-sqlite3`, a single Docker container on a
Synology NAS behind Cloudflare, and no auth. On review that became: **Neon
Postgres, deployed to Vercel, with a password gate.** The change came from the
answers to the section 0 questions, not from a preference of mine.

Consequences that follow, and that override the brief where they conflict:

- **§2 "fully offline at runtime, everything self-hosted" is no longer literally
  true.** A hosted database on a PaaS is neither. The intent — _practice must
  never be blocked by the network_ — is preserved by going local-first instead
  (see below).
- **§16 lists "accounts, login, or a cloud backend" as anti-goals.** The cloud
  backend was chosen deliberately. Login follows from it: a public URL with no
  auth means the practice vault is readable by anyone who finds the hostname.
  The mitigation is kept as small as possible (see _Auth_).
- **Docker is no longer a deployment artifact.** `docker-compose.yml` survives
  only to run a local Postgres for development and tests.

### The iPad cannot run this app's core

Safari on iOS and iPadOS has never implemented the Web MIDI API, and Apple's
WebKit team has declined it on fingerprinting grounds with no roadmap. Every iOS
browser is required to use WebKit, so Chrome or Firefox on an iPad do not help.
Safari on **macOS** also lacks it.

Without MIDI, session blocks 2, 3 and 5, the entire vault, naming latency,
auto-grading and transfer detection are all impossible — that is most of the
product, not a degradation.

**Decision:** practice sessions run on the laptop in Chrome, Edge or Firefox.
The iPad is a first-class _Explore_ device — wheel, reports, vault browsing —
and the layouts are built for it, but it is not where you play. Capability is
detected at runtime and the on-screen keyboard fallback stays supported so the
app is never dead, but it is a fallback, not the plan.

### One database driver, not two

Neon's own `neon-http` driver cold-starts faster, and the scaffolder wired it up
by default. It was replaced with plain `node-postgres` against Neon's **pooled**
endpoint.

`neon-http` cannot do interactive transactions. The sync endpoint that drains
the offline outbox has to commit a batch of reviews, session blocks and takes
atomically, or a half-flushed session corrupts the SRS state. Roughly 50ms of
extra cold start buys real transactions, one driver in dev and prod, and one
code path to maintain. For a single-user app whose network is already off the
critical path, that is not a close call.

PgBouncer on the pooled endpoint handles connection limits, so each serverless
instance keeps a pool of exactly one.

### Local-first, with client-generated UUID primary keys

_Decided now, implemented from M3 when there is session data worth syncing._

The session runs out of IndexedDB and flushes to Postgres as an append-only
outbox. A dropped tunnel, a closed laptop lid or a Neon cold start must never
stall a block or lose a take.

This is why every primary key in `schema.ts` is a client-generated UUID rather
than a serial: rows have to be creatable offline and merge idempotently on
replay. `defaultRandom()` is only a convenience for server-side seeds.

### Enums only where an algorithm fixes the vocabulary

`card_direction`, `srs_state_kind` and `review_rating` are real Postgres enums —
they are defined by the SRS design and will not churn. Everything else that
looks enum-ish (`block_type`, `fact_type`, `category`, `style`) is `text`
narrowed by a TypeScript union. Full type safety in code, no `ALTER TYPE`
migration every time a new fact type is worth tracking.

### `skills.prereq_ids_json` holds skill _codes_, not UUIDs

The curriculum is seeded and reseeded. Codes (`L4`, `L7`) survive a reseed and
are readable in a `psql` session; UUIDs do neither.

### `analysis_facts` is narrow and long

One row per observation rather than a wide table of columns. The blind-spot
report is then a `GROUP BY` instead of a schema migration every time a new
dimension turns out to be worth tracking. Storage is irrelevant at this scale.

### Raw MIDI is stored alongside the analysis, not instead of it

`takes.midi_blob` is `bytea` and kept forever. The analysis engine will get
better; old takes should benefit retroactively. A five-minute take is tens of
kilobytes, so there is no reason to reach for object storage.

### Colour: OKLCH, seven anchors, five derived

The palette is authored in OKLCH rather than hex because §4.1 requires a colour
_editor_ — dragging lightness must not shift hue, and dragging hue must not
shift perceived lightness. In sRGB hex that is guesswork.

Only the seven diatonic anchors are authored. The five chromatics are
interpolated to the midpoint between their neighbours, in code, because that is
the rule the physical wheel was painted by. Editing "green" then drags F♯ along
coherently.

**Gamut clamping is not optional.** Interpolating two in-gamut colours does not
give an in-gamut colour: F♯, midway between green and blue, lands on a cyan sRGB
cannot reach at that lightness. Chroma is reduced until it fits, holding
lightness and hue exactly, so the swatch still reads as "between F and G".
Letting the browser clip instead would shift both lightness and hue silently.

A subtlety worth keeping: the clamp **floors** the chroma to 4 decimal places
rather than rounding it. Rounding up put F♯ straight back out of gamut, and the
test caught it.

### Ink candidates are near-black and near-white

The mid-lightness swatches — A♯ especially, at L 0.59 — sit where neither a soft
dark nor a soft light ink clears 4.5:1. The candidates had to be pushed to
L 0.10 and L 0.99. Both keep a trace of the ground's hue rather than being pure
`#000`/`#fff`, which reads as cheap. Every one of the twelve now clears 4.6:1.

### Ground and ink values exist twice, guarded by a test

Tailwind 4 generates utilities at build time and cannot read values out of
TypeScript, so the ground and ink literals appear in both `palette.ts` and
`layout.css`. `tokens.test.ts` reads the CSS file and fails if they drift. The
twelve pitch colours are deliberately _not_ in CSS at all — they are
database-owned and injected at runtime, which is what makes the colour editor
possible.

### Palette is server-rendered into the document head

A flash of default palette would be especially wrong in an app whose premise is
that colour means pitch, so the twelve custom properties are injected during SSR
rather than applied after hydration.

### Type

Space Grotesk (variable) for chord symbols at size; IBM Plex Mono for degree
numbers and Roman numerals. Both self-hosted via Fontsource — no external
request at runtime, and they are precached by the service worker.

Chord symbols need `∆ ø ° ♭ ♯` and superscripts, and most display faces lack the
musical glyphs. **From M2, accidentals will be composed as SVG paths inside a
`ChordSymbol` component** rather than relying on font coverage, so the
typography is exact regardless of the face chosen.

### Auth: one password, one signed cookie

No users table, no sessions table, no registration, no email. HMAC-SHA256 over
the issue timestamp, `httpOnly`, `secure` in production, 90-day expiry —
re-entering a password mid-practice is hostile. Password comparison is
constant-time and pads to equal length so timing does not leak length either.
`secure` is relaxed on `http://localhost` only.

### PWA icon is SVG only

One `icon.svg` at `sizes="any"`, used for both `any` and `maskable` purposes. It
scales perfectly, costs nothing to ship, and needs no binary asset in the repo.
Its hex values are the sRGB rendering of the default OKLCH palette — the one
place the colours are necessarily duplicated, since an icon cannot read the
database.

### `npm audit` findings are knowingly unfixed

Two transitive advisories, both dev-tooling only:

- `cookie <0.7.0` via `@sveltejs/kit` — the offered fix downgrades SvelteKit to
  `0.0.30`.
- `esbuild <=0.24.2` via `drizzle-kit`'s loader — the offered fix downgrades
  `drizzle-kit` to `0.18`.

Neither is on the runtime request path, and both "fixes" would destroy the
toolchain. Revisit when the upstream packages bump their own dependencies.

### SRS: FSRS, via `ts-fsrs`

Chosen over SM-2. The schema is already FSRS-shaped (`stability`, `difficulty`,
`state`), and with four directions across twelve keys the card count runs to
thousands, where scheduling efficiency actually pays.

The library (`ts-fsrs`, MIT) is preferred over a hand-rolled implementation
because FSRS has subtle edge cases — same-day reviews, fuzz, retrievability at
zero elapsed time — where a hand-rolled version is _silently_ wrong. A scheduler
that is quietly mis-scheduling is the worst possible failure mode here, because
nothing about the UI would reveal it. Wired up in M4.

### Verification gap in M0 (closed in M1 — see below)

The rendered page was verified programmatically — DOM contents, computed styles,
resolved custom properties, loaded font families, live values read back from
Neon — but **not** inspected visually, because the browser pane could not
composite a screenshot in the build environment. Visual review of the M0 page is
outstanding.

---

## M1 — music core

### Intervals carry diatonic steps, not just semitones

An interval is `{ steps, semitones }`. Semitones alone cannot distinguish an
augmented fifth from a minor sixth, and transposing by one gives a different
letter than transposing by the other. Every spelling guarantee in the app rests
on this pairing: the letter comes from the step count, and the accidental is
then whatever it must be to land on the right semitone. That is why G♭ + P4
gives C♭ rather than B.

### Scales are stacked, not looked up

No table of key signatures. A scale is the mode's interval pattern transposed
from the tonic, which makes G♭ major produce its C♭ and B major its A♯ for free,
and makes every mode in every key work by the same code path. Key signature is
_derived_ by summing the alterations in the scale, which means it also works for
modal keys, where a lookup table would have needed a second table.

### The tritone above the tonic is the raised fourth

The one chromatic note that does not follow the key's accidental direction. In
C — a flat-spelling key by the jazz convention adopted here — pitch class 6 is
F♯, not G♭, because it functions as a leading tone up to the fifth. Without this
rule the recogniser emitted `Gbdim7` where every chart in the world says
`F#dim7`. The same rule gives A as the ♯4 of E♭.

### Diminished triads live inside `min7b5`

The brief's quality list has `min7b5` and `dim7` but no plain diminished triad,
so a diminished triad is `min7b5` with no seventh extension. `formatChord`
renders that as `dim` / `°` and the half-diminished seventh as `m7b5` / `ø7`.
The alternative — adding a quality the brief did not ask for — seemed worse than
one small piece of encoding.

### Chord symbols are parsed quality-first

`parseChord` reads the quality token _before_ stripping alterations. The `b5` in
`m7b5` belongs to the quality, and stripping alterations first silently turned
half-diminished chords into minor sevenths with a flat five — a different chord
with a different function, and a bug that would have been invisible until some
minor ii–V got analysed wrongly weeks later. The `sus` token is matched anywhere
in the symbol rather than anchored, because `G7sus4` writes its extension first.

### Rootless voicings need order-preserving stacking

Form A is 3–5–7–9 and form B is 7–9–3–5. Placing each note at the lowest octave
above the previous one is what keeps them different; sorting the result by pitch
collapses form B into form A, which is the one thing those two shapes must never
do. Dominants swap the fifth for the thirteenth, since the fifth of a dominant is
the note nobody misses.

### Recognition is ranked by an explicit idiom prior

Every chord template carries a `prior` — how often that chord actually turns up
in this music. It is the mechanism behind the brief's own example: E–G–B♭–D fits
`Em7♭5` exactly, with the root in the bass, and still loses to a rootless `C9`,
because rootless dominants are everywhere and root-position half-diminished
chords are not. Combined with a bonus for the specific shapes that are idiomatic
_without_ their root, this reproduces the required ranking without a special
case, and generalises: B–D–F–A in C reads as `G9` before `Bm7♭5` for the same
reason.

The weights live in one `W` object at the top of `recognise.ts`. They are tuned
against the golden fixtures and are the first thing to adjust if the rankings
ever feel wrong in practice.

### Diminished sevenths report all four of their dominants

A dim7 is symmetric, so it is the rootless ♭9 of four different dominants.
Recognition returns the literal `F#dim7` first and then `D7b9 > F7b9 > Ab7b9 >
B7b9`. That list is not noise — it is the fact the wheel is supposed to make
visible, arriving for free from the same scoring.

### Inversion is not a slash chord

A first-inversion Cmaj7 is `Cmaj7` with `inversion: 1`, not `Cmaj7/E`. The
`bass` field is reserved for a bass note that genuinely is not a chord tone.
This keeps the abstract chord and the voicing separate in the output exactly as
they are separate in the model.

### Modulation needs a complete ii–V–I

A bare V–I is not enough evidence: E7–Am7 in C is `V7/vi` doing its job, not a
move to A minor. Detection therefore requires a full ii–V–I landing outside the
current key, and additionally requires that the three chords are not all already
diatonic at home.

The pivot is then found by walking _backwards_ for the last chord diatonic in
both keys — the point where the ear changed key without noticing, and the cell
the two key-shapes share on the wheel.

### Some modulations honestly have no pivot

C to A is three steps on the circle and the two scales share only four notes, so
there is no common diatonic chord to pivot on; C to G♭ shares less still. Rather
than invent a pivot, `analyse` reports the key change with no `pivot` field, and
the fixtures assert that absence. It is a real musical fact and a better lesson
than a fabricated hinge — keys that far apart have to be reached directly or via
a dominant.

### Backdoor is checked before tritone substitution

B♭7 in C sits a semitone above the diatomic A, so a naive tritone-sub test claims
it as the substitute for `V7/vi`. Its actual job is approaching the tonic from
below. Order matters here and the fixtures pin it.

### Two golden fixtures were wrong, not the code

Worth recording because the instinct is always to "fix" the implementation.
`E♭`→`B` is four steps on the circle, not six — the short way round is
E♭→A♭→D♭→F♯→B. And A is the ♯4 of E♭, not the ♯6, since E→A is three letter-steps
across six semitones. Both were verified by hand before the fixtures were
changed.

### Coverage

263 golden fixtures across 19 categories, driving 370 tests. Includes all 15
major and 14 minor scale spellings, 22 modal spellings, the diatonic sevenths of
25 keys, ii–V–I in all 12 major and all 12 minor keys with guide-tone motion
verified in every one, every inversion of every diatonic seventh in C, and pivot
modulations at 1, 2, 3 and 6 steps on the circle of fifths.

---

## M2 — the harmonic wheel

### The brief's two geometric claims are true, and now enforced

Ring _n_ at angular position θ holds circle-of-fifths index `θ − n·offset·direction`.
With five rings and an offset of three that means moving inward one ring is a
minor third, so a radial spoke spells a diminished seventh and the fifth ring
duplicates the first. Both are asserted in `geometry.test.ts` for all twelve
positions, and both are surfaced on the calibration screen as plain statements
("a radial spoke: a diminished seventh", "ring 5 duplicates ring 1") rather than
left as trivia.

Reversing `offsetDirection` stacks the same chord downward instead of up —
C–E♭–G♭–A becomes C–A–F♯–E♭ — so what a spoke spells depends only on how many
distinct rings there are, which is `12 / gcd(12, offset)`.

### Shapes are relative cell offsets, which is why rotation transposes

A shape is computed once from an interval set as offsets from a root at
(ring 0, position 0), then placed. Every pitch class appears once per ring, so
each note has four candidate cells and the closest one is chosen. Because the
result depends only on the intervals, Cmaj7 and F♯maj7 produce byte-identical
shapes and transposing is literally rotating. A test asserts that across six
keys.

### Rotation is modelled as a physical object

Drag owns the angle outright; release hands over to momentum, friction, and then
a damped spring into the nearest of twelve detents. Split out of the component
into `rotation.svelte.ts` so the physics is testable without a DOM — which
immediately caught that `isAtRest` was treating "momentarily still between two
detents" as settled.

`prefers-reduced-motion` skips coasting and springing entirely and snaps
straight to the detent.

### Musical glyphs are drawn, not typed

`♭ ♯ ∆ ø °` are missing from most display faces, and a fallback box at 14rem is
not a subtle failure. `Glyph.svelte` draws each one as a stroked path in a
100-unit em box with the baseline at the bottom edge, so `size` behaves like a
font size and they sit on the baseline with the type. This was promised in M0
and is now delivered.

`ChordSymbol.svelte` composes those with raised, smaller extensions. Because the
symbol is partly vectors, it is hidden from assistive technology and a spoken
form supplied alongside — "E flat minor 7" — rather than left as unreadable
punctuation. There is no ARIA role for "a word made of vectors", so `role="text"`
was wrong and a visually-hidden sibling is right.

### Voice-leading distance is exact, not approximate

Minimal total semitone movement over every way of pairing two chords' notes,
brute-forced. Chords are never more than six or seven notes, so the factorial is
irrelevant and an exact answer beats a clever heuristic. This is what orders the
neighbours list, and it puts E♭∆ one note and two semitones from Gm7, exactly as
the brief's example requires.

### The wheel component owns no music knowledge

It takes cells, highlights, arcs and lit pitch classes, and draws them. Every
overlay is computed in `overlays.ts` from the music core. The consequence worth
having: the live MIDI overlay in M3 is just a `lit` array — the component needs
no change at all to light up what is being played.

### Settings are patched, not replaced

Calibration and the colour editor each `POST` only the field they own, so
neither can undo the other by saving a stale copy of the whole object. Both
inputs are validated server-side: an out-of-gamut colour or a zero-ring wheel
would not crash anything, it would quietly render wrong, which is worse.

### The colour editor clamps as you drag

Pushing chroma past what sRGB can hold at a given lightness silently clamps to
the maximum that fits, holding lightness and hue. Verified in the browser:
asking for chroma 0.32 at L 0.55, H 27 yields 0.226 and stays in gamut. The
contrast readout is live because a colour that has drifted out of legibility is
not obvious by eye until it is on a music stand across the room.

### Three test expectations were wrong again, not the code

Recorded because the pattern keeps repeating. C∆7 and Dm7 share only one note,
so three differ, not two. JavaScript's default `.sort()` is lexicographic, so
`[10, 2, 7]` needs a numeric comparator. And a ii–V–I walks _anticlockwise_
round the circle — D to G is −1 fifth, not +1.

---

## M3 — MIDI layer

### Settling a gesture is a timing question, not a rendering one

The flush loop originally ran on `requestAnimationFrame`, which was wrong and
was caught by testing in a browser pane that was not compositing: rAF is paused
or throttled whenever the tab is not painting, so chord detection silently
stopped. Playing into an app that has quietly stopped listening is the worst
failure this thing could have — worse than a crash, because nothing tells you.

It now runs on `setInterval`. Background tabs still throttle timers, but they
throttle rather than pause, and the events themselves accumulate correctly
either way.

### The on-screen keyboard is the same pipeline, not a lesser one

`MidiSession.push()` is the single entry point, and the on-screen keyboard calls
it with the same note-on and note-off events the hardware sends. Nothing
downstream — clustering, recognition, recording, scoring — can tell which one is
playing. That is what makes the no-MIDI mode a genuine fallback rather than a
second, worse implementation that rots.

### `unsupported` is a first-class state with a real explanation

Web MIDI does not exist in Safari on any platform, and every iOS browser is
Safari underneath. The UI says so in words, names the browsers that do work, and
carries on with the keyboard. An error toast would have been a lie about whose
fault it is.

### Zero-velocity note-on means note-off

Plenty of hardware, including some Arturia firmware, releases notes that way
rather than sending 0x80. Handled in the reducer so nothing above it has to
know.

### The sustain pedal does two jobs, and they do not conflict

Held down, it keeps released notes sounding, so the clusterer reports what is
actually ringing rather than what is under a finger. Pressed, it also advances
the interface — the brief's "navigation when hands are busy". Both are driven
from the same CC64 messages, with a half-pedal threshold at 64.

### Takes are stored as real Standard MIDI Files

Format 0, one track, tempo written in, times as wall-clock milliseconds
converted to ticks. Not a bespoke JSON blob, because the brief wants takes kept
forever and re-analysed when the engine improves — and because a standard file
opens in any DAW, which matters the day this app is not the only thing that
should be able to read your own playing. Verified end to end: a recorded take
round-trips through the encoder, survives the database as `bytea`, and comes
back with an intact `MThd`/`MTrk` structure.

The API decodes every uploaded take before storing it, purely to refuse anything
unreadable. A take that cannot be parsed is worse than no take, because it looks
like data until the day it is needed.

### "Guess before reveal" is self-reported, because it has to be

The app cannot know what you thought. So the chord is detected, held as a `?`
for the reveal delay, and you hit the pedal or the spacebar to claim you had it.
That claim is the honest measurement available, and the latency from detection
to claim is the number worth tracking.

### `Omit` on a union loses the union

`Omit<MidiEvent, 'time'>` collapses to the keys all three variants share,
quietly dropping `note` and `down`. A distributive version is needed. Caught by
`svelte-check`, not by the tests, which is a reminder that the type check earns
its place in the loop.

### The wheel's labels are painted on

Found by playing into it: rotating from C to G♭ silently rewrote F♯ as G♭ across
every cell, because labels were being spelled against the current key. On a
physical wheel the labels are paint. Turning it does not relabel anything, and
neither should this.

`wheelNoteName` spells from distance along the circle of fifths instead — up to
six fifths clockwise takes sharps, past that it is shorter to come back
anticlockwise with flats. That yields the conventional set (C D♭ D E♭ E F F♯ G
A♭ A B♭ B) and never changes.

Key-aware spelling still governs everything else, and must: in G♭ a chord reads
G♭∆, and the fourth degree is C♭ even though the wheel cell it sits on says B.
Two different jobs, now two different functions.

A side effect worth keeping: the wheel component no longer imports anything from
the music core at all. It takes cells, colours and shapes, and draws them.

### Rotating has to change something you can see

Turning the wheel only relabelled a corner of the screen, which read as nothing
happening. The current key's seven notes are now drawn as a shape on the wheel,
so the block visibly swings round to sit under the index mark — which is how you
read a key off the real object.

What rotation does _not_ do is transpose what you are playing, and that is
correct: your hands are on the same three keys, so it is still Bm. The shape
tracks the notes.

### A bare 3–5–7 is a triad, not a rootless voicing

Found by playing A–D–F and being told it was B♭∆. It is, technically: D, F and A
are the 3rd, 5th and 7th of B♭ major seventh. But **every** minor triad is the
rootless 3–5–7 of a major seventh a major third below it — Dm is B♭∆, Em is C∆,
Am is F∆ — so the rootless bonus was firing on every minor triad anyone played
and naming a note that was not there.

The idiom shapes now all carry a ninth or a thirteenth. An extension is the
evidence that the chord is genuinely bigger than what is under the hand and the
root was dropped deliberately; three notes stacked in thirds are just three
notes stacked in thirds. E–G–B♭–D still reads as a rootless C9, because it has
the ninth.

The relationship is real and still surfaces, several places down the ranking,
which is where it belongs.

### A name that includes a note you did not play has to say so

The rootless reasoning existed, but only in the side panel, while the headline
showed a bare chord symbol. If the answer names a root that was never sounded,
that belongs next to the answer — so the display now carries a one-line caveat
("rootless — no B♭ played", "stacked fourths, named by its shape").

---

## M4 — spaced repetition and the curriculum

### Short-term scheduling is off, so `relearning` never happens

FSRS ships with sub-day learning steps (1 minute, 10 minutes) for cramming
something in a single sitting. This app practises once a day, so a card due in
ten minutes means nothing to it — within-session repetition is the session
engine's job, not the scheduler's.

Leaving it on also meant persisting a `learning_steps` counter, and getting that
wrong pinned every card at the ten-minute step forever, which is exactly the
class of silent bug the library was chosen to avoid — reintroduced in my own
translation layer. Turning the feature off removed the counter and the bug
together.

Consequence worth recording: with no relearning steps, a lapse keeps the card in
`review` with a collapsed interval rather than moving it to `relearning`. The
enum value exists in the schema and will never occur.

Fuzz is off too, for a different reason: it exists to stop thousand-card decks
bunching reviews onto one day, which is not a problem here, and turning it off
makes intervals deterministic so the tests can assert real numbers.

### Direction weighting is selection, not scheduling

Play-to-name is the weakest link and the brief asks for it to be weighted up.
That weight is applied when _choosing_ which due card to ask, never to the
intervals themselves. Distorting FSRS's output would corrupt its model of your
memory; changing which card gets picked from the due pile does not.

Cold keys get a similar nudge, bounded so that a badly overdue card in a
comfortable key still beats a barely-due one in a neglected key.

### Grades come from latency, not self-report

Correctness comes from the pitch classes played. The grade then comes from how
long it took — under 1.5s is `easy`, under 4s is `good`, slower is `hard`.
Latency is the measurement the brief cares about, and it is more honest than a
self-rating nobody gives accurately under time pressure. The block 6 self-rating
still refines it.

### Cards carry a stable identity so re-seeding does not erase history

A card's identity is a deterministic string built from skill, key, item and
direction. Re-running the seed matches existing rows instead of inserting
duplicates and orphaning their reviews. That matters because the curriculum will
be edited, and edits should not cost you your history.

### Directions are omitted where the question has no answer

A scale has no single chord shape to read off the wheel and name; an inversion
drill is about where the hands go, not about naming anything. Generating cards
nobody can answer would quietly poison the accuracy statistics that the mastery
gate depends on. 3024 cards across the curriculum, unevenly split across the
four directions for exactly this reason.

### Mastery gates on transfer, not just accuracy

Three conditions: at least twelve reviews, 85% accuracy, and _at least one
unprompted appearance in free play_. The third is the one that matters — a thing
is not learned because it was answered correctly twelve times in a drill, it is
learned when it turns up in playing nobody asked for. The brief calls that the
app's real scoreboard, so it belongs in the gate rather than in a report.

### Seeding: batched, and honest about the learner

Row-at-a-time inserts against Neon meant one network round trip per row, and
3024 cards took over twenty minutes. Chunks of 500 brought a full reset with
four weeks of history down to 23 seconds.

The simulated history is deliberately uneven — C, F, G and B♭ practised hard,
the far side of the wheel barely touched, minor keys not at all — because a
blind-spot report over uniform data looks like it works when it does not.

A first attempt at the rating distribution banded the roll so that a strong key
could never miss, and every warm key came out at a suspicious 100%. Ability is
now the cutoff for `again` directly, so the seeded accuracies land where they
were meant to: 85–87% warm, 64% lukewarm, 37–52% cold, with latency tracking the
same split.

### An alteration has to be audible

Playing B♭–C–E offered C7, C7♭5 and C7♯5 as three separate readings. All three
fit, because the fifth is missing from all of them — but you cannot hear a
flattened fifth that was never played, and offering all three is inventing
evidence rather than reporting it. A candidate is now rejected outright when the
degree one of its alterations modifies is not among the notes.

### Three notes stacked in thirds is a triad; three notes is not

B♭–C–E contains a major second and a tritone, so it is not a triad however it is
rearranged. As C–E–B♭ it is root, third and seventh: a **shell voicing**, which
is the shape the curriculum teaches at L3.

Reporting that as "fifth not played" was accurate and useless. Recognition now
labels the shape, because "shell voicing" connects what is under the hand to
something learnable and "missing a note" does not.

### Figure and ground on the wheel

Every cell sitting at a readable middle made the wheel busy rather than
informative: eleven saturated competitors mean the seven-note shape has to be
decoded instead of seen. In-key cells now go to 96% and everything else drops to
9%, so a scale reads as one object at a glance.

Two exceptions keep that from becoming a rule that hurts. A note actually
sounding is never dimmed away, even outside the key — playing something the key
does not contain is precisely when you want to see where it landed. And when no
key is selected there is no figure to separate, so contrast would only make the
wheel look switched off; everything sits at a readable middle instead.

### Degrees on the cells

The wheel now writes `I ii iii IV V vi vii°` under the note names, and chord
tones (`R 3 5 7 9`) in chord mode. The degree is the part that transfers: ii–V–I
is one shape in all twelve keys and Dm7–G7–C is not, so the numeral is what is
worth memorising and the letter is not.

On the circle of fifths a diatonic scale is seven contiguous positions, so with
the dimming in place the key now reads as a single solid block of numbered
cells — which is the visual map the wheel exists to build.

---

## M5 — the session engine

### Blocks are written as they finish, not at the end

The brief says a session can be abandoned without penalty, and that only means
anything if nothing was being withheld. Each block posts its own results the
moment it completes, so walking away halfway keeps everything up to that point.
Resuming reads the first block with no recorded result.

### A block must not contradict its own instruction

The warm-up says "scale in the right hand, the seven diatonic sevenths
underneath", and the first version handed it any due `see_play` card — so it
opened by telling you to warm up with a ii–V–i. Blocks now name the skills they
draw from, not just the directions.

The same bug had a second half: today's key was chosen from every key present in
the deck, including the minor centres that only exist because the minor ii–V
generates them. That landed on C minor and then promised seven diatonic sevenths
with no key-anchoring material to give. The session key is now chosen only from
keys the warm-up can actually serve.

### Block 4 always has something to teach

Mastery requires a transfer event; transfer detection is M6. Nothing could ever
be mastered, so the curriculum sat on L0 forever, and L0 has no atoms — meaning
the single new idea the whole session is built around was empty every day.

Rather than weaken the gate, atom selection falls back: the current skill is
asked first, and when it has nothing, the lowest-level skill with an unseen atom
is used. Ordering never runs ahead of the graph; it only refuses to run out of
things to say. Transfer counts are read from the real table, which is empty and
honest rather than stubbed to a convenient number.

### `inArray`, not `= any(...)`

Drizzle expands a JS array into a tuple of placeholders, so
`where(sql\`id = any(${ids})\`)`produces`= any(($1, $2, $3))`, which Postgres
rejects. Every 500 the session threw traced back to this. `inArray` is the
helper that exists for it.

### Reviews and schedules move together or not at all

Recording a batch writes the review rows and advances the FSRS state inside one
transaction. A half-written batch would leave the scheduler believing a card had
been reviewed with no review to justify it — drift that nothing in the UI would
ever reveal.

### The finish screen does not depend on the session still existing

Ending a session clears it from the server's "today" query, so the page
initially fell through to "no session running" the instant you finished one,
which reads as though the last twenty minutes had been discarded. The completed
state is held locally and takes precedence.

### Audio is loaded on demand and synthesised, not sampled

Your piano makes its own sound, so nothing here reproduces what you play — it
only asks. An FM electric piano is a handful of parameters against tens of
megabytes of samples, and browsers block audio until a gesture anyway, so Tone.js
is imported the first time something needs to make a noise rather than on every
page that might.

The metronome runs on Tone's transport rather than a timer, because a metronome
that drifts is worse than none.

### Backing tracks are deferred, and the block says so

Block 5 captures and highlights the target device but has no backing loop; that
is M7. The screen states this rather than leaving you waiting for audio that is
not coming.

---

## Persistent app shell

### MIDI belongs to the app, not to a page

Each page constructed its own `MidiSession`, so every navigation tore down the
connection and rebuilt it, and any page without a drill had no session at all —
the keyboard simply felt dead there. That is the sort of inconsistency that
makes a working app feel unreliable.

There is now one module-level instance. ES modules are evaluated once, and
SvelteKit routes on the client, so it survives navigation for the life of the
tab. Constructing it at module scope is safe during SSR because the class
touches no browser API until `detect`, `connect` or `startVirtual` is called,
and only the root layout does that.

Verified rather than assumed: a note held down on `/play`, navigated to
`/explore` without releasing it, still shows in the header.

### Handlers are borrowed, and given back

The session outlives every page, so `onChord` and `onPedal` are set on mount and
cleared on unmount. A stale handler would leave a screen nobody is looking at
marking chords played somewhere else.

### Reconnecting without asking

Web MIDI permission is remembered per origin, so a second `requestMIDIAccess`
does not prompt. Once connected, the fact is stored locally and the connection
is restored on load — the piano is simply live when the app opens rather than
needing a button pressed at the start of every session. First-time visitors
still get an explicit prompt, and it can be switched off again from the menu.

### One header, and it says what it is

Every page carried its own header with different links in different places,
which made moving around feel like moving between separate tools. There is now a
single sticky shell: the same three destinations in the same order everywhere,
with the current one marked.

The links were also set in the dimmest ink in the palette, which is right for a
caption and wrong for the only navigation in the app. Inactive links now sit at
`--color-ink-muted` and the current one at full `--color-ink`.

### The notes are always visible

The header shows what is sounding on every screen, including the pages that do
nothing with it. Most of the time it is decoration — but an instrument that
responds everywhere feels connected, and one that responds on two screens out of
six feels broken on the other four.

### Settings follow you

Device choice, reveal delay, chord window, MIDI latency and session length live
behind a cog in the header rather than in one page's chrome. Device management
especially has to be reachable from anywhere: a piano switched on mid-session
should not require navigating to a particular page to be noticed.

Preferences are validated server-side with real bounds. A chord window of zero
would quietly break note clustering in a way that looks exactly like broken
MIDI hardware.

### An effect that reads MIDI state cannot also own MIDI's lifetime

Pressing "connect a keyboard" did nothing at all, silently. The root layout's
effect called `restoreMidi`, which reads `midi.status` — so the effect _depended_
on the status. Connecting sets it to `requesting`, the effect re-ran, its cleanup
fired `midi.destroy()`, and the connection was torn down before
`requestMIDIAccess` could resolve.

The read is now wrapped in `untrack`, and the effect has no cleanup at all: the
session is meant to outlive every page, and the only thing that should end it is
closing the tab.

This is the second time in this build that an effect writing to state it also
reads has caused a bug that looked like something else entirely. Worth watching
for wherever a rune-based store is initialised from a component.

### A failed connect must say why

`connect()` caught the rejection and threw the reason away, which is how a
denied permission became "nothing happens". The message is kept, shown in the
menu, and paired with a retry.

Permission is also checked through the Permissions API before falling back to
our own stored flag — it covers access granted before this app started
remembering, and it survives clearing site data that the flag does not.

---

## Agency, and remembering the keyboard

### The device preference was designed and never wired

`settings.midi_device` has existed since M0 and nothing ever wrote to it, so the
chosen port was only ever in memory — and `#refreshDevices` dropped straight to
the first device whenever the selected id went missing, which any hot-plug event
causes. Choosing a specific keyboard and then navigating quietly moved you to
whatever port enumerated first.

It is now remembered **by name**, not by id. Web MIDI ids are opaque and not
stable across restarts or replugs, so an id cannot express "always use the
weighted one". A name can, and it is also the only part a person recognises.
Selection order is: the device already selected if it is still present, then the
remembered name, then whatever is plugged in.

### One button, unless you have a plan

The brief asks for one button and no menus, and that is right for the days when
you just want to sit down and play. It is wrong on the days when you already
know what you want to work on — being overruled by a scheduler is how a good
practice tool ends up unused.

So the app still decides by default, and now gets out of the way if asked. A key
can be taken from the wheel on the home screen; a focus area narrows the drills.
Both are optional and neither changes what gets recorded, so steering costs
nothing in what the app remembers.

Two rules keep it coherent:

- **A chosen focus narrows the drills, never the warm-up.** The warm-up has its
  own material by design, and a warm-up that is not a warm-up is just another
  drill with a misleading name.
- **The new idea follows the focus.** Asking to practise ii–V–I and then being
  taught something about quartal voicings would make the choice feel decorative.
  Choosing ii–V–I in E♭ now yields the guide-tone atom, in E♭.

`chosenKey` on the plan records whether the key was _honoured_, not merely
requested — asking for a key that has no material should not read as having
chosen it.

### A session that does not say what it is about

The header now reads `1 of 6 · Eb · ii–V–I`. Without it, a session you steered
is indistinguishable from one that picked at random, which is most of what made
practice mode confusing.

The home screen also lists the six blocks and their lengths before you start.
Knowing what the next twenty minutes contains is not a menu — it is the
difference between a plan and a surprise.

---

## The progression, rebuilt

Reported after real use: the exercises were too hard, material arrived from
nowhere, and the "solution" to a card was sometimes a whole chord progression.
All three were true, and the causes were mine.

### The seeded history was driving real sessions

`--history` invented four weeks of practice with deliberately uneven key
coverage, so the blind-spot weighting did exactly what it was built to do and
pushed towards B, F♯ and A♭ — keys chosen because a _simulation_ had skipped
them. Meanwhile all 3024 cards were created due at once, so altered dominants
and quartal voicings from the top of the syllabus were as eligible as a C major
triad.

Seed data that flatters the developer is one thing; seed data that steers the
user's practice is another. There is no card bank and no simulated history in
the seed any more.

### Nothing exists until it is reached

Cards are created when a rung is reached, not up front. A new account has
exactly two: the C major scale, to see and to hear. Nothing else _can_ be asked,
which is a much stronger guarantee than a scheduler promising not to.

### One key at a time, out from C

Keys are met in the order musicians have always met them — C, then one
accidental at a time, alternating sharp and flat sides. Seven small rungs per
key: the scale, the home chord, the three main chords, all seven triads, the
tonic seventh, all seven sevenths, the relative minor. Each rung is mostly the
previous one plus one idea.

The old model generated every key at once and let the scheduler choose, which
assumed a broad familiarity with all twelve keys that the app is supposed to be
_building_.

### Moving on is a decision

Asked for directly, and correct: the ladder tracks and suggests ("looks solid"
after roughly eight correct answers at 80%) but never gates. There is a step
forward and a step back, both always available. You can tell whether something
is under your fingers better than a review count can.

### Progressions became their own section

Also asked for, and a better idea than having them as rungs. Learning what is in
a key and learning how chords move within it are different jobs, and mixing them
made both muddier. Progressions are now a separate library, ordered by
difficulty from I–IV–V–I to tritone substitution, each playable in any key
already reached — so the same progression gets easier every time it turns up
somewhere new.

They are also stepped through chord by chord rather than presented as one
answer, which is what made a card's "solution" look like a progression.

### What went with it

The L0–L11 skill graph, the mastery gate, the focus areas and the atom system
are gone. Every one of them was solving a problem the ladder solves more simply,
and the mastery gate in particular could never be satisfied — it required a
transfer event, and transfer detection is M6.

### A scale is not a chord

Reported as "a very weird, dissonant chord" on the gentlest card in the app,
and it was exactly that: the scale card's voicing is all seven notes, and
`playChord` sounded them simultaneously. C–D–E–F–G–A–B as a single stack is a
tone cluster, and it was being offered as the first thing anyone hears.

`playSequence` existed, was imported, and was never called.

The marking had the same bug from the other side. It compared the answer as a
single handful, so all seven notes had to sound _at once_ to be right — which is
unplayable, and reported "missing 4" at anything a person could actually do.
Notes are now gathered as they arrive: any order, any octave, repeats and
passing notes forgiven, complete when every one has been played.

Both halves came from treating one type as though it were another. Anything
played over time — scales now, progressions next — needs its own posing and its
own marking, not a chord's.

### "Show me" is not the same as "skip"

Asked for directly, and right. Skipping leaves you no wiser and the next
encounter is another blank; being shown the notes means the next attempt is a
real one. It still records `again`, because needing the answer is exactly what
the scheduler should know — but it is no longer the only way out of a card you
cannot get.

Feedback names the notes now rather than counting them. "Missing 4" tells you
nothing you can act on; "still need D E F G A B" is an instruction.

---

## M7 — the rhythm section

### Generated, not recorded

Twelve keys times five forms times every tempo is not a set of audio files
anyone is going to make, and a play-along that only exists in two keys teaches
you those two keys. Everything is computed from the chart, which is why
transposition is a parameter here rather than a feature request.

### Musical time, not seconds

Every event is scheduled as `{'4n': 3.5}` — three and a half quarter notes —
rather than as a number of seconds. Musical time rescales when the tempo
changes; seconds do not. That single choice is why the tempo control can move
while the track is playing instead of stopping and rebuilding it.

### The bass walks by stepping, not by aiming

The first version placed the approach note first and then aimed each middle beat
at it by interpolation. On a bar of one chord that produces `C3 B2 C3 B2`: the
line rocking on the spot. It also repeated notes, because the approach was
computed against the root rather than against wherever the line had got to.

Now the direction is decided first, the middle beats step through the chord
tones in that direction, and the approach is recomputed against the note
actually reached. `C7` gives `C3 E3 G3 F♯3` into F.

Deterministic throughout — no randomness anywhere. A bass player who improvised
something different every four bars would be a menace to practise against, and
a line you cannot assert is a line you cannot test.

### Comping is off by default

The whole point of practising over a backing is usually to comp for yourself.
Two people voicing the same chord is one too many, so it starts muted and the
bass carries the root either way. Muting is a gain, not a reschedule, so it is
instant.

### Draw is for drawing

Tone's `Draw` queue runs on animation frames, so it stops completely when the
tab is not compositing. The first version routed _everything_ through it: the
playing flag, the count-in ending, and the chart highlight. Two of those were
wrong. Pressing play left the button reading "Play", and with the tab in the
background the count-in click would carry on for as long as you were away.

Anything with a consequence is now scheduled on the transport — the audio clock,
which does not care whether anything is on screen. Only the bar highlight, which
is purely cosmetic, is left in `Draw`.

This is the third time in this project a bug has come from state flowing through
the wrong clock: the chord-detection flush loop was on rAF, and the MIDI restore
effect wrote to state it also read. The pattern is worth naming.

### `°` and `°7` are different chords

`chordFromNumeral` mapped both to a half-diminished seventh, which quietly turned
the passing diminished in bar 6 of the jazz blues into a chord with a different
function. A bare `°` is the triad; `°7` is the fully diminished seventh.

---

## Polish pass: repertoire, colour, and choosing your own work

### Public domain, and the year on every one of them

Asked for popular jazz tunes, which §7 of the brief rules out — no
transcriptions of copyrighted standards. There are two honest ways to give real
repertoire anyway, and both are here:

**Public-domain standards.** US publication in 1930 or earlier, so the copyright
has expired: Indiana (1917), Sweet Georgia Brown (1925), St. Louis Blues (1914),
St. James Infirmary (1929), Bill Bailey (1902). Every one carries its year as a
field, a test asserts the year exists and is ≤ 1930, and a second test asserts
nothing else claims one. The claim is checkable rather than a promise.

**Named devices.** A bird blues and a three-tonic cycle are harmonic patterns
taught in every book, not compositions — named after the players who made them
famous, which is not the same as being their property. The ii–V cycle round the
wheel is nobody's at all.

Still no melodies, anywhere. The changes are written from what these forms are
commonly taught as; they are worth checking against your own ear rather than
trusting, which is another reason the year is on the label.

### An accidental keeps its letter

Three spelling bugs, one cause. `chordFromNumeral` altered a degree by moving
its pitch class and asking the key to re-spell the result, which throws away the
one thing a numeral is telling you — which direction the note moved.

- `♯I` in F came out G♭, a flat, for a numeral meaning "raised".
- `♭V` in C came out F♯, sitting next to a D♭m7 in the same bar.

Now the alteration moves and the letter stays. Two exceptions, both readability
rather than theory: an accidental still standing on a natural pitch takes the
plain letter (♭II in E♭ is E7, never F♭7), and anything past a single accidental
falls back to the key's own spelling, because B𝄫 helps nobody.

### Minor numerals count from the major scale

The minor charts were read in aeolian so that `i` and `iv` came out minor
without spelling every numeral. That is fine until an accidental appears: ♭VI in
C minor flattened the already-flat sixth, produced A𝄫, and fell back to G — so
bar 9 of the minor blues, which is meant to be the A♭7 leaning on the V, was a
second G7. Numerals now resolve against the major scale everywhere, which is how
every chart is written.

### Colour is information, not decoration

Play along was a list of names. It now tints each bar by its root in the same
twelve colours as the wheel and the keyboard, which makes the shape of a form
visible before it is played: the fifths cycle sweeps the whole palette, a modal
vamp barely moves. Below the chart, the selected bar is taken apart — symbol,
numeral, every note with its scale degree, and the shape under the hands.

`degreeLabels` is in the music core rather than the component, because "which
note is which" is the only vocabulary this app has for that job. There is no
stave to point at, so it has to be right about the flats: a diminished seventh
is `1 ♭3 ♭5 ♭♭7` and calling that last note a sixth would be a different chord.

### The drums were 10dB down, measured

Reported as "a little low, I can't hear the cymbals", and they were: MetalSynth
is quiet by nature and the first pass trimmed it a further 30dB. Rather than
nudge by ear, each part was metered alone at the destination — the kit peaked
10dB under the bass. It now peaks about 2dB under, which for transients is what
level sounds like. Per-part faders exist too, because whether the drums are loud
enough depends on the room and the speakers.

### The home screen asks instead of answering

It used to be one button wired to wherever the ladder was, with everything else
folded under a tab. Fine on the day you agree with it, a dead end on the day you
want to spend twenty minutes on the thing that went badly.

Now every key, rung and progression is visible and startable. Unreached ones are
dimmer, never disabled — consistent with the manual-unlock decision, where the
ladder suggests and never gates. Picking something further along starts a
session there and creates its cards on the way; it does not move the ladder,
because exploring and advancing are different decisions and only the arrows do
the second one.

---

## The keyboard diagram, the list, and bringing your own charts

### Seventy per cent of chords were drawn wrong

Reported as the piano "not always showing all the notes of the chord". Measuring
it across every chart in every key: **2521 of 3600** chord instances fell partly
outside the two octaves on screen. Not an edge case — the F7 in a plain C blues
was being drawn without its seventh, because `closeVoicing(chord, 4)` puts it at
65–75 and the diagram stops at 72.

The widest chord in the repertoire spans eleven semitones, so nothing needed a
bigger keyboard; the placement was simply never checked. `fitToRange` moves a
voicing into the range by whole octaves, which keeps the shape — the chord still
_looks_ like the chord. Only if it genuinely will not fit does it re-stack from
the bottom, changing the inversion but showing every note.

Nothing is ever dropped. A diagram missing the seventh is worse than one in an
inversion you did not ask for. Now 0 of 3600 fall outside, and 0 lose a note.

### A list, not a wall of tags

Eighteen charts as chips is a wall you skim past. As rows with the bar count and
the publication year on each, it is something you read down and choose from —
and it has room to grow, which the tag layout did not.

### Typing a chart in stores numerals, not chords

The answer to "I have a stack of paper sheet music". You write what is on the
page — chord symbols, in the key it is printed in — and `romanNumeral` from M1
converts it on the way into the database. Typing a tune in once therefore buys
all twelve keys, exactly like the built-ins, and nothing downstream can tell an
imported chart from a compiled one.

That the M1 analyser turned out to be the exact inverse of the M7 numeral
resolver was luck, but the round trip is now covered by tests in both directions.

A typo names its line and its chord and the rest of the chart is kept. Rejecting
a thirty-two bar tune over one unreadable symbol means re-typing thirty-two bars.

### On sourcing standards in bulk

There is no honest bulk source. Chord changes for tunes still in copyright are
what fake books sell, and scraping them would put them in the repo, which §7
rules out. Two things are available instead, and both are now here: more public
domain tunes (ten, each with its year), and an importer so anything else lives
in your database rather than in the code.

The changes for the built-in standards are the commonly taught versions written
out from knowledge, not copied from a source. They are worth checking against
your ear — which is part of why the year is printed next to each one.

---

## M6 is parked

Asked what M6 was, and decided against building it. It is recorded here rather
than half-built, and the app now says nothing about it anywhere.

### What it was going to be

The other half of the brief's loop — `CAPTURE → NAME`, where the naming happens
on your own playing rather than on a drill:

1. **The vault.** Record yourself playing freely, then browse those takes: play
   them back, name them, tag them, promote one into `repertoire` as a chart.
2. **Analysis.** Run `recognise()` and `analyse()` over a take and flatten what
   they find into `analysis_facts` — chords, keys, voicing types, devices,
   register, tempo.
3. **The blind-spot report.** A `GROUP BY` over those facts. "Every ii–V you
   play is a 3–7 shell, never rootless." "You have never once played a ♭VI7."
4. **Transfer detection.** Compare free playing against what has been drilled,
   and when something drilled a fortnight ago turns up unprompted, write a
   `transfer_events` row.

### Why not now

Transfer detection needs months of recorded playing before it can report
anything, and it has lost its consumer: the mastery gate that consumed transfer
events was deleted in the depth-first rebuild, so it would now feed a report and
nothing else. The vault and the report could work sooner, but not without the
capture habit that the transfer piece was supposed to justify.

### What was removed

The record button on **Play** saved takes to a table nothing read, and told you
"Saved 12.4s, 340 events" about a recording there was no way to hear again. That
is worse than no feature. It is gone, along with `/api/takes`.

Also corrected: the README promised "prove transfer" in its first paragraph and
offered the iPad "blind-spot reports and the vault", and its architecture map
still listed a `mastery.ts` that the rebuild deleted. Documentation describing
software that does not exist is the same bug as a button that does nothing.

### What was kept

- The `takes`, `analysis_facts`, `transfer_events` and `repertoire` tables. The
  migrations are applied; dropping them would be a destructive migration for no
  gain, and they are the shape the plan above needs.
- `midi/smf.ts`, the Standard MIDI File codec, with its tests. Unreferenced now
  and deliberately so — it is finished, correct work that M6 needs on day one.
- `startRecording` / `stopRecording` on the MIDI session, which are part of the
  MIDI layer rather than of the vault.

M8 — songwriting mode and JSON export — is parked on the same terms: wanted
later, absent for now, and not hinted at anywhere in the app.

---

## The screen stays awake while a backing track is playing

### Held by the track, not by the page

`WakeLock` lives inside `BackingTrack` rather than in the Play along page, so
`BackingControls.svelte` — the same class, wired into session block five —
gets it for free. Anywhere a rhythm section is actually sounding is somewhere
a phone or iPad propped on a music stand should not be deciding to sleep.

Held exactly as long as something is audible: requested when `start()` or a
true `resume()` sets `#playing`, released on `pause()` and `stop()`. The
count-in counts as playing on purpose — dozing off during the four clicks
before the tune starts would be a strange place to draw the line — but a
paused track releases it immediately, because nothing is asking to stay awake
for a chord you have frozen the screen on to go and find.

### Every failure is swallowed

The Wake Lock API throws if the document is not visible at the moment of the
request, is entirely absent on Safari before 16.4, and stops holding the
instant a tab is backgrounded regardless — the spec releases it, correctly,
the moment `visibilitychange` fires to hidden. None of that should ever be
allowed to interrupt a rhythm section: asking for something optional must not
put the thing that matters at risk. `WakeLock#acquire` catches everything and
does nothing with it beyond letting the next real attempt succeed or fail on
its own.

The `visibilitychange` listener is what makes that last case self-healing:
the lock is re-requested the moment the tab is visible again, provided
something is still meant to be playing. Verified directly — patching
`navigator.wakeLock.request` and watching it get called exactly once per
`start()`, throwing `NotAllowedError` in the non-visible automation tab
without that error reaching anywhere near the transport, which kept ticking
through it regardless.

---

## Are you playing the chord that is sounding?

Reported from real use: comparing the note colours in the header against the
chord colours on the chart, by eye, mid-tune, to see whether the last handful
had landed. The colours have always agreed — that is what the palette is for —
so the only thing missing was the app saying so.

### The score reads the audio clock, not the frame clock

`liveBar` and `liveBeat` reach the page through Tone's `Draw` queue, which runs
on animation frames. Attributing notes to bars from those would have been the
obvious wiring and quietly wrong: **measured in the automation tab, a hidden
document renders zero animation frames per second**, so the marking would have
stopped dead the moment the window lost focus, with a plausible-looking score
frozen on screen and nothing anywhere to say it had stopped counting.

`BackingTrack.position` is therefore a _pull_, reading `transport.ticks`
directly, and every note asks where the music is at the instant it lands — the
MIDI clock sampling the audio clock, with no frame in between. Verified by
playing a whole run through with rAF confirmed stopped: the scoring was exact
throughout.

This is the fourth time in this project a bug has come from state flowing
through the wrong clock — the chord-detection flush loop on rAF, the MIDI
restore effect writing state it read, the count-in click carrying on in a
background tab — so this time the shape was assumed rather than discovered.

The cosmetic half is deliberately left on the frame clock. The header pills and
the degree row are driven by `liveBar`, because nobody is reading them in a tab
that is not painting, and a highlight is exactly what `Draw` is for.

### Guide tones, not all the notes

A chord is landed when its **third and seventh** are played — not its root and
not its fifth. Requiring either would have marked down the rootless voicings the
curriculum spends its time teaching, and this app has said since M1 that "the
fifth of a dominant is the note nobody misses". The bass is playing the root
anyway, which is why comping is muted by default.

So F–A–C–E over a Dm7 is a hundred per cent, with no D in it anywhere. A sus
chord has no third and its fourth does that job; a sixth chord has no seventh
and its sixth does; a plain triad falls back to the third alone.

Notes are gathered over the chord rather than grabbed as a handful, for the same
reason `markGathered` was split out of `markPlayed` for scales: comping it,
arpeggiating it and running a line through it are all playing the chord, and
only the first survives being marked as one simultaneous grab.

### Silence is not a failure, and outside notes are not either

Two things are deliberately not scored.

**Chord occurrences nothing was played over are dropped, not failed.** Resting
through four bars, listening for where the form has got to, and sitting out the
count-in are all things a musician does on purpose. A score that fell every time
the hands came off the keys would measure how busy you are, not how well you are
playing.

**A note outside the key is reported and never counted against you.** The app
cannot tell a blue note from a wrong one — over the twelve-bar blues that is the
same E♭ either way — and the study panel already teaches going outside on
purpose. So the three tiers (chord tone, in the key, outside it) are descriptive
only, and the score rests entirely on guide-tone coverage. Nothing anywhere goes
red.

The key each note is judged against is the chord's **local** centre, which
`studyProgression` has already worked out. That is what makes the F♯ of a D7 in
C read as the chord rather than as an accident.

### Nothing new was added to look at

Three things say how it is going, and two of them were already on screen.

The **header pills** mark each sounding note by where it sits — solid for a
chord tone, faded for the key, outlined for outside. That row is where the eyes
already were; it is the feature, and the rest is support. Weight rather than
hue, because hue is carrying pitch everywhere in this app and cannot be asked to
carry a second meaning.

The **degree row** in the study inspector doubles as a checklist: tones played
since this chord came round stay lit, the others recede. Outside a run every
chip is fully lit exactly as before.

Only the **match strip** is new, and it is one element rather than two — the
running total and the final summary are the same fact caught at two moments, so
a separate results panel appearing at the end would have been a second thing to
learn to read.

### The open chord is folded in provisionally

Caught in the browser rather than reasoned out. A chord cannot be finally judged
until it is over — you may yet play the note that lands it — so the tally only
took it once it had passed, which meant playing a perfect first chord and
watching the panel go on insisting you had not started. It reads as broken.

The chord still under the hands is now folded into the displayed total
provisionally, so the number is live and firms up rather than jumping when the
bar turns. The tally proper is still only committed when the chord closes, which
is what keeps an occurrence from being counted twice.

### Nothing is written down

The run lives for as long as the page does. Persisting it would mean a schema, a
sync path and a place to read it back, and none of that was asked for — the
question was "did I get that one", which is a question about the last three
minutes. The tables M6 would need for the long view are still there, unused, and
this is not the thing that should quietly start filling them.

---

## The chart follows you, and the screen is allowed to celebrate

Two requests, one page. The first is plain: a sixty-bar form does not fit on a
screen alongside the setup panel and the chord study column, so the bar being
played walks off the bottom somewhere around the bridge — with both hands on
the keys and nobody free to scroll. The second is not plain at all: make
playing along _fun_, in the way the games on a phone are fun, with sparkles and
glow and a combo counter.

### The chart follows the music, and hands scrolling back when you take it

The live bar is kept in view with `scrollIntoView({ block: 'nearest' })`, which
was chosen because it does the least: a bar already fully visible causes no
scroll at all, so the page moves at row boundaries rather than shuffling every
bar.

Two details do the real work. `scroll-margin-bottom` is a whole row deep, so
the minimum scroll leaves the _next_ row on screen — landing the current bar
flush against the bottom edge is technically in view and useless to read from,
because you play towards the next chord and not at this one. And a deliberate
scroll wins for four seconds, read from `wheel` and `touchmove` rather than
from the `scroll` event, which cannot tell a person from our own
`scrollIntoView`. Without that, reaching for the tempo slider while the track
runs means being yanked back up on the next bar line.

Following stops the moment a chord is pinned for study, on the same terms as
the inspector: the same tap hands back both.

**One bug, worth writing down.** The first version read `liveBar` _after_ its
early returns. One turn of the wheel and the chart stopped following for good —
the run that returned early registered no dependency on `liveBar`, so the
effect never woke again. Every dependency is now read at the top of the effect,
before anything decides not to use it. This is the second time on this page
that the order of reads has been the whole bug.

### The fireworks are a switch, and the score is not behind it

On by default, and separated from the scoring by construction: `Tally` is what
happened, `Streak` is how loud to be about it. Nothing in the celebration feeds
the percentage on screen, so turning it off changes what the app celebrates and
never what it reports.

The rest of this app is built to stay out of the way of the music — flat
surfaces, motion that only explains a state change, no decorative anything.
That rule is suspended here by request, which is exactly why it needed a
switch rather than a redesign.

### Nothing goes red, still

The tone rules from the marking work survive intact. There is no effect for a
missed chord, no sound, no colour, no shake. A half-landed chord _holds_ a
combo rather than growing or breaking it, and only an outright miss resets it —
a combo that shattered on a missed seventh would be the first thing in the app
to tell you off, on a page whose whole design says silence is not a failure and
an outside note is a blue note as often as a wrong one.

The confetti at the end of a run is deliberately hard to earn: four chords
minimum and seventy per cent. A cannon that went off every time the stop button
was pressed would be worth precisely nothing.

### Colour is never invented

Every particle carries a pitch class and looks its colour up in the same
palette the wheel, the keyboard and the chart use — the edited one, passed in
from settings, not a copy. A spark that picked its own hue would be the first
thing in the app to lie about which note it belongs to.

That is also what makes the effects legible rather than merely busy: a chord
tone found sparks in _that note's_ colour, on the chip that just lit up; a
chord landed bursts out of the bar on the chart it was played over, in the
chord's colour; the glow around the edges of the screen is the colour of
whatever is sounding, so the room changes colour with the harmony.

### The physics is pure, and frame-rate independent

`sparkle.ts` is a particle simulation with the randomness injected, so a burst
can be asserted on exactly and the whole thing is testable without a canvas.
Drag is exponential and position is integrated by the trapezoid rule rather
than by Euler, which is what keeps a burst the same shape at 60Hz and at 120Hz
— a per-frame multiplier would have made the tablet and the laptop disagree.
An enormous `dt` is clamped rather than simulated, because Tone's draw queue
stops with the tab and coming back to a burst that has teleported off the
bottom of the screen looks like a bug.

The renderer stops scheduling frames the instant nothing is left to draw, so a
quiet page costs nothing at all.

### The glow sits behind the page, and that limit is the point

The obvious complaint about putting it behind is that every panel on this screen
is opaque, so most of it never shows — what you get is the gutters, the page
margins and the space under the chart. Blending it on top with
`mix-blend-mode: screen` reaches far more of the screen, and was tried and
rejected: it lands on the chart as well as the margins, and washing a second
colour over bars that are already tinted by their own root muddles the one thing
on this page that has to stay exact.

So the masking is not a shortcoming to work around. Being confined to the empty
parts of the screen is what makes it read as the room being lit from the edges
rather than as a filter laid over the work — and it is the only arrangement in
which a chord's colour on the chart still means only that chord.

Beat pulses run through the Web Animations API from the same `onBeat` the chart
highlight uses, cancelled rather than layered — at 300bpm the beats arrive
faster than a pulse decays, and stacked animations drift out of time with the
music. A CSS loop tuned to the tempo would have drifted from the first bar.

### Reduced motion turns the whole layer off

Not softened — off. It is an opt-in layer of decoration, and someone who has
asked their system for less motion has already answered the question.

---

## The suggested scales are drawn, not only named

"Try over it" has always answered the right question and answered it in words:
G♭ Lydian dominant, C harmonic minor, D♭ whole-half diminished. That is a
complete answer for someone who already knows the scale, and no answer at all
for the case it exists to serve — sitting at the keys wanting to know which
sharps and flats this chord will take.

So each suggestion now carries a keyboard.

### A suggestion had to stop being two strings

`ScaleSuggestion` was `{ name, reason }`, which is not something a diagram can
be built from. Parsing the notes back out of "G♭ Lydian dominant" was the
tempting shortcut and would have been backwards: the module that decided to
suggest that scale is the one that knows what it is, and a display string is
not an interchange format.

It now carries `root` and `scale` alongside the phrase — deliberately as well
as the name rather than instead of it, because the name is not always the
scale's own: the parent key of a diatonic chord reads as "B♭ major", not
"B♭ Ionian", and it should go on doing so.

`scales.ts` builds the notes the way `key.ts` builds a key — by stacking
spelled intervals from the root — and defers to `key.ts` outright for anything
that is already a mode, rather than writing the seven patterns out a second
time. The awkward-looking spellings in the table are load-bearing: the altered
scale has a _diminished fourth_ rather than a major third because it is the
seventh mode of melodic minor, which is what puts a C♭ in G altered rather than
a B.

### One octave, C to B, and never root to root

Root to root shows a scale's shape. A fixed C-to-B frame shows what you need
here: three suggestions stacked in a column are drawn on the same twelve keys,
so they can be compared at a glance, and any one of them maps straight onto the
instrument you are sitting at. Where the scale starts is already written
directly above the picture.

### Two weights, because hue is taken

A chord tone is solid and the rest of the scale is the same colour held back —
the same device the header pills and the degree row use, for the same reason:
hue is carrying pitch everywhere in this app and cannot be asked to carry a
second meaning. Keys outside the scale are left as plain piano keys rather than
being greyed out, which is what keeps the thing readable as an instrument
instead of as a chart of twelve cells.

The one picture therefore answers two questions at once. Which notes are
available, and which of them are home.

### The one place the spelling rule is relaxed

This app spells by stacking intervals and stands by the awkward results — G♭
major really does have a C♭ in it. That rule rests on one letter per degree,
and these scales are where the assumption runs out. The diminished scale has
eight degrees and there are only seven letters. The altered scale's diminished
fourth compounds every flat already in the root.

Spelled strictly, D♭ whole-half diminished comes out as
`D♭ E♭ F♭ G♭ A𝄫 B𝄫 C𝄫 C`. That is correct, and nobody has ever written it on
a chart or wanted to read it off a diagram. So double accidentals — and only
double accidentals — are traded for the plain enharmonic through the existing
`spellChromatic`, leaning whichever way the note was already leaning:
`D♭ E♭ F♭ G♭ G A B♭ C`. Single accidentals are left exactly as the intervals
produced them, C♭ included, and a test walks every scale in every key to make
sure no double accidental ever reaches a diagram.

### Dimming a swatch is not the same as diluting it

Reported from looking at it: the diagrams came out muddy, and the colours read
as slightly _different_ colours from the ones on the chart beside them.

Both were true and both were the same mistake. Each in-scale key was mixed
towards the key it sat on — `color-mix` to a light grey under the white keys
and to the dark ground under the black ones. Mixing a swatch with a neutral
takes its chroma down roughly in proportion, so every held-back note landed at
about half the chroma the palette authored, next to a chart and a keyboard
drawing the same twelve colours at full strength. And because the two mixes
pulled in opposite directions, one pitch class wore two visibly different
colours depending on which key it happened to fall on.

The fix is a third derived variable. `--pc-N-deep` joins `--pc-N` and
`--pc-N-ink`: the swatch with its lightness at seven tenths, hue held exactly,
chroma given up only where the gamut demands it. Seven of the twelve lose no
chroma at all; the tightest is F♯, the cyan sRGB already could not reach at
full lightness, which keeps about seven tenths of it.

It is computed in `palette.ts` with the existing `clampToGamut` rather than in
CSS. `oklch(from var(--tone) calc(l * 0.7) c h)` is the shorter route and was
tried first: relative colour syntax resolves fine through the custom property,
and it walks the reds and the yellow straight out of sRGB, where the browser
clips channels and takes the hue with them. Hue is the one thing these twelve
colours cannot afford to lose, which is why `clampToGamut` exists at all.

A multiplier rather than a fixed target lightness, because these swatches are
_meant_ to differ in lightness — E is a bright yellow and A a deep indigo — and
flattening them to one value would be a second kind of normalising nobody
asked for.

---

## Three things on screen, two columns to put them in

The chord study panel was meant to stay beside the chart for as long as you are
playing. Between 1024 and 1279px it did not — it sat underneath it, a full
chart's worth of scrolling away, which is the one place it was built never to
be.

### The template stopped describing the page

The grid wrapper picked its columns from whether the chart list was showing,
but only the `xl` template ever grew a third track. The `lg` template said two
columns in both cases. So with the list open there were three children and two
tracks, and grid did the only thing it can do: put the third one on a new
implicit row, in the wide column, 685px across and thousands of pixels down.

Nothing looked broken. That is what made it survive — the study panel was still
there, still correct, just no longer anywhere near your eyes, and only in a
256px-wide band of viewport that a desktop browser does not sit in by default.

### Narrower columns, not a wrapped one

Three ways out were on the table, and the other two both give something up.

Letting the list **span a row of its own** above the chart keeps the chart at
full width, but a full-bleed band of tune names is precisely the wall this list
was rewritten to stop being, and it pushes the chart down the page to make
room.

**Collapsing the list by default below `xl`** is not a fix at all, only a better
default. The preference is remembered, so anyone who chose to show the list on
a wide screen carries that choice down to a narrow one; and opening the list at
1100px to go and find a tune is a reasonable thing to want. The layout has to
hold when you do it.

So `lg` gets a real three-column template — `12rem`, the chart, `20rem` — with
the list and the study each giving up a couple of rem rather than the chart
giving up its place beside the study. The default did move to below `xl` as
well, because three columns are genuinely comfortable only at 1280 and up: the
narrow arrangement is now something you opt into for as long as it takes to
pick a tune, not the state you land in to practise.

### Sticky from `lg`, not from `xl`

Both side columns pinned themselves and scrolled internally only at `xl`, which
was consistent while `xl` was the only width they were columns at. Now that
they are columns from `lg` up, the pinning follows them down — otherwise the
study panel would have been placed correctly and then scrolled off the top of
the screen on the first chorus, which is the same defeat by a slower route.

---

## The streaks are kept

Three things, reported from actually using it. The combo did not reset when a
chord went wrong. The ladder ran out at sixteen when runs were reaching fifty.
And whatever you managed vanished the moment the transport stopped.

### A half-landed chord is a chord you got wrong

The first version let a `partial` hold the streak. The reasoning was the tone
rule this page is built on — silence is dropped, outside notes are reported and
never scored, nothing goes red — and a combo that shattered on a missed seventh
looked like the first thing here to tell you off.

It was right about the score and wrong about the combo. **Landing one guide
tone out of two is the commonest way to get a chord wrong**, which meant a run
of mistakes sailed past fifty untouched. A counter that survives your mistakes
is not counting anything, and the number stopped meaning what it appeared to
mean — which is a worse failure than being told you dropped one.

Only a fully landed chord continues a streak now. The non-punishment rule still
holds where it belongs: a chord you played _nothing_ over is still dropped
rather than failed, so resting through four bars costs you nothing, and a broken
streak still costs nothing but the number.

### A streak that ends says what it reached

Making it break is not enough if you cannot see it break. So a run of three or
more that ends puts its own number on the screen — `31×`, in ink rather than in
the chord's colour, drifting down where a celebration drifts up.

Stating the number reached rather than the mistake that ended it is the whole
distinction. `31×` is the record of a good run. Anything phrased as a loss would
be the exact scolding the previous section was trying to avoid, and would have
solved the first problem by creating the one it was afraid of.

### Six rungs, and the top one is a sitting's work

`3, 6, 12, 20, 32, 50` — the gaps widening by roughly half each time, so every
badge costs meaningfully more than the last. Fifty in a row is three passes of a
blues without dropping one.

Every tier carries a stable `id` as well as a name. Badges are stored under the
id, so the names stay free to change and a tier that disappears takes its badge
with it rather than leaving an unreadable entry behind.

### A badge wears the colour of the chord that won it

Badges needed a colour and the app has exactly one colour system, which is
already spoken for: hue means pitch, everywhere, and handing it a second meaning
would be the first crack in the thing the whole interface rests on. Bronze,
silver and gold were the obvious way out and belong to a different product.

So a badge simply remembers the pitch class of the chord it was clinched on, and
wears it. Nothing is invented, the rule is not bent, and the shelf becomes a
record of what you have actually been practising — a row of greens is a lot of
time on F.

A badge is kept from the **first** time it was earned, not the best. `best`
already answers "how far have you got"; a badge answers "when did you first get
there", and overwriting it on every pass would turn six dated milestones into
six copies of the same afternoon.

### All six on show, earned or not

A collection that displayed only what you had already won would be a trophy
cabinet. This is a ladder, and the use of it is seeing that twenty is next and
that fifty exists — so an unearned badge is an empty socket with the number it
costs written in it, and the only thing missing is the colour.

Two different "next"s turned out to matter, and collapsing them was a bug caught
in the browser: with five badges and a best of thirty-four the shelf said _three
more in a row for nice_. The rung the current run is climbing towards and the
first badge still missing from the shelf are different questions, and only the
first of them exists while nothing is playing.

### Local storage, not the database

The record is a `best`, a `best` per chart, and six badges — kept alongside the
player's other preferences. The tables the long view would need are still parked
and a combo counter is not the thing that should quietly start filling them.

`parseRecord` is unforgiving about shape and forgiving about failure: anything
that does not parse is dropped and the rest is kept, so a hand-edited or
half-written entry costs one badge rather than the whole shelf. A stored `best`
lower than a badge that was actually earned is corrected upwards — the badges
are the harder evidence.

---

## Every key in a suggested scale says what it is doing there

The diagrams under "Try over it" answered _which keys_ and stopped. Which of
them the scale actually starts on, which one is the flat seventh the word
_Mixolydian_ was promising, which is the ♯11 that makes a Lydian dominant worth
the name — all of it had to be reconstructed from seven note names, on a
picture deliberately drawn C to B and therefore never starting where the scale
does.

So every key in the scale now carries its degree as a Roman numeral, above the
note name.

### Degrees of the scale, not numerals of the key

Roman numerals already mean something a few centimetres higher up the panel:
`V7/vi`, the chord's function in the key. These mean something else — a single
note's place in one suggested scale — and two frames sharing one notation is a
real risk, so the second frame is pinned down by everything around it. The
scale's name sits directly above its own diagram. Every numeral is measured
from that scale's root and nothing else. And they are **uppercase, always**.

The uppercase rule is the part worth stating. Case carries chord quality
everywhere else here — `ii` is minor, `II` is not — and a lowercase numeral
under a single key would be claiming a quality for a chord nobody has built.
Case-by-quality was tempting, and would have said something genuinely useful
about a mode: that the IV of Dorian is major is the fact that makes Dorian
Dorian. It was dropped because it cannot be kept. Stacking thirds needs seven
notes and a third to stack; the blues scale has six notes, the whole-tone
scale six, the diminished scale eight, and the app suggests all three. A
convention that quietly stops applying to a quarter of the diagrams is worse
than no convention.

`formatRomanDegree` therefore lives next to `formatDegree` in `spell.ts` and
takes the same `{ degree, alter }` the whole app already uses. `analyse.ts` had
been carrying its own private copy of the numeral table and its own accidental
prefix; it now calls the shared one and lowercases the result when it means a
minor chord, which is the one place case is earned. A chord's numeral and a
note's degree should not be able to drift apart on the question of what a
fourth is.

### Measured from the scale's root, not from the chord

The other tempting frame was the chord: label each key `1 ♭9 ♯9 3 ♯11 ♭13 ♭7`
and tell an improviser what tension they are reaching for. That is a good
label. It is also already on the screen — the degree row above the keyboard
names every chord tone, in the same twelve colours as the diagram — and it
would have made the numerals under a scale whose root is _not_ the chord's into
a puzzle.

Those are common. B♭ melodic minor is suggested over A7♯9; C harmonic minor
over the G7 in a minor blues. Reading `VII` under the A, and `V` under the G,
is the lesson rather than the confusion: it is where that chord sits in the
scale you were just handed. Which note is home is a question the diagram
already answers, in fill rather than in type — the chord tones are solid, the
rest of the scale is the same colour held back.

It also makes the numerals the one thing on the drawing that does not move.
Twelve keys, C to B, means the scale itself slides around; `I` marks where it
starts, and the run of numerals is the mode's shape, letter for letter
identical on every root.

### The degrees are relaxed exactly where the spellings are

F♯ whole-half diminished contains an E♭. Strictly that is the ♭♭7 — a seventh,
because it is some kind of E — and every player alive calls it the 6.

This is the same collision the note spellings already hit, for the same reason:
eight degrees, seven letters. So `scaleDegreeIn` takes the same way out as
`readable` does one function above it, and through the same `spellChromatic`.
Spelled first, always: the F♭ in C altered stays `♭IV` rather than becoming
`III`, because it really is a diminished fourth and that is the whole character
of the scale. Only when the strict answer needs a **double** accidental is the
plain enharmonic degree used instead, leaning the way the note was already
leaning.

That also bounds the label. `♭VII` is now the longest a degree can be, four
monospaced glyphs, and a test walks every scale in every key to prove it —
which matters, because a black key on this diagram is 25 units wide and `♭VII`
measures 20.2 of them.

### Size, not dimming

The first version held the numerals back at three quarters opacity, on the
principle that an annotation should not shout over the note name.

Measured against the palest key a numeral can land on, that put it at 2.65:1,
where the note names sit at 3.49:1 — small type, on a diagram meant to be read
from a music stand at arm's length, made deliberately harder to read than the
type beside it. A label nobody can make out from where they are sitting is not
restraint, it is a label that failed.

So the numerals are full-strength ink and the hierarchy is entirely size and
position: two sizes smaller, one line above, the note name still hanging at the
end of the key. Both labels sit at exactly the same contrast as each other on
every key, which is the app's existing bar rather than a new one.

### Eight units taller, because the usable strip is not the key

A white key is only readable below where the black keys end. That strip was 36
units and one label; two labels squeezed into it left the numeral three units
under the black keys' ends, which reads as a collision rather than as a line of
type.

The keys went from 88 units to 96, and the black keys from 52 to 57 with them.
Both labels now hang from the end of whichever key they are on, at the same two
offsets, so the numerals form one clean band across the black keys and another
across the white: 6 units clear of the black keys' ends, 7 between numeral and
note name, 10 below. The diagram grew about ten pixels on screen, which is the
cheapest thing in this whole section.

### Spoken as numbers, not as numerals

The `aria-label` describes the same drawing as `C 1, D 2, E♭ ♭3, …`. Speech has
no use for a Roman numeral — `♭VII` comes out of a screen reader as "flat vee
eye eye" — and the degree is the content, not the notation it happens to be
drawn in.

---

## A record worth keeping, and someone to keep it for

Four requirements, and none of them is small: aim at multi-user, make the chord
badges belong to the tune that won them, track everything and put it on a
profile, and replace the chart importer with an editor that can be used without
guessing. The plan is in `ROADMAP.md`; what follows is why it has the shape it
has, including the two places where this reverses something written above.

### The reason that expired

Three separate places in this file decline to write something down, and all
three give the same two-part reason: the tables the long view would need are
still parked, and none of this was asked for.

The second half is now spent — it has been asked for — and it was always the
weaker half. The first half survives intact and turns out to say something
different from what it looked like it said. `takes`, `analysis_facts` and
`transfer_events` are shaped for analysis of recorded MIDI. **A streak record
does not fit any of them**, so "do not quietly start filling the parked tables"
was never an argument against persisting; it was an argument against persisting
into the wrong tables, and it still is. What is being built is new tables that
mean what they hold.

The part of that reasoning that was genuinely wrong is smaller and worth naming:
a combo counter is not what should start filling the long view, but the
per-chord judgements underneath it are exactly that, and they were being thrown
away every time the page closed.

### Accounts stop being an anti-goal

`auth.ts` says user accounts are an explicit anti-goal. That was true when the
only problem auth solved was standing between the internet and one person's
practice vault, and it is no longer the direction. It is recorded here rather
than quietly edited away, because it was a reasonable decision that has been
overtaken rather than a mistake.

What has not changed is the appetite for building accounts now. There is one
player, and registration, password hashing and email would all be machinery
serving nobody. So the decision is narrower than it sounds: **build the seam,
not the feature.**

### One seam, not a column on every table

The tempting version of "prepare for multi-user" is to put `user_id` on all
twelve tables now and backfill it with the one value there is. That is not
preparation, it is building it badly — twelve columns that are provably constant,
each encoding a guess about a question nobody has asked yet.

The seam is two things instead. A `users` table with exactly one row, and
`currentUserId()`, which every query touching owned data goes through from the
first day. Today it resolves to the seeded row; later it reads a claim off the
cookie. If that discipline holds, a second player is a change in one function
plus a login form. If it does not, no amount of columns would have saved it.

Tables get `user_id` when this work writes to them and not before. New ones
carry it from their first migration, and `charts` gets it because the editor is
rewriting how charts are entered anyway. `cards`, `srs_state`, `reviews` and
`sessions` wait — not because they will never need it, but because each poses a
real question (is the seeded skill graph shared, or copied per player?) that
cannot be answered honestly without a second player to answer it for.

The `users` table holds an id, a name and a timestamp. No empty `password_hash`
column waiting for accounts to arrive: nothing exists until it is reached, and a
column nothing writes is the same smell as a table nothing reads — which is the
thing that got the record button deleted.

### Some settings belong to the instrument, not to the player

The singleton `settings` row is where multi-user actually bites, and pulling it
apart turned up a distinction worth keeping. The twelve pitch colours exist to
match coloured stickers on real keys. The wheel calibration exists to match a
physical wheel that somebody built by hand. **Neither of those is a preference;
they are measurements of the room**, and two players sitting at the same piano
would want them identical.

So the singleton stays, holding what belongs to the instrument, and what belongs
to the player — session length, reveal delay, where they are on the ladder —
moves to a row of its own. The check constraint that pins the settings row to
`id = 1` never has to be dropped, which is the cheapest possible outcome for the
table that looked hardest to move.

Two values sit on the line and are recorded as unresolved rather than settled by
whoever happened to be typing: MIDI latency is a property of the cable, and how
wide a rolled chord may be before it stops being one chord is a property of the
hands. They will be decided when there is a second player to disagree.

### A badge belongs to the tune it was won on

Badges were global — six tiers, first earned wins, and once `nice` had been
taken it could never be earned again on anything. That made the shelf a record
of one afternoon rather than of the repertoire, and it made every tune after the
first one unrewarded.

Per-tune fixes it, and sharpens what a badge claims. Fifty in a row **on this
tune** is a much harder and much more specific statement than fifty in a row on
whatever happened to be playing; it is three clean passes of that form, which is
the thing anybody would actually want to be able to say.

The migration costs nothing, because a badge has recorded `chart` since the day
badges shipped. Every stored badge already knows which tune won it and moves to
that tune's shelf with its date and its colour intact. Nothing is invented,
which is the same standard the colour rule holds itself to.

### The shelf is a ladder on a tune and a record on the profile

"All six on show, earned or not" was argued from a real distinction: a cabinet
shows what you have won, a ladder shows what is next, and this is a ladder.
Per-tune badges do not weaken that on the tune — six empty sockets under a chart
still say that twenty is next and fifty exists.

On the profile it inverts. Thirty tunes with six sockets each is a hundred and
eighty mostly-empty slots, and a page composed largely of things you have not
done is not a ladder, it is a scolding with a grid layout. The profile shows
what was won. The same rule, applied honestly to a different question, produces
opposite answers in the two places — which is a good sign it is a rule rather
than a habit.

### The clock runs when the music does

"Hours played" is the number on a profile most likely to become a lie, because
every easy way to compute it is generous. Page-open time counts reading email
with a tab in the background. Session start to session end counts the evening
the browser was left open.

Counted: the transport running and not paused, plus practice blocks that
actually finished. Not counted: the page merely being open, a paused transport,
a session abandoned mid-block, time spent on Explore. Likewise "tunes
practised" counts a chart something was played over, not a chart opened.

This is the tone rule the score already follows, applied to a different number.
Silence is dropped rather than marked wrong; "you have not played yet" is not
the same statement as "you scored zero"; and an hour claimed is an hour where
something was actually sounding.

### No daily streak, and that is a design decision

Specified, and it also falls out of everything above. The chord streak counts
chords landed back to back — it measures playing. A daily streak counts days
attended, punishes a week away from the piano, and would be the first thing in
this app to tell anyone off. There is no calendar of dots, no days-in-a-row
counter, and nothing on the profile that turns a day off into a loss.

It is worth being explicit that this is a decision and not an omission, because
a profile page is exactly where somebody will later assume one was forgotten.

### A grid, not a paragraph

Every complaint about the chart importer is the same complaint: you cannot see
what it is going to do until it has done it. Bars are pipe characters, which is
a key nobody's hands are near. The written key silently governs every numeral
stored, so choosing it wrong produces a chart that is wrong in all twelve keys
identically — the one error the app cannot catch for you. `G7alt` parses as a
plain `G7` without a word. And the problems arrive as line numbers, after
saving, against a text box that now has to be re-read.

The fix is not a better error message, it is moving the whole check forward: a
grid of bars, chords parsed as you type and echoed back formatted, and the
numeral each bar will be stored as printed underneath it while you work. That
last part already exists — `check-chart.ts` prints exactly this — so the change
is largely about where it runs. Logic that has to live in a script the user
never sees is a user interface problem wearing a tooling costume.

Pasting `| Dm7 | G7 |` still works, because that path is how long transcriptions
and agent-assisted ones get in. It becomes an input to the grid rather than the
only way through it.

### The editor is not songwriting mode

Asked directly, and worth answering in writing because the guess was reasonable.
M8 was for inventing a progression that does not exist yet; the editor is for
entering one that is already on the paper in front of you. Different jobs, and
only one of them is blocking anybody today.

They do share a grid, which is the useful part of the answer: M11 should build
that grid as a component rather than as a page, and what is left of M8
afterwards is a blank one, a way to hear it, and export. That is a much smaller
milestone than the one currently parked, and it is smaller because of work being
done for another reason.

### What this unparks

The reason recorded for parking M6 was that the vault and the blind-spot report
could work sooner but not without the capture habit transfer detection was
supposed to justify. That has quietly stopped being true. Play along judges
every chord occurrence against the chord that is sounding, and writing those
judgements down is the capture habit — arriving from the other end, without a
single recorded take or a `recognise()` pass.

So the blind-spot report is unblocked and becomes a `GROUP BY`. The vault stays
parked, because nothing here produces recorded MIDI. Transfer detection stays
parked unchanged, for the reason it was parked in the first place: its consumer,
the mastery gate, is still deleted, and it would feed a report and nothing else.

## Verify checks this repo, not the copies of it

`npm run verify` started failing on files nobody had written. Prettier walks
from the repo root, and the agent worktrees live at `.claude/worktrees/` —
inside it. Each one is a complete checkout, so the format check was reading
three copies of the tree and reporting style issues against files that are not
this repo's working copy of anything.

The obvious guess was that the copies had gone stale, and two of them had: both
sat at older commits than `main`, both were fully merged, and they are gone now.
But staleness was not the fault. The worktree actually in use failed too, on the
five tracked files under `.claude/`, and it was sitting at exactly the commit
`main` was on. Same bytes in git, different bytes on disk — the copies had CRLF
where the originals had LF.

That is precisely what `.gitattributes` is here to prevent, and it is not
broken. `git check-attr` reports `eol: lf` inside a worktree and git honours it
on checkout. Those files simply do not arrive by checkout: the harness writes
`.claude/` into a new worktree itself, and on Windows they land with CRLF. A
line-ending rule in this repo cannot govern a file git did not put there.

So the ignore entry is the fix, and removing the dead worktrees was only the
tidying. Deleting them would have shortened the error and left the failure
standing, because the worktree in use breaks the check too, and so would the
next one anybody opens. What `.claude/worktrees` says is that this repo's style
rules cover this repo's own tree, and not whatever working copies happen to be
nested inside it while somebody is working.

---

## The chart editor, and a slash that was already spoken for

Typing a tune in meant a text box that wanted pipe characters, a key whose
consequences were invisible, and a list of line numbers after saving. Four
complaints, one shape: **you could not see what it was going to do until it had
done it.** So the checking moved to the keystroke, and one thing that had been
quietly wrong for as long as the importer existed had to be fixed first.

### The slash was already taken

`C/E` used to store as `C`. Not an error — a wrong chord, silently, in a tune
about to be practised for an hour, and the songbook notes had to warn about it
in prose because nothing in the app could.

The cause was smaller than it looked. `AbstractChord` has carried a `bass` field
since M1 and `parseChord` has always read it; the only place it fell off was
`romanNumeral`, because a numeral had nowhere to put one. The slash was already
spoken for: `V7/vi` is the dominant of vi.

The two are told apart by which set of numbers follows the slash. **Arabic is a
bass degree, Roman is an applied dominant.** `I/3` is C over E; `V7/vi` is still
E7. Nothing already written changes meaning, which is what made this additive
rather than a migration of every stored chart.

### Measured from the key, not from the chord

`G/B` in C could be `V/3` — the chord's own third — or `V/7`, the seventh degree
of the key. It is `V/7`.

Every other numeral in this app answers the question "where in the key", and the
root of that same chord is already answered that way. Two different origins in
one symbol would mean reading `V/7` required knowing which half meant what. It
also reuses the accidental-handling that resolving a root already needed, which
is why `I/b3` spells correctly in every key without a second copy of that code —
the two now share `degreeNote`.

### A bass note the bass player ignores has not been stored

Storing the bass and stopping there would have been the same bug with a longer
reach: the chart says `C/E`, the walking bass starts the bar on C, and the
disagreement is now between the screen and the speakers rather than between the
sheet and the database.

`walkingBass` takes the named bass on the downbeat, and aims at the next chord's
named bass when it walks. The inner beats still step through the chord — a slash
chord is an instruction about the bottom of the bar, not a bar of one note.

### The checking moved to the keystroke

A bar is a cell. Under it sits the numeral it will be stored as, and that is the
whole answer to the written-key trap: the key is not a label on the form, it is
the thing every numeral is measured from, so changing it moves the numerals
where you can watch them. If they stop making sense, the key is wrong — which
was previously discoverable only by saving the tune and playing it.

Under the grid sits what comes back out again. That is what `check-chart.ts` has
always printed, and it needed to be somewhere a person could see without
knowing there was a script.

### One implementation, three callers

`editor.ts` is pure and holds all of it. The editor calls it to show you the
bars as you type. The server calls the same functions before writing, and
derives the numerals itself rather than trusting the ones the browser worked
out — a browser is not the authority on what a chord means. The songbook script
calls it too, and lost its own copy of the round trip in the process.

Deriving one answer from one source in three places is the only reason the
screen, the database and the command line cannot end up describing different
tunes. The script's previous copy was already drifting: it tokenised the source
itself to line the bars up, which worked only because a chart with problems had
been rejected before it got there.

That refactor closed a documented gap for free. `alt` is lost on the way _in_ —
`G7alt` parses as a plain `G7` — so a round-trip check provably cannot see it,
and the skill file said as much. Catching it by name in the shared module means
the script catches it now too.

### Drift refuses the save

The old form offered to "save the understood bars". The editor does not: a chart
whose bars come back as different chords is not a chart of that tune, and the
non-punishing tone this app takes with _playing_ has never applied to data
integrity. What changed is that refusing is now fair — the editor has already
told you which bar, what it became, and that there is a way to write it that
survives.

Nothing goes red, still. The report sits in muted ink like everything else here.
A chord typed wrong while writing a tune down is not a mistake in playing; it is
a sentence still being written.

### The pipe syntax is an input, not the interface

Pasting `| Dm7 | G7 |` fills the grid. It is how a tune arrives from an email or
a transcription, it is what the songbook skill produces, and it is faster than
clicking for anyone who can touch-type. Removing it to make a point about pipe
characters would have cost the fastest route in and fixed nothing — the
complaint was never the syntax, it was being made to type it blind.

### `slug`, `mode` and `notes` stopped hiding in a JSON column

The slug is how a chart is addressed in a URL and how the built-ins are told
apart from yours, and it lived inside `grid_json` — so the page read every row
on every load and filtered them in application code against a value the database
could not see. They are columns now, with the slug unique.

The generated migration would have added `slug` as `NOT NULL` with no default,
which cannot work on a table with rows in it, and would have left the values it
needed inside the document it was replacing. It is hand-written: nullable, then
filled from the JSON, then tightened. A row with no slug of its own takes one
from its id rather than colliding with another untitled chart.

No `user_id`. It belongs on this table and is left to M9, which creates the
`users` table and the accessor every owned query goes through. Adding the column
first would mean inventing half of that seam early, and guessing at the half
that is actually a decision.

## Two chords the model could not hold

Transcribing Resurrections turned up a failure the round-trip check is
structurally unable to catch. `Am(add2)` came back as `Am` and `Ammaj7` as
`Am7`, and the checker reported both as clean — because it compares the _parsed_
chord against playback, and the loss had already happened by the time it looked.
This is the same shape as the `alt` problem, which is why `alt` was called out by
name rather than detected: a chord that parses into a different real chord is
invisible to a check that starts from the parse.

The `alt` answer was a warning. That works when the chord is genuinely
unwriteable, and it was the wrong answer twice over here, because both of these
are ordinary chords that a chart is entitled to contain.

### A minor-major seventh is a quality, not a minor chord with a suffix

`m` then `maj` fell through to the minor token and the `maj` was consumed as
nothing. There was nowhere for it to land: the quality list had no minor-major,
and `SEVENTH_FOR_QUALITY` maps `min` to a minor seventh, so even a `7` extension
could only ever produce the G natural.

It is now a quality of its own, with its seventh in the base intervals rather
than in the extensions — the same treatment `dom` gets, for the same reason.
Take the seventh away and there is no chord left, only a minor triad, so the
seventh is not something the symbol might decline to ask for.

The numeral spells it out: `imMaj7`, not a case distinction. Roman numerals carry
major against minor in the case of the letters and have exactly one bit to spend
there, which the minor third has already taken.

### An added tone is not an extension

`Cadd9` and `C9` differ by the one note that makes `add9` worth writing. Every
rule about extensions is wrong for it — that they imply the seventh, that the
symbol names only the top one — so it is a separate field rather than an
extension with a flag beside it.

`add2` and `add9` are kept apart. They are the same pitch class, and the second
sits under the third while the ninth sits above the chord; a page that writes
`Am(add2)` should not get `Amadd9` back. That distinction only survives if the
interval list stays in pitch order, because `closeVoicing` walks it lifting each
note above the last — so a second pushed onto the end arrives at the keyboard as
a ninth. The list is sorted, but only when something has been added: everything
else already builds it ascending, and a sort that can only be a no-op is a sort
that can only introduce a bug.

Parsing strips `add` before anything else reads digits. Left in, the `9` of
`Cadd9` is found by the degree match and the chord becomes a dominant — with a
seventh, which is precisely the note being avoided.

### What is still silent

`maj` alone still means `maj7`, so `Emaj` stores a D♯ that was never written.
That one is not a loss the parser can be blamed for — both readings are real
chords and the symbol is genuinely ambiguous — so it is documented in the
songbook notes next to `alt` rather than guessed at.

## Licence

AGPL-3.0-or-later. Recorded here because a licence is the one decision in a
project that other people are entitled to have explained to them.

### What it does not do

Worth stating plainly, because the AGPL has a reputation assembled mostly by
people who wanted permissive terms and did not get them. None of the
following changes:

- **Self-hosting is free and unrestricted.** Run it on a laptop, a NAS, a VPS or
  a company server. Nothing is owed. This is the free tier and it stays the real
  thing rather than a crippled one.
- **Forking is free**, including hostile forking. If this project is run badly,
  somebody else may run it better with the same code, and that possibility is a
  feature — it is the accountability that comes with taking contributions.
- **Reading, learning from and contributing to it are unaffected**, and there is
  no CLA and no copyright assignment. Contributors keep their copyright.
- **Charging money is allowed.** The AGPL is not a non-commercial licence and
  never was.

The single obligation lands on one kind of user: modify it, run the modified
version as a network service, and you must offer your users its source.
Everyone else is where they were.

### The cost, and it is real

The AGPL deters companies from adopting the code, because many have blanket
policies against it. For a harmony trainer aimed at individual musicians that
costs nothing anyone will miss, but it is a real narrowing and pretending
otherwise would be dishonest.

Some contributors dislike copyleft on principle and will not send patches to an
AGPL project. At this size that is a handful of people at most.

### One codebase, no proprietary fork

A hosted instance, were one to exist, would run the same code as the
repository. No open core, no stripped community edition, no features held
back. Secrets live in environment variables, which is where they already
live.

This is partly principle and mostly arithmetic: a solo maintainer running a
public core and a private fork is a solo maintainer doing everything twice, and
the second copy is the one that rots.

## Somebody else's account

The fifth requirement is that the hosted instance be offered to other people.
It arrives after the four that produced M9 to M11, and it does something none
of those did: it puts a date on _later_.

`ROADMAP.md` has the plan — M12 for accounts, M13 for the subscription. What
follows is why the shape is what it is, including the place where it reverses a
decision recorded above and the place where doing nothing turned out to have
been right.

### The seam was built for exactly this, and holds

"Prepare for multi-user now, build it later" was written when the second player
was hypothetical. The temptation at the time was to build the whole of it — user
columns on twelve tables, an empty `password_hash`, a login form nobody would
use. What was built instead was a `users` table with one row and one accessor
that every owned query goes through.

That decision is now being tested by the thing it was made for, and it passes.
Nothing in M12 is a migration of work done wrongly; it is rows arriving in a
table that already exists, through a function that already resolves them.
`currentUserId()` stops being a constant and starts reading a cookie, which was
the entire claim. The columns deliberately not added are added now, in the
milestone that can finally say what they should mean.

The lesson worth keeping is narrower than "build seams". It is that a seam is
worth building when it is one function and one table, and not worth building
when it is twelve columns encoding twelve guesses.

### The room stops existing

Here is the reversal. The M9 analysis argued that the twelve pitch colours and
the wheel calibration are not preferences but measurements: they match coloured
stickers on real keys and a wheel somebody built by hand, so two players at the
same piano want them identical. The singleton keeps what belongs to the room.

That argument was correct and is now void, because it quietly assumed the two
players are in the same room. A subscriber in another country shares no
stickers, no hand-built wheel, no cable and no laptop with anybody. Hosting does
not answer the question of who owns a setting; it deletes the entity the answer
appealed to.

So everything moves to the player, including the two values recorded as
genuinely unresolved — latency is a property of one subscriber's cable, and how
wide a rolled chord may be is a property of one subscriber's hands. They were
flagged as needing a second player to decide them. A second player decided them
by existing, which is not how anybody expected that to be settled.

The singleton is not dropped. It changes job: it becomes the defaults a new
account is born with. The check constraint pinning it to `id = 1` was called the
cheapest possible outcome for the table that looked hardest to move, and it is
cheaper than that — the table did not need to move at all, only to be re-read.

### A definition is shared, data is not

The other question left open was whether the seeded skill graph is shared or
copied per player, and whether charts you typed in are visible to anyone else.
Both fall out of one distinction rather than needing a policy.

`skills` is the curriculum. It is seeded, never authored at runtime, identical
for everyone, and re-seeding matches on `code` so editing it never orphans
review history. That is a definition, and definitions are shared. `cards` are
generated from it as a ladder is climbed, at a rate that is personal, carrying
FSRS state that is the most personal thing in the database. That is data, and
data is owned.

The same cut settles a smaller thing M9 had got slightly wrong. `charts` was to
take a `NOT NULL` owner backfilled to the one existing player — but `db:seed`
writes the built-in forms, cycles and standards into that table, so the backfill
would have handed the shared repertoire to whoever happened to be first. The
column is nullable: null is built-in, a value is yours.

Charts you typed in are private for a blunter reason: a hosted service where a
stranger's tune turns up in your list is a bug. Sharing is a feature nobody
asked for, and this file has a long record of what happens to those.

### Family accounts are the first half of M12, on purpose

The second player stopped being hypothetical before public registration or
billing was useful: a few family members are enough to exercise different
ladder positions, schedules, palettes and playing records. That creates a useful
cut through M12. The data and credential model has to be real; the machinery for
unknown people does not.

So the first account release is invite-only. The operator provisions an email,
name and generated temporary password with `account:create`; there is no signup
page and no email provider. Passwords use the platform's scrypt with the full
parameter set stored beside each hash. The alternative was magic links, but
making mail delivery the only entrance to a family test would have introduced
the first external service before it could teach anything about the product.
Password reset email is still mandatory before strangers can register.

The old local player keeps the fixed UUID every existing row already names. The
accounts migration gives it a deliberately unusable placeholder credential,
backfills cards and sessions to it, and copies the singleton settings into its
`user_prefs` row. A valid pre-account cookie remains accepted only while that
player's revocation epoch is zero. Provisioning the owner bumps the epoch, so
the compatibility door closes by itself instead of becoming a permanent second
login system.

New accounts copy the singleton as a template and own everything that can move:
cards and their schedules, sessions and their blocks, the whole settings object,
custom charts, runs and badges. Child tables keep learning ownership from their
parent. That makes deletion structurally plausible now, but public M12 is not
declared complete until a real cascade test, export/deletion UI, reset delivery
and database-backed abuse limits exist.

### The record has to exist before the account can be sold

The most useful thing this exercise turned up is not in the plan for either new
milestone. It is that M9 was already load-bearing for the fee and nobody had
said so.

Streaks and badges still live in `localStorage`. Sell an account today and a
subscriber signs in on the laptop to find their badges are on the desktop — not
lost, but not theirs either, because they belong to a browser rather than to a
person. An account whose contents live in one browser is not an account, and the
money would be buying a login and a nicer URL.

So M9 stays first, and gains a second justification it did not have when it was
written for a single player who could not tell the difference.

### The provider sits behind a seam, and stays there

Provider selection is a commercial decision — cost, settlement speed, and the
tax mechanics of selling across borders all bear on it — and none of that
belongs baked into the schema. So `provider` is a column and `entitled()` is
a single function, and whichever provider ends up live behind them can change
without anything else in the app noticing.

What the seam has to hold onto regardless of provider: hosted subscribe,
change and cancel pages, so none of that UI is built or maintained here, and
a webhook-staleness guard, because retry windows are not something any
provider guarantees generously — see the next section.

The full comparison that led here — cost, tax treatment, which provider hosts
which pages — is commercial reasoning rather than architectural reasoning,
and it is tracked outside this repository. What earns a place in this record
is the seam, because the seam is what the rest of the codebase actually
depends on.

### Webhooks stop being the source of truth

One design consequence follows from keeping the provider behind a seam and
deserves its own note, because it looks like an implementation detail and is
not.

Some providers retry a failed webhook for days. Others give as little as half
an hour of tolerance for an endpoint being unreachable before giving up —
less than one bad deploy. An integration that assumes the generous case can
get away with treating the webhook as the only mechanism that ever makes the
local row true. One that does not assume it, cannot.

So the subscription row carries `checked_at` and is re-read from the provider
when it goes stale. Webhooks become an optimisation that keeps it fresh rather
than the sole path to correctness, and a missed event costs a lazy read
instead of a subscriber quietly losing access on a Sunday.

This would be the right shape on any provider. The narrower the retry window,
the less optional it is.

### Lapsing is read-only, and that is a tone decision

The scoring rules in this app drop silence rather than marking it wrong. The
profile refuses a daily streak because it would be the first thing here to tell
anyone off. A lapsed subscription is the same question wearing a suit.

So a lapsed account keeps signing in, keeps reading its own history, and keeps
being able to export all of it. What stops is starting a session and saving a
run. Nothing is deleted for non-payment and nothing is held hostage — an app
that has never once scolded anybody does not open its commercial career by
locking a year of practice behind a single missed renewal.

The free tier question answers itself for the same reason. The software is
copyleft, self-hostable and documented, so the free version already exists and is
the real thing rather than a crippled one. The fee buys somebody else keeping a Postgres
alive. Nothing has to be taken away from anyone to make it worth paying, which
is a comfortable position arrived at by accident, a long way back, by making the
thing open in the first place.

### What this costs the project, honestly

Two properties currently advertised stop being true, and they are worth naming
rather than letting the copy quietly change.

The first is that there are no external services. Accounts need e-mail — for a
reset, or for a magic link, but for one of the two — and that is the first
outside dependency this project has ever had. It sits on the path into an app
somebody has paid for, which is why passwords are recommended over magic links:
a password degrades better on the morning the mail provider is having a bad day.

The second is bigger and is the actual price of admission. "Your practice data
belongs on your machine" stops being a promise about everybody and becomes a
promise about self-hosters. Other people's practice history lands in a database
someone else is responsible for, which is what a controller of personal data is,
and it brings backups that have been restored at least once, an export, a
deletion that actually deletes, terms, and a privacy policy. The export and the
deletion are built in M12 rather than left to the legal page, because a right to
erasure implemented as a promise in prose is a schema bug with good manners.

The landing page currently sells the opposite of all of this — _one musician per
instance_, _no user accounts_ — and none of it is edited until M12 ships, per
the rule that the app must not hint at what it cannot do. The replacement keeps
both halves true and apologises for neither: run it yourself, or let somebody
else run it for you.

## M9 and M10 — the record, and the page that reads it

The plan is deleted from `ROADMAP.md`, per that file's own rule. What follows is
what building it actually taught, which is mostly the places where the plan was
right and one or two where it was not.

### The local player has a fixed id

Not in the plan, and it removes a whole class of problem. The seam needs a
`users` row for the foreign keys to point at, and the obvious way to make one is
`gen_random_uuid()` in the migration. The obvious way is wrong here: cookies last
ninety days, `verifyToken` names a user in the payload, and a database rebuilt
from scratch would hand out a new id — so every cookie in circulation would name
a row that no longer exists, and the first insert after that would fail on a
foreign key rather than on anything a person could read.

So the local player is `00000000-0000-4000-8000-000000000001`, written once in
the migration and once in `user.ts`. It is the same trick as pinning `settings`
to `id = 1`, for the same reason: there is exactly one of these, the value is
recognisable on sight in every foreign key, and `currentUserId()` needs no query
at all to resolve a claim. A constant duplicated in two files with a comment on
each beats a lookup on every request that can only ever return one answer.

### `verifyToken` returns a claim, not an id

The plan said it would return "the id or null instead of a boolean". It cannot,
quite, and the reason is the one requirement that mattered most: **nobody gets
signed out by this change.** A cookie minted before M9 carries a timestamp and
no user, and it is a perfectly good session — so there are three outcomes, not
two: refused, valid and named, valid and naming nobody.

It returns `{ userId: string | null }` or null. The payload is signed whole
rather than in halves, so the user and the timestamp cannot be swapped
independently; there is a test for exactly that, because it is the kind of thing
that is obviously fine until it is obviously not.

`event.locals` carries the raw claim and `currentUserId` is the only thing
allowed to resolve it. That is not ceremony — it is the difference between one
place to change when accounts land and a search across every query.

### The migration has to know which charts were built in

`charts.user_id` is nullable, and the null means something: shared repertoire,
seeded from code. A value means yours. The plan settled that. What it did not
say is how the migration tells one from the other in a table that already holds
both, and the answer turns out to be unpleasant in a way worth recording: it
hardcodes the eighteen built-in slugs.

The alternatives were worse. Leaving every existing chart null would have made
the tunes somebody typed in read as built-in for ever — invisible to the owner
query today, and handed to a stranger on the day accounts land. Discriminating
on `style = 'custom'` does not work, because half the built-in standards are
`custom` too. A migration is a statement about what was true at one moment and
it only runs once; a list of slugs correct at that moment is exactly the sort of
thing it is allowed to contain. It ran, and it claimed three charts and left
five shared, which is the right answer.

### A run ends when the transport restarts, not only when it stops

The plan said one row per run of the transport, and the page said a run is one
press of play to one press of stop. Those agree until you change the chart or
the loop while the music is going, which calls `track.start()` again — the form
returns to the top and the tally on screen is cleared, because what was counted
is not part of what follows.

One row records one chart in one key at one tempo. A row spanning a chart change
could not honestly say what it was played over, so those moments end a run and
begin another. That is not bookkeeping pedantry, it is the row's own claim being
kept true. It also means a sitting spent drilling two bars produces several rows
rather than one, which is a better description of the sitting than one row would
have been.

A run is written only if the transport actually ran for a second. Below that
nothing was played and nothing was heard, and a row saying otherwise is a
double-tap of the play button pretending to be practice.

### `best` is gone, and the reconciliation went with it

`parseRecord` used to reconcile a stored `best` against the badges, because the
two could disagree and the badges were the harder evidence. That code is
deleted, not fixed. A streak cannot outlive the transport, so `MAX(best_streak)`
over the runs is the only answer and there is no second copy to argue with it.
The done-when asked for the two to agree without reconciliation code; they agree
because there is nothing left to reconcile.

The shelf does show the run under way against both bests, which is not a stored
value but a `Math.max` against the streak in progress — otherwise landing a new
personal best means watching the shelf quote the old one for the rest of the
sitting.

### The outbox merges, and settles by id

Local storage stopped being the record and became a write-through cache. The
interesting part is not the caching, it is what happens when a post fails.

Everything waiting merges into one flush rather than queuing as separate posts,
because a sitting spent offline should arrive as one request and the far end
treats replays as no-ops anyway. And what is cleared afterwards is exactly what
was accepted, matched by id, rather than the whole key — because a run that
finished while the previous post was in flight would otherwise be thrown away,
and that is precisely the sitting where somebody is playing hard enough for it
to matter. There is a test named after that case.

The badges that lived only in a browser reach the record the same way: on the
first load after this shipped, anything the cache knows and the database does
not is queued as a badge with no run. The unique constraint means doing it on
every load costs nothing after the first, so there is no migration flag anybody
has to remember to remove.

### The profile counts chords, not minutes, and says so

The plan asked for "hours by key and by chord quality, straight out of
`chord_attempts`". It cannot be done honestly. A run knows how long it lasted; a
chord does not. Splitting a run's minutes across its chords by count is an
estimate, and the done-when for this page is that none of its numbers is one.

So the panel reports chords judged and how they went, and a sentence on the page
explains why it is not minutes. That is a smaller claim than the plan made and a
true one, which is the trade this project keeps making. Everything else survived
intact: the clock counts the transport running and not paused plus practice
blocks that finished, and "tunes practised" counts a chart something was played
over rather than one opened.

`practiceTotals` filters on no user at all, and that is deliberate rather than
forgotten. `sessions`, `session_blocks` and `reviews` were left without an owner
because each poses a question that cannot be answered without a second player.
There is one player, so it is one player's total, and the query lives in one
place so that the day it stops being true there is one thing to change.

### Two guards that are not needed today

A chart id arriving with a run is checked against the charts that caller owns,
and the delete action scopes to the owner rather than trusting an id off a form.
Neither can currently be violated — there is one user — and both are here
anyway. "It happens to be true" and "the database will not let it be otherwise"
are different guarantees, and the second is the one M12 will be glad of.

### What a badge now knows

It records the key it was won in, which the old one did not. A badge carried in
from local storage gets an empty key rather than a guessed one, and the shelf
simply omits it. Inventing a plausible key for an old badge would have been the
one thing the colour rule has always refused to do: nothing on a badge is made
up, which is why its colour is the pitch class of the chord that clinched it
rather than a tier.

## The profile earns its colour, and the instance goes public

Two changes on the way to a deployed instance: the profile stopped being a wall
of grey numbers, and "there is one player" stopped being a thing that merely
happened to be true.

### Colour on the profile is derived, never decorative

The first version of the page was deliberately monochrome, on the grounds that
hue means pitch everywhere in this app and cannot be handed a second meaning. It
was right about the rule and wrong about the conclusion, and the mistake is
worth writing down because it is an easy one to repeat.

**A key has a tonic. A tonic is a pitch.** Colouring the by-key bars by their
tonic's swatch is not a second meaning for hue, it is the first one, applied
where it happens to be useful — and it makes the panel say something the numbers
did not: a row of greens really is a lot of time on F. The old comment claimed a
bar chart of keys would make hue mean "row". That was simply a misreading of the
app's own rule.

The rule then does the rest of the work, and it does it by refusing things. A
chord quality has no pitch, so those bars are drawn in weight — the same
language the note spread already uses on the play-along page. Landing a chord is
not a pitch, so the landed/part/missed meter is weight too. Nothing on the page
is coloured because the page looked bland; every colour on it is a pitch, and
the greyness of the rest is the rule holding rather than an oversight.

### Twelve swatches say more than the panel under them

The addition worth having is a strip of the twelve keys in circle-of-fifths
order, each filling with the chords judged in it. Modes fold into their tonic,
because B♭ major and G minor are the same seven notes under the hands and the
question being answered is which corners of the keyboard you have been in.

It needs no prose. Five pale outlines in a row is the blind-spot report arriving
about a milestone early, and it arrives without telling anybody off — an unplayed
key is drawn as an empty socket, exactly like an unearned badge, rather than as
a gap with a number attached to it.

The swatches stand upright and fill from the bottom rather than lying on their
sides. Twelve horizontal bars sorted by length is a ranking, and a ranking is
the wrong idea here: no key is supposed to win.

The panel hides itself until something has been played along, which is the
ladder-versus-cabinet rule applied once more. Six empty sockets under a tune are
a ladder — they say twenty is next and fifty exists. Twelve empty keys shown to
somebody who has only ever done practice sessions are a wall of things they have
not done, which is the one thing this page must never become.

### The log stores keys the way the schema says to

`chord_attempts.local_key` was being written by `formatStudyKey`, which produces
`B♭ major` — a display string with a real flat sign in it. The schema's own
conventions say a key centre is `C`, `Eb`, `F#`, and that spelling has to
survive a round trip through the database. `B♭ major` does not: `parseKey`
cannot read it back, so nothing could tell which pitch class a row was about,
which is exactly what the colouring above needs.

It writes `formatKey` now — `Bb`, `F# dorian` — and the profile parses it and
prints it with the accidental. The bug was invisible for as long as the column
was only ever shown as text, which is the usual way a violated convention gets
noticed: not when it is broken, but the first time something tries to use it.

### One player, enforced rather than observed

`currentUserId` used to hand back whatever the cookie claimed, falling back to
the local player. That was safe by circumstance — the server mints every token
and always names the same user — and circumstance is a poor thing to rest on
once the instance is deployed and the file is one edit from meaning something
else.

It now collapses every claim to the local player. Nothing creates a user row, no
route registers anybody, the migration seeds exactly one, and so a cookie naming
somebody else is not a user; it is a string. Honouring it would have meant the
number of accounts this app supports was decided by what happened to be in a
browser. There are tests, and they are written so that they fail when M12 lands
— which is the reminder that `SECURITY.md`, the README's opening claim and the
landing copy all have to change in the same release.

**No sign-up exists anywhere in the app, and that is the decision rather than
the absence of one.** Hosted accounts are not open, the legal and financial
questions behind them are not settled, and a page that says "coming soon" is
still a page hinting at something that does not exist. The demo's only exit
stays "run it yourself", which is a real offer and has been since the licence
moved.

### A flush is bounded as a whole

The endpoint capped runs per post and chords per run, which multiply: a hundred
runs of twenty thousand chords is two million rows in one transaction. The cap
that matters is the one spent across the whole post, oldest run first, and runs
past the budget are still written — losing the chords off the end of a long
sitting is a smaller loss than losing that the sitting happened, and the run's
own totals do not depend on its attempt rows.

## Grooves

### A feel was two things wearing one name

`Feel` was `'swing' | 'straight'`, and it did exactly one honest job: it moved
the offbeat eighth from halfway through the beat to two thirds of the way. Then
it did a second job it had never been given, which was to stand for the whole
rhythm section. There was one drum pattern — a ride cymbal playing
spang-a-lang — one bass player, who walked, and one way of comping, which was
sparse and pushed. Picking "straight" got you that same jazz trio with the
eighths evened out.

So a pop tune played over this app arrived with a walking bass and a ride
cymbal, and there was no control anywhere that could do anything about it. The
two chips were not restrictive because there were only two of them. They were
restrictive because they were the wrong noun: a subdivision was being asked to
name an arrangement.

The feel is still a feel and still means the one thing. What the player picks is
a **groove** — a kit, a bass style, a way of comping, and the feel those are
played with. There are eight: swing, straight, shuffle, rock, pop, ballad, bossa
and funk. The first two keep their names, because those names were never wrong
about the music, only about their scope, and because a preference or a logged
run written before this existed still means what it said.

### The bass had to move before anything else would

Changing the drums alone would have got nowhere. A backbeat over a walking bass
is a jazz trio with a rock drummer sitting in, which is a worse noise than
either. So `bass.ts` gained four lines to sit beside the walking one: roots held
for the whole chord, root and fifth in two, the root–fifth–sixth–fifth boogie
that is most of what a blues bass player does, and roots on every beat with an
eighth-note pickup into the change.

`walkingBass` was not touched. It is the only line here with somewhere to get
to — the one that has to know what chord is coming — and it had tests that were
worth keeping green as evidence that nothing about the jazz grooves moved.

What did move is how long a bass note is held. Every note used to last 0.86 of a
beat, which was right when there was a note on every beat and nothing else. A
ballad's root has four beats to itself, and 0.86 of one would have been a bass
player playing staccato with three beats of silence after each note. The
duration now comes from the gap to the next note, which yields exactly 0.86 for
a walking line and holds everything else for as long as it is supposed to ring.

### The voicings are the same in all eight

The comping styles differ in rhythm and nothing else: when the chord is struck
and how long it is held. It is tempting to give rock its triads back with the
root in them, but the bass has the root in every groove here, and the reason the
comp is rootless is the bass, not the genre. A groove is a rhythm. Making it a
voicing rule as well would have been two changes hiding in one word again, which
is the mistake this whole section exists to undo.

### A chart says what it is

A tune needs more than a chord grid to arrive as itself. The blues opened at 120
in swing, which is a blues nobody plays; a pop tune typed in by hand opened as
jazz in C whatever key it was written in. So `charts` gained `default_groove` and
`default_key` beside the `default_bpm` it already had, and choosing a chart now
brings all three.

The key is the interesting one, because it is the only one that is sometimes
absent and the absence means something. A form has no key: a twelve-bar blues is
a twelve-bar blues in all twelve, and dragging the key back to C on the way past
would undo the one setting a practising musician most often makes deliberately.
So `default_key` is null for every built-in, and null is the claim rather than a
missing value. A song does have a key, and it is the key you wrote the chart down
in — which the editor already asked for, to decide the numerals. Storing what it
had rather than asking again is one fewer field and one fewer chance to
contradict yourself.

Three new forms come with it, because eight grooves and nothing to play them
over is a control panel rather than a feature: the four-chord loop, the doo-wop
turnaround, and the ♭VII rock vamp. All three are generic devices in the sense
the file already means it — nobody's composition, and the raw material of a few
thousand of them.

### A column called `feel` holding `'rock'`

`play_runs.feel` was renamed to `play_runs.groove`, by rename rather than by
drop and re-add, so every run already logged survives with its swing or straight
meaning exactly what it always did. The endpoint reads `groove` and falls back to
`feel`, and the player reads both out of `localStorage` the same way — a browser
can be holding an unflushed run or a set-up sitting written by the old page, and
losing an evening's playing to a renamed field would be a poor trade for a
tidier column name.

### The one drop, which is mostly a silence

Reggae is the ninth groove, and it is the one where the defining gesture is
something that does not happen. Beat one has no kick and no snare on it — the
kick and the snare land together on three instead, and the hole where the
downbeat should be is what the name is about. Put a kick on one and it is a slow
rock tune immediately.

The hi-hat plays eighths with the offbeat _louder_ than the beat, which is the
other half of the lean. That is one number, and it is the difference between
this and the ballad kit.

The comp earns its own style rather than borrowing one. The skank — a short
chord on every offbeat and nothing anywhere else — is the most recognisable
single thing in any groove here, and it is also the reason this is the one
groove whose note tells you to turn comping on. Comping is muted by default,
correctly, because the usual reason to run a backing track is to comp for
yourself. A reggae backing with the comping off is a bass and a drummer and no
reggae.

The bass rests on three, where the drums are, so the two interlock instead of
doubling. It does not rest on beat one, though plenty of real reggae lines do:
a backing track has a job a record does not, which is that the chord has just
changed and you have to be able to hear what it changed to. That is a deliberate
departure from the idiom and it is the only one here.

### An edit action, and a slug that does not follow the name

Charts could be created and deleted and nothing else, which was survivable while
the only thing a chart carried was a tempo and was suddenly not once it carried
a groove and a key as well. Getting the groove wrong and having to delete the
tune and type it in again is not a workflow.

So `update` exists, and `create` and `update` now read their submission through
one function. That is not tidiness for its own sake: the validation is the part
that decides what a chord means, and two copies of it would eventually disagree
about a chart depending on which button was pressed.

**The slug is frozen at creation and stays frozen through a rename.**
`play_runs.chart_slug` and `badges.chart_slug` are strings rather than foreign
keys — deliberately, so that a run over a built-in has something to point at —
which means a slug that followed the name would orphan every run logged and
every badge won on a tune the moment somebody fixed a typo in its title. The
name is what you read; the slug is what the record is filed under; those are
allowed to differ, and here they have to.

The update is scoped to the owner and not just to the id, exactly as `remove`
already was. An update that trusts an id from a form is the same bug as a delete
that does.

### A chart has to come back out as something readable

A chart goes into the database as Roman numerals and the editor works in chord
symbols, so opening one for editing means realising it back — through
`realiseChart`, the same function the player uses to put a chart into a key, in
the key it was written in.

The round trip is the whole of this feature's correctness, so it is tested
rather than assumed: every chart, in all twelve keys, out to symbols and back to
numerals, has to play the identical chord in every bar. Two hundred and fifty
assertions for a button, which is the right number for a button that silently
rewrites your chords if it is wrong.

The test asserts on the chords and not on the numeral strings, because those are
not the same claim. `charts.ts` writes a diminished chord by hand as `#iv°7` and
`romanNumeral` produces `#ivdim7`. Both resolve to F♯dim7. Asserting the strings
match would be asserting about spelling and would fail over a difference nobody
can hear — and the second test covers what that leaves open, which is that the
round trip is a _fixed point_: whatever normalising happens, happens once.

### A refused save used to lose the grid

The editor's own comment said a refused save comes back with what was typed so
nothing is lost. The chords were not among the things it came back with — the
failure payload carried the name, key, mode, tempo and notes, and `initial.text`
was never set by anything. Type in thirty-two bars, get one bar wrong, and the
save is refused and the thirty-two bars are gone.

It carries the grid now, rebuilt in the shape `parseIntoGrid` reads. It carries
the chords **as typed** rather than as read back, because telling somebody that
bar three would come back as a different chord and then replacing bar three with
that different chord is the editor arguing with itself.

## Words

### Two traditionals, and a category that says why they are here

`charts.ts` lets in public domain standards on one condition: US publication in
1930 or earlier, with the year recorded on the entry so the claim can be checked
rather than taken on trust. Mango Walk and Linstead Market are Jamaican folk
songs. They have no author to credit and no first publication to record, so the
field that exists to make the claim checkable had nothing true to put in it — and
inventing a year to fill it in would have been the exact opposite of what that
field is for.

So they go under a category of their own. `traditional` **is** the claim, in
place of the year: these are nobody's composition in the same way a twelve-bar
blues is nobody's, and saying so plainly is more honest than a number that looks
like evidence and is not.

Both open in `reggae`, which is an anachronism and a deliberate one — they are
mento tunes and predate the groove by decades. It is what they were asked for
and it is what they sound good over.

### The words go under the bar, and the bar is already lit

A chart sheet aligns words to chords. That alignment is the only timing anybody
actually wrote down, so it is the only timing this stores: a fragment per bar,
lighting up when the bar does.

Spreading those words evenly across the bar's four beats was the obvious next
thing and would have been worse. Nobody sings evenly. A cursor stepping word by
word would look more precise while drifting away from where the singer is
actually going, and a practice tool that invents the one quantity its user is
listening for is not being helpful, it is being confident. Bar-level is what the
data supports, so bar-level is what is drawn.

It costs almost nothing to render, which is the sign it was put in the right
place: `is-now` is already on the bar for the chord highlight, and the lyric line
simply reads it. There is no second highlight, no second clock, and nothing new
to keep in sync with the transport.

**A chart with no words draws nothing at all.** Not an empty row, not a
collapsed one — the markup is not emitted. The requirement was that an
instrumental look exactly as it did before lyrics existed, and the only way to be
sure of that is for there to be nothing there. Within a chart that _does_ have
words, a wordless bar still gets its line, invisible, so the row keeps a straight
baseline instead of the bars jumping about at different heights.

### The format a song actually arrives in

Nobody hands you a grid and a separate list of lyrics. They hand you chords
spaced out above the words, which is what a songbook, a forum post and an email
from the person you are playing with all use — so that is what the editor takes.

A chord's column in the line above is a claim about which word it lands on.
Turning that claim into "these words belong to this bar" is the whole of
`lyrics.ts`, and the one piece of judgement in it is that a hand-typed column is
approximate: it is eyeballed, often against a different font from the one you are
reading in, so a chord very often sits a character or two inside the word it
belongs to. Cuts snap to the nearest word boundary, which is what turns
`did a-tel|l me` into a split a person would have made.

Two things this refuses to do. It will not read a line as chords unless _every_
token on it parses as one, because "A man walks in" is not a bar of A. And it
will not claim a lyric line twice.

Faithful is not the same as right. Where a sheet's spacing is loose the split
lands where the sheet said, not where the tune goes — the words for both
traditionals here were placed by ear rather than by the column arithmetic. The
editor shows every fragment in an editable box for exactly that reason: the
parser gets you most of the way and then you fix the two bars it got wrong.

### One filter for the chords and the words

`gridToRows` drops empty bars, and empty rows after that. The words have to be
dropped in precisely the same places or every lyric after the first blank bar is
sung over the wrong chord — a bug that would be silent, would only show up in the
middle of a tune, and would look like a transcription mistake rather than a
missing filter.

So the lyric rides on the bar through `readGrid` rather than travelling beside
it, and `lyricsToRows` and `gridToRows` share the function that decides which
bars survive. They cannot disagree, rather than merely being written today in a
way that agrees.

### `vii` could not say "minor"

Adding a reggae tune with a G♯m in A major turned up a round-trip bug that had
been sitting there since charts were first stored as numerals. `romanNumeral`
wrote it as `vii`; `chordFromNumeral` read `vii` back as the key's own chord on
the seventh degree, which is diminished. G♯m went in and G♯dim came out.

Both halves were behaving as designed. A bare lowercase numeral _should_ take
its quality from the key — that is what makes `ii` and `vi` readable without a
suffix, and it is what every chart does. The gap is the one chord the convention
has nowhere to put: a plain minor triad on a degree whose diatonic chord is
diminished.

The fix is on the writing side. `viim` already read back correctly, because a
suffix naming a quality wins over the key's — so the analyser now spells the
minor, and only in the case that needs it. Reading is unchanged, which matters:
changing the reader would have quietly re-pointed every `vii` in every chart
already stored, while writing more explicitly can only ever add information to
charts written from here on.

The drift check caught it before anything was written, which is the entire
reason that check runs before every save and refuses the chart rather than
warning about it. It is the third time now it has stopped a wrong chord rather
than a crash.

### The songbook script had been writing charts nobody could see

`add-chart.ts` predates the migration that made `charts.user_id` mean something,
and it never set one. Null used to mean nothing in particular; since that
migration it means **built-in and shared**, and the play-along page fetches your
charts by owner. So every chart added with the script went into the table, was
never shown under Yours, and would have been handed to a stranger on the day
accounts land.

It writes the local player now. The same edit gave it the two things it had also
fallen behind on — a groove and a home key — and taught the check script to
print the words under the bars they are sung over, because a split in the wrong
place is not an error and nothing downstream will ever complain about one.

## M15 — the practice room, rebuilt around the band

The plan is deleted from `ROADMAP.md`, per that file's own rule, and the status
is in the README table. What follows is what building it taught over five
phases — including the three places the plan was wrong, one of which the record
had already answered, and one musical bug that was caught in review rather than
by a test.

The milestone started as four complaints about daily use, stated plainly: the
session orbits one subject, it ends too easily, tomorrow looks like today, and
half of it is a worse version of a page that already exists. All four were true,
and the useful thing about them is that every one of them turned out to have a
cause in the code rather than in taste.

### Four complaints, and a cause in the code for each

**One subject.** `startOrResume` narrowed every drill to a single skill code on
every path, _including the default_. `focusSkills` was always exactly one entry,
so twenty minutes orbited a rung holding between one and seven facts, asked four
ways. The narrowing had been written as a courtesy — a chosen focus narrows the
drills — and nobody noticed it also applied to the day nobody chose anything. A
courtesy applied to a choice not made is a cage.

**Ends too easily.** Blocks were sized by a timer and filled from the FSRS due
pile, and FSRS exists to make that pile small. A well-run deck has almost
nothing due, so "Nothing due for this block today" was the _normal_ sight and a
twenty-minute session could be clicked through in three. Worse, the timer
measured nothing: no block ever ended because of one. The scheduler was doing
its job; the session had been built as though the scheduler's leftovers were a
syllabus.

**The same thing tomorrow.** Composition was static — six blocks, same order,
same copy, forever — and the only input that varied was the due pile, which
varies towards _less_. The one block named for novelty showed the same rung text
every day until the ladder was advanced by hand on the home page, which made it
the most repetitive thing in the app.

**Already practised elsewhere.** The warm-up asked `see_play`, and a chart on
the play-along page _is_ `see_play` with a rhythm section behind it and
chord-by-chord judging in front. "Name what you play" was `/play` with a timer
on it. "Apply it" embedded `BackingControls`: `/backing` with fewer knobs, no
scoring, no streaks, no badges and no record. A player who drifts to the better
page and skips the section is not lazy, they are correct, and a practice feature
that is rational to skip is a bug in the feature.

### If the band can ask it, the band asks it

That is the whole principle, and everything else in this milestone is a
consequence of it. The drill room keeps only the questions the band cannot pose:
**the ear**, because the transport never plays you a chord and waits; **the
name**, because the chart names everything for you and never asks you to;
**the function**, because a chart shows symbols and never numbers; and
**coverage**, because total freedom is how twelve keys become four.

Everything else stopped being a block beside the band and became a **mission on
the transport** — the real play-along page, under a constraint, with a goal that
can be missed. That also ends the two-currency problem the app had grown without
naming it: practice used to mint review rows nothing celebrated, while playing
deposited into the record, the streaks and the badges. Now both go to the same
place.

### The session was founded before the band existed

The root mistake is historical rather than anybody's judgement, and it is worth
writing down because it is the shape of mistake this project will make again.
The session engine was designed at M5 as the centre of the app. The rhythm
section did not exist yet. M7 and everything after it — scoring, streaks,
badges, the record, grooves — made `/backing` the centre, and the session was
never re-founded on it. It kept being extended, correctly, on foundations that
had quietly stopped being true.

The lesson is not "rewrite more often". It is that when the centre of an app
moves, the things built around the old centre do not become wrong loudly. They
become wrong by still working.

### The 70% bar was wrong, and the record said so before a mission was played

The plan proposed _land 70% of guide tones over two choruses_ and said to tune
it once missions produced rows. The record could answer sooner, and it did:
**813 chord attempts across 19 runs were already there, and 92% of them landed
every guide tone.** Across the seven runs long enough to mean anything — twelve
attempts or more — the median run landed 93%, the lower quartile 81%, and
exactly one run in the whole record fell below 70%.

So a 70% bar was not a goal. It was a thing that happens anyway, and a goal that
cannot be missed teaches nothing and celebrates nothing. The bar is 85%, which
sits above the lower quartile of comfortable playing and below its median: a run
in a key you know at a tempo you like clears it, and a mission — which is by
construction neither — has to reach for it.

Two things about those figures argue against ever calling this settled, and both
are written beside the constant rather than left here. **All 813 attempts come
from two keys**, C and A; the other ten hold none at all, so the high percentage
is what a familiar tune in a comfortable key sounds like. And **tempo has moved
the rate further than key has** — the blues at 140 lands 69–81% while rhythm
changes at 100 lands 92–94%, in the same key. If the first month of mission rows
clusters under the bar, 80 is the number the record already argues for, being
the top of the only uncomfortable-conditions band it holds. That is one edit, in
one place.

Two smaller things are worth noticing about this having happened at all. The
figures came out of a `GROUP BY` over `chord_attempts` — which is the blind-spot
report from M6, doing its job a phase before it was scheduled to exist. And the
coverage number is the milestone's own premise, quantified: two keys out of
twelve, 19 runs against 8 reviews. The exercises were not being skipped because
practice is unwelcome. They were being skipped because the band is better
company.

### A single percentage is the wrong shape, so a verdict carries its context

Given that tempo moves the rate further than key does, no single global
percentage is the right shape for this goal whatever number is chosen. That is
an argument for a bar _per context_, and a bar per context cannot be fitted to a
bare boolean after the fact — so every `Verdict` carries the key, the tune and
the tempo it was reached in, from the first one written. The constant is a
placeholder that knows it is one, and the rows being collected around it are the
ones a later pass will need.

### Scales stayed in the ear pool, against the plan's recommendation

The plan left open whether the ear task should ever play sequences and
recommended chords only. It was overruled — by another line of the same plan.
The done-when says _a brand-new account's first workout is playable start to
finish with C major material only_, and a brand-new account owns exactly one
rung: the C major scale. Chords-only ear material would have left that account
with nothing to hear at all, on the very first morning, which is a worse failure
than an inelegant question.

It costs less than it looks. `directionsForRung` already refuses to ask a scale
to be _named_, so the only thing that can be posed is "listen, then play it
back", and being asked to play a scale back is a fair question. Where a plan
contains a recommendation and a constraint that contradict each other, the
constraint is the one that was reasoned about hardest.

### `play_name` was already asking the degree question

The plan justified the new `degree_play` direction on the grounds that "seeing
A♭ and producing A♭ is spelling, while seeing IV of E♭ and producing A♭ is
harmony", and treated the question as one the app had never asked. It had. A
triad or seventh card carries no `detail`, so `pose` fell through to
`payload.degree` — and `play_name` on a numbered chord had been showing a bare
`IV` and asking you to play it and name it, for as long as the ladder has
existed.

`degree_play` still earns its place, on narrower and more honest grounds than
the plan claimed:

- **The key travels with the question.** A workout's function task crosses keys
  by design, so `IV` on its own is not a question. `IV — E♭` is.
- **It is generated only where a degree exists**, item by item rather than rung
  by rung, so nothing gets asked a numeral it does not have.
- **It is weighted differently.** `play_name` sits at 1.6 as the weakest link;
  `degree_play` at 1.3, just behind it. They are two questions with different
  answers about the same chord, and the scheduler now knows that.

Being wrong about the novelty is not the same as being wrong about the feature.
It is worth recording because the plan's argument would have been quoted later
as though it had been checked.

### A degree prompt that routes around the scheduler answers to nobody

The composer's first version built degree prompts by walking `itemsForRung` over
everywhere the ladder had reached. It was quick, it worked, and it was wrong:
a prompt invented at composition time is never due, never graded and never
recorded. The same plan that asked for `degree_play` asked for its entry in
`DIRECTION_WEIGHT` in the next breath — and a weight means nothing to something
that never passes through `selectDue`. Making a card direction and then routing
around the scheduler is two decisions contradicting each other.

So degrees are generated in `cards.ts` like every other question and the
function task is a queue of card ids exactly as the ear task is. What survived
from the first version is the round-robin: the queue spreads across keys,
because a numeral is the one thing in this app that means the same in all twelve
of them, and eight `IV`s in one key is a spelling drill wearing a numeral. A key
holds twenty-two numbered chords once its sevenths are up, so taking the first
eight of a flat list would have rebuilt the milestone's opening complaint inside
the task meant to answer it.

### "i — C" would have been a wrong question with the right answer behind it

Caught in review, not by a test, and it is the most musical bug in the
milestone. The relative-minor rung holds a scale and three triads. The triads
are filed under the C stage, because that is where the rung lives — but their
numerals are numerals of **A minor**. Posing them against the card's own key
would have asked for "the i chord of C", accepted A minor as the answer, and
recorded a correct review against a question that was false.

The fix is `degreeOf` on the item: the key a degree is counted from, when that
is not the stage's own. The prompt uses it where it exists and the card's key
otherwise. The general shape is worth keeping in mind — a rung is not
necessarily uniform, so the _item_ gets a say about what can honestly be asked
of it as well as the rung, which is also what stopped the A minor scale being
asked which numeral it is.

### `Goal` lives beside the evaluator, not beside the composer

A departure from the plan's letter, and a forced one. `Goal` and `describeGoal`
were written in Phase 1 in `session/workout.ts`. The page that has to _show_ a
goal is `/backing`, and no route may import the workout composer — a route
pulling in composition before the pages were rebuilt would have wired up half a
milestone and made Phase 3 unshippable on its own.

They moved to `practice/goal.ts`, beside the evaluator that answers them, and
the dependency now runs one way: `workout.ts` → `goal.ts` → `match.ts`. The
evaluator itself judges no notes; every landing it reads was decided by `judge`
and every percentage it quotes comes out of `add`, `accuracy` and `coverage`. A
second opinion about what counts as a landed chord is the one thing that file
must never grow.

### Completion replaced the clock, and a short pool cycles rather than ending early

Timers may still bound a task from above; nothing ends because of one. The
harder half of that promise is the queue: "the task ends at the count, never at
pile-empty" is only true if there is always something to ask, so the ear task
falls through due, then near-due, then anything already reached. Fresh material
sits at the _back_ rather than in the due pile, because a card met this morning
has no business outranking review work that is actually owed.

Even that runs out. An account three days old owns four ear questions in total,
so the pool cycles — at most three passes over it. Ten questions from four cards
is ear training; ten from one is a punishment, and four and a shrug is the bug
being fixed.

### A block names its task by kind and position, and the six old names are history

`session_blocks` is keyed by session and type, and a long workout holds two
missions, so the kind alone cannot say which one finished. The position can, and
the kind stays in the name so a row read on its own still says what it was:
`mission_2`, `ear_0`.

`block_type` is text narrowed by a union rather than an enum, which is what made
this free — and it is also what makes the deletion safe. The six original names
are still readable and no longer writable, and the code says which is which:
`LegacyBlockType` holds them with a comment explaining that they are rows and
not vocabulary, `BlockType` is the union the column carries, and `beginBlock` and
`finishBlock` take a `WorkoutBlockType` and nothing else. The hours those blocks
hold are still counted by the profile, unconditionally, because they happened and
no rebuild gets to revise them. Anyone who finds `LegacyBlockType` and reads it
as dead code will fail a test named for exactly that mistake.

### The day stopped having a maximum

What is in flight is the latest unfinished workout, not today's session.
Finishing one used to end the day, because the query that found a session asked
for one started since midnight and the page had nothing else to offer. A day has
no maximum, so the question is now "is there one open", and the answer to "I
have finished" is a fresh workout rather than a sentence telling you that you
have practised enough. This app has never told anyone off, and it does not start
by congratulating someone into stopping.

There is still no daily streak, and that was never reopened.

### What the deletion removed, and the one thing it could not

`plan.ts` and its tests are gone, and with them the proportional `SHAPE` timer
model, `SECONDS_PER_CARD`, and the four block types the app used to offer as
vocabulary. `Timer.svelte` went too — the last thing that rendered a countdown,
dead the moment `/session` became a task list. Nothing imported any of it;
`chooseKey` and `coldestKeys` had already been rewritten inside `workout.ts`
against different inputs, so the old copies were not shared code, they were a
second answer to a question that now has one.

The self-rating on the log block turns out to have been an even weaker thing
than the plan said. The plan recorded it as "written and never read"; in fact it
was never written either. `logRatings` was component state, set by four buttons,
and the block's own "Done" posted `{ answered: pending.length }` — so the rating
never left the browser and no row in the database has ever held one. Nothing had
to be migrated because nothing was ever stored. The grade already comes from
performance, which is the right place for it: a self-rating typed at the end of
a sitting grades the sitting's mood.

What could not be deleted, and must not be, is anything that makes those old
rows unreadable. That distinction — a vocabulary closed, a record kept — is the
one thing about this deletion worth remembering, and it is the reason
`LegacyBlockType` exists as its own type rather than as six strings quietly left
in a union.

### The home page was grey because the rule says it may be

The complaint was that the daily page is bland and uninspiring, and that some of
the profile's progress elements would look good on it — as long as none of it is
fluff. The first half of that is true and the cause is not taste. **Hue means
pitch**, and almost everything the page said had no pitch in it: a task, a rung,
a count of reviews due. Every obvious fix — a green bar for progress, an amber
pill for the due pile, a tint for "ready to move on" — is a colour standing for
nothing, and the house rule says out loud that a screen which can only be fixed
that way stays grey.

What the rule licenses is the thing the page was barely using. A **key** has a
tonic, so it may wear that tonic's swatch, and this page is mostly about twelve
of them. So the keys are drawn at the size the subject deserves: a banner that
is one whole panel of the key about to be played, and twelve swatches below it
big enough to read across a room. Twelve saturated colours is a strong image and
every one of them is information. Everything else — the task list, the ticks,
the rung marks, the ladder controls — stayed in weight, and the page is not grey
any more without a single colour having been invented.

The audit found one colour already standing for nothing: the "ready for the next
rung" button was outlined in `--pc-5`, which is F. Being ready is not a pitch.
It is ink now.

### A key you have never played is the most interesting thing on the page

The swatches fill with what the record actually holds — the same `GROUP BY` over
`chord_attempts` the profile's twelve keys are drawn from, deliberately, because
two pages drawing one fact from two questions is how they come to disagree about
it. On the record this was designed against that means two keys with something
in them and ten with nothing, which is the shape this layout has to be good at
rather than the shape it tolerates.

So an untouched key is drawn as a **full-strength coloured outline, dashed,
waiting to be filled**, and labelled _new_ rather than 0. It is not dimmed, not
faded and not marked absent: the ladder suggests an order and the strip refuses
to make the other eleven look unavailable, because every one of them is one
press from being today's workout. The words were chosen with the same care as
the styling — "new ground", "not been here yet — somewhere to go", "the rest are
open whenever you want them". Nothing on the page can fall while you are away
from the piano.

Two numbers were removed rather than restyled. **Reviews this week** can only go
down while you are not practising, printed on the page you open when you have
come to practise; there is no phrasing that rescues it. **Total cards** was
never read by anything at all. Per-key accuracy was wanted and refused: a
percentage beside ten keys, on the screen where you decide what to do today,
is a verdict handed down before the day has started.

One presentational liberty is taken and is worth writing down. A key with a
single chord in it against another with five hundred would fill a third of a
pixel, so a non-empty swatch gets a minimum sliver. The count printed beside it
is exact; the fill is a picture of a proportion and says so in `warmth.ts`.

### The state a returning player sees most often was the barest one

With a workout in flight the page used to collapse to a title, one line and a
button. It now shows the workout: its key in the banner, which task is next, and
the whole task list with the finished ones ticked and dimmed. Every one of those
facts comes from `session_blocks` — a mission's block is ended by the run that
met its goal — so this is the record's answer to "where was I" and not the
browser's. The twelve keys stay on screen underneath as a record rather than a
picker, because a strip you cannot start anything from must not look like one
you can.

The picker's agency is untouched: every key, every rung and every progression is
still visible and still startable, the ladder still marks its suggestion and
still gates nothing, and choosing something still does not move it. What changed
is that the picker is no longer folded away behind a summary that had to be
clicked before the page showed you anything worth wanting.

## M16 — tempo, measured

Both phases of it. The first built the grade and the shelf; the second built the
per-tune ladder, the mission that targets the next band up, the profile's second
dimension, and settled the two questions the roadmap left open.

The complaint underneath the milestone is that a badge earned at half speed is
not the badge earned at tempo, and until now the app could not tell them apart.
That made the top of the ladder reachable by slowing down until it was easy,
which is the one thing a practice tool must not reward — and it was blind in the
other direction too, because somebody grinding a tune from 80 up to 130 saw six
badges that stopped changing on day one.

### A band is a share, and it does not get a colour

The obvious design is fixed BPM bands, and the record says why that is wrong
before any argument does: Three Little Birds is logged at 99 and rhythm changes
at 100, and those two numbers mean opposite things. So a band is a share of the
tune's own `default_bpm` — under 60% `learning`, 60–79 `working`, 80–99
`nearly`, 100–119 `attempo`, 120 and over `past` — and the same five words stay
honest on a ballad and on a burner.

The thing most likely to have gone wrong here is colour, and it was refused.
**Hue means pitch**, a tempo has no pitch in it, and bronze-silver-gold or a
green-for-fast heat scale would have handed the palette a second meaning for the
sake of one row of hexagons. A badge goes on wearing the pitch class of the
chord that clinched it, and the band beside it is drawn entirely in weight: a
mark on a short track with a notch where the tune's own tempo sits, the share
printed underneath, and the mark thickening from muted ink to full ink at and
above tempo. That is the whole visual vocabulary of the band, and it is the
house rule's own uncomfortable test passed rather than dodged.

It is a **mark on a road and not a meter filling up**, and that distinction is
the non-punishment rule showing up in geometry. A five-segment bar with two of
them filled says three are missing; a mark at 63% with a notch at 100% says
where you are and that the road continues — which is also true past the notch,
because taking a tune faster than it goes is a real practice device. The words
follow the same rule: rhythm changes reads _"Held on Rhythm changes at working —
100, 63% of the 160 it goes at. Real work at this tempo, with road above it."_
Nothing there is red, nothing is called slow, and the fact comes before the
invitation in every one of the five sentences.

### The grade is a question, never a column

The temptation was `badges.best_bpm`. M9 deleted a stored best for exactly this
reason — it could drift from the runs justifying it — and a stored tempo grade
is that same bug wearing a new name, so there is no new column and no migration
in this phase at all. The badge answers _when did you first get there_ and the
grade answers _how fast have you held it_, one row each, neither able to
contradict the other.

The roadmap writes the grade as `max(bpm) where best_streak >= tier.from`, six
times over. It is asked once per streak length instead, grouped by chart and
`best_streak`, and the ladder is applied in `gradeShelf` — same answer, a
handful of rows rather than the whole log, and the six thresholds stay in
`streak.ts` where they already live instead of being spelled out again in SQL.
It also means the entire grade is a pure function with a test file and no
database anywhere near it.

Resolving the tune's own tempo is the wrinkle the query alone does not solve:
`default_bpm` is in `charts.ts` for a built-in and in the `charts` row for one
you typed in, and two of the three tunes in this record have no row at all. So
targets resolve **code first, then the database**, the way the rest of the app
resolves a chart. A tune that resolves to neither — a chart of your own since
deleted — grades nothing rather than being measured against a guess.

### `coalesce(best_streak_bpm, bpm)`, and why it is not a fudge

`play_runs.best_streak_bpm` was captured during M15 precisely so this milestone
would have something honest to grade, and it is null on every one of the
nineteen runs recorded before it existed. It cannot be backfilled; those runs do
not know. Grading strictly on it would therefore show nothing at all today, and
grading on `bpm` alone would reintroduce the flattery it exists to prevent — a
run started at 140 and slowed to 60 whose streak was clinched after the
slowdown.

So a run is graded on `coalesce(best_streak_bpm, bpm)`: a run recorded before
the column existed is graded on the tempo it was logged at, because that is the
only tempo it ever knew, and every run since is graded on where its best streak
was actually reached. That is not an estimate — no number is invented, each run
is graded on the best tempo it can honestly report — and the coalesce disappears
by itself as the old runs age out of being the fastest.

The share is rounded to whole percent **before** it is graded rather than after,
so the band and the number printed beside it can never disagree: 95 of 160 is
59% and `learning`, 96 is 60% and `working`, and nothing in between can print
60% while being graded as the band below.

### Checked against the record before it was believed

Graded by the rule above, the three tunes in this record come out as rhythm
changes `working` at 63% of 160, the jazz blues `attempo` dead on 140, and Three
Little Birds `past` at 130% of 76 — the three the shelf could not tell apart.
All three are fixtures in `tempo.test.ts` rather than a paragraph here, so the
day the logic stops agreeing with them a test says so.

### The ladder suggests, and there is nothing in it that could gate

"Start slow, stay consistent, move up" is the key ladder's shape on the other
axis, and the strongest way to keep it a suggestion was to build it so that
gating is not expressible. `TempoLadder` has six fields — the band held, the
tempo and share it was held at, the tune's own tempo, the band above and what
that one starts at — and not one of them is a permission. Nothing in `/backing`
consults it before doing anything, because the transport takes the tempo it is
given and always has. The line under the shelf ends with _"A suggestion — every
tempo stays playable"_, which is that rule said out loud on the one screen where
somebody might otherwise assume a tempo had been taken away.

Per tune, because tempo does not transfer: holding rhythm changes at 100 says
nothing whatever about a bossa. The ladders are keyed by chart slug and a tune
missing from the map is a tune the ladder has nothing to say about — which is
different from a tune with runs and nothing held clean, and the two are kept
apart in the shape rather than collapsed into one absent value.

### One definition of "held it", and the half of it the rows cannot answer

The roadmap asks the threshold to reuse M15's mission goal rather than inventing
a second standard, and `heldCleanly` imports `GUIDE_TONE_TARGET` from `goal.ts`
so that moving the bar moves both. `landed` over `voiced` on a `play_runs` row is
the very number `evaluateGoal` judges — `accuracy` counts chords, not tones — so
this is the same question reaching the same answer from stored rows.

**The roadmap was optimistic about the other half.** A mission goal is a
percentage _over a number of choruses_, and a run row does not record how far
round the form the run got: `barsCovered` counts bar-number transitions in the
chords a run judged, and reconstructing that in SQL would be a second, weaker
copy of it living where it cannot be tested. Estimating choruses from `voiced`
would be worse — a run where you rested half the bars would under-report, and
this record has never held an estimate.

So the ladder asks the half the rows answer exactly, and borrows a floor the app
already owns for the other: the run must also have reached the **first rung of
the streak ladder**, because `streak.ts` already says that two in a row happens
by accident inside any ii–V and three is where a streak starts being real. That
stops one perfect chord from setting a tune's band without inventing a number to
do it. It is a floor on which runs are worth reading, not a second definition of
holding something together.

### A mission expresses "the next band up" by carrying a band

Where M15 and M16 meet, and it needed one field. A mission already carried a
tune, a key and a tempo, so the whole of "hold the bar at the next band up on
this tune" is `bpmFloor` coming from the ladder instead of from `charts.ts`, plus
a `band` saying which band that number names. No new task kind, no second goal
type, no change to what `/backing` reads off the URL.

Rhythm changes is the case: held clean at 100 on a tune that goes at 160, the
mission asks for **128 and not 160** — the thing to practise rather than the
thing to bounce off. It stays a floor, exactly as it always was, so playing it
faster than asked is still not cheating and a mission asking below the tune's own
tempo is a suggestion about where the work is rather than a speed limit. A tune
the ladder cannot speak for keeps the tempo it goes at, which is what every
mission did before this.

The instruction says why: _"That is nearly on this tune — one band up from where
you have held it."_ A mission asking for 128 on a tune the player knows goes at
160 has to explain itself or it reads as a bug.

**The grade reaches the composer as an input.** `composeWorkout` is pure and
stays pure, so `ladders` arrives on `WorkoutInput` exactly the way `coldSpots`
does — derived from the runs by `loadTempoGrades` and handed over — rather than
the composer reaching for a database. The whole of the mission-targeting
behaviour is therefore provable with no database anywhere near the test.

### The profile's second dimension, and the figures it refused

The twelve keys are breadth; **how fast it has been held** is depth, and it sits
directly under them because they are two readings of one record. Per tune: the
fastest band anything on that tune has been held at, drawn as the shelf's mark on
a road at reading width — mark, notch at the tune's own tempo, road continuing
past it. No colour, again: hue means pitch and a tempo has no pitch in it.

The improvement figure is the first thing in the app that measures getting better
rather than doing more, and it is the one most able to say more than the rows do.
It reports three counts and keeps them apart: tunes the last thirty days took to
a faster band, tunes that held the band they already had, and tunes whose whole
history is inside the window and therefore have **nothing to be compared
against**. The third is not a tune standing still, and conflating the two would
have been the invented fact this page has never printed.

Movement is reported upward only. The band on a tune is the fastest it has _ever_
been held, so it cannot fall, and a quieter month than the one before it is not a
decline. And a month that moved nothing is reported as _"2 tunes held the band
they already had over the last 30 days"_ — what the tunes did, never what the
player failed to do. There is a test asserting that sentence contains no word of
reproach, because that is the kind of thing a later edit loosens by accident.

**Not enough history to say is its normal early state**, and reads as a fact:
this record has no month-over-month history at all yet, so the honest answer today
is that every run is inside the window and there is nothing before them.

Three figures were wanted and refused. An _average band_ across the record, which
would be a mean of five ordinal words and traceable to nothing. A _tempo trend
line_, which is the same decoration `loadTrends` already refuses for accuracy.
And _tempo per key_, because a band is a share of a tune's tempo and a key does
not have one — the record's 813 attempts come from two keys anyway, so the
figure would have been a shape with two points in it.

### `past` is shown and awards nothing

Settled against awarding it, and the argument is stronger than the roadmap's own
worry. A band is a share of the tune's own `default_bpm`, and on a chart you
typed in yourself that is a field you can edit — so an award at `past` would be
collectable by opening the chart editor and lowering a number, without playing
anything. Even on a built-in it would be collectable by dragging the tempo
slider, which is the mirror image of the flattery this whole milestone exists to
remove: M16 stops the ladder being gamed by slowing down, and a prize at the top
would make it gameable by speeding up.

So `past` is shown, described as _"showing off and is allowed"_, and that is the
whole of it. `bandAbove('past')` is null, `describeLadder` says there is _"nothing
to collect for being here"_, and a mission on a tune already held past tempo goes
back to asking for the tune's own tempo rather than inventing a sixth band. The
scale still does not stop at "correct" — being past tempo is visible, on the
shelf, in the profile and in the ladder's own sentence. It is simply not
currency.

### Crossing a band gets the quietest noise the fun layer owns

Settled in favour, narrowly, and on the house terms. Crossing into a band the
record has never held this tune at is worth a word — it is the one moment where
depth is actually happening, and the app was previously silent about it.

It is the **one-word callout** and never the confetti cannon, which stays
reserved for a badge earned for the first time: `celebrateChord` ranks a fresh
badge, then a tier callout, then a band crossed, then the streak ending, and only
the loudest speaks. It fires on a run that has just set its own best streak, at
three in a row or more, once per band per tune per sitting — landing one chord
fast is not crossing anything.

It is opt-out and it obeys the preference **without any new code**, which is the
reason to route it through `fx.say` rather than anywhere else: `Fireworks`
already computes `live = enabled && motionOK`, so the existing switch turns it
off and `prefers-reduced-motion` silences it.

And the score is not behind it. The bands and the ladder's line live on the
shelf, which has been part of the game layer since it was built and goes away
with the switch — but the two places the tempo grade actually _does_ anything are
not on the shelf at all. A mission's floor comes from the ladder whether or not
the fireworks were ever on, and the profile's tempo panel and month figure read
the same rows on a page that has no fireworks switch. Turning the noise off costs
a callout and a row of hexagons; it costs no number anywhere.

Arriving in `learning` is never announced. It is the ground floor rather than a
crossing: nobody has gone anywhere by playing a tune slowly for the first time.

### No migration, and nothing new stored

Phase 2 adds no column and no table. The ladder, the mission's band, the profile
panel and the month figure are all functions of `play_runs` rows that already
exist, `best_streak_bpm` included — which is the same argument Phase 1 made
against `badges.best_bpm`, holding for a second time under more pressure. The one
thing that changed shape is `TempoRecord`, which now carries `ladders` beside
`byChart`; it is a wire format rather than a stored one, and `parseTempoRecord`
rebuilds each ladder through `suggestLadder` so a hand-edited cache cannot
produce a ladder this build would not.

---

## The gap between the two rooms, and a medal for two bars

Two complaints from the same sitting, and they turn out to be one shape twice: a
measurement that never asked how much of the thing had actually happened.

The first. On the second rung of the first key — the C major scale, then the C
triad — the drill room asked for a C triad and the seven notes of C major, which
is exactly right, and then the same workout sent the same person to the
play-along page to get round a **three-tonic cycle**: Cmaj7 into E♭7 into A♭maj7
into B7, eight bars, two chords a bar, at 160. Not one of those chords had been
mentioned. Most of them are not in the key. It is a fine thing to practise and it
is about eighteen months away.

The second. Wanting to work on the first bar of that cycle, you set a loop over
two bars, played them cleanly at full speed, and the shelf filled up: every badge
on the tune, from a run that never saw bar three.

### What was actually wrong

`composeMission` reached into the whole chart list. Cold spots steered it, the
day rotated it, the tempo ladder set its floor — and nothing anywhere asked
whether the chords on the page were chords anybody had been shown. The ladder
knew what had been taught and the chart list knew what was being asked for, and
the two had never been introduced.

The obvious fix is a difficulty number typed onto each chart, and it is the wrong
one. A hand-written rating is a second opinion about material that already
describes itself, it drifts the moment a grid is edited, it says nothing about a
chart you typed in yourself, and it cannot answer the only question worth
answering, which is _which chord is the problem_.

### A tune states its own demand

So `curriculum/vocabulary.ts` derives the demand from the grid that is already
there, on two axes, because there are two ways to be lost.

**The shape** — can your hands make this chord at all. Read off the quality, at
the grain a player cares about: major, minor, diminished, the four sevenths.
Folded where the fold is about the hand rather than the theory, and the folds are
pinned by tests so that changing one has to be deliberate — a C6 is a major triad
with a sixth on it and the chart prints the symbol, a fully-diminished seventh is
the vii° you already met with the stack carried one third further. Never folded
is anything whose middle changes: a minor seventh is not a minor triad plus
colour, it is the sound the entire sevenths rung exists to teach.

**The ground** — how far the chord stands from the key. Three ordered steps.
`in_key`, every note from the scale. `coloured`, the root is a degree of the key
but a note is not: the blues I7, a secondary dominant, a borrowed iv — one foot
outside. `off_key`, the root itself has left: ♭II7, ♯iv°7, ♭III7.

A chart demands the union of its shapes and the furthest ground it stands on. A
mission is set only where what you have been taught covers both. That is not a
promise the tune is _easy_ — how fast to play it is M16's question and stays
there — only that nothing in it is unheard-of.

### The two halves of the drill room already divided the work

The part worth recording is that neither module had to be edited for this to come
out right, which is the argument that it is the real structure rather than one
imposed to make a gate work:

- **The ladder teaches shapes, and never leaves the key.** Seven rungs a key: the
  scale, the triads a few at a time, the sevenths. Every chord it builds is
  diatonic by construction.
- **The progression library teaches ground.** It is the only thing in the app
  that takes you outside a key, and it does so exactly at levels four and five —
  the blues is where a dominant seventh first sits somewhere it has no business
  sitting, and the tritone sub and the backdoor are where the root itself leaves.
  There is a test asserting that no progression below level four is anything but
  `in_key`, because if that ever stops being true the gate has quietly moved.

Both sides run through the same classifier, so what a progression teaches and
what a chart demands cannot be measured on different rulers. A chart of your own
is read from its stored grid on identical terms — being yours does not wave it
through.

### What the curriculum looks like now

Ordered by reach, against the material actually shipped:

| Where you are                                      | What opens                                                   |
| -------------------------------------------------- | ------------------------------------------------------------ |
| The scale                                          | nothing, and that is the fix                                 |
| The home chord                                     | Linstead Market — I–IV–V–I, sixteen bars, reggae, with words |
| All seven triads                                   | the four-chord loop, doo-wop                                 |
| All seven sevenths                                 | Mango Walk, St. James Infirmary                              |
| The blues progression                              | the twelve-bar blues, and most of the standards              |
| Secondary dominants, the tritone sub, the backdoor | rhythm changes, the cycles, bird blues                       |

A test asserts that with every rung and every progression met, **nothing is
stuck**: the far end is reachable rather than decorative.

### Day one is two tasks long, and says so

The composer's own note used to say the mission was "always buildable because the
built-in charts are always there", and the fallthrough leaned on it. It is not
buildable any more. On the first day of an account there is one rung, no chord
shape at all, and no degree card to build a function task from — so the workout
is genuinely two tasks and nothing can honestly make it four.

It therefore says so rather than padding. `missionHeld` names the nearest tune
and what it is waiting for, in words, with the progressions that would teach it
in the library's own order — _the nearest tune is the four-chord loop, and it
wants a minor triad_. The size picker counts the tasks that were actually
composed instead of printing `TASK_COUNT`, because a button saying 4 above three
things is the same broken promise the old minutes picker made. **A count that is
true is worth more than a count that is round.**

Refusing to be a locked door is the whole design of that field. A page that can
only say _not yet_ teaches nothing; a page that says which chord is missing and
where it is taught is a curriculum.

### A badge is a claim about a tune, so the tune has to happen

The second complaint, and the same disease. A streak counts landed chords, and
the chords in a two-bar loop are genuinely landed — nothing was cheating, the
measurement simply never asked how much of the tune it had seen.

The chorus count had the identical hole in a politer form, and a comment in
`goal.ts` claimed the opposite: that counting bar _changes_ meant "looping a
turnaround cannot be mistaken for playing the tune". It plainly could. Twelve
changes are twelve changes, and twelve of them over a twelve-bar form was a
chorus. Six passes of a two-bar loop met a goal that asks you to get round a
blues. There was even a test called _does not let a four-bar loop add up to a
chorus_ whose assertion said it added up to a chorus and a half.

One rule now, in `practice/form.ts`, serving both: **distinct bars of the form,
carried across the wrap rather than reset by it.** A loop shorter than the tune
reaches its own length and stays there forever, however long it runs. A bar
rested through on one pass and played on the next completes the form on the next,
because the set carries over. A bar rested through _every_ time never counts, and
that was already the rule for a single pass.

The badge does not vanish, it **waits**. Everything earned is held on a shelf
that belongs to the run, and the moment the transport has been through every bar
it all lands at once, with the whole confetti cannon and with the timestamps it
was earned at — a badge answers _when did you first get there_, and rewriting
that to the downbeat that released it would be a small lie about a fact already
recorded correctly. Playing a tune from the top therefore feels exactly as it
did: the first chorus of a blues takes twenty seconds and the badges arrive on
the downbeat of the second.

Two deliberate details. The form is tracked from **the transport**, not from the
chords you played, so laying out for eight bars still takes the tune round —
where the goal evaluator reads the chords, because that one is asking whether
_you_ went round rather than whether the tune did. And the feedback while playing
is untouched: the streak counts, the callouts fire, the tempo shows. Woodshedding
two bars and watching how it is going is the reason the loop exists. What you
cannot do is take the medal home.

Silence would have been worse than the bug, so it is said out loud in three
places: a held badge gets the one-word callout naming what it waits for (_nice ·
9 bars to go_), the score strip carries a line while any are waiting, and a run
that ends still holding some says how many were let go and why. Dim ink, no hue —
hue is pitch — and nothing red, because nothing has gone wrong.

---

## M14's plan is retired, and this is the argument it was carrying

The demo shipped some time ago and its section went on standing in `ROADMAP.md`,
which breaks that file's own rule: a landed milestone's plan is deleted, its
status goes to the README table and its reasoning comes here. The status was
already right. This is the reasoning, moved rather than rewritten, so that
deleting the plan costs nothing.

**Why a demo went in front of a payment page.** It was the cheapest item on the
list and the only one that produced evidence rather than capability. The landing
page was public, detailed and good — it described a rhythm section that listens
to you and a chart that follows the music — and then offered a password box. The
only way to actually see the product was to install Postgres. Every other
milestone in the plan was an argument about how to charge for something nobody
had been able to try, and the order that puts a payment page first is the order
that spends three months learning nothing.

**What it had to show, and what it had to refuse.** It had to show the
**scoring**, because that is the entire differentiator: a demo of the transport
and the chart without the judging is a worse iReal Pro, and anybody who knows the
category reads it that way in four seconds. It had to refuse to offer to save
anything, refuse to show an empty profile, and refuse to put a sign-up anywhere
until there was something to receive one — which is the same decision recorded
under _Somebody else's account_, reached from the other side. The only honest
exit was, and still is, the source and _run it yourself_.

What it is now needs no plan to describe it: `/demo` is public in
`isPublicRequest`, it mounts the real `PlayAlong` with `demo` set, it reads the
built-in charts out of code and the default palette out of `$lib/settings`, and
it writes nothing anywhere. Not a mock-up and not a video — the same page, with
the record turned off.

---

## The curriculum, counted — and a room for the songbook

Three things in one pass, and they turned out to be one thing: making readiness
real exposed how lumpy the material behind it was, and fixing that needed more
material, which needed somewhere to put it.

### Counting beat arguing

The gate shipped and the roadmap recorded a suspicion that one step out of the
key might be a cliff. Rather than argue about it, the climb was walked and
counted — how many of the songbook's tunes are open at each rung of the ladder
and then each level of the progression library:

```
1 → 3 → 5 → 5 → 5 → 5 → 5 → 16 → 16 → 23
```

Five tunes for the whole ladder plus seven progressions. Then **eleven at once**,
then **seven at once**. Two progressions carried eighteen of the twenty-three
tunes, and the second of them was the last item in the library.

Nothing was broken. The curriculum was lumpy, nothing measured it, and so nobody
knew. That number is now a test — `walk.test.ts` — and its header says it is
meant to be read when it fails, because a failure means the material moved rather
than that something is wrong.

### An ordered scale was the wrong shape for the thing being described

The cause was in the model. A tune's distance from its key was `in_key <
coloured < off_key`, three ordered steps — so crossing one opened every tune
sitting on it, and whichever progression happened to sit behind the crossing
became the only one that mattered.

The mistake was assuming these things are ordered. They are not. A tune full of
borrowed chords is not harder or easier than one full of secondary dominants; it
is a **different thing to learn**. So it became a set of four named devices,
exactly as the shapes already were:

- `blues` — a dominant seventh on I or IV, where the key asks for neither.
- `borrowed` — a chord from the parallel key: the minor iv, the ♭VII, the ♭VImaj7.
- `secondary` — a dominant aimed at a degree of the key other than the tonic.
- `chromatic` — a chord belonging to neither parallel key and resolving to
  nothing inside it.

The order of the tests in `deviceOf` is the argument: everything in the key is no
device at all; everything in the _parallel_ key is borrowed, checked before
anything else because the parallel key is a real place a tune goes rather than a
coincidence — that is what makes ♭VII7 the backdoor dominant instead of a
chromatic accident. Only then do the dominants split, by where they resolve.

The progression library was re-levelled to match, and now says something rather
than describing something: levels one to three are movement _inside_ a key, and
levels four to seven are one device each. A test asserts that — if a level ever
holds two devices, the gate has quietly moved back to where it was.

### The rest was a shortage of tunes, not a shortage of model

Even with the model fixed, the early bands were thin: the whole ladder opened
five tunes because only five were `in_key`. That is a content problem and it took
content to fix.

Twelve tunes went in, chosen for the bands that had none rather than for being
good — though they are: three of nothing but major triads so the second rung of
the first key has something, four adding the minor triads and the sevenths, a
mixolydian fiddle tune and House of the Rising Sun for the borrowed step, and
three eight- and twelve-bar blues for the blues step.

**On the licence**, since it is the question that decides whether a tune can be
here at all. Ten are traditional — no author to credit and none to clear, which
is what that category _is_. Two are standards with the year recorded so the claim
can be checked: Trouble in Mind, 1924, and How Long, How Long Blues, 1928, both
comfortably inside the file's own rule of US publication in 1930 or earlier.
Berger and Israels' Public Domain Song Anthology, 348 songs released CC0, was
used to corroborate public-domain status; the harmonisations here are the
ordinary ones anybody plays rather than anybody's arrangement. Every one of the
twelve was run through the songbook skill's round-trip check before it was
written down, and all twelve come back through the numerals unchanged.

The climb is now **3, 7, 12, 15, 20, 28, 35**.

Two bands still open nothing, and both are honest: the very first rung, where you
know seven notes and no chord shape, and levels one to three of the library,
which teach movement through chords the ladder has already taught. The second is
asserted rather than tolerated, so nobody later reads it as a bug.

### The songbook gets a room

Thirty-five built-in tunes is past the point where a list is something you read.
It becomes something you scroll past — and the list lived in a collapsible
sidebar on the play-along page, with **the chart editor opening inside the
practice area**: writing a tune down replaced the chart, the transport and the
score with a grid of text boxes, reached by a small link at the bottom of the
list.

It read as bolted on because it was. Two activities were sharing one screen for
want of anywhere else to put the second.

They are separated by **what you are doing** rather than by what they operate on.
`/backing` is for playing, and keeps its list, because choosing the next tune
mid-sitting is part of practising. `/songbook` is for finding and for writing
down — both things you do with your hands off the keys. The three chart actions
moved with the editor, unchanged; the redirect after a save still lands on the
play-along page with the tune open, because you typed it in in order to play it.

The list narrows by words, by kind, by the rhythm section a tune opens with, and
by whether you can play it. The filter chips are derived from the entries rather
than from the vocabularies — a filter offering a choice that empties the list is
a filter that has lied to you once.

### Readiness is a signpost and never a lock

The same fact the workout uses to place a mission is now visible where tunes are
chosen — the question the list previously could not answer at all was _which of
these can I actually play today_.

Three rules it obeys, and they are the whole design:

- **Every tune stays open.** In every key, whatever the ladder says. Nothing here
  is disabled, greyed out, or behind a padlock.
- **It says what, not no.** A tune you are not ready for reads _wants minor,
  blues sevenths_ — the next thing to learn rather than a closed door.
- **Weight, never hue.** Hue means pitch everywhere in this app and a tune is not
  a pitch. Ready is full ink, not-yet is dim ink, and nothing anywhere is red.

The play-along sidebar carries the same mark as a single quiet `· not yet`, and
the entry stays clickable. The gate steers what is **offered**; it has never
gated what you may **play**, and this was the change most able to break that
promise by accident.

---

## The first run, and the pedal that carries it

Two things arrived in the same week and only make sense together: an account
that is now genuinely one person's, and a way in that assumes nothing about who
that person is. Until the family beta there was exactly one player, and he wrote
the app — the first thing anyone saw could be a practice screen, because the
only person who ever saw it already knew what every control did.

### It opens at the instrument, and that was the second attempt

The tour first explained the app and offered to set MIDI up somewhere in the
middle of it. That was the wrong order and it showed immediately: every screen it
describes afterwards is about hands on a keyboard, so a tour that talks for four
cards before finding out whether there _is_ a keyboard is describing somebody
else's setup.

So step zero is setup, in three stages — have you played before, connect, then
prove it works — and nothing else is explained until it has an answer. The five
page cards come after, and they are the shorter half.

### Three notes, and they have to be different

A connection is only tested by playing it, and playing it is only tested by
counting. `hasConfirmedInput` wants **three distinct notes** before it calls MIDI
good, because a key held down, a stuck key, or one key tapped three times all
produce a confident stream of messages from an instrument nobody could practise
on. Distinct pitches are the cheapest question that can tell those apart, and it
is asked of the on-screen keyboard on exactly the same terms.

The on-screen route is a first answer rather than a failure branch. It is offered
beside MIDI, the tour continues along it, and the copy changes with it — the
pedal card says `Space` to somebody who has no pedal instead of describing a
piece of hardware they were just told they do not need.

### Two answers, and a ladder they are not allowed to touch

`prefsForExperience` changes exactly two values: how long a workout aims to be,
and how long you get before a chord is revealed. Ten minutes and three seconds
for a beginner, twenty and one and a half for somebody returning.

It deliberately does not move the ladder, and the temptation was real — an
experienced player starting on the C major scale looks like a bad first
impression. But the ladder is a record of what has been done, and one answer on a
welcome screen is a guess about yourself. Writing the guess into the record makes
it indistinguishable afterwards from practice that happened. Nothing is gained by
it either, because Today already starts any key, any rung and any progression on
request: the experienced player is one click from where they wanted to be, and
the record still says the truth about how they got there.

If the settings write fails, the tour says so in one line and carries on. A
first-run screen that dead-ends on a failed `PATCH` is worse than one that
starts you on defaults.

### The pedal is the lesson, so the tour takes a press

The second card asks for a press of the damper pedal, and the press is the
content. It is the one control that still works with both hands busy, it already
meant _next_ on the practice screens, and now it means the same on every one of
them — next question, open the play-along, play and pause the band.

Teaching it needed a change underneath. `onPedal` was a single slot, set by
whichever page was showing and cleared on the way out, which is right for pages
and impossible for a layer that sits above one: the tour would have had to
disconnect the page to hear anything, then hand it back intact. So handlers
became a set with priorities, and **a handler that returns `true` claims the
press**. The tour subscribes at priority 100 and consumes every press while its
setup cards are up, so a press aimed at the overlay cannot start the band behind
it.

`onChord` and `onNote` became sets in the same pass and now return their own
cleanup rather than being nulled. The single slot had been a latent bug for as
long as it existed — two pages briefly mounted during a transition would have
silently stolen each other's chords, and the fix costs one closure.

### Seen is a fact about a browser, for now

Whether the tour has run is a `localStorage` record keyed by the player's name,
holding how it ended, which answers were given and a version. It is not in the
database, and that is a decision rather than an oversight: it is presentation
state, it is wanted before the first render, and the family beta's operator knows
everyone who could possibly be affected by it being wrong.

What it costs is honest and small. A second machine runs the tour again, a
cleared browser runs it again, and nobody can reset it on somebody else's behalf.
All three are survivable precisely because the profile menu replays the tour on
demand — the menu item forces the tour to be re-runnable, which means _seen_ was
never load-bearing in the first place. It moves to a column on `user_prefs` when
registration opens to people the operator has never met, and `ROADMAP.md` lists
it under what M12 still owes.

Keyed by name rather than globally, because the case this beta exists to serve is
two family members and one laptop.

### A portrait made of the same twelve colours

Every account carries a chromatic avatar derived from its name: a hash, a small
xorshift generator, four **distinct** pitch classes and one geometric variant.
The same name always draws the same portrait, so there is no upload, no file to
serve, no column to keep in sync, and nothing to moderate.

Four distinct pitch classes rather than four random ones, because a portrait can
otherwise come out as one colour on itself. The name is normalised for case and
surrounding space first, so somebody who is `Bruno` on one screen and `bruno` on
another is not two people.

It is `aria-hidden` and decorative. The name sits next to it in text, and text
says who somebody is far better than an abstract shape can — the portrait is
there to be recognised at a glance across a room, not to carry the identity.

### The wheel follows the hands

Explore was the last page where playing the piano did nothing. It is a study
bench — the wheel is driven by clicking cells — and that made it the one screen
where a connected instrument looked disconnected.

The notes sounding under your hands now join the notes you pinned, in the same
lit layer rather than in a second one. That is the whole design decision: a note
you clicked and a note you are holding are making the same claim about the
wheel, and giving them separate treatments would ask the reader to learn which
kind of light means which. `session.live` already follows note-off and the
sustain pedal, so nothing new tracks state.

A lit cell now takes its own pitch colour's ink rather than the muted ink, which
is what keeps the label readable when the ring lights up underneath it, and the
ring arrives with a 140ms grow from 0.975 — short enough to read as the attack of
the note rather than as an animation of a user interface. Under
`prefers-reduced-motion` it does not animate at all, like everything else on that
page.

---

## A separator that only looks safe

`badgeKey` joined a chart slug to a tier id with `\0`. As a Set/Map key that
works: the lookup is exactly as correct as any other separator would make it.

The risk is everything downstream that assumes a string is text. Git decides a
file is binary by finding a NUL byte inside it, so a `\0` pasted instead of
typed — indistinguishable in most editors from the escaped form that behaves —
turns `git diff` into `Bin X -> Y bytes`, turns `grep -r` into "the file
matched, somewhere", and turns an exact-string edit near that line into one
that silently does nothing. The escape avoids the byte only for as long as
nobody ever reaches for the byte directly, which is a thin guarantee for a
character with no visible representation.

The key is a bar now. It is unambiguous for the same reason the NUL was — a
slug is `[a-z0-9-]+` and a tier id comes from a closed set, so neither half can
contain one — and it has the property the NUL lacked even written safely: a
person reading the source can see it. Changing it was free because the key
never leaves memory: what the outbox writes is the badge, and the server
settles duplicates on `badges_user_chart_tier` rather than on any string built
here.

---

## What M12 was still owing

The family beta shipped the seam — accounts, cookies, the epoch, every table
that generates practice data getting an owner. What it left standing was
everything that turns "an account exists" into "an account is safe to
depend on": nobody had proven two accounts could not read each other's rows,
deleting one did not work at all, nothing exported, a wrong password could
be tried forever, and a lost one had no way back in but the operator's own
terminal. Five gaps, closed in one slice, in the order their dependencies
actually run: isolation first, because everything after benefits from the
harness it builds and needs no schema change to start; deletion next,
because export benefits from two tables it finally gives an owner; rate
limiting before reset, because reset needs it; first-run last, because
ROADMAP.md had already said it could wait and it still could — it went in
anyway because there was no reason left not to.

### A test that is not allowed to reach production, even by accident

None of this is testable by the rule `CONTRIBUTING.md` states — "if your
change needs a database to be tested, that is usually a sign the logic
wants extracting from the query" — because the logic under test **is** the
query. Isolation and deletion are properties of what SQL actually runs, not
of anything that can be pulled out and proven on plain arrays. So this is
the one exception to that rule the project has needed, and it is treated as
an exception rather than a quiet erosion of it: a second Vitest project,
named `integration`, matched only by `*.integration.test.ts`, and excluded
from the project everything else runs under. `npm test` and `npm run
verify` still run exactly what they ran before — the promise holds for
every file that was already keeping it.

The sharper problem surfaced before a line of test code did: the developer
machine's own `DATABASE_URL` points at the live production database, and a
deletion test is destructive by design — it proves nothing survives by
creating rows and then cascade-deleting them. Pointed at the wrong
database, the test that proves deletion is safe becomes the thing that
makes deletion unsafe. The fix is in `src/lib/server/db/index.ts`, one
guard in `connect()`: under Vitest — `process.env.VITEST`, set
unconditionally by the runner itself, never by this app — `DATABASE_URL` is
never read, full stop. Only `TEST_DATABASE_URL` is consulted, and its
absence throws rather than falling back to anything. This is stronger than
routing the integration suite through its own connection and hoping nobody
imports the wrong one: every module the tests exercise — `session-store.ts`,
`play-log.ts`, `settings.ts`, `accounts.ts` — already imports the one `db`
from `index.ts`, so the guard protects all of them by construction, not by
discipline. `test-helpers.ts` accordingly does not open a second
connection; it reuses the same `db`, which is the point.

`TEST_DATABASE_URL` itself is a disposable Neon branch — copy-on-write off
production, nothing written to it ever reaches the parent, gone on its own
in about a day. The repeatable pattern is a fresh one per working session
rather than a standing local Postgres, which is why `.env.example` documents
both: `npm run db:up`'s docker-compose instance for anyone who wants a fixed
one, a throwaway branch for anyone whose provider already offers branching.
CI gets a third option again — its own ephemeral `postgres:17-alpine`
service container, migrated and seeded fresh on every run, because a
workflow should not depend on a branch somebody remembered to create by
hand.

### Two tables that were never actually owned

`takes` and `repertoire` predate accounts entirely and were never revisited
when `user_id` went onto everything else, because both are parked — the
record-take feature that would have written to them was built and then
removed, and nothing in the app writes to either today. That made the gap
easy to miss and, once looked for, easy to find: `takes.session_id` is
nullable and `set null`, and `repertoire.source_take_id` is nullable and
`set null` and lands on `takes` — so neither table had a _reliable_ path
back to a user, only an optional one that a real row could easily lack.
Deleting an account was never going to reach either.

The fix is the one M9 already wrote down as the rule and this milestone
applies literally: a row that cannot exist without its parent does not
repeat the parent's owner, but a row whose relationship to its parent is
optional is not that case — it needs its own `user_id`, direct, the same
shape `cards` and `sessions` already carry. Both tables took the migration
with the nullable-column-then-backfill-then-tighten shape `0008` used for
the original accounts migration, purely as a safety net: with nothing
writing to either table, no real installation should have a row to
backfill, and the migration says so in its own comment rather than assuming
silently.

### Deleting an account is now one statement

With the graph actually complete, `deleteAccount` is `DELETE FROM users
WHERE id = $1` and Postgres does the rest in the same transaction — no
hand-written list of tables to keep in sync with the schema. The
integration test that proves it seeds one row in every owned table,
including `takes` and `repertoire`, and checks each by the id it created
rather than by a table-wide count, so a stray row left behind by another
test running against the same shared database cannot make this test lie.

Nothing in the app had ever asked for confirmation this size before. The
nearest precedent — removing a chart in the songbook — is a two-step inline
toggle, "Delete? · Delete · Keep," which is right-sized for one row you can
retype in a minute and clearly not right-sized for an account and
everything it has ever recorded. The account page now asks you to type the
account's own email address before the button un-disables, which is a
courtesy the server re-checks independently rather than trusts — the
enabled button decides nothing; `?/delete`'s own comparison does. Nothing
about it goes red. It is the same plain border and muted text every other
panel on that page already uses, because the rule was never "make
destructive things alarming," it was "make destructive things confirmable,"
and those are not the same rule.

### Exporting the rows, not a reading of them

"Exporting everything you own is the same requirement wearing a different
hat" as deletion, ROADMAP.md said, and placed it on the profile — but the
profile's own load function computes aggregates, not a record, and
"everything you own" is a claim about rows, not about a page. `exportAccount`
reads every owned table directly instead: two passes, first the tables with
a direct `user_id`, then their children by `inArray` on the ids just
collected, which stays a handful of cheap queries rather than one query
trying to join fourteen tables into a shape nothing else needs. The one
column with no honest JSON representation, `takes.midi_blob`, goes out as
base64 — a decision that will matter the day something actually writes to
that table again, and costs nothing while it does not.

### One table, two kinds of attempt

Sign-in failures and reset requests share `rate_limit_events` rather than
each getting a table, because they are the same shape — a key, a kind, a
timestamp — and ROADMAP.md's own reasoning for wanting one at all applies
equally to both: no shared memory across serverless instances, and Postgres
is already the one thing every instance can already reach. The `kind`
column keeps failing one from ever locking the other; a family member
mistyping a password does not cost anyone a reset link.

The one piece of this worth unit-testing on its own is `windowStart` — the
arithmetic that turns "fifteen minutes" into a cutoff timestamp — because it
is genuinely pure and everything downstream of it is not. `isRateLimited`
and `recordEvent` stay in the shape `accounts.ts` already established for
`authenticate` and `resolveSessionUser`: thin, DB-backed, proven by the
integration suite rather than the fast one. Verified live rather than only
by assertion — eight failed sign-ins pass, the ninth is refused with the
same plain, un-red message the login form already uses for a wrong
password, and the tenth still is.

### Reset, over a provider chosen for its SMTP relay

Maileroo was already set up with SMTP credentials before this milestone
reached it, so the mail layer is Nodemailer against `smtp.maileroo.com:587`
with STARTTLS rather than a provider-specific SDK — one more reason this
stays swappable if the provider ever changes, since the only thing that
would need to move is `src/lib/server/email.ts`. The token itself is
stored hashed, never in the clear, the same discipline the session cookie's
signature already keeps: a leaked table row should not be a leaked
credential. `createResetToken` is deliberately its own function, separate
from `requestPasswordReset`, purely so the integration suite could prove
the whole token lifecycle — issue, spend, replay, expire — against the real
database without the tests ever touching Maileroo or the network. They
still don't.

Two things surfaced only by actually sending a real email, which is exactly
why that was worth doing rather than trusting the code review: Maileroo
rejected the first attempt outright, `550 5.7.1 This app does not allow
emails to be sent from this domain`, because the from-address's domain
was not yet on that Maileroo app's allow-list — a dashboard setting, not a
bug, fixed once the domain was added and confirmed on retry. The second was
a real bug: the unhandled rejection from a failed send crashed the whole
form action into a raw 500, which is a poor thing to show someone who is
already locked out of their account and already anxious. `requestPasswordReset`
now catches its own mail failure, logs it server-side for the operator to
notice, and still returns the same generic "if that email has an account…"
result either way — matching the discipline `authenticate` already keeps
for a missing user, extended to cover the provider itself having a bad
morning.

### The first run stops being a fact about the browser

`tourSeen` is one boolean on `user_prefs`, exactly the shape ROADMAP.md
already specified for it — which meant deliberately not carrying over the
`experience`/`inputMode` values the old `localStorage` record also kept,
since a boolean has nowhere to put them. Replaying the tour now always
starts from the same defaults rather than remembering last time's choice,
which is a real but minor loss and the one the roadmap's own wording asked
for. The `userName` prop existed for exactly one purpose — building the
`localStorage` key — and once that key was gone the prop was simply unused;
it left with the code that needed it rather than staying as an argument
nothing reads. The "replay the tour" menu item needed no change at all: it
already worked by bumping a `request` counter the component watches
independently of whatever `tourSeen` says, so replaying and having already
been seen were never the same question.

### What is left

ROADMAP.md's status section has the detail; the shape of it is that
everything closeable from a keyboard now is closed. What remains is an
acceptance pass with two real family accounts on one real evening,
confirming by eye what the integration test already proves in code —
and that is the one item on this list that was never going to be finished
by writing more of it.

## The page that never said where you had been

Somebody who opens this app most days said it felt jammed: always C, always
"the home chord", no history on the front page, and no path they could see. All
three were true, and none of them was a scheduling bug. The ladder was in the
page the whole time — folded into a disclosure labelled "choose something
else", which is a filing cabinet and not a route — and the record was on the
profile, one navigation away from the screen you actually open at eight in the
morning.

The ladder never moves on its own, by design: `ladder.ts` says progress is
suggested and never enforced, and that is right. But the only thing on the home
page that offered to move it was a mono-type footnote under the start button,
sitting between "← step back" and the size picker at 0.7rem. So an account can
sit on rung two of key one for a fortnight while the app quietly does exactly
what it promised, and the person doing the practising has no way to tell the
difference between "this is where you are" and "this is all there is".

### Two readings of rows already being written

`session/journey.ts` is pure and adds no new measurement. It answers two
questions the page could not previously ask.

**A window on the ladder,** not the whole of it. Five or six steps — a couple
behind, where you are, three ahead — because the complete eighty-four are still
one press away below and a path you can read in a glance beats a complete one
you have to study. Each step behind carries the count the record actually holds
for it, so "done" is `11 of 14 right` rather than a tick meaning the settings
row moved past here. Steps ahead carry the rung's own `teaches` line, which was
already written for exactly this purpose. `opensKey` marks the seam where the
window crosses into a new key, since "G · the scale" arriving after "C · the
relative minor" is the most important thing this strip has to say.

Every step is pressable, and what pressing one means depends on which side of
you it is on: behind is _play it again_, ahead is _look at it now_. Both pin the
workout without moving the ladder, which is the rule the library below has kept
since the picker was built.

**What the last few days were made of** — task titles, in the key they were in,
on the day they happened, read straight off `plan_json` and the finished blocks.
It has to survive one test to belong on this page: it must not be able to fall.
It does. A workout that happened stays happened, an abandoned one keeps whatever
it got through, and there is no streak anywhere near it. `describeWhen` names
today, yesterday, then the weekday, then the date, and never says "3 days ago" —
a count of days since is the shape of a reproach, and this strip is for what was
done rather than what was missed.

### One rule, written once

`looksSolid` moved out of `rungProgress` and into `journey.ts`, because the path
now asks it about every rung behind you and the store asks it about the one you
are standing on. A step drawn as solid next to a "move on" button that refuses
to light up would be the page arguing with itself. `ladderRecord` is the same
count as `rungProgress` with the `where` clause taken off — one `GROUP BY` over
cards, skills and reviews, left-joined so a rung whose cards exist but which has
never been asked comes back as a zero rather than as an absence. The page draws
those two states differently and has to be able to tell them apart.

### Moving the ladder now lives on the path

The `back` and `advance` forms left the sticky footer and sit under the steps
they move along, at a size somebody might notice. When the rung looks solid the
button says _Ready — move on to the three main chords_; when it does not it says
_Move on to_, and the line under it says that moving on is your call and nothing
here is locked. That sentence is the whole policy, and it had never been printed
anywhere.

Colour follows the house rule without an exception. The only tinted thing in a
step is the key's letter, because a key is a pitch; behind, here and ahead are
ink, dim ink and a dashed outline, because none of those three is one.

## A task that says what it is made of

The second half of the same complaint, and the fairer half: the mix of material
a workout hands out is _good_ — some chords in C, a scale in G, degrees from
whichever rungs have been met — and the workout said none of it. Four tasks
called Ear, Function, Mission and One new thing, each with a count of questions,
is a workout that knows a great deal about itself and lets none of it out.

Nothing about the composition changed. What changed is that the composer now
writes down what it composed.

### Makeup: three facts, read off the queue after it is built

`Makeup` carries the keys the questions touch, the skills they come from, and
how many of them are on material nobody has ever been asked. Derived _after_
the queue is built rather than alongside it, because a summary computed from
the inputs is a summary of a different queue — the tiers, the rotation, the
round-robin and the pinning all get a say between the bank and the ten card ids
that come out.

Counted per question and not per card. A queue repeats cards when the pool is
small — `MAX_PASSES` exists for exactly that — and the honest reading of "three
new" is three of the things you are about to be asked. `reps === 0` is the test,
not the FSRS state: a card failed back into `learning` has still been met, and
calling it new would be the app forgetting something the player has not.

Optional on the task, and every reader treats its absence as _say nothing_.
There are workouts in `plan_json` composed before this existed and they have to
draw exactly as they did, rather than as tasks made entirely of revision.

### The mission says whether you have met the tune

`playedBefore` is one `GROUP BY` over `play_runs` and it changes what the next
twenty minutes are: reading a chart for the first time and coming back to one
for the fifth are different jobs, and a mission that names a tune without saying
which is the first sentence of a paragraph nobody wrote. Every run counts,
mission or free — an evening spent playing along to it for fun taught you
exactly as much as a mission did.

### Chips, and one place that decides what they say

`taskTags` is the whole of it: `all new`, `all revision`, or `2 new` / `8 again`
for a mixture, new first because that is the half somebody wants warning of.
`first time` or `played 4×` on a mission. Nothing at all beside One new thing,
whose title already contains the word.

The home page's preview and the session header both call it, so the chip you
read before pressing start and the chip you read while answering cannot
disagree. They are ink and an outline — none of this is a pitch, so none of it
is coloured.

### The question knows where it came from

`Question 3 of 9` says how far through you are and nothing about what is being
asked, which on a queue deliberately spread across keys and rungs is the more
useful half. Both facts were already on the card — the key it was generated in,
the skill it belongs to — so `C · the home chord` beside the count is a label
and not a lookup. `skillLabel` reads the rung's own `label` and the
progression's own `name` off the source rather than out of the `skills` table,
so anything holding a code can say what it is without a query.

## Ten more tunes, and where the songbook was actually thin

"Every single time I'm asked to play Linstead Market" turned out to be almost
literally true, and the reason was not the mission composer. It was the
readiness gate doing exactly its job against a songbook that had nothing in the
band the gate was letting through.

Walking `MISSION_CHARTS` against each rung's vocabulary gave the whole answer at
once. On **the home chord — rung two of key one, where somebody can sit
happily for weeks — three tunes were playable**: When the Saints, Swing Low and
Linstead Market. The composer rotates its pool by the day, so it was handing out
a three-day cycle and doing so correctly. Three tunes is not a cycle anybody
notices as one.

    before   0 → 3 → 3 → 7 → 7 → 12 …   of 35
    after    0 → 8 → 8 → 15 → 15 → 20 … of 45

Ten charts, chosen by where the walk was thin rather than by what would be nice
to have:

- **Five on major triads alone** — Skip to My Lou, Go Tell It on the Mountain,
  Down by the Riverside, She'll Be Coming Round the Mountain, Oh! Susanna —
  which is the band that had three. Skip to My Lou is eight bars and two chords,
  and is deliberately plainer than anything that was there: it is now the first
  play-along an account meets.
- **Three that need the minor triads** — Michael Row the Boat Ashore for the vi,
  Shenandoah for the same pair taken slowly, and Sometimes I Feel Like a
  Motherless Child, which is the first play-along that is minor the whole way
  through and borrows nothing to be so.
- **Two further up** — Careless Love, twelve bars that are not a blues with a
  dominant on the tonic in bar six, and Shine On, Harvest Moon, which is the
  circle of fifths as a song rather than as an exercise.

Every grid was run through the songbook check before it was written down, so
what is stored is what round-trips. Provenance follows the file's own rule: the
two dated ones are `standard` with the year on them (1848, 1908), and the rest
are `traditional`, where the category is the claim in place of a year.

### Two constraints that decided what could not go in

**Everything here is in four.** `realiseChart` takes a `beatsPerBar` that
nothing ever passes and the backing player defaults to four, so the songbook is
a 4/4 book. Amazing Grace, Scarborough Fair, Home on the Range and half the
obvious folk repertoire are in three, and writing a waltz out as bars of four is
not that tune slightly off — it is a different tune. They stay out until a chart
can carry a time signature, which is a real and separate piece of work.

**No words, for now.** Every one of these is old enough to be out of copyright
and the existing traditionals carry their lyrics, but I am under a blanket
instruction not to reproduce song lyrics, and "it is public domain" is a
judgement I should not be making on my own. `lyrics` is optional and its absence
is already a supported state — a chart without words draws exactly as it did
before words existed — so these went in as grids. Adding them in the chart
editor later changes nothing else.

### A one-character mistake the suite could not see

`defaultKey` is a _note_. `mode` is what makes a chart minor, and every existing
minor chart in the file says `'A'` or `'D'` rather than `'Am'`. Motherless Child
went in as `'Cm'`, which `realiseChart` forgives — it strips a trailing `m` —
and which `PlayAlong.svelte` does not, because it parses the field directly. The
result was a chart that appeared correctly in every list in the app and threw a
500 on its own page.

Found by opening it, which is a poor way to find a one-character mistake, so
there is now a test asserting that every built-in's `defaultKey` parses as a
note. It passes on the file as it stood before this milestone and fails on the
version that shipped the bug, which is the only evidence that a regression test
is one.

## M17 pass one — crossings, and the two distances that are not one number

The first quarter of M17, and deliberately the quarter that changes no
behaviour: `curriculum/crossing.ts` is pure, and the only thing consuming it is
a refactor of code that already existed. Nothing on any screen moved.

### A crossing is two keys and the relation between them

The ladder teaches what is inside a key and the progression library teaches how
chords move within one. The third thing — how you get from one key to another,
and how you know when you have — had no object in the codebase at all. `Stage`
carries a count of accidentals, a sentence about them and a relative minor;
there was no dominant, no subdominant, no parallel, and no distance.

`Relation` is five names and a remainder: `home`, `relative`, `dominant`,
`subdominant`, `parallel`, `other`. From C major nineteen of the twenty-three
destinations land in `other`, and that is the right shape rather than a gap. The
near neighbourhood is small, everything in it is nameable, and a _what changed?_
question with five answers is one somebody can actually answer. `other` still
carries its shift, so it can be described precisely without being named.

Two traps, both one-line mistakes that would have recorded a wrong answer
against a right question, and both now have a test:

- **E minor is not the dominant of C.** It carries one sharp exactly as G major
  does, so the mode has to be part of the test. It is the relative of the
  dominant, which is a different journey with a different sound.
- **E flat major is not the parallel of C.** Three flats, exactly like C minor.
  The tonic is what separates them, so `parallel` is decided on the tonic and
  never on the signature.

### The part worth reading before using any of it

There are **two distances between keys and they are not the same number**.

The _signature shift_ is how many accidentals change: C to G is one sharp, and C
to A minor is nothing at all. The _tonic distance_ is how far the home note
moved round the circle, which is what `fifthsDistance` has always measured: C to
A minor is three by that reading. Both are true and they answer different
questions — how much the page changes, and how far the ear is asked to move its
centre. The relative-minor move is the extreme case, zero on one measure and
three on the other, which is exactly why it feels like the smallest move there
is and still feels like a move.

Krumhansl and Kessler's key space is a torus for this reason: the circle of
fifths in two dimensions and the relative and parallel relations in two more. So
this module refuses to collapse the two into one perceptual scalar. Nobody has
measured what the weights would be, and a made-up weighting would immediately
become a number the curriculum ordered itself by. Ordering is by named relation
first and raw distance second, which is how the research reports it and how a
musician says it.

**Which raw distance is the tiebreak turned out to matter, visibly.** Ranking
the remainder by tonic distance puts F minor ahead of D minor out of C major,
because F is one fifth from C and D is two — while F minor shares three notes
with C major and D minor shares six. D minor is the ii of the key you are
already standing in; F minor is a borrowed world. The order has to say so, so
the second key is the signature shift and the tonic distance is the third. The
test for it fails on the other ordering, which is the only evidence that a
regression test is one.

### The pivot chords came out of the wheel

`modulationOverlay` in `wheel/overlays.ts` already computed, for any two keys,
every chord diatonic in both, with its numeral on each side. It was a drawing
concern that happened to know some music, and it had exactly one caller: its own
test file. That is the wrong way round — the music is the fact and the cells are
the drawing — so `pivotChords` moved to `crossing.ts` and the overlay now maps
geometry onto what it returns. `MAJOR_ROMAN` and `MINOR_ROMAN` went with it as
`diatonicSeventhNumerals`, because the overlay's _other_ consumer of those seven
strings would otherwise have kept a second copy.

The overlay's seventeen tests were not touched and still pass, which is the
whole of the evidence that the move was faithful.

Two of the answers that fall out are worth knowing. C major and A minor share
all seven of their diatonic sevenths, so every chord is a hinge. **C major and C
minor share none at all** — the parallel move, which is the one that feels
closest because the tonic never budges, is the one with nothing to pivot on. It
has to be taken directly or through a dominant, and `describePivots` says so
rather than drawing an empty list.

### Two smaller decisions

`curriculumKeys` reads the twenty-four keys off `STAGES` rather than listing
them again, so a key spelled G♭ in the ladder is spelled G♭ here and they cannot
drift. And `describeCrossing` claims a mode only where the destination has one:
D dorian shares C major's signature exactly, is a real crossing, and has nothing
to say about major or minor — "into the major" would be a confident sentence
about the wrong thing.

Nothing here is wired to a card, a workout or a screen yet. That is pass two and
pass three; this is the module they will both read.

## M17 pass two — the ladder stops being one walk

The prefix is gone. `Position` was a point on a single ordering — rungs, then
keys — so everything reached was a prefix of that walk, and three things
followed from it that were never bugs and were always costs. The second key cost
seven steps of the first. Cards outside the prefix did not exist, so there was
nothing in another key to interleave _with_. And `spreadByKey`, which exists
precisely so that eight questions touch eight keys, had one key to spread across
on the second rung: the app was at its most blocked exactly when the learner was
newest.

`Frontier` replaces it. `widths[r]` is how many keys rung `r` is open in,
counted in `STAGES` order, and the array is non-increasing. That is the
staircase, and the invariant is what keeps the set a curriculum rather than a
scattering — you cannot be four rungs deep in a key whose scale you have never
played. Everything the old model guaranteed survives: the frontier is still a
set the app opened on purpose, so nothing is asked that has not been introduced,
which is the rule `ladder.ts` was written to keep.

### Deepening is not free, and that is the whole design

`deepen` opens the next rung **and widens every rung above it by one key**. One
move, no choice to get wrong, and the staircase builds itself:

    [1] → [2,1] → [3,2,1] → [4,3,2,1] → … → [7,6,5,4,3,2,1]

Seven of those reach every rung — the same seven the old walk reached in seven
steps — with twenty-one cells of breadth underneath that the old walk did not
have. Depth is no slower and breadth is enormously greater, which is the trade
the milestone was for. `widen` sits beside it for somebody who wants more ground
before the next idea, and neither is a prerequisite for the other.

The effect is visible one move in. On a fresh account, one deepening and the ear
task is already drawing on **G and C**. Under the prefix it took seven.

### The migration had to be exact, and is

A stored position at stage `s`, rung `r` meant every rung of every earlier key
plus rungs `0…r` of this one. As widths that is `s + 1` keys for the rungs at or
below `r` and `s` for those above — non-increasing, and enumerating the identical
set of cells. `frontierFromPosition` does that conversion and a test asserts the
cell sets match at all eighty-four positions, because approximately-right here
means somebody opens the app to find their ground has moved.

### Two things only running it could have found

**The migration was in the wrong place.** `parsePrefs` lived on the write path
only; `toAppSettings` cast `prefs_json` straight to `Prefs`. So a row written
before a field existed came back missing it with the types insisting otherwise —
and every existing account would have hit an Internal Error on its first request
after this shipped. No unit test was going to catch it, because every test builds
its prefs in TypeScript where the field is not optional. There are two readers
now and the difference between them is the point: `parsePrefs` stays strict for
an API request, and `readPrefs` is tolerant for a stored row, filling defaults
and never throwing — because a settings row that cannot be read must not cost
somebody an account whose practice record is perfectly good.

**"Wider" could refuse on a frontier with two legal widenings in it.** Asking
only the deepest rung gives "no" whenever the last few rungs are level with each
other — which is exactly what `[2,2,2,1,1,1,1]` looks like, and exactly what an
account standing at G's third rung migrates to. Every rung open, so nothing to
deepen; the deepest rung level with the one above it, so nothing to widen; and
the page offering nothing at all. `nextWidening` takes the deepest rung that
_can_, which is the right answer rather than a patch: breadth is most useful
where the staircase is thinnest relative to what sits above it. A test now walks
the whole ladder and asserts that only the complete ladder is ever a dead end.

### The path became a map

Seven rows, one per rung, each carrying how many keys it is open in and twelve
pips showing which. Depth reads down the page and breadth reads across it, which
is the shape of the thing rather than a summary of it. The record on a row is
summed across every key the rung is open in — a rung met in four keys and
answered well in all of them is a different thing from one met in four and
answered well in one, and only a total can say so.

Colour follows the house rule without an exception: the pips are the only hue,
each wearing its own key's swatch, and the rung numbers, the states and the
counts are all weight.

`journeyProgress` counts **cells** now rather than position along a walk, so
going one rung deeper moves it by more than one. That is not a bug in the number;
it is the number finally measuring the right thing.

## M17 pass three — the question the app could never ask

`key_hear` is the sixth card direction and the first whose subject is a **key**
rather than a chord. Every other direction hands the key over in the prompt:
`see_play` shows a symbol, `degree_play` names the degree _and_ the key it is a
degree of. So the one question this app had never been able to ask is the one
somebody is answering, badly, every time they try to play along with a record —
_where are we?_

A cadence sounds. Nothing is written down. The answer is the note it came home
to, played on the piano.

### Why the answer is one note

Not the tonic triad, which would have been the chord-shaped choice. A single
note is answerable on the first morning of an account, when the only thing
anybody has met is a scale — and it is the probe-tone question in its plain
form. `markPlayed` compares pitch classes, so any octave is right and a second
note is wrong, which is exactly the strictness this question wants.

The **stimulus is allowed to be richer than the vocabulary**, and that needed
saying out loud because it looks like the readiness gate leaking. It is not: the
gate has always been about what the app asks you to _play_, and Tillmann,
Bharucha and Bigand's account of tonal knowledge is that it is acquired by
exposure in the first place. Three triads to listen to and one note to find is
not a tune you have not been taught.

The cadence is **IV–V–I as plain triads**, ending home. Not ii–V–I, which is
stronger and is where this app spends most of its time, because it needs
sevenths and would put the exercise four rungs out of reach. Ending on the tonic
rather than stopping on the V is a deliberate first version: stopping on the V is
the better question — the ear has to supply a tonic that never arrived — and it
is the wrong one to open with, because it is only answerable by somebody who
already has the skill. That is a second direction, not a flag on this one.

### One skill, twelve instances

`crossing:key-centre` names a _question_ rather than a thing to be learned, and
the twelve keys are its instances, carried on the card's own `key_center` like
every other card. One code rather than twelve, because "can you hear which key
this is" is a single ability that happens to be tested in twelve places. It is
seeded rather than migrated, and `ensureCards` has always skipped a card whose
skill row the seed has not supplied — so a database that has migrated but not
reseeded quietly makes no key cards instead of failing.

### The sizes did not all grow to fit

There are three drill-room questions now rather than two. A workout that gains a
task because the app gained a feature is the app spending somebody else's
morning, so: **short** rotates through the three, one a day; **standard** keeps
its four and alternates the middle slot between the degrees and the key
question, which are siblings — both ask where a sound sits rather than what it
is; **long** is the one that grew, to six, because asking for the long workout is
asking for all of it.

The crossing queue uses the same round-robin as the function task and for a
stronger reason. Six questions all in C would be six repetitions of _yes, still
C_; the spread across keys **is** the exercise. It also refuses to be pinned:
leading the queue with a chosen key would tell you the answer.

### Two leaks, and only one of them was in the drill

Rendering the page found both.

**The header named the key.** `questionSource` — the line added a milestone ago
so a question can say which key and topic it came from — printed
`G · where are we?` above a cadence in G. A perfect answer, in the one place the
drill's own tests cannot see, because that header belongs to the workout rather
than to the card. It is silent for this direction now, and `pose` has a test
asserting the key appears in neither the visible text nor the instruction, which
is where the next person adding a direction will look.

**The wheel drew the wrong key large.** It shows the workout's key with its
degrees named, which is the context you are working in — and while a cadence in
G played it lit C and labelled it I. For a key question the overlay comes off
entirely: twelve plain notes and whatever your hands are doing, with the tonic
highlighted only once the answer is out.

Both are the same mistake in two places, and it is worth naming: **a question
that withholds something has to withhold it from the whole page, not just from
its own prompt.** Nothing in the type system says so.

### What is not built yet

`key_moved` (what changed?) and `pivot_play` (turn the corner) are the rest of
pass three. `cadenceIn` was written for all three and `pivotChords` has been
waiting since pass one, so both are additions rather than rework — but neither is
here, and the roadmap's own advice was to ship this one alone first.

## M17 pass three, finished — what changed, and what turned it

`key_moved` and `pivot_play` join `key_hear`, and the three of them share one
skill, one task and one rule: **the page must not answer them anywhere.**

### Two cadences, and the answer is where the second one landed

`key_moved` is the harder sibling of `key_hear`, and harder for a reason worth
naming: identifying a key from silence is one job, and _holding_ one key while
another arrives is another. That second one is what Krumhansl and Kessler
measured — close modulations are established by the listener sooner than distant
ones — so the four near relations are what it asks about, met near-first because
`crossingsWithRelation` returns them in the curriculum's own order.

The answer is still one note: the tonic of the key it moved to. The **relation**
is the half that transposes and the half worth learning, so it is named in the
reveal — _G — the dominant_, _up a fifth, to the dominant_ — rather than demanded
as an answer. Grading a relation would need a multiple choice this app does not
have, and the honour-system reveal the naming directions already use would put a
number in the record that always says "correct" and therefore means nothing.

### One chord, two jobs

`pivot_play` shows `Imaj7 in C · ♭IIImaj7 in Am` and asks for the chord. Two
numerals, one pair of hands, and the realisation that they point at the same
place is the whole of what a pivot modulation is. It is the only crossing
question with something written down and the only one that sounds nothing —
a question for the hands rather than the ear.

It is also the only one that has to wait. Its answer is a diatonic seventh, so
it is held back until the `all-sevenths` rung is open **in that key**, while its
two siblings are answered with a single note and are open from the first morning.
And there is no pivot card for the parallel key, because C major and C minor
share no diatonic chord at all — which is exactly why that modulation is hard,
and better said by an absence than by a card with an empty answer.

One card per crossing rather than one per pivot: the relative pair shares all
seven of its chords, so taking every pivot would make seven near-identical cards
for the easiest relation in the set.

### The ratio was deciding the task

Six questions came back as four modulations and two key centres, with the pivot
never appearing at all — a task called _Where are we?_ that mostly asked
something else. The cause is structural and permanent: there is one key-centre
card per key, four modulations per key, and a pivot for every near relation that
has one, so spreading by key alone lets the card counts choose.

So the crossing queue interleaves by **direction** first — each direction a lane,
each lane spread across keys the way the function task spreads, the lanes taken
in turn and rotated by the day. The interleave itself moved out of `spreadByKey`
and is now written once, because two queues want it for two different reasons.

### Three more things running it found

**The crossing task had no keyboard.** `key_hear` shipped in the first half of
this pass answered by _playing_ a note, and the footer that draws the on-screen
piano was gated on `ear || function`. On a machine with no MIDI keyboard its
questions were unanswerable. That is the third page-level miss in this pass
alone, all of the same shape: a task kind added to the composer and not to every
`kind ===` in the view.

**The suppression had to cover the family, not the direction.** `isKeyQuestion`
became `isCrossingQuestion` and covers all three, so the wheel's key overlay and
the header that names a card's key stay off for a fourth crossing direction by
default rather than by somebody remembering.

**A payload is written once.** The pivot prompt was spelled `bIIImaj7` until the
numerals were run through the app's own accidentals — and fixing the code did not
fix the cards, because `ensureCards` is idempotent by identity and never rewrites
a payload. That is deliberate and is what keeps review history across a
regeneration; it also means a change to how a card _reads_ reaches only cards
that do not exist yet. Worth knowing before editing any payload text.

## M17 pass four, and M17 done — the axis that says where a tune actually goes

`Demand` gains a third field. `crossings: Relation[]`, beside `shapes` and
`devices`, and it exists because the first two could not tell a coloured chord
from a real key change. Read one chord at a time against a single reference
key — which is what `deviceOf` has always done — and a tune that fully
establishes the dominant for sixteen bars comes back exactly the same shape as
a tritone substitution: a fistful of `chromatic`. The two questions are not the
same question. A tritone sub is a chord away from home for one bar and back.
Sixteen bars in the dominant is a different key.

`crossing.ts`'s `Relation` — the relative, the dominant, the subdominant, the
parallel, or `other` for everything further out — is the vocabulary this axis
speaks, and `keyChangesIn` (the wheel's own modulation detector, exported for
the first time this pass) is where it reads a chart's demand from. Same
detector the study panel already used, so a chart's demand and the wheel's
analysis of the same numerals can never disagree about what counts as a
modulation.

### Known the moment any key is open, and that is the correct rule

`vocabularyOf` grants all four near relations as soon as `rungs` is non-empty
— which, since the ladder always starts with the C scale, is always. That
looks like a constant dressed up as a derivation, and the doc comment on
`vocabularyOf` says so before a reader has to work it out themselves. It is
correct anyway: `cardsForKeyMoved` (M17's third pass) already creates a card
for all four near relations from every reached key, unconditionally, from the
first morning of an account. "Which relations has this account been taught"
has exactly one honest answer once that is true, and dressing a constant up as
a lookup over reached keys would only have hidden the reason it is a constant.

What this is not is a hole in the gate. `other` is never granted by anything,
so a tune reaching for it stays exactly as blocked as it should — which is the
entire fix this pass makes: a modulation to a near relation stops being
misfiled as `chromatic` colour, and a modulation to a genuinely distant key
keeps being refused, honestly, for being one.

### The double-count `walk.test.ts` caught before this shipped

The axis alone was not the whole fix, and the first cut of it proved that by
breaking a real invariant: `vocabulary.test.ts`'s "lets everything in the book
be reached eventually" and `walk.test.ts`'s "ends with the whole songbook
open" both failed the moment `crossings` was wired in, on two real charts —
`bird-blues` and `indiana` — that had been reachable for every milestone up to
this one.

The cause was a chord inside a modulated passage still being judged against
the tune's _original_ key. A full modulation to the dominant demanded both the
`dominant` crossing _and_ a `chromatic`/`secondary` device for the same
sixteen bars — one true musical fact, counted as two unrelated demands, one of
which nothing had ever taught. That is not a hole in the new axis; it is the
old axis refusing to notice the new one had already explained the same notes.

The fix re-anchors `deviceOf` onto whichever key is actually active when each
chord sounds, rather than always onto C. `tonicPc` is the whole of it — the
same four rules deviceOf has always tested, run against `pc - tonicPc` instead
of `pc`, so a chord fully diatonic to the key it modulated into now reads as
`null` (no device) there, exactly as a diatonic chord at home always has.
`demandOfNumerals` walks the chord list once, tracking which key is current
via the same indices `keyChangesIn` numbered its modulations against, so a
chord counts toward home until the first change and toward the target from
there on.

Two charts still land on `other` after the fix — not because of the
double-count, which is gone, but because they genuinely do resolve, once each,
onto a chord too far from home to be a named relation. Both are chains of
secondary ii–Vs by design (`bird-blues`'s own note: "an unbroken chain of
ii–Vs... almost nothing left of the original harmony"), which the shared
modulation detector reads the same way it would read a real, lasting key
change — it has no notion of "and then immediately moved on again" versus "and
stayed," because building one was out of scope for a pass whose job was the
axis, not the detector. `walk.test.ts` and `vocabulary.test.ts` now name both
charts and assert the reason is `other` specifically, so the tests read as a
record of a known, deliberate gap rather than a mystery the next person has to
re-derive. It joins the augmented triad and the `unknown` shape in
ROADMAP.md's own list of open questions — see "Two charts want a crossing
nothing teaches" there for the two ways it could close.

### The songbook says it in words it already had

`gap.crossings.map((relation) => CROSSING_CHIPS[relation])` is the entire
change to `/songbook`'s `wants` line — `bird-blues` now reads _wants borrowed
chords, blues sevenths, secondary dominants, chromatic chords, **a distant
key**_ rather than stopping one word short of the real reason. `CROSSING_CHIPS`
and `CROSSING_LABELS` sit beside `DEVICE_CHIPS`/`DEVICE_LABELS` in
`vocabulary.ts`, reusing the same "said in words, because the page must not
have to know what a half-diminished is" rule the device chips were already
built on.

### Where M17 lands

Four passes, and all four are in `main`. The frontier stopped the ladder being
a single walk; the crossing exercises taught the four near relations from day
one; and this pass is the one that finally lets the songbook say what it
means, in the same words a musician already reaches for — _up a fifth, to the
dominant_ — instead of the accidental vocabulary of a chord-by-chord scan that
was never asked whether the tune had moved.

## M17, a bugfixing pass — the four passes read back for what they left open

Nothing new was built here. Four things the passes above shipped were read
back once each and one of them was a real hole.

### A settings save could roll the ladder back to the first morning

The real one. M17's second pass moved the ladder from `ladderKey` /
`ladderRung` — one point on a walk — to `prefs.ladderWidths`, the frontier, and
made the deepen / widen / step-back actions its only writer. But the settings
menu lives in `+layout.svelte`, so it mounts once for the life of the tab and
seeds `draft = { ...prefs }` a single time. It never re-reads. Every one of its
saves posts the _whole_ `Prefs` object — session length, reveal delay, and a
copy of `ladderWidths` that is however stale the tab is. `parsePrefs` then took
that stale staircase at face value, because `isWellFormed` is true of any
staircase, and `saveSettings` writes `prefs_json` whole. So: open the app,
deepen the ladder four times, later nudge the reveal-delay slider — and the
frontier is written back to what it was when the tab loaded. The path collapses
to rung one, `journeyProgress` drops to one cell, and `vocabularyFromRungs`
loses every shape, so most missions and most of the songbook go back to _not
yet_. The cards are all still there; only the frontier that decides what counts
as reached has moved.

The old two-field version had the same shape of bug and smaller teeth: a stale
draft reverted a single position rather than a two-dimensional progress array.
M17 raised the stakes and left the door open.

The fix draws the boundary where it belongs. The frontier is curriculum
progress, not a preference, and `/api/settings` is the one write path that
takes prefs from a browser. So it no longer writes the frontier at all:
`prefsFromRequest(input, stored)` validates everything the request carries and
then forces `ladderWidths` back to the stored value. A reveal-delay change
cannot move the ladder because the endpoint that accepts it has no way to. The
deepen / widen / step-back actions are unaffected — they were always writing
through `saveFrontier`, server-side, and never touched this route.

### The device scan and the wheel could disagree about a chord's key

Pass four's `demandOfNumerals` walked the chord list with a cursor that stepped
into a modulation only when its `at` index was hit exactly and in array order.
`analyse()` reads the identical `keyChangesIn` list with
`findLast((m) => m.from <= i)`. On every real chart the two agree, because
pivot indices come out monotonic — but a chart with two modulations whose
pivots walked backwards out of order would leave the cursor stuck on the first
one, and a chord's device counted against the wrong key. Two readings of one
list, and "the wheel's analysis and a chart's demand can never disagree" was
the whole reason pass four called `keyChangesIn` instead of rolling its own.
So the scan now uses the same `findLast` `analyse()` does, and a test pins the
two together chord-for-chord across every library progression, both
chained-tonicization charts, and a hand-built double modulation.

### "Six accidentals sharpwards" for a move to G♭

`describeCrossing`'s `other` branch reads the direction of travel off
`crossing.shift`, which is `wrapShift`'s output — and `wrapShift` breaks the
six-sharps-or-six-flats tie sharpwards. So a crossing to G♭, a key the ladder
spells with six flats, was described as going the other way. The branch never
runs in the app — only the four near relations are ever handed to
`describeCrossing` — but the sentence has to agree with the label, so at a
shift of exactly six it now follows the spelled destination:
`keySignature(to) < keySignature(from)` is flatwards, whichever way the circle
is walked.

### Two smaller things, read back at the same time

`DIRECTION_WEIGHT`'s doc comment still said play-to-name was weighted highest;
pass three put the three crossing directions above it and did not update the
prose. And `DEFAULT_PREFS.ladderWidths` was `FIRST_FRONTIER.widths` by
reference — one array behind two module constants, harmless only for as long as
nothing edits a frontier in place. Both corrected in passing.

## The morning the app stopped noticing

Written down after a fortnight of practice and one sentence that had to be taken
seriously: _it still feels very unresponsive to my practice, and the
repetitiveness doesn't feel like actual practice — it feels like "okay I have
done this, I knew this, now what?"_. Underneath it, four specifics: always the
same triads to listen to, always **Linstead Market**, always parked on _the home
chord_, and a piano that answered some questions and ignored others.

None of that was a preference. All four were the same account being read wrong,
or being read right and then not being told.

### The ladder had rolled back and stayed there

The previous entry fixed the settings menu's ability to write a stale
`ladderWidths` over a live one. It stopped the damage; it never repaired the row
it had already done it to. And the repair mattered more than the fix, because of
what `readFrontier` does on a row with no widths on it: it converts the legacy
`ladderKey` / `ladderRung` into the frontier that pair always meant —
correctly, exactly, and **without ever writing the answer down**.

So an account whose widths had been lost re-derived the same two-cell frontier on
every request, for ever. The one this was found on had been through all seven
rungs of C and the scale of G. It came back every morning as _the home chord in
C_, `[1, 1, 0, 0, 0, 0, 0]`.

Everything the complaint listed follows from that one array, and each consequence
looked like its own separate bug:

- `vocabularyFromRungs` saw one shape — a major triad — so `isReady` cleared nine
  tunes out of twenty-nine. The composer was picking from nine, and doing it
  correctly.
- `workingPosition` reported the deepest _open_ rung, which was the home chord.
  So the hero said the home chord, the review count was the home chord's, and
  "ready to move on" was asked about the home chord.
- The drill room meanwhile went on asking about the sevenths and the relative
  minor, because `schedulableCards` reads the card bank and the card bank had
  never forgotten. **The two halves of the app disagreed about where the learner
  was**, and only one of them was wrong.

The card bank is the repair. `ensureLadderCards` is the only thing that ever
writes a ladder card, so a card is _proof_ that its cell was open — better
evidence than a settings row, which is a cache and had been clobbered.
`frontierCovering` turns a set of cells back into a staircase, raising each rung
to at least the width of the one below it so that a bank which lost its shallow
rungs still comes back well formed, and `widest` merges that with whatever is
stored, so the repair can only ever give ground back.

It runs only where `ladderWidths` is absent, which is exactly the damaged shape,
and it writes. Once a width array is on the row — by this, or by any deepen or
widen — the stored value is authoritative for ever and **step back keeps
working**, which it would not if the bank were consulted on every read. That is
the whole reason this is a migration and not a policy.

On the account it was found on: `[1,1,0,0,0,0,0]` becomes `[2,1,1,1,1,1,1]`, and
the tunes a mission may be set on go from nine to twenty-three.

### The offer to move on was hiding behind twenty-eight other things

The "move the ladder here" button existed only when the workout's _one new thing_
happened to be the next rung. `chooseNovelty` ranks the rung last unless the
current one looks solid, and ahead of it sit nineteen progressions and nine
grooves. So on any account past its first week the offer was simply never on
screen, and somebody doing exactly what the app told them to do could practise
for a fortnight and never once be shown the way forward.

Two things were tangled and are now separate. The **new thing** stays whatever is
genuinely new. The **invitation to open more ladder** rides beside it, as
`workout.openNext`, whenever the record says the rung has been met. One
suggestion in one place, and the novelty slot no longer gets a vote on whether it
appears.

Three things had to change for the invitation to be worth making.

**It was measured in the wrong place.** `rungProgress` counted one key — the last
one the rung was opened in — while `ladderPath` sums across every key the rung is
open in. `looksSolid`'s own comment says those two had better agree. They did not:
a rung practised solidly in C and freshly opened in G came back as whatever G
held, which on the morning it opens is nothing. The path drew the step as done and
the button under it stayed dark. It counts across the open keys now, which is what
"do I know this yet" means for an idea that is the same in all twelve.

**Being stuck is not the same as being unready.** The account had answered the
home chord eighty-five times at forty-nine per cent. `looksSolid` is false there
every single morning, so the app never said anything — and the honest reading of
eighty-five attempts is not _you are not ready_, it is _this rung has stopped
being able to teach you anything_. `hasOutgrown` fires at three times
`suggestAfter` regardless of accuracy, and `readyToMoveOn` is the two together.
The multiplier is not tuned against anything and does not need to be; it only has
to be far enough past the suggestion that nobody reaches it while the rung is
still working. The sentence beside the offer says which of the two earned it,
because "twelve of fifteen right" and "you have answered this eighty-five times"
are different invitations and the reader deserves to know which one they are being
given.

**And it pointed at a move that no longer existed.** `nextCell` answers only for
deepening and goes quiet once every rung is open in at least one key — which is
precisely where somebody who has worked through one key ends up, and precisely
where the whole of the remaining ladder is breadth. The button was wired to
`deepenLadder`, which returns the frontier unchanged in that state: pressed,
redirected, nothing moved. `nextOpening` asks for depth and falls back to breadth
and says which it got; `openLadder` makes the same move server-side. The repaired
account lands here immediately — seven rungs of C finished, eleven keys untouched
— and is now told to take the home chord into G rather than being told nothing at
all.

### Twenty-five runs of one tune, chosen by a composer that knew the count

`composeMission` rotated its ready pool one step a day. That sounds like variety
and is not: every workout started before midnight gets the identical tune, and a
pool of nine comes round once a fortnight. The record held twenty-five runs of
Linstead Market and none at all of six tunes the same account had been cleared
for — and `plays` was already an input, used only to print _played four times
before_ in the instruction.

So the count leads and the rotation breaks the ties. Least played first, which
means finishing a tune moves it to the back and the next workout of the same day
goes somewhere else without any notion of "today" being involved. The sort is
stable and is applied to the rotated list, so an account that has played nothing —
every count zero — behaves exactly as it did before, which is the property the
change had to keep rather than an accident of it. Linstead Market goes from first
of nine to last of twenty-three.

### The button that graded itself correct

The worst of it, and it had been there the whole time.

`hear_name` and the naming half of `degree_play` had no way to answer. The only
control was a button reading **Reveal the name**, and pressing it ran
`record('good', true)`. `markNamed` and `choicesFor` had been sitting in
`drill.ts` since they were written, called by nothing.

Eighty of one account's hundred and eleven naming answers were that button. Every
one of them told FSRS the card was known and stretched its interval; every one of
them went into the rung accuracy that decides whether the app ever offers to move
on; every one of them went into the percentage the end screen reports as _how it
went_. The single number the app offers as feedback was partly a count of button
presses.

Four buttons now: the right name and three drawn from the workout's own material
by `nameNeighbours` — same kind first, same key first, because those are the two
axes a mistake actually runs along. A degree keeps both halves, which is what its
instruction has always promised and the page used to abandon at the interval:
play the chord the numeral asks for, _then_ say what you played. Playing it right
and then calling it something else is not a question you answered.

A wrong answer is worth more than a fake right one. That is the whole argument.

### The sustain pedal was marking questions wrong

Both the spacebar and the pedal landed on `advanceHandsFree`, which on an
unanswered question called `skipCard` — `record('again', false)`, and on to the
next one. Pianists pedal continuously. The account had forty-three failed
`hear_play` answers, most of them under three seconds, which is not somebody
failing to find a C major triad; and that accuracy is what `looksSolid` reads, so
**the pedal was quietly holding the ladder shut**.

The two are no longer the same key, and the distinction is not a preference: a
spacebar press is unambiguous, because nothing about playing the piano involves
one, so it can still mean _I am stuck, show me_ — which records `again` honestly,
since being shown it is a real thing to record. A pedal press is part of playing,
so while a question is waiting for your hands it now means nothing at all. Once
the question is answered both mean the same thing again, which is when hands-free
actually matters. The line under the keyboard says so rather than advertising a
pedal that no longer does anything there.

### And the pedal was breaking chord recognition as well

The other half of _sometimes it responds to the piano and sometimes I have to
click Next_, and the more insidious half. `ChordEvent.notes` is everything
**sounding** — the right answer for a wheel showing what the room can hear, and
the wrong one for marking a chord, because with the pedal down it holds the last
four chords too. `markPlayed` refuses extras, correctly, so a correct C major
arrived as a C major with four notes to lift and was never once marked right. On
a real piano the drill answered to the mouse and nothing else.

So `ChordEvent` carries `held` beside `notes` — what a finger is on, as opposed
to what is ringing — and everything that _grades_ a gesture reads that, while
everything that _draws_ one keeps reading `notes`. The live "add this, lift that"
line moved too; it was telling a pedalling player to lift notes no finger was on.

One thing had to change with it. `flush` suppresses a chord identical to the last
one, which under the pedal is true of playing the same chord twice: the sounding
set never changes, so the second gesture was swallowed and a drill asking for the
same shape twice in a row never saw the answer. It compares both sets now — a
gesture is different if what your fingers are doing is different.

### Left alone, and said out loud instead

`see_play` and `play_name` are generated for every chord on every rung and are in
no task's direction list, so nothing has asked one since the six-block session was
retired. Two of the five cards a chord owns are dead, and `isRetiredIntroduction`
— which exists to stop `see_play` outstaying its welcome — is guarding a
direction nobody draws.

Adding `see_play` to the function task was tried and taken back out. It fights an
explicit decision in `scheduler.ts` — _a symbol you can already play is a question
the chart asks all day with a band behind it_ — and on a first morning it fills a
task called Function with a scale, which is exactly the day-one honesty the
composer's tests are there to protect. The argument for adding it was that the
drill room felt monotonous, and the monotony had a better cause, fixed above:
nine tunes and a two-cell frontier. Whether the app should ask a written chord
symbol at all is a curriculum decision, and it should be made deliberately rather
than as a side effect of a bug hunt.

## The relative minor, and the one the app kept handing over instead

Reported the morning after the previous entry shipped, and it is a good deal
older than that entry: _I tried a lesson on "relative minor" in the C scale and
then had to play St. James Infirmary that had Cmin and Fmin, which is not part of
A minor. Same for Wade in the Water — suddenly the C minor scale, which is not
the relative minor of the C scale._

Exactly right, and the tune was in C minor. Three flats, a key signature nobody
had been shown, on the morning after a lesson whose entire selling point is that
it introduces **no new notes**.

### One key name, two different keys

`realiseChart` resolves Roman numerals against the **major** scale of whatever
key name it is handed, whatever the chart's mode — a deliberate convention, since
that is how numerals are written on every chart, and documented where it is done.
So `st-james-infirmary`, whose grid is `i · i V7 · i · iv`, realised in "C" comes
out **Cm, G7, Fm**. That is C minor: the _parallel_ minor of C major.

And the ladder has never taught it. The relative minor rung in C teaches **A
minor** — the same seven notes read from the sixth degree, which is the whole
reason it is the gentle seventh rung rather than a new key signature. C minor is
on this ladder too, but it belongs to the E♭ stage, seven keys along, as _its_
relative.

So `mission.keyCenter` was one string doing two jobs. For a major chart it meant
C major; for a minor chart the same string quietly meant C minor, and nothing
anywhere asked whether that key had ever been opened.

### The gate could not see it, because it was only looking at chords

The vocabulary gate cleared the tune, and correctly by its own rules: the demand
is `minor` and `dominant seventh`, and both of those are taught. The fourth rung
builds a chord on every degree of the major scale, three of which are minor
triads. So **the minor triad arrives three rungs before any minor key does**, and
a gate that only reads chord shapes cannot tell those two facts apart.

That is a fourth way to be lost, and it now has an axis of its own beside the
shape, the device and the crossing. `Demand.tonality` is major or minor;
`Vocabulary.tonalities` is what has been opened. `vocabularyFromRungs` grants
`major` for any rung at all and `minor` only for `relative-minor`, and that is the
only place in the app the minor tonality is ever granted — which is what makes the
rule checkable rather than merely intended.

`vocabularyFromProgressions` deliberately grants nothing here, and the comment
says why: a progression written in the minor is _material in_ a minor key, not a
teacher of one. It has to be placed in a key itself, on exactly the terms a tune
does. Letting one confer the tonality by being met would close the circle that
made this possible in the first place.

### And then the key it actually goes in

Gating alone would have been half a fix — it would have locked the tune until the
seventh rung and then still set it in the parallel minor. `minorKeysReached` reads
the frontier for the minor keys the ladder has genuinely opened: the relative
minor of every stage where that rung is open, as bare tonics, because `A` plus a
minor chart is what prints as _A minor_ everywhere in this app already.

`composeMission` then picks from those, preferring **the relative of the key the
workout is already in**. That is not a tie-break dressed up as a principle: it is
the answer a person expects the morning after a lesson called _the relative
minor_, and it is what the tune becomes — Am, Dm, E7, every note of C major plus
the one G♯ that makes a minor cadence.

The same thing was waiting one slot along, and reachable sooner. A quarter of the
progression library is minor and `realiseProgression` carries the identical
convention, so `i – iv – v – i` offered as _one new thing_ "in C" was Cm, Fm, Gm —
in the first week of an account. It is held back and placed by the same rule. The
home page's own picker, incidentally, has been doing this correctly all along:
`keyFor('minor', 'C')` returns `Am`. The app knew the rule in one place and not in
the other two.

### Two smaller things that followed

`composeMission` filters minor charts out when no minor key is open, on top of the
tonality gate that already refuses them. Two guards for one fact looks redundant
and is not: the gate is derived one module away and the composer takes both as
independent inputs, so this is the one that makes _the key exists_ true by
construction rather than by the caller having wired them from the same frontier.

And both the mission instruction and the novelty line now say **A minor** rather
than **A**. A bare `A` above a task that is about to hand over Am, Dm and E7 is
the app being vague about the exact fact this pass exists to get right — and it is
part of why the bug was invisible on the page as well as in the composer.

## Notes — the app explained to somebody who has not signed in

`DECISIONS.md` is 5,000 lines of why, `README.md` is a tour, and `CONTRIBUTING.md`
is the house rules — and all three are written for somebody already looking at the
source. There was nothing that explained the music theory the app encodes, and the
parts it has derived from that theory, to a musician deciding whether the thing is
worth their evening. `/notes` is that: three illustrated essays, public, at a
reading measure, semi-technical.

### Routes, not an artifact

They are SvelteKit pages under `src/routes/notes/`, committed and deployed with
everything else, because a page that explains the app should live at the same
origin as the app, be indexable, and not rot in a chat log. `hooks.server.ts`
gains `/notes` in `PUBLIC_READ_PATHS` beside `/demo` — GET and HEAD only, no
session, and a prefix guard that already refused `/demonstration` refuses
`/notesomething` for free. The root layout renders them bare for a signed-out
visitor, so `+layout.svelte` here supplies the only chrome: a line back to the
app and to the index.

### The one place the type is set for a chair

Everything else in this app assumes a screen most of a metre away on a music
stand, which is why the floor type size is far above a normal UI's. Prose read in
a chair is the opposite constraint, so the body of these pages runs in a serif —
a system stack, `Iowan Old Style` through Georgia, nothing vendored and no extra
request. Every label, numeral, eyebrow and figure caption stays in Space Grotesk
and IBM Plex Mono, because those are the fonts that carry meaning here. The serif
is the signal that this is writing rather than app chrome.

### The colour rule does not relax

Hue still means pitch, and nothing else. The only colours on these pages are the
twelve pitch classes, pulled from the same injected `--pc-*` properties the rest
of the app uses; every other distinction — a citation, a figure outline, an
emphasised table row — is made in weight. The figures are hand-drawn SVG rather
than the live `Wheel` component: they have to hold still and be read, and several
of them show a state the real wheel only passes through — a single radial spoke,
one chord shape rotated onto another, the brightness block mid-slide.

### Three essays, in the order the app works in

See, then drill, then hear and count. `hue-means-pitch` is the music core and the
wheel — notes spelled not numbered, twelve colours from seven, five circles of
fifths stacked so a chord is a shape you rotate. `the-ladder` is the curriculum —
the frontier, cards that do not exist until reached, FSRS with its two knobs off,
the workout composed from the date, the crossing exercises and the readiness gate.
`naming-and-counting` is recognition, roman-numeral analysis, the generated band,
guide-tone judging, and a record with no daily streak. They are linked from the
landing page's nav and footer and from each other — not from the signed-in
`AppNav`, which is a deliberate fixed five and not the place for an essay.

---

## Twelve stations, seven lines — Today stops naming a place that is not there

The complaint was that the home page did not make sense, and the specific thing
named was the banner: it says which scale you are "currently in", and then you
press an exercise and get questions in three other keys. Both halves of that are
the page's fault and neither is the scheduler's.

**There is no key you are in.** The ladder holds a `Frontier` — one count per
rung, saying how many keys that rung is open in. Eighty-four cells, some open. It
is a _set_, and a set has no location. `workingPosition()` invents one because
something has to fill a banner, and its own comment has said so since the
frontier landed: _"a frontier is a set and a lesson is a place, so something has
to answer what am I working on"_. Nothing gates on that answer. It was the
largest object on the screen and it was the one thing on it that was not a fact.

**And pinning a key was never a filter.** `leadWithPinned` puts at most half the
questions on what you pinned and fills the rest from every open cell — _"a pinned
choice does not narrow the queue, narrowing is the cage this milestone is
undoing, it leads it"_. That is the right behaviour and the page had never once
mentioned it.

Two further faults fall out of the same place. The twelve keys were drawn three
times within a screen of each other, meaning three different things: the pinned
key in the banner, the frontier's breadth as twelve pips on every rung row, and
the record's warmth as a strip of swatches. And three controls looked identical
and did unrelated work — pressing a swatch set `openKey`, which only filtered a
list; pressing a rung set `choice`, which led a queue; pressing _Wider_ posted a
form that opened material which had not existed a second earlier. Browse,
emphasise and build, in one vocabulary of coloured key-shaped things.

### The model was already a transit network

Not a metaphor laid over the data — a reading of it. A rung is a line, a key is a
station, `isOpen` is whether that line calls there, `widths[r]` is how far the
line has been built, `rungsOpenIn` is the size of an interchange, `widen` adds a
stop, `deepen` opens a line, `narrower` closes one, and `Makeup.keys` is a list
of calling points. Every one of those already existed.

The app also already has a circle: Explore's wheel is the circle of fifths, and a
second circle on Today would be two drawings of one fact. So this is Beck's
distinction rather than a duplicate — the wheel is the geography and the network
is what has been built on it.

**The map is laid out by accidentals, not by `STAGES` order.** The curriculum's
order is a route, and routes make bad maps: it alternates sides, so two keys
adjacent on the page are two accidentals apart in opposite directions. Laid out
by accidentals, C sits in the middle, one step is one accidental, and one stop is
the dominant going one way and the subdominant going the other. The ends meet —
G♭ is six flats, B is five sharps, and one more sharp than B is F♯, which is G♭ —
so the last station the ladder opens is the one that closes the circle. That is
drawn as a dotted join and it had never been sayable before.

### Hue still means pitch, so the convention inverts

A transit diagram's signature is coloured lines. A line here is a rung and a rung
has no pitch, so it cannot have a hue. **The stations carry the colour and the
lines are drawn in weight.** This is better than the convention rather than a
compromise with it: colour now reads vertically and structure horizontally, the
two axes stop competing, and every hue on the drawing is a tonic. The rule is
kept without one exception, which is more than the page it replaced managed.

### Borrowed chords turned out to have an address

Putting the progression library on the map meant working out where each of the
nineteen sits, and the answer is two derived facts, in `curriculum/atlas.ts`.
**Where it opens** is the shallowest rung that builds every chord it keeps inside
the key, raised to the relative minor for a minor-mode one because that rung is
the only thing in this app that grants a minor key at all. That number answers a
question the level never could — _where can I play this_ — because a progression
on a line open in four keys is playable in four keys. **What it borrows** is
every chord neither C nor A minor builds, paired with the nearest key that does.

The pattern that fell out was not designed in and is the best argument for the
centred layout. Every borrowed and blues chord in the library comes from the flat
side; every secondary dominant comes from the sharp side. The ragtime circle
borrows from A, D and G — three consecutive stations walking inward to C, so it
is not a metaphorical journey but a literal one. The backdoor cadence approaches
from three stops flat, which is what its name has always meant. The tritone
substitution comes from six stops out, the far terminus, which is why it sounds
the way it does. And two progressions borrow from nowhere — `sus-resolution` and
`line-cliche` — because no key builds a suspended chord or a minor-major seventh
as a diatonic one. That is the same pair `ROADMAP.md` records as _two shapes
still taught by nothing_, arrived at from the opposite end.

Ties are decided flat-first, and that is not arbitrary: F minor is diatonic to
both E♭ and A♭, and in C it arrives as the borrowed `iv` — borrowed from C minor,
which is three flats, which is E♭'s. The rule and the theory agree.

### Travel and open, and they never share a control

_Travel_ is the map: every station on the built network is one press away,
nothing is spent, nothing advances, and pressing an intersection pins a rung in a
key because an intersection **is** one cell of the frontier. _Open_ is a separate
panel with the only controls that change what exists — open the next line, open a
line at one more station, close the last stop. **Open** rather than _extend_ or
_develop_: it is already the app's word (`isOpen` is the one question the card
generator asks), it pairs with _close_, and _develop_ would spend a word that
means something else at a piano.

Pressing keeps itself honest. A line that does not call at the station you just
pressed is not a departure the network can make, so the pin drops to the deepest
line that does; pressing a line whose stops do not include the current station
moves the departure to that line's terminus. Both are the rule the old step rows
already kept, made visible.

### The board replaces the banner because a board claims nothing

A departure board does not say where you are. It says what is leaving, from
where, on which line, and what it calls at — which is exactly and only what a
workout is. `callsAt` in `session/progress.ts` is the second row, and it is a
promotion rather than a new number: `describeMaterial` has been printing those
keys in a task's sub-line all along. Said on the board, the oldest confusion in
the app becomes its plainest sentence — you pinned E♭, the train starts at E♭ and
calls at everything else you have opened. Nobody has ever been confused by a
train that does not stop only at its origin.

**The crossing task is left out of the calling points on purpose.** Its whole
question is which key the music went to, so listing its keys would hand over the
answers before the workout starts — the same reason `previewLine` already refuses
to name them.

### Four layers, and one band that answers one question

Everything is on the map, switchable: _Record_ fills the station roundels from
`chord_attempts`, _Today's run_ rings the departure and the calling points,
_Crossings_ draws the near four where they actually are, and _Progressions_ draws
where a chosen one borrows from. Crossings and Progressions share the band above
the stations and turn each other off, because that band answers one question —
where else does this key connect — and it can only answer it about one thing at a
time. With neither on, the band carries the loop closure.

The progression list did not disappear; it stopped being a rival to the map and
became the index into a layer of it, still grouped by the seven levels
`PROGRESSION_LEVELS` names.

Both layers say their chords in the key you are actually departing from.
`sayInKey` transposes the root by fifths and respells from the destination's own
side of the circle, and the source station moves with it — moving the chord and
not the station it comes from would be worse than moving neither.

### What this cost, and what came out

No new stored data and no new behaviour: the composer, the scheduler and the
three frontier moves are untouched. `curriculum/atlas.ts` holds the music —
stations, neighbours, which key builds a chord, where a progression sits — and
`session/network.ts` turns that into coordinates, taking `ladderPath` and
`keyStandings` as arguments rather than re-reading the frontier, so two readings
of one frontier cannot disagree. Both are pure and tested without a browser, the
arrangement `wheel/geometry.ts` already has with `Wheel.svelte`.

Out of `+page.svelte` went the hero, the seven step rows, the eighty-four pips,
the twelve-swatch strip, the key legend and the disclosure called _choose
something else_. Nothing that was reachable stopped being reachable. The page's
`journey` payload went with them — `network()` counts its own cells — while
`totals` stayed, because _how much have I got right so far_ is the one number on
this page that can only ever go up.

`workingPosition()` survives, and only as what it was always good for: the seed
the picker opens on. It stopped being a headline, which was the single thing it
was ever wrong about.

### The dashed station you could press and could not reach

Playing the new page found four faults in one gesture, and they were all the
same fault seen from different sides: **the map drew things the rest of the app
would not honour.**

**You could depart from a station that was not on the network.** Pressing a
dashed roundel made it the pin, the workout was composed with that key centre,
and the questions came from wherever the bank actually had cards. The board said
F, the drill said G, and nothing on either page admitted the difference.
Pressing a station is now two different things depending on the station: one on
the network becomes the departure, one that is not is only _read_ — the panel
opens on it, the map marks it `READING` rather than `DEPARTS`, and the run stays
where it was. Reading a station you have not opened is a perfectly good thing to
want; leaving from one is not a thing the network can do.

**Three lines pointed a stub at F and only one of them could take it.** A
frontier of `[2, 2, 2, 1, 1, 1, 1]` has three lines whose next key is F, and
`widen` refuses two of them — a rung may never be open in more keys than the
rung above it. `network()` was drawing all three. It now asks the same question
`widen` asks, off the path rather than off a frontier, so a stub on the diagram
is a stop that exists. A test walks sixty moves of a growing ladder and asserts
no stub is ever drawn that `widen` would refuse.

**And there was no control that took one.** `widenLadder` opens whichever line
`nextWidening` picks — the deepest with room, which is the right default and was
the only thing on offer. So the diagram could show a dashed stop at F on the
scale while the only button widened the triads at G, and the way to reach F was
to widen repeatedly until the deeper lines ran out of room. `widenLadderAt` takes
the line by name, the `?/widen` action takes a `rung` field, and the panel under
the map is now titled for the station you are reading and offers the one move
that puts it on the network: **Open the scale at F**. Where nothing can reach it
yet the panel says so and names what comes first — _the ladder does not skip_.

Opening during a workout is allowed, and the first draft refused it for a reason
that turned out to be wrong. A workout's queues are card ids, fixed when it was
composed and stored in `plan_json`; opening a line writes a frontier and creates
cards and touches neither. Refusing it meant noticing mid-practice that you
wanted F and having to stop the workout to say so.

### The pin led by skill and never by key

The fourth fault was underneath the other three and is the one worth keeping.
Pinning **F · the scale** and departing asked for the G scale, and that was not
the map's fault: `earQueue` led with the pinned _skill_ across every key and
took whichever card was ripest. `functionQueue` has never done that — its
`spreadByKey` takes the key centre as the lane to lead with, and its comment
gives the reason in as many words: _choosing the sevenths in F and being asked
about the sevenths in B first would be an odd way of honouring it_. The ear queue
simply never got the rule.

It has it now. Only the pinned block is reordered, so the queue still runs on
into every other key the frontier has opened — leading, not narrowing, exactly as
before — but it starts where the board said it would. The board's calling points
follow the same discipline: the departure is listed first only when the leading
line actually calls there, which is now a guarantee rather than a hope.

The session says what run it belongs to. `Task 1 of 3 · F` read as _this task is
in F_, which is not what a key centre means; it is `Task 1 of 3 · from F · the
scale` now, and the line over each question has always named that question's own
key. Two true things with a sentence joining them.

### Seven of the twelve scales ran off the end of the keyboard

Reported as _the F♯ and the G are off screen_, and the report was generous: the
keyboard was hard-coded to `from={48} count={29}` — C3 to E5 — while the ladder
asks for notes from 47 to 83. B, B♭, A, A♭, G, G♭ and F all climb past the right
edge. The window is cut to the material now, snapped to a white key and never
narrower than the twenty-nine keys it has always been, so nothing shrinks for a
question that already fits and nothing falls off one that does not.

It is cut to what `drill.ts` **poses**, not to what the card stores, and that
distinction turned up a second bug. `scaleItem` built its voicing as
`scale(k).map(midi)` under a comment claiming the octave carries were already
there. They are not: `scale` transposes intervals and `midi` reads the octave off
the note, so G major came back as G4 A4 B4 **C4** D4 E4 F♯4 — three notes up and
then an octave down. Nothing ever heard it, because `scaleVoicing` rebuilds the
run from the stored root before it is posed, which is why it survived this long;
the keyboard window was the first thing to read the array raw, and it framed the
question a fifth too low. `scaleItem` now carries, with a test over all twelve
keys asserting every scale ascends and spans exactly an octave. Cards already in
the bank keep the old array, which is the other reason the window is cut to what
is posed.

### A correction, made before this shipped

The first pass at the dashed station refused to depart from one. The reasoning
looked sound — a key the ladder has not opened holds no cards, so it is not
somewhere a train can leave from — and the premise was simply false.
`startWorkout` calls `cardsForRung` on whatever the picker pinned _before_ it
composes anything, so all eighty-four cells have always been startable and the
cards are made on the way out. The README has said so since the picker existed.

Refusing it would have deleted the whole of _exploring and advancing are separate
decisions_ to fix a symptom whose cause was somewhere else entirely — the ear
queue ignoring the pinned key. So the block came out again, and what is left in
its place is language: a station the ladder has not reached says **ahead of the
ladder** rather than _not open_, which is the difference between a distance and a
refusal, and the panel that offers to open it says plainly that departing does
not wait for that.

## The first workout was the hardest one

A new student was onboarded and the morning went badly. Every complaint turned
out to be a real fault with a name, and the record had them all written down
before anybody said anything.

Here is the first workout that account was actually given, from `plan_json`:

1. **Where are we?** — six crossing questions. A cadence sounds, no key is
   written down, play the note it comes home to.
2. **Ear** — three questions, the C major scale, the same card three times.
3. **One new thing** — the twelve-bar blues in C, and one button: _Tried it_.

The account was forty seconds old. Its entire vocabulary was the C major scale.
It answered the crossing task 2/6, took it again, and answered 0/6.

### The question was never the answer's size

`cardsForKeyCentre` and `cardsForKeyMoved` made a card for every key the
frontier had opened at all, from the first morning, and the comment defending
that is worth quoting because it is a good argument for the wrong thing:

> The stimulus is allowed to be richer than the vocabulary, and that is the
> point... The answer here is a single note, and a single note is inside
> everybody's vocabulary from the first minute.

Every clause of that is true and it measures the wrong end of the exercise. The
answer is one note; the **question** is three triads in an unnamed key, and the
whole of the task is telling twelve highly confusable categories apart by ear.
Tillmann, Bharucha and Bigand really do say tonal knowledge is acquired by
exposure — over years of listening, not over six questions on a Tuesday with a
score attached to each one. What the readiness rule was protecting was the
hands. Nothing was protecting the ear.

So both are withdrawn. `pivot_play` survives, because it is the one crossing
question that is read rather than heard — two numerals, one chord, find it — and
because it already waited for the rung that builds a diatonic seventh. The task
is renamed **The hinge**, which is what it now asks, and its skill row moves from
level zero to level six with the sevenths rung as its prerequisite. That number
was the bug in miniature: a skill declaring itself answerable before anything had
been taught.

The two directions stay in the `card_direction` enum and the rows stay in the
table. Postgres cannot drop an enum value while rows hold it, and those rows are
somebody's practice record — twelve reviews, two of them right, on the morning
this is about. Retiring is a _reading_ rule instead: `RETIRED_DIRECTIONS` in the
schema, `CardDirection` narrowed to exclude them so the compiler finds every call
site, and two filters at the only two seams that load cards. The app cannot see
them; the record still says what happened.

**Removing the near-relation grant costs no tune, and that is measured rather
than hoped.** `vocabularyOf` used to hand out all four near relations the moment
any rung was reached, on the honest grounds that `cardsForKeyMoved` taught all
four from day one — so with that exercise gone the grant had no teacher behind
it. Walking the book: of forty-five charts, **two** demand a crossing at all,
and both of them also demand `other`, which nothing has ever taught. The count of
ready charts at every one of the seven rung depths is identical with the grant
and without it. The gate now says nothing teaches a key change, which is true,
where before it said the opposite, which was true only while an exercise nobody
could answer was propping it up.

### A new thing you cannot do is not a new thing

The novelty slot asked two questions about a progression — _have you seen it_,
and _is there a minor key to put it in_ — and never the one the mission has
asked all along, which is whether the chords have been built. So the blues went
to an account five rungs before its first dominant seventh. Walking the library
against the ladder: at rung one, **no** progression in the library is playable;
the first becomes available at the home chord, and there are five by the fourth
rung. The slot now runs the same `isReady` check the mission does, over the same
vocabulary, sorted by the same `reachOf` — so the first progression to arrive is
the plainest one that qualifies rather than whichever the day's rotation landed
on.

Grooves get a smaller version of the same rule. _New groove · reggae. Turn
comping on._ was offered on a morning when the composer had already worked out
that no tune in the book was playable and had said so, on the same screen, in
`missionHeld`. A groove is a thing you play over. It waits for something to play
over.

What falls out is the shape a first week should have had from the start. With
nothing ready and nothing to play over, the only honest new thing left is the
next step on the ladder — so the first workout is now **three ear questions on
the C scale, and the home chord of C**, and the ladder is what the novelty slot
offers until the ladder has taught enough for anything else to exist.

### Tried it, in the past tense, about something that never happened

The new-thing screen was a sentence, a wheel drawn in the workout's key, and one
control reading _Tried it_. For a progression there was nothing on it to try:
the novelty never became cards, so "twelve-bar blues in C" was a description of
music that appeared nowhere on the page. The button was a receipt for an event
the app had not staged.

The chords come first now — a rung's shapes, a progression's steps, in order,
each lighting on the wheel as it sounds — and the primary control is **Hear it**.
_Tried it_ moves behind it and appears once there is something it could honestly
be about. The pedal follows the same rule the mission taught it: the hands-free
key does whatever the primary button says, so it hears the thing first and
confirms second.

### The tour was showing pages and reading as a test

Two faults, one cause. The tour cut a spotlight out of the scrim around each
page's `<main>` — the _whole page_ — and left the layer click-through, so what a
first-time user met was a live, fully interactive page with a hole cut around it
and a card in the corner. That is the grammar of _do something here_. Nobody was
being asked to do anything.

So: one scrim over everything, `pointer-events: auto` so presses land on it and
stop, the `data-tour` attributes deleted from all five pages, and the Next button
grown to the full width of the card, because with the page inert there is
precisely one live control on the screen and it should look like it. And the
thing that was never said, said: _Nothing to do here — this is a look around._

The tour also ended wherever it happened to be standing, which was `/explore`,
under a button reading _Start practising_. It lands on Today now — finished or
skipped, both — which is the page it opened on, the page every sentence in it
builds towards, and the only page in the app with a Depart button on it.

### What is still open

`cadenceIn`, `CADENCE_NAME` and `describeCrossing` in `crossing.ts` now have no
caller but their own tests. They are left where they are: they describe key
relations rather than the exercise that was built on them, and the next crossing
exercise will want all three. Deleting a correct, tested model because the thing
standing on it fell over is how a codebase forgets what it knows.

## Two directions the app made and never asked

The workout composes cards in five directions per chord and queued three of
them. `EAR_DIRECTIONS` takes `hear_play` and `hear_name`, `FUNCTION_DIRECTIONS`
takes `degree_play`, `CROSSING_DIRECTIONS` takes what is left of the key
questions, and `tieredPool` is called with one of those three lists and nothing
else. Nowhere in the app asked for `see_play` or `play_name`. `directionsForItem`
made both, for every triad and every seventh in every key the ladder had opened,
so they accumulated in the `cards` table with SRS rows that were due the moment
they existed and could never be reached. Confirmed on the live database before
anything was changed: an account there holds `rung:tonic-triad` cards in all five
directions, and every review written against that rung is in a direction some
pool asks for.

The header comment at the top of `workout.ts` said the two drill queues
"partition" the bank by direction. They did not partition it; they covered part
of it, and a pool is defined by what it takes, so nothing in the app was ever
defined by what was left over. That is the whole of how this survived: no test
could fail, no screen could look wrong, and the only symptom was a table filling
up with questions nobody would ever be asked.

The two directions turned out to be unasked for opposite reasons, and they get
opposite answers.

### `play_name` was `degree_play` with the key taken out

`pose` shows it `detail ?? degree ?? label`. A triad or a seventh carries no
`detail` — `toPayload` names the fields it copies and `triadItem` sets none — so
on the only items that ever had this direction, the whole question was
`payload.degree`: a bare numeral, no key, _play it and name it_. Which is
`degree_play`, minus the half that makes it answerable.

This file already contains the argument that condemns it. Under _`play_name` was
already asking the degree question_, written when `degree_play` was added: **"The
key travels with the question. A workout's function task crosses keys by design,
so `IV` on its own is not a question. `IV — E♭` is."** That sentence was published
as the reason `degree_play` earns its place, and it is equally the reason its
predecessor did not. The same entry claimed the two were "two questions with
different answers about the same chord, and the scheduler now knows that" — and
the scheduler never got the chance to know anything, because no `play_name` card
has passed through `selectDue` in the life of the app.

The relative-minor rung had already worked this out on its own. It listed
`see_play`, `hear_play`, `hear_name`, `degree_play` and stopped, dropping
`play_name` because its numerals belong to A minor and a bare `iv` would be a
wrong question with a right answer behind it. That is true of every other rung as
well, from the moment a workout began crossing keys; the relative minor only
noticed first because its numerals are somebody else's. With `play_name` gone the
special case goes with it, and `directionsForRung` is two lines: a scale, and
everything else.

Neither of the other two answers was available. The ear task cannot take it — its
whole instruction is _listen, then play or name_, and this question makes no
sound. A fourth task built on it would be the function task with the key removed.
So it is not generated any more.

The weight moved house rather than changing size. `DIRECTION_WEIGHT` had
`play_name` at 1.6, above every other chord direction, under a comment calling it
"the weakest link among the chord directions and the one the whole app exists to
fix — being able to play a thing you cannot name is the problem statement". That
reasoning is right, and it describes `degree_play` exactly: _play the chord the
numeral asks for, then name what you played_. So `degree_play` is 1.6 now and
carries the comment, and the number is the same number on the direction that
spends it. It changes no behaviour today — the function pool holds one direction,
and a weight discriminates only between directions in the same pool — and saying
that out loud is the point, since a weight that decides nothing is what this
entry is about. The `play_name` entry stays because `Record<CardDirection, …>` has
to be total and the enum is a database type. It is left at 1.6 with a tombstone
comment, because a tombstone that has been edited reads as a live decision.

### `see_play` was the introduction, and nothing was introducing anything

The opposite finding, and the more serious one. `see_play` shows you a symbol and
asks you to play it, and in `guided` mode — which is any shape's first round — the
keyboard shows the notes. It is the only question in the app that puts a chord's
name and its notes in front of you at the same time. Every other question about a
chord assumes somebody has done that.

Nobody had. With `see_play` in no pool, a chord's first meeting with a player was
`hear_play` or `hear_name` — and `hear_name` is deliberately kept out of
`guidanceKey`'s shape grouping, precisely so an ear question is never handed its
own answer. So the first time this app ever mentioned a C major seventh to you,
it played one and asked what it was. That is an exercise arriving before its
material, which is the rule `cards.ts` opens with and the rule the whole first
milestone was built around.

The machinery for asking it was already written and already unreachable.
`INTRODUCTION`, `isRetiredIntroduction` and the `retireIntroductions` option
exist for exactly one purpose — drop a `see_play` card once it has graduated,
because a symbol you can already play is one the play-along page asks all day
with a band behind it — and `tieredPool` passes `retireIntroductions: true` under
a comment reading "graduated introductions are dropped here and nowhere else in
the app". Nothing was ever dropped, because nothing was ever picked up. Two
comments in that neighbourhood still explained themselves by reference to
`plan.ts`, which was deleted when the six-block session died.

So the fourth drill task exists and it is built on `see_play`. **On sight** —
named for the question rather than the pedagogy, like every other task, and
because it completes the pair the whole app runs on. `Ear` has been holding one
half of _by ear, on sight_ on its own since the workout was written.

### It leads the day, and it does not cost a question

Two rules, and the second is the one worth defending.

It **leads**, because material before exercise is the rule at the scale of a
morning as much as at the scale of the curriculum: if today opens a rung and also
asks you to name its chords by ear, being shown them has to come first. The
guidance fade already carries across the two — `guidanceKey` groups a shape over
`see_play`, `hear_play` and `degree_play` — so meeting a chord on sight and
meeting it again by numeral twenty minutes later is round one and round two of
one shape, demonstrated and then recalled. That is what `lesson.ts` was written
for, and it has only ever had three of its four inputs.

It **adds**, rather than replacing. The sight slot is the only slot that falls
through to nothing: with nothing to introduce it builds nothing, and the day is
exactly the length it always was. On the morning after the ladder moves it is one
task more. Paying for an introduction by dropping one of the day's questions
would be the app teaching you a chord by taking away the chance to use it. Six
questions, the smallest of the four counts, because meeting a shape is not
practising it, and the size of this task is the size of the imposition it makes
on a morning where something new has already arrived.

Nothing falls _into_ the slot either. An introduction handed out to fill a gap
would be the app teaching you something for want of anything better to do. The
sight task does appear at the end of the other drills' fallthrough chains, where
it means something different: a day with new material and an empty due pile
should meet the material rather than shrug.

The first workout an account ever sees is three tasks now instead of two —
**On sight**, **Ear**, **One new thing** — and it opens by showing you the C major
scale, written down, before anything asks for it back by ear. That is _the first
workout was the hardest one_ reaching the direction that was always supposed to
carry it.

### Existing accounts have a backlog, and it burns down one morning at a time

Every `see_play` card ever generated is sitting at `reps: 0`, because nothing has
ever asked one. On the next workout every established account will find the sight
task at the front of the day, and will keep finding it for a while: an account at
E♭ · all sevenths owns hundreds of never-shown symbols and the queue takes six a
morning.

That is not a backlog in the punishing sense, and the scheduler's own
configuration is why. `enable_short_term` is off — see the note above the FSRS
parameters — so a new card rated anything but `again` goes straight to `review`,
and `isRetiredIntroduction` retires it there. One correct answer and a symbol is
out of this pool for good. Six a morning, each asked once, and the task takes
itself off the screen as the account catches up with material it was never shown.
Failing one hands it back, which is the behaviour `isRetiredIntroduction` was
written for and has until now had no way of exhibiting.

### The rows already in the table are left where they lie

`ensureCards` only ever inserts. Nothing here deletes a card, and the `play_name`
rows on existing accounts stay exactly where they are: permanently due, in no
pool, selectable by nothing. They were already inert — that is the finding — and
deleting somebody's rows to tidy a table nobody reads is a worse trade than
leaving them. `pose` keeps its `play_name` case for the same reason: a row in
somebody's bank has to pose as something rather than throw.

### The invariant, written down as a test rather than as a hope

`ASKED_DIRECTIONS` is the four pools laid end to end, exported so the rule can be
asserted: **every direction `cards.ts` can generate is in some pool, and no
direction is in two.** The test walks every rung of every stage and every
progression, collects the directions actually generated, and requires each one to
be asked by something. The second half — the lists are disjoint — is the "one
bank, four queues, nothing asked twice" claim the composer has always made in
prose and never once checked.

This is the shape of test that was missing. Every direction had a weight, a
prompt, a marking rule and a comment explaining its purpose, and not one of those
things can tell you whether anybody is ever asked it.

### What this does not fix

A progression card poses badly, and now does so in two directions instead of one.
`cardsForProgression` makes `see_play` and `hear_play` over a payload whose
`answerPitchClasses` is the union of every chord's notes, and `pose` has no way
to say _these chords, in order_ — the `sequence` field that could was removed
along with the two cadence questions that used it, in the commit immediately
before this one. So a ii–V–I sounds as one cluster and is marked against all of
it at once, which is not a chord anybody can play.

The bug predates both changes and is reachable today through `hear_play`;
`see_play` doubles how often it can be met. That is an argument for fixing it,
not for leaving progressions out of the introduction they need most — but the fix
is bigger than it was a commit ago, because the affordance it wants no longer
exists. `payload.steps` still carries the chords in order, so nothing has been
lost from the data; what has to come back is a prompt that can express a passage
and a marking rule that checks one chord at a time.

**Fixed in the entry below**, which is where the argument for the shape it came
back in is written down.

## A progression is a movement, and it was being asked as a chord

The entry above found it and could not fix it in the same commit. This is the
fix.

`cardsForProgression` builds two cards over one payload, and that payload's
`answerPitchClasses` is `[...new Set(realised.steps.flatMap((s) => s.pitchClasses))]`
— the union of every chord in the progression. For a ii–V–I in C that union is
D F A C, G B D F, C E G B, deduplicated: **seven pitch classes, which is the
whole of the C major scale.** `pose` handed it to `toVoicing` and sounded it as
one seven-note chord; `handleChord` then marked whatever you played against the
same seven and asked for all of them under two hands at once. Both directions did
this. No ii–V–I card has ever been answerable in the life of the app.

It was hard to meet and easy to miss. Progression cards are made by
`ensureProgressionCards`, which runs only when the board pins a progression on
the way into a workout — but once made they stay in the bank like any other card,
so a pin in August leaves a permanently unanswerable question in somebody's
rotation for as long as the account exists.

### `sequence` comes back, and means more than it did

There was a field for this and it was deleted a commit ago. The old
`Prompt.sequence` was `number[][]`, and it was the _preamble_ to a question: the
cadence directions sounded a passage and then asked for a single note back, so
all it had to carry was what to play through the speakers. That question is
retired and the field went with it.

What comes back is the same name over a bigger idea. `sequence` is now
`PromptChord[]` and it is the _answer_ — the chords in order, each with its own
pitch classes to mark, its own voicing to sound, its symbol and its numeral. A
progression is a movement, and the whole of the movement is what is being asked
for.

`audible` and `sequence` are never both set, and that is the invariant worth
stating: `audible` means _these notes, together_, which is the one thing a
progression must not be asked as. Whether a passage is heard at all needs no
third field, because `visible` already answers it — _empty when the question is
purely aural_ has been in that type since it was written. `hear_play` prints
nothing and plays the chords in turn through `playProgression`, the same function
the chart editor auditions changes with. `see_play` prints the numerals, which
are the progression's own name, and stays silent: playing it would be reading out
the answer to the question printed above it.

### The unit is the chord, and a wrong one costs the attempt and nothing else

`markPassage` is `markGathered`'s correction one level up. A scale is not a chord
and is marked note by note; a progression is not a chord either, and is marked
chord by chord. Within a chord nothing is relaxed — it is `markPlayed`, so
octaves and inversions and doublings are free and a note that does not belong is
still an error, because a chord _is_ notes held together.

What changes is only which chord is being asked for. A right one moves you along;
a wrong one leaves you exactly where you were. **It never sends you back to the
top**, and that is a decision rather than a convenience: the movement between the
chords is the thing being practised, and you cannot practise a movement by
restarting it every time a finger misses. The grade still comes from the same
place it always did — whether you got there without pressing _Show the notes_.

### The union stays in the payload, and it is not the answer

The obvious tidy-up is to stop storing it, and it is the wrong one. `ensureCards`
only ever inserts: a card is written once, keyed by its identity, and never
rewritten. An account that pinned the jazz cadence last month holds a row with
this exact payload, and changing what new rows carry would split the population
into two shapes wearing one identity while fixing nothing for the older half.

Both halves already carry `steps`, which is why this works on rows that predate
it. So the union stays, with a comment saying what it is — the material the
passage touches, a true fact about a progression and nothing anybody can play —
and `pose` and `markPassage` read `steps` and never look at it. A payload with no
steps at all falls back to the old single-cluster question, which is a poor
question rather than a crash, and is the right failure for a row written before
the shape existed.

### The route, and the one line that was giving the answer away

Where a scale gets `note-route` and a chord gets `chord-shape`, a progression
gets `passage-route`: a box per chord, built like the row of chords the new-thing
screen already shows, because it is the same object seen twice — there to be
heard, here to be answered. Chords behind you are drawn in full ink and the ones
ahead are dimmed, which is the verdict's weight-not-hue rule: a chord you have
not reached yet is not a mistake.

What each box says is decided by what the question has already given away. The
numeral where it is printed above anyway, the position where nothing is, and the
chord symbol once the answer is out — which is the one moment a numeral and a
spelling are worth seeing side by side. Nothing lights on the keyboard while a
heard passage is playing; the marker moves and that is all, because which notes
they are is the question.

Found by reading rather than by playing: `questionSource` prints _key · topic_
over every question, and a progression's topic is `skillLabel('prog:ii-V-I')`,
which is the string `ii7 – V7 – Imaj7`. So the corner of a listening question was
printing its own answer in lower case. It is silent about the topic for a heard
passage now, for exactly the reason it is already silent for the hinge, and keeps
the key, because every other ear question shows the key and the key is not what is
being asked.

### What this does not fix

The run header still says _Task 2 of 4 · from C · ii7 – v7 – imaj7_ while a heard
progression question is on screen, because progression cards only exist where a
progression was pinned and the header names what the board pinned. That is a real
leak and it is left alone on purpose: the header describes the run, not the card,
and making it card-dependent would flicker it on and off within a single ear task
as progression and chord questions alternate. Whether a pinned line should stay
named through a question about it is a decision about the header, and it should
be made as one rather than as a side effect of this.

## Three departures, one exercise — the ladder that never moved

Reported after a real first run: _I clicked Depart three times and did the
exercises but it was three times the same exercise: play the C scale... It just
feels like the application is glitching and makes me do the same thing over and
over._ Composed six workouts from a fresh frontier and got six identical ones,
so the report was exact rather than impressionistic.

**Nothing moved the ladder.** `openLadder` is reached from one place — the
`?/advance` form on the new-thing task — and that button had two problems at
once. It was the bordered secondary control, sitting beside a black primary
reading **Tried it** which finishes the task and forgets; and it only appears
when `openNext` is set, which waits for the standing rung to look solid, which
needs six answers, which a first workout has not yet given. So on the morning it
mattered most the only control on screen that could move the ladder was not on
the screen, and the one that was there kept you still.

Everything else followed from that. The workout is composed from what the
frontier holds; the frontier held one rung; one rung makes two cards; so every
departure drilled the C scale and offered the home chord, forever. The report
also asked which control was meant to be the way forward, which is the same
finding said from the other side: there wasn't one.

### The button now does what the screen describes

When the new thing **is** a rung — _the home chord, in C_ — opening it is the
primary action, and it says which rung it opens. Finishing without it stays,
quietly, as _Not yet_. This is not auto-advance: nothing happens behind anybody,
the ladder is still a suggestion, and the record still decides what gets
offered. The difference is that the button doing the thing the screen has just
described is now the one that looks like it.

The two cannot name different rungs, which is worth writing down because it is
what makes the label safe. `chooseNovelty` builds a rung novelty out of
`nextCell`; `nextCell` returns the cell `deepen` opens; `?/advance` calls
`openLadder`, which is `deepen ?? widenNext`. One cell, three names for it.

The pedal deliberately does not reach this one. Hands-free means the pedal
follows the primary control, and everywhere else that control ends a task;
here it opens ground that outlives the workout, and a foot resting on a sustain
pedal should not be able to. `advanceHandsFree` stops at finishing.

Because the novelty slot prefers a rung only when nothing else is new or the
standing rung looks solid, this paces itself without a rule saying so: the first
two departures open a rung each, and by the third there are tunes and
progressions to be new instead, so the ladder waits for the record again.

### A rung that builds one chord was granting the whole shape

The same walk turned up a second fault, and the report had asked for the thing
it was blocking: _we want to be presented with a very easy song to play along as
soon as possible... a two or three chord song, when we have learned those
chords._

Counted against the songbook, **all eight of the first tunes opened on
`tonic-triad`** — the rung that builds exactly one chord, C — and every one of
them asks for F and G as well. `primary-triads`, the rung whose entire job is I,
IV and V, opened **nothing**, because everything it could have opened had
already been cleared one rung earlier for a reason that was not true.

`shapesForRung` reads a rung's shapes off the chords it builds, and the fold it
uses is right and load-bearing: _a shape is a shape in all twelve_. What was
missing is that meeting one chord is not owning a shape. This ladder alternates
— a single chord to meet a sound, then the rung that builds the same sound
somewhere else — so **a rung grants what it builds only when it builds more than
one thing**. A count, not a list of exceptions, which is what keeps the
diminished triad reachable: `all-triads` builds exactly one and a per-shape rule
would have locked it away forever.

It bites exactly twice and changes nothing below: the same thirteen tunes at
`all-triads`, fourteen at the sevenths, twenty at the relative minor. Counted
before it was written, and `walk.test.ts` pins the new shape of the climb.

### The first tune was chosen by the calendar

Two smaller things stood between that and a good first play-along, both found by
walking the fixed ladder rather than by reading the code.

**It was offered in the wrong key.** Deepening widens — opening the home chord
in C also opens the scale in G — so a second-day account has G among its reached
keys with nothing in it but seven notes. `vocabulary` is the union over every
cell, which is the right question for _may this tune be set_ and the wrong one
for _where_, and the mission went to G: three chords, in a key the ladder had
taught none of them in. Each key is now asked about its own cells. **A
preference and never a gate** — an empty answer changes nothing, because
refusing somebody a tune in B for want of a formal visit is exactly the gate
this project keeps refusing to build.

**And it was chosen by the day.** `reachOf` cannot separate eight tunes that ask
for the same single shape, so the day's rotation decided which one a person met
first — _Go Tell It on the Mountain_ at 108, on the morning it was measured. Two
changes: among tunes demanding the same thing the tempo breaks the tie, because
a floor of 76 gives a beginner time to find the chord and 132 does not; and the
rotation now waits for a record to rotate. It exists so a pool of nine tunes is
not handed out one-a-day forever, which is real — but on an account that has
played _nothing_ there is no sameness to break up, and it was throwing away an
ordering that had just put the gentlest tune at the front.

The board's promise was sorted differently from the pool it promises, so it
named one tune and the composer set another. Same ordering now, and the line
above Depart stops being circular as well: it used to say _learn major in I – IV
– V – I_, naming a progression that needs the very shape it was offered to
teach, because `taughtBy` only knows the progression library. The ladder is what
teaches a shape from nothing, so `rungTeaching` names the step instead.

### What a first week is now

Walked in the app, on a throwaway database, with a fresh account:

1. **Depart** — the C scale at sight and by ear, then _the home chord_, and one
   button: **Open the home chord**.
2. **Depart** — scale and home chord drilled, then _the three main chords_, and
   **Open the three main chords**.
3. **Depart** — and the board says **Swing Low, Sweet Chariot · C · ballad ·
   ≥76 BPM. First time on this tune.**

Three departures, three different mornings, and a slow three-chord song on the
third, in the key the chords were learned in.

### Six questions about one scale, and the partition that could not see it

Left standing in the pass above and reported straight back: the first workout
still asked the C major scale six times. Worth writing down separately, because
the cause is not the one it looks like.

`MAX_PASSES` was doing its job. A drill task over a one-card pool asks it three
times rather than stopping at one, and three passes is a lesson — the guidance
machinery turns them into _guided_, then _supported_, then _recall_. What went
wrong is one level up. The four drill tasks partition the bank **by direction**,
which is what stops a card being asked twice; and a rung makes one scale as two
cards, `see_play` and `hear_play`. So the sight task looked at a pool of one and
asked three, and then the ear task looked at a different pool of one, could not
tell it was the same scale, and asked three more.

Direction is the wrong grain for this question. A chord is one thing to learn
and four cards — read it, hear it, name it, spell it from a numeral — so the
budget has to be **per item, not per card**, and `Schedulable` now carries the
item alongside the row. It is `key|kind|label`, the same three fields
`lesson.ts` keys its guidance on and for the same reason; that module had the
idea first and needed it on the page rather than in the composer. The C major
triad is therefore one item whether the home-chord rung opened it or the rung
above did, which is right: it is the same chord under the same hand.

**Three asks per item per workout, and no task takes more than half of what is
left.** The halving is the part worth arguing for. Without it whichever queue is
built first spends the whole budget and every later task comes back empty —
which is the same bug wearing the opposite hat, a first morning of six sight
questions and no listening at all. Halving makes a one-item morning _see it
twice, hear it once_, which is a lesson rather than a loop.

It binds only where there is nothing else to ask. Counted across the ladder:

| standing on           | items | drill questions |
| --------------------- | ----- | --------------- |
| the scale             | 1     | 3               |
| the home chord        | 2     | 6               |
| the three main chords | 4     | 11              |
| all seven triads      | 8     | 22              |
| a few months in       | 125   | 24              |

The last row is the configured maximum — six at sight, ten by ear, eight
degrees — reached exactly as before. Where there is material, no task asks the
same item twice anyway and none of this runs.

One thing fell out of the counts getting small: _"1 questions"_. While every
drill cycled a pool that sentence was unreachable, and a task that cannot count
to one reads as precisely the glitch this milestone was reported as. Both the
composer and the board preview now agree with their own numbers.

## The button that meant "do not make me choose" was at the bottom

Reported plainly: _the Depart button sits behind the types of exercises it will
launch, and it's not clear what to do if I just want to continue without any
conscious choices._ Both halves are true and they are the same fault seen from
two sides.

The board was composed as a description that ended in a control. Head, station,
three rows naming what leads and where it calls, four rows naming the exercises,
and then — underneath all of it — the black button. Read top to bottom it asks
you to take in eleven lines about a workout before it offers to start one, which
is a form. The one player who needs the least from that screen, the one who
opened the app to practise and not to plan, had the furthest to scroll.

**Nothing about what the button does was wrong.** `startWorkout` composes from
the frontier and the schedule, mixing something new with what has come round
again, and the picker seeds itself from `workingPosition()` so an untouched page
already holds the ladder's own answer. Pressing it without touching anything has
always been the right move. It just did not look like the right move, because it
looked like the last step of a form somebody had not filled in.

### The control comes first and the description comes on request

The go row is now the first thing under the board's own name: the station
roundel, and beside it a button that takes the width that is left. It says
**Continue**, and its second line says what that means today — `G · The relative
minor` — which is the sentence the _Leading_ row used to carry one inch above
it. That row is gone rather than duplicated. A fact about a press belongs on the
press.

The stops fold into a disclosure, `the 4 stops`, at the far end of the row of
small choices. This is the part of the report that took the most arguing with,
because the four task rows are the most informative thing on the page and
hiding good information is usually the wrong instinct. What settles it is what
the list is _for_: it describes what the button will do. Nobody reads it and
then decides differently — there is no control on it, and the only thing it can
change is which of three sizes you pick, which the sizes already say in counts.
It is a receipt printed before the purchase.

It opens by default in exactly one case, which is the case where it stops being
a description: while a workout is in flight it is a record of how far you got,
the ticks are the answer to _where was I_, and that is worth the height.

**The calling points stayed out.** _Calls at_ is the second row of a departure
board and the argument for promoting it holds — you pinned E♭, the train starts
at E♭ and calls at everything else you have opened. That is one line, it is the
thing about a workout most likely to surprise, and it is not a list of tasks.
Folding it away to win half an inch would have been tidying rather than fixing.

### Pressing the map was a one-way door

Found while moving the button rather than reported, and worth the small control
it cost. The seed and the pin are one object: `choice` starts on
`workingPosition()`'s answer and the map owns it from the first press. So
pressing a station out of curiosity silently replaced the day the ladder had
composed, nothing on the page said the pin had moved, and a reload was the only
way back.

That was survivable while the button was a summary at the foot of a form and is
not survivable now that it is the first thing on the page and says **Continue**.
`suggested` compares the pin against `data.position`, and when they differ a
quiet **back to the suggestion** appears beside the sizes. It is the smallest
possible answer: no new state, no memory of where you had been, one press back
to the composed day. Travel stays free, the map keeps every station one press
away, and the way home stopped being a reload.

### What did not change

No server work, no new fields, no change to what a workout is made of. The same
five hidden inputs post to the same `?/start`, the composer is untouched, and
the three frontier moves in the panel below are where they were. Out of the
board went the `board-foot` and the `Leading` row; in came `.go`, `.choices` and
one disclosure. The verb is the only wording change — **Depart** became
**Continue**, because the metaphor was never the problem and a first-time reader
should not have to hold a train in their head to know that the black button
carries on with the lessons.

### Three ways to choose, and two of them did nothing

Reported straight after the button moved: _I can't see how I can open new lines
or practise different things, because clicking on a new spot that wasn't open
yet, or clicking a button that says "open the home chord at F", doesn't affect
the button above._ Three separate faults, and the report caught all three at
once because they all end the same way — a press, and a board that does not
move.

**A crossing that was not open had nothing to press.** The station dots were
drawn with `net.lines.slice(0, station.lines)`, so a cell the ladder had not
reached had no target of its own, and a press there fell through to the line's
full-width row. That pinned the line and left the key alone — and where the line
was already leading, it did nothing whatsoever. Which is `Line.next`'s bug one
level out, and worth naming as a pattern: **this diagram has now twice drawn
somewhere you can point at and not press.** Every crossing of a line and a
station now carries a hit circle of the same size whether or not anything is
drawn on it, and the shut ones answer the hover with a dashed ring — in the same
dashes the map already uses for a station the ladder has not reached.

**Opening a cell did not go to it.** The three ladder actions redirect to `/`,
a redirect carries nothing, and the board re-seeded from `workingPosition()` —
the deepest rung's newest key, which has no relationship to what you just asked
for. So _open the home chord at F_ moved the ladder, came back, and departed
from somewhere else. `openedCell` reads the move off the two frontiers and the
action names it in the redirect, `/?at=F&on=tonic-triad`, which the page
validates against `STAGES` and `RUNGS` and uses as the seed.

Read off the frontiers rather than off the form on purpose. `widen` and `deepen`
both refuse moves that would break the staircase, so _what was asked for_ and
_what opened_ are different questions, and only the second one may move the
board. A refused move returns the plain address and the board stays where it
was, which is the truth about what happened.

**And the board belongs to the run in flight.** `departure` reads
`resume.keyCenter` while a workout is open, so pressing the map moved the panels
below and nothing at the top. That is not a bug — the run was composed already
and its queues are card ids — but silence about it is, and it is most of why the
report reads as _nothing works_. The press is now answered where it was made:
_the map is pinned to F · the home chord; the run above was composed already —
stop it, and that is what departs next_, with `stop this workout` an inch below.

### The map had to say it was a control

The board is a single button now and reads as the whole of the page's offer, so
the diagram under it had to stop reading as an illustration. One line above it,
because there are exactly three gestures and the third is the one nobody found:
press a station to depart from that key, a line to lead with that idea, or a
crossing of the two for both at once — **open or not**.

That last clause is the part that was missing everywhere. `startWorkout` calls
`cardsForRung` for whatever the picker pinned before it composes anything, so
all eighty-four cells have always been startable and the cards are made on the
way out. The README has said so since the picker existed, the map had never once
said it, and the two ways to find out were reading the source or pressing a
station the diagram drew in dashes.

## One universe, and the two questions a pin was answering at once

Three things reported together, and they turned out to be one thing said from
three distances: _push the metro concept through the whole app, conceptually and
not decoratively_; _inside an exercise nothing points back at what we are doing
or which keys we are handling_; and _when the relative minor is open in C and
nowhere else, why does the board advertise calling at F and G — is that an
oversight?_

The first is the general case. The second is where the map had simply never
gone. The third is the one place where the map and the composer told a player
two true things and joined them with nothing.

### The map's own marks, drawn once

The network entry recorded the fault it was built to end: the twelve keys were
drawn three times within a screen of each other in three visual languages,
meaning three different things. The fix held on that page and nowhere else. The
board underneath it drew its own origin as a **filled disc**; the profile drew
the same twelve as a **column chart**; the workout page drew them not at all.
Three drawings of one thing again, on three pages instead of in one screen, and
it does not stop being that fault because a navigation happens in between.

`Roundel.svelte` is the mark, extracted from `NetworkMap` and now used by all
four. It carries the rules rather than restating them: the only colour is the
tonic's, a ring is a key that exists, what is inside it is what the record
holds, and dashed is _nothing here yet_ — the app's one meaning for dashed,
everywhere.

Two decisions inside it are worth keeping written down. It is sized in **rem and
not em**, because these sit inside mono captions at 0.7rem as often as inside a
headline, and a mark that inherited its size from the caption came out at a
third of the intended one, with its own name inside it, illegible. And **"here"
is the map's `calls` ring, not its `READING` ring** — a solid ink circle a size
down from the departure ring. The dashed one means a station you are looking at
and not going to, which is the opposite claim to the one a strip over a live
question is making.

The profile was the one conversion that needed an argument rather than a swap,
because the bar chart was better at one thing: twelve proportions read
precisely. What settles it is that `keyStandings` and the profile's spread are
one reading of one table — both fold `chord_attempts` by tonic — so they were
not two facts drawn two ways, they were one fact drawn two ways. The exact count
still sits under each roundel, which is where precision belonged all along.

### The workout page had never been on the map

The strongest form of the second report. `/session` said `Task 2 of 4 · from C ·
the relative minor` in the header and then, per question, a caption in the far
corner reading `C · the scale`. Two quiet lines of mono about **different
things** — one about the run, one about the question — within an inch of each
other, with nothing marking which was which. That is how a page ends up read as
saying neither.

`RouteStrip.svelte` replaces both with one row of the network: the line this
question is on, the stops the task calls at, and the one being served. Nothing
new is measured — `Makeup.keys` has carried the calling points since a task
learned to say what it was made of, and `keyStandings` is the same call the home
page already makes. It is deliberately a **row and not a second diagram**;
drawing the network twice would be the fault the network was built to end.

The line is read off the **current card** rather than off the task, and that is
the whole reason the strip is worth having. A queue leads with what was pinned
and then runs on, so the line genuinely changes under you — a strip that named
only the pinned one would go back to describing the run instead of the question,
which is what the header was already doing.

Every refusal the old caption carried moved across intact, which was the part
that took care. The key question draws its stops **blank** — one grey roundel
with a question mark, because you are at a station and which one is the
question, and a row of named roundels would hand the answer over more plainly
than the caption ever could have leaked it. A progression that is _heard_ has
its line left unnamed, because `prog:ii-V-I` reads back as "ii7 – V7 – Imaj7"
and that is the answer, printed an inch above the question. `see_play` keeps the
whole line: the numerals are already in the prompt.

The end screen got the other half of the sentence. The board says **calls at**
before you leave, which is a forecast composed before anything is answered; the
report now says **called at**, off the rows, which is the register. A workout is
the one place in this app where the two can honestly differ, because a queue
that runs short stops early — so the closing line is the one that is a fact.

### It was not an oversight, and the board had never said so

The third report is the oldest confusion in the app, and the answer has been
written down in `leadWithPinned` all along: _a pinned choice does not narrow the
queue — narrowing is the cage this milestone is undoing — it leads it._ Half the
questions at most go to the pin and the rest come from every open cell. So
pinning **the relative minor**, which is open in C and nowhere else, composes a
run that starts on that line at C and then carries on into F and G on lines that
do call there. Both halves are true.

**No sentence on the board joined them.** The row said `Calls at C · F · G`
directly beneath a button reading `C · The relative minor`, which reads as the
line making a promise it cannot keep. The map has been honest about this the
whole time — `NetworkMap` rings a calling point only where the leading line
actually reaches it — and the board was the reading that disagreed.

So the row was made to carry the join. It did it in a sentence for one
afternoon and it does it in track now — see _The sentences came out again_
below, which is where that argument ends up.

### And then the switch that was actually being asked for

_Is there a way to only practise C if we want to?_ There was not, and the
argument against it turns out to be about something else. `leadWithPinned`'s note
is about **skills** — twenty minutes orbiting the handful of facts one skill
holds is the thing the picker was built to open — and it was quietly deciding for
**keys** as well. Those are different questions. "Today, only C" is an ordinary
thing to want in the week you meet a key, and especially in the week after
opening a rung that exists in one key and nowhere else.

So it is a separate answer to a separate question, and it is one switch on the
board: **stay at this station**. The pin still leads and still does not narrow;
this says where the run is allowed to go.

**Station and not key**, which is the whole of why it works. A station holds both
halves of a relative pair — the roundel says C and the line under it says Am, and
it has said so since the map was drawn — so staying at C keeps A minor, which is
the only reading under which _the relative minor in C_ is one place. That fact
had lived only inside the drawing; `stationHolding` and `keysAtStation` are it,
written down where the composer can ask.

They deliberately refuse to read a bare minor tonic. `minorKeysReached` hands
those out for missions, and eight of the twelve collide with a major key of the
same name — reading `D` would file D major's cards at F's station, because F's
relative is D minor. The ambiguity is older than these functions and is not one
they may guess at. A test asserts that every station answers to its own two names
and to no other station's.

One filter, applied once, in `composeWorkout`, and every queue is built from what
it leaves. Doing it there rather than inside four queues is the whole of keeping
the promise: a run advertised as calling at C only cannot have one of four queues
quietly reaching somewhere else, and the rules those queues carry about leading,
spreading and budgeting go on working over a smaller bank without knowing
anything changed.

**And there is no key question.** `crossingQueue`'s own note says the spread
across keys _is_ the exercise, because what is being taught is telling confusable
places apart; asked six times in one key it is six repetitions of _yes, still C_,
whose answer is printed on the board above it. So a station-only run has one task
fewer, and the board says why rather than quietly having three tasks instead of
four. The play-along goes to the same stop, and a minor tune with nowhere minor
to go is refused by the rule that already refuses it for every other account.

It is **off on every load**, always. The ordinary run is the one that calls
everywhere, and a switch that remembered "C only" from a fortnight ago would be
the app narrowing somebody's practice without being asked twice. It is a decision
about today, taken beside the button that starts today.

### The two drawings, and where that belongs

The wheel is the terrain and the network is what has been built across it. That
is Beck's distinction, it is why there are not two circles of fifths in this app,
and it had been recorded here and said on neither page — so the two read as two
tools that happened to agree about colour.

A sentence went on each page and came off again within the hour, with the rest of
the prose. It is the clearest case of the rule below: the fact is real, it is
worth writing down, and a paragraph on a study bench is not where somebody reads
it. It is in `ROADMAP.md` waiting for the how-to.

### The sentences came out again, the same afternoon

Read back on the screen rather than in the diff: _there is a little bit too much
text-based communication and it's even affecting the layout — if we switch
between "only this station" and the full crossing, a text field changes to
explain what's going on._

Correct, and the fault is not that the sentences were wrong. Each of them was
true and each of them was the thing that made a confusing behaviour legible. The
fault is that **a paragraph that changes under a toggle is a layout that moves
when you press something**, and this app is meant to sit on a music stand at
arm's length and be used rather than read. Two of the three were also load-bearing
in the worst way: they were the only place a fact was stated, so the drawing had
been let off carrying it.

So the drawing was asked to carry it, and it turned out it already knew how.

**Track means this line.** The board's calling points are now two groups: the
stops the leading line actually has, sitting on a piece of track, and the rest
standing off it. That is the grammar the map three inches below has used since
the day it was drawn — a line connects the stations it calls at — so the reader
has been taught it already, and the sentence that used to say _F and G are on
other lines the run passes along_ is a caption for a picture that now makes the
point itself.

**And a service cut back to one stop is a thing a transit diagram can simply
show.** Holding a run at one station recedes the rest of the network and caps the
line either side of the station that is left, with a buffer stop — the diagram's
own mark for _the service ends here_. The recession is staggered from the ends
inwards, because that is what cutting a service back looks like: the far
terminus closes first and the closure walks towards what is left. It is the one
piece of motion on the page and it explains a state change, which is the only
kind this app allows itself.

The stations recede rather than disappear. Pressing one is still how you go
somewhere else, and a control that vanished when a switch was thrown would be a
worse answer than the paragraph this replaced.

**The words are not deleted, they are relocated** — see `ROADMAP.md`, which now
carries the standing job and the four paragraphs verbatim enough to be rewritten
into an FAQ, a how-to and the `/notes` section that already exists for exactly
this. The rule that came out of it, and it applies to everything after this: **the
drawing says it, or it goes in the writing.** Not both, and never a paragraph
whose job is to explain a mark that is already on the screen.

One sentence stayed, and the distinction is worth keeping. The workout header
still reads `Task 1 of 4 · from G · this station only`, because that is a
_label for the state_ rather than an explanation of it — the same class of thing
as `DEPARTS` on the map. What went was every sentence that argued.

### The track went through the names, and three controls were captions

Three reports off the same screen, and the first one is a straight bug.

**The line struck the letters out.** The board's calling points drew their track
as a CSS bar behind a row of roundels — and a roundel is a transparent SVG, so
the bar went through the middle of every one of them and put a pen through the
key name inside it. Unreadable, and the only reason it survived the afternoon it
was written is that the row it was tested on had one stop in it.

The fix is where the fix belonged from the start: **the track is drawn inside the
mark, in the mark's own units.** Each roundel carries a segment from its ring out
to the edge of its box, so two boxes set side by side join into one continuous
track that the roundels interrupt — at any size, with nothing in a stylesheet
that has to be kept in step with something in an SVG. The gap between stops is
now the roundel's own margin inside its box, which is where spacing between
marks should come from anyway: it scales with the mark. `RouteStrip` had the same
bar and lost it the same way.

**And three controls had been drawn as captions.** _Stop this workout_, _back to
the suggestion_ and the workout's own _skip / later / stop_ were all bare mono
text at the dimmest ink in the palette — two of them sitting in a row with three
bordered chips. So the two ways out of a decision, and the three ways out of a
run, read as labels rather than as things to press, and were reported as hard to
find. Being hard to find was the whole of what was wrong with them: **the page
already had a shape for a small control and these were not wearing it.** They
wear it now, and `stay at this station` came off its odd pill and joined the same
family.

Stopping gets one step more than the rest — a brighter edge and full ink — and
no further. A filled button would make stopping look like the thing the page
wants you to do.

### The way back from a play-along grew a verdict

The sharpest of the three, because the button was already correct and in the
wrong register. `/backing` carries `← Workout` at the foot of the mission panel,
0.68rem, dim, underlined. Fine before you have played: going back is a way of
_not_ doing this, and it belongs at the weight of every other small control.

Then the run stops and the verdict lands, and going back becomes the most
predictable press in the app — the tune has been played and judged, and there are
three tasks still waiting on the other page. It was still a caption. **So it
grows**: once there is a verdict it becomes the app's primary button, in full
ink, sitting directly under the sentence that has just said how it went, and it
says _Back to the workout_ rather than _Workout_.

One control, two weights, chosen by whether the thing it leads back to is now the
obvious next move. That is the general rule this pass leaves behind, and it is
cheaper than adding controls: **an action's prominence is a claim about what to
do next, so it should be allowed to change when that answer changes.**

### What this cost

One new stored field, optional, on the plan: `stationOnly`, so a workout composed
before it existed reads as the ordinary run it was. No migration, no change to
the scheduler, no change to what a card is. `/session` pays one `GROUP BY` it did
not pay before — the same `loadKeyChords` the home page and the profile already
pay — and pays it whether or not a workout is open, because the end screen is
where the stations are needed most and finishing a workout is exactly what makes
`activeWorkout` return nothing.

Out of the app went the board's filled-disc origin, the profile's twelve column
charts, and the caption in the corner of every question. In came one mark and one
row, used in six places, which is fewer drawings of the twelve keys than there
were this morning.

## The app is called Roundel now

**"Harmonic Trainer" was a description with a job it could not do.** It said what
the app was for and nothing about which app it was — a phrase three words long
and a thousand results deep, the kind of name a search engine cannot tell from a
category. It also described the app that existed before the network: a wheel, and
a drill attached to it. That is no longer the shape of the thing. The twelve keys
are a transit map now, and the map is how you navigate and how the curriculum is
built. The name had to be a name, and it had to be able to point at that.

**Roundel.** It is the London Underground's word for the mark at a station — a
ring with a bar across it — and the app was already full of them: every key on
the network is a roundel, drawn in its tonic's colour, filled by what the record
holds. The brand is the roundel for the whole network. Nothing about the product
changed to fit the name; the name was found by looking at what was already drawn.

### The mark, and the two things it is not allowed to claim

A ring with a bar across it. `pitch` makes the ring the circle of fifths: twelve
stations, C at noon, each in its tonic's colour from the palette the account
owns. `flat` is the same shape in `currentColor`, for the header, a tab, the
favicon — the sizes where colour stops reading.

Two rules, and both are refusals:

- **Twelve pitches or none.** Hue means pitch everywhere else in the app, so the
  brand never takes a single hue for itself — a one-colour roundel would read as
  the key of C. The flat mark is ink.
- **Nothing is hidden and nothing is at the centre.** The first draft ran the
  bar straight through the ring and covered two stations, and put a dot in the
  middle. Both were read — correctly — as significance that was not there: the
  two covered notes looked chosen, and the centre dot looked like a junction. So
  every station is drawn _on top of_ the bar now, each with a hairline gap in the
  ground colour so a light one still holds on ink, and the two the bar meets — A
  and E♭, the horizontal — simply sit on the line, the way a station sits on a
  line. The centre is empty. If the site ever wants motion, a dot can run the
  length of the bar and leave.

It lives in `BrandMark.svelte`, which is **not** `Roundel.svelte`. That one draws
a single key as a station on the map; this draws the whole network's mark. They
are the same figure at two scales, on purpose, and keeping them as two files
keeps the station from having to know it is also a logo.

### What the rename touched, and what it left alone

Every `<title>` and social tag, the app header and both landing headers, the PWA
manifest, the favicon (`static/icon.svg` — the one place the palette is written
in hex, now with the bar added), one password-reset email subject, the export
filename, and `package.json`. The GitHub URLs point at `bparticle/roundel`; the
repository itself still needs renaming there to match, which is the one step of
this that cannot be done from inside the tree.

Left alone: the wheel is still the wheel and still the terrain — it did not lose
a name, "the harmonic wheel" was never the brand. And the music core keeps every
`Harmonic` it has — `harmonicMinor`, `HarmonicStudy`, `HarmonicRole`,
`harmonicity` on a synth voice. That word is doing real work there and none of it
is about what the app is called.

One line of copy moved with the name: the sign-in page read _Progressions on the
wheel_ and now reads _Every key is a station_, because the first was a promise
the home page stopped keeping the day it became a map.

## Four faults from one morning at the piano

Reported together, after a run of daily exercises: a demonstration that would not
let you past it without the mouse, a scale that ran off the right-hand edge of a
keyboard the app had already fixed once, an answer that occasionally took seconds
to register, and — the one that matters most — a wrong answer that was recorded,
flashed and forgotten before you could learn anything from it.

They are four bugs and one theme. Everything below is the app being asked to
notice what the person in front of it is doing.

### The demonstration was a gate, and it had no business being one

A chord card's first round is `guided`: the name is printed, the shape is lit,
and the phase is `watch` until the chord has been sounded. `handleChord` and
`handleNote` both refused to mark anything while `lessonPhase !== 'play'`, so a
pianist who read **Em7**, put their hand on Em7 and played it got nothing at all.
The only way forward was to reach for the mouse and press _Watch and listen_ — on
a question whose answer was already on the screen, for somebody who had just
demonstrated they knew it. Reported, exactly, as "a lot of unintuitive
interruptions".

**The demonstration is a sound, not a gate.** Playing the thing counts, and the
phase follows the hands rather than holding them. What is kept is the narrower
rule that was doing the real work: nothing is marked while the demonstration is
actually sounding, because fingers resting on the keys through a two-second chord
are not an answer — and the phase turns over by itself the moment it finishes, so
that costs nobody anything.

The alternative on the table was to stop printing the name during `watch`. It was
declined. The guided round exists to tie a name to a sound to a shape, and hiding
one of the three to stop it being answered too easily is fixing the wrong end:
the question was fine, the refusal to listen was not.

**And the pedal has got the button back.** `advanceHandsFree` already keeps one
rule — _the pedal follows the primary control on screen_ — for the mission and
the new thing, and a question with something unheard on it has exactly one
primary control: hear it. So the pedal sounds it, once. Only once: a pianist's
foot is down more often than it is up, and a pedal that retriggered the question
would talk over the answer. Past that first sounding a pedal press still means
nothing while the question waits for your hands, which is the fix that stopped
the pedal marking answers wrong and is not being undone.

One asymmetry survives and is deliberate. Browsers start audio only from a user
gesture, and **a MIDI message is not one** — so the spacebar can always sound a
question and the pedal can only do it after something else has unlocked audio.
The hands-free line says `Space · hear it` or `Space / pedal · hear it`
accordingly, rather than advertising a foot that would answer with an audio
error. On the first question of a workout that is the whole difference between a
keyboard shortcut and a trip to the mouse.

### Seven of the twelve scales ran off the keyboard again, in the silent half

The window was cut to the material once already, and the cut was read off
`prompt.audible` — what the question **plays**. Half the directions play nothing
on purpose: `see_play` prints _B scale_ and waits. For those the material came
back empty, the keyboard fell back to the hard-coded `from={48} count={29}` the
first fix was meant to have retired, and B, B♭, A, A♭, G, G♭ and F climbed off
the right-hand edge exactly as before. The route of note-circles above the
keyboard was empty on the same questions, for the same reason.

`materialOf` in `drill.ts` is now the one answer to _what is this card about_,
built from the same two helpers `pose` builds its voicing from so the two cannot
disagree about the octave — a scale's own octave from its stored root, a
progression's chords in order rather than their union, a chord's stored voicing.
`pose` decides what is heard and what is written down; this decides what is
drawn, and it does not go quiet when the question does.

Two smaller edges in the same complaint, both found by measuring rather than by
looking:

- **The viewBox was as wide as the white keys.** A window cut to the material can
  end on a black key, and half of it sat past the last white key's right edge.
  Half a sharp, always the top one, always on the right.
- **`.note-route` had eight columns of at least two rem each** — nineteen and a
  half rem of hard floor inside a grid track whose own floor is eighteen. Between
  those two numbers the row simply ran past the panel. It is `minmax(0, 1fr)`
  now, and the column count is the scale's own, so the circles get smaller
  instead and a six-note scale stops leaving two empty columns.

### The answer that took seconds to register

```
Uncaught TypeError: Cannot read properties of undefined (reading 'startsWith')
```

`skillLabel(code: string)` — one caller, twice, reading it off a card that may
not be there: `skillLabel(currentCard?.skillCode)`. Between the last answer of a
task and the next task's cards arriving there genuinely is no card, so the
signature was a lie and the route strip above every question was the thing that
tripped over it. Thrown out of a Svelte flush, which **abandons the rest of that
flush**: the previous question's chord shape and feedback stayed painted under
the next one, and the next answer went unregistered until something else woke the
graph up. That is the whole of "sometimes it takes a really long time to register
an answer", and it is also the render bleed that had been logged separately.

A missing code is the same question as an unrecognised one — _what is this
called?_ — and now has the same answer: null.

The cause underneath it is fixed too. The per-task reset was an `$effect`
watching `index`, and an effect runs _after_ the render that changed it, so for
one frame `taskCards` was the new task's while the walk and its markings were
still the old one's. It is a function called from `finishTask`, in the same
breath that moves `index`, and there is no frame in between any more.

### A wrong answer is the most useful thing that happens in a run

It was also the thing the app did least with. `chooseName` recorded the `again`,
lit the right name for six hundred milliseconds, and replaced the question. The
grade was honest and the _teaching_ was a flash you had to be looking at —
reported as "the only reason I know it was wrong is because I see the right
answer appear just before the next question arrives".

Two changes, and they are the same idea at two timescales.

**A wrong name is refused, not accepted.** The name you tried goes dark and stays
legible, struck through; the row shakes its head — left, right, back, four
hundred milliseconds — the line under the keyboard says `Dm — no. One of the
others.`, and the question is still open. You choose again from what is left.
Nothing turns the page red and nothing announces the answer, because three
buttons with one right one among them is a better place to be than a correction
you have been handed. The head shake is the whole of the app's vocabulary for a
wrong answer and it is deliberately smaller than the vocabulary for a right one;
under reduced motion it comes off and the colour and the line carry it.

**And the card is put back on the end of the run.** The queue in `queue.ts`
replaces the walk from nought that made a missed question a question you never
saw again. The gap that opens up is the rest of the task — a minute or two, long
enough that answering it again is recall rather than an echo, short enough that
the correction is still yours. The heading counts it honestly: a run of ten
becomes a run of eleven, the corner says `2 to put right`, and when one comes
round it says `a second look`. Being shown the answer and skipping put a card
back too, which is what makes "the next time round" in the note on `showAnswer` a
real thing rather than a figure of speech.

Once per card, and never for a second look that goes wrong — that one is a card
for tomorrow's queue, and a run that can put the same card back indefinitely is a
run with no way out of it.

**The second look writes no review, and that is the load-bearing decision.** It is
asked after being told the answer, so recording it would turn one wrong answer
into fifty per cent and hand the scheduler an interval it has not earned — the
same failure as the _Reveal the name_ button that used to grade itself correct,
wearing a kinder hat. The first attempt is the measurement. The second look is
practice. Anki has drawn the line in the same place for twenty years and for the
same reason.

Verified against a throwaway local Postgres rather than argued: one run, four
wrong names on one card and a shown answer on another, and the `reviews` table
came back with exactly one row per card.

## The questions that were holding their own answers

> Sometimes we get a question that actually holds the answer. It asks the Am
> scale, I play the Am scale which is fine, but then I still have to tell the app
> that it was the Am scale to get through the question correctly.

Four faults, one shape. Every one of them is a piece of the room that was written
for a question where showing the material is the _point_, applied to a question
where the material is the _answer_.

### The A minor scale, asked by name

There is a card that plays you the A minor scale and asks which scale it was.
`directionsForRung` has refused to make one since the ladder was written — _a
scale has no chord shape to name_ — but that refusal is written for the scale
_rung_, and the relative minor is a chord rung that happens to contain a scale.
Its scale item was handed the whole chord list, and `directionsForItem` took back
only the numeral.

The wrong answers beside it come from the same bank. On an account that has
opened only C, the buttons are **`C scale` and `Am scale`, which contain the same
seven notes.** There is no listening that separates them. The refusal now lives
on the item, where the exception actually is, and reads off the item's own
`chord` — the field every triad and seventh carries and no scale does.

Then the page put the answer on the screen anyway. `isSequential` is a _marking_
rule — this is answered one note at a time — and it reads the payload's kind and
nothing else. The prompt panel took it for a second meaning it never had, and
since it is the first branch in the chain it claimed every card whose material is
a scale, whatever the question was. So the card came up reading `Play it.` over
`Am scale` in display type over _Play one note at a time_, with the scale lit
along the keyboard and a lit key walking it as it sounded, and then asked which
scale that had been. **The question printed its own answer and then marked you on
reading it back**, which is the report, word for word.

`isScaleLesson` is the distinction `isChordLesson` already drew for chords, in
the same words: a lesson is a thing you are being shown, and you are only being
shown it if playing it is the answer.

### And the same structure for chords, which is where it did real damage

`degree_play` asks for a chord by its function and then asks what you just
played. It was in `SHAPE_DIRECTIONS`, so it was a chord _lesson_, so it got the
whole demonstration: the watch phase, the chord sounded to you before you played
it, the keys lit under the answer with their note names printed on them, and —
loudest of all — the chord's own symbol across the top of the prompt. The screen
read `Am` over `i — Am`, and then four buttons, one of which said `Am`.

Both halves of the question were answered by the question.

The set has been split. `guidanceKey` still groups a degree card with the shape
cards, because _how much repetition a shape has had_ is a fair thing for it to
inherit; `isChordShape` — the one the demonstration hangs off — now takes only
`hear_play` and `see_play`. The naming half **stays**, and that is deliberate:
finding vi under your hands is not the same as knowing it is called A minor, and
the second half is a real question the moment the first one stops answering it.

### The wheel drew the answer whenever the prompt said anything

`highlights` tested `prompt.visible` — _has this question got anything written on
it at all_ — which is true of `see_play`, where the chord's name **is** the
prompt and lighting its notes tells you nothing you were not just told, and
equally true of `degree_play`, where what is written is `vi — C` and the notes
are the entire question. So the wheel sat there with A, C and E lit under a
question asking which chord the sixth degree is.

The honest test is not whether the prompt says something but whether it says
_this_: the answer goes on the wheel when the question has already named it, and
otherwise not until it is out. `keyAnswerHighlights` has held the second half of
that rule since the crossing question arrived. This is the same rule, for every
other question on the page.

### The rows that are already written

Cards are insert-only, so refusing to generate the A minor scale question does
nothing for the accounts carrying one. `answerMayShow` is the rule stated once
and applied where the drawing happens — **a question that still owes a name shows
nothing of that name** — so the lit keys, the note names along the route and the
key walking the scale as it sounds all come off a naming question and come back
the moment it is answered. The button offering to show the notes reads off the
same condition, because it was greying itself out with _Notes are shown_ over a
question that had just stopped showing them, which would have taken the last
piece of help off the one question that had lost all the others.

Three tests hold it: the relative minor never asks for the name of the scale it
holds, a degree card shares a fade without being demonstrable, and — swept over
every rung in every stage — no question that ends in a name is posed as that
name.

Not verified in a running drill room. The suite passes and the app builds, but
the browser check needed a signed-in session and minting one was the wrong way to
get it.

## The ear question that was two questions

> We are asked to recognize different chords by ear but we have never even
> practiced distinguishing minor from major chords or seventh chords from
> diminished etc etc.

Correct, and the app could not have done it. There was no direction that asked
what kind of chord a sound was. `hear_name` was the only aural naming question
and it asked for the whole symbol — root **and** quality — from four buttons.
Two abilities, one grade, and only one of the two ever practised.

### What the wrong answers were actually testing

Not the ear. On the sevenths rung of C the buttons beside `G7` were `Dm7`, `Em7`
and `Cmaj7`, and beside `Bm7b5` they were `Cmaj7`, `Em7` and `Dm7`. G is the only
G on that rung and B is the only B, so **the dominant and the half-diminished —
the two most distinctive sounds in the key — were the two you could get right
without listening.** Read the letter, press the letter. `nameNeighbours` sorted
by same-kind and same-key and never once by same-root, so the axis the question
was named after was the axis it never varied.

It was also asked before it could be answered. `directionsForRung` handed
`hear_name` to `tonic-triad`, where the bank holds one chord: the three wrong
answers came from `diatonicNames`, which derives all seven chords of the key
whether or not anybody has met them. The first chord rung of a new account asked
`C` and offered `Dm`, `Em` and `Am` beside it — the fault the whole frontier
exists to prevent, arriving through the one door nothing was watching.

And nothing said where the key was. `degree_play` puts the key beside the numeral
because a workout's function task crosses keys and _eight questions in eight keys
cannot_ leave it unsaid. The ear queue crosses keys for the same reason and said
nothing at all, so naming the root was a test of perfect pitch.

### The question that should have come first

`hear_quality` sounds a chord and asks what **kind** of chord it was. No root, no
symbol, no key — the only question in this app that is the same question in all
twelve keys, which is exactly why it can be asked long before the one that is
not.

Its answer set needed no new theory, because `vocabulary.ts` has had `Shape` and
`shapeOf` since the tunes needed to know what a chart demands. The buttons are
**every shape the ladder has opened**, so the contrast set is the frontier: three
at `all-triads` — the rung whose own `teaches` line already reads _three are
major, three are minor, one is diminished_ — and seven once the sevenths are up.
Nothing configures that and there is no list to maintain.

It opens at `all-triads` and not before, because `tonic-triad` and
`primary-triads` build major triads and nothing else, and _what kind of chord was
that_ is not a question when it has had one answer every time it has ever been
asked. `hear_name` leaves those same two rungs, for the mirror-image reason. The
two now open together, in the order that makes the second one answerable, and a
test asserts the ordering rather than the two facts that happen to agree today.

### Its own task while it is new, then folded

The colour task rides in front of the day on the terms the sight task already
established: **added to a morning rather than taken out of one.** It builds only
from cards that have not reached `review`, so on an ordinary morning it costs no
questions and does not appear; on the morning after `all-triads` opens it is
there, second, after the material has arrived and before anything assumes you
know it. Failing a shape hands it back.

Once a card graduates the lesson is over and the question is not — telling a
dominant from a major seventh is a thing you keep needing — so it folds into the
ear pool and interleaves with the two questions it makes answerable. That makes
`hear_quality` the only direction in two pools, which broke a rule. The rule was
written as _one direction, one queue_ and what it was protecting was **one card,
one queue**; for every other direction those are the same sentence. The partition
is now by card state, it is exhaustive, and the test checks the thing that
mattered instead of the thing that used to imply it.

Its six questions spread by **shape**, not by key — the one queue in the app where
the key is not the axis worth spreading on, because a quality question has no key
in it. The pool is badly lopsided: `all-sevenths` builds three minor sevenths, two
major sevenths, one dominant and one half-diminished per key, so a queue taken in
order asks about the sounds you already know and skips the two you do not.

### And the naming question, repaired

Same-root wrong answers go in front of the others, drawn from the bank like every
other neighbour rather than invented: `Gm7` is the ii of F and `C7` is the V of F,
so they appear as soon as the frontier is two keys wide. `G7` now stands against
`Gmaj7` and `Gm7`, and `Bm7b5` against `Bm7`.

The key arrives first, as **one low note**. A tonic triad was the obvious choice
and it is wrong for one card in seven: on the I chord the anchor _is_ the answer.
Walking a real morning printed it plainly — home came out as C–E–G and the chord
to be named came out as C–E–G an octave up. One note cannot do that, has no mode
so the relative minor needs no branch, and sits in a fixed low register so home is
the same note every time rather than wherever a card's stored voicing happened to
land.

**None of this reaches the rows already written.** Cards are insert-only, so an
account that opened `tonic-triad` before today is still carrying the naming cards
this refuses to generate — the same shape of limitation the previous milestone hit
with the A minor scale, and the same answer: the gate is for what gets made, and
the room is where the existing rows are met.

### Verified against a real morning, not argued

The suite passes and typechecks, but the two faults that actually got fixed here
were found by running it: a real Postgres, the ladder walked to the sevenths, the
cards generated and the workout composed. That printed the anchor sounding the
answer on the I chord, and it printed the colour task drawing six questions across
six different shapes — including the dominant and the half-diminished, the two the
old ordering would have skipped.

The button row was checked the same way rather than by arithmetic. `Cmaj7` is five
characters and `dominant seventh` is sixteen, and in the naming row's columns every
seventh wrapped onto two lines with `half-diminished` breaking at its hyphen. The
quality row gets wider columns and a smaller face.

Not seen in a signed-in drill room. The page needs a login and minting one was the
wrong way to get it — so the pixels of the colour task in situ are the one thing
here taken on the strength of its parts.

## Minor before sevenths — the triad-only road through the ladder

The vertical order used to be scale, triads, tonic seventh, all sevenths, and
only then the relative minor. That made a minor scale and its i, iv and v triads
look like advanced material: reaching them required two rungs of four-note
chords first, and the available practice had already begun admitting the jazz
forms those chords unlock.

The relative minor now follows all seven triads and precedes both seventh-chord
rungs. A learner can therefore widen the frontier through every major/relative-
minor pair while keeping the entire reached card bank to scales and triads. The
seventh rungs remain where they can be opened one key at a time whenever the
learner wants them; no setting or permanent beginner fork is needed.

Saved frontier arrays are positional, so merely reordering `RUNGS` would have
renamed existing progress. Preferences now carry a ladder-order version. Rows
from the first frontier order are remapped on read, retaining every previously
open seventh and opening the newly earlier relative-minor prerequisite wherever
necessary. Nothing already practised is removed.

The new order also exposed a latent pinning assumption in the function queue:
round-robin ordering led with the chosen key before filtering to the pinned
skill, which could leave another key first after the filter. Pinned function
cards are now led by the chosen key after that filtering, keeping the home-page
choice true as the card bank grows.

## A play-along can have an end before it begins

Continuous looping remains the play-along default: it is right for woodshedding
a form and for stopping wherever the useful work is done. It is wrong when the
work is the commitment itself — _four times through, then see how it went_ —
because the last bar currently creates a scramble for Space, the pedal or the
small stop button.

The setup panel now offers **∞, 1×, 2×, 4× and 8× rounds**. The choice is part of
the persistent player setup, the running transport names the current round, and
the finite choices end through the same `stopFully` path as a deliberate stop.
That matters more than the button: the open chord is closed, the final tally is
held on screen, the run is queued, a mission is judged, and its return to the
workout becomes the next prominent action.

The stopping point lives on Tone's transport clock rather than in the visual
beat reporter. Animation frames pause in a background tab; the music does not.
The scheduled boundary includes the count-in and counts complete passes over
whatever is playing — the whole chart normally, or the selected bar loop when
one exists. The `Part` also receives the finite loop count so no first chord of
an unwanted extra round is scheduled at the boundary.

## A scale heard as a chord, and a workout that could start twice

Two bugs reported together: the A minor scale sounding as one seven-note
cluster at the end of a workout, and a workout that sometimes came back from a
mission and showed the whole run again — the colour task, the ear task, on
sight, from the top.

### The relative minor is the one rung with a scale beside its triads

`playNovelty` decided whether the new thing was a scale by looking at the
whole of it: one item, more than three notes, therefore a scale, therefore
heard as a line rather than a block chord. That is true of the `scale` rung on
its own and true of `tonic-triad`, but false of `relative-minor`, the one rung
`itemsForRung` hands back as four items rather than one — the A minor scale
_and_ its i, iv and v triads, because that is what "the relative minor" always
meant here. Four items failed the "exactly one" test, so the whole new thing
fell into the chord branch, and the first of the four — the scale — was handed
to `playChord`. Seven notes at once, which is what a minor scale sounds like
played as a cluster: bad and a little funny, and reported as exactly that.

The guess is gone. `LadderItem.kind` already says `scale` for the one the
ladder generates that way; `noveltyChords` now carries it through to the page,
and `playNovelty` reads it per item instead of asking a question about the
list as a whole. A scale is heard as a line wherever it turns up in a new
thing — first, alone, or beside three chords it happens to share a rung with.

### `startWorkout` was the one door in the house left unlocked

Every other place two requests can land on the same row at once in this file
has an advisory lock around it — `ensureCards`, `beginBlock` — with a comment
naming exactly the case: two tabs, two devices, a retried request. `startWorkout`
never got one. It reads whether a workout is already open, and if not, composes
one and inserts a row; between those two steps there was nothing stopping a
second call from reading the same "nothing open" answer and inserting a second
row.

`activeWorkout` reads the _most recent_ unfinished session. A duplicate row
started a few seconds after the real one — a doubled click on Depart, a
retried form post — therefore wins every later read, even though every task
answered so far was written against the _other_ row's id. Come back from a
mission, and the page asks for the open workout, gets the untouched twin
instead, and draws task one: the colour task, the ear task, on sight, in the
same order, because it was composed from the same inputs a breath apart. Not a
cache and not a stale read — a second workout that genuinely existed, hiding
the first one behind it.

The fix is the same shape as `ensureCards`'s: a transaction-scoped advisory
lock keyed on the user around the insert, re-checking for an open workout
_inside_ the lock before writing one. At most one of two racing calls ever
inserts; the other is handed back the row the first one just committed.

Not walked in a running account. The session/drill page needs a database and a
signed-in user to exercise at all, and reasoning about a race from the two
places `startWorkout` is called — the home page's Depart form and the
`/api/session` `start` action — is what this fix rests on rather than having
watched two requests collide. If the workout still doubles back after this,
the race was not the whole of it and the report needs a closer look at exactly
when "return to the workout page" happens — mid-run after the mission
specifically, or after a full "Done" screen and a fresh Depart.

### Daily workouts have a size ceiling and finish with one song

The replay after returning from a mission had another concrete cause:
`taskIndexOf` did not recognize `quality`, so hydration treated a finished
Colour block as unfinished. Task kinds now share one definition, and hydration
requires both the kind and the position to match. After saving a task, the page
uses the server's first unfinished position instead of blindly adding one.

Short, standard and long now mean **at most three, four and six tasks**. Colour
uses a drill slot instead of adding one. Short drills ask at most three
questions and their song asks for one chorus; standard Function asks six.
Unavailable sections make the workout shorter rather than padding it with
another mission or moving drills behind a song. The order is drills, discovery,
then one play-along. A new groove is introduced for that final song and the
mission carries it to the transport. Stored plans retain their existing order.

Queues are composed only when selected, so omitted drills cannot spend the
shared item budget. Familiar card rows appear once per drill; unseen material
can have a second guided-to-recall encounter. Each sweep takes one direction
per musical item, and later drills prefer unused items after honoring the
pinned opening. The three-encounter budget still spans the entire workout.
Corrections are capped at two per drill and use any already scheduled repeat
before appending another copy. The scheduler still records every answer.

Discovery buttons describe continuing instead of claiming "Tried it". The final
mission says "Finish workout", and the completion screen reached after a
successful run supports Space and the sustain pedal as well as its button.
The home preview exposes the actual planned question count and the correction
limit before departure.

---

## Chord recipes — theory you play, not theory you read

A separate page, `/recipes`, for the part of a lesson that used to happen at the
piano before the app was opened: what a half step is, what a third is, how a
major chord is built, how to get round the circle of fifths in both directions.
It sits beside the courses and the daily workout and changes neither — its
rounds go to their own table and nothing in the workout composer, the ladder,
the cards or the scheduler reads them.

### The first draft was a quiz, and it was thrown away

The first version was five games of multiple choice with explanatory text on
every screen, and two of them used the piano as a controller: the white keys C
to B answered I to vii°, the keys under the choices picked a number of sharps.
That is the thing this page most needed not to do. A key that means "answer
three" in one game and "the note E" in the next teaches the hand something
false about the instrument, and the habit outlives the game.

So the rule now has no exceptions: **every answer is a note, played, and a key
always means the pitch it sounds.** There are no answer buttons anywhere on the
page. Anything that could not be asked that way was dropped rather than bent —
which is why key-signature counting and Roman numerals are not here yet. They
want an honest way to be played first.

### Shown, not explained

The words on the page are the names of things — `Cm7`, `minor seventh`, `♭3` —
and nothing else. What to do is shown: the first item of a stop plays itself
once, stepping on every key it counts with a quiet note on each, then hands
over. Everything after that is told by the drawing.

Each stop climbs the same three rungs of help, and only the help changes:

1. **keys** — the notes to find are drawn on the keyboard. Copy them. Never
   scored, and skipped once a stop has been played clean.
2. **card** — only the recipe: the shape, with the keys between its notes
   counted. The open notes keep their colour, so a player who has learnt the
   palette can find them by colour as well as by counting. That is deliberate:
   the colours are this app's way of naming pitches, and learning them is part
   of the point.
3. **name** — only the chord symbol. The shape has to come from memory, and
   the root has to be found too.

### The drawing is a line on the map

A recipe is drawn as a transit line: twelve ticks for the twelve keys of an
octave, the chord's notes as the same roundel the network draws a key with, in
their own colours, and the counted distance arched over each leg. A major triad
reads as a journey — board at the root, ride four stops, change, ride three.
Move to another root and every colour changes while the spacing does not move a
tick; that is the one fact the drawing is built to make obvious.

Over the keyboard the same distances are drawn again on the instrument itself,
with a stepping stone on every key counted, so the count can be checked by eye
against the keys under the hand. A wrong note is drawn there too, dashed and in
ink, counted from the root: "that was five keys up". It is never drawn in its
own colour, because a hue beside a wrong answer reads as a verdict, and
**nothing goes red**.

Distances are ink, never a hue. A distance has no pitch, so it gets weight;
the colour is all in the notes at either end.

### The circle of fifths is discovered, not handed over

The circle line branches off the stop that teaches the fifth. Its twelve
stations are unnamed until reached: you are given C and the count — seven keys
up — and the circle is what appears as you keep counting it, the track drawn
behind you until it closes on C. The other direction counts five. The last stop
does both, with no count shown, and that is the memorisation the lesson was
for.

The trip changes spelling at the bottom of the circle, where F♯ and G♭ share a
key: clockwise it leaves F♯ for D♭ rather than C♯, counter-clockwise G♭ for B.
Seven sharps is the right answer and the wrong lesson.

### Plain spellings only

Every recipe is served only on roots whose notes need no E♯, B♯, F♭, C♭ or
double accidental — E♭ minor and C♯ minor, never D♭ minor; no diminished
seventh on D at all. Those spellings are correct and the music core produces
them happily; they are also a second lesson, about spelling, arriving in the
middle of the first, about distance.

### Marked by pitch class, so the pedal and the octave do not matter

A note is right if it is the right key in any octave. The page listens to
`onNote`, not to settled chords, so a chord can be built a note at a time on
the on-screen keyboard or put down whole on a piano, and a sustain pedal held
through it changes nothing. The pedal itself starts a stop and moves on from a
finished one, and does nothing while an item is waiting: a pedal goes down
while chords are played, and that is not a request for help.

A chord built a note at a time is sounded once it is complete, so it is heard
as a chord. A chord held down whole is not sounded again — the piano already
said it.

### Slips come round again, once

A scored item that took a slip or a demonstration is served once more at the
end of the round, and the round ends when it has been played cleanly. The
second time counts for nothing in the score; the score is the share of items
played right first time with no help, and it is the only number recorded. A
stop's record on the map is its best such share. The circle stops cannot send a
hop back — a trip is one journey — so a slip there is simply counted.

### The table the first draft created is kept

Migration `0018` created `theory_rounds` with generic JSON columns. It is kept
as it was so an instance that already applied it needs nothing new: rows now
carry a `spec` with `line: 'recipes'`, and the loader reads only those. The
draft's own rows, if any exist, are never read and never break anything.

The migration's SQL was hand-written and had no snapshot, so the next
`drizzle-kit generate` would have created the table a second time. It has been
regenerated with its snapshot; the journal keeps the original timestamp, so an
instance that already applied the hand-written version skips it.

The server does not believe a submitted round. It regenerates the items from
the seed and walks the outcomes through the same queue the page walked —
including every item sent round again — and works the score out itself.

---

## Chord recipes, second pass — standard names, and every question says what it wants

The first pass was played and liked: visual, no keys standing in for buttons.
It was also, in the words of the person playing it, unclear about what the
exercises were for. Two things were wrong, and both were decisions recorded
above rather than accidents.

### "Shown, not explained" was right about the how and wrong about the what

The drawing teaches how to find a note well: the count over each leg, the arcs
over the keys, the wrong note counted from the root. What it cannot say is what
a question wants, or why a stop exists. A player who misread the drawing had
nothing on the page to check it against. The stop titles made it worse — Next
door, Skip one, Small and big, Order up, Squeeze stretch, Hang the third, Full
menu — names that only make sense once you already know what the stop teaches.

The rule now: words are the standard ones, and there are enough of them to say
what is being asked. Titles are what a theory book calls the thing (Half steps,
Major and minor thirds, Diminished and augmented triads, Suspended chords).
Chords are named in words beside their symbol: `D major triad`,
`F♯ half-diminished seventh`. Distances are half steps everywhere — the brief
says "also called a semitone" once — and never keys; the circle's centre said
"keys up" and now says "half steps up". A found note is named for what it is
in the chord, `E · the major third`, not `E · 4 keys`.

### "Skip one" was not only whole steps

The concrete failure. After its two demonstrations, the stop served three
whole steps and two half steps, shuffled, as review. The only sign was the count
on the card and the digit in the headline changing from 2 to 1, under a title
that said, in effect, always two. Played as titled, it marked a correct answer
wrong. Now every item on it is a whole step, spelled as a major second (C♯ to
D♯, not E♭), B to C♯ is served early as the second trap after E to F♯, and the
last three hide the count.

Mixing is not wrong in itself. The thirds stop mixes major and minor thirds and
still does; its brief says they are mixed, and each question's headline names
the one it wants in large type. A mixed stop has to say so twice: once before it
starts and once per question.

The counting is chromatic, and now says so in the first sentence of the half
step brief and the introduction: every key counts, black or white. Nothing on
the line is diatonic until the circle of fifths.

### A briefing before every stop

Opening a stop from the map, or moving on from the end of one, shows a briefing
first: what the thing is, in standard terms, in two or three short paragraphs;
the recipe drawn on C with the same card the questions use — for a stop that
moves one note, the old position drawn as a dashed ghost; and what the
questions will ask. Each example plays when tapped. Start, Space or the pedal
begins the round. Again, from the end of a round, skips the briefing, which has
just been read.

The step examples are not all on C. E to F and E to F♯ are the point of the
first two stops, so they are drawn as themselves.

### The introduction plays its one claim

The page rests on one idea: a chord type is a fixed set of distances above its
root, so a recipe learnt once builds the chord on any key. The introduction
says that in plain terms — half steps, the recipe as a formula, major as 1 3 5
and minor as 1 ♭3 5 — and then lets it be played: press any key, on screen or on
a MIDI keyboard, and the recipe is built on it, card and arcs and all. Every
colour changes; no count moves. It also lists the four rungs of a stop.

It is open until the first stop has been ridden and folded after, because a
returning player wants the map, not the lesson.

### Every question says what to play, in one sentence

Under the headline: "Play the note a whole step (2 half steps) above E." "The
root, D, is on the keys. Add the major third and the perfect fifth." "The A
major triad is on the keys. Move one note to make the A minor triad: play only
the note that changes." It gives away no more than the hint does — with the
name only, the half steps are not counted out.

Two wording bugs were caught in the browser rather than in review. The first
draft said "C is sounding". Nothing is played when a question starts: the
given notes are drawn on the keys, and only a demonstration or a finished shape
makes a sound. And "Move one note
to make E" read as the note E, so a chord in the sentence is always named in
words; the symbol stays in the headline above it. Playing the old third on a
move stop counts as a slip, as it always did; the sentence now states that rule
instead of leaving it to be discovered.

### The map is laid out by measurement

A station used to be centred on its text. The summaries made the text taller,
which moved the stations, and the circle line's spur — placed by a constant —
stopped meeting its first station. Stations now hang 1.9rem from the top of
their stop, level with the title, the way a map names a station; section
labels and the branch name are two fixed lines; and the spur and the wide-screen
branch offset are worked out from those numbers. Checked in the browser at both
layouts: the spur, the first circle station and the fifth's station share one
y-coordinate.

Two older layout faults were fixed on the way. The branch moved beside the line
at 960px but needs 1,052px plus the gutters, so anything from 960 to about
1,070px scrolled sideways; it now moves at 1,100px. And on a phone the longer
titles squeezed the progress pips into a vertical column; below 600px the pips
get their own row.

### Round version 2

The whole step stop's items changed for the same seed, so `ROUND_VERSION` is 2.
A round still waiting in a page's outbox from before is refused on load rather
than replayed against items it never saw. Stop ids are unchanged, so every
record carries over; the whole step stop's best so far was set on the mixed
version.

### One spelling exception, in a briefing only

The briefing examples are on C so they can be compared, and C°7 is C E♭ G♭ B𝄫.
That is the correct spelling and it stays, with a clause in the brief saying B𝄫
is the A key. The questions still never serve a diminished seventh that needs
a double flat.

---

## Fifths — the circle of fifths as a game that keeps up with you

`/fifths` is an arcade for the circle of fifths: where each major key lives,
what it is called and what its signature is. It is local to the browser — no
table, no account record — and it touches nothing in the courses, the ladder or
the workout. The first version was played the week it went into the nav and
was called boring, for two reasons that were both design rather than polish:
the progression was fast and rigid, and the five kinds of question did not play
fluently, because every turn asked for a different gesture in a different
place.

### Five waves, unlocked for turning up

The first version taught in fixed waves of three keys, four, six, two, and then
everything. Finishing a wave unlocked the next however it went: sixteen misses
out of sixteen still said "Wave clear". The third wave doubled the keys in one
go; the fourth spent twelve questions on C♯ and C♭; the fifth was the same 26
questions for ever, scored. Nothing was kept between visits except the furthest
wave and a high score, so a key missed every time was asked exactly as often as
one never missed.

### A strength per key

Every key now carries a strength from 0 to 5, saved after every answer.

- **Keys arrive one at a time**, outward from C, alternating sides: G, F, D, B♭
  and on to C♯ and C♭. C, G and F come in together, because there is nothing to
  learn about a circle from fewer than three. The next key arrives when every
  key in play is **solid** (3), and never more than one a round.
- **Below solid any right first answer adds one. From solid upward only a quick
  one does**, under three seconds. The top of the scale is meant to be instant
  recall, not working it out by counting round from C. A miss takes one away.
- **Weak keys are asked more**, weighted by the square of their distance from 5,
  with a key already asked in the same set counting for a third.
- **A miss comes back two questions later**, once, with its choices reshuffled.
  Only first answers move a key: a review is a second look, not evidence.

The one-key-a-round limit came out of the browser. Without it a quick player
was given a key at almost every break between sets, each followed by its Find
set, and rounds became Find, Find, Find — the rigidity this rewrite was for,
arriving by a different route.

"Add D now" and "Open every key" are there because a player knows their own
hands better than three answers do. Opened keys come in at 1, not solid:
claimed, not shown. The first version's save is read once: every wave it had
finished comes in solid, and the one it stopped on starts again.

### What a key is asked depends on how well it is known

Five kinds of question, each opened by strength: **Find** it on the circle from
its name (any key in play), its **Key signature** from four (1), **Name** a
marked station from four (2), **Find by signature** (2), and **One step round**
from a neighbour, clockwise or anticlockwise (3).

A kind of question needs three keys it can ask before it is worth a set, and
stepping needs four. With two, a set alternated between them and was a coin
toss — "1♯, 1♭, 1♯, 1♭". With only C, G and F every step starts from C, and
"C ↻" four times is one question asked four times.

### Four of a kind, with a card between

A round is three sets of four, and a set asks one kind of question. The first
version changed kind on every turn and the only sign was a caption in small
capitals beside the circle, so every turn began with working out what to press.
Holding the kind for four turns keeps the thinking varied and the hands still.
A card names the next set before it starts; it goes by itself, or on Enter,
Space, the pedal or a tap.

A new key is shown in the middle of the circle, sounded and tapped, and the set
after it is always Find, with the new key in it but never first: it is still
under the finger that tapped it.

### One circle, and every answer on it

The question sits in the hub, inside the ring. Where-questions are answered on
the stations; which-questions put their four choices in the hub under the
question, next to the marked station rather than in a column across the
screen. A notch at the edge of the hub turns to whatever the question is about:
the station aimed at, the marked one, the one tapped.

The first version switched the stations off whenever the answer was a button.
The thing being looked at stopped responding, and the buttons that replaced
them unmounted the focused element, so a keyboard player fell back to the
heading and had to tab in again every few turns. The twelve stations are now
always buttons and never leave the DOM; when they are not the answer they are
marked disabled and keep a roving tab stop.

The keyboard is one scheme for the whole game: ← → aim and Enter taps, 1 to 4
choose, Escape ends the round, and Enter, Space or the pedal starts the next.
A mouse click does not take keyboard focus with it.

### A played note answers what the prompt does not name

With a MIDI keyboard connected, playing the tonic answers a marked station, a
signature to find, or a step from a neighbour. It never answers "Find E♭": the
prompt has already said the note. A played note is matched by pitch class, so
F♯ and G♭ are one key under the hand, as they are.

### You always hear the right key

Every answer plays the right key's tonic triad, kept round middle C wherever
the key is — softer after a miss, brighter as a streak climbs. The sound is
always the answer, so a miss is told where the key is by ear as well as by eye.
Between rounds a station plays its key when tapped. Sound has its own switch.

The chord was 1.5 seconds and ran out of the synth's sixteen voices under quick
answers, which Tone reports by dropping notes; it is 0.8.

### Nothing goes red, here either

The first version drew a miss with a red cross, and scored in a yellow that
meant no pitch. A miss now dashes the station that was tapped in ink and names
what lives there — "that was C" is the useful half of a miss — and lights the
right station in its own colour, for 1.6 seconds rather than 0.46, which was
not long enough to read it. Buttons and numbers are ink. There is no score any
more: it was 100 plus 20 per streak, which only restated the streak.

Between rounds the circle is the record. Each station's ring fills with its
colour by strength, the next station is drawn dashed, and the rings of keys that
grew pulse once. The first version showed the circle empty at the end of a
wave, at the one moment it had something to show.

### The fireworks are the play-along's

The same `Fireworks` layer, on its own switch: sparks at a station, the edges
lit in the last key's colour once a streak passes three, the play-along's streak
words, confetti for a clean round. Not its farewell: a broken streak's number
landed on top of the answer being revealed, at the one moment the board has to
be read. The counter in the corner resets in plain view.

### Caught in the browser and the tests

- A Name question could offer B and C♭ together: two names for one station,
  both ruled out without knowing either. The first version's mixed wave did the
  same. Distractors now sit on different stations.
- The first set after C, G and F were shown was Key signature, chosen at random.
  A set straight after an introduction is now Find.
- The guarantee that a new key is asked could not place C in the opening set,
  because every slot already held another key owed a question. It replaces a
  duplicate now.
- After D♭ was introduced the pointer stayed on it, so Enter answered whatever
  was asked about D♭ next. A pointer the game placed is cleared before anything
  answered on the rim.

---

## Games — one record under all of them, and two about note names

Fifths and Recipes were two entries in the nav with two ideas of progress: one
in the browser, one on the account. Neither could be started by somebody who
does not yet know which key is E♭. There is one **Games** entry now, four games
under it, and one record they share. `/fifths` and `/recipes` redirect.

### A fact belongs to no game

What is stored is a **fact**: `note:Bb`, `key:Eb`, `degree:Eb:4`, with a strength
from 0 to 5. B♭ found in Key Finder is the B♭ that comes down in Note Invaders,
and both move the same row. Seeing and hearing are kept apart, because finding
B♭ from its name says nothing about knowing it by ear.

The rules are the ones Fifths already had — arrive one at a time, solid at 3,
only a quick answer counts above that, weak ones asked more — moved out of
`fifths.ts` into `mastery.ts` with nothing about keys left in them. Its tests
came along unchanged and are what says the move changed nothing.

### The newest answer wins

Every row carries when it was last answered, and a save only lands if it is newer
than what is there. That one rule covers a save sent twice, one that arrives
late, and two devices that never hear of each other. Starting over is saved as
rows too, marked out of play: deleting them would let the other device's copy
put them back.

Answers go to an outbox in the browser first. It is emptied only when the server
says `saved`, in those words. A session that has run out is redirected to the
sign-in page, which answers 200, and taking that for a save threw answers away.

Rounds go in `theory_rounds`, under a line of their own. An arcade round cannot
be replayed from a seed the way a recipe round can, so the server checks only
that it is possible. Nothing is ranked between players: the one record a false
round could spoil is its own.

### Moving somebody's progress

Fifths had a real player when this was built, with everything they had done in
one browser's storage. The import is built around not losing it:

- It runs from whichever page is opened first, not only from the games. Safari
  clears what a site stored after a week without a visit, so waiting for them to
  come back to Fifths was a risk with no reason to take it.
- It can only raise a strength. A save that cannot be read writes nothing, which
  is not the same as writing a fresh start.
- The browser's copy is never changed or removed, and is marked as brought in only
  once the server has it. The mark is the copy itself, so a tab still running the
  old version is noticed if it plays on.
- The first three keys come along even if only one had been shown. They arrive
  together, and without this somebody who closed the page after meeting C came
  back to a circle with one key on it.
- Two accounts used in one browser both get it. They were already looking at the
  same progress there, and there is no telling whose it was.

The migration was rehearsed on a database with rows in every table: it adds
`game_facts`, and nothing that was there before changed.

### And from another address

The app had also moved, from `siriuspiano.vercel.app` to `roundelpiano.vercel.app`,
after Fifths shipped. A browser files what a site stores under its address, so
the import above looked in the wrong drawer for anybody who had played at the
old one, and the redirect meant no page there could ever look in the right one.

The old address now answers with one small page (`src/lib/moved.ts`). It reads the
save and goes on to the same page at the new address with the save in the link's
fragment, which browsers do not send to servers. A hidden frame would have been
tidier and does not work: browsers give a framed site separate storage.

- It is kept the moment it arrives, because whoever arrives may have to sign in
  first. It sits beside the new address's own save, not on top of it, and both go
  through the import that can only raise.
- The old copy is not touched, so every visit through the old address hands it over
  again, and the same save is brought in once.
- A link is something anybody can write. A save in one counts only when the browser
  says the old address sent it.

This needs the old domain to serve the app in the host's settings. While the host
redirects it, none of this runs.

### Key Finder starts from nothing

Twenty-one names: the white keys, the blacks as sharps, the blacks as flats, then
E♯, B♯, C♭ and F♭. C, F and E come first because they are found by the groups of
black keys, which is how a hand finds them.

A name is answered on the keyboard; a lit key is answered on the circle. Names
stay printed on the keys while they are weak, on all the weak ones and not only
the one asked for, because one name on a bare keyboard is the answer with an arrow
on it. By-ear questions only ever use notes already solid by sight.

"I can already name the keys" is on the first screen. It opens the seventeen
everyday names at 1, claimed and not shown, as Fifths does.

### Note Invaders does not punish a wrong note

A wrong note shows its own name and nothing else happens. Taking a shield for it
would teach people not to touch the keyboard. The height a ship had left is what
it is worth, so being quick is worth something without a clock on the screen.

It gets harder one thing at a time: more ships, then faster ones. In waves a ship
that lands comes round again, slower and over its key, until it is played; every
round finishes.

The first stages used to bring every ship down over its own key, and the
position went away later. A player pointed out what that was: following a ship
with a finger, with no note in it, and then being asked for the notes at the
speed the finger had reached. Ships come down anywhere now, from the first one.
The first wave is slow for everybody whatever their last answer time was,
because that time may come from the old stages, and after a good wave comes one
more ship or a little more speed, never both. The speed goes only as far as the
answers given in that wave. A scale that has just been read out starts again
from one ship at a time. The one ship still over its key is one that has landed,
when the answer has already been shown.

"In the key" sends numbers: 4 in E♭ is A♭. A key opens when the one before has all
seven degrees solid, or when it is already solid in Fifths. A new scale is read
out before it is asked for.

With **Step by step** on, ships move down a row for each note played. It is the
default for anybody whose system asks for less motion, and it is a different game
rather than a broken one: no hurry, and still a limit.

### Leapfrog asks how far, and the side is half of it

Recipes counts out the distances its chords are made of and stops at the fifth.
Nothing asked for the other six, or for any of them going down. Leapfrog does: you
stand on a key, are told a leap, and the next one starts where you land. A trip is
eight leaps, and the last comes back to the note it set out from.

- **The direction has to count.** Every other game takes the right note in any
  octave. Down a minor sixth and up a major third land on the same name, so here
  that would make two questions one. A key is judged by the side of you it is on,
  and a miss says which leap was played instead.
- **The last leap proves nothing when it is right.** It goes home, and home is
  written on the screen, so it can be found by remembering. Note Invaders once gave
  credit for an answer that was on show, and a player caught it. A right last leap
  counts in the round and leaves its strength and the answer times alone. A missed
  one still costs.
- **Going straight back is avoided** for the same reason: the key was lit a moment
  ago.
- **After a miss you stand on the right key before going on.** The next leap is
  measured from there, and a hand left on the wrong key would measure it wrong.
- **There is no clock.** Counting half steps is how this is learned, and a falling
  name would punish it. Quick answers still matter, in the same way as in Key
  Finder: only they take a leap past solid.
- **A trip is planned backwards.** For every number of leaps left it is known which
  notes still have a way home, and a question is only chosen from those. A few sets
  can never close in eight: a half step, a major third and a fifth are all one more
  than a multiple of three. Those take nine.
- **Both ends are spelled as the interval.** A major third above C♯ is E♯, so for
  that leap the key is called D♭ and the answer is F.
- **The record is the keyboard.** From the middle C of two octaves every other key is
  one leap away, so twenty-four rings on twenty-four keys are the whole of it. They
  are ink. The key has a pitch and the distance to it does not.
- **By ear it does not look where it is going.** The frog faces the way it is about
  to leap, except there, where that would be half of the answer.

A trip climbs, and two octaves run out, so the drawing moves back an octave when a
leap would leave it. A hand on a real piano does not. The first version kept only
how far apart the two were, lost a step each time the drawing moved, and took the
right note on the wrong side. It remembers the key that was really played now, and
believes the drawing only for the one leap it has just moved for.

### The menu says one thing first

One round is suggested, with its reason, because choosing is not practice. The
round of the day is picked by the date from the ones a player can start. It says
nothing about yesterday. Three marks — clean, unaided, quick — are earned once and
kept, and none of them needs a run of days.

### And it says it with pictures

The first version of the page was a list: a name, a description and "5 of 15
keys solid", four times over. Every word was true and none of it looked like
something to play. Each game is now drawn as itself: a sight closing on a key, a
fleet with one ship on its way down, the circle, the recipe line with the next
chord counted out over the keys.

- **The drawings are the record.** A ring is as full as a note is strong, a bright
  ship is a note known, a filled stop has been ridden clean. Nothing in them is
  there to fill space, so they change as somebody plays, and most of the text they
  replaced was describing them.
- **Everything that is not a pitch is ink, and told apart by shape.** Ranks of ships
  differ in silhouette, somewhere not reached yet is dashed, the thing to look at
  has a frame round it. Hue still means pitch and only pitch: the beam is E♭'s
  colour because E♭ was played.
- **A scene plays through once and stops.** The large one when the page opens, any of
  them when pointed at or reached with Tab. It shows how the game goes, which is
  state and not decoration, and with reduced motion the still drawing has to be
  enough on its own.
- **The marks are things to collect**: a dashed place until earned, solid after.

The tiles were called `.game` until the pointer touched one. That preloads the
game's page, whose shared stylesheet is written under `.game`, and every tile
grew a page's worth of padding.

### And so do the games

The page had pictures and the games behind it still had paragraphs. What the
drawings had worked out was carried into them.

- **A ship's shape repeats its label.** Naturals, sharps and flats each have one; so
  do the home chord, the steps between and the 7 when the ships carry numbers. It
  can be learned from and never has to be, because the name is written underneath.
- **The cannon stands over the key that was played**, not under the ship. The beam runs from where the note is to
  where its name was, which is the thing the game is teaching.
- **Shields are places.** The nearest one standing takes the landing and falls to
  pieces. Waves mode has none, because nothing is lost there.
- **The sight in Key Finder says how much is known.** It frames the whole keyboard
  while the answer could be any key and closes on the one played. After a miss it
  goes on from there to the right one: how far off, and which way. Against the
  clock it only appears for a miss, since it could not be followed faster.
- **A start screen plays one question instead of explaining.** The keyboard and the
  circle carry the record as rings, and the pointer is on the note or key to work
  on next.

### A round ends on the picture

The end of a round used to be a list. Now the record is drawn as it was when the
round began and the changes are played onto it: what slipped first, then what
grew, then what is new, then any mark, stamped into the place that was waiting
for it. `replay.ts` puts them in order and can say what the record looked like
part of the way through; the circle, the keys, the fleet and the list all read
that one answer, so they cannot disagree.

- It never holds anything up. The next round starts from the first moment, and a
  long list goes faster rather than longer.
- With reduced motion it is all there at once, in silence.
- **A pitch is always an answer.** A ring that fills sounds its own note. The sounds
  that are not about a note — a landing, a shield, a stamp — are a thud and a
  crumble with no pitch to name. They go with the sound switch that was there.

Two mistakes worth remembering. A wave can hold the same note twice, and keying
the ships to come by their note stopped the page updating in the middle of a
battle. And a registered CSS property is registered for every page once its
stylesheet has loaded: calling it `--fill` would have emptied the bars on the
profile page for anybody who arrived there from a game.

### Three things that were wrong before

- **A chord on a touch screen let go with its first finger.** The on-screen
  keyboard released every key when any pointer lifted. Each finger now holds its
  own, and can slide.
- **Every answer sounded an eighth of a second late.** Tone schedules an untimed
  note `lookAhead` in the future, which is held at 120 ms to keep a backing track
  steady. Notes that answer a key are played at once: about 10 ms, measured at the
  output.
- **Play asked you to name a chord it did not sound.** The on-screen keyboard was
  silent there. It sounds now unless an instrument is connected, with a switch.

### Caught in the browser

- The keyboard filled the width it was given and ran off the bottom of a laptop
  screen. Its width follows the height of the window now, so it is always in view
  with the question.
- On a phone the keyboard runs a little wider than the page, and ships came down
  beside their keys instead of over them.
- Leaving the games and coming straight back could load a record older than the
  last answer. A page remembers what it knew, and the newest answer wins there too.

## The songbook is shelved by artist, with faces

Imports took a personal songbook to several hundred tunes by about two hundred
people, and one A–Z list of that is something you scroll and never read. The
songbook now opens on a wall of artists. One of them opens onto their songs; the
flat list is a switch away, and search and the filters work over both.

- **The shelf forgives spelling.** "Abba" and "ABBA", "and" and "&", a leading
  "The": one shelf, under whichever spelling is on the most songs. The stored
  chart is not touched.
- **Small tiles, one run.** A heading per letter left most rows half empty, so the
  first tile of each letter carries its tag and the letters above jump to it.
- **Which artist is in the address**, so Back means back.

### Photographs come from Wikipedia, asked for by the server

The first outside request the app makes while you use it. The server looks the
names up, so the browser never sends the list anywhere; it does fetch each
picture from Wikimedia, without a referrer. Nothing is stored in the database or
the repository.

- **A missing face is fine and a wrong one is not.** A page is believed only if it
  was asked for by name and describes somebody who makes music. Anything else
  gets initials.
- **Only free pictures**, from the article or else from Wikidata, with the
  photographer and licence on the artist's page.
- **Names are asked about in batches.** One lookup per artist ran into
  Wikipedia's rate limit and lost two thirds of them.

About three in four of the imported names have a picture. Most of the rest are
joint writing credits, or writers nobody has a free photograph of. A few pictures
are of a plaque or a sheet-music cover, because that is what the article has.
