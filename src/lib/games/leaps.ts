/**
 * The twelve intervals, up and then down, in the order Leapfrog brings them in.
 *
 * First the six that Recipes builds its chords from, then the other six, then
 * all twelve again going down. Going down is its own fact: knowing that E is a
 * major third above C does not tell anybody quickly what is a major third below
 * it.
 */

export type Leap = {
	/** As stored: `+4`, `-9`. */
	id: string;
	/** How many half steps, 1 to 12. */
	half: number;
	way: 1 | -1;
	/** `half` with its direction on it. */
	by: number;
	/** The standard name, the one Recipes uses. */
	name: string;
	/** Ways to write it. The tritone has two, and which is right depends on where it starts. */
	spellings: readonly string[];
};

const NAMES: Record<number, { name: string; spellings: readonly string[] }> = {
	1: { name: 'half step', spellings: ['m2'] },
	2: { name: 'whole step', spellings: ['M2'] },
	3: { name: 'minor third', spellings: ['m3'] },
	4: { name: 'major third', spellings: ['M3'] },
	5: { name: 'perfect fourth', spellings: ['P4'] },
	6: { name: 'tritone', spellings: ['A4', 'd5'] },
	7: { name: 'perfect fifth', spellings: ['P5'] },
	8: { name: 'minor sixth', spellings: ['m6'] },
	9: { name: 'major sixth', spellings: ['M6'] },
	10: { name: 'minor seventh', spellings: ['m7'] },
	11: { name: 'major seventh', spellings: ['M7'] },
	12: { name: 'octave', spellings: ['P8'] }
};

/*
 * A step, a skip over the whole hand and the step between, so that the first
 * trip already goes somewhere. The octave opens the second six because the
 * sevenths are easiest found from it.
 */
const ORDER = [1, 2, 7, 4, 3, 5, 12, 10, 11, 9, 8, 6];
/** By ear the order is how plainly each one sounds: open intervals first. */
const EAR_ORDER = [12, 7, 2, 4, 3, 5, 1, 9, 10, 8, 11, 6];

const leap = (half: number, way: 1 | -1): Leap => ({
	id: `${way === 1 ? '+' : '-'}${half}`,
	half,
	way,
	by: half * way,
	...NAMES[half]
});

export const LEAPS: readonly Leap[] = ([1, -1] as const).flatMap((way) =>
	ORDER.map((half) => leap(half, way))
);
export const HEARD_LEAPS: readonly Leap[] = ([1, -1] as const).flatMap((way) =>
	EAR_ORDER.map((half) => LEAPS.find((entry) => entry.half === half && entry.way === way)!)
);

export const STARTING_LEAPS = 3;

export const leapById = (id: string): Leap | undefined => LEAPS.find((entry) => entry.id === id);

/** `up a minor third`, `down an octave`. */
export const inWords = (entry: Pick<Leap, 'name' | 'way'>): string =>
	`${entry.way === 1 ? 'up' : 'down'} ${entry.name === 'octave' ? 'an' : 'a'} ${entry.name}`;

export const counted = (half: number): string =>
	half === 1 ? '1 half step' : `${half} half steps`;
