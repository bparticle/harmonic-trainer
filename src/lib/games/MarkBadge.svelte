<script lang="ts">
	import type { Marks } from './record';

	/*
	 * The three marks, as something to look at and collect.
	 *
	 * Solid once earned, a dashed place for it until then: dashed is how this
	 * app draws somewhere you have not been yet.
	 */
	let { mark, earned }: { mark: keyof Marks; earned: boolean } = $props();
</script>

<svg class="mark" class:earned viewBox="-14 -14 28 28" aria-hidden="true">
	<circle class="ground" r="12" />
	{#if mark === 'clean'}
		<path class="stroke" d="M-5 0.5L-1.5 4L5.5 -3.5" />
	{:else if mark === 'unaided'}
		<!-- A key with nothing written on it. -->
		<path class="stroke" d="M-4 -6.5V6.5H4V-6.5" />
		<path class="fill" d="M-1.8 -7H1.8V0.5H-1.8Z" />
	{:else}
		<path class="stroke" d="M-5 -5L0 0L-5 5M1 -5L6 0L1 5" />
	{/if}
</svg>

<style>
	.mark {
		width: 1.75rem;
		height: 1.75rem;
		--on: var(--color-ink-dim);
	}

	.mark.earned {
		--on: var(--color-ground);
	}

	.ground {
		fill: none;
		stroke: var(--color-ink-dim);
		stroke-dasharray: 3.4 2.9;
		stroke-width: 1.2;
	}

	.earned .ground {
		fill: var(--color-ink);
		stroke: var(--color-ink);
		stroke-dasharray: none;
	}

	.stroke {
		fill: none;
		stroke: var(--on);
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-width: 2;
	}

	.fill {
		fill: var(--on);
	}
</style>
