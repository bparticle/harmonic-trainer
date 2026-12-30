import { formatPitch, parseNote, pitchClass, type Note } from '$lib/music/note';

/**
 * The twenty-one note names, in the order Key Finder brings them in.
 *
 * The white keys are found by the black ones, so the first four are the edges
 * of the two groups: C and E stand either side of the pair, F and B either side
 * of the three. D is between the pair, and G and A are what is left. Then each
 * black key as a sharp, then again as a flat, and last the four names that
 * belong to white keys and look as though they should not.
 */

export type GameNote = {
	/** As stored: `Bb`, `F#`. */
	id: string;
	/** As drawn: `B♭`. */
	name: string;
	pc: number;
	spelled: Note;
	/** Which way it is spelled: 1 sharp, -1 flat, 0 natural. */
	side: 1 | 0 | -1;
	/** E♯, B♯, F♭ and C♭: a white key under a black key's kind of name. */
	odd: boolean;
};

function note(id: string): GameNote {
	const spelled = parseNote(id);
	const pc = pitchClass(spelled);
	return {
		id,
		name: formatPitch(spelled, true),
		pc,
		spelled,
		side: Math.sign(spelled.alter) as 1 | 0 | -1,
		odd: spelled.alter !== 0 && [0, 2, 4, 5, 7, 9, 11].includes(pc)
	};
}

export const NOTES: readonly GameNote[] = [
	...['C', 'F', 'E', 'B', 'D', 'G', 'A'],
	...['F#', 'C#', 'G#', 'D#', 'A#'],
	...['Bb', 'Eb', 'Ab', 'Db', 'Gb'],
	...['E#', 'B#', 'Cb', 'Fb']
].map(note);

/** C, F and E: a landmark on each side of a gap, and enough to choose between. */
export const STARTING_NOTES = 3;

export const NATURALS = NOTES.filter((entry) => entry.side === 0);

/**
 * One name per key, for questions asked by ear. B♭ and A♯ are the same sound,
 * so hearing one and being told it was the other would be a question about
 * spelling with no way to know the answer.
 *
 * C, G and E first: home, the note most like it, and the one that makes it a
 * chord. The rest of the white keys sit between those.
 */
export const HEARD: readonly GameNote[] = [
	...['C', 'G', 'E', 'F', 'A', 'D', 'B'],
	...['F#', 'Bb', 'Eb', 'Ab', 'C#']
].map((id) => NOTES.find((entry) => entry.id === id)!);

export const noteById = (id: string): GameNote | undefined =>
	NOTES.find((entry) => entry.id === id);

/** What a key is called on its own: the usual name, or the side asked for. */
export function nameOfKey(pc: number, side: 1 | 0 | -1 = 0): string {
	const names = NOTES.filter((entry) => entry.pc === pc && !entry.odd);
	return (names.find((entry) => entry.side === side) ?? usual(pc) ?? names[0]).name;
}

const usual = (pc: number) => HEARD.find((entry) => entry.pc === pc);
