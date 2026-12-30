import { redirect, type Handle } from '@sveltejs/kit';
import { SESSION_COOKIE, verifyToken } from '$lib/server/auth';
import { resolveSessionUser } from '$lib/server/db/accounts';
import { fromOldAddress } from '$lib/moved';

const PUBLIC_PATHS = ['/login', '/forgot-password', '/reset-password'];

/**
 * Readable by anyone: the project page at the root, the demo, and the notes.
 *
 * The demo is the whole play-along page with no account behind it, so it must
 * be reachable without a session — but it writes nothing and has no actions, so
 * it has no business accepting anything but a read. `/notes` is the public
 * writing section: how the app works and the theory under it, all static.
 */
const PUBLIC_READ_PATHS = ['/demo', '/notes'];

export function isPublicRequest(pathname: string, method: string): boolean {
	if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;

	// Keep mutations behind the session gate wherever the page itself is open.
	if (method !== 'GET' && method !== 'HEAD') return false;

	if (pathname === '/') return true;
	return PUBLIC_READ_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export const handle: Handle = async ({ event, resolve }) => {
	const moved = fromOldAddress(event.request, event.url, event.isDataRequest);
	if (moved) return moved;

	const claim = verifyToken(event.cookies.get(SESSION_COOKIE));
	const user = await resolveSessionUser(claim);
	const authed = user !== null;
	event.locals.authed = authed;
	event.locals.userId = user?.id ?? null;
	event.locals.user = user;

	if (!authed && !isPublicRequest(event.url.pathname, event.request.method)) {
		// Preserve where they were headed so the redirect after login is not jarring.
		const next = event.url.pathname + event.url.search;
		redirect(303, `/login?next=${encodeURIComponent(next)}`);
	}

	return resolve(event);
};
