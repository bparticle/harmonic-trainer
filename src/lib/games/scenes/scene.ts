import { formatPitch, pitchClass } from '$lib/music/note';
import { STOPS } from '$lib/recipes/line';
import { isPractised, type LineRecord } from '$lib/recipes/round';
import { mod12 } from '$lib/wheel/geometry';
import { inPlay, strengthOf, type MajorKey } from '../fifths';
import { COUNT, FROM, leaps, MIDDLE } from '../leapfrog';
import { LEAPS, type Leap } from '../leaps';
import { notes } from '../finder';
import { silhouetteOf, type Silhouette } from '../invaders';
import { MAX_STRENGTH, SOLID, type Progress } from '../mastery';
import { NOTES, type GameNote } from '../notes';
import { pixels } from './pixels';

/*
 * What the drawings on the Games page show.
 *
 * Each game is drawn as itself, and every drawing is the player's own record: a
 * ring as full as a note is strong, a ship for each key, a stop filled in once
 * it has been ridden. Nothing in them is there to fill space, so nothing in
 * them can be out of date.
 *
 * All five share a frame of 320 by 180, because an octave of the app's own
 * keyboard is 320 wide.
 */
export const FRAME = { width: 320, height: 180 };

/** The one to draw being found: the next to be shown, or else the weakest. */
function spotlight<T>(items: T[], waiting: (item: T) => boolean, strength: (item: T) => number): T {
	return (
		items.find(waiting) ??
		items.reduce((weak, item) => (strength(item) < strength(weak) ? item : weak))
	);
}

export const noteInSight = (sight: Progress): GameNote =>
	spotlight(
		notes.inPlay(sight),
		(note) => sight.waiting.includes(note.id),
		(note) => notes.strengthOf(sight, note)
	);

/** The newest note known well enough to be shot, so the two note games differ. */
export function shipInSight(sight: Progress): GameNote {
	const known = notes.inPlay(sight);
	return known.filter((note) => notes.strengthOf(sight, note) >= SOLID).at(-1) ?? known.at(-1)!;
}

export const keyInSight = (circle: Progress): MajorKey =>
	spotlight(
		inPlay(circle),
		(key) => circle.waiting.includes(key.name),
		(key) => strengthOf(circle, key)
	);

export type KeyRecord = {
	/** 0–1, over every name of this key that is in play. */
	fill: number;
	look: 'none' | 'waiting' | 'met';
	solid: boolean;
};

/** How well each of the twelve keys can be named, C first. */
export function keyboardRecord(sight: Progress): KeyRecord[] {
	const met = notes.met(sight);
	return Array.from({ length: 12 }, (_, pc) => {
		const here = notes.inPlay(sight).filter((note) => mod12(note.pc) === pc);
		const shown = here.filter((note) => met.includes(note));
		const strengths = shown.map((note) => notes.strengthOf(sight, note));
		return {
			fill: here.length
				? strengths.reduce((sum, strength) => sum + strength, 0) / (MAX_STRENGTH * here.length)
				: 0,
			look: shown.length ? 'met' : here.length ? 'waiting' : 'none',
			solid: strengths.some((strength) => strength >= SOLID)
		};
	});
}

/** The leap to draw being made: the next to be shown, or else the weakest. */
export const leapInSight = (distances: Progress): Leap =>
	spotlight(
		LEAPS.filter((leap) => leap.id in distances.strength),
		(leap) => distances.waiting.includes(leap.id),
		(leap) => leaps.strengthOf(distances, leap)
	);

/**
 * How well each leap is known, as a keyboard: every key but the middle C is
 * exactly one leap away from it, up on the right and down on the left.
 */
export function leapRecord(distances: Progress): KeyRecord[] {
	return Array.from({ length: COUNT }, (_, i) => {
		const leap = LEAPS.find((entry) => entry.by === FROM + i - MIDDLE);
		if (!leap || !(leap.id in distances.strength)) return { fill: 0, look: 'none', solid: false };
		const strength = leaps.strengthOf(distances, leap);
		return {
			fill: strength / MAX_STRENGTH,
			look: distances.waiting.includes(leap.id) ? 'waiting' : 'met',
			solid: strength >= SOLID
		};
	});
}

export type FleetShip = {
	pc: number;
	silhouette: Silhouette;
	look: 'absent' | 'met' | 'solid';
	/** Written under it, where there is room to. */
	label?: string;
};

/**
 * Twelve ships for the twelve keys, C first. A bright one is a note known cold, a
 * dim one has been met, and a shadow has not joined yet. Each has the shape it
 * comes down in.
 */
export function fleetOf(sight: Progress): FleetShip[] {
	const met = notes.met(sight);
	return keyboardRecord(sight).map((entry, pc) => {
		const name = met.find((note) => note.pc === pc) ?? NOTES.find((note) => note.pc === pc)!;
		return {
			pc,
			silhouette: silhouetteOf(name),
			look: entry.look !== 'met' ? 'absent' : entry.solid ? 'solid' : 'met',
			label: entry.look === 'met' ? name.name : undefined
		};
	});
}

export type StopRecordView = { id: string; look: 'ahead' | 'next' | 'played' | 'clean' };

/** Every stop on the recipe line, and the shape the next one is about. */
export function lineView(record: LineRecord) {
	const next = STOPS.find((stop) => record[stop.id].rounds === 0);
	const stops: StopRecordView[] = STOPS.map((stop) => ({
		id: stop.id,
		look: isPractised(record[stop.id])
			? 'clean'
			: record[stop.id].rounds > 0
				? 'played'
				: stop === next
					? 'next'
					: 'ahead'
	}));
	// The circle stops have no shape on a keyboard. The last chord stands in.
	const shapes = STOPS.flatMap((stop) =>
		stop.emblem.kind === 'shape' ? [{ stop, tones: stop.emblem.tones }] : []
	);
	const shape = shapes.find(({ stop }) => stop === next) ?? shapes[shapes.length - 1];
	return {
		stops,
		tones: shape.tones.map((tone) => ({
			offset: tone.offset,
			pc: pitchClass(tone.note),
			name: formatPitch(tone.note, true)
		}))
	};
}

/** Three ships of the same size, so a fleet has ranks without needing a colour. */
export const SILHOUETTES = [
	[
		'  #     #  ',
		'   #   #   ',
		'  #######  ',
		' ## ### ## ',
		'###########',
		'# ####### #',
		'# #     # #',
		'   ## ##   '
	],
	[
		'    ###    ',
		'  #######  ',
		' ######### ',
		' ##  #  ## ',
		' ######### ',
		'   #   #   ',
		'  # ### #  ',
		' #       # '
	],
	[
		'     #     ',
		'    ###    ',
		'   #####   ',
		'  ## # ##  ',
		'  #######  ',
		'    # #    ',
		'   # # #   ',
		'  # # # #  '
	]
].map(pixels);

export const BUNKER = pixels([
	'  ##########  ',
	' ############ ',
	'##############',
	'##############',
	'####      ####',
	'###        ###'
]);
/** What is left of one. Drawn on the same grid, so it lies where it stood. */
export const RUBBLE = pixels([
	'              ',
	'              ',
	'              ',
	'              ',
	' #     #   #  ',
	'###   ### ####'
]);
export const CANNON = pixels([
	'     #     ',
	'    ###    ',
	' ######### ',
	'###########',
	'###########'
]);

/** Squares thrown outwards from a ship that was hit, in units of the drawing. */
export const DEBRIS = Array.from({ length: 8 }, (_, i) => ({
	dx: Math.round(26 * Math.cos((i * Math.PI) / 4)),
	dy: Math.round(20 * Math.sin((i * Math.PI) / 4))
}));
