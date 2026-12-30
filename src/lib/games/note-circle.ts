import { circleOfFifthsIndex } from '$lib/music/key';
import { mod12, pitchClassOfCof } from '$lib/wheel/geometry';
import type { Face, StationView } from './CircleBoard.svelte';
import { notes } from './finder';
import { MAX_STRENGTH, type Progress } from './mastery';
import { NOTES } from './notes';

/** The note names on the circle, for the two games that are about notes. */

export const positionOf = (pc: number) => circleOfFifthsIndex(mod12(pc));

/** Both everyday names of the note that lives here. */
export const facesAt = (position: number): Face[] =>
	NOTES.filter((note) => !note.odd && note.pc === pitchClassOfCof(position)).map(({ name }) => ({
		name
	}));

/** The record: each station filled by how well the names on it are known. */
export function noteStations(sight: Progress): StationView[] {
	const next = notes.next(sight);
	return Array.from({ length: 12 }, (_, position) => {
		const here = notes.inPlay(sight).filter((note) => positionOf(note.pc) === position);
		const total = here.reduce((sum, note) => sum + notes.strengthOf(sight, note), 0);
		return {
			labels: here.slice(0, 2).map(({ name }) => ({ name })),
			fill: here.length ? total / (MAX_STRENGTH * here.length) : undefined,
			waiting: here.length > 0 && here.every((note) => sight.waiting.includes(note.id)),
			locked: here.length === 0,
			next: here.length === 0 && !!next && positionOf(next.pc) === position,
			detail:
				here
					.map(
						(note) => `${note.name} strength ${notes.strengthOf(sight, note)} of ${MAX_STRENGTH}`
					)
					.join(', ') || undefined
		};
	});
}
