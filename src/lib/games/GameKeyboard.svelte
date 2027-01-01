<script module lang="ts">
	/** Middle C to the C above: eight white keys, which is what a phone has room for. */
	export const LOW = 60;
	export const KEYS_SHOWN = 13;

	/** A note from further along, shown on the octave that is drawn. */
	export const fold = (note: number, from = LOW, count = KEYS_SHOWN) =>
		note >= from && note < from + count ? note : from + ((((note - from) % 12) + 12) % 12);
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import Keyboard, {
		BLACK_HEIGHT,
		COMPUTER_KEYS,
		keyCentre,
		keyLayout,
		WHITE_HEIGHT,
		WHITE_WIDTH,
		BLACK_WIDTH
	} from '$lib/components/Keyboard.svelte';
	import { noteOff, noteOn } from '$lib/audio/engine';
	import { midi } from '$lib/midi/shared.svelte';
	import type { KeyRecord } from './scenes/scene';

	/*
	 * The keyboard every note game is answered on.
	 *
	 * On-screen keys and the letters go through the same door as a connected
	 * instrument, so a game listens in one place. The letters work without
	 * clicking the keyboard first: in a game there is nothing else to type into.
	 *
	 * Two things can be drawn over it. The **record**, between rounds: a ring on
	 * every key that has a name yet, as full as the name is strong. And the
	 * **sight**: round the whole keyboard while the answer could be anywhere, and
	 * closing on the key once there is one to look at.
	 */
	let {
		names = {},
		found = [],
		stray = null,
		voice = false,
		record,
		moved,
		sight = null,
		from = LOW,
		count = KEYS_SHOWN,
		shift = 0,
		onpress,
		letter = (offset) => (offset < KEYS_SHOWN ? LOW + offset : null)
	}: {
		names?: Record<number, string>;
		found?: number[];
		stray?: number | null;
		/** Between rounds the on-screen keys sound. In a round the answer does. */
		voice?: boolean;
		/**
		 * Drawn between rounds: how well each of the twelve keys is known, C first;
		 * or, one for every key on show, whatever that key stands for. The second
		 * kind is not about the note, so it is drawn in ink.
		 */
		record?: KeyRecord[];
		/** The place in the record that has just changed. */
		moved?: number;
		sight?: 'all' | number | null;
		from?: number;
		count?: number;
		/** How far from the drawing somebody is really playing. */
		shift?: number;
		/** Just before a key drawn here, or a letter, is heard as a note. */
		onpress?: () => void;
		/** The note a letter plays, by how many keys it is from A. */
		letter?: (offset: number) => number | null;
	} = $props();

	const layout = $derived(keyLayout(from, count));
	const keys = $derived(layout.keys);
	const width = $derived(layout.width);
	const each = $derived(record?.length === count);
	const placeOf = (key: { note: number; pc: number }) => (each ? key.note - from : key.pc);

	/** In parts of the keyboard, so it follows whatever size that is. */
	const framed = $derived.by(() => {
		if (sight === null) return null;
		const key = keys.find((entry) => entry.note === sight);
		const [x, w, h] = !key
			? [-3, width + 6, WHITE_HEIGHT]
			: key.black
				? [key.x - 5, BLACK_WIDTH + 10, BLACK_HEIGHT + 5]
				: [key.x + 1, WHITE_WIDTH - 2, WHITE_HEIGHT - 2];
		return { x: (100 * x) / width, w: (100 * w) / width, h: (100 * h) / WHITE_HEIGHT };
	});

	const lit = $derived([...new Set(midi.live.map((note) => fold(note - shift, from, count)))]);
	const typed = new Map<string, number>();

	function press(note: number) {
		if (voice) void noteOn(note, 0.6).catch(() => {});
		onpress?.();
		midi.push({ type: 'noteon', note, velocity: 80, time: performance.now() });
	}

	function release(note: number) {
		noteOff(note);
		midi.push({ type: 'noteoff', note, time: performance.now() });
	}

	const noteFor = (event: KeyboardEvent) => {
		const offset = COMPUTER_KEYS.indexOf(event.key.toLowerCase());
		return event.key.length === 1 && offset >= 0 ? letter(offset) : null;
	};

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.repeat) return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		const note = noteFor(event);
		if (note === null || typed.has(event.code)) return;
		typed.set(event.code, note);
		press(note);
	}

	function onkeyup(event: KeyboardEvent) {
		const note = typed.get(event.code);
		if (note === undefined) return;
		typed.delete(event.code);
		release(note);
	}

	function letGo() {
		for (const note of typed.values()) release(note);
		typed.clear();
	}

	onMount(() => letGo);
</script>

<svelte:window {onkeydown} {onkeyup} onblur={letGo} />

<div class="keys" class:wide={count > KEYS_SHOWN}>
	<Keyboard
		{from}
		{count}
		{lit}
		{found}
		{stray}
		names={record ? {} : names}
		showLabels={false}
		onnoteon={press}
		onnoteoff={release}
	/>
	{#if record}
		<svg class="record" viewBox="0 0 {width} {WHITE_HEIGHT}" aria-hidden="true">
			{#each keys as key (key.note)}
				{@const mine = record[placeOf(key)]}
				{#if mine.look !== 'none'}
					{@const r = key.black ? 10 : 14}
					<g
						class:black={key.black}
						class:waiting={mine.look === 'waiting'}
						class:moved={moved === placeOf(key)}
						style:--tint={each ? 'var(--color-ink)' : `var(--pc-${key.pc})`}
						transform="translate({keyCentre(key)} {key.black
							? BLACK_HEIGHT - 17
							: WHITE_HEIGHT - 24})"
					>
						<g class="mark">
							<circle class="hole" {r} />
							<circle
								class="ring"
								{r}
								pathLength="1"
								style:stroke-dasharray="{mine.look === 'met' ? mine.fill : 0} 1"
								transform="rotate(-90)"
							/>
							{#if names[key.note]}
								<text y={key.black ? 3.6 : 5}>{names[key.note]}</text>
							{/if}
						</g>
					</g>
				{/if}
			{/each}
		</svg>
	{/if}
	{#if framed}
		<div
			class="sight"
			style:left="{framed.x}%"
			style:width="{framed.w}%"
			style:height="{framed.h}%"
			aria-hidden="true"
		>
			<i></i><i></i><i></i><i></i>
		</div>
	{/if}
</div>

<style>
	.keys {
		position: relative;
		width: 100%;
		/* Its height follows its width, and it has to be on screen with the question. */
		max-width: clamp(22rem, 52dvh, 34rem);
		margin-inline: auto;
	}

	/* Two octaves are as wide as what they are drawn under. */
	.keys.wide {
		max-width: none;
	}

	.record {
		position: absolute;
		inset: 0;
		width: 100%;
		pointer-events: none;
	}

	.hole {
		fill: var(--color-ground);
		stroke: color-mix(in oklab, var(--tint) 34%, var(--color-ground));
		stroke-width: 4;
	}

	.black .hole,
	.black .ring {
		stroke-width: 3;
	}

	/* Dashed is somewhere not reached yet, here as on the circle. */
	.waiting .hole {
		fill: none;
		stroke: var(--color-ground);
		stroke-dasharray: 5 4;
		stroke-width: 2;
	}

	.waiting.black .hole {
		stroke: var(--color-ink-muted);
	}

	.ring {
		fill: none;
		stroke: var(--tint);
		stroke-width: 4;
		transition: stroke-dasharray 420ms var(--ease-wheel);
	}

	.waiting .ring {
		display: none;
	}

	.record text {
		fill: var(--color-ink);
		font: 650 14px var(--font-display);
		text-anchor: middle;
	}

	/* Straight onto the key, so in the colour names on white keys always are. */
	.waiting text {
		fill: var(--color-ground);
	}

	.black text {
		fill: var(--color-ink);
		font-size: 9.5px;
	}

	.moved .mark {
		animation: bump 420ms var(--ease-wheel);
	}

	@keyframes bump {
		35% {
			scale: 1.3;
		}
	}

	.sight {
		position: absolute;
		top: -0.3rem;
		pointer-events: none;
		transition:
			left 260ms var(--ease-wheel),
			width 260ms var(--ease-wheel),
			height 260ms var(--ease-wheel);
	}

	/* Ink with a dark edge, so it can be seen on a white key and beside one. */
	.sight i {
		position: absolute;
		width: 0.75rem;
		height: 0.75rem;
		border: 0 solid var(--color-ink);
		filter: drop-shadow(1px 1px 0 var(--color-ground)) drop-shadow(-1px -1px 0 var(--color-ground));
	}

	.sight i:nth-child(1) {
		top: 0;
		left: 0;
		border-width: 3px 0 0 3px;
	}

	.sight i:nth-child(2) {
		top: 0;
		right: 0;
		border-width: 3px 3px 0 0;
	}

	.sight i:nth-child(3) {
		right: 0;
		bottom: 0;
		border-width: 0 3px 3px 0;
	}

	.sight i:nth-child(4) {
		bottom: 0;
		left: 0;
		border-width: 0 0 3px 3px;
	}

	/* A finger needs 44 px, and eight white keys need nearly all of a phone. */
	@media (max-width: 30rem) {
		.keys {
			width: calc(100% + 1.2rem);
			margin-inline: -0.6rem;
		}

		.keys.wide {
			width: 100%;
			margin-inline: 0;
		}
	}
</style>
