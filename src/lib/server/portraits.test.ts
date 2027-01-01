import { describe, expect, it, vi } from 'vitest';
import { findPortraits, pickPage, titlesFor } from './portraits';

const picture = { thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' }, pageimage: 'X.jpg' };

describe('artist portraits', () => {
	it('asks for the first writer of a shared credit, in the likely spellings', () => {
		const titles = titlesFor('James F. Hanley / Ballard MacDonald');
		expect(titles[0]).toBe('James F. Hanley');
		expect(titles.join()).not.toContain('Ballard');
		expect(titlesFor('Martha And The Vandellas')).toContain('Martha and the Vandellas');
		expect(titlesFor('Jimmy Van-Heusen')).toContain('Jimmy Van Heusen');
		expect(titlesFor('Lennon / McCartney')).toEqual(['Lennon–McCartney']);
		expect(titlesFor('  ')).toEqual([]);
	});

	it('only believes a page about somebody who makes music', () => {
		const pages = [
			{ title: 'Prince', description: 'Male ruler or member of a royal family', ...picture },
			{ title: 'Prince (musician)', description: 'American musician (1958–2016)', ...picture }
		];
		expect(pickPage(['Prince', 'Prince (musician)'], { query: { pages } })?.title).toBe(
			'Prince (musician)'
		);
		const work = [{ title: 'Layla', description: 'Song by the band Derek', ...picture }];
		expect(pickPage(['Layla'], { query: { pages: work } })).toBeNull();
	});

	it('follows redirects, and does not swap a pictureless artist for a namesake', () => {
		const answer = {
			query: {
				redirects: [{ from: 'Beatles', to: 'The Beatles' }],
				pages: [{ title: 'The Beatles', description: 'English rock band', ...picture }]
			}
		};
		expect(pickPage(['Beatles'], answer)?.title).toBe('The Beatles');

		const pages = [
			{ title: 'Jo', description: 'British singer' },
			{ title: 'Jo (band)', description: 'Danish band', ...picture }
		];
		expect(pickPage(['Jo', 'Jo (band)'], { query: { pages } })?.title).toBe('Jo');
	});

	const reply = (body: unknown) => new Response(JSON.stringify(body));

	it('asks about several artists at once, returns credits, and remembers', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(
				reply({
					query: {
						pages: [
							{ title: 'Nina Simone', description: 'American singer', ...picture },
							{ title: 'Bill Evans', description: 'American jazz pianist' }
						]
					}
				})
			)
			.mockResolvedValueOnce(
				reply({
					query: {
						pages: [
							{
								title: 'File:X.jpg',
								imageinfo: [
									{
										descriptionurl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
										extmetadata: {
											Artist: { value: '<a href="#">A. Photographer</a>' },
											LicenseShortName: { value: 'CC BY-SA 4.0' }
										}
									}
								]
							}
						]
					}
				})
			);

		const names = ['Nina Simone', 'Bill Evans'];
		const first = await findPortraits(names, fetcher);
		expect(first['Nina Simone']).toMatchObject({
			credit: 'A. Photographer',
			license: 'CC BY-SA 4.0'
		});
		expect(first['Bill Evans']).toBeNull();
		expect(await findPortraits(names, fetcher)).toEqual(first);
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('falls back to the Wikidata picture when the article has none to show', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(
				reply({
					query: {
						pages: [
							{
								title: 'Pink Floyd',
								description: 'English rock band',
								pageprops: { wikibase_item: 'Q2306' }
							}
						]
					}
				})
			)
			.mockResolvedValueOnce(
				reply({
					entities: {
						Q2306: { claims: { P18: [{ mainsnak: { datavalue: { value: 'Floyd_1968.jpg' } } }] } }
					}
				})
			)
			.mockResolvedValueOnce(
				reply({
					query: {
						pages: [
							{
								title: 'File:Floyd 1968.jpg',
								imageinfo: [{ thumburl: 'https://upload.wikimedia.org/floyd.jpg' }]
							}
						]
					}
				})
			);

		const found = await findPortraits(['Pink Floyd'], fetcher);
		expect(found['Pink Floyd']?.src).toBe('https://upload.wikimedia.org/floyd.jpg');
	});

	it('waits when told to, and does not remember a failure as an answer', async () => {
		const fetcher = vi.fn().mockImplementation(async () => new Response('', { status: 500 }));
		await expect(findPortraits(['Busy Day'], fetcher)).rejects.toThrow('500');
		await expect(findPortraits(['Busy Day'], fetcher)).rejects.toThrow('500');
		expect(fetcher).toHaveBeenCalledTimes(2);

		const slowed = vi
			.fn()
			.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '0.01' } }))
			.mockImplementation(async () => reply({ query: { pages: [] } }));
		expect(await findPortraits(['Slow Day'], slowed)).toEqual({ 'Slow Day': null });
	});
});
