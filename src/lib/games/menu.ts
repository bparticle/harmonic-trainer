import { seeded } from '$lib/recipes/line';
import type { LineRecord } from '$lib/recipes/round';
import { STOPS } from '$lib/recipes/line';
import { freshProgress, KEYS, nextKey, readyForNext } from './fifths';
import { notes } from './finder';
import { enoughNotes, WHITE_KEYS } from './invaders';
import { leaps } from './leapfrog';
import { inWords, LEAPS } from './leaps';
import { SOLID, type Progress } from './mastery';
import { NOTES } from './notes';
import {
	KEY_NAMES,
	LEAP_NAMES,
	NOTE_NAMES,
	progressFrom,
	type FactRow,
	type GameId,
	type GameSummary
} from './record';

/** What the Games page says: one round to play next and why, and how each game stands. */

export type Suggestion = { href: string; game: string; why: string };

const solidIn = (progress: Progress) =>
	Object.values(progress.strength).filter((strength) => strength >= SOLID).length;

const listOf = (names: string[]) =>
	names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export function standing(rows: readonly FactRow[]) {
	const sight = progressFrom(rows, NOTES, NOTE_NAMES, notes.fresh);
	const circle = progressFrom(rows, KEYS, KEY_NAMES, freshProgress);
	const distances = progressFrom(rows, LEAPS, LEAP_NAMES, leaps.fresh);
	const has = (kind: string) =>
		rows.some((row) => row.sense === 'see' && row.fact.startsWith(kind) && row.state !== 'out');
	return {
		sight,
		circle,
		distances,
		notesSolid: solidIn(sight),
		keysSolid: solidIn(circle),
		leapsSolid: solidIn(distances),
		hasNotes: has('note:'),
		hasKeys: has('key:'),
		hasLeaps: has('leap:')
	};
}

/**
 * One round, and the reason for it.
 *
 * Somebody with nothing saved is offered Key Finder, the only game that assumes
 * nothing. After that it is whatever was played last, unless something has just
 * been earned that is worth pointing at.
 */
export function suggest(
	rows: readonly FactRow[],
	summaries: Record<GameId, GameSummary>
): Suggestion {
	const at = standing(rows);
	const { sight, circle, notesSolid, keysSolid, hasNotes, hasKeys } = at;
	const met = notes.met(sight);

	if (!hasNotes && !hasKeys && !at.hasLeaps) {
		return {
			href: '/games/key-finder',
			game: 'Key Finder',
			why: 'Three notes to begin with, shown before they are asked. If you can already name every key, start with Fifths.'
		};
	}
	if (hasNotes && notesSolid >= WHITE_KEYS && summaries.invaders.rounds === 0) {
		return {
			href: '/games/invaders',
			game: 'Note Invaders',
			why: `${notesSolid} notes are solid. Now find them while they are coming down.`
		};
	}

	if (hasNotes && notesSolid >= WHITE_KEYS && summaries.leapfrog.rounds === 0) {
		return {
			href: '/games/leapfrog',
			game: 'Leapfrog',
			why: 'You know where the notes are. Now learn how far apart they are.'
		};
	}

	const latest = rows.reduce<FactRow | undefined>(
		(last, row) => (!last || row.at > last.at ? row : last),
		undefined
	);
	if (latest?.fact.startsWith('leap:')) {
		const { distances, leapsSolid } = at;
		const waiting = LEAPS.filter((leap) => distances.waiting.includes(leap.id));
		const weak = leaps
			.met(distances)
			.filter((leap) => leaps.strengthOf(distances, leap) < SOLID)
			.slice(0, 2);
		const named = (list: typeof waiting) => {
			const words = listOf(list.map(inWords));
			return words[0].toUpperCase() + words.slice(1);
		};
		return {
			href: '/games/leapfrog',
			game: 'Leapfrog',
			why: waiting.length
				? `${named(waiting)} ${waiting.length > 1 ? 'are' : 'is'} next to be shown.`
				: weak.length
					? `${named(weak)} could still be quicker.`
					: `${leapsSolid} of ${LEAPS.length} leaps solid.`
		};
	}
	if (latest?.fact.startsWith('key:') || !hasNotes) {
		const next = nextKey(circle);
		const waiting = KEYS.filter((key) => circle.waiting.includes(key.name));
		return {
			href: '/games/fifths',
			game: 'Fifths',
			why: waiting.length
				? `${listOf(waiting.map((key) => `${key.name} major`))} ${waiting.length > 1 ? 'are' : 'is'} next to be shown.`
				: next && !readyForNext(circle)
					? `${keysSolid} of ${KEYS.length} keys solid. ${next.name} major comes in when the ones you have are.`
					: `${keysSolid} of ${KEYS.length} keys solid.`
		};
	}
	if (latest?.fact.startsWith('degree:')) {
		return {
			href: '/games/invaders?fleet=degrees',
			game: 'Note Invaders',
			why: 'In the key: the notes come down as numbers, and you know which key they are in.'
		};
	}
	const waiting = NOTES.filter((note) => sight.waiting.includes(note.id));
	const weak = met.filter((note) => notes.strengthOf(sight, note) < SOLID);
	return {
		href: '/games/key-finder',
		game: 'Key Finder',
		why: waiting.length
			? `${listOf(waiting.map((note) => note.name))} ${waiting.length > 1 ? 'are' : 'is'} next to be shown.`
			: weak.length
				? `${listOf(weak.slice(0, 3).map((note) => note.name))} could still be quicker to find.`
				: `${notesSolid} of ${NOTES.length} note names solid.`
	};
}

const DAILY = [
	{ href: '/games/key-finder?mode=timed', title: 'Key Finder, 60 seconds', needsNotes: true },
	{ href: '/games/key-finder?mode=falling', title: 'Key Finder, falling names', needsNotes: true },
	{ href: '/games/invaders?mode=waves', title: 'Note Invaders, four waves', needsNotes: true },
	{ href: '/games/invaders?mode=endless', title: 'Note Invaders, endless', needsNotes: true },
	{ href: '/games/leapfrog?mode=trip', title: 'Leapfrog, a trip', needsNotes: true },
	{ href: '/games/key-finder?mode=round', title: 'Key Finder, a round', needsNotes: false },
	{ href: '/games/fifths?mode=round', title: 'Fifths, a round', needsNotes: false }
];

/** The same round all day, chosen by the date from the ones this player can start. */
export function roundOfTheDay(day: string, rows: readonly FactRow[]) {
	const ready = enoughNotes(notes.met(standing(rows).sight));
	const choices = DAILY.filter((entry) => ready || !entry.needsNotes);
	const pick = choices[Math.floor(seededBy(day)() * choices.length)];
	return { title: pick.title, href: `${pick.href}&day=${day}` };
}

/** A day's own dice, or ordinary ones without a day. */
export function seededBy(day: string | null): () => number {
	if (!day) return Math.random;
	return seeded([...day].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) | 0, 7));
}

export function recipeLine(record: LineRecord): string {
	const played = STOPS.filter((stop) => record[stop.id].rounds > 0).length;
	return played ? `${played} of ${STOPS.length} stops` : `${STOPS.length} stops`;
}
