import { degree, key as makeKey } from '$lib/music/key';
import { formatPitch, parseNote, pitchClass } from '$lib/music/note';
import { STAGES } from '$lib/curriculum/ladder';
import { degreeFact, KEY_NAMES, noteFact, plain, progressFrom, type FactRow } from './record';
import { course, pickWeighted, SOLID, type Progress } from './mastery';
import { KEYS, type MajorKey } from './fifths';
import { NOTES, type GameNote } from './notes';

/**
 * Note Invaders, without a screen: what comes down, how fast, and what a played
 * note does to it.
 *
 * A battle only moves when `step` is called with some time, or `shift` with some
 * rows, so the same rules run at sixty frames a second, one row at a time for
 * anybody who has asked for less motion, or in a test.
 *
 * A wrong note costs nothing. Playing something nobody asked for is how a
 * keyboard is explored, and taking a shield for it would teach people to stop.
 */

export type Target = {
	/** The fact it moves. */
	fact: string;
	label: string;
	/** What the label alone leaves out: the key a degree belongs to. */
	sub?: string;
	/** The name of the note that shoots it. */
	name: string;
	pc: number;
	silhouette: Silhouette;
};

/**
 * Which of the three ships it is. A shape says something its label says too, so
 * it can be learned from but never has to be: a natural, a sharp or a flat; or,
 * among the numbers of a key, the home chord (1, 3, 5), the steps between
 * (2, 4, 6) and the 7 that leans on home.
 */
export type Silhouette = 0 | 1 | 2;
export const silhouetteOf = (note: GameNote): Silhouette =>
	note.side === 0 ? 0 : note.side === 1 ? 1 : 2;

export type Ship = Target & {
	id: number;
	/** 0 at the top, 1 on the keyboard. */
	y: number;
	/** 0–1 across, or null for one that has landed before and comes down over its own key. */
	x: number | null;
	/** How long it has been the lowest, which is how long it has been the question. */
	waited: number;
	landings: number;
};

/** `faster` is a rung that brings the same ships down quicker, as far as has been earned. */
export type Rung = { atOnce: number; faster: boolean };

/**
 * One thing harder at a time: another ship, or the same ones faster.
 *
 * The first rungs used to bring every ship down over its own key. That is an
 * exercise in following a ship with a finger: nobody had to know a note to do
 * it, and the speed it earned was then asked of them where they did.
 */
export const RUNGS: readonly Rung[] = [
	{ atOnce: 1, faster: false },
	{ atOnce: 2, faster: false },
	{ atOnce: 2, faster: true },
	{ atOnce: 3, faster: false },
	{ atOnce: 3, faster: true },
	{ atOnce: 4, faster: false }
];

export type Mode = 'waves' | 'endless';
export type Fleet = 'notes' | 'degrees';
export const WAVES = 4;
export const SHIPS = 6;
export const SHIELDS = 3;
/** Rows a ship comes down in when it moves a row at a time. */
export const ROWS = 6;
const LANES = 6;

export type Battle = {
	mode: Mode;
	ships: Ship[];
	/** Still to come this wave. A ship that lands goes to the back. */
	coming: Array<Target & { landings: number }>;
	atOnce: number;
	fallMs: number;
	sinceSpawn: number;
	nextId: number;
	shields: number;
	score: number;
};

export function startWave(
	mode: Mode,
	targets: readonly Target[],
	rung: Rung,
	fallMs: number,
	kept: { shields: number; score: number; nextId: number } = {
		shields: SHIELDS,
		score: 0,
		nextId: 1
	}
): Battle {
	return {
		mode,
		ships: [],
		coming: targets.map((target) => ({ ...target, landings: 0 })),
		atOnce: rung.atOnce,
		fallMs,
		sinceSpawn: Infinity,
		nextId: kept.nextId,
		shields: kept.shields,
		score: kept.score
	};
}

/** Where the shields stand, across the sky: one over each third of the keyboard. */
export const SHIELD_AT = [1 / 6, 1 / 2, 5 / 6];

/** The shield a landing takes: the nearest of those still standing. */
export function shieldUnder(across: number, gone: readonly number[]): number | undefined {
	const standing = SHIELD_AT.map((_, i) => i).filter((i) => !gone.includes(i));
	const far = (i: number) => Math.abs(SHIELD_AT[i] - across);
	return standing.sort((a, b) => far(a) - far(b))[0];
}

export const isLost = (battle: Battle) => battle.mode === 'endless' && battle.shields <= 0;
export const isCleared = (battle: Battle) => !battle.ships.length && !battle.coming.length;

/** The question: the ship nearest the keyboard. */
export function lowest(ships: readonly Ship[]): Ship | undefined {
	return ships.reduce<Ship | undefined>(
		(low, ship) => (!low || ship.y > low.y ? ship : low),
		undefined
	);
}

/** A ship that has landed before comes down slower, and over its own key. */
const speedOf = (battle: Battle, ship: Ship) => 1 / (battle.fallMs * 1.4 ** ship.landings);

function spawn(battle: Battle, random: () => number): Battle {
	if (battle.ships.length >= battle.atOnce || !battle.coming.length) return battle;
	const gap = battle.fallMs / (battle.atOnce + 0.5);
	if (battle.ships.length > 0 && battle.sinceSpawn < gap) return battle;
	// Two ships one note could shoot would make it a guess which of them goes.
	const flying = new Set(battle.ships.map((ship) => ship.pc));
	const index = battle.coming.findIndex((target) => !flying.has(target.pc));
	if (index === -1) return battle;
	const target = battle.coming[index];
	const taken = new Set(battle.ships.map((ship) => ship.x));
	const lanes = Array.from({ length: LANES }, (_, i) => (i + 0.5) / LANES);
	const free = lanes.filter((lane) => !taken.has(lane));
	// Only one that has landed: by then the answer has been shown.
	const over = target.landings > 0;
	return {
		...battle,
		coming: battle.coming.filter((_, i) => i !== index),
		ships: [
			...battle.ships,
			{
				...target,
				id: battle.nextId,
				y: 0,
				x: over ? null : free[Math.floor(random() * free.length)],
				waited: 0
			}
		],
		nextId: battle.nextId + 1,
		sinceSpawn: 0
	};
}

function land(battle: Battle): { battle: Battle; landed: Ship[] } {
	const landed = battle.ships.filter((ship) => ship.y >= 1);
	if (!landed.length) return { battle, landed };
	const endless = battle.mode === 'endless';
	return {
		landed,
		battle: {
			...battle,
			ships: battle.ships.filter((ship) => ship.y < 1),
			// In waves nothing is lost: it goes round again until it is played.
			coming: endless
				? battle.coming
				: [
						...battle.coming,
						...landed.map(({ fact, label, sub, name, pc, silhouette, landings }) => ({
							fact,
							label,
							sub,
							name,
							pc,
							silhouette,
							landings: landings + 1
						}))
					],
			shields: endless ? Math.max(0, battle.shields - landed.length) : battle.shields
		}
	};
}

/** Let time pass. With `still`, ships wait where they are and only the clock runs. */
export function step(
	battle: Battle,
	ms: number,
	random: () => number,
	still = false
): { battle: Battle; landed: Ship[] } {
	const low = lowest(battle.ships)?.id;
	const moved: Battle = {
		...battle,
		sinceSpawn: battle.sinceSpawn + ms,
		ships: battle.ships.map((ship) => ({
			...ship,
			y: still ? ship.y : ship.y + ms * speedOf(battle, ship),
			waited: ship.waited + (ship.id === low ? ms : 0)
		}))
	};
	const after = land(moved);
	return { ...after, battle: spawn(after.battle, random) };
}

/** A row at a time: every ship moves down one, for each note played. */
export function shift(battle: Battle): { battle: Battle; landed: Ship[] } {
	return land({
		...battle,
		ships: battle.ships.map((ship) => ({ ...ship, y: ship.y + 1 / ROWS + 1e-9 }))
	});
}

/** Play a note. The lowest ship it matches goes, worth the height it had left. */
export function fire(battle: Battle, pc: number): { battle: Battle; shot?: Ship; worth: number } {
	const shot = lowest(battle.ships.filter((ship) => ship.pc === pc));
	if (!shot) return { battle, worth: 0 };
	const worth = Math.max(10, Math.round(100 * (1 - shot.y)));
	return {
		shot,
		worth,
		battle: {
			...battle,
			ships: battle.ships.filter((ship) => ship.id !== shot.id),
			score: battle.score + worth
		}
	};
}

// ---------------------------------------------------------------------------
// How hard
// ---------------------------------------------------------------------------

/**
 * The first wave is slow for everybody: five of your own answers, and never less
 * than eight seconds. The answer time it goes by may be from another day, or from
 * when ships gave their notes away, and a wave is a short time to put it right in.
 */
export const firstFallMs = (medianMs: number | null) =>
	Math.min(14_000, Math.max(8000, medianMs === null ? 12_000 : medianMs * 5));

export function firstRung(strengths: readonly number[]): number {
	if (!strengths.length) return 0;
	const mean = strengths.reduce((sum, value) => sum + value, 0) / strengths.length;
	return mean < 2 ? 0 : mean < SOLID ? 1 : mean < 4 ? 2 : 3;
}

/**
 * After a wave: one rung up for nearly all of them, one down for too many landed.
 *
 * A rung that is faster goes only towards four of the answers this wave was given
 * in, and never by more than a fifth. So does every good wave past the last rung.
 */
export function nextPace(
	at: { rung: number; fallMs: number },
	share: number,
	medianMs: number | null
): { rung: number; fallMs: number } {
	if (share > 0.9) {
		const rung = Math.min(RUNGS.length - 1, at.rung + 1);
		if (medianMs === null || !(RUNGS[rung].faster || rung === at.rung)) return { ...at, rung };
		const earned = Math.max(3000, at.fallMs * 0.8, medianMs * 4);
		return { rung, fallMs: Math.min(at.fallMs, earned) };
	}
	if (share < 0.75) {
		return { rung: Math.max(0, at.rung - 1), fallMs: Math.min(16_000, at.fallMs * 1.15) };
	}
	return at;
}

/** A scale that has only just been read out: one at a time, and time to count up to it. */
export const NEW_SCALE = { rung: 0, fallMs: 12_000 };

// ---------------------------------------------------------------------------
// Fleets
// ---------------------------------------------------------------------------

export const noteTarget = (note: GameNote): Target => ({
	fact: noteFact(note.id),
	label: note.name,
	name: note.name,
	pc: note.pc,
	silhouette: silhouetteOf(note)
});

export type Degree = {
	id: string;
	key: string;
	keyName: string;
	n: number;
	name: string;
	pc: number;
};

const DEGREES: Record<string, Degree[]> = Object.fromEntries(
	STAGES.map(({ key }) => [
		key,
		[1, 2, 3, 4, 5, 6, 7].map((n) => {
			const note = degree(makeKey(key), n);
			return {
				id: `${key}:${n}`,
				key,
				keyName: formatPitch(parseNote(key), true),
				n,
				name: formatPitch(note, true),
				pc: pitchClass(note)
			};
		})
	])
);

export const degreesOf = (key: string): Degree[] => DEGREES[key];
export const DEGREE_NAMES = {
	id: (entry: Degree) => entry.id,
	fact: (entry: Degree) => degreeFact(entry.key, entry.n)
};
export const degreeCourse = (key: string) => course(degreesOf(key), DEGREE_NAMES.id, 7);

export const degreeTarget = (entry: Degree): Target => ({
	fact: DEGREE_NAMES.fact(entry),
	label: String(entry.n),
	sub: `in ${entry.keyName}`,
	name: entry.name,
	pc: entry.pc,
	silhouette: entry.n === 7 ? 2 : entry.n % 2 ? 0 : 1
});

/** All seven at once: a scale is one thing, and four of its notes are not a key. */
export function degreeProgress(rows: readonly FactRow[], key: string): Progress {
	const fresh = degreeCourse(key).fresh;
	return { ...progressFrom(rows, degreesOf(key), DEGREE_NAMES, fresh), waiting: [] };
}

/**
 * The keys a fleet may come in.
 *
 * C, then each key after one whose seven degrees are solid, in the order Fifths
 * brings them in. A key already solid on the circle is open whatever the rest
 * are: somebody who knows that E♭ has three flats is ready to use it.
 */
export function openKeys(rows: readonly FactRow[], circle: Progress): MajorKey[] {
	const ladder = KEYS.filter((key) => plain(key.name) in DEGREES);
	return ladder.filter((key, i) => {
		if (i === 0 || (circle.strength[key.name] ?? 0) >= SOLID) return true;
		return isKnown(rows, plain(ladder[i - 1].name));
	});
}

function isKnown(rows: readonly FactRow[], key: string): boolean {
	const progress = degreeProgress(rows, key);
	return degreesOf(key).every((entry) => (progress.strength[entry.id] ?? 0) >= SOLID);
}

export function pickKey(
	rows: readonly FactRow[],
	open: readonly MajorKey[],
	previous: string | null,
	random: () => number
): string {
	const names = open.map((key) => plain(key.name));
	const pool = names.length > 1 ? names.filter((name) => name !== previous) : names;
	return pickWeighted(
		pool,
		(name) => {
			const strengths = Object.values(degreeProgress(rows, name).strength);
			return strengths.reduce((sum, value) => sum + value, 0) / 7;
		},
		random
	);
}

/** The circle's own progress, for deciding which keys are open. */
export const circleFrom = (rows: readonly FactRow[]): Progress =>
	progressFrom(rows, KEYS, KEY_NAMES, () => ({ strength: {}, waiting: [], bestStreak: 0 }));

/** Enough different keys for a fleet: with two, every ship is a coin toss. */
export const enoughNotes = (met: readonly GameNote[]) =>
	new Set(met.map((note) => note.pc)).size >= 3;

export const WHITE_KEYS = NOTES.filter((note) => note.side === 0).length;
