import { describe, expect, it } from 'vitest';
import { artistKey, initials, shelveByArtist } from './artists';

const song = (name: string, artist?: string, category = 'mine', ready = false) => ({
	name,
	artist,
	category,
	ready
});

describe('shelving by artist', () => {
	it('puts spellings of one act on one shelf, under the commonest one', () => {
		const shelves = shelveByArtist([
			song('Waterloo', 'Abba'),
			song('SOS', 'ABBA', 'mine', true),
			song('Fernando', 'ABBA'),
			song('Cecilia', 'Simon And Garfunkel'),
			song('America', 'Simon & Garfunkel')
		]);
		expect(shelves.map((s) => [s.name, s.songs.length, s.ready])).toEqual([
			['ABBA', 3, 1],
			['Simon & Garfunkel', 2, 0]
		]);
		expect(shelves[0].songs.map((s) => s.name)).toEqual(['Fernando', 'SOS', 'Waterloo']);
		expect(artistKey('Antônio-Carlos Jobim')).toBe(artistKey('Antonio Carlos Jobim'));
		expect(artistKey('The Beatles')).toBe(artistKey('Beatles'));
	});

	it('files "The" under the next word, and keeps non-people at the end', () => {
		const shelves = shelveByArtist([
			song('Blues', undefined, 'form'),
			song('Untitled', ''),
			song('Scarborough Fair', 'Traditional', 'traditional'),
			song('Yesterday', 'The Beatles'),
			song('Crazy', 'Willie Nelson'),
			song('Respect', 'Aretha Franklin')
		]);
		expect(shelves.map((s) => [s.name, s.kind, s.letter])).toEqual([
			['Aretha Franklin', 'artist', 'A'],
			['The Beatles', 'artist', 'B'],
			['Willie Nelson', 'artist', 'W'],
			['Traditional', 'traditional', 'T'],
			['Practice patterns', 'patterns', 'P'],
			['Artist not set', 'unknown', 'A']
		]);
	});

	it('makes initials that stand for a name', () => {
		expect(initials('The Beatles')).toBe('B');
		expect(initials('Simon & Garfunkel')).toBe('SG');
		expect(initials('James F. Hanley / Ballard MacDonald')).toBe('JM');
		expect(initials('(none)')).toBe('(');
	});
});
