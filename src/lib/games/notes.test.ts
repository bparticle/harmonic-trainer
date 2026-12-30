import { describe, expect, it } from 'vitest';
import { HEARD, nameOfKey, NOTES } from './notes';

describe('note names', () => {
	it('are twenty-one, white keys first and the odd ones last', () => {
		expect(NOTES).toHaveLength(21);
		expect(NOTES.slice(0, 7).every((note) => note.side === 0)).toBe(true);
		expect(NOTES.slice(-4).map((note) => note.name)).toEqual(['E♯', 'B♯', 'C♭', 'F♭']);
		expect(NOTES.slice(-4).map((note) => note.pc)).toEqual([5, 0, 11, 4]);
	});

	it('are heard once per key', () => {
		expect(HEARD.map((note) => note.pc).sort((a, b) => a - b)).toEqual(
			Array.from({ length: 12 }, (_, pc) => pc)
		);
	});

	it('name a key on the side asked for, and never by an odd name', () => {
		expect(nameOfKey(10)).toBe('B♭');
		expect(nameOfKey(10, 1)).toBe('A♯');
		expect(nameOfKey(6, -1)).toBe('G♭');
		expect(nameOfKey(5, 1)).toBe('F');
	});
});
