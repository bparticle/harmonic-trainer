<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import { SILHOUETTES, type FleetShip } from './scene';

	/*
	 * Ships in formation, each over its own key: the black keys' ships behind,
	 * the white keys' in front, which is the way the keys themselves lie.
	 */
	let {
		ships,
		scale = 2.1,
		row = 24,
		joined
	}: {
		ships: readonly FleetShip[];
		scale?: number;
		/** How far in front of the black keys' ships the others are. */
		row?: number;
		/** The one that has just changed. */
		joined?: number;
	} = $props();

	const { keys } = keyLayout(60, 12);
</script>

{#each ships as { pc, silhouette, look, label } (pc)}
	{@const key = keys[pc]}
	<g transform="translate({keyCentre(key)} {key.black ? 0 : row})">
		<g class="ship {look}" class:joined={joined === pc}>
			<path d={SILHOUETTES[silhouette]} transform="translate({-5.5 * scale} 0) scale({scale})" />
			{#if label}<text y={8 * scale + 11}>{label}</text>{/if}
		</g>
	</g>
{/each}

<style>
	path {
		fill: var(--color-ink-dim);
		shape-rendering: crispEdges;
		transition: fill 260ms linear;
	}

	.solid path {
		fill: var(--color-ink);
	}

	.absent path {
		fill: var(--color-ground-line);
	}

	text {
		fill: var(--color-ink-muted);
		font: 650 11px var(--font-display);
		text-anchor: middle;
	}

	.solid text {
		fill: var(--color-ink);
	}

	/* It drops into its place in the line. */
	.joined {
		animation: join 420ms cubic-bezier(0.2, 0.8, 0.3, 1);
	}

	@keyframes join {
		from {
			translate: 0 -16px;
		}
	}
</style>
