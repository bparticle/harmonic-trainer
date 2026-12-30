<script module lang="ts">
	const BLACK = new Set([1, 3, 6, 8, 10]);
	export const WHITE_WIDTH = 40;
	export const BLACK_WIDTH = 24;
	export const WHITE_HEIGHT = 190;
	export const BLACK_HEIGHT = 118;

	/** The computer keyboard's stand-in for an octave and a half, from the lowest key shown. */
	export const COMPUTER_KEYS = 'awsedftgyhujkolp;';

	export type KeyInfo = { note: number; pc: number; black: boolean; x: number };

	/**
	 * Where each key is drawn, in the keyboard's own units.
	 *
	 * Exported so a drawing laid over the keys — an arc from one note to another,
	 * a mark above a key — can be placed on the same grid this one is, rather
	 * than measuring it back out of the DOM or keeping a second copy of the
	 * widths in step by hand.
	 */
	export function keyLayout(from: number, count: number): { keys: KeyInfo[]; width: number } {
		const keys: KeyInfo[] = [];
		let x = 0;
		for (let i = 0; i < count; i++) {
			const note = from + i;
			const pc = ((note % 12) + 12) % 12;
			const black = BLACK.has(pc);
			if (black) {
				// Black keys straddle the gap between the two white keys either side.
				keys.push({ note, pc, black, x: x - BLACK_WIDTH / 2 });
			} else {
				keys.push({ note, pc, black, x });
				x += WHITE_WIDTH;
			}
		}
		/*
		 * As wide as what is drawn, not as wide as the white keys.
		 *
		 * A window that ends on a black key — which any window cut to the material
		 * can — puts half a sharp past the last white key's right edge, and a viewBox
		 * measured in white keys clipped it. Half a key, always the top one, always
		 * on the right: the same shape as a scale running off the end, in miniature.
		 */
		const width = Math.max(
			keys.filter((k) => !k.black).length * WHITE_WIDTH,
			...keys.filter((k) => k.black).map((k) => k.x + BLACK_WIDTH)
		);
		return { keys, width };
	}

	/** The middle of a key, across. */
	export function keyCentre(key: KeyInfo): number {
		return key.x + (key.black ? BLACK_WIDTH : WHITE_WIDTH) / 2;
	}
</script>

<script lang="ts">
	/*
	 * On-screen keyboard.
	 *
	 * Two jobs: showing what is being played, and standing in for a piano when
	 * there is no Web MIDI — which is every browser on an iPad, and Safari
	 * everywhere. It emits the same note-on and note-off events the hardware
	 * does, so nothing downstream can tell the difference.
	 *
	 * Coloured by pitch class, like everything else, so a chord shape reads the
	 * same here as it does on the wheel.
	 */

	let {
		/** Lowest MIDI note shown. C2 = 36. */
		from = 36,
		/** Number of keys. Thirty-two by default, the size of a small controller. */
		count = 32,
		/** Notes currently sounding. */
		lit = [],
		/** Notes the current exercise is inviting the player to find. */
		target = [],
		/** Target notes already found during a one-note-at-a-time exercise. */
		found = [],
		/** The note, or notes of a chord, currently being demonstrated. */
		demo = null,
		interactive = true,
		showLabels = true,
		labelTargets = false,
		/** Names to print on particular keys, by MIDI note. */
		names = {},
		/** A key played that was not the one asked for. Ink, dashed: it has no colour to claim. */
		stray = null,
		onnoteon,
		onnoteoff
	}: {
		from?: number;
		count?: number;
		lit?: number[];
		target?: number[];
		found?: number[];
		demo?: number | number[] | null;
		interactive?: boolean;
		showLabels?: boolean;
		labelTargets?: boolean;
		names?: Record<number, string>;
		stray?: number | null;
		onnoteon?: (note: number) => void;
		onnoteoff?: (note: number) => void;
	} = $props();

	const litSet = $derived(new Set(lit));
	const targetSet = $derived(new Set(target));
	const foundSet = $derived(new Set(found));
	const demoSet = $derived(new Set(demo === null ? [] : Array.isArray(demo) ? demo : [demo]));
	let pressed = $state<Set<number>>(new Set());

	const layout = $derived(keyLayout(from, count));
	const whites = $derived(layout.keys.filter((k) => !k.black));
	const blacks = $derived(layout.keys.filter((k) => k.black));
	const width = $derived(layout.width);

	const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
	const labelFor = (note: number) =>
		`${NAMES[((note % 12) + 12) % 12]}${Math.floor(note / 12) - 1}`;

	const noteForKey = (key: string) => {
		const offset = COMPUTER_KEYS.indexOf(key.toLowerCase());
		return offset >= 0 && offset < count ? from + offset : null;
	};

	/*
	 * What is holding each key down.
	 *
	 * Every finger is its own pointer, and a key sounds until the last thing
	 * holding it lets go. The keyboard used to release everything when any
	 * pointer lifted, so on a touch screen a chord fell apart with its first
	 * finger.
	 */
	const TYPED = 'typed';
	const holders = new Map<number | string, number>();

	function hold(by: number | string, note: number) {
		if (!interactive || holders.get(by) === note) return;
		letGo(by);
		holders.set(by, note);
		if (pressed.has(note)) return;
		pressed = new Set(pressed).add(note);
		onnoteon?.(note);
	}

	function letGo(by: number | string) {
		const note = holders.get(by);
		if (note === undefined) return;
		holders.delete(by);
		if ([...holders.values()].includes(note) || !pressed.has(note)) return;
		const next = new Set(pressed);
		next.delete(note);
		pressed = next;
		onnoteoff?.(note);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const note = noteForKey(event.key);
		if (note === null) return;
		event.preventDefault();
		hold(TYPED + note, note);
	}

	function onkeyup(event: KeyboardEvent) {
		const note = noteForKey(event.key);
		if (note === null) return;
		event.preventDefault();
		letGo(TYPED + note);
	}

	function down(event: PointerEvent, note: number) {
		// A touch is captured by the key it lands on, which would keep the next
		// key from ever hearing the finger slide onto it.
		const key = event.currentTarget as Element;
		if (key.hasPointerCapture(event.pointerId)) key.releasePointerCapture(event.pointerId);
		hold(event.pointerId, note);
	}

	/** Letters let go when focus leaves; fingers still on the glass do not. */
	function releaseTyped() {
		for (const by of [...holders.keys()]) if (typeof by === 'string') letGo(by);
	}

	function releaseAll() {
		for (const by of [...holders.keys()]) letGo(by);
	}

	const lift = (event: PointerEvent) => letGo(event.pointerId);
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} onblur={releaseAll} />

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<svg
	class="keyboard no-select"
	viewBox="0 0 {width} {WHITE_HEIGHT}"
	role="group"
	aria-label={interactive
		? `${target.length ? 'Highlighted keys show the notes to find. ' : ''}On-screen keyboard. Focus here, then use A through semicolon to play.`
		: 'Piano keyboard diagram'}
	tabindex={interactive ? 0 : -1}
	{onkeydown}
	{onkeyup}
	onblur={releaseTyped}
>
	{#each whites as key (key.note)}
		{@const isLit = litSet.has(key.note) || pressed.has(key.note)}
		{@const isTarget = targetSet.has(key.note)}
		{@const isFound = foundSet.has(key.note)}
		{@const isDemo = demoSet.has(key.note)}
		<g>
			<rect
				x={key.x + 1}
				y="0"
				width={WHITE_WIDTH - 2}
				height={WHITE_HEIGHT}
				rx="4"
				class="key key-white"
				class:is-lit={isLit}
				class:is-target={isTarget}
				class:is-found={isFound}
				class:is-demo={isDemo}
				class:is-stray={stray === key.note}
				style:--key-color={`var(--pc-${key.pc})`}
				fill={isLit ? `var(--pc-${key.pc})` : 'var(--color-ink-muted)'}
				onpointerdown={(e) => down(e, key.note)}
				onpointerenter={(e) => e.buttons === 1 && hold(e.pointerId, key.note)}
				onpointerleave={(e) => holders.get(e.pointerId) === key.note && letGo(e.pointerId)}
				aria-hidden="true"
			/>
			{#if names[key.note]}
				<text
					x={key.x + WHITE_WIDTH / 2}
					y={WHITE_HEIGHT - 14}
					class="key-name"
					fill={isLit || isFound || isDemo ? `var(--pc-${key.pc}-ink)` : 'var(--color-ground)'}
					text-anchor="middle">{names[key.note]}</text
				>
			{:else if showLabels && (key.pc === 0 || (labelTargets && isTarget))}
				<text
					x={key.x + WHITE_WIDTH / 2}
					y={WHITE_HEIGHT - 12}
					class="key-label"
					fill={isLit || isFound || isDemo ? `var(--pc-${key.pc}-ink)` : 'var(--color-ground)'}
					text-anchor="middle">{labelTargets && isTarget ? NAMES[key.pc] : labelFor(key.note)}</text
				>
			{/if}
		</g>
	{/each}

	{#each blacks as key (key.note)}
		{@const isLit = litSet.has(key.note) || pressed.has(key.note)}
		{@const isTarget = targetSet.has(key.note)}
		{@const isFound = foundSet.has(key.note)}
		{@const isDemo = demoSet.has(key.note)}
		<g>
			<rect
				x={key.x}
				y="0"
				width={BLACK_WIDTH}
				height={BLACK_HEIGHT}
				rx="3"
				class="key key-black"
				class:is-lit={isLit}
				class:is-target={isTarget}
				class:is-found={isFound}
				class:is-demo={isDemo}
				class:is-stray={stray === key.note}
				style:--key-color={`var(--pc-${key.pc})`}
				fill={isLit ? `var(--pc-${key.pc})` : 'var(--color-ground)'}
				onpointerdown={(e) => down(e, key.note)}
				onpointerenter={(e) => e.buttons === 1 && hold(e.pointerId, key.note)}
				onpointerleave={(e) => holders.get(e.pointerId) === key.note && letGo(e.pointerId)}
				aria-hidden="true"
			/>
			{#if names[key.note]}
				<text
					x={key.x + BLACK_WIDTH / 2}
					y={BLACK_HEIGHT - 12}
					class="key-name key-name-black"
					fill={isLit || isFound || isDemo ? `var(--pc-${key.pc}-ink)` : 'var(--color-ink)'}
					text-anchor="middle">{names[key.note]}</text
				>
			{:else if showLabels && labelTargets && isTarget}
				<text
					x={key.x + BLACK_WIDTH / 2}
					y={BLACK_HEIGHT - 10}
					class="key-label key-label-black"
					fill={isLit || isFound || isDemo ? `var(--pc-${key.pc}-ink)` : 'var(--color-ink-muted)'}
					text-anchor="middle">{NAMES[key.pc]}</text
				>
			{/if}
		</g>
	{/each}
</svg>

<style>
	.keyboard {
		display: block;
		width: 100%;
		height: auto;
		touch-action: none;
		outline: none;
	}

	.keyboard:focus-visible {
		outline: 2px solid var(--color-ink-dim);
		outline-offset: 3px;
		border-radius: 6px;
	}

	.key {
		transform-box: fill-box;
		transform-origin: center top;
		transition:
			fill 90ms linear,
			transform 120ms cubic-bezier(0.25, 1, 0.5, 1),
			stroke 90ms linear;
	}

	.key.is-target:not(.is-found, .is-lit, .is-demo) {
		fill: color-mix(in oklab, var(--key-color) 32%, var(--color-ground-raised));
		stroke: var(--key-color);
		stroke-width: 2;
	}

	.key.is-found,
	.key.is-demo {
		fill: var(--key-color);
		stroke: var(--key-color);
	}

	.key.is-demo {
		transform: translateY(4px);
		stroke-width: 3;
	}

	.key.is-stray {
		stroke: var(--color-ink);
		stroke-dasharray: 5 4;
		stroke-width: 2.5;
	}

	.key-white.is-stray {
		stroke: var(--color-ground);
	}

	.key-white:not(.is-stray) {
		stroke: var(--color-ground);
		stroke-width: 1;
	}

	.key-black:not(.is-stray) {
		stroke: var(--color-ground-line);
		stroke-width: 1;
	}

	.key-name {
		font-family: var(--font-display);
		font-size: 17px;
		font-weight: 650;
		pointer-events: none;
	}

	.key-name-black {
		font-size: 12px;
	}

	.key-label {
		font-family: var(--font-mono);
		font-size: 11px;
		pointer-events: none;
	}

	.key-label-black {
		font-size: 9px;
	}

	@media (prefers-reduced-motion: reduce) {
		.key {
			transition: none;
		}
	}
</style>
