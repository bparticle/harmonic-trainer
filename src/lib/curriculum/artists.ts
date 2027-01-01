import { searchText } from './songbook';

/**
 * The songbook, shelved by who a tune is by.
 *
 * A chart's artist is free text — typed into the editor, or carried in by an
 * import — so one act arrives spelled several ways. Grouping is on a key that
 * forgives case, accents, punctuation, a leading "The" and "and" for "&", and
 * the shelf is labelled with whichever spelling is on the most songs.
 */

export type ShelfKind = 'artist' | 'traditional' | 'patterns' | 'unknown';

export type Shelf<T> = {
	key: string;
	name: string;
	kind: ShelfKind;
	/** The letter it is filed under: A–Z, or '#'. */
	letter: string;
	songs: T[];
	ready: number;
};

type Shelvable = { name: string; artist?: string; category: string; ready: boolean };

export function artistKey(artist: string): string {
	return searchText(artist)
		.replace(/\band\b/g, '&')
		.replace(/[^\p{L}\p{N}&]+/gu, ' ')
		.trim()
		.replace(/^the /, '')
		.replace(/ /g, '-');
}

export function filingLetter(name: string): string {
	const first = searchText(name).replace(/^the /, '').trim().charAt(0).toUpperCase();
	return /[A-Z]/.test(first) ? first : '#';
}

const filingName = (name: string) => name.replace(/^the /i, '');

/** The shelves that are not a person, which sit after everybody who is one. */
const OTHER: Record<Exclude<ShelfKind, 'artist'>, { key: string; name: string }> = {
	traditional: { key: 'traditional', name: 'Traditional' },
	patterns: { key: '_patterns', name: 'Practice patterns' },
	unknown: { key: '_unknown', name: 'Artist not set' }
};

function shelfOf(song: Shelvable): { key: string; name: string; kind: ShelfKind } {
	const artist = song.artist?.trim() ?? '';
	const key = artistKey(artist);
	if (key === 'traditional') return { ...OTHER.traditional, kind: 'traditional' };
	if (key) return { key, name: artist, kind: 'artist' };
	const kind = song.category === 'form' || song.category === 'cycle' ? 'patterns' : 'unknown';
	return { ...OTHER[kind], kind };
}

/** People first, A–Z ignoring "The"; the shelves that are nobody come last. */
export function shelveByArtist<T extends Shelvable>(songs: T[]): Shelf<T>[] {
	const shelves = new Map<string, Shelf<T> & { spellings: Map<string, number> }>();

	for (const song of songs) {
		const { key, name, kind } = shelfOf(song);
		let shelf = shelves.get(key);
		if (!shelf) {
			shelf = { key, name, kind, letter: '#', songs: [], ready: 0, spellings: new Map() };
			shelves.set(key, shelf);
		}
		shelf.songs.push(song);
		if (song.ready) shelf.ready += 1;
		shelf.spellings.set(name, (shelf.spellings.get(name) ?? 0) + 1);
	}

	const order: ShelfKind[] = ['artist', 'traditional', 'patterns', 'unknown'];
	return [...shelves.values()]
		.map(({ spellings, ...shelf }) => {
			const name = [...spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
			return {
				...shelf,
				name,
				letter: filingLetter(name),
				songs: shelf.songs.sort((a, b) => a.name.localeCompare(b.name))
			};
		})
		.sort(
			(a, b) =>
				order.indexOf(a.kind) - order.indexOf(b.kind) ||
				filingName(a.name).localeCompare(filingName(b.name), undefined, { sensitivity: 'base' })
		);
}

/** Up to two letters to stand in for a face. */
export function initials(name: string): string {
	const words = filingName(name)
		.split(/[\s/&-]+/)
		.filter((word) => /^[\p{L}\p{N}]/u.test(word) && word.toLowerCase() !== 'and');
	const letters =
		words.length > 1 ? [words[0], words[words.length - 1]] : [words[0] ?? name.trim()];
	return letters
		.map((word) => word.charAt(0))
		.join('')
		.toUpperCase();
}
