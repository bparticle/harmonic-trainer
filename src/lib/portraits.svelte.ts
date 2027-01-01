import type { Portrait } from '$lib/server/portraits';

/**
 * The pictures this browser has been told about, asked for in batches.
 *
 * Kept in local storage so a second visit opens with faces already on it. A
 * miss is kept too, and asked again after a month in case a picture has turned
 * up; a failed request is not kept at all.
 */

const STORE = 'roundel.portraits.v1';
const MONTH = 30 * 24 * 60 * 60 * 1000;
const BATCH = 25;

type Known = { portrait: Portrait | null; at: number };

let known = $state<Record<string, Known>>({});
let restored = false;
let running = false;
const queue: string[] = [];
const asked = new Set<string>();

function restore() {
	if (restored) return;
	restored = true;
	try {
		const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, Known>;
		const fresh = Object.entries(saved).filter(([, k]) => Date.now() - k.at < MONTH);
		known = { ...Object.fromEntries(fresh), ...known };
	} catch {
		// A full or unreadable store only costs asking again.
	}
}

/** One request at a time, carrying everybody who has asked since the last. */
async function next() {
	if (running || !queue.length) return;
	running = true;
	const names = queue.splice(0, BATCH);
	const query = new URLSearchParams(names.map((name) => ['name', name]));
	try {
		const response = await fetch(`/songbook/portraits?${query}`);
		if (!response.ok) throw new Error(String(response.status));
		const { portraits } = (await response.json()) as {
			portraits: Record<string, Portrait | null>;
		};
		for (const name of names) known[name] = { portrait: portraits[name], at: Date.now() };
		try {
			localStorage.setItem(STORE, JSON.stringify(known));
		} catch {
			// Private windows and full stores: keep it for this visit only.
		}
	} catch {
		// Let the next time it scrolls into view try again.
		for (const name of names) asked.delete(name);
	}
	running = false;
	next();
}

export function portraitOf(name: string): Portrait | null {
	return known[name]?.portrait ?? null;
}

export function wantPortrait(name: string) {
	restore();
	if (known[name] || asked.has(name)) return;
	asked.add(name);
	queue.push(name);
	// A beat, so that a screenful of faces goes out as one request.
	setTimeout(next, 50);
}
