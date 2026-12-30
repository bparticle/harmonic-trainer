<script module lang="ts">
	/** Middle C to the C above: eight white keys, which is what a phone has room for. */
	export const LOW = 60;
	export const KEYS_SHOWN = 13;

	/** Any octave answers, so a note from further along is shown on this one. */
	export const fold = (note: number) =>
		note >= LOW && note < LOW + KEYS_SHOWN ? note : LOW + (((note % 12) + 12) % 12);
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import Keyboard, { COMPUTER_KEYS } from '$lib/components/Keyboard.svelte';
	import { noteOff, noteOn } from '$lib/audio/engine';
	import { midi } from '$lib/midi/shared.svelte';

	/*
	 * The keyboard every note game is answered on.
	 *
	 * On-screen keys and the letters go through the same door as a connected
	 * instrument, so a game listens in one place. The letters work without
	 * clicking the keyboard first: in a game there is nothing else to type into.
	 */
	let {
		names = {},
		found = [],
		stray = null,
		voice = false
	}: {
		names?: Record<number, string>;
		found?: number[];
		stray?: number | null;
		/** Between rounds the on-screen keys sound. In a round the answer does. */
		voice?: boolean;
	} = $props();

	const lit = $derived([...new Set(midi.live.map(fold))]);
	const typed = new Set<number>();

	function press(note: number) {
		if (voice) void noteOn(note, 0.6).catch(() => {});
		midi.push({ type: 'noteon', note, velocity: 80, time: performance.now() });
	}

	function release(note: number) {
		noteOff(note);
		midi.push({ type: 'noteoff', note, time: performance.now() });
	}

	const noteFor = (event: KeyboardEvent) => {
		const offset = COMPUTER_KEYS.indexOf(event.key.toLowerCase());
		return event.key.length === 1 && offset >= 0 && offset < KEYS_SHOWN ? LOW + offset : null;
	};

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.repeat) return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		const note = noteFor(event);
		if (note === null || typed.has(note)) return;
		typed.add(note);
		press(note);
	}

	function onkeyup(event: KeyboardEvent) {
		const note = noteFor(event);
		if (note !== null && typed.delete(note)) release(note);
	}

	function letGo() {
		for (const note of typed) release(note);
		typed.clear();
	}

	onMount(() => letGo);
</script>

<svelte:window {onkeydown} {onkeyup} onblur={letGo} />

<div class="keys">
	<Keyboard
		from={LOW}
		count={KEYS_SHOWN}
		{lit}
		{found}
		{stray}
		{names}
		showLabels={false}
		onnoteon={press}
		onnoteoff={release}
	/>
</div>

<style>
	.keys {
		width: 100%;
		/* Its height follows its width, and it has to be on screen with the question. */
		max-width: clamp(22rem, 52dvh, 34rem);
		margin-inline: auto;
	}

	/* A finger needs 44 px, and eight white keys need nearly all of a phone. */
	@media (max-width: 30rem) {
		.keys {
			width: calc(100% + 1.2rem);
			margin-inline: -0.6rem;
		}
	}
</style>
