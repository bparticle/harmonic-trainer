import { untrack } from 'svelte';
import {
	addTo,
	emptySubmission,
	isEmpty,
	mergeRows,
	nextBatch,
	readOutbox,
	progressFrom,
	rowsBetween,
	rowsFromBrowser,
	settle,
	withRound,
	type FactRow,
	type GameId,
	type GameRound,
	type GameSummary,
	type Sense,
	type Submission
} from './record';
import type { Progress } from './mastery';

/**
 * One player's game record, on a page.
 *
 * It starts from what the server loaded and adds whatever this browser has not
 * sent yet, so an answer given a moment ago on another page, or offline last
 * night, is already there. Every answer is kept in the browser first and sent
 * after: losing the network loses nothing.
 */

/** Where Fifths saved before there was an account to save to. Read, never written. */
export const FIFTHS_KEY = 'roundel:fifths';
const outboxKey = (userId: string) => `roundel:games:outbox:${userId}`;
/** The browser save this account has already been given, word for word. */
export const importedKey = (userId: string) => `roundel:games:fifths-imported:${userId}`;

const SEND_AFTER_MS = 700;
const TRY_AGAIN_MS = 20_000;

type Browser = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * What this tab already knows, newest first in any argument with the server.
 *
 * Leaving the games and coming straight back asks the server for a record that
 * the last answer may still be on its way to. Only ever written from `open`
 * and `put`, which run in a browser and never while rendering on the server.
 */
const known = new Map<string, FactRow[]>();

export class GameRecord {
	rows = $state.raw<FactRow[]>([]);
	summaries = $state.raw<Record<GameId, GameSummary>>({} as Record<GameId, GameSummary>);
	/** The last save did not get through. It is kept, and tried again. */
	trouble = $state(false);

	#userId: string;
	#storage: Browser | null = null;
	/** Used when the browser will not store anything, so a visit still saves. */
	#memory: Submission = emptySubmission();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#sending = false;
	#claim: string | null = null;
	#lastAt = 0;

	constructor(userId: string, rows: FactRow[], summaries: Record<GameId, GameSummary>) {
		this.#userId = userId;
		this.rows = rows;
		this.summaries = summaries;
	}

	/** Call once the page is in a browser. Returns what to run on the way out. */
	open(): () => void {
		return untrack(() => {
			try {
				this.#storage = window.localStorage;
			} catch {
				this.#storage = null;
			}
			const unsent = this.#read();
			this.rows = mergeRows(this.rows, unsent.facts, known.get(this.#userId) ?? []);
			for (const round of unsent.rounds) this.#count(round);
			this.#bringInFifths();
			void this.flush();

			const leaving = () => void this.flush();
			window.addEventListener('pagehide', leaving);
			window.addEventListener('online', leaving);
			return () => {
				window.removeEventListener('pagehide', leaving);
				window.removeEventListener('online', leaving);
				clearTimeout(this.#timer);
				void this.flush();
			};
		});
	}

	/** A moment later than anything already known, so the newest answer is the newest. */
	now(): number {
		this.#lastAt = Math.max(Date.now(), this.#lastAt + 1);
		return this.#lastAt;
	}

	put(rows: FactRow[]) {
		if (!rows.length) return;
		const held = new Map(this.rows.map((row) => [`${row.fact}|${row.sense}`, row.at]));
		const later = rows.map((row) => ({
			...row,
			at: Math.max(row.at, (held.get(`${row.fact}|${row.sense}`) ?? 0) + 1)
		}));
		this.rows = mergeRows(this.rows, later);
		known.set(this.#userId, this.rows);
		this.#keep({ facts: later });
	}

	/**
	 * Save one game's progress as it now stands.
	 *
	 * Compared with the rows themselves rather than with what was on screen: a
	 * first visit shows three keys nobody has saved yet, and all three have to
	 * be written when the first of them is answered.
	 */
	save<T>(
		next: Progress,
		items: readonly T[],
		names: { id: (item: T) => string; fact: (item: T) => string },
		options: { sense?: Sense; touched?: readonly T[] } = {}
	) {
		const nothing = () => ({ strength: {}, waiting: [], bestStreak: 0 });
		const before = progressFrom(this.rows, items, names, nothing, options);
		this.put(rowsBetween(before, next, items, names, this.now(), options));
	}

	finish(round: Omit<GameRound, 'id' | 'at'>) {
		const whole: GameRound = { ...round, id: crypto.randomUUID(), at: this.now() };
		this.#count(whole);
		this.#keep({ rounds: [whole] });
	}

	#count(round: GameRound) {
		const summary = this.summaries[round.game];
		if (!summary) return;
		this.summaries = { ...this.summaries, [round.game]: withRound(summary, round) };
	}

	/**
	 * Fifths progress from before it belonged to an account.
	 *
	 * The browser's copy is left exactly where it is. It is marked as brought in
	 * only after the server has said the rows are saved, and the mark is the copy
	 * itself, so a tab still running the old version that plays on is noticed and
	 * brought in again next time. Bringing it in twice cannot lower anything.
	 */
	#bringInFifths() {
		const raw = this.#get(FIFTHS_KEY);
		if (!raw || raw === this.#get(importedKey(this.#userId))) return;
		const { rows, bestStreak } = rowsFromBrowser(raw, this.rows, this.now());
		this.#claim = raw;
		this.put(rows);
		if (bestStreak > (this.summaries.fifths?.best ?? 0)) {
			this.finish({
				game: 'fifths',
				mode: 'round',
				total: 0,
				clean: 0,
				best: Math.min(bestStreak, 100_000),
				score: 0,
				medianMs: null,
				unaided: false,
				imported: true
			});
		}
	}

	async flush(): Promise<void> {
		if (this.#sending) return;
		clearTimeout(this.#timer);
		this.#sending = true;
		try {
			for (let outbox = this.#read(); !isEmpty(outbox); outbox = this.#read()) {
				const batch = nextBatch(outbox);
				const response = await fetch('/api/games', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(batch),
					keepalive: true
				});
				/*
				 * Only the server's own word counts. A session that has run out is
				 * redirected to the sign-in page, which answers 200 — and taking that
				 * for a save would throw the answers away.
				 */
				const answer = response.ok ? await response.json().catch(() => null) : null;
				if (answer?.saved !== true) throw new Error(`save failed: ${response.status}`);
				this.#write(settle(this.#read(), batch));
			}
			if (this.#claim !== null) {
				this.#set(importedKey(this.#userId), this.#claim);
				this.#claim = null;
			}
			this.trouble = false;
		} catch {
			this.trouble = true;
			this.#timer = setTimeout(() => void this.flush(), TRY_AGAIN_MS);
		} finally {
			this.#sending = false;
		}
	}

	#keep(more: Partial<Submission>) {
		this.#write(addTo(this.#read(), more));
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.flush(), SEND_AFTER_MS);
	}

	#read(): Submission {
		return addTo(readOutbox(this.#get(outboxKey(this.#userId))), this.#memory);
	}

	#write(outbox: Submission) {
		this.#memory = this.#set(outboxKey(this.#userId), JSON.stringify(outbox))
			? emptySubmission()
			: outbox;
	}

	#get(key: string): string | null {
		try {
			return this.#storage?.getItem(key) ?? null;
		} catch {
			return null;
		}
	}

	#set(key: string, value: string): boolean {
		try {
			if (!this.#storage) return false;
			this.#storage.setItem(key, value);
			return true;
		} catch {
			return false;
		}
	}
}
