import { describe, expect, it } from 'vitest';
import { seeded } from '$lib/recipes/line';
import {
	degreeProgress,
	degreesOf,
	degreeTarget,
	fire,
	firstFallMs,
	firstRung,
	isCleared,
	isLost,
	lowest,
	nextPace,
	noteTarget,
	openKeys,
	ROWS,
	RUNGS,
	shieldUnder,
	shift,
	startWave,
	step,
	type Battle,
	type Rung
} from './invaders';
import { noteById } from './notes';
import { degreeFact, type FactRow } from './record';

const targets = (...ids: string[]) => ids.map((id) => noteTarget(noteById(id)!));
const three: Rung = { atOnce: 3, faster: false };
const random = seeded(4);
const empty = { strength: {}, waiting: [], bestStreak: 0 };

/** Run until something is true, a tenth of a second at a time. */
function until(battle: Battle, done: (battle: Battle) => boolean): Battle {
	for (let i = 0; i < 5000 && !done(battle); i++) battle = step(battle, 100, random).battle;
	expect(done(battle)).toBe(true);
	return battle;
}

describe('what is drawn', () => {
	it('gives naturals, sharps and flats a ship each, on the way round again too', () => {
		expect(targets('B', 'A#', 'Bb', 'Cb').map((target) => target.silhouette)).toEqual([0, 1, 2, 2]);
		let battle = startWave('waves', targets('Bb'), three, 2000);
		battle = until(battle, (b) => b.ships[0]?.landings === 1);
		expect(battle.ships[0].silhouette).toBe(2);
	});

	it('tells the home chord from the steps between', () => {
		expect(degreesOf('Eb').map((entry) => degreeTarget(entry).silhouette)).toEqual([
			0, 1, 0, 1, 0, 1, 2
		]);
	});

	it('takes the nearest shield still standing', () => {
		expect(shieldUnder(0.1, [])).toBe(0);
		expect(shieldUnder(0.1, [0])).toBe(1);
		expect(shieldUnder(0.9, [0, 2])).toBe(1);
		expect(shieldUnder(0.5, [0, 1, 2])).toBeUndefined();
	});
});

describe('a wave', () => {
	it('keeps to its number at once and never sends two that one note would shoot', () => {
		let battle = startWave('waves', targets('A#', 'Bb', 'C', 'D', 'E', 'F'), three, 8000);
		for (let i = 0; i < 400; i++) {
			battle = step(battle, 50, random).battle;
			expect(battle.ships.length).toBeLessThanOrEqual(3);
			expect(new Set(battle.ships.map((ship) => ship.pc)).size).toBe(battle.ships.length);
		}
	});

	it('loses the lowest match to a note, worth the height it had left', () => {
		let battle = until(
			startWave('waves', targets('C', 'D'), three, 8000),
			(b) => b.ships.length === 2
		);
		const low = lowest(battle.ships)!;
		expect(low.name).toBe('C');
		const { shot, worth, battle: after } = fire(battle, 0);
		expect(shot?.id).toBe(low.id);
		expect(worth).toBe(Math.round(100 * (1 - low.y)));
		expect(after.score).toBe(worth);
		battle = after;
		expect(battle.ships.map((ship) => ship.name)).toEqual(['D']);
	});

	it('takes nothing for a note nobody asked for', () => {
		const battle = until(startWave('endless', targets('C'), three, 8000), (b) => !!b.ships.length);
		expect(fire(battle, 6).battle).toBe(battle);
	});

	it('sends a landed ship round again, slower and over its own key', () => {
		let landed = 0;
		let battle = startWave('waves', targets('C'), three, 2000);
		for (let i = 0; i < 25; i++) {
			const next = step(battle, 100, random);
			landed += next.landed.length;
			battle = next.battle;
		}
		expect(landed).toBe(1);
		expect(battle.ships[0]).toMatchObject({ name: 'C', landings: 1, x: null });
		expect(battle.shields).toBe(3);
		const before = battle.ships[0].y;
		expect(step(battle, 100, random).battle.ships[0].y - before).toBeCloseTo(100 / 2800);
		expect(isCleared(fire(battle, 0).battle)).toBe(true);
	});

	it('never brings a ship down over its key before it has landed', () => {
		for (const rung of RUNGS) {
			let battle = startWave('waves', targets('C', 'D', 'E', 'F', 'G', 'A'), rung, 2000);
			for (let i = 0; i < 200; i++) {
				battle = step(battle, 50, random).battle;
				expect(battle.ships.every((ship) => (ship.x === null) === ship.landings > 0)).toBe(true);
			}
		}
	});

	it('ends an endless battle on the third landing', () => {
		let battle = startWave('endless', targets('C', 'D', 'E', 'F'), three, 1000);
		battle = until(battle, isLost);
		expect(battle.shields).toBe(0);
	});

	it('moves a row a note when it is still, and not at all with time', () => {
		let battle = step(startWave('waves', targets('C'), three, 1000), 0, random, true).battle;
		battle = step(battle, 60_000, random, true).battle;
		expect(battle.ships[0]).toMatchObject({ y: 0, waited: 60_000 });
		let landings = 0;
		for (let i = 0; i < ROWS; i++) {
			const next = shift(battle);
			landings += next.landed.length;
			battle = next.battle;
		}
		expect(landings).toBe(1);
	});
});

describe('how hard', () => {
	it('adds a ship or some speed from rung to rung, never both', () => {
		RUNGS.slice(1).forEach((rung, i) => {
			const before = RUNGS[i];
			expect(rung.atOnce - before.atOnce).toBe(rung.faster ? 0 : 1);
		});
	});

	it('goes up for nearly all, down for too many landed, and otherwise stays', () => {
		const at = { rung: 2, fallMs: 8000 };
		expect(nextPace(at, 1, 500)).toEqual({ rung: 3, fallMs: 8000 });
		expect(nextPace(at, 0.83, 500)).toEqual(at);
		expect(nextPace(at, 0.5, 500).rung).toBe(1);
		expect(nextPace(at, 0.5, 500).fallMs).toBeGreaterThan(8000);
		expect(nextPace({ rung: RUNGS.length - 1, fallMs: 8000 }, 1, 500).rung).toBe(RUNGS.length - 1);
	});

	it('speeds up only as far as the answers in the wave, and a fifth at most', () => {
		const at = { rung: 1, fallMs: 10_000 };
		expect(nextPace(at, 1, 4000).fallMs).toBe(10_000);
		expect(nextPace(at, 1, 2250).fallMs).toBe(9000);
		expect(nextPace(at, 1, 600).fallMs).toBe(8000);
		expect(nextPace(at, 1, null).fallMs).toBe(10_000);
		const top = { rung: RUNGS.length - 1, fallMs: 5000 };
		expect(nextPace(top, 1, 600)).toEqual({ ...top, fallMs: 4000 });
		expect(nextPace({ ...top, fallMs: 3100 }, 1, 600).fallMs).toBe(3000);
	});

	it('starts from what the player already does', () => {
		expect(firstFallMs(null)).toBe(12_000);
		expect(firstFallMs(2000)).toBe(10_000);
		expect(firstRung([0, 1, 1])).toBe(0);
		expect(firstRung([5, 5, 4])).toBe(3);
	});

	it('starts slowly whatever an old answer time says', () => {
		expect(firstFallMs(400)).toBe(8000);
	});
});

describe('in the key', () => {
	const solid = (key: string, strength = 3): FactRow[] =>
		[1, 2, 3, 4, 5, 6, 7].map((n) => ({
			fact: degreeFact(key, n),
			sense: 'see',
			state: 'met',
			strength,
			at: n
		}));

	it('spells the fourth of E♭ as A♭', () => {
		const four = degreeTarget(degreesOf('Eb')[3]);
		expect(four).toMatchObject({ label: '4', sub: 'in E♭', name: 'A♭', pc: 8 });
		expect(degreesOf('Gb')[3].name).toBe('C♭');
	});

	it('opens with C, then a key at a time, or any key solid on the circle', () => {
		const names = (rows: FactRow[], circle = empty) => openKeys(rows, circle).map((k) => k.name);
		expect(names([])).toEqual(['C']);
		expect(names(solid('C'))).toEqual(['C', 'G']);
		expect(names(solid('C', 2))).toEqual(['C']);
		expect(names([], { ...empty, strength: { 'E♭': 3, D: 2 } })).toEqual(['C', 'E♭']);
	});

	it('has all seven degrees in play from the first', () => {
		expect(Object.keys(degreeProgress([], 'C').strength)).toHaveLength(7);
		expect(degreeProgress([], 'C').waiting).toEqual([]);
	});
});
