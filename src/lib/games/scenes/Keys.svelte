<script lang="ts">
	import { keyLayout } from '$lib/components/Keyboard.svelte';

	/*
	 * An octave of the app's keyboard, to stand a scene on. Not playable.
	 *
	 * It runs off the bottom of the frame, the way a keyboard runs out of the
	 * bottom of what you can see when you are looking at the music.
	 */
	let {
		top,
		lit = [],
		black = 0.62
	}: {
		top: number;
		/** Keys sounded while the scene plays: which, and when. */
		lit?: { pc: number; delay: number }[];
		/** How far down the white keys the black ones reach. */
		black?: number;
	} = $props();

	const { keys } = keyLayout(60, 13);
	const height = $derived(180 - top);
	const when = (pc: number) => lit.find((key) => key.pc === pc);
</script>

{#each [false, true] as raised (raised)}
	{#each keys.filter((key) => key.black === raised) as key (key.note)}
		{@const sounded = key.note < 72 ? when(key.pc) : undefined}
		<rect
			class="key"
			class:raised
			x={key.x + (raised ? 0 : 1)}
			y={top}
			width={raised ? 24 : 38}
			height={raised ? height * black : height + 6}
			rx="3"
		/>
		{#if sounded}
			<rect
				class="sounded"
				style:--tint="var(--pc-{key.pc})"
				style:--delay="{sounded.delay}s"
				x={key.x + (raised ? 0 : 1)}
				y={top}
				width={raised ? 24 : 38}
				height={raised ? height * black : height + 6}
				rx="3"
			/>
		{/if}
	{/each}
{/each}

<style>
	.key {
		fill: color-mix(in oklab, var(--color-ink-muted) 58%, var(--color-ground));
	}

	.key.raised {
		fill: var(--color-ground);
		stroke: var(--color-ground-line);
	}

	.sounded {
		fill: var(--tint);
		opacity: 0;
	}

	:global(.playing) .sounded {
		animation: sound 0.9s var(--delay) ease-out;
	}

	@keyframes sound {
		0%,
		60% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
</style>
