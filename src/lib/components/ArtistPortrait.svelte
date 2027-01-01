<script lang="ts">
	import { initials, type ShelfKind } from '$lib/curriculum/artists';
	import { portraitOf, wantPortrait } from '$lib/portraits.svelte';

	/**
	 * A square for a shelf: the artist's photograph, or their initials until one
	 * arrives and for good where there is none. Only asks once it is nearly on
	 * screen, so a long songbook does not look two hundred people up at once.
	 */
	let { name, kind = 'artist' }: { name: string; kind?: ShelfKind } = $props();

	const portrait = $derived(kind === 'artist' ? portraitOf(name) : null);
	let broken = $state('');
	const mark = { artist: '', traditional: '𝄞', patterns: '↻', unknown: '?' };

	function whenNear(node: HTMLElement, artist: string) {
		if (kind !== 'artist') return;
		const observer = new IntersectionObserver(
			([seen]) => {
				if (!seen.isIntersecting) return;
				wantPortrait(artist);
				observer.disconnect();
			},
			{ rootMargin: '300px' }
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
</script>

{#key name}<span class="portrait" use:whenNear={name} aria-hidden="true">
		<span class="initials">{kind === 'artist' ? initials(name) : mark[kind]}</span>
		{#if portrait && broken !== portrait.src}<img
				src={portrait.src}
				alt=""
				loading="lazy"
				referrerpolicy="no-referrer"
				onerror={() => (broken = portrait.src)}
			/>{/if}
	</span>{/key}

<style>
	.portrait {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		aspect-ratio: 1;
		overflow: hidden;
		container-type: inline-size;
		background: var(--color-ground-raised);
		border: 1px solid var(--color-ground-line);
		border-radius: 0.4rem;
	}
	.initials {
		font-size: 30cqw;
		font-weight: 600;
		letter-spacing: -0.03em;
		color: var(--color-ink-dim);
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		/* Faces sit high in most photographs. */
		object-position: 50% 20%;
	}
</style>
