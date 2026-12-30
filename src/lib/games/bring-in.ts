import { emptySummary, type FactRow, type GameId, type GameSummary } from './record';
import { fifthsSaves } from './keys';
import { GameRecord } from './store.svelte';

/**
 * Give the account the Fifths progress this browser is holding, from whichever
 * page is opened first.
 *
 * The games do this themselves when they are opened. It does not wait for that,
 * because a browser may not keep its copy: Safari clears what a site stored
 * after a week without a visit, and the next visit may be to Today.
 */
export async function bringInFifths(userId: string): Promise<void> {
	try {
		const waiting = fifthsSaves(userId).some(({ from, mark }) => {
			const raw = localStorage.getItem(from);
			return raw && raw !== localStorage.getItem(mark);
		});
		if (!waiting) return;
		const response = await fetch('/api/games');
		if (!response.ok) return;
		const saved = (await response.json()) as {
			userId: string;
			facts: FactRow[];
			summaries: Record<GameId, GameSummary>;
		};
		if (saved.userId !== userId) return;
		const record = new GameRecord(userId, saved.facts, {
			...saved.summaries,
			fifths: saved.summaries.fifths ?? emptySummary()
		});
		// Opening brings it in; closing sends whatever has not gone yet.
		record.open()();
	} catch {
		// Nothing is lost by failing: the copy stays, and the next page tries again.
	}
}
