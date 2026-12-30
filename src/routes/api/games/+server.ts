import { error, json, type RequestHandler } from '@sveltejs/kit';
import { currentUserId } from '$lib/server/db/user';
import { loadFacts, loadSummaries, saveGames } from '$lib/server/db/games';
import { parseSubmission } from '$lib/games/record';

/**
 * Where the games are written down: how well each fact is known, and each
 * finished round. Safe to send twice — see `saveGames`.
 */
const MAX_BODY = 128_000;

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.authed) error(401, 'Not signed in');
	const userId = currentUserId(locals.userId);
	const [facts, summaries] = await Promise.all([loadFacts(userId), loadSummaries(userId)]);
	return json({ userId, facts, summaries });
};

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.authed) error(401, 'Not signed in');
	const userId = currentUserId(locals.userId);

	const text = await request.text();
	if (text.length > MAX_BODY) error(413, 'Too much at once');
	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		error(400, 'Expected JSON');
	}
	const checked = parseSubmission(body);
	if (!checked) error(400, 'Expected facts and rounds');
	await saveGames(userId, checked);
	return json({ saved: true });
};
