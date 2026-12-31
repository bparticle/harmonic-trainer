<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import type { Progress } from '../mastery';
	import Keys from './Keys.svelte';
	import { BUNKER, CANNON, keyboardRecord, shipInSight, SHIPS } from './scene';

	/*
	 * Note Invaders: the fleet, and the ship that has left it.
	 *
	 * Twelve ships for the twelve keys. A bright one is a note known cold, a dim
	 * one has been met, and an outline has not joined yet. The ranks differ in
	 * shape and not in hue: a ship has no pitch until it is shot.
	 */
	let { sight }: { sight: Progress } = $props();

	const TOP = 152;
	const { keys } = keyLayout(60, 12);
	const record = $derived(keyboardRecord(sight));
	const target = $derived(shipInSight(sight));
	const x = $derived(keyCentre(keys.find((key) => key.pc === target.pc)!));

	const fleet = $derived(
		record.map((entry, pc) => ({
			pc,
			look: entry.solid ? 'solid' : entry.look === 'met' ? 'met' : 'absent',
			x: 38 + (pc % 6) * 44,
			y: pc < 6 ? 14 : 38,
			ship: SHIPS[pc < 6 ? 0 : 1]
		}))
	);
	/** Eight squares, thrown outwards. */
	const debris = Array.from({ length: 8 }, (_, i) => ({
		dx: Math.round(26 * Math.cos((i * Math.PI) / 4)),
		dy: Math.round(20 * Math.sin((i * Math.PI) / 4))
	}));
	const STARS = [12, 71, 24, 104, 58, 88, 97, 118, 140, 74, 205, 112, 236, 82, 281, 96, 304, 66];
</script>

{#each { length: STARS.length / 2 }, i}
	<rect class="star" x={STARS[i * 2]} y={STARS[i * 2 + 1]} width="1.5" height="1.5" />
{/each}

{#each fleet as { pc, look, x: at, y, ship } (pc)}
	<path class="ship {look}" d={ship} transform="translate({at} {y}) scale(2.1)" />
{/each}

{#each [44, 146, 248] as at (at)}
	<path class="bunker" d={BUNKER} transform="translate({at} 124) scale(2)" />
{/each}

<Keys top={TOP} lit={[{ pc: target.pc, delay: 1.4 }]} />
<path class="cannon" d={CANNON} transform="translate({x - 11} {TOP - 10}) scale(2)" />

<g style:--tint="var(--pc-{target.pc})" transform="translate({x} 0)">
	<rect class="beam" x="-1.5" y="92" width="3" height="50" />
	<g class="lone">
		<path class="ship solid" d={SHIPS[2]} transform="translate(-14.3 70) scale(2.6)" />
		<text x="0" y="107">{target.name}</text>
	</g>
	<g transform="translate(0 82)">
		{#each debris as { dx, dy }, i (i)}
			<rect
				class="bit"
				style:--dx="{dx}px"
				style:--dy="{dy}px"
				x="-2.5"
				y="-2.5"
				width="5"
				height="5"
			/>
		{/each}
	</g>
</g>

<style>
	.star {
		fill: var(--color-ink-dim);
	}

	.ship {
		fill: var(--color-ink-dim);
		shape-rendering: crispEdges;
	}

	.ship.solid {
		fill: var(--color-ink);
	}

	.ship.absent {
		fill: var(--color-ground-line);
	}

	.bunker {
		fill: var(--color-ground-line);
		shape-rendering: crispEdges;
	}

	.cannon {
		fill: var(--color-ink);
		shape-rendering: crispEdges;
	}

	text {
		fill: var(--color-ink);
		stroke: var(--color-ground-raised);
		stroke-width: 4;
		paint-order: stroke;
		font: 650 17px var(--font-display);
		text-anchor: middle;
	}

	.beam {
		fill: var(--tint);
		opacity: 0;
	}

	.bit {
		fill: var(--tint);
		opacity: 0;
	}

	:global(.playing) .lone {
		animation: descend 3.2s linear;
	}

	:global(.playing) .beam {
		animation: fire 0.3s 1.4s ease-out;
	}

	:global(.playing) .bit {
		animation: burst 0.7s 1.5s ease-out;
	}

	@keyframes descend {
		0% {
			opacity: 1;
			translate: 0 -34px;
		}
		10% {
			translate: 0 -25px;
		}
		20% {
			translate: 0 -17px;
		}
		30% {
			translate: 0 -8px;
		}
		40%,
		46% {
			opacity: 1;
			translate: 0 0;
		}
		47%,
		80% {
			opacity: 0;
			translate: 0 0;
		}
		100% {
			opacity: 1;
		}
	}

	@keyframes fire {
		0%,
		70% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}

	@keyframes burst {
		0% {
			opacity: 1;
			translate: 0 0;
		}
		60% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: var(--dx) var(--dy);
		}
	}
</style>
