<script lang="ts">
	import ArtistPortrait from '$lib/components/ArtistPortrait.svelte';
	import { CHART_CATEGORIES } from '$lib/curriculum/charts';
	import type { Shelf } from '$lib/curriculum/artists';
	import { GROOVES } from '$lib/audio/groove';
	import { formatKey, parseKey } from '$lib/music/key';
	import type { SongbookEntry } from '../../routes/songbook/+page.server';

	/** One tune in a list: its face, what it is, and the two things to do with it. */
	let {
		entry,
		shelf,
		onedit
	}: {
		entry: SongbookEntry;
		shelf: Pick<Shelf<SongbookEntry>, 'name' | 'kind'>;
		onedit: (entry: SongbookEntry, event: MouseEvent) => void;
	} = $props();

	let confirming = $state<string | null>(null);
	const keyLabel = (name: string) => formatKey(parseKey(name));
	const grooveName = (id: string) => GROOVES.find((g) => g.id === id)?.name ?? id;
	const homeKey = (entry: SongbookEntry) =>
		entry.defaultKey
			? `${keyLabel(entry.defaultKey)}${entry.mode === 'minor' ? ' minor' : ''}`
			: 'Any key';
</script>

<li class="song">
	<div class="song-row">
		<div class="song-face">
			<ArtistPortrait name={shelf.name} kind={shelf.kind} />
		</div>
		<div class="song-title">
			<a href={`/backing?chart=${encodeURIComponent(entry.slug)}`}>{entry.name}</a>
			<p>
				{entry.artist ||
					(entry.category === 'form' || entry.category === 'cycle'
						? 'Practice pattern'
						: 'Artist not set')}
				{#if entry.id || entry.artist !== 'Traditional'}
					<span class="source">· {entry.id ? 'Yours' : CHART_CATEGORIES[entry.category]}</span>
				{/if}
			</p>
		</div>
		<div class="song-key">{homeKey(entry)}</div>
		<div class="song-groove">
			{grooveName(entry.defaultGroove)}<span>{entry.defaultBpm} BPM · {entry.bars} bars</span>
		</div>
		<div class="song-readiness">
			{#if entry.ready}<span>✓ Ready</span>{:else}<span class="learn">To explore</span>{/if}
		</div>
		<div class="song-actions">
			<button
				type="button"
				class="edit-button"
				aria-label={entry.id ? `Edit ${entry.name}` : `Edit a copy of ${entry.name}`}
				onclick={(event) => onedit(entry, event)}>{entry.id ? 'Edit' : 'Edit a copy'}</button
			><a
				class="play-button"
				href={`/backing?chart=${encodeURIComponent(entry.slug)}`}
				aria-label={`Play ${entry.name}`}>Play <span aria-hidden="true">→</span></a
			>
		</div>
	</div>
	<details class="song-details">
		<summary>Chart details</summary>
		<div class="detail-content">
			<p>{entry.notes === 'Yours.' ? 'Your personal chart.' : entry.notes}</p>
			{#if entry.wants.length}<p>
					Chords to explore: {entry.wants.join(', ')}. You can play this song now.
				</p>{/if}{#if entry.published}<p>Published {entry.published}.</p>{/if}
			{#if entry.id}{#if confirming === entry.id}<form
						method="POST"
						action="?/remove"
						class="delete-confirm"
					>
						<input type="hidden" name="id" value={entry.id} /><span>Delete this chart?</span><button
							class="secondary"
							type="submit">Delete chart</button
						><button type="button" class="text-button" onclick={() => (confirming = null)}
							>Keep chart</button
						>
					</form>{:else}<button
						type="button"
						class="text-button"
						onclick={() => (confirming = entry.id ?? null)}>Delete chart…</button
					>{/if}{/if}
		</div>
	</details>
</li>

<style>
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
	.secondary {
		border: 1px solid var(--color-ground-line);
		color: var(--color-ink);
	}
	.secondary:hover {
		background: var(--color-ground-raised);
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
	button,
	summary {
		cursor: pointer;
	}
	.song-row {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) 100px 145px 105px 180px;
		gap: 1rem;
		align-items: center;
	}
	.song {
		border-bottom: 1px solid var(--color-ground-line);
		padding: 0.8rem 0.75rem 0.2rem;
	}
	.song:hover,
	.song:focus-within {
		background: color-mix(in oklab, var(--color-ground-raised) 60%, transparent);
	}
	.song-title {
		min-width: 0;
	}
	.song-title a {
		display: inline-block;
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.song-title a:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.song-title p {
		margin-top: 0.25rem;
		color: var(--color-ink-muted);
		font-size: 0.75rem;
		overflow-wrap: anywhere;
	}
	.source,
	.learn {
		color: var(--color-ink-dim);
	}
	.song-key,
	.song-groove {
		font-size: 0.8rem;
		color: var(--color-ink-muted);
	}
	.song-groove span {
		display: block;
		margin-top: 0.2rem;
		font: 0.65rem var(--font-mono);
		color: var(--color-ink-dim);
	}
	.song-readiness {
		font-size: 0.75rem;
	}
	.song-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.5rem;
	}
	.edit-button,
	.play-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-height: 44px;
		border-radius: 0.3rem;
		font-size: 0.75rem;
		white-space: nowrap;
	}
	.edit-button {
		color: var(--color-ink-muted);
		padding: 0.4rem 0.5rem;
	}
	.edit-button:hover {
		color: var(--color-ink);
		background: var(--color-ground-overlay);
	}
	.play-button {
		border: 1px solid var(--color-ground-line);
		color: var(--color-ink);
		padding: 0.4rem 0.75rem;
	}
	.play-button:hover {
		background: var(--color-ground-overlay);
		border-color: var(--color-ink-dim);
	}
	.song-details summary {
		width: fit-content;
		color: var(--color-ink-dim);
		font-size: 0.68rem;
		padding: 0.45rem 0;
	}
	.song-details summary:hover {
		color: var(--color-ink-muted);
	}
	.detail-content {
		padding: 0.5rem 0 0.75rem;
		max-width: 780px;
		font-size: 0.85rem;
		color: var(--color-ink-muted);
		line-height: 1.6;
	}
	.detail-content p + p {
		margin-top: 0.5rem;
	}
	.delete-confirm {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
		margin-top: 0.5rem;
	}
	@media (max-width: 1050px) {
		.song-row {
			grid-template-columns: 44px minmax(0, 1fr) 85px 125px 175px;
		}
		.song-face {
			grid-row: 1 / 3;
		}
		.song-readiness {
			grid-column: 2;
			font-size: 0.68rem;
		}
		.song-actions {
			grid-column: 5;
			grid-row: 1;
		}
	}
	@media (max-width: 700px) {
		.song {
			padding: 1rem 0 0.35rem;
		}
		.song-row {
			grid-template-columns: 44px minmax(0, 1fr) auto;
			gap: 0.5rem 0.75rem;
		}
		.song-face {
			grid-column: 1;
			grid-row: 1;
		}
		.song-title {
			grid-column: 2 / -1;
		}
		.song-key {
			grid-column: 2;
			grid-row: 2;
		}
		.song-groove {
			grid-column: 2;
			grid-row: 3;
			font-size: 0.75rem;
		}
		.song-groove span {
			display: inline;
			margin-left: 0.6rem;
		}
		.song-readiness {
			grid-column: 2;
			grid-row: 4;
		}
		.song-actions {
			grid-column: 3;
			grid-row: 2 / 5;
			gap: 0.25rem;
		}
		.edit-button {
			padding: 0.4rem;
		}
	}
	@media (max-width: 380px) {
		.song-actions {
			flex-direction: column-reverse;
		}
		.song-groove span {
			display: block;
			margin-left: 0;
		}
	}
</style>
