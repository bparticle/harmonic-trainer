import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshProgress, KEYS, serializeProgress } from './fifths';
import { emptySummary, KEY_NAMES, progressFrom, type FactRow, type Submission } from './record';
import type { GameRecord } from './store.svelte';

const summaries = () => ({
	fifths: emptySummary(),
	'key-finder': emptySummary(),
	invaders: emptySummary(),
	leapfrog: emptySummary()
});

const had = { C: 5, G: 4, F: 3, D: 3, 'B♭': 2 };
const saved = JSON.stringify(serializeProgress({ strength: had, waiting: [], bestStreak: 17 }));

let disk: Map<string, string>;
let sent: Submission[];
let reply: () => Response;

const ok = () => Response.json({ saved: true });
/** Where a session that has run out ends up: the sign-in page, and a 200. */
const signIn = () => new Response('<!doctype html>', { status: 200 });

const FIFTHS_KEY = 'roundel:fifths';
const OLD_ADDRESS_KEY = 'roundel:fifths:old-address';
const saveOf = (strength: Record<string, number>, bestStreak = 0) =>
	JSON.stringify(serializeProgress({ strength, waiting: [], bestStreak }));

/** The page loaded from nothing, as a new visit does, with what the server had. */
async function record(rows: FactRow[] = []) {
	vi.resetModules();
	const store = await import('./store.svelte');
	return new store.GameRecord('a', rows, summaries());
}
const fifths = (of: GameRecord) => progressFrom(of.rows, KEYS, KEY_NAMES, freshProgress).strength;
const settled = () => vi.advanceTimersByTimeAsync(2000);

beforeEach(() => {
	vi.useFakeTimers();
	disk = new Map();
	sent = [];
	reply = ok;
	vi.stubGlobal('window', {
		localStorage: {
			getItem: (key: string) => disk.get(key) ?? null,
			setItem: (key: string, value: string) => void disk.set(key, value)
		},
		addEventListener: () => {},
		removeEventListener: () => {}
	});
	vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
		sent.push(JSON.parse(init.body));
		return reply();
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('the first visit after Fifths moved to the account', () => {
	it('shows the old progress at once, sends it, and leaves the browser copy alone', async () => {
		disk.set(FIFTHS_KEY, saved);
		const mine = await record();
		mine.open();
		expect(fifths(mine)).toEqual(had);
		expect(mine.summaries.fifths).toMatchObject({ best: 17, rounds: 0 });
		await settled();
		expect(sent).toHaveLength(1);
		expect(sent[0].facts).toHaveLength(5);
		expect(sent[0].rounds).toMatchObject([{ game: 'fifths', best: 17, imported: true }]);
		expect(disk.get(FIFTHS_KEY)).toBe(saved);
	});

	it('is not repeated, so starting over afterwards stays started over', async () => {
		disk.set(FIFTHS_KEY, saved);
		(await record()).open();
		await settled();
		const next = await record();
		next.open();
		await settled();
		expect(fifths(next)).toEqual(freshProgress().strength);
		expect(sent).toHaveLength(1);
	});

	it.each([
		['the server is failing', () => new Response('', { status: 500 })],
		['the session has run out', signIn]
	])('loses nothing when %s, and gets there next time', async (_when, failing) => {
		disk.set(FIFTHS_KEY, saved);
		reply = failing;
		const first = await record();
		first.open();
		await settled();
		expect(first.trouble).toBe(true);
		expect(fifths(first)).toEqual(had);

		reply = ok;
		const second = await record();
		second.open();
		expect(fifths(second)).toEqual(had);
		await settled();
		expect(second.trouble).toBe(false);
		expect(sent.at(-1)?.facts).toHaveLength(5);
	});

	it('notices a tab on the old version that played on', async () => {
		disk.set(FIFTHS_KEY, saved);
		const mine = await record();
		mine.open();
		await settled();
		const more = { ...had, D: 5, A: 1 };
		disk.set(
			FIFTHS_KEY,
			JSON.stringify(serializeProgress({ strength: more, waiting: [], bestStreak: 17 }))
		);
		const later = await record(mine.rows);
		later.open();
		expect(fifths(later)).toEqual(more);
	});
});

describe('a save handed over by the old address', () => {
	const older = { C: 3, G: 5, F: 4, D: 1, A: 4 };
	const best = { C: 5, G: 5, F: 4, D: 3, 'B♭': 2, A: 4 };

	it('comes in on its own', async () => {
		disk.set(OLD_ADDRESS_KEY, saveOf(older, 40));
		const mine = await record();
		mine.open();
		await settled();
		expect(fifths(mine)).toEqual(older);
		expect(mine.summaries.fifths).toMatchObject({ best: 40, rounds: 0 });
	});

	it('joins what this browser had, each key at its higher strength', async () => {
		disk.set(FIFTHS_KEY, saved);
		disk.set(OLD_ADDRESS_KEY, saveOf(older, 40));
		const mine = await record();
		mine.open();
		await settled();
		expect(fifths(mine)).toEqual(best);
		expect(mine.summaries.fifths.best).toBe(40);
	});

	it('comes in when this browser was brought in before it arrived', async () => {
		disk.set(FIFTHS_KEY, saved);
		const first = await record();
		first.open();
		await settled();
		disk.set(OLD_ADDRESS_KEY, saveOf(older));
		const second = await record(first.rows);
		second.open();
		await settled();
		expect(fifths(second)).toEqual(best);
	});

	it('is not brought in twice, however often it is handed over', async () => {
		disk.set(OLD_ADDRESS_KEY, saveOf(older));
		(await record()).open();
		await settled();
		disk.set(OLD_ADDRESS_KEY, saveOf(older));
		const next = await record();
		next.open();
		await settled();
		expect(sent).toHaveLength(1);
		expect(fifths(next)).toEqual(freshProgress().strength);
	});

	it('is tried again when the server did not take it', async () => {
		disk.set(OLD_ADDRESS_KEY, saveOf(older));
		reply = signIn;
		(await record()).open();
		await settled();
		reply = ok;
		const next = await record();
		next.open();
		await settled();
		expect(fifths(next)).toEqual(older);
		expect(next.trouble).toBe(false);
	});
});

describe('a visit', () => {
	it('is not set back by a server answer older than the last thing played', async () => {
		const mine = await record();
		const close = mine.open();
		mine.put([{ fact: 'note:C', sense: 'see', state: 'met', strength: 4, at: mine.now() }]);
		await settled();
		close();
		// Same tab, straight back in, and the server's copy left before the save.
		const { GameRecord } = await import('./store.svelte');
		const stale: FactRow = { fact: 'note:C', sense: 'see', state: 'met', strength: 3, at: 1 };
		const again = new GameRecord('a', [stale], summaries());
		again.open();
		expect(again.rows).toMatchObject([{ fact: 'note:C', strength: 4 }]);
	});

	it('writes all three opening keys when the first of them is answered', async () => {
		const mine = await record();
		mine.open();
		const fresh = freshProgress();
		mine.save(
			{ ...fresh, strength: { ...fresh.strength, C: 1 }, waiting: ['G', 'F'] },
			KEYS,
			KEY_NAMES
		);
		expect(fifths(mine)).toEqual({ C: 1, G: 0, F: 0 });
	});

	it('still saves when the browser will not store anything', async () => {
		vi.stubGlobal('window', {
			get localStorage() {
				throw new Error('blocked');
			},
			addEventListener: () => {},
			removeEventListener: () => {}
		});
		const mine = await record();
		mine.open();
		mine.put([{ fact: 'note:C', sense: 'see', state: 'met', strength: 1, at: mine.now() }]);
		await settled();
		expect(sent.at(-1)?.facts).toHaveLength(1);
	});
});
