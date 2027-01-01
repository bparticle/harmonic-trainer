<script lang="ts">
	import { angleOf, pitchClassOfCof } from '$lib/wheel/geometry';
	import { positionOf } from './note-circle';

	/*
	 * A trip, drawn across the circle of fifths.
	 *
	 * Every interval is the same turn wherever it starts: a fifth is always the
	 * next station, a tritone always straight across. So a trip has a shape, and
	 * one that came home is closed. Only landings already made are drawn.
	 */
	let {
		path,
		homeName = ''
	}: {
		/** Pitch classes in the order they were landed on, home first. */
		path: number[];
		homeName?: string;
	} = $props();

	const at = (pc: number) => {
		const angle = angleOf(positionOf(pc));
		return { x: 50 + 40 * Math.cos(angle), y: 50 + 40 * Math.sin(angle) };
	};
	const stations = Array.from({ length: 12 }, (_, position) => {
		const pc = pitchClassOfCof(position);
		return { pc, ...at(pc) };
	});
	const lines = $derived(
		path.slice(1).map((pc, i) => {
			const from = at(path[i]);
			const to = at(pc);
			return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
		})
	);
</script>

<svg viewBox="0 0 100 100" aria-hidden="true">
	<circle class="rim" cx="50" cy="50" r="40" />
	{#each lines as line, i (i)}
		<line class="leap" class:latest={i === lines.length - 1} {...line} pathLength="1" />
	{/each}
	{#each stations as station (station.pc)}
		{@const here = station.pc === path.at(-1)}
		<circle
			class="station"
			class:visited={path.includes(station.pc)}
			class:here
			style:--tint="var(--pc-{station.pc})"
			cx={station.x}
			cy={station.y}
			r={here ? 5.5 : 4}
		/>
	{/each}
	{#if path.length}
		{@const home = at(path[0])}
		<circle class="home" cx={home.x} cy={home.y} r="8" />
		<text x="50" y="46">Home</text>
		<text class="name" x="50" y="60">{homeName}</text>
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
	}

	.rim {
		fill: none;
		stroke: var(--color-ground-line);
	}

	.leap {
		stroke: var(--color-ink-muted);
		stroke-dasharray: 1;
		stroke-linecap: round;
		stroke-width: 1.3;
	}

	.leap.latest {
		stroke: var(--color-ink);
		stroke-width: 1.8;
		animation: draw 420ms ease-out;
	}

	.station {
		fill: var(--color-ground);
		stroke: var(--color-ink-dim);
		stroke-width: 1;
	}

	.station.visited {
		fill: var(--tint);
		stroke: var(--color-ground);
	}

	.station.here {
		stroke: var(--color-ink);
		stroke-width: 1.4;
	}

	.home {
		fill: none;
		stroke: var(--color-ink);
		stroke-width: 1.2;
	}

	text {
		fill: var(--color-ink-muted);
		stroke: var(--color-ground);
		stroke-width: 3;
		paint-order: stroke;
		font: 500 6px var(--font-mono);
		text-anchor: middle;
	}

	.name {
		fill: var(--color-ink);
		font: 650 14px var(--font-display);
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}
</style>
