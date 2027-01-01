<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import ArtistPortrait from '$lib/components/ArtistPortrait.svelte';
	import ChartEditor from '$lib/components/ChartEditor.svelte';
	import SongRow from '$lib/components/SongRow.svelte';
	import { filingLetter, shelveByArtist, type Shelf } from '$lib/curriculum/artists';
	import { portraitOf } from '$lib/portraits.svelte';
	import { CHART_CATEGORIES, realiseChart, type ChartCategory } from '$lib/curriculum/charts';
	import { browseSongs, type BookSort } from '$lib/curriculum/songbook';
	import { GROOVES } from '$lib/audio/groove';
	import { formatKey, parseKey } from '$lib/music/key';
	import type { SongbookEntry } from './+page.server';

	let { data, form } = $props();
	const entries = $derived(data.entries as SongbookEntry[]);
	let search = $state('');
	let category = $state<ChartCategory | 'all'>('all');
	let key = $state('all');
	let groove = $state('all');
	let readyOnly = $state(false);
	let sort = $state<BookSort>('title');
	let searchInput = $state<HTMLInputElement>();
	let editorPanel = $state<HTMLElement>();
	let returnFocus: HTMLElement | null = null;
	let artistOrder = $state<'az' | 'songs'>('az');
	const categories = $derived(
		(Object.keys(CHART_CATEGORIES) as ChartCategory[]).filter((c) =>
			entries.some((entry) => entry.category === c)
		)
	);
	const grooves = $derived(
		GROOVES.filter((g) => entries.some((entry) => entry.defaultGroove === g.id))
	);
	const KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
	const keysInBook = $derived(KEYS.filter((k) => entries.some((entry) => entry.defaultKey === k)));
	const keyLabel = (name: string) => formatKey(parseKey(name));
	const shown = $derived(
		browseSongs(entries, { search, category, artist: 'all', key, groove, readyOnly, sort })
	);
	const extraCount = $derived(Number(key !== 'all') + Number(groove !== 'all') + Number(readyOnly));
	const filtered = $derived(Boolean(search.trim()) || category !== 'all' || extraCount > 0);
	function clearFilters() {
		search = '';
		category = 'all';
		key = groove = 'all';
		readyOnly = false;
	}

	/*
	 * Which view, and which artist, live in the address, so that Back does what
	 * it says and a reload after an edit comes back to the same place.
	 */
	const view = $derived(page.url.searchParams.get('view') === 'songs' ? 'songs' : 'artists');
	const everyShelf = $derived(shelveByArtist(entries));
	const opened = $derived(
		everyShelf.find((shelf) => shelf.key === page.url.searchParams.get('artist'))
	);
	const shelfFor = $derived(
		new Map(everyShelf.flatMap((shelf) => shelf.songs.map((song) => [song.slug, shelf])))
	);
	const shelves = $derived.by(() => {
		const found = shelveByArtist(shown);
		return artistOrder === 'az'
			? found
			: found.sort(
					(a, b) =>
						Number(a.kind !== 'artist') - Number(b.kind !== 'artist') ||
						b.songs.length - a.songs.length
				);
	});
	const artistCount = $derived(shelves.filter((shelf) => shelf.kind === 'artist').length);

	type Section<T> = { id: string; title: string; items: T[] };
	function sectionsOf<T>(items: T[], titleOf: (item: T) => string): Section<T>[] {
		const out: Section<T>[] = [];
		for (const item of items) {
			const title = titleOf(item);
			const last = out.at(-1);
			if (last?.title === title) last.items.push(item);
			else out.push({ id: `shelf-${out.length}`, title, items: [item] });
		}
		return out;
	}
	/*
	 * The wall is one run of tiles rather than a block per letter, which would
	 * leave most rows half empty. The first tile of each letter carries its tag.
	 */
	const letterStarts = $derived.by(() => {
		const starts = new Map<string, string>();
		if (artistOrder !== 'az') return starts;
		let last = '';
		for (const shelf of shelves) {
			if (shelf.kind !== 'artist' || shelf.letter === last) continue;
			last = shelf.letter;
			starts.set(shelf.key, shelf.letter);
		}
		return starts;
	});
	const letterId = (letter: string) => `letter-${letter === '#' ? 'other' : letter}`;
	const songSections = $derived.by(() => {
		if (sort === 'artist')
			return sectionsOf(
				shelveByArtist(shown).flatMap((shelf) => shelf.songs),
				(song) => shelfFor.get(song.slug)!.name
			);
		return sectionsOf(shown, (song) =>
			sort === 'title' ? song.name.charAt(0).toLocaleUpperCase() : ''
		);
	});

	type Refused = {
		problems?: string[];
		id?: string;
		name?: string;
		artist?: string;
		text?: string;
		key?: string;
		mode?: string;
		bpm?: number;
		groove?: string;
		notes?: string;
		lyrics?: string[][];
	};
	// Seed a draft once; closing it clears the server's previous refusal.
	// svelte-ignore state_referenced_locally
	let refused = $state<Refused | null>((form as Refused | null) ?? null);
	// svelte-ignore state_referenced_locally
	let editing = $state<SongbookEntry | null>(
		entries.find((entry) =>
			refused?.id ? entry.id === refused.id : entry.slug === page.url.searchParams.get('edit')
		) ?? null
	);
	// svelte-ignore state_referenced_locally
	let writing = $state(Boolean(refused) && !refused?.id);
	const open = $derived(writing || editing !== null);
	function asTyped(entry: SongbookEntry): string {
		return realiseChart(entry, entry.defaultKey ?? 'C')
			.rows.map((row) => row.map((bar) => bar.chords.map((c) => c.symbol).join(' ')).join(' | '))
			.join('\n');
	}
	const editorInitial = $derived(
		refused ??
			(editing
				? {
						name: editing.name,
						artist: editing.artist,
						text: asTyped(editing),
						key: editing.defaultKey ?? 'C',
						mode: editing.mode,
						bpm: editing.defaultBpm,
						groove: editing.defaultGroove,
						lyrics: editing.lyrics,
						notes: editing.notes === 'Yours.' ? '' : editing.notes
					}
				: null)
	);
	async function startEditing(entry: SongbookEntry | null, event: MouseEvent) {
		returnFocus = event.currentTarget as HTMLElement;
		refused = null;
		editing = entry;
		writing = !entry;
		await tick();
		editorPanel?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
		editorPanel?.scrollIntoView({ block: 'start' });
	}
	async function close() {
		writing = false;
		editing = null;
		refused = null;
		await tick();
		if (returnFocus?.isConnected) returnFocus.focus();
		else searchInput?.focus();
	}
	function focusSearch(event: KeyboardEvent) {
		if (
			open ||
			event.defaultPrevented ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.key !== '/'
		)
			return;
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable || target.closest('input, textarea, select, button'))
		)
			return;
		event.preventDefault();
		searchInput?.focus();
	}
</script>

<svelte:head><title>Songbook · Roundel</title></svelte:head>
<svelte:window onkeydown={focusSearch} />
<main class="songbook">
	<header class="book-header">
		<div>
			<p class="eyebrow">Your repertoire</p>
			<h1>Songbook</h1>
			<p class="intro">Find a song. Make it yours. Play.</p>
		</div>
		{#if !open}<button type="button" class="primary" onclick={(event) => startEditing(null, event)}
				><span aria-hidden="true">＋</span> Add a chart</button
			>{:else}<button type="button" class="secondary" onclick={close}>← Back to songs</button>{/if}
	</header>
	{#if open}
		<section class="editor-panel" bind:this={editorPanel} aria-label="Chart editor">
			{#if editing && !editing.id}<p class="copy-note">
					This is a built-in chart. Save your changes as a personal copy in Yours.
				</p>{/if}
			{#key editing?.slug ?? 'new'}<ChartEditor
					keys={KEYS}
					{keyLabel}
					initialKey={editing?.defaultKey ?? 'C'}
					initial={editorInitial}
					editing={editing?.id ? { id: editing.id, name: editing.name } : null}
					onCancel={close}
				/>{/key}
			{#if refused?.problems?.length}<div role="alert" class="save-error">
					<p>Couldn't save your chart</p>
					<ul>
						{#each refused.problems as problem, index (index)}<li>{problem}</li>{/each}
					</ul>
				</div>{/if}
		</section>
	{:else}
		{#if opened}
			<section class="artist" aria-label={opened.name}>
				<a class="back" href={view === 'songs' ? '?view=songs' : page.url.pathname}>← All artists</a
				>
				<div class="artist-head">
					<div class="artist-face">
						<ArtistPortrait name={opened.name} kind={opened.kind} />
					</div>
					<div>
						<h2>{opened.name}</h2>
						<p class="artist-count">
							{opened.songs.length}
							{opened.songs.length === 1 ? 'song' : 'songs'} · {opened.ready} ready to play
						</p>
						{#if portraitOf(opened.name)}
							{@const photo = portraitOf(opened.name)!}
							<p class="credit">
								Photo: <a href={photo.file} target="_blank" rel="noreferrer"
									>{photo.credit || 'Wikimedia Commons'}{photo.license
										? `, ${photo.license}`
										: ''}</a
								>
								· <a href={photo.article} target="_blank" rel="noreferrer">Wikipedia</a>
							</p>
						{/if}
					</div>
				</div>
				<ul class="songs">
					{#each opened.songs as entry (entry.slug)}
						<SongRow {entry} shelf={opened} onedit={startEditing} />
					{/each}
				</ul>
			</section>
		{:else}
			<nav class="views" aria-label="Browse by">
				<a href={page.url.pathname} aria-current={view === 'artists' ? 'page' : undefined}
					>Artists</a
				>
				<a href="?view=songs" aria-current={view === 'songs' ? 'page' : undefined}>All songs</a>
			</nav>
			<section class="browse" aria-label="Find songs">
				<div class="search-wrap">
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg
					>
					<input
						bind:this={searchInput}
						type="search"
						bind:value={search}
						placeholder="Search by song, artist or notes…"
						aria-label="Search by song, artist or notes"
					/>
					{#if search}<button
							class="clear-search"
							type="button"
							onclick={() => {
								search = '';
								searchInput?.focus();
							}}
							aria-label="Clear search">×</button
						>{:else}<kbd aria-hidden="true">/</kbd>{/if}
				</div>
				<div class="browse-controls">
					<div class="categories" role="group" aria-label="Song category">
						<button
							type="button"
							aria-pressed={category === 'all'}
							onclick={() => (category = 'all')}>Everything <span>{entries.length}</span></button
						>
						{#each categories as option (option)}<button
								type="button"
								aria-pressed={category === option}
								onclick={() => (category = option)}
								>{CHART_CATEGORIES[option]}
								<span>{entries.filter((entry) => entry.category === option).length}</span></button
							>{/each}
					</div>
					{#if view === 'songs'}<label class="sort"
							>Sort by <select bind:value={sort}
								><option value="title">Song title</option><option value="artist">Artist</option
								><option value="simplest">Simplest first</option><option value="tempo">Tempo</option
								></select
							></label
						>{:else}<label class="sort"
							>Sort by <select bind:value={artistOrder}
								><option value="az">Name</option><option value="songs">Most songs</option></select
							></label
						>{/if}
				</div>
				<details class="more-filters">
					<summary
						>More filters{#if extraCount}
							<span>({extraCount} active)</span>{/if}</summary
					>
					<div class="filter-fields">
						<label
							>Home key<select bind:value={key}
								><option value="all">All keys</option>{#each keysInBook as option (option)}<option
										value={option}>{keyLabel(option)}</option
									>{/each}</select
							></label
						>
						<label
							>Groove<select bind:value={groove}
								><option value="all">All grooves</option
								>{#each grooves as option (option.id)}<option value={option.id}
										>{option.name}</option
									>{/each}</select
							></label
						>
						<label class="ready-filter"
							><input type="checkbox" bind:checked={readyOnly} /> Ready to play only</label
						>
					</div>
				</details>
			</section>
			<div class="results-summary">
				<p role="status" aria-live="polite">
					{#if view === 'artists'}{artistCount}
						{artistCount === 1 ? 'artist' : 'artists'} ·{/if}
					{shown.length}
					{shown.length === 1 ? 'song' : 'songs'}{#if filtered}
						of {entries.length}{/if}
				</p>
				{#if filtered}<button class="text-button" type="button" onclick={clearFilters}
						>Clear filters</button
					>{/if}
			</div>
			{#if shown.length === 0}
				<div class="empty">
					<h2>No songs found</h2>
					<p>Try another song or artist, or clear your filters to see the whole songbook.</p>
					<button type="button" class="secondary" onclick={clearFilters}>Show all songs</button>
				</div>
			{:else if view === 'artists'}
				{#if letterStarts.size > 6}
					<nav class="letters" aria-label="Jump to letter">
						{#each letterStarts.values() as letter (letter)}<a href={`#${letterId(letter)}`}
								>{letter}</a
							>{/each}
					</nav>
				{/if}
				<ul class="wall">
					{#each shelves as shelf (shelf.key)}
						{@const letter = letterStarts.get(shelf.key)}
						<li id={letter ? letterId(letter) : undefined}>
							<a href={`?artist=${encodeURIComponent(shelf.key)}`}>
								<ArtistPortrait name={shelf.name} kind={shelf.kind} />
								<span class="wall-name">{shelf.name}</span>
								<span class="wall-count"
									>{shelf.songs.length}
									{shelf.songs.length === 1 ? 'song' : 'songs'}{shelf.ready
										? ` · ${shelf.ready} ready`
										: ''}</span
								>
							</a>
							{#if letter}<span class="letter-tag" aria-hidden="true">{letter}</span>{/if}
						</li>
					{/each}
				</ul>
				{#if search.trim()}
					<h2 class="section-title">Matching songs</h2>
					<ul class="songs">
						{#each shown as entry (entry.slug)}
							<SongRow {entry} shelf={shelfFor.get(entry.slug)!} onedit={startEditing} />
						{/each}
					</ul>
				{/if}
				<p class="credit">
					Photos from Wikimedia Commons. Open an artist to see who took theirs, and under which
					licence.
				</p>
			{:else}
				{#each songSections as section (section.id)}
					{#if section.title}<h2 class="section-title">{section.title}</h2>{/if}
					<ul class="songs">
						{#each section.items as entry (entry.slug)}
							<SongRow {entry} shelf={shelfFor.get(entry.slug)!} onedit={startEditing} />
						{/each}
					</ul>
				{/each}
			{/if}
		{/if}
	{/if}
</main>

<style>
	.songbook {
		max-width: 1320px;
		margin: 0 auto;
		padding: clamp(1.25rem, 4vw, 3rem) clamp(1rem, 3vw, 2.5rem) 4rem;
	}
	.book-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		margin-bottom: 2rem;
	}
	.eyebrow {
		color: var(--color-ink-dim);
		font: 0.7rem var(--font-mono);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		margin-bottom: 0.4rem;
	}
	h1 {
		font-size: clamp(2rem, 4vw, 3rem);
		font-weight: 600;
		letter-spacing: -0.045em;
		line-height: 1.1;
	}
	.intro {
		color: var(--color-ink-muted);
		font-size: 0.9rem;
		margin-top: 0.65rem;
	}
	button,
	summary {
		cursor: pointer;
	}
	.primary,
	.secondary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 44px;
		border-radius: 0.4rem;
		padding: 0.65rem 1rem;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.primary {
		background: var(--color-ink);
		color: var(--color-ground);
	}
	.primary:hover {
		background: var(--color-ink-muted);
	}
	.secondary {
		border: 1px solid var(--color-ground-line);
		color: var(--color-ink);
	}
	.secondary:hover {
		background: var(--color-ground-raised);
	}
	.browse {
		border-bottom: 1px solid var(--color-ground-line);
	}
	.search-wrap {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		padding: 0.55rem 1rem;
		background: var(--color-ground-raised);
		border: 1px solid var(--color-ground-line);
		border-radius: 0.5rem;
	}
	.search-wrap:focus-within {
		border-color: var(--color-ink-muted);
		outline: 2px solid var(--color-ink);
		outline-offset: 3px;
	}
	.search-wrap svg {
		width: 22px;
		height: 22px;
		flex-shrink: 0;
		color: var(--color-ink-muted);
	}
	.search-wrap input {
		width: 100%;
		min-width: 0;
		min-height: 40px;
		background: transparent;
		font-size: 1rem;
		color: var(--color-ink);
	}
	.search-wrap input:focus-visible {
		outline: none;
	}
	.search-wrap input::placeholder {
		color: var(--color-ink-dim);
	}
	.search-wrap input::-webkit-search-cancel-button {
		display: none;
	}
	kbd {
		border: 1px solid var(--color-ground-line);
		border-radius: 0.2rem;
		padding: 0.05rem 0.45rem;
		color: var(--color-ink-dim);
		font-size: 0.8rem;
	}
	.clear-search {
		min-width: 40px;
		min-height: 40px;
		font-size: 1.5rem;
		color: var(--color-ink-muted);
	}
	.browse-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem 1.5rem;
		margin-top: 1.25rem;
	}
	.categories {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 1rem;
	}
	.categories button {
		min-height: 44px;
		border-bottom: 2px solid transparent;
		color: var(--color-ink-muted);
		font-size: 0.85rem;
		padding: 0.6rem 0;
	}
	.categories button[aria-pressed='true'] {
		color: var(--color-ink);
		border-bottom-color: var(--color-ink);
	}
	.categories button:hover {
		color: var(--color-ink);
	}
	.categories span {
		margin-left: 0.2rem;
		font: 0.65rem var(--font-mono);
		color: var(--color-ink-dim);
	}
	.sort {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.75rem;
		color: var(--color-ink-dim);
	}
	select {
		min-height: 44px;
		color: var(--color-ink);
		border: 1px solid var(--color-ground-line);
		border-radius: 0.3rem;
		background: var(--color-ground-raised);
		padding: 0.45rem 0.6rem;
		font-size: 0.8rem;
		max-width: 100%;
	}
	.more-filters {
		padding: 0.65rem 0;
	}
	.more-filters summary {
		width: fit-content;
		padding: 0.35rem 0;
		color: var(--color-ink-muted);
		font-size: 0.75rem;
	}
	.filter-fields {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		padding: 0.7rem 0 0.5rem;
	}
	.filter-fields label {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		font-size: 0.75rem;
		color: var(--color-ink-muted);
		flex: 1 1 150px;
		min-width: 0;
	}
	.filter-fields .ready-filter {
		flex-direction: row;
		align-items: center;
		min-height: 44px;
		align-self: end;
	}
	.ready-filter input {
		width: 18px;
		height: 18px;
		accent-color: var(--color-ink);
	}
	.results-summary {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 54px;
		gap: 1rem;
		font: 0.7rem var(--font-mono);
		color: var(--color-ink-dim);
	}
	.text-button {
		min-height: 44px;
		color: var(--color-ink-muted);
		text-decoration: underline;
		font-size: 0.75rem;
	}
	.text-button:hover {
		color: var(--color-ink);
	}
	.views {
		display: flex;
		gap: 0.25rem;
		margin-bottom: 1rem;
	}
	.views a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 1rem;
		border: 1px solid var(--color-ground-line);
		border-radius: 0.4rem;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--color-ink-muted);
	}
	.views a[aria-current='page'] {
		background: var(--color-ink);
		border-color: var(--color-ink);
		color: var(--color-ground);
	}
	.section-title {
		scroll-margin-top: 1rem;
		margin: 1.25rem 0 0.6rem;
		padding-bottom: 0.4rem;
		border-bottom: 1px solid var(--color-ground-line);
		font: 0.75rem var(--font-mono);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-ink-muted);
	}
	.letters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem;
	}
	.letters a {
		display: grid;
		place-items: center;
		min-width: 32px;
		min-height: 36px;
		border-radius: 0.3rem;
		font: 0.75rem var(--font-mono);
		color: var(--color-ink-muted);
	}
	.letters a:hover {
		background: var(--color-ground-raised);
		color: var(--color-ink);
	}
	.wall {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(108px, 1fr));
		gap: 1rem 0.75rem;
		margin-top: 0.75rem;
	}
	.wall li {
		min-width: 0;
		position: relative;
		scroll-margin-top: 1rem;
	}
	.letter-tag {
		position: absolute;
		top: 0.25rem;
		left: 0.25rem;
		min-width: 1.4rem;
		padding: 0.1rem 0.3rem;
		border-radius: 0.25rem;
		background: var(--color-ink);
		color: var(--color-ground);
		font: 600 0.7rem var(--font-mono);
		text-align: center;
		pointer-events: none;
	}
	.wall a {
		display: block;
	}
	.wall a:hover .wall-name {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.wall-name {
		display: block;
		margin-top: 0.4rem;
		font-size: 0.8rem;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.wall-count {
		display: block;
		margin-top: 0.15rem;
		font: 0.65rem var(--font-mono);
		color: var(--color-ink-dim);
	}
	.back {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-size: 0.8rem;
		color: var(--color-ink-muted);
	}
	.artist-head {
		display: flex;
		align-items: flex-end;
		gap: 1.5rem;
		padding: 0.5rem 0 1.5rem;
		border-bottom: 1px solid var(--color-ground-line);
	}
	.artist-face {
		width: clamp(110px, 28vw, 240px);
		flex-shrink: 0;
	}
	.artist-head h2 {
		font-size: clamp(1.5rem, 3.5vw, 2.5rem);
		font-weight: 600;
		letter-spacing: -0.03em;
		line-height: 1.15;
		overflow-wrap: anywhere;
	}
	.artist-count {
		margin-top: 0.5rem;
		font-size: 0.85rem;
		color: var(--color-ink-muted);
	}
	.credit {
		margin-top: 0.75rem;
		font-size: 0.7rem;
		color: var(--color-ink-dim);
		overflow-wrap: anywhere;
	}
	.credit a {
		text-decoration: underline;
	}
	.empty {
		padding: 3.5rem 0;
		max-width: 460px;
	}
	.empty h2 {
		font-size: 1.35rem;
		font-weight: 600;
	}
	.empty p {
		color: var(--color-ink-muted);
		margin: 0.65rem 0 1.25rem;
		line-height: 1.6;
	}
	.editor-panel {
		scroll-margin-top: 1rem;
		border-top: 1px solid var(--color-ground-line);
		padding-top: 1.5rem;
	}
	.copy-note {
		color: var(--color-ink-muted);
		font-size: 0.85rem;
		padding-bottom: 1.25rem;
	}
	.save-error {
		margin-top: 1rem;
		border: 1px solid var(--color-ground-line);
		padding: 1rem;
		font-size: 0.85rem;
	}
	@media (max-width: 700px) {
		.book-header {
			align-items: flex-start;
		}
		.primary,
		.secondary {
			font-size: 0.75rem;
			padding: 0.6rem 0.75rem;
		}
		.intro {
			max-width: 180px;
			font-size: 0.8rem;
		}
		.search-wrap {
			gap: 0.5rem;
			padding: 0.45rem 0.65rem;
		}
		.search-wrap input {
			font-size: 0.85rem;
		}
		kbd {
			display: none;
		}
		.categories {
			gap: 0.05rem 0.85rem;
		}
		.sort {
			margin-top: 0.25rem;
		}
		.wall {
			grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
			gap: 0.85rem 0.5rem;
		}
		.wall-name {
			font-size: 0.72rem;
		}
	}
</style>
