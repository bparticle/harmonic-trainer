import { and, eq, sql } from 'drizzle-orm';
import { db } from './index';
import { gameFacts, theoryRounds } from './schema';
import {
	CLEAN_SHARE,
	emptySummary,
	GAMES,
	MARK_MIN,
	QUICK_MEDIAN,
	type FactRow,
	type GameId,
	type GameSummary,
	type Submission
} from '$lib/games/record';

/** Which game a finished round belongs to, in the table it shares with Recipes. */
export type GameSpec = { line: 'games'; game: GameId; mode: string; imported?: true };
export type GameResult = {
	total: number;
	clean: number;
	best: number;
	score: number;
	medianMs: number | null;
	unaided: boolean;
};

const spec = (field: string) => sql`${theoryRounds.specJson}->>${field}`;
const result = (field: string) => sql`(${theoryRounds.resultJson}->>${field})::float`;

export async function loadFacts(userId: string): Promise<FactRow[]> {
	const rows = await db.select().from(gameFacts).where(eq(gameFacts.userId, userId));
	return rows.map((row) => ({
		fact: row.fact,
		sense: row.sense,
		state: row.state,
		strength: row.strength,
		at: row.answeredAt.getTime()
	}));
}

/** What each game has to show for itself. A best carried over counts as a best, not a round. */
export async function loadSummaries(userId: string): Promise<Record<GameId, GameSummary>> {
	const mine = and(eq(theoryRounds.userId, userId), sql`${spec('line')} = 'games'`);
	const played = sql`${spec('imported')} is null`;
	const long = sql`${result('total')} >= ${MARK_MIN}`;
	const rows = await db
		.select({
			game: sql<string>`${theoryRounds.specJson}->>'game'`,
			mode: sql<string>`${theoryRounds.specJson}->>'mode'`,
			rounds: sql<number>`(count(*) filter (where ${played}))::int`,
			best: sql<number>`max(${result('best')})::int`,
			score: sql<number>`max(${result('score')})::int`,
			clean: sql<boolean>`bool_or(${long} and ${result('clean')} >= ${CLEAN_SHARE} * ${result('total')})`,
			unaided: sql<boolean>`bool_or(${long} and (${theoryRounds.resultJson}->>'unaided')::boolean)`,
			quick: sql<boolean>`coalesce(bool_or(${long} and ${result('medianMs')} < ${QUICK_MEDIAN}), false)`,
			medianMs: sql<
				number | null
			>`((array_agg(${result('medianMs')} order by ${theoryRounds.createdAt} desc) filter (where ${result('medianMs')} is not null))[1])::int`,
			latest: sql<number>`(extract(epoch from max(${theoryRounds.createdAt})) * 1000)::float`
		})
		.from(theoryRounds)
		.where(mine)
		.groupBy(sql`${theoryRounds.specJson}->>'game'`, sql`${theoryRounds.specJson}->>'mode'`);

	const out = Object.fromEntries(GAMES.map((game) => [game, emptySummary()])) as Record<
		GameId,
		GameSummary
	>;
	// Oldest first, so the median left standing is the latest one.
	for (const row of rows.sort((a, b) => a.latest - b.latest)) {
		const summary = out[row.game as GameId];
		if (!summary) continue;
		summary.rounds += row.rounds;
		summary.best = Math.max(summary.best, row.best);
		if (row.rounds > 0) summary.scores[row.mode] = row.score;
		summary.marks = {
			clean: summary.marks.clean || row.clean,
			unaided: summary.marks.unaided || row.unaided,
			quick: summary.marks.quick || row.quick
		};
		summary.medianMs = row.medianMs ?? summary.medianMs;
	}
	return out;
}

/**
 * Write a checked save.
 *
 * Both halves can be sent again and change nothing: a round is written once
 * under the id the page gave it, and a fact only moves for a newer answer.
 * Together or not at all, because the page forgets what it sent once this
 * returns.
 */
export async function saveGames(userId: string, submission: Submission): Promise<void> {
	const { facts, rounds } = submission;
	await db.transaction(async (tx) => {
		if (facts.length) {
			await tx
				.insert(gameFacts)
				.values(
					facts.map((row) => ({
						userId,
						fact: row.fact,
						sense: row.sense,
						state: row.state,
						strength: row.strength,
						answeredAt: new Date(row.at)
					}))
				)
				.onConflictDoUpdate({
					target: [gameFacts.userId, gameFacts.fact, gameFacts.sense],
					set: {
						state: sql`excluded.state`,
						strength: sql`excluded.strength`,
						answeredAt: sql`excluded.answered_at`
					},
					setWhere: sql`${gameFacts.answeredAt} < excluded.answered_at`
				});
		}
		if (rounds.length) {
			await tx
				.insert(theoryRounds)
				.values(
					rounds.map((round) => ({
						id: round.id,
						userId,
						specJson: {
							line: 'games' as const,
							game: round.game,
							mode: round.mode,
							...(round.imported ? { imported: true as const } : {})
						},
						attemptsJson: [],
						resultJson: {
							total: round.total,
							clean: round.clean,
							best: round.best,
							score: round.score,
							medianMs: round.medianMs,
							unaided: round.unaided
						},
						createdAt: new Date(round.at)
					}))
				)
				.onConflictDoNothing();
		}
	});
}
