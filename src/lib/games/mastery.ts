/**
 * The engine under every game: what is in play, how well it is known, and what
 * to ask next.
 *
 * It was written for Fifths and knew only about major keys. The rules were
 * never about keys, so they live here and a game brings its own items: fifteen
 * keys, twenty-one note names, whatever comes next.
 *
 * - Items arrive one at a time, in the order the game lists them. The next
 *   arrives when every item already in play is **solid**.
 * - Below solid, any right answer first time adds one. From solid upward only a
 *   **quick** one does, so the top of the scale means instant recall. A miss
 *   takes one away.
 * - Weak items are asked more often.
 *
 * Everything is pure. Where a strength is kept is `record.ts`; this file only
 * decides what it should be.
 */

export const MAX_STRENGTH = 5;
export const SOLID = 3;
export const QUICK_MS = 3000;
export const SET_SIZE = 4;
export const SETS_PER_ROUND = 3;

export type Progress = {
	/** One entry per item in play. An item with no entry has not arrived yet. */
	strength: Record<string, number>;
	/** In play but not yet shown: the next round or set opens by showing them. */
	waiting: string[];
	bestStreak: number;
};

export function strengthAfter(strength: number, outcome: { hit: boolean; quick: boolean }): number {
	if (!outcome.hit) return Math.max(0, strength - 1);
	if (strength < SOLID || outcome.quick) return Math.min(MAX_STRENGTH, strength + 1);
	return strength;
}

/** One game's items, in the order they are met. */
export function course<T>(items: readonly T[], idOf: (item: T) => string, starting: number) {
	const inPlay = (progress: Progress): T[] =>
		items.filter((item) => idOf(item) in progress.strength);

	const strengthOf = (progress: Progress, item: T): number => progress.strength[idOf(item)] ?? 0;

	const next = (progress: Progress): T | undefined =>
		items.find((item) => !(idOf(item) in progress.strength));

	return {
		inPlay,
		strengthOf,
		next,

		fresh(): Progress {
			const start = items.slice(0, starting).map(idOf);
			return {
				strength: Object.fromEntries(start.map((id) => [id, 0])),
				waiting: start,
				bestStreak: 0
			};
		},

		/** In play and already shown. */
		met: (progress: Progress): T[] =>
			inPlay(progress).filter((item) => !progress.waiting.includes(idOf(item))),

		/** Everything in play is solid and shown, and there is another to bring in. */
		readyForNext: (progress: Progress): boolean =>
			progress.waiting.length === 0 &&
			next(progress) !== undefined &&
			inPlay(progress).every((item) => strengthOf(progress, item) >= SOLID),

		add(progress: Progress, item: T): Progress {
			const id = idOf(item);
			if (id in progress.strength) return progress;
			return {
				...progress,
				strength: { ...progress.strength, [id]: 0 },
				waiting: [...progress.waiting, id]
			};
		},

		/**
		 * Several at once, for a player who already knows them. They come in at 1
		 * rather than solid: claimed, not shown, so the game still has to see each
		 * one answered before it treats it as known.
		 */
		open(progress: Progress, opened: readonly T[] = items): Progress {
			const ids = opened.map(idOf);
			return {
				...progress,
				strength: {
					...progress.strength,
					...Object.fromEntries(ids.map((id) => [id, Math.max(1, progress.strength[id] ?? 0)]))
				},
				waiting: progress.waiting.filter((id) => !ids.includes(id))
			};
		},

		/** The introduction was answered: the item is in the game from here. */
		meet(progress: Progress, item: T): Progress {
			const id = idOf(item);
			return {
				...progress,
				strength: { ...progress.strength, [id]: Math.max(1, strengthOf(progress, item)) },
				waiting: progress.waiting.filter((other) => other !== id)
			};
		},

		/** Only a first attempt moves an item. A review is a second look, not evidence. */
		scored(progress: Progress, item: T, outcome: { hit: boolean; quick: boolean }): Progress {
			return {
				...progress,
				strength: {
					...progress.strength,
					[idOf(item)]: strengthAfter(strengthOf(progress, item), outcome)
				}
			};
		}
	};
}

// ---------------------------------------------------------------------------
// Choosing
// ---------------------------------------------------------------------------

export function shuffle<T>(values: readonly T[], random: () => number): T[] {
	const copy = [...values];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

const weightOf = (strength: number) => (MAX_STRENGTH + 1 - strength) ** 2;

/**
 * Weak items first, but one already asked in this set counts for much less.
 * Without that, the two weakest alternated for a whole set — "A, E♭, A, E♭" —
 * which is drilling, not a game.
 */
export function pickWeighted<T>(
	pool: readonly T[],
	strengthOf: (item: T) => number,
	random: () => number,
	asked: readonly T[] = []
): T {
	const weights = pool.map((item) => weightOf(strengthOf(item)) * (asked.includes(item) ? 0.3 : 1));
	let roll = random() * weights.reduce((sum, weight) => sum + weight, 0);
	for (const [i, weight] of weights.entries()) {
		roll -= weight;
		if (roll < 0) return pool[i];
	}
	return pool[pool.length - 1];
}

/**
 * A set's worth of items, weighted to weak ones, with none twice in a row.
 *
 * Items in `must` are asked at least once: one that has just been shown is
 * found straight away, while it is still fresh. Weighting alone left a newly
 * shown D out of the very next set in the first playtest of Fifths.
 */
export function pickSet<T>(
	pool: readonly T[],
	strengthOf: (item: T) => number,
	random: () => number,
	options: { size?: number; previous?: T; must?: readonly T[] } = {}
): T[] {
	const { size = SET_SIZE, previous, must = [] } = options;
	if (pool.length === 0) return [];
	const targets: T[] = [];
	let last = previous;
	for (let i = 0; i < size; i++) {
		const rest = pool.length > 1 ? pool.filter((item) => item !== last) : pool;
		const target = pickWeighted(rest, strengthOf, random, targets);
		targets.push(target);
		last = target;
	}
	for (const item of must.filter((owed) => pool.includes(owed)).slice(0, size)) {
		if (targets.includes(item)) continue;
		// Replace an item that is not owed a question, or one asked twice.
		const slot = targets.findIndex(
			(target, i) =>
				(!must.includes(target) || targets.indexOf(target) !== targets.lastIndexOf(target)) &&
				(i === 0 ? previous : targets[i - 1]) !== item &&
				targets[i + 1] !== item
		);
		if (slot !== -1) targets[slot] = item;
	}
	return targets;
}

/** Something not yet asked this round if possible, and never the same twice running. */
export function chooseKind<K>(available: readonly K[], used: readonly K[], random: () => number) {
	const unused = available.filter((kind) => !used.includes(kind));
	const notLast = available.filter((kind) => kind !== used.at(-1));
	const options = unused.length ? unused : notLast.length ? notLast : available;
	return options.length ? options[Math.floor(random() * options.length)] : undefined;
}

export type Turn<Q> = { question: Q; attempt: 0 | 1 };

/**
 * Move past the turn just answered.
 *
 * A miss comes round again two questions later, once. An introduction stays
 * until it is answered. `again` lets a game change the question for its second
 * showing — reshuffling the choices, say.
 */
export function requeue<Q extends { lens: string }>(
	queue: Turn<Q>[],
	hit: boolean,
	again: (question: Q) => Q = (question) => question
): Turn<Q>[] {
	const [turn, ...rest] = queue;
	if (!turn) return [];
	if (turn.question.lens === 'intro') return hit ? rest : queue;
	if (hit || turn.attempt === 1) return rest;
	rest.splice(2, 0, { question: again(turn.question), attempt: 1 });
	return rest;
}

/** The middle of a run of answer times, or null when there were none. */
export function median(values: readonly number[]): number | null {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}
