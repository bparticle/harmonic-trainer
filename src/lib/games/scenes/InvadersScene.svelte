<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import type { Progress } from '../mastery';
	import { silhouetteOf } from '../invaders';
	import Fleet from './Fleet.svelte';
	import Keys from './Keys.svelte';
	import { BUNKER, CANNON, DEBRIS, fleetOf, shipInSight, SILHOUETTES } from './scene';

	/*
	 * Note Invaders: the fleet, and the ship that has left it.
	 *
	 * Twelve ships over the twelve keys. They differ in shape and not in hue: a
	 * ship has no pitch until it is shot.
	 *
	 * On its own page the scene stands on the real keyboard, under a sky taller
	 * than the frame. `lift` is how much taller, and the fleet goes up with it.
	 */
	let { sight, lift = 0 }: { sight: Progress; lift?: number } = $props();

	const TOP = 152;
	const { keys } = keyLayout(60, 12);
	const target = $derived(shipInSight(sight));
	const x = $derived(keyCentre(keys.find((key) => key.pc === target.pc)!));
	/** Not over its key, because in the game it is not either. */
	const away = $derived(x > 140 ? -88 : 88);

	const fleet = $derived(fleetOf(sight).map((ship) => ({ ...ship, label: undefined })));
	const up = $derived(lift * 0.72);
	const STARS = [12, 71, 24, 104, 58, 88, 97, 118, 140, 74, 205, 112, 236, 82, 281, 96, 304, 66];
</script>

{#each { length: STARS.length / 2 }, i}
	<rect class="star" x={STARS[i * 2]} y={STARS[i * 2 + 1]} width="1.5" height="1.5" />
	{#if lift}
		<rect class="star" x={320 - STARS[i * 2]} y={66 - STARS[i * 2 + 1]} width="1.5" height="1.5" />
	{/if}
{/each}

<g transform="translate(0 {12 - up})"><Fleet ships={fleet} /></g>

{#each [44, 146, 248] as at (at)}
	<path class="bunker" d={BUNKER} transform="translate({at} 124) scale(2)" />
{/each}

<Keys top={TOP} lit={[{ pc: target.pc, delay: 1.4 }]} />
<path class="cannon" d={CANNON} transform="translate({x - 11} {TOP - 10}) scale(2)" />

<g
	style:--tint="var(--pc-{target.pc})"
	style:--drop="{-34 - up * 0.7}px"
	transform="translate({x} 0)"
>
	<line class="beam" y1="141" x2={away} y2="82" />
	<g transform="translate({away} 0)"
		><g class="lone">
			<path
				class="ship"
				d={SILHOUETTES[silhouetteOf(target)]}
				transform="translate(-14.3 70) scale(2.6)"
			/>
			<text x="0" y="107">{target.name}</text>
		</g></g
	>
	<g transform="translate({away} 82)">
		{#each DEBRIS as { dx, dy }, i (i)}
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
		fill: var(--color-ink);
		shape-rendering: crispEdges;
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
		stroke: var(--tint);
		stroke-width: 3;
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
			translate: 0 var(--drop);
		}
		10% {
			translate: 0 calc(var(--drop) * 0.75);
		}
		20% {
			translate: 0 calc(var(--drop) * 0.5);
		}
		30% {
			translate: 0 calc(var(--drop) * 0.25);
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
