import { describe, expect, it } from 'vitest';
import { roundOfTheDay, seededBy, suggest } from './menu';
import { NOTES } from './notes';
import { emptySummary, keyFact, leapFact, noteFact, type FactRow } from './record';

const summaries = () => ({
	fifths: emptySummary(),
	'key-finder': emptySummary(),
	invaders: emptySummary(),
	leapfrog: emptySummary()
});
const row = (fact: string, strength: number, at = 1): FactRow => ({
	fact,
	sense: 'see',
	state: 'met',
	strength,
	at
});
const naturals = NOTES.slice(0, 7).map((note) => row(noteFact(note.id), 3));

describe('the Games page', () => {
	it('offers Key Finder to somebody with nothing saved', () => {
		expect(suggest([], summaries()).game).toBe('Key Finder');
	});

	it('does not send a Fifths player back to the note names', () => {
		const rows = ['C', 'G', 'F'].map((name) => row(keyFact(name), 4));
		const next = suggest(rows, summaries());
		expect(next.game).toBe('Fifths');
		expect(next.why).toContain('3 of 15 keys solid');
	});

	it('points at Note Invaders and then Leapfrog once, when the white keys are solid', () => {
		expect(suggest(naturals, summaries()).game).toBe('Note Invaders');
		const once = { ...emptySummary(), rounds: 1 };
		expect(suggest(naturals, { ...summaries(), invaders: once }).game).toBe('Leapfrog');
		const played = { ...summaries(), invaders: once, leapfrog: once };
		expect(suggest(naturals, played).game).toBe('Key Finder');
		expect(suggest([...naturals, row(keyFact('C'), 2, 9)], played).game).toBe('Fifths');
	});

	it('carries on with Leapfrog, and says what is next in words', () => {
		const shown = [row(leapFact('+1'), 4), row(leapFact('+2'), 1)];
		expect(suggest(shown, summaries()).why).toBe('Up a whole step could still be quicker.');
		const next = { ...row(leapFact('+12'), 0), state: 'waiting' as const };
		expect(suggest([...shown, next], summaries()).why).toBe('Up an octave is next to be shown.');
		expect(suggest(shown, summaries()).href).toBe('/games/leapfrog');
	});

	it('keeps one round all day, and only one this player can start', () => {
		const days = Array.from({ length: 28 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
		for (const day of days) {
			expect(roundOfTheDay(day, naturals)).toEqual(roundOfTheDay(day, naturals));
			expect(roundOfTheDay(day, []).title).toMatch(/a round$/);
		}
		expect(new Set(days.map((day) => roundOfTheDay(day, naturals).title)).size).toBeGreaterThan(3);
		expect(seededBy('2027-02-01')()).toBe(seededBy('2027-02-01')());
	});
});
