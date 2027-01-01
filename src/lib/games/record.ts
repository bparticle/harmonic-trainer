import { STAGES } from '$lib/curriculum/ladder';
import { KEYS, parseProgress } from './fifths';
import { LEAPS } from './leaps';
import { MAX_STRENGTH, type Progress } from './mastery';
import { NOTES } from './notes';

/**
 * What the games know about a player, and how it travels.
 *
 * One row per **fact** — a note's name, a key's place on the circle, a degree of
 * a key, a leap up or down — with a strength from 0 to 5. A fact belongs to no game: B♭ found in
 * Key Finder is the same B♭ that comes down in Note Invaders, and both move one
 * row.
 *
 * A row says when it was last answered, and **the newest answer wins**. That one
 * rule makes everything else safe: a save sent twice changes nothing, a save
 * that arrives late cannot undo a newer one, and two devices settle without
 * talking to each other.
 *
 * Pure, and shared by the page and the server, so what one sends is exactly
 * what the other accepts.
 */

/** Seen and heard are kept apart: knowing one does not mean knowing the other. */
export type Sense = 'see' | 'hear';

/** `out` is a fact taken back out of play, which is how starting over is saved. */
export type FactState = 'out' | 'waiting' | 'met';

export type FactRow = {
	fact: string;
	sense: Sense;
	state: FactState;
	strength: number;
	/** When it was last answered, in milliseconds. */
	at: number;
};

export const GAMES = ['fifths', 'key-finder', 'invaders', 'leapfrog'] as const;
export type GameId = (typeof GAMES)[number];

export const MODES: Record<GameId, readonly string[]> = {
	fifths: ['round'],
	'key-finder': ['round', 'timed', 'falling'],
	invaders: ['waves', 'endless'],
	leapfrog: ['trip', 'ear']
};

export type GameRound = {
	id: string;
	game: GameId;
	mode: string;
	/** Questions asked for the first time, and how many were right. */
	total: number;
	clean: number;
	/** Longest run of right answers. */
	best: number;
	score: number;
	medianMs: number | null;
	/** Nothing was shown first and no help was on. */
	unaided: boolean;
	at: number;
	/** Carried over from before the games were saved to an account. */
	imported?: true;
};

export type Marks = { clean: boolean; unaided: boolean; quick: boolean };

export type GameSummary = {
	rounds: number;
	best: number;
	/** Best score in each mode. */
	scores: Record<string, number>;
	marks: Marks;
	/** The latest round's median answer time. */
	medianMs: number | null;
};

export const emptySummary = (): GameSummary => ({
	rounds: 0,
	best: 0,
	scores: {},
	marks: { clean: false, unaided: false, quick: false },
	medianMs: null
});

/** A mark needs a round long enough to mean something. */
export const MARK_MIN = 8;
export const CLEAN_SHARE = 0.9;
export const QUICK_MEDIAN = 3000;

export function marksOf(round: GameRound): Marks {
	const long = round.total >= MARK_MIN;
	return {
		clean: long && round.clean / round.total >= CLEAN_SHARE,
		unaided: long && round.unaided,
		quick: long && round.medianMs !== null && round.medianMs < QUICK_MEDIAN
	};
}

/** Fold a round that has not reached the server yet into what the server said. */
export function withRound(summary: GameSummary, round: GameRound): GameSummary {
	const best = Math.max(summary.best, round.best);
	if (round.imported) return { ...summary, best };
	const marks = marksOf(round);
	return {
		rounds: summary.rounds + 1,
		best,
		scores: {
			...summary.scores,
			[round.mode]: Math.max(summary.scores[round.mode] ?? 0, round.score)
		},
		marks: {
			clean: summary.marks.clean || marks.clean,
			unaided: summary.marks.unaided || marks.unaided,
			quick: summary.marks.quick || marks.quick
		},
		medianMs: round.medianMs ?? summary.medianMs
	};
}

// ---------------------------------------------------------------------------
// Facts
// ---------------------------------------------------------------------------

/** `E♭` as a database writes it. */
export const plain = (name: string) => name.replace(/♭/g, 'b').replace(/♯/g, '#');

export const noteFact = (id: string) => `note:${id}`;
export const keyFact = (name: string) => `key:${plain(name)}`;
export const degreeFact = (key: string, degree: number) => `degree:${key}:${degree}`;

export const leapFact = (id: string) => `leap:${id}`;

const NOTE_FACTS = NOTES.map((note) => noteFact(note.id));
const LEAP_FACTS = LEAPS.map((leap) => leapFact(leap.id));
/** What a game can ask by ear. A key's place on the circle has no sound of its own. */
const HEARD_FACTS = new Set([...NOTE_FACTS, ...LEAP_FACTS]);
const FACTS = new Set([
	...HEARD_FACTS,
	...KEYS.map((key) => keyFact(key.name)),
	...STAGES.flatMap((stage) => [1, 2, 3, 4, 5, 6, 7].map((n) => degreeFact(stage.key, n)))
]);

const slot = (row: Pick<FactRow, 'fact' | 'sense'>) => `${row.fact}|${row.sense}`;

/** One row per fact, the newest answer kept. Ties go to the row already there. */
export function mergeRows(...lists: ReadonlyArray<readonly FactRow[]>): FactRow[] {
	const kept = new Map<string, FactRow>();
	for (const row of lists.flat()) {
		const held = kept.get(slot(row));
		if (!held || row.at > held.at) kept.set(slot(row), row);
	}
	return [...kept.values()];
}

/** A game's progress, read out of the rows. Nothing saved is a fresh start. */
export function progressFrom<T>(
	rows: readonly FactRow[],
	items: readonly T[],
	names: { id: (item: T) => string; fact: (item: T) => string },
	fresh: () => Progress,
	options: { sense?: Sense; bestStreak?: number } = {}
): Progress {
	const { sense = 'see', bestStreak = 0 } = options;
	const byFact = new Map(rows.filter((row) => row.sense === sense).map((row) => [row.fact, row]));
	const strength: Record<string, number> = {};
	const waiting: string[] = [];
	for (const item of items) {
		const row = byFact.get(names.fact(item));
		if (!row || row.state === 'out') continue;
		strength[names.id(item)] = row.strength;
		if (row.state === 'waiting') waiting.push(names.id(item));
	}
	if (Object.keys(strength).length === 0) return { ...fresh(), bestStreak };
	return { strength, waiting, bestStreak };
}

/**
 * The rows a change of progress makes.
 *
 * Only what moved, plus anything in `touched`: an answer at full strength moves
 * nothing and is still the newest thing known about that fact.
 */
export function rowsBetween<T>(
	before: Progress,
	after: Progress,
	items: readonly T[],
	names: { id: (item: T) => string; fact: (item: T) => string },
	at: number,
	options: { sense?: Sense; touched?: readonly T[] } = {}
): FactRow[] {
	const { sense = 'see', touched = [] } = options;
	const stateIn = (progress: Progress, id: string): FactState =>
		!(id in progress.strength) ? 'out' : progress.waiting.includes(id) ? 'waiting' : 'met';
	return items.flatMap((item) => {
		const id = names.id(item);
		const state = stateIn(after, id);
		const strength = after.strength[id] ?? 0;
		const same = stateIn(before, id) === state && (before.strength[id] ?? 0) === strength;
		if (same && !touched.includes(item)) return [];
		return [{ fact: names.fact(item), sense, state, strength, at }];
	});
}

export const KEY_NAMES = {
	id: (key: { name: string }) => key.name,
	fact: (key: { name: string }) => keyFact(key.name)
};
export const NOTE_NAMES = {
	id: (note: { id: string }) => note.id,
	fact: (note: { id: string }) => noteFact(note.id)
};
export const LEAP_NAMES = {
	id: (leap: { id: string }) => leap.id,
	fact: (leap: { id: string }) => leapFact(leap.id)
};

// ---------------------------------------------------------------------------
// Bringing in what the browser had
// ---------------------------------------------------------------------------

/**
 * Fifths used to save in the browser and nowhere else. This is that save, as
 * rows for the account.
 *
 * **It can only add.** Each key keeps the higher of the two strengths, a key
 * already shown on either side counts as shown, and a key missing from the
 * browser is left alone. Nothing is returned when the browser has nothing the
 * account lacks, or when the save cannot be read — which is not the same as a
 * fresh start, and must never be written as one.
 */
export function rowsFromBrowser(
	raw: string | null,
	account: readonly FactRow[],
	now: number
): { rows: FactRow[]; bestStreak: number } {
	const nothing = { rows: [], bestStreak: 0 };
	if (!raw) return nothing;
	let saved: unknown;
	try {
		saved = JSON.parse(raw);
	} catch {
		return nothing;
	}
	const progress = parseProgress(saved);
	const held = new Map(
		account.filter((row) => row.sense === 'see').map((row) => [row.fact, row] as const)
	);
	// Nothing shown yet is where every new player starts: nothing to carry over.
	if (KEYS.every((key) => !(key.name in progress.strength) || progress.waiting.includes(key.name)))
		return nothing;
	const rows = KEYS.flatMap((key): FactRow[] => {
		const strength = progress.strength[key.name];
		if (strength === undefined) return [];
		const fact = keyFact(key.name);
		const row = held.get(fact);
		/*
		 * In play but not shown yet still comes along. The first three keys arrive
		 * together, and somebody who closed the page after meeting C would
		 * otherwise come back to a circle with one key on it.
		 */
		if (progress.waiting.includes(key.name)) {
			if (row && row.state !== 'out') return [];
			const at = Math.max(now, (row?.at ?? 0) + 1);
			return [{ fact, sense: 'see', state: 'waiting', strength, at }];
		}
		if (row && row.state === 'met' && row.strength >= strength) return [];
		return [
			{
				fact,
				sense: 'see',
				state: 'met',
				strength: Math.max(strength, row && row.state !== 'out' ? row.strength : 0),
				at: Math.max(now, (row?.at ?? 0) + 1)
			}
		];
	});
	return { rows, bestStreak: progress.bestStreak };
}

// ---------------------------------------------------------------------------
// On the wire
// ---------------------------------------------------------------------------

export type Submission = { facts: FactRow[]; rounds: GameRound[] };

export const emptySubmission = (): Submission => ({ facts: [], rounds: [] });

const MAX_FACTS = 400;
/** What one request carries. The rest goes in the next. */
export const ROUNDS_PER_SAVE = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const whole = (value: unknown, max: number): value is number =>
	Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** Far enough ahead for a clock that is wrong, not for one that wins for ever. */
const CLOCK_SLACK = 60_000;
const isTime = (value: unknown): value is number =>
	Number.isSafeInteger(value) && (value as number) > 0;

function parseFact(value: unknown, now: number): FactRow | null {
	if (!isObject(value)) return null;
	const { fact, sense, state, strength, at } = value;
	if (typeof fact !== 'string' || !FACTS.has(fact)) return null;
	if (sense !== 'see' && sense !== 'hear') return null;
	if (sense === 'hear' && !HEARD_FACTS.has(fact)) return null;
	if (state !== 'out' && state !== 'waiting' && state !== 'met') return null;
	if (!whole(strength, MAX_STRENGTH) || !isTime(at)) return null;
	return { fact, sense, state, strength, at: Math.min(at, now + CLOCK_SLACK) };
}

function parseRound(value: unknown, now: number): GameRound | null {
	if (!isObject(value)) return null;
	const { id, game, mode, total, clean, best, score, medianMs, unaided, at, imported } = value;
	if (typeof id !== 'string' || !UUID.test(id)) return null;
	if (!GAMES.includes(game as GameId)) return null;
	if (typeof mode !== 'string' || !MODES[game as GameId].includes(mode)) return null;
	if (!whole(total, 5000) || !whole(clean, total) || !whole(score, 1_000_000)) return null;
	if (medianMs !== null && !whole(medianMs, 600_000)) return null;
	if (typeof unaided !== 'boolean' || !isTime(at)) return null;
	// A run cannot be longer than what was answered, except one carried over.
	const carried = imported === true && game === 'fifths' && total === 0;
	if (!whole(best, carried ? 100_000 : total)) return null;
	return {
		id: id.toLowerCase(),
		game: game as GameId,
		mode,
		total,
		clean,
		best,
		score,
		medianMs,
		unaided,
		at: Math.min(at, now + CLOCK_SLACK),
		...(carried ? { imported: true as const } : {})
	};
}

/**
 * Check a save. Null when any of it is wrong: a page that sends one impossible
 * row has a bug, and keeping the other half would hide it.
 *
 * A live arcade round cannot be replayed from a seed the way a recipe round
 * can, so this checks only that what it claims is possible. Nothing is ranked
 * between players, so the only record a false one could spoil is its own.
 */
export function parseSubmission(value: unknown, now = Date.now()): Submission | null {
	if (!isObject(value)) return null;
	const { facts, rounds } = value;
	if (!Array.isArray(facts) || !Array.isArray(rounds)) return null;
	if (facts.length > MAX_FACTS || rounds.length > ROUNDS_PER_SAVE) return null;
	const checkedFacts = facts.map((row) => parseFact(row, now));
	const checkedRounds = rounds.map((round) => parseRound(round, now));
	if (checkedFacts.includes(null) || checkedRounds.includes(null)) return null;
	const byId = new Map((checkedRounds as GameRound[]).map((round) => [round.id, round]));
	return { facts: mergeRows(checkedFacts as FactRow[]), rounds: [...byId.values()] };
}

/** What is still waiting to be sent, read back from the browser row by row. */
export function readOutbox(raw: string | null, now = Date.now()): Submission {
	if (!raw) return emptySubmission();
	try {
		const value: unknown = JSON.parse(raw);
		if (!isObject(value)) return emptySubmission();
		const list = (part: unknown) => (Array.isArray(part) ? part : []);
		return {
			facts: mergeRows(list(value.facts).flatMap((row) => parseFact(row, now) ?? [])),
			rounds: list(value.rounds).flatMap((round) => parseRound(round, now) ?? [])
		};
	} catch {
		return emptySubmission();
	}
}

export function addTo(outbox: Submission, more: Partial<Submission>): Submission {
	const known = new Set(outbox.rounds.map((round) => round.id));
	return {
		facts: mergeRows(outbox.facts, more.facts ?? []),
		rounds: [...outbox.rounds, ...(more.rounds ?? []).filter((round) => !known.has(round.id))]
	};
}

export const nextBatch = (outbox: Submission): Submission => ({
	facts: outbox.facts,
	rounds: outbox.rounds.slice(0, ROUNDS_PER_SAVE)
});

/** Take out what was sent, and keep any fact answered again while it was going. */
export function settle(outbox: Submission, sent: Submission): Submission {
	const sentAt = new Map(sent.facts.map((row) => [slot(row), row.at]));
	const sentRounds = new Set(sent.rounds.map((round) => round.id));
	return {
		facts: outbox.facts.filter((row) => row.at > (sentAt.get(slot(row)) ?? 0)),
		rounds: outbox.rounds.filter((round) => !sentRounds.has(round.id))
	};
}

export const isEmpty = (outbox: Submission) => !outbox.facts.length && !outbox.rounds.length;
