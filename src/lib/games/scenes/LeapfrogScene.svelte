<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import { LEAPS } from '../leaps';
	import type { Progress } from '../mastery';
	import Keys from './Keys.svelte';
	import { FROG } from './pixels';
	import { leapInSight, leapRecord } from './scene';

	/*
	 * Leapfrog: the frog on its key, and every leap it can make from there.
	 *
	 * Each landing is a ring as full as that leap is known, and the one it is
	 * about to make is the next to work on. It faces up the keyboard until the
	 * next leap is one going down.
	 */
	let { distances }: { distances: Progress } = $props();

	const TOP = 122;
	const { keys } = keyLayout(60, 13);
	const next = $derived(leapInSight(distances));
	const start = $derived(next.way === 1 ? 0 : 12);
	/** Where a ring sits on a key, and where a frog stands on it. */
	const place = (index: number) => ({
		x: keyCentre(keys[index]),
		y: TOP + (keys[index].black ? 22 : 45)
	});
	const pads = $derived(
		LEAPS.filter((leap) => leap.way === next.way).map((leap) => ({
			id: leap.id,
			half: leap.half,
			...place(start + leap.by),
			...leapRecord(distances)[12 + leap.by]
		}))
	);
	const way = $derived.by(() => {
		const from = place(start).x;
		const to = place(start + next.by).x;
		const peak = TOP - 34 - next.half * 4;
		return `M${from} ${TOP - 2}Q${(from + to) / 2} ${peak * 2 - TOP} ${to} ${TOP - 2}`;
	});
	const pc = (by: number) => (((start + by) % 12) + 12) % 12;
</script>

<Keys
	top={TOP}
	lit={[
		{ pc: pc(0), delay: 0.2 },
		{ pc: pc(next.by), delay: 1.1 }
	]}
/>

<path class="way" d={way} />
{#each pads as pad (pad.id)}
	<g transform="translate({pad.x} {pad.y})" class={pad.look} class:next={pad.id === next.id}>
		<circle class="pad" r="8.5" />
		<circle
			class="full"
			r="8.5"
			pathLength="1"
			stroke-dasharray="{pad.fill} 1"
			transform="rotate(-90)"
		/>
		{#if pad.look !== 'none'}<text y="3.6">{pad.half}</text>{/if}
	</g>
{/each}
<g class="frog" style:offset-path="path('{way}')">
	<path d={FROG} transform="scale({2.6 * next.way} 2.6) translate(-7 -9)" />
</g>

<style>
	.way {
		fill: none;
		stroke: var(--color-ink-muted);
		stroke-dasharray: 2 6;
		stroke-linecap: round;
		stroke-width: 2.5;
	}

	.pad {
		fill: var(--color-ground);
		stroke: var(--color-ground-line);
		stroke-width: 2.5;
	}

	.waiting .pad,
	.next .pad {
		stroke: var(--color-ink-dim);
		stroke-dasharray: 4 3;
	}

	.met.next .pad {
		stroke-dasharray: none;
	}

	.full {
		fill: none;
		stroke: var(--color-ink);
		stroke-width: 2.5;
	}

	.none .full,
	.waiting .full {
		display: none;
	}

	text {
		fill: var(--color-ink);
		font: 9px var(--font-mono);
		text-anchor: middle;
	}

	.frog {
		offset-rotate: 0deg;
		offset-distance: 0%;
	}

	.frog path {
		fill: var(--color-ink);
	}

	:global(.playing) .frog {
		animation: across 2.6s 0.5s cubic-bezier(0.35, 0.1, 0.5, 1);
	}

	@keyframes across {
		22%,
		78% {
			offset-distance: 100%;
		}
		100% {
			offset-distance: 0%;
		}
	}
</style>
