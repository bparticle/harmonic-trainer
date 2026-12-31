<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import type { LineRecord } from '$lib/recipes/round';
	import Keys from './Keys.svelte';
	import { lineView } from './scene';

	/*
	 * Recipes: the line of stops, and the next one's shape counted out on C.
	 *
	 * The hops are the game's own drawing, a leap with the number of half steps
	 * on it, so what is on the page is what the round is going to ask for.
	 */
	let { record }: { record: LineRecord } = $props();

	const TOP = 128;
	const { keys } = keyLayout(60, 13);
	const view = $derived(lineView(record));
	const tones = $derived(
		view.tones.map((tone) => {
			const key = keys.find((entry) => entry.note === 60 + tone.offset)!;
			return { ...tone, x: keyCentre(key), y: key.black ? TOP - 25 : TOP - 1 };
		})
	);
	const hops = $derived(
		tones.slice(1).map((to, i) => {
			const from = tones[i];
			const steps = to.offset - from.offset;
			const peak = Math.min(from.y, to.y) - 24 - steps * 4;
			const mid = (from.x + to.x) / 2;
			return {
				steps,
				d: `M${from.x} ${from.y - 12}Q${mid} ${peak * 2 - (from.y + to.y) / 2 + 12} ${to.x} ${to.y - 12}`,
				label: { x: mid, y: peak }
			};
		})
	);
	const stopX = (i: number) => 24 + (i * 272) / (view.stops.length - 1);
	const at = $derived(view.stops.findIndex((stop) => stop.look === 'next'));
	const reached = $derived(at === -1 ? view.stops.length - 1 : at);
</script>

<line class="line" x1={stopX(0)} x2={stopX(view.stops.length - 1)} y1="20" y2="20" />
<line class="line ridden" x1={stopX(0)} x2={stopX(reached)} y1="20" y2="20" />
{#each view.stops as stop, i (stop.id)}
	<circle class="stop {stop.look}" cx={stopX(i)} cy="20" r={stop.look === 'next' ? 7 : 4.5} />
{/each}

<Keys top={TOP} lit={tones.map(({ pc }, i) => ({ pc, delay: 0.2 + i * 0.7 }))} />

{#each hops as hop, i (i)}
	<path class="hop" style:--delay="{0.3 + i * 0.7}s" d={hop.d} pathLength="1" />
	<g transform="translate({hop.label.x} {hop.label.y})">
		<g class="count" style:--delay="{0.6 + i * 0.7}s">
			<circle r="9" />
			<text y="4">{hop.steps}</text>
		</g>
	</g>
{/each}
{#each tones as tone, i (i)}
	<g transform="translate({tone.x} {tone.y})">
		<g class="tone" style:--tint="var(--pc-{tone.pc})" style:--delay="{0.2 + i * 0.7}s">
			<circle r="12" style:fill="var(--pc-{tone.pc})" />
			<text y="4.4" style:fill="var(--pc-{tone.pc}-ink)">{tone.name}</text>
		</g>
	</g>
{/each}

<style>
	.line {
		stroke: var(--color-ground-line);
		stroke-width: 3;
	}

	.line.ridden {
		stroke: var(--color-ink);
	}

	.stop {
		fill: var(--color-ground-raised);
		stroke: var(--color-ink-dim);
		stroke-width: 2;
	}

	.stop.next {
		stroke: var(--color-ink);
		stroke-width: 3;
	}

	.stop.played {
		stroke: var(--color-ink);
	}

	.stop.clean {
		fill: var(--color-ink);
		stroke: var(--color-ink);
	}

	.hop {
		fill: none;
		stroke: var(--color-ink);
		stroke-dasharray: 1;
		stroke-linecap: round;
		stroke-width: 2.5;
	}

	.count circle {
		fill: var(--color-ground-raised);
		stroke: var(--color-ink);
		stroke-width: 1.5;
	}

	.count text {
		fill: var(--color-ink);
		font: 11px var(--font-mono);
		text-anchor: middle;
	}

	.tone circle {
		stroke: var(--color-ground);
		stroke-width: 2;
	}

	.tone text {
		font: 650 12px var(--font-display);
		text-anchor: middle;
	}

	:global(.playing) .hop {
		animation: leap 0.6s var(--delay) ease-out backwards;
	}

	:global(.playing) .count,
	:global(.playing) .tone {
		animation: land 0.35s var(--delay) ease-out backwards;
	}

	@keyframes leap {
		from {
			stroke-dashoffset: 1;
		}
	}

	@keyframes land {
		from {
			opacity: 0;
			scale: 0.4;
		}
		70% {
			scale: 1.12;
		}
	}
</style>
