<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import Fireworks, { type FireworksApi } from '$lib/components/Fireworks.svelte';
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import { playChord, startAudio } from '$lib/audio/engine';
	import { callout, tierFor } from '$lib/effects/streak';
	import CircleBoard, { type StationView } from '$lib/games/CircleBoard.svelte';
	import GameKeyboard, { fold, KEYS_SHOWN, LOW } from '$lib/games/GameKeyboard.svelte';
	import Masthead from '$lib/games/Masthead.svelte';
	import { getGames } from '$lib/games/context';
	import { notes } from '$lib/games/finder';
	import {
		circleFrom,
		counts,
		degreeCourse,
		degreeProgress,
		DEGREE_NAMES,
		degreesOf,
		degreeTarget,
		enoughNotes,
		fire,
		firstFallMs,
		firstRung,
		isCleared,
		isLost,
		nextPace,
		noteTarget,
		openKeys,
		pickKey,
		RUNGS,
		shift,
		SHIELDS,
		SHIPS,
		startWave,
		step,
		WAVES,
		type Battle,
		type Fleet,
		type Mode,
		type Ship,
		type Target
	} from '$lib/games/invaders';
	import { median, pickSet, QUICK_MS, type Progress } from '$lib/games/mastery';
	import { seededBy } from '$lib/games/menu';
	import { facesAt, noteStations, positionOf } from '$lib/games/note-circle';
	import { nameOfKey, NOTES } from '$lib/games/notes';
	import { NOTE_NAMES, noteFact, progressFrom } from '$lib/games/record';
	import { FIREWORKS, remember, remembered, SOUND } from '$lib/games/switches';
	import { midi } from '$lib/midi/shared.svelte';
	import { mod12, pitchClassOfCof } from '$lib/wheel/geometry';
	import '$lib/games/game.css';

	/*
	 * Note Invaders. `invaders.ts` is the battle; this draws it, sounds it and
	 * writes down what each ship showed about the note on it.
	 */

	const MODES: Record<Mode, { title: string; detail: string }> = {
		waves: {
			title: 'Waves',
			detail: 'Four waves of six. A ship that lands comes round again, slower.'
		},
		endless: { title: 'Endless', detail: 'Three shields. It goes on until they are gone.' }
	};
	const FLEETS: Record<Fleet, { title: string; detail: string }> = {
		notes: { title: 'Notes', detail: 'Each ship carries a note name.' },
		degrees: {
			title: 'In the key',
			detail: 'Each ship carries a number: 4 in E♭ is A♭.'
		}
	};
	const CALM = 'roundel:games:invaders:calm';
	const CARD_MS = 1800;
	/** Long enough to read seven names off the card the first time. */
	const SCALE_MS = 5000;

	const games = getGames();
	const sight = $derived<Progress>(progressFrom(games.rows, NOTES, NOTE_NAMES, notes.fresh));
	const met = $derived(notes.met(sight));
	const enough = $derived(enoughNotes(met));
	const keysOpen = $derived(openKeys(games.rows, circleFrom(games.rows)));
	const record = $derived(games.summaries.invaders);

	let mode = $state<Mode>('waves');
	let fleet = $state<Fleet>('notes');
	/** Ships move a row for each note played, instead of all the time. */
	let calm = $state(false);
	let phase = $state<'ready' | 'play' | 'done'>('ready');
	let card = $state.raw<{ caption: string; title: string; detail: string } | null>(null);
	let battle = $state.raw<Battle | null>(null);
	let wave = $state(0);
	/** The key this wave's numbers are in. */
	let key = $state<string | null>(null);
	let pace = { rung: 0, fallMs: 10_000 };
	let helped = false;
	let waveLanded = 0;
	let waveShips = 0;
	let answered = $state(0);
	let firstHits = $state(0);
	let streak = $state(0);
	let bestRun = $state(0);
	let times: number[] = [];
	let bestBefore = $state(0);

	/** The last thing that happened, until the next. */
	let note = $state.raw<{ text: string; key?: number; name?: string; landed: boolean } | null>(
		null
	);
	let beam = $state.raw<{ id: number; x: number; y: number; pc: number } | null>(null);
	let turret = $state(50);
	let struck = $state.raw<{ position: number; name: string } | null>(null);

	let sound = $state(true);
	let fireworks = $state(true);
	let fx: FireworksApi | null = null;
	let random = Math.random;
	let day: string | null = null;
	let cardTimer: ReturnType<typeof setTimeout> | undefined;
	let noteTimer: ReturnType<typeof setTimeout> | undefined;
	let hitTimer: ReturnType<typeof setTimeout> | undefined;
	let frame = 0;
	let shots = 0;
	let announcement = $state('');
	let sky = $state<HTMLElement>();
	let primaryButton = $state<HTMLButtonElement>();

	const tier = $derived(tierFor(streak));
	let lastPc = $state<number | null>(null);
	const score = $derived(battle?.score ?? 0);

	const layout = keyLayout(LOW, KEYS_SHOWN);
	const across = (midiNote: number) =>
		(100 * keyCentre(layout.keys[fold(midiNote) - LOW])) / layout.width;
	const lane = (ship: Ship) => (ship.x === null ? across(LOW + ship.pc) : 6 + 88 * ship.x);
	/** Where a ship's top edge is, with room at the bottom for the ship itself. */
	const depth = (y: number) => `calc(${y} * (100% - 4.2rem))`;

	const inKey = $derived(
		key && phase === 'play' ? new Set(degreesOf(key).map((entry) => positionOf(entry.pc))) : null
	);
	const stations = $derived.by((): StationView[] =>
		phase === 'play'
			? Array.from({ length: 12 }, (_, position) => ({
					labels: [],
					within: inKey?.has(position)
				}))
			: noteStations(sight)
	);

	const names = $derived.by((): Record<number, string> => {
		if (note?.key !== undefined && note.name) return { [note.key]: note.name };
		if (phase === 'play') return {};
		const on: Record<number, string> = {};
		for (const entry of met) on[LOW + entry.pc] ??= entry.name;
		if (on[LOW]) on[LOW + 12] = on[LOW];
		return on;
	});

	onMount(() => {
		sound = remembered(SOUND);
		fireworks = remembered(FIREWORKS);
		calm = remembered(CALM, matchMedia('(prefers-reduced-motion: reduce)').matches);
		const params = page.url.searchParams;
		day = params.get('day');
		if (params.get('mode') === 'endless') mode = 'endless';
		if (params.get('fleet') === 'degrees') fleet = 'degrees';
		const offNote = midi.onNote(played);
		const offPedal = midi.onPedal(() => {
			if (document.querySelector('[aria-modal="true"]')) return false;
			return go();
		});
		window.addEventListener('keydown', onKey);
		return () => {
			offNote();
			offPedal();
			window.removeEventListener('keydown', onKey);
			clearTimeout(cardTimer);
			clearTimeout(noteTimer);
			clearTimeout(hitTimer);
			cancelAnimationFrame(frame);
			fx?.clear();
			if (phase === 'play') keepRound();
		};
	});

	function keepRound() {
		if (answered === 0) return;
		games.finish({
			game: 'invaders',
			mode,
			total: answered,
			clean: firstHits,
			best: bestRun,
			score,
			medianMs: median(times),
			unaided: !helped
		});
	}

	function sing(pc: number, velocity: number) {
		if (sound) void playChord([LOW + pc], 0.6, velocity).catch(() => {});
	}

	// -------------------------------------------------------------------------
	// The battle
	// -------------------------------------------------------------------------

	const strengthsNow = () =>
		fleet === 'notes'
			? met.map((entry) => notes.strengthOf(sight, entry))
			: keysOpen.length === 1
				? Object.values(degreeProgress(games.rows, 'C').strength)
				: [];

	function start() {
		if (fleet === 'notes' && !enough) return;
		void startAudio().catch(() => {});
		clearTimeout(cardTimer);
		cancelAnimationFrame(frame);
		fx?.clear();
		random = seededBy(day);
		pace = { rung: firstRung(strengthsNow()), fallMs: firstFallMs(record.medianMs) };
		wave = answered = firstHits = streak = bestRun = 0;
		times = [];
		helped = false;
		battle = null;
		key = null;
		lastPc = null;
		bestBefore = record.scores[mode] ?? 0;
		phase = 'play';
		beginWave();
		run();
	}

	function beginWave() {
		wave++;
		let targets: Target[];
		let scale: string | null = null;
		if (fleet === 'notes') {
			key = null;
			targets = pickSet(met, (entry) => notes.strengthOf(sight, entry), random, {
				size: SHIPS
			}).map(noteTarget);
		} else {
			key = pickKey(games.rows, keysOpen, key, random);
			const course = degreeCourse(key);
			const progress = degreeProgress(games.rows, key);
			targets = pickSet(degreesOf(key), (entry) => course.strengthOf(progress, entry), random, {
				size: SHIPS
			}).map(degreeTarget);
			const known = Object.values(progress.strength);
			// A scale nobody has met is read out before it is asked for.
			if (known.reduce((sum, value) => sum + value, 0) < 14) {
				scale = degreesOf(key)
					.map((entry) => entry.name)
					.join(' ');
				helped = true;
			}
		}
		const rung = scale ? { ...RUNGS[pace.rung], over: true } : RUNGS[pace.rung];
		if (rung.over) helped = true;
		waveLanded = 0;
		waveShips = targets.length;
		battle = startWave(mode, targets, rung, pace.fallMs, {
			shields: battle?.shields ?? SHIELDS,
			score: battle?.score ?? 0,
			nextId: battle?.nextId ?? 1
		});
		note = null;
		const place = key ? `In ${degreesOf(key)[0].keyName}` : 'Notes';
		card = {
			caption: mode === 'waves' ? `Wave ${wave} of ${WAVES}` : `Wave ${wave}`,
			title: place,
			detail:
				scale ?? (rung.over ? 'Each ship comes down over its own key' : 'Ships come down anywhere')
		};
		announcement = `${card.caption}. ${card.title}. ${card.detail}.`;
		clearTimeout(cardTimer);
		cardTimer = setTimeout(endCard, scale ? SCALE_MS : CARD_MS);
	}

	function endCard() {
		clearTimeout(cardTimer);
		card = null;
	}

	function run() {
		cancelAnimationFrame(frame);
		let before = performance.now();
		const turn = (now: number) => {
			// Never more than a tenth of a second: a tab that was hidden comes back
			// to the ships where they were, not to a pile of them on the keyboard.
			const passed = Math.min(100, now - before);
			before = now;
			if (phase !== 'play') return;
			if (!card && battle) {
				const next = step(battle, passed, random, calm);
				const arrived = next.battle.nextId !== battle.nextId;
				battle = next.battle;
				if (arrived) say(battle.ships[battle.ships.length - 1]);
				settle(next.landed);
			}
			frame = requestAnimationFrame(turn);
		};
		frame = requestAnimationFrame(turn);
	}

	const say = (ship: Ship) => (announcement = `${ship.label}${ship.sub ? ` ${ship.sub}` : ''}`);

	function show(next: NonNullable<typeof note>, forMs: number) {
		note = next;
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => (note = null), forMs);
	}

	/** What one ship says about the note on it. Only its first time down counts. */
	function learn(ship: Ship, hit: boolean) {
		if (ship.landings > 0) return;
		const before = streak;
		answered++;
		if (hit) {
			firstHits++;
			streak++;
			bestRun = Math.max(bestRun, streak);
			times.push(ship.waited);
		} else {
			streak = 0;
			waveLanded++;
		}
		const words = callout({ count: before, best: 0 }, { count: streak, best: 0 });
		if (words) fx?.say(words, ship.pc);

		const outcome = { hit, quick: hit && ship.waited <= QUICK_MS };
		if (key) {
			const course = degreeCourse(key);
			const progress = degreeProgress(games.rows, key);
			const entry = degreesOf(key).find((other) => DEGREE_NAMES.fact(other) === ship.fact);
			if (!entry) return;
			const evidence = !hit || counts(ship, course.strengthOf(progress, entry));
			games.save(
				evidence ? course.scored(progress, entry, outcome) : progress,
				degreesOf(key),
				DEGREE_NAMES,
				{ touched: [entry] }
			);
			return;
		}
		const entry = NOTES.find((other) => noteFact(other.id) === ship.fact);
		if (!entry) return;
		const evidence = !hit || counts(ship, notes.strengthOf(sight, entry));
		games.save(evidence ? notes.scored(sight, entry, outcome) : sight, NOTES, NOTE_NAMES, {
			touched: [entry]
		});
	}

	/** Ships that reached the keyboard, and whatever that ends. */
	function settle(landed: Ship[]) {
		for (const ship of landed) {
			learn(ship, false);
			sing(ship.pc, 0.4);
			const text = ship.sub ? `${ship.label} ${ship.sub} is ${ship.name}` : `${ship.name} is here`;
			show({ text, key: LOW + ship.pc, name: ship.name, landed: true }, 1800);
			announcement = `${text}.`;
		}
		if (!battle) return;
		if (isLost(battle)) return void finish();
		if (!isCleared(battle)) return;
		if (mode === 'waves' && wave >= WAVES) return void finish();
		pace = nextPace(pace, (waveShips - waveLanded) / waveShips);
		beginWave();
	}

	function played(midiNote: number) {
		if (phase !== 'play' || card || !battle) return;
		const pc = mod12(midiNote);
		const { battle: after, shot, worth } = fire(battle, pc);
		if (shot) {
			turret = lane(shot);
			beam = { id: ++shots, x: turret, y: shot.y, pc };
			struck = { position: positionOf(pc), name: shot.name };
			clearTimeout(hitTimer);
			hitTimer = setTimeout(() => {
				beam = null;
				struck = null;
			}, 420);
			fx?.spark(
				sky?.querySelector(`[data-ship="${shot.id}"]`),
				pc,
				0.4 + 0.6 * tierFor(streak).intensity
			);
			lastPc = pc;
			sing(pc, 0.55 + 0.25 * tierFor(streak).intensity);
			learn(shot, true);
			note = null;
			announcement = `${shot.name}, ${worth}.`;
		} else {
			turret = across(midiNote);
			const name = key
				? (degreesOf(key).find((entry) => entry.pc === pc)?.name ?? nameOfKey(pc))
				: nameOfKey(pc);
			show({ text: `That was ${name}`, key: fold(midiNote), name, landed: false }, 1100);
			announcement = `That was ${name}.`;
		}
		battle = after;
		if (calm) {
			const moved = shift(battle);
			battle = moved.battle;
			settle(moved.landed);
		} else {
			settle([]);
		}
	}

	async function finish() {
		if (phase !== 'play') return;
		clearTimeout(cardTimer);
		cancelAnimationFrame(frame);
		phase = 'done';
		card = null;
		note = null;
		keepRound();
		if (mode === 'waves' && answered > 0 && firstHits === answered) {
			fx?.finale([...new Set(met.map((entry) => entry.pc))], '');
		}
		announcement = `Finished. ${score} points, ${firstHits} of ${answered} before they landed.`;
		await tick();
		primaryButton?.focus({ preventScroll: true });
	}

	// -------------------------------------------------------------------------
	// Input
	// -------------------------------------------------------------------------

	/** The pedal, Enter or Space. It never does anything while ships are coming down. */
	function go(): boolean {
		if (phase !== 'play') start();
		else if (card) endCard();
		else return false;
		return true;
	}

	function onKey(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		if (event.key === 'Escape' && phase === 'play') {
			event.preventDefault();
			void finish();
		} else if ((event.key === 'Enter' || event.key === ' ') && !target?.closest('button, a')) {
			event.preventDefault();
			go();
		}
	}

	const knowThem = () =>
		games.save(
			notes.open(
				sight,
				NOTES.filter((entry) => !entry.odd)
			),
			NOTES,
			NOTE_NAMES
		);

	function toggleCalm() {
		calm = !calm;
		remember(CALM, calm);
	}
</script>

<svelte:head>
	<title>Note Invaders — Roundel</title>
	<meta name="description" content="Note names come down towards the keys. Play one to shoot it." />
</svelte:head>

<Fireworks
	enabled={fireworks}
	palette={page.data.settings?.colorMap}
	pc={phase === 'play' && streak >= 3 ? lastPc : null}
	intensity={tier.intensity}
	onready={(api) => (fx = api)}
/>

{#snippet hub()}
	{#if phase === 'play'}
		<p class="hub-caption">{mode === 'waves' ? `Wave ${wave} of ${WAVES}` : `Wave ${wave}`}</p>
		{#if key}
			<p class="hub-cue small">{degreesOf(key)[0].keyName}</p>
			<p class="hub-hint">major</p>
		{:else}
			<p class="hub-cue small">{struck?.name ?? 'Notes'}</p>
		{/if}
	{:else}
		<p class="hub-big">{met.length}</p>
		<p class="hub-hint">notes in the fleet</p>
	{/if}
{/snippet}

<main class="game" class:in-play={phase === 'play'}>
	<Masthead
		title="Note Invaders"
		subtitle="Names come down. Play one to shoot it."
		streak={phase === 'play' ? streak : null}
		switches={[
			{
				label: 'sound',
				on: sound,
				toggle: () => {
					sound = !sound;
					remember(SOUND, sound);
				}
			},
			{
				label: 'fireworks',
				on: fireworks,
				toggle: () => {
					fireworks = !fireworks;
					remember(FIREWORKS, fireworks);
				}
			}
		]}
	/>

	<section class="arena" aria-label="Note Invaders">
		<div class="stage" class:idle={phase !== 'play'}>
			<div class="sky" bind:this={sky}>
				{#if phase === 'play' && battle}
					<p class="score">
						<strong>{score}</strong>
						{#if mode === 'endless'}
							<span aria-label="{battle.shields} of {SHIELDS} shields left">
								{#each { length: SHIELDS } as _, i (i)}
									<i class="shield" class:gone={i >= battle.shields}></i>
								{/each}
							</span>
						{/if}
					</p>
				{/if}
				{#if card}
					<button type="button" class="wave-card" onclick={endCard}>
						<span class="hub-caption">{card.caption}</span>
						<span class="wave-title">{card.title}</span>
						<span class="wave-detail">{card.detail}</span>
					</button>
				{:else if phase === 'play' && battle}
					{#each battle.ships as ship (ship.id)}
						<div
							class="ship"
							class:calm
							data-ship={ship.id}
							style:left="{lane(ship)}%"
							style:top={depth(Math.min(1, ship.y))}
						>
							<svg viewBox="0 0 11 8" aria-hidden="true">
								<path
									d="M2 0h1v1h1v1h3V1h1V0h1v1H8v1h1v1h1v1h1v3h-1V5H9v2H8V6H3v1H2V5H1v2H0V4h1V3h1V2h1V1H2zM3 3v1h1V3zm4 0v1h1V3z"
									fill-rule="evenodd"
								/>
							</svg>
							<span class="label">{ship.label}</span>
							{#if ship.sub}<span class="sub">{ship.sub}</span>{/if}
						</div>
					{/each}
					{#if beam}
						{#key beam.id}
							<div
								class="beam"
								style:left="{beam.x}%"
								style:top={depth(beam.y)}
								style:--pitch="var(--pc-{beam.pc})"
							></div>
						{/key}
					{/if}
					<div class="turret" style:left="{turret}%"></div>
					{#if note}<p class="note">{note.text}</p>{/if}
				{:else if phase === 'done'}
					<p class="final"><strong>{score}</strong><span>points</span></p>
				{/if}
			</div>
			<GameKeyboard
				{names}
				found={note?.landed && note.key !== undefined ? [note.key] : []}
				stray={note && !note.landed ? (note.key ?? null) : null}
				voice={phase !== 'play' && sound}
			/>
		</div>

		<div class="side">
			<div class="panel">
				{#if phase === 'play'}
					<div class="lens">
						<h2>{FLEETS[fleet].title}</h2>
						<p>
							{key
								? `Play the note each number stands for in ${degreesOf(key)[0].keyName}.`
								: 'Play the note on a ship to shoot it. The lowest goes first.'}
							{calm ? ' Ships move once for each note you play.' : ''}
						</p>
					</div>
					<p class="controls">A to K on the computer keyboard</p>
					<button type="button" class="quiet" onclick={() => void finish()}
						>End <kbd>Esc</kbd></button
					>
				{:else}
					{#if phase === 'done'}
						<h2>{answered > 0 && firstHits === answered ? 'Nothing landed' : 'Round done'}</h2>
						<p class="summary">
							{firstHits} of {answered} shot before they landed{bestRun >= 2
								? ` · best run ${bestRun}`
								: ''}.
							{#if score > bestBefore && bestBefore > 0}
								Your best so far.
							{:else if bestBefore > score}
								Your best is {bestBefore}.
							{/if}
						</p>
					{:else}
						<h2>Know a note before it lands.</h2>
					{/if}

					<div class="choices" role="group" aria-label="What the ships carry">
						{#each Object.entries(FLEETS) as [id, entry] (id)}
							<button
								type="button"
								class="choice"
								class:on={fleet === id}
								aria-pressed={fleet === id}
								onclick={() => (fleet = id as Fleet)}>{entry.title}</button
							>
						{/each}
					</div>
					<p class="summary">
						{FLEETS[fleet].detail}
						{#if fleet === 'degrees'}
							Open now: {keysOpen.map((entry) => entry.name).join(', ')}.
						{/if}
					</p>

					{#if fleet === 'notes' && !enough}
						<p class="summary">
							The fleet is made of notes you have met, and there are not three yet.
						</p>
						<a class="action" href="/games/key-finder"
							>Meet them in Key Finder <span aria-hidden="true">▶</span></a
						>
						<button type="button" class="quiet" onclick={knowThem}
							>I can already name the keys</button
						>
					{:else}
						<div class="choices" role="group" aria-label="Kind of battle">
							{#each Object.entries(MODES) as [id, entry] (id)}
								<button
									type="button"
									class="choice"
									class:on={mode === id}
									aria-pressed={mode === id}
									onclick={() => (mode = id as Mode)}>{entry.title}</button
								>
							{/each}
							<button
								type="button"
								class="choice"
								class:on={calm}
								aria-pressed={calm}
								onclick={toggleCalm}>Step by step</button
							>
						</div>
						<p class="summary">
							{MODES[mode].detail}
							{calm ? 'Ships wait, and move down a row for each note you play.' : ''}
						</p>
						<button class="action" type="button" bind:this={primaryButton} onclick={start}
							>{phase === 'done' ? 'Again' : 'Play'} <span aria-hidden="true">▶</span></button
						>
						<p class="controls">Enter, Space or the sustain pedal</p>
					{/if}
				{/if}
			</div>
			<div class="dial">
				<CircleBoard
					{stations}
					{hub}
					label="The twelve notes round the circle, with C at 12 o’clock"
					whoLivesAt={facesAt}
					listen={phase !== 'play'}
					impact={struck ? { firedAt: struck.position, target: struck, hit: true } : undefined}
					onaim={() => {}}
					onfire={(position) =>
						void playChord([LOW + pitchClassOfCof(position)], 0.8, 0.6).catch(() => {})}
				/>
			</div>
		</div>
		<p class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
	</section>
</main>

<style>
	.stage {
		width: 100%;
		max-width: clamp(22rem, 52dvh, 34rem);
		margin-inline: auto;
	}

	.sky {
		position: relative;
		height: clamp(15rem, 46dvh, 28rem);
		overflow: hidden;
		border: 1px solid var(--color-ground-line);
		border-bottom-color: var(--color-ink-dim);
		border-radius: 8px 8px 0 0;
		background: var(--color-ground-raised);
	}

	.score {
		position: absolute;
		top: 0.6rem;
		right: 0.8rem;
		z-index: 2;
		display: grid;
		justify-items: end;
		gap: 0.3rem;
		color: var(--color-ink-muted);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.shield {
		display: inline-block;
		width: 1rem;
		height: 0.4rem;
		margin-left: 0.2rem;
		border: 1px solid var(--color-ink);
		border-radius: 2px;
		background: var(--color-ink);
	}

	.shield.gone {
		border-color: var(--color-ink-dim);
		border-style: dashed;
		background: transparent;
	}

	.ship {
		position: absolute;
		display: grid;
		justify-items: center;
		transform: translateX(-50%);
		color: var(--color-ink);
		line-height: 1;
	}

	.ship.calm {
		transition: top 200ms var(--ease-wheel);
	}

	.ship svg {
		width: 1.9rem;
		fill: var(--color-ink-dim);
	}

	.label {
		margin-top: 0.15rem;
		font-size: 1.7rem;
		font-weight: 650;
		letter-spacing: -0.04em;
	}

	.sub {
		color: var(--color-ink-muted);
		font: 0.68rem var(--font-mono);
		white-space: nowrap;
	}

	.beam {
		position: absolute;
		bottom: 0.7rem;
		width: 3px;
		border-radius: 2px;
		background: var(--pitch);
		transform: translateX(-50%);
		animation: beam 320ms var(--ease-wheel) both;
	}

	@keyframes beam {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	.turret {
		position: absolute;
		bottom: 0;
		width: 1.5rem;
		height: 0.75rem;
		background: var(--color-ink);
		clip-path: polygon(0 100%, 0 55%, 40% 55%, 40% 0, 60% 0, 60% 55%, 100% 55%, 100% 100%);
		transform: translateX(-50%);
		transition: left 110ms var(--ease-wheel);
	}

	.note {
		position: absolute;
		top: 0.7rem;
		left: 0.8rem;
		z-index: 2;
		color: var(--color-ink-muted);
		font-size: 0.95rem;
	}

	.wave-card {
		position: absolute;
		inset: 0;
		display: grid;
		width: 100%;
		place-content: center;
		justify-items: center;
		gap: 0.5rem;
		padding: 1rem;
		text-align: center;
		cursor: pointer;
	}

	.wave-title {
		font-size: 2.6rem;
		font-weight: 650;
		letter-spacing: -0.05em;
		line-height: 1.05;
	}

	.wave-detail {
		color: var(--color-ink-muted);
		font-size: 1.1rem;
		word-spacing: 0.15em;
	}

	.final {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		color: var(--color-ink-muted);
	}

	.final strong {
		color: var(--color-ink);
		font: 500 4rem/1 var(--font-mono);
	}

	.side {
		display: grid;
		gap: 1.6rem;
	}

	.side .dial {
		max-width: 19rem;
		margin-inline: 0;
	}

	/* The keyboard runs wider than the page here, and a ship has to be over its key. */
	@media (max-width: 30rem) {
		.sky {
			margin-inline: -0.6rem;
		}
	}

	@media (max-width: 52rem) {
		.side .dial {
			margin-inline: auto;
		}

		/* Before a battle the choices come first; in one, only the ships matter. */
		.stage.idle {
			order: 2;
		}

		.stage.idle .sky:not(:has(.final)) {
			display: none;
		}

		:global(.in-play) .side .dial {
			display: none;
		}
	}
</style>
