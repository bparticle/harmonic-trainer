import type { PageServerLoad } from './$types';
import { currentUserId } from '$lib/server/db/user';
import { loadLineRecord } from '$lib/server/db/recipes';

export const load: PageServerLoad = async ({ locals }) => ({
	recipes: await loadLineRecord(currentUserId(locals.userId)),
	/** One day for everyone, so the round of the day does not change at a border. */
	day: new Date().toISOString().slice(0, 10)
});
