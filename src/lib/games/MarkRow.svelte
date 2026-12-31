<script lang="ts">
	import MarkBadge from './MarkBadge.svelte';
	import type { Marks } from './record';
	import { MARKS, type Mark } from './replay';

	/*
	 * The three marks with their names under them, for the ends of a round. One
	 * that was just earned is stamped into the place that was waiting for it.
	 */
	let {
		marks,
		stamped = [],
		owed = []
	}: {
		marks: Marks;
		stamped?: readonly Mark[];
		/** Earned, and not stamped on yet. */
		owed?: readonly Mark[];
	} = $props();

	const NAMES: Record<Mark, string> = { clean: 'Clean', unaided: 'Unaided', quick: 'Quick' };
</script>

<ul class="mark-row" aria-label="Marks">
	{#each MARKS as mark (mark)}
		{@const earned = marks[mark] && !owed.includes(mark)}
		<li class:earned class:stamped={stamped.includes(mark)}>
			<span class="badge"><MarkBadge {mark} {earned} /></span>
			{NAMES[mark]}<span class="sr-only">{marks[mark] ? ', earned' : ', not yet'}</span>
		</li>
	{/each}
</ul>

<style>
	.mark-row {
		display: flex;
		gap: 1.2rem;
	}

	li {
		display: grid;
		justify-items: center;
		gap: 0.3rem;
		color: var(--color-ink-dim);
		font: 0.72rem var(--font-mono);
	}

	li.earned {
		color: var(--color-ink-muted);
	}

	.badge {
		position: relative;
		display: grid;
	}

	.badge :global(svg) {
		width: 2.6rem;
		height: 2.6rem;
	}

	li.stamped {
		color: var(--color-ink);
	}

	.stamped .badge :global(svg) {
		animation: stamp 260ms cubic-bezier(0.3, 0, 0.6, 1);
	}

	/* The ring the stamp leaves, once. */
	.stamped .badge::after {
		position: absolute;
		inset: 0;
		border: 2px solid var(--color-ink);
		border-radius: 50%;
		opacity: 0;
		animation: ring 420ms 200ms ease-out;
		content: '';
	}

	@keyframes stamp {
		from {
			opacity: 0;
			transform: scale(2.1) rotate(-14deg);
		}
		70% {
			opacity: 1;
			transform: scale(0.94);
		}
	}

	@keyframes ring {
		from {
			opacity: 0.9;
		}
		to {
			opacity: 0;
			transform: scale(1.6);
		}
	}
</style>
