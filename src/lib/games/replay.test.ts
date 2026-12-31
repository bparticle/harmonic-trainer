import { describe, expect, it } from 'vitest';
import type { Progress } from './mastery';
import { gapFor, holdBack, marksGained, movesBetween } from './replay';

const progress = (strength: Record<string, number>, waiting: string[] = []): Progress => ({
	strength,
	waiting,
	bestStreak: 0
});

const before = progress({ C: 3, F: 2, E: 4, B: 0 }, ['B']);
const after = progress({ C: 4, F: 1, E: 4, B: 2, D: 0 }, ['D']);

describe('the end of a round', () => {
	it('puts what slipped first and what is new last, and leaves out what stayed', () => {
		expect(movesBetween(before, after)).toEqual([
			{ id: 'F', was: 2, now: 1, kind: 'fell' },
			{ id: 'C', was: 3, now: 4, kind: 'rose' },
			{ id: 'B', was: 0, now: 2, kind: 'met' },
			{ id: 'D', was: 0, now: 0, kind: 'new' }
		]);
	});

	it('goes from the record as it was to the record as it is, a move at a time', () => {
		const moves = movesBetween(before, after);
		expect(holdBack(before, after, moves)).toEqual(before);
		expect(holdBack(before, after, moves.slice(1))).toEqual(
			progress({ C: 3, F: 1, E: 4, B: 0 }, ['B'])
		);
		expect(holdBack(before, after, moves.slice(3))).toEqual(progress({ C: 4, F: 1, E: 4, B: 2 }));
		expect(holdBack(before, after, [])).toEqual(after);
	});

	it('says nothing when a first look waits for its first answer', () => {
		const fresh = progress({ C: 0, F: 0 }, ['C', 'F']);
		expect(movesBetween(fresh, fresh)).toEqual([]);
	});

	it('leaves a record alone when the moves belong to another', () => {
		const other = movesBetween(progress({ 'C:1': 0 }), progress({ 'C:1': 3 }));
		expect(holdBack(before, after, other)).toEqual(after);
	});

	it('counts only the marks this round earned', () => {
		const had = { clean: true, unaided: false, quick: false };
		expect(marksGained(had, { clean: true, unaided: true, quick: true })).toEqual([
			'unaided',
			'quick'
		]);
		expect(marksGained(had, had)).toEqual([]);
	});

	it('keeps a long list as short as a short one', () => {
		expect(gapFor(2)).toBe(300);
		expect(gapFor(20) * 20).toBeLessThan(2500);
	});
});
