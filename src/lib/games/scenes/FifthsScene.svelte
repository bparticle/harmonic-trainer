<script lang="ts">
	import { angleOf, pitchClassOfCof } from '$lib/wheel/geometry';
	import { inPlay, keysAt, signatureLabel, stationFill } from '../fifths';
	import type { Progress } from '../mastery';
	import { keyInSight } from './scene';

	/*
	 * Fifths: the circle as it stands, and the pointer on the key to work on.
	 *
	 * The same circle the game is played on, filled in as far as it has been.
	 */
	let { circle }: { circle: Progress } = $props();

	const R = 68;
	const wanted = $derived(keyInSight(circle));
	const stations = $derived(
		Array.from({ length: 12 }, (_, position) => {
			const here = keysAt(position).filter((key) => inPlay(circle).includes(key));
			return {
				position,
				pc: pitchClassOfCof(position),
				x: R * Math.cos(angleOf(position)),
				y: R * Math.sin(angleOf(position)),
				name: here[0]?.name,
				waiting: here.length > 0 && here.every((key) => circle.waiting.includes(key.name)),
				fill: stationFill(circle, position)
			};
		})
	);
	const turn = $derived(wanted.position * 30);
</script>

<g transform="translate(160 90)">
	<!-- Rings running out of the frame, so the circle reads as a dial and not a badge. -->
	<circle class="far" r="112" />
	<circle class="far" r="148" />
	<circle class="track" r={R} />
	{#each { length: 60 }, i}
		{#if i % 5}<line class="tick" y1="-97" y2="-101" transform="rotate({i * 6})" />{:else}<line
				class="tick long"
				y1="-93"
				y2="-101"
				transform="rotate({i * 6})"
			/>{/if}
	{/each}

	<g transform="rotate({turn})">
		<g class="hand" style:--turn="{-turn}deg">
			<path d="M0 -50 L5.5 -39 H-5.5 Z" />
			<line y1="-39" y2="-31" />
		</g>
	</g>
	<text class="key" y="6">{wanted.name}</text>
	<text class="signature" y="21">{signatureLabel(wanted.signature)}</text>

	{#each stations as { position, pc, x, y, name, waiting, fill } (position)}
		<g transform="translate({x} {y})" style:--tint="var(--pc-{pc})">
			{#if name}
				<g
					class="station"
					class:waiting
					class:passed={position <= wanted.position}
					style:--delay="{0.3 + (position / Math.max(1, wanted.position)) * 1.3}s"
				>
					<circle class="disc" r="14.5" />
					{#if !waiting}
						<circle
							class="ring"
							r="14.5"
							pathLength="1"
							stroke-dasharray="{fill} 1"
							transform="rotate(-90)"
						/>
					{/if}
					<text class="name" y="4.4">{name}</text>
				</g>
			{:else}
				<circle class="empty" r="4" />
			{/if}
		</g>
	{/each}
</g>

<style>
	.far,
	.track {
		fill: none;
		stroke: var(--color-ground-line);
	}

	.track {
		stroke-width: 1.5;
	}

	.tick {
		stroke: var(--color-ground-line);
	}

	.tick.long {
		stroke: var(--color-ink-dim);
		stroke-width: 1.5;
	}

	.hand path {
		fill: var(--color-ink);
	}

	.hand line {
		stroke: var(--color-ink);
		stroke-width: 2.5;
	}

	text {
		fill: var(--color-ink);
		text-anchor: middle;
	}

	.key {
		font: 650 25px var(--font-display);
		letter-spacing: -0.04em;
	}

	.signature {
		fill: var(--color-ink-muted);
		font: 9px var(--font-mono);
	}

	.disc {
		fill: color-mix(in oklab, var(--tint) 14%, var(--color-ground));
		stroke: color-mix(in oklab, var(--tint) 30%, var(--color-ground));
		stroke-width: 3;
	}

	.waiting .disc {
		fill: var(--color-ground);
		stroke: var(--color-ink-muted);
		stroke-dasharray: 4 3.5;
		stroke-width: 1.5;
	}

	.ring {
		fill: none;
		stroke: var(--tint);
		stroke-width: 3;
	}

	.name {
		font: 650 11.5px var(--font-display);
	}

	.empty {
		fill: var(--color-ground);
		stroke: var(--color-ink-dim);
		stroke-width: 1.5;
	}

	:global(.playing) .hand {
		animation: swing 1.6s 0.3s cubic-bezier(0.4, 0, 0.2, 1) backwards;
	}

	:global(.playing) .passed {
		animation: pass 0.45s var(--delay) ease-out;
	}

	@keyframes swing {
		from {
			rotate: var(--turn);
		}
	}

	@keyframes pass {
		40% {
			scale: 1.22;
		}
	}
</style>
