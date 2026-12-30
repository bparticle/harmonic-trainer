import { course, chooseKind, pickSet, SOLID, type Progress } from './mastery';
import { HEARD, NOTES, STARTING_NOTES, type GameNote } from './notes';

/**
 * Key Finder: the note names and the keys they belong to, in both directions
 * and by ear.
 *
 * Seeing and hearing are two records. A note joins the ear questions once it is
 * solid by sight, so nobody is asked to play a note by ear that they cannot yet
 * find by name.
 */

export const notes = course(NOTES, (note) => note.id, STARTING_NOTES);
export const heard = course(HEARD, (note) => note.id, 0);

export type Lens = 'find' | 'name' | 'hear';
export type Question = { lens: Lens | 'intro'; target: GameNote };

/** Below this a note's name is still printed on its key. */
export const LABEL_BELOW = 2;
/** A set of fewer than this is a coin toss. */
const POOL = 3;

export const NO_EAR: Progress = { strength: {}, waiting: [], bestStreak: 0 };

/** The notes a lens may ask about now. */
export function eligible(sight: Progress, ear: Progress, lens: Lens): GameNote[] {
	if (lens === 'hear') return heard.met(ear);
	const met = notes.met(sight);
	if (lens === 'find') return met;
	// E♯ lives on F's key, and a lit key cannot say which of the two it means.
	return met.filter((note) => !note.odd && notes.strengthOf(sight, note) >= 1);
}

const keysIn = (pool: GameNote[]) => new Set(pool.map((note) => note.pc)).size;

export function availableLenses(sight: Progress, ear: Progress): Lens[] {
	return (['find', 'name', 'hear'] as const).filter(
		(lens) => keysIn(eligible(sight, ear, lens)) >= POOL
	);
}

export function chooseLens(
	sight: Progress,
	ear: Progress,
	used: readonly Lens[],
	random: () => number
): Lens {
	return chooseKind(availableLenses(sight, ear), used, random) ?? 'find';
}

/**
 * Bring notes into the ear questions: three to start, then one whenever all of
 * them are solid. Only ones already solid by sight.
 */
export function openEar(sight: Progress, ear: Progress): Progress {
	const known = HEARD.filter((note) => notes.strengthOf(sight, note) >= SOLID);
	const arrived = heard.inPlay(ear);
	const waiting = known.filter((note) => !arrived.includes(note));
	const allSolid = arrived.every((note) => heard.strengthOf(ear, note) >= SOLID);
	const room = arrived.length < POOL ? POOL - arrived.length : allSolid ? 1 : 0;
	if (arrived.length + waiting.length < POOL) return ear;
	return waiting.slice(0, room).reduce((progress, note) => heard.meet(progress, note), ear);
}

export function buildSet(
	sight: Progress,
	ear: Progress,
	lens: Lens,
	random: () => number,
	options: { size?: number; previous?: GameNote; must?: readonly GameNote[] } = {}
): Question[] {
	const strengthOf =
		lens === 'hear'
			? (note: GameNote) => heard.strengthOf(ear, note)
			: (note: GameNote) => notes.strengthOf(sight, note);
	return pickSet(eligible(sight, ear, lens), strengthOf, random, options).map((target) => ({
		lens,
		target
	}));
}

/**
 * The names to print on the keyboard while a note is being looked for.
 *
 * Every note still below the line keeps its name, not only the one asked for: a
 * single name on a bare keyboard would be the answer with an arrow on it. They
 * go one at a time as each is learned.
 */
export function namesOnKeys(sight: Progress, asked: GameNote): Map<number, string> {
	const names = new Map<number, string>();
	for (const note of notes.met(sight)) {
		if (notes.strengthOf(sight, note) < LABEL_BELOW && !names.has(note.pc)) {
			names.set(note.pc, note.name);
		}
	}
	if (names.has(asked.pc) && notes.strengthOf(sight, asked) < LABEL_BELOW) {
		names.set(asked.pc, asked.name);
	}
	return names;
}

/** Where a note is, in words, for its introduction. */
export function whereabouts(note: GameNote): string {
	const natural: Record<string, string> = {
		C: 'Just left of the two black keys',
		D: 'Between the two black keys',
		E: 'Just right of the two black keys',
		F: 'Just left of the three black keys',
		G: 'Between the first two of the three black keys',
		A: 'Between the last two of the three black keys',
		B: 'Just right of the three black keys'
	};
	if (note.side === 0) return natural[note.id];
	const from = note.spelled.letter;
	const way = note.side === 1 ? 'right' : 'left';
	if (note.odd) return `The next key ${way} of ${from}, and it is a white one`;
	return `The black key just ${way} of ${from}`;
}

// ---------------------------------------------------------------------------
// Falling and timed
// ---------------------------------------------------------------------------

export const TIMED_MS = 60_000;
export const FALLING = 12;

/** How long a name takes to come down: about three of your own answers. */
export const firstFall = (medianMs: number | null) =>
	Math.min(9000, Math.max(3500, medianMs === null ? 8000 : medianMs * 3));

export const nextFall = (ms: number, hit: boolean) =>
	Math.round(Math.min(11_000, Math.max(1800, ms * (hit ? 0.94 : 1.2))));
