import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadFacts, loadSummaries, saveGames } from './games';
import { createTestUser, deleteTestUser, type TestUser } from './test-helpers';
import type { FactRow, GameRound } from '$lib/games/record';

const at = Date.now();
const fact = (strength: number, when: number): FactRow => ({
	fact: 'key:Bb',
	sense: 'see',
	state: 'met',
	strength,
	at: when
});
const round = (more: Partial<GameRound> = {}): GameRound => ({
	id: randomUUID(),
	game: 'key-finder',
	mode: 'round',
	total: 12,
	clean: 12,
	best: 12,
	score: 12,
	medianMs: 1800,
	unaided: false,
	at,
	...more
});

describe('saving the games', () => {
	let mine: TestUser;
	let theirs: TestUser;

	beforeAll(async () => {
		mine = await createTestUser('games');
		theirs = await createTestUser('games-other');
	});
	afterAll(async () => {
		await deleteTestUser(mine.id);
		await deleteTestUser(theirs.id);
	});

	it('keeps the newest answer, whatever order they arrive in', async () => {
		await saveGames(mine.id, { facts: [fact(3, at)], rounds: [] });
		await saveGames(mine.id, { facts: [fact(1, at - 5000)], rounds: [] });
		expect(await loadFacts(mine.id)).toEqual([fact(3, at)]);
		await saveGames(mine.id, { facts: [fact(4, at + 1)], rounds: [] });
		expect(await loadFacts(mine.id)).toEqual([fact(4, at + 1)]);
		expect(await loadFacts(theirs.id)).toEqual([]);
	});

	it('writes a round once however often it is sent, and sums them up per game', async () => {
		const first = round();
		const later = round({ clean: 5, best: 3, score: 5, medianMs: 4000, unaided: true, at: at + 1 });
		await saveGames(mine.id, { facts: [], rounds: [first] });
		await saveGames(mine.id, { facts: [], rounds: [first, later] });
		await saveGames(mine.id, {
			facts: [],
			rounds: [
				round({ mode: 'timed', score: 31, medianMs: null, at: at + 2 }),
				round({
					game: 'fifths',
					total: 0,
					clean: 0,
					best: 40,
					score: 0,
					medianMs: null,
					imported: true
				})
			]
		});
		const summaries = await loadSummaries(mine.id);
		expect(summaries['key-finder']).toEqual({
			rounds: 3,
			best: 12,
			scores: { round: 12, timed: 31 },
			marks: { clean: true, unaided: true, quick: true },
			medianMs: 4000
		});
		expect(summaries.fifths).toMatchObject({ rounds: 0, best: 40, scores: {} });
		expect((await loadSummaries(theirs.id))['key-finder'].rounds).toBe(0);
	});
});
