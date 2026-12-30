import { describe, expect, it } from 'vitest';
import { carriedFifths, fromOldAddress, NEW_ADDRESS, OLD_ADDRESS } from './moved';

const save = JSON.stringify({
	version: 2,
	strength: { C: 5, 'B♭': 3 },
	waiting: [],
	bestStreak: 9
});
const ask = (address: string, init: RequestInit = {}, isData = false) =>
	fromOldAddress(
		new Request(address, { headers: { accept: 'text/html,*/*' }, ...init }),
		new URL(address),
		isData
	);

/** Run the page's own script the way a browser at the old address would. */
async function visit(path: string, stored: string | null | 'blocked') {
	const page = await ask(OLD_ADDRESS + path)!.text();
	const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1];
	const at = new URL(OLD_ADDRESS + path);
	let went = '';
	const location = {
		pathname: at.pathname,
		search: at.search,
		hash: at.hash,
		replace: (to: string) => void (went = to)
	};
	const localStorage = {
		getItem: (key: string) => {
			if (stored === 'blocked') throw new Error('blocked');
			return key === 'roundel:fifths' ? stored : null;
		}
	};
	new Function('location', 'localStorage', script)(location, localStorage);
	return new URL(went);
}

describe('the old address', () => {
	it('leaves every other address alone', () => {
		expect(ask(`${NEW_ADDRESS}/games`)).toBeNull();
		expect(ask('http://localhost:5173/')).toBeNull();
	});

	it('hands the save over to the same page, out of sight of any server', async () => {
		const to = await visit('/songbook?key=Bb', save);
		expect(to.origin + to.pathname + to.search).toBe(`${NEW_ADDRESS}/songbook?key=Bb`);
		expect(carriedFifths(to.hash, `${OLD_ADDRESS}/`)).toBe(save);
	});

	it.each([
		['there is no save', null],
		['storage is blocked', 'blocked' as const]
	])('is a plain move when %s', async (_when, stored) => {
		expect((await visit('/notes#top', stored)).href).toBe(`${NEW_ADDRESS}/notes#top`);
	});

	it('is a redirect for anything that is not a page being opened', () => {
		const moved = [
			ask(`${OLD_ADDRESS}/api/games?a=1`, { headers: { accept: '*/*' } }),
			ask(`${OLD_ADDRESS}/api/games?a=1`, { method: 'POST' }),
			ask(`${OLD_ADDRESS}/api/games?a=1`, {}, true)
		];
		for (const answer of moved) {
			expect(answer!.status).toBe(307);
			expect(answer!.headers.get('location')).toBe(`${NEW_ADDRESS}/api/games?a=1`);
		}
	});
});

describe('a save in a link', () => {
	const hash = `#fifths=${encodeURIComponent(save)}`;

	it('only counts coming from the old address', () => {
		expect(carriedFifths(hash, `${OLD_ADDRESS}/`)).toBe(save);
		for (const sender of ['', 'https://example.com/', `${OLD_ADDRESS}.example.com/`])
			expect(carriedFifths(hash, sender)).toBeNull();
	});

	it('is refused when it is not a save', () => {
		for (const bad of ['', '%', 'nope', '5', 'null', `"${'x'.repeat(3000)}"`])
			expect(carriedFifths(`#fifths=${bad}`, `${OLD_ADDRESS}/`)).toBeNull();
		expect(carriedFifths('#top', `${OLD_ADDRESS}/`)).toBeNull();
	});
});
