import type { LayoutServerLoad } from './$types';
import { currentUserId } from '$lib/server/db/user';
import { loadFacts, loadSummaries } from '$lib/server/db/games';

export const load: LayoutServerLoad = async ({ locals }) => {
	const userId = currentUserId(locals.userId);
	const [facts, summaries] = await Promise.all([loadFacts(userId), loadSummaries(userId)]);
	return { userId, facts, summaries };
};
