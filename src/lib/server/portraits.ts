import { searchText } from '$lib/curriculum/songbook';

/**
 * A picture of an artist, from Wikipedia.
 *
 * Asked from the server so the browser never tells anybody else what is in a
 * songbook. The rule is that a missing face is fine and a wrong one is not: a
 * page is only believed if it was asked for by name and describes somebody who
 * makes music, and only freely licensed pictures are taken.
 */

export type Portrait = {
	src: string;
	/** The Wikipedia article about them. */
	article: string;
	/** The file's page on Commons, which carries the licence in full. */
	file: string;
	credit: string;
	license: string;
};

const API = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const AGENT = 'RoundelSongbook/1.0 (https://github.com/bparticle/roundel)';

/** Credits an import writes that no article is titled after. */
const ALIASES: Record<string, string> = {
	'lennon / mccartney': 'Lennon–McCartney',
	'kander-ebb': 'Kander and Ebb',
	'weill-brecht': 'Kurt Weill'
};

const MUSICAL =
	/\b(singer|musician|band|composer|songwriter|songwriting|pianist|saxophonist|trumpeter|trombonist|clarinetist|guitarist|bassist|drummer|organist|vibraphonist|harmonica|entertainer|violinist|cornetist|cellist|crooner|recording artist|rapper|vocalist|lyricist|bandleader|duo|trio|quartet|group)\b/i;
/** "Song by…" mentions a band and is not one. */
const A_WORK = /\b(song|album|single|film|musical|opera)\b (by|from|written)/i;

/** How many titles, or files, Wikipedia takes in one request. */
const PER_REQUEST = 50;

/** The article titles a credit might be filed under, likeliest first. */
export function titlesFor(artist: string): string[] {
	const whole = artist.trim().replace(/\s+/g, ' ');
	const alias = ALIASES[whole.toLowerCase()];
	if (alias) return [alias];

	// A shared writing credit gets the first writer's face.
	const first = whole.split(/\s*\/\s*/)[0].replace(/[[\]{}<>#|_]/g, '');
	if (!searchText(first).trim()) return [];

	const forms = new Set([
		first,
		first.replace(/(?<= )(And|The|Of)\b/g, (word) => word.toLowerCase()),
		first.replace(/-/g, ' ')
	]);
	const kinds = ['', ' (band)', ' (musician)', ' (singer)', ' (composer)'];
	return kinds.flatMap((kind) => [...forms].map((form) => form + kind));
}

type Page = {
	title: string;
	missing?: boolean;
	description?: string;
	thumbnail?: { source: string };
	pageimage?: string;
	pageprops?: { wikibase_item?: string };
};
type Answer = {
	query?: {
		normalized?: Array<{ from: string; to: string }>;
		redirects?: Array<{ from: string; to: string }>;
		pages?: Array<
			Page & {
				imageinfo?: Array<{
					thumburl?: string;
					descriptionurl?: string;
					extmetadata?: Record<string, { value?: string } | undefined>;
				}>;
			}
		>;
	};
	/** Wikidata's shape, for the entries asked for by id. */
	entities?: Record<
		string,
		{ claims?: { P18?: Array<{ mainsnak?: { datavalue?: { value?: string } } }> } }
	>;
};

/**
 * The first title asked for that turns out to be a musician. They may have no
 * free picture, which is still an answer: do not go on to a namesake.
 */
export function pickPage(titles: string[], answer: Answer): Page | null {
	const moves = new Map(
		[...(answer.query?.normalized ?? []), ...(answer.query?.redirects ?? [])].map((m) => [
			m.from,
			m.to
		])
	);
	const pages = new Map((answer.query?.pages ?? []).map((page) => [page.title, page]));

	for (const asked of titles) {
		let title = asked;
		// Normalised, then redirected: at most a couple of hops.
		for (let hop = 0; hop < 3 && moves.has(title); hop++) title = moves.get(title)!;
		const page = pages.get(title);
		if (!page || page.missing) continue;
		const about = page.description ?? '';
		if (!MUSICAL.test(about) || A_WORK.test(about)) continue;
		return page;
	}
	return null;
}

const plain = (html: string) =>
	html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&#0?39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 120);

async function ask(
	params: Record<string, string>,
	fetcher: typeof fetch,
	api = API
): Promise<Answer> {
	const query = new URLSearchParams({
		action: 'query',
		format: 'json',
		formatversion: '2',
		...params
	});
	for (let attempt = 0; ; attempt++) {
		const response = await fetcher(`${api}?${query}`, {
			headers: { 'user-agent': AGENT },
			signal: AbortSignal.timeout(8000)
		});
		if (response.ok) return (await response.json()) as Answer;
		// Told to slow down: wait as long as it says, within reason, and try once more.
		if (response.status !== 429 || attempt) {
			throw new Error(`Wikipedia answered ${response.status}`);
		}
		const seconds = Number(response.headers.get('retry-after') ?? 1);
		await new Promise((done) => setTimeout(done, Math.min(seconds || 1, 5) * 1000));
	}
}

/** Fill requests as full as they go, never splitting one artist's titles. */
function chunks<T>(items: T[], size: (item: T) => number): T[][] {
	const out: T[][] = [];
	let room = 0;
	for (const item of items) {
		if (size(item) > room) {
			out.push([]);
			room = PER_REQUEST;
		}
		out.at(-1)!.push(item);
		room -= size(item);
	}
	return out;
}

/** Look several artists up at once; those settled are added to `settled`. */
async function lookUp(
	wanted: Array<{ artist: string; titles: string[] }>,
	settled: Map<string, Page | null>,
	fetcher: typeof fetch
) {
	for (const group of chunks(wanted, (w) => w.titles.length)) {
		const answer = await ask(
			{
				titles: group.flatMap((w) => w.titles).join('|'),
				redirects: '1',
				prop: 'pageimages|description|pageprops',
				ppprop: 'wikibase_item',
				piprop: 'thumbnail|name',
				pithumbsize: '330',
				pilicense: 'free',
				pilimit: String(PER_REQUEST)
			},
			fetcher
		);
		for (const { artist, titles } of group) {
			const page = pickPage(titles, answer);
			if (page) settled.set(artist, page);
		}
	}
}

/**
 * Plenty of articles open on a logo or a record sleeve, which is not free to
 * show. Wikidata's picture of the same subject comes from Commons, so it is.
 */
async function wikidataImages(ids: string[], fetcher: typeof fetch) {
	const images = new Map<string, string>();
	for (const group of chunks(ids, () => 1)) {
		const answer = await ask(
			{ action: 'wbgetentities', ids: group.join('|'), props: 'claims' },
			fetcher,
			WIKIDATA
		);
		for (const [id, entity] of Object.entries(answer.entities ?? {})) {
			const file = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
			if (file) images.set(id, file);
		}
	}
	return images;
}

/** A thumbnail, and who to thank for it, for each file. Keyed with spaces. */
async function filesFor(files: string[], fetcher: typeof fetch) {
	const details = new Map<string, Omit<Portrait, 'article'>>();
	for (const group of chunks(files, () => 1)) {
		const answer = await ask(
			{
				titles: group.map((file) => `File:${file}`).join('|'),
				prop: 'imageinfo',
				iiprop: 'url|extmetadata',
				iiurlwidth: '330',
				iiextmetadatafilter: 'Artist|LicenseShortName'
			},
			fetcher
		);
		for (const page of answer.query?.pages ?? []) {
			const info = page.imageinfo?.[0];
			if (!info) continue;
			details.set(page.title.replace(/^File:/, ''), {
				src: info.thumburl ?? '',
				file: info.descriptionurl ?? '',
				credit: plain(info.extmetadata?.Artist?.value ?? ''),
				license: plain(info.extmetadata?.LicenseShortName?.value ?? '')
			});
		}
	}
	return details;
}

const found = new Map<string, Portrait | null>();

/** Null means there is no picture to show. A throw means ask again later. */
export async function findPortraits(
	artists: string[],
	fetcher: typeof fetch = fetch
): Promise<Record<string, Portrait | null>> {
	const unknown = [...new Set(artists)]
		.filter((artist) => !found.has(artist))
		.map((artist) => ({ artist, titles: titlesFor(artist) }));

	if (unknown.length) {
		// The bare name is usually the article, and asking only for that puts many
		// artists in one request. The "(band)" forms are for whoever is left.
		const settled = new Map<string, Page | null>();
		const bare = (title: string) => !title.endsWith(')');
		await lookUp(
			unknown.map((u) => ({ ...u, titles: u.titles.filter(bare) })).filter((u) => u.titles.length),
			settled,
			fetcher
		);
		await lookUp(
			unknown
				.filter((u) => !settled.has(u.artist))
				.map((u) => ({ ...u, titles: u.titles.filter((t) => !bare(t)) }))
				.filter((u) => u.titles.length),
			settled,
			fetcher
		);

		const pages = [...settled.values()] as Page[];
		const fallback = await wikidataImages(
			[
				...new Set(
					pages
						.filter((page) => !page.pageimage)
						.flatMap((page) => page.pageprops?.wikibase_item ?? [])
				)
			],
			fetcher
		);
		// File names arrive with underscores or spaces; Wikipedia answers in spaces.
		const fileOf = (page: Page) =>
			(page.pageimage ?? fallback.get(page.pageprops?.wikibase_item ?? ''))?.replace(/_/g, ' ');
		const details = await filesFor([...new Set(pages.flatMap((p) => fileOf(p) ?? []))], fetcher);

		if (found.size >= 2000) found.clear();
		for (const { artist } of unknown) {
			const page = settled.get(artist);
			const detail = page ? details.get(fileOf(page) ?? '') : undefined;
			const src = page?.thumbnail?.source ?? detail?.src;
			found.set(
				artist,
				page && src
					? {
							src,
							article: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
							file: detail?.file ?? '',
							credit: detail?.credit ?? '',
							license: detail?.license ?? ''
						}
					: null
			);
		}
	}

	return Object.fromEntries(artists.map((artist) => [artist, found.get(artist) ?? null]));
}
