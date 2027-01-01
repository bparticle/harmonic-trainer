import { describe, expect, it } from 'vitest';
import { seeded } from '$lib/recipes/line';
import { stepName } from '$lib/recipes/recipes';
import {
	COUNT,
	EAR_POOL,
	FROM,
	heardLeaps,
	introduce,
	land,
	leaps,
	letterKey,
	openLeapEar,
	planTrip,
	spell,
	together,
	TRIP,
	type Trip
} from './leapfrog';
import { HEARD_LEAPS, inWords, leapById, LEAPS, type Leap } from './leaps';
import { SOLID, type Progress } from './mastery';

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const at = (id: string) => leapById(id)!;
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (name: string) =>
	mod12(PC[name[0]] + (name[1] === '♯' ? 1 : name[1] === '♭' ? -1 : 0));
const level = () => 1;
const trips = (pool: readonly Leap[], count = 60, must: Leap[] = []): Trip[] =>
	Array.from({ length: count }, (_, seed) => planTrip(pool, level, seeded(seed), { must }));

describe('the leaps', () => {
	it('are all twelve, up before down, with the ones Recipes teaches first', () => {
		expect(LEAPS).toHaveLength(24);
		expect(new Set(LEAPS.map((leap) => leap.id)).size).toBe(24);
		expect(new Set(HEARD_LEAPS)).toEqual(new Set(LEAPS));
		const recipes = LEAPS.slice(0, 6);
		expect(recipes.map((leap) => leap.half).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 7]);
		for (const leap of recipes) expect(leap.name).toBe(stepName(leap.half));
		expect(LEAPS.slice(0, 12).every((leap) => leap.way === 1)).toBe(true);
	});

	it('are said in words', () => {
		expect(inWords(at('-8'))).toBe('down a minor sixth');
		expect(inWords(at('+12'))).toBe('up an octave');
	});

	it('can be spelled plainly from every key, as the interval they are', () => {
		for (const leap of LEAPS) {
			for (let pc = 0; pc < 12; pc++) {
				const { from, to } = spell(pc, leap);
				expect(mod12(PC[from.letter] + from.alter)).toBe(pc);
				expect(mod12(PC[to.letter] + to.alter)).toBe(mod12(pc + leap.by));
			}
		}
		const third = spell(1, at('+4'), { letter: 'C', alter: 1, octave: 4 });
		expect([third.from.letter, third.to.letter]).toEqual(['D', 'F']);
		const kept = spell(1, at('+3'), { letter: 'C', alter: 1, octave: 4 });
		expect([kept.from.letter, kept.to.letter]).toEqual(['C', 'E']);
	});
});

describe('a trip', () => {
	/** Every pool a player can have by sight. */
	const pools = LEAPS.slice(2).map((_, i) => LEAPS.slice(0, i + 3));

	it('comes home in eight leaps, whatever is in play', () => {
		for (const pool of pools) {
			for (const trip of trips(pool, 20)) {
				expect(trip.steps).toHaveLength(TRIP);
				expect(mod12(trip.steps.at(-1)!.to)).toBe(mod12(trip.home));
				expect(trip.steps.at(-1)!.toName).toBe(trip.homeName);
				expect(trip.steps.map((step) => step.last)).toEqual([...Array(7).fill(false), true]);
			}
		}
	});

	it('starts each leap where the last one landed, on the keyboard that is drawn', () => {
		for (const pool of pools) {
			for (const trip of trips(pool, 20)) {
				let standing = trip.home;
				for (const step of trip.steps) {
					expect(step.from).toBe(step.moved ? standing - 12 * step.leap.way : standing);
					expect(step.to).toBe(step.from + step.leap.by);
					for (const key of [step.from, step.to]) {
						expect(key).toBeGreaterThanOrEqual(FROM);
						expect(key).toBeLessThan(FROM + COUNT);
					}
					expect(pcOf(step.fromName)).toBe(mod12(step.from));
					expect(pcOf(step.toName)).toBe(mod12(step.to));
					standing = step.to;
				}
			}
		}
	});

	it('takes the next length that works when eight cannot close', () => {
		const pool = ['+1', '+4', '+7'].map(at);
		for (const trip of trips(pool)) {
			expect(trip.steps).toHaveLength(9);
			expect(mod12(trip.steps.at(-1)!.to)).toBe(mod12(trip.home));
		}
		for (const leap of LEAPS) expect(trips([leap], 1)[0].steps.length).toBeLessThanOrEqual(12);
	});

	it('asks what was just shown, and nothing that is not in play', () => {
		for (const pool of pools) {
			const must = pool.slice(-1);
			for (const trip of trips(pool, 20, must)) {
				const asked = trip.steps.map((step) => step.leap);
				expect(asked).toContain(must[0]);
				expect(asked.every((leap) => pool.includes(leap))).toBe(true);
			}
		}
		for (const trip of trips(pools[0], 40, [...pools[0]])) {
			expect(new Set(trip.steps.map((step) => step.leap))).toEqual(new Set(pools[0]));
		}
	});

	it('does not go straight back once there is anything else to ask', () => {
		for (const trip of trips(LEAPS)) {
			trip.steps.slice(1, -1).forEach((step, i) => {
				expect(step.leap.by).not.toBe(-trip.steps[i].leap.by);
				expect(step.leap).not.toBe(trip.steps[i].leap);
			});
		}
	});

	it('asks weak leaps more often', () => {
		const weak = at('-6');
		const count = (strength: (leap: Leap) => number) =>
			Array.from({ length: 200 }, (_, seed) => planTrip(LEAPS, strength, seeded(seed)))
				.flatMap((trip) => trip.steps)
				.filter((step) => step.leap === weak).length;
		expect(count((leap) => (leap === weak ? 0 : 5))).toBeGreaterThan(3 * count(level));
	});
});

describe('where a played key lands', () => {
	const sixth = { leap: at('-8'), from: 60, to: 52 };

	it('needs the side as well as the note', () => {
		expect(land(sixth, 52)).toEqual({ kind: 'hit' });
		// The same E, a major third up: the right name and the wrong leap.
		expect(land(sixth, 64)).toEqual({ kind: 'miss', by: 4 });
		expect(land(sixth, 53)).toEqual({ kind: 'miss', by: -7 });
	});

	it('does not count the note you are on, in any octave', () => {
		for (const key of [60, 72, 84]) expect(land(sixth, key, [84, 60]).kind).toBe('still');
	});

	it('can be walked in another octave of a real piano', () => {
		expect(land(sixth, 76, [84, 60])).toEqual({ kind: 'hit' });
		expect(land(sixth, 88, [84, 60])).toEqual({ kind: 'miss', by: 4 });
		// Farther than needed, but the right note on the right side.
		expect(land(sixth, 40)).toEqual({ kind: 'hit' });
		expect(land({ leap: at('+4'), from: 60, to: 64 }, 82)).toEqual({ kind: 'miss', by: 10 });
	});

	it('counts from either place when only the drawing has moved back', () => {
		// The hand is on the D at 74. The drawing went down to the one at 50.
		const seventh = { leap: at('+10'), from: 50, to: 60 };
		expect(land(seventh, 84, [74, 50])).toEqual({ kind: 'hit' });
		expect(land(seventh, 60, [74, 50])).toEqual({ kind: 'hit' });
		expect(land(seventh, 48, [50])).toEqual({ kind: 'miss', by: -2 });
		expect(land(seventh, 83, [74, 50])).toEqual({ kind: 'miss', by: 9 });
	});

	it('knows an octave from standing still', () => {
		const octave = { leap: at('+12'), from: 48, to: 60 };
		expect(land(octave, 60)).toEqual({ kind: 'hit' });
		expect(land(octave, 48)).toEqual({ kind: 'still' });
		expect(land(octave, 72, [72, 48])).toEqual({ kind: 'still' });
		expect(land(octave, 84, [72, 48])).toEqual({ kind: 'hit' });
		expect(land(octave, 36)).toEqual({ kind: 'miss', by: -12 });
	});

	it('reads a letter on the side the leap goes', () => {
		for (const leap of LEAPS) {
			const step = introduce(leap);
			expect(letterKey(step, mod12(step.to))).toBe(step.to);
			for (let pc = 0; pc < 12; pc++) {
				const key = letterKey(step, pc);
				if (mod12(pc - step.from) === 0 && leap.half !== 12) expect(key).toBe(step.from);
				else expect(Math.sign(key - step.from)).toBe(leap.way);
				expect(Math.abs(key - step.from)).toBeLessThanOrEqual(12);
			}
		}
	});
});

describe('by ear', () => {
	const sight = (solid: Leap[]): Progress =>
		solid.reduce((progress, leap) => {
			const met = leaps.meet(progress, leap);
			return { ...met, strength: { ...met.strength, [leap.id]: SOLID } };
		}, leaps.fresh());
	const nothing: Progress = { strength: {}, waiting: [], bestStreak: 0 };

	it('waits for three leaps known by name, then adds one at a time', () => {
		expect(openLeapEar(sight(LEAPS.slice(0, 2)), nothing)).toBe(nothing);
		const first = openLeapEar(sight(LEAPS.slice(0, 5)), nothing);
		expect(heardLeaps.met(first)).toHaveLength(EAR_POOL);
		expect(openLeapEar(sight(LEAPS.slice(0, 5)), first)).toEqual(first);
		const solid = {
			...first,
			strength: Object.fromEntries(Object.keys(first.strength).map((id) => [id, SOLID]))
		};
		expect(heardLeaps.met(openLeapEar(sight(LEAPS.slice(0, 5)), solid))).toHaveLength(4);
		expect(together(solid, heardLeaps.met(solid)[0])).toBe(true);
		expect(together(first, heardLeaps.met(first)[0])).toBe(false);
	});

	it('can always make a trip of what has been brought in', () => {
		for (let i = 0; i < 22; i++) {
			const ear = openLeapEar(sight(LEAPS.slice(i, i + 3)), nothing);
			for (const trip of trips(heardLeaps.met(ear), 10)) {
				expect(trip.steps.length).toBeLessThanOrEqual(12);
				expect(mod12(trip.steps.at(-1)!.to)).toBe(mod12(trip.home));
			}
		}
	});
});
