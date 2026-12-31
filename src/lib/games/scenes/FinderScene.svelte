<script lang="ts">
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import type { Progress } from '../mastery';
	import Keys from './Keys.svelte';
	import { keyboardRecord, noteInSight } from './scene';

	/*
	 * Key Finder: a name, and a sight closing on the key that has it.
	 *
	 * The keyboard is the record. A key that can be named has a ring as full as
	 * it is strong, a key whose name is on its way is dashed, and a bare key is
	 * one nobody has asked about yet.
	 */
	let { sight }: { sight: Progress } = $props();

	const TOP = 72;
	const { keys } = keyLayout(60, 12);
	const record = $derived(keyboardRecord(sight));
	const wanted = $derived(noteInSight(sight));
	const box = $derived.by(() => {
		const key = keys.find((entry) => entry.pc === wanted.pc)!;
		return key.black
			? { x: key.x - 4, y: TOP - 5, w: 32, h: 77 }
			: { x: key.x + 2.5, y: TOP - 5, w: 35, h: 108 };
	});
	/** The sight comes in from the other end of the keyboard. */
	const away = $derived(box.x > 140 ? -120 : 120);
	const corner = 11;
</script>

<text class="name" x="160" y="50">{wanted.name}</text>

<Keys top={TOP} lit={[{ pc: wanted.pc, delay: 1.5 }]} />

{#each keys as key (key.note)}
	{@const mine = record[key.pc]}
	{#if mine.look !== 'none'}
		{@const r = key.black ? 7.5 : 11}
		<g
			style:--tint="var(--pc-{key.pc})"
			transform="translate({keyCentre(key)} {key.black ? TOP + 53 : TOP + 86})"
		>
			<circle class="hole" class:waiting={mine.look === 'waiting'} {r} />
			{#if mine.look === 'met'}
				<circle
					class="ring"
					{r}
					pathLength="1"
					stroke-dasharray="{mine.fill} 1"
					transform="rotate(-90)"
				/>
				{#if mine.solid}<circle class="solid" r={r * 0.45} />{/if}
			{/if}
		</g>
	{/if}
{/each}

<g class="sight" style:--away="{away}px" transform="translate({box.x} {box.y})">
	<path
		d="M0 {corner}V0H{corner}M{box.w - corner} 0H{box.w}V{corner}M{box.w} {box.h -
			corner}V{box.h}H{box.w - corner}M{corner} {box.h}H0V{box.h - corner}"
	/>
</g>

<style>
	.name {
		fill: var(--color-ink);
		font: 650 44px var(--font-display);
		letter-spacing: -0.05em;
		text-anchor: middle;
	}

	.hole {
		fill: var(--color-ground);
		stroke: color-mix(in oklab, var(--tint) 30%, var(--color-ground));
		stroke-width: 3.5;
	}

	.hole.waiting {
		fill: none;
		stroke: var(--color-ink);
		stroke-dasharray: 4 3.5;
		stroke-width: 1.6;
	}

	.ring {
		fill: none;
		stroke: var(--tint);
		stroke-width: 3.5;
	}

	.solid {
		fill: var(--tint);
	}

	.sight path {
		fill: none;
		stroke: var(--color-ink);
		stroke-linejoin: round;
		stroke-width: 3.5;
	}

	:global(.playing) .name {
		animation: ask 0.5s ease-out;
	}

	:global(.playing) .sight path {
		animation: hunt 1.5s ease-in-out;
	}

	@keyframes ask {
		from {
			opacity: 0;
			translate: 0 -14px;
		}
	}

	@keyframes hunt {
		0%,
		20% {
			translate: var(--away) 0;
		}
		55% {
			translate: calc(var(--away) * 0.35) 0;
		}
		70% {
			translate: calc(var(--away) * 0.35) 0;
		}
		100% {
			translate: 0 0;
		}
	}
</style>
