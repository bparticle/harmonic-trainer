import { describe, expect, it } from 'vitest';
import { freshProgress, KEYS, serializeProgress } from './fifths';
import {
	addTo,
	emptySubmission,
	emptySummary,
	keyFact,
	KEY_NAMES,
	marksOf,
	mergeRows,
	nextBatch,
	parseSubmission,
	progressFrom,
	readOutbox,
	ROUNDS_PER_SAVE,
	rowsBetween,
	rowsFromBrowser,
	settle,
	withRound,
	type FactRow,
	type GameRound
} from './record';

const NOW = 1_800_000_000_000;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const row = (name: string, strength: number, more: Partial<FactRow> = {}): FactRow => ({
	fact: keyFact(name),
	sense: 'see',
	state: 'met',
	strength,
	at: NOW - 1000,
	...more
});

const round = (more: Partial<GameRound> = {}): GameRound => ({
	id: uuid(1),
	game: 'key-finder',
	mode: 'round',
	total: 12,
	clean: 11,
	best: 8,
	score: 11,
	medianMs: 2400,
	unaided: true,
	at: NOW,
	...more
});

const browser = (strength: Record<string, number>, waiting: string[] = [], bestStreak = 0) =>
	JSON.stringify(serializeProgress({ strength, waiting, bestStreak }));

const fifthsFrom = (rows: FactRow[]) => progressFrom(rows, KEYS, KEY_NAMES, freshProgress);

describe('bringing Fifths in from the browser', () => {
	it('carries every key over at the strength it had', () => {
		const had = { C: 5, G: 4, F: 3, D: 2, 'B♭': 1, A: 0 };
		const { rows, bestStreak } = rowsFromBrowser(browser(had, [], 23), [], NOW);
		expect(fifthsFrom(rows).strength).toEqual(had);
		expect(fifthsFrom(rows).waiting).toEqual([]);
		expect(bestStreak).toBe(23);
	});

	it('carries all fifteen, enharmonic pairs apart', () => {
		const had = Object.fromEntries(KEYS.map((key, i) => [key.name, i % 6]));
		const { rows } = rowsFromBrowser(browser(had), [], NOW);
		expect(rows).toHaveLength(15);
		expect(fifthsFrom(rows).strength).toEqual(had);
	});

	it('reads the first version’s save, which kept only the wave', () => {
		const { rows } = rowsFromBrowser(JSON.stringify({ unlocked: 2, bestStreak: 9 }), [], NOW);
		expect(rows.map((entry) => [entry.fact, entry.strength])).toEqual(
			KEYS.slice(0, 7).map((key) => [keyFact(key.name), 3])
		);
	});

	it('never lowers what the account has, and lifts what is lower', () => {
		const account = [row('C', 5), row('G', 1)];
		const { rows } = rowsFromBrowser(browser({ C: 2, G: 4, F: 3 }), account, NOW);
		expect(fifthsFrom(mergeRows(account, rows)).strength).toEqual({ C: 5, G: 4, F: 3 });
	});

	it('wins over an account row stamped later than this browser’s clock', () => {
		const account = [row('G', 1, { at: NOW + 50_000 })];
		const { rows } = rowsFromBrowser(browser({ G: 4 }), account, NOW);
		expect(fifthsFrom(mergeRows(account, rows)).strength).toEqual({ G: 4 });
	});

	it('keeps the opening three together when only one had been shown', () => {
		const { rows } = rowsFromBrowser(browser({ C: 1, G: 0, F: 0 }, ['G', 'F']), [], NOW);
		expect(fifthsFrom(rows)).toMatchObject({ strength: { C: 1, G: 0, F: 0 }, waiting: ['G', 'F'] });
		// But a key the account already knows is not sent back to be introduced.
		const known = rowsFromBrowser(browser({ C: 1, G: 0, F: 0 }, ['G', 'F']), [row('G', 4)], NOW);
		expect(known.rows.map((entry) => entry.fact)).toEqual(['key:C', 'key:F']);
	});

	it('changes nothing the second time', () => {
		const raw = browser({ C: 5, G: 4 });
		const once = rowsFromBrowser(raw, [], NOW).rows;
		expect(rowsFromBrowser(raw, once, NOW + 1).rows).toEqual([]);
	});

	it('writes nothing for a missing, broken, unknown or untouched save', () => {
		for (const raw of [
			null,
			'',
			'{"version":2,"stren',
			'null',
			'[]',
			'{"version":9,"strength":{"C":5}}',
			JSON.stringify(serializeProgress(freshProgress()))
		]) {
			expect(rowsFromBrowser(raw, [], NOW)).toEqual({ rows: [], bestStreak: 0 });
		}
	});

	it('sends rows the server accepts', () => {
		const had = Object.fromEntries(KEYS.map((key) => [key.name, 4]));
		const { rows } = rowsFromBrowser(browser(had), [], NOW);
		const carried = round({
			game: 'fifths',
			total: 0,
			clean: 0,
			best: 41,
			score: 0,
			medianMs: null,
			unaided: false,
			imported: true
		});
		expect(parseSubmission({ facts: rows, rounds: [carried] }, NOW)).toEqual({
			facts: rows,
			rounds: [carried]
		});
	});
});

describe('facts', () => {
	it('keeps the newest answer in whichever order the rows arrive', () => {
		const old = row('C', 5, { at: 1 });
		const later = row('C', 2, { at: 2 });
		expect(mergeRows([old], [later])).toEqual([later]);
		expect(mergeRows([later], [old])).toEqual([later]);
	});

	it('writes only what moved, plus what was answered without moving', () => {
		const before = { strength: { C: 5, G: 2, F: 1 }, waiting: ['F'], bestStreak: 0 };
		const after = { strength: { C: 5, G: 3, F: 1 }, waiting: [], bestStreak: 4 };
		const moved = rowsBetween(before, after, KEYS, KEY_NAMES, NOW);
		expect(moved.map((entry) => entry.fact)).toEqual(['key:G', 'key:F']);
		const touched = rowsBetween(before, after, KEYS, KEY_NAMES, NOW, { touched: [KEYS[0]] });
		expect(touched.map((entry) => entry.fact)).toEqual(['key:C', 'key:G', 'key:F']);
	});

	it('saves starting over as rows, so another device starts over too', () => {
		const before = { strength: { C: 5, G: 4, F: 3, D: 3 }, waiting: [], bestStreak: 0 };
		const held = rowsBetween({ ...before, strength: {} }, before, KEYS, KEY_NAMES, NOW);
		const over = rowsBetween(before, freshProgress(), KEYS, KEY_NAMES, NOW + 1);
		expect(fifthsFrom(mergeRows(held, over))).toEqual(freshProgress());
	});

	it('starts fresh from nothing, and keeps seeing and hearing apart', () => {
		expect(fifthsFrom([])).toEqual(freshProgress());
		expect(fifthsFrom([row('C', 5, { sense: 'hear' })])).toEqual(freshProgress());
	});
});

describe('a save', () => {
	it('is refused whole when any of it is impossible', () => {
		const good = { facts: [row('C', 3)], rounds: [round()] };
		expect(parseSubmission(good, NOW)).toEqual(good);
		for (const bad of [
			null,
			{ facts: [] },
			{ ...good, facts: [{ ...row('C', 3), fact: 'key:H' }] },
			{ ...good, facts: [row('C', 6)] },
			{ ...good, facts: [row('C', 3, { sense: 'hear' })] },
			{ ...good, rounds: [round({ clean: 13 })] },
			{ ...good, rounds: [round({ best: 13 })] },
			{ ...good, rounds: [round({ mode: 'waves' })] },
			{ ...good, rounds: [round({ id: 'one' })] },
			{ ...good, rounds: [round({ imported: true })].map((r) => ({ ...r, id: 'x' })) }
		]) {
			expect(parseSubmission(bad, NOW)).toBeNull();
		}
	});

	it('cannot be stamped far enough ahead to win for ever', () => {
		const checked = parseSubmission({ facts: [row('C', 3, { at: NOW * 2 })], rounds: [] }, NOW);
		expect(checked?.facts[0].at).toBe(NOW + 60_000);
	});

	it('keeps an answer given while the last one was being sent', () => {
		const sent = addTo(emptySubmission(), {
			facts: [row('C', 3, { at: 1 }), row('G', 2, { at: 1 })]
		});
		const during = addTo(sent, { facts: [row('C', 4, { at: 2 })], rounds: [round()] });
		expect(settle(during, sent)).toEqual({
			facts: [row('C', 4, { at: 2 })],
			rounds: [round()]
		});
	});

	it('goes in batches and survives being read back', () => {
		const rounds = Array.from({ length: ROUNDS_PER_SAVE + 3 }, (_, i) => round({ id: uuid(i) }));
		const outbox = addTo(emptySubmission(), { rounds });
		const left = settle(outbox, nextBatch(outbox));
		expect(left.rounds).toHaveLength(3);
		expect(readOutbox(JSON.stringify(left), NOW)).toEqual(left);
		expect(readOutbox('{nonsense', NOW)).toEqual(emptySubmission());
	});
});

describe('marks', () => {
	it('need a round long enough to mean something', () => {
		expect(marksOf(round())).toEqual({ clean: true, unaided: true, quick: true });
		expect(marksOf(round({ total: 7, clean: 7, best: 7 }))).toEqual({
			clean: false,
			unaided: false,
			quick: false
		});
		expect(marksOf(round({ clean: 10, medianMs: 3000, unaided: false }))).toEqual({
			clean: false,
			unaided: false,
			quick: false
		});
	});

	it('are kept once earned, and a carried-over best is not a round', () => {
		const earned = withRound(emptySummary(), round());
		const worse = withRound(earned, round({ clean: 2, best: 1, score: 2, unaided: false }));
		expect(worse).toMatchObject({ rounds: 2, best: 8, scores: { round: 11 }, marks: earned.marks });
		const carried = round({ game: 'fifths', total: 0, clean: 0, best: 30, imported: true });
		expect(withRound(emptySummary(), carried)).toEqual({ ...emptySummary(), best: 30 });
	});

	it('takes a leap by name and by ear, and only the twelve there are', () => {
		const leap = (fact: string, sense: 'see' | 'hear') =>
			parseSubmission(
				{ facts: [{ fact, sense, state: 'met', strength: 2, at: NOW }], rounds: [] },
				NOW
			);
		expect(leap('leap:+4', 'see')).not.toBeNull();
		expect(leap('leap:-12', 'hear')).not.toBeNull();
		expect(leap('leap:+13', 'see')).toBeNull();
		expect(leap('leap:0', 'see')).toBeNull();
		expect(leap('key:C', 'hear')).toBeNull();
		const trip = round({ game: 'leapfrog', mode: 'trip', total: 8, clean: 8, best: 8 });
		expect(parseSubmission({ facts: [], rounds: [trip] }, NOW)?.rounds).toHaveLength(1);
		expect(parseSubmission({ facts: [], rounds: [{ ...trip, mode: 'waves' }] }, NOW)).toBeNull();
	});
});
