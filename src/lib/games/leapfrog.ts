import { ivl, transpose } from '$lib/music/interval';
import { formatPitch, LETTER_SEMITONES, type Note } from '$lib/music/note';
import { HEARD_LEAPS, LEAPS, STARTING_LEAPS, type Leap } from './leaps';
import { course, pickWeighted, SOLID, type Progress } from './mastery';
import { NATURALS, NOTES } from './notes';

/**
 * Leapfrog, without a screen: where a trip goes, and what a played key means.
 *
 * You stand on a key and are told how far to leap. Where you land is where the
 * next leap starts, and the last one comes back to the note you set out from.
 *
 * The direction is half of the question. Down a minor sixth and up a major
 * third land on the same note name, so unlike the other games this one cannot
 * take the right note in any octave: it has to be on the right side of you.
 */

export const leaps = course(LEAPS, (leap) => leap.id, STARTING_LEAPS);
export const heardLeaps = course(HEARD_LEAPS, (leap) => leap.id, 0);

/** Two octaves from the C below middle C. */
export const FROM = 48;
export const COUNT = 25;
const TOP = FROM + COUNT - 1;
/** Every other key is one leap away from this one, which is how the record is drawn. */
export const MIDDLE = 60;

/** A mark needs eight questions, and eight leaps is a walk you can still remember. */
export const TRIP = 8;
/** Below this the half steps are counted out for you. */
export const COUNT_BELOW = 2;
/** Fewer leaps than this is a coin toss. */
export const EAR_POOL = 3;

const mod12 = (n: number) => ((n % 12) + 12) % 12;

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const PLAIN = NOTES.filter((note) => !note.odd).map((note) => note.spelled);
const pcOf = (note: Note) => mod12(LETTER_SEMITONES[note.letter] + note.alter);
const same = (a: Note, b: Note) => a.letter === b.letter && a.alter === b.alter;

/**
 * What to call both ends of a leap.
 *
 * A third has to look like one: three letters, whatever the accidentals. From
 * C♯ that would make E♯, so the same key is called D♭ for that leap and the
 * answer is F. The name it was landed on is kept whenever it works.
 */
export function spell(pc: number, leap: Leap, current?: Note): { from: Note; to: Note } {
	const names = PLAIN.filter((note) => pcOf(note) === mod12(pc));
	const first = current && names.find((note) => same(note, current));
	for (const from of first ? [first, ...names.filter((note) => note !== first)] : names) {
		for (const spelling of leap.spellings) {
			const { steps, semitones } = ivl(spelling);
			const to = transpose(from, { steps: steps * leap.way, semitones: semitones * leap.way });
			if (PLAIN.some((note) => same(note, to))) return { from, to };
		}
	}
	throw new Error(`No plain spelling for ${leap.id} from ${pc}`);
}

const nameOf = (note: Note) => formatPitch(note, true);

// ---------------------------------------------------------------------------
// Planning a trip
// ---------------------------------------------------------------------------

export type Step = {
	leap: Leap;
	/** Keys, by MIDI number, always on the keyboard that is drawn. */
	from: number;
	to: number;
	fromName: string;
	toName: string;
	/** The start was moved an octave, because the leap would have left the keyboard. */
	moved: boolean;
	/** The one that comes home. Where it lands is no secret, so it proves nothing. */
	last: boolean;
};
export type Trip = { home: number; homeName: string; steps: Step[] };

/** For each number of leaps left, the distances from home it can still be reached from. */
function waysHome(pool: readonly Leap[], length: number): Set<number>[] {
	const ways = [new Set([0])];
	for (let left = 1; left <= length; left++) {
		const before = ways[left - 1];
		ways.push(
			new Set(
				Array.from({ length: 12 }, (_, at) => at).filter((at) =>
					pool.some((leap) => before.has(mod12(at + leap.by)))
				)
			)
		);
	}
	return ways;
}

const prefer = <T>(from: T[], wanted: (item: T) => boolean): T[] => {
	const some = from.filter(wanted);
	return some.length ? some : from;
};

/**
 * Eight leaps that end where they began.
 *
 * Each is chosen like any other question, weak ones more often, out of those
 * that still leave a way home. A few sets of leaps can never close in eight (a
 * half step, a major third and a fifth are all one more than a multiple of
 * three), so those take the next length that works; twelve always does.
 */
export function planTrip(
	pool: readonly Leap[],
	strengthOf: (leap: Leap) => number,
	random: () => number,
	options: { must?: readonly Leap[] } = {}
): Trip {
	let length = TRIP;
	while (!waysHome(pool, length)[length].has(0)) length++;
	const ways = waysHome(pool, length);

	const home = NATURALS[Math.floor(random() * NATURALS.length)];
	const upOnly = pool.every((leap) => leap.way === 1);
	const start = FROM + home.pc + (!upOnly && random() < 0.5 ? 12 : 0);

	const owed = new Set((options.must ?? []).filter((leap) => pool.includes(leap)));
	const steps: Step[] = [];
	const asked: Leap[] = [];
	let at = start;
	let called: Note = home.spelled;

	for (let i = 0; i < length; i++) {
		const left = length - i - 1;
		const before = asked.at(-1);
		const away = at - start;
		let open = pool.filter((leap) => ways[left].has(mod12(away + leap.by)));
		open = prefer(open, (leap) => leap !== before);
		// Straight back where it came from is a question with its answer still lit.
		open = prefer(open, (leap) => !before || leap.by !== -before.by);
		if (left > 0) open = prefer(open, (leap) => mod12(away + leap.by) !== 0);
		const due = open.filter((leap) => owed.has(leap));
		const leap = due.length
			? due[Math.floor(random() * due.length)]
			: pickWeighted(
					open,
					strengthOf,
					random,
					// Staying on the keyboard is easier to follow, when there is a choice.
					[...asked, ...open.filter((entry) => at + entry.by < FROM || at + entry.by > TOP)]
				);
		owed.delete(leap);
		asked.push(leap);

		const outside = at + leap.by < FROM || at + leap.by > TOP;
		const from = outside ? at - 12 * leap.way : at;
		const names = spell(from, leap, called);
		steps.push({
			leap,
			from,
			to: from + leap.by,
			fromName: nameOf(names.from),
			toName: nameOf(names.to),
			moved: outside,
			last: left === 0
		});
		at = from + leap.by;
		called = names.to;
	}
	return { home: start, homeName: home.name, steps };
}

/** A leap shown on its own, from a C that leaves room for it. */
export function introduce(leap: Leap): Step {
	const from = MIDDLE;
	const names = spell(from, leap);
	return {
		leap,
		from,
		to: from + leap.by,
		fromName: nameOf(names.from),
		toName: nameOf(names.to),
		moved: false,
		last: false
	};
}

// ---------------------------------------------------------------------------
// What was played
// ---------------------------------------------------------------------------

export type Landing =
	/** The note you are standing on. Checking where you are costs nothing. */
	| { kind: 'still' }
	| { kind: 'hit' }
	/** How far it was instead, 1 to 12, and which way. */
	| { kind: 'miss'; by: number };

/**
 * Where a played key is, seen from where somebody stands.
 *
 * `starts` is every place that could be, the surest first. On the keyboard that
 * is drawn there is one: the key that is lit. On a real piano there are two. The
 * key last played is where the hand is; but the drawing moves back an octave
 * when it runs out of keys, and somebody on a short keyboard moves with it.
 *
 * Farther than an octave is taken as the same leap with octaves to spare,
 * because the name and the direction were both right.
 */
export function land(
	step: Pick<Step, 'leap' | 'from' | 'to'>,
	played: number,
	starts: readonly number[] = [step.from]
): Landing {
	const { way, half } = step.leap;
	const same = mod12(played) === mod12(step.from);
	if (starts.includes(played) || (same && half !== 12)) return { kind: 'still' };
	const right = mod12(played) === mod12(step.to);
	if (right && starts.some((start) => Math.sign(played - start) === way)) return { kind: 'hit' };
	const gone = played - starts[0];
	return { kind: 'miss', by: Math.sign(gone) * (((Math.abs(gone) - 1) % 12) + 1) };
}

/**
 * The key a letter stands for. The computer keyboard has one octave and a half
 * and a trip has two, so a letter gives the name and the leap gives the side. The
 * letter of the key being stood on is that key, unless an octave was asked for.
 */
export function letterKey(step: Pick<Step, 'leap' | 'from'>, pc: number): number {
	const { way, half } = step.leap;
	const gone = mod12(way * (pc - step.from));
	return step.from + way * (gone || (half === 12 ? 12 : 0));
}

// ---------------------------------------------------------------------------
// By ear
// ---------------------------------------------------------------------------

/**
 * Bring leaps into the ear trips: three to start, then one whenever all of them
 * are solid, and only ones already solid by name.
 */
export function openLeapEar(sight: Progress, ear: Progress): Progress {
	const arrived = heardLeaps.inPlay(ear);
	const waiting = HEARD_LEAPS.filter(
		(leap) => leaps.strengthOf(sight, leap) >= SOLID && !arrived.includes(leap)
	);
	if (arrived.length + waiting.length < EAR_POOL) return ear;
	const allSolid = arrived.every((leap) => heardLeaps.strengthOf(ear, leap) >= SOLID);
	const room = arrived.length < EAR_POOL ? EAR_POOL - arrived.length : allSolid ? 1 : 0;
	return waiting.slice(0, room).reduce((progress, leap) => heardLeaps.meet(progress, leap), ear);
}

/** Once a leap is solid by ear, its two notes sound together instead of in turn. */
export const together = (ear: Progress, leap: Leap) => heardLeaps.strengthOf(ear, leap) >= SOLID;
