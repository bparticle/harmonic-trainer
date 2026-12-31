import type { Progress } from './mastery';
import type { Marks } from './record';

/**
 * What a round changed, one thing at a time.
 *
 * The end of a round draws the record as it was and then plays the changes onto
 * it. So a round needs its changes in an order, and the record needs to be
 * readable part of the way through them.
 */

export type Move = {
	id: string;
	was: number;
	now: number;
	/** `met` was shown for the first time in this round; `new` arrives with the next one. */
	kind: 'fell' | 'rose' | 'met' | 'new';
};

/** What slipped first, so that what was gained is what somebody is left with. */
const ORDER = ['fell', 'rose', 'met', 'new'] as const;

export function movesBetween(before: Progress, after: Progress): Move[] {
	const moves = Object.entries(after.strength).flatMap(([id, now]): Move[] => {
		const was = before.strength[id] ?? 0;
		const held = id in before.strength;
		if (after.waiting.includes(id)) return held ? [] : [{ id, was, now, kind: 'new' }];
		if (!held || before.waiting.includes(id)) return [{ id, was, now, kind: 'met' }];
		return now === was ? [] : [{ id, was, now, kind: now > was ? 'rose' : 'fell' }];
	});
	return ORDER.flatMap((kind) => moves.filter((move) => move.kind === kind));
}

/** The record with some of its moves not made yet. Moves of other records are ignored. */
export function holdBack(before: Progress, after: Progress, held: readonly Move[]): Progress {
	const ids = new Set(held.map((move) => move.id).filter((id) => id in after.strength));
	const strength = Object.fromEntries(
		Object.entries(after.strength).flatMap(([id, now]) => {
			if (!ids.has(id)) return [[id, now]];
			return id in before.strength ? [[id, before.strength[id]]] : [];
		})
	);
	const waiting = Object.keys(strength).filter((id) =>
		(ids.has(id) ? before : after).waiting.includes(id)
	);
	return { ...after, strength, waiting };
}

export const MARKS = ['clean', 'unaided', 'quick'] as const satisfies readonly (keyof Marks)[];
export type Mark = (typeof MARKS)[number];

export const marksGained = (before: Marks, after: Marks): Mark[] =>
	MARKS.filter((mark) => after[mark] && !before[mark]);

/** Slow enough to follow, and never so many that the next round has to wait for them. */
export const gapFor = (moves: number) => Math.min(300, Math.max(90, Math.round(2100 / moves)));
