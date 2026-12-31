<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import Fireworks, { type FireworksApi } from '$lib/components/Fireworks.svelte';
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import { crumble, playChord, startAudio, thud } from '$lib/audio/engine';
	import { callout, tierFor } from '$lib/effects/streak';
	import CircleBoard, { type StationView } from '$lib/games/CircleBoard.svelte';
	import GameKeyboard, { fold, KEYS_SHOWN, LOW } from '$lib/games/GameKeyboard.svelte';
	import { Ending } from '$lib/games/ending.svelte';
	import MarkRow from '$lib/games/MarkRow.svelte';
	import Masthead from '$lib/games/Masthead.svelte';
	import { getGames } from '$lib/games/context';
	import { notes } from '$lib/games/finder';
	import {
		circleFrom,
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
		lowest,
		NEW_SCALE,
		nextPace,
		noteTarget,
		openKeys,
		pickKey,
		RUNGS,
		shift,
		SHIELD_AT,
		SHIELDS,
		shieldUnder,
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
	import { median, pickSet, QUICK_MS, SOLID, type Progress } from '$lib/games/mastery';
	import { seededBy } from '$lib/games/menu';
	import { facesAt, noteStations, positionOf } from '$lib/games/note-circle';
	import { nameOfKey, NOTES, noteById } from '$lib/games/notes';
	import {
		emptySummary,
		NOTE_NAMES,
		noteFact,
		progressFrom,
		type FactRow
	} from '$lib/games/record';
	import { holdBack, marksGained, movesBetween, type Move } from '$lib/games/replay';
	import Formation from '$lib/games/scenes/Fleet.svelte';
	import InvadersScene from '$lib/games/scenes/InvadersScene.svelte';
	import {
		BUNKER,
		CANNON,
		DEBRIS,
		fleetOf,
		keyboardRecord,
		RUBBLE,
		SILHOUETTES,
		type FleetShip
	} from '$lib/games/scenes/scene';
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
			detail: 'Four waves of six. A ship that lands comes round again over its key.'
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
	const record = $derived(games.summaries.invaders ?? emptySummary());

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
	/** How long this wave's first answers took. */
	let waveTimes: number[] = [];
	/** This wave's scale was read out, so how it went says nothing about the pace. */
	let readOut = false;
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
	/** From the key that was played to the ship it hit, in the sky's own pixels. */
	let shot = $state.raw<{ id: number; from: number; x: number; y: number; pc: number } | null>(
		null
	);
	/** Where the cannon is, in percent: always over the last key played. */
	let cannon = $state(50);
	/** Shields that are down, by where they stood. */
	let gone = $state.raw<number[]>([]);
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
	let skyWidth = $state(0);
	let skyHeight = $state(0);
	const ending = new Ending();
	/** The record as it stood when the round began. */
	let rowsBefore = $state.raw<FactRow[]>([]);
	/** The keys the numbers were in, for drawing a fleet of each at the end. */
	let keysPlayed = $state.raw<string[]>([]);
	let primaryButton = $state<HTMLButtonElement>();

	const tier = $derived(tierFor(streak));
	let lastPc = $state<number | null>(null);
	const score = $derived(battle?.score ?? 0);

	const layout = keyLayout(LOW, KEYS_SHOWN);
	const across = (midiNote: number) =>
		(100 * keyCentre(layout.keys[fold(midiNote) - LOW])) / layout.width;
	const lane = (ship: Ship) => (ship.x === null ? across(LOW + ship.pc) : 6 + 88 * ship.x);
	/** Where a ship's top edge is, between the line of ships to come and the ground. */
	const depth = (y: number) =>
		`calc(var(--line) + ${y} * (100% - var(--line) - var(--ship) - var(--ground)))`;

	const inKey = $derived(
		key && phase === 'play' ? new Set(degreesOf(key).map((entry) => positionOf(entry.pc))) : null
	);
	const stations = $derived.by((): StationView[] =>
		phase === 'play'
			? Array.from({ length: 12 }, (_, position) => ({
					labels: [],
					within: inKey?.has(position)
				}))
			: noteStations(shown)
	);

	/** The notes as they are drawn: at the end of a round, with its changes still to come. */
	const shown = $derived(
		phase === 'done'
			? holdBack(progressFrom(rowsBefore, NOTES, NOTE_NAMES, notes.fresh), sight, ending.held)
			: sight
	);
	const movedPc = $derived(
		phase === 'done' && ending.latest ? noteById(ending.latest.id)?.pc : undefined
	);

	/** A fleet of the notes, or one for each of the last few keys the numbers were in. */
	const fleets = $derived.by((): { id: string; name?: string; ships: FleetShip[] }[] => {
		if (phase !== 'done') return [];
		if (!keysPlayed.length) return [{ id: 'notes', ships: fleetOf(shown) }];
		return keysPlayed.slice(-3).map((id) => {
			const now = holdBack(
				degreeProgress(rowsBefore, id),
				degreeProgress(games.rows, id),
				ending.held
			);
			return {
				id,
				name: degreesOf(id)[0].keyName,
				ships: degreesOf(id).map((entry): FleetShip => {
					const strength = now.strength[entry.id] ?? 0;
					return {
						pc: entry.pc,
						silhouette: degreeTarget(entry).silhouette,
						look: strength >= SOLID ? 'solid' : strength > 0 ? 'met' : 'absent',
						label: String(entry.n)
					};
				})
			};
		});
	});
	const joinedIn = (id: string) => {
		const move = ending.latest;
		if (!move) return undefined;
		if (id === 'notes') return movedPc;
		return degreesOf(id).find((entry) => entry.id === move.id)?.pc;
	};

	/** The scene is 320 across and stands on the keys; the sky over it is as tall as it is. */
	const lift = $derived(skyWidth ? Math.max(0, (320 * skyHeight) / skyWidth - 152) : 0);

	const names = $derived.by((): Record<number, string> => {
		if (note?.key !== undefined && note.name) return { [note.key]: note.name };
		if (phase === 'play') return {};
		const on: Record<number, string> = {};
		for (const entry of notes.met(shown)) on[LOW + entry.pc] ??= entry.name;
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
			ending.stop();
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
		ending.stop();
		fx?.clear();
		rowsBefore = games.rows;
		keysPlayed = [];
		gone = [];
		cannon = 50;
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
			keysPlayed = [...keysPlayed.filter((played) => played !== key), key];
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
		readOut = scale !== null;
		const at = readOut ? NEW_SCALE : pace;
		waveTimes = [];
		waveLanded = 0;
		waveShips = targets.length;
		battle = startWave(mode, targets, RUNGS[at.rung], at.fallMs, {
			shields: battle?.shields ?? SHIELDS,
			score: battle?.score ?? 0,
			nextId: battle?.nextId ?? 1
		});
		note = null;
		const place = key ? `In ${degreesOf(key)[0].keyName}` : 'Notes';
		card = {
			caption: mode === 'waves' ? `Wave ${wave} of ${WAVES}` : `Wave ${wave}`,
			title: place,
			detail: scale ?? 'They come down anywhere'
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
			waveTimes.push(ship.waited);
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
			games.save(course.scored(progress, entry, outcome), degreesOf(key), DEGREE_NAMES, {
				touched: [entry]
			});
			return;
		}
		const entry = NOTES.find((other) => noteFact(other.id) === ship.fact);
		if (!entry) return;
		games.save(notes.scored(sight, entry, outcome), NOTES, NOTE_NAMES, {
			touched: [entry]
		});
	}

	/** Ships that reached the keyboard, and whatever that ends. */
	function settle(landed: Ship[]) {
		for (const ship of landed) {
			learn(ship, false);
			sing(ship.pc, 0.4);
			if (mode === 'endless') {
				const hit = shieldUnder(lane(ship) / 100, gone);
				if (hit !== undefined) gone = [...gone, hit];
			}
			if (sound) void (mode === 'endless' ? crumble() : thud(0.35)).catch(() => {});
			const text = ship.sub ? `${ship.label} ${ship.sub} is ${ship.name}` : `${ship.name} is here`;
			show({ text, key: LOW + ship.pc, name: ship.name, landed: true }, 1800);
			announcement = `${text}.`;
		}
		if (!battle) return;
		if (isLost(battle)) return void finish();
		if (!isCleared(battle)) return;
		if (mode === 'waves' && wave >= WAVES) return void finish();
		if (!readOut) pace = nextPace(pace, (waveShips - waveLanded) / waveShips, median(waveTimes));
		beginWave();
	}

	function played(midiNote: number) {
		if (phase !== 'play' || card || !battle) return;
		const pc = mod12(midiNote);
		const { battle: after, shot: hit, worth } = fire(battle, pc);
		cannon = across(midiNote);
		if (hit) {
			const ship = sky?.querySelector(`[data-ship="${hit.id}"] svg`);
			aimAt(ship, pc);
			struck = { position: positionOf(pc), name: hit.name };
			clearTimeout(hitTimer);
			hitTimer = setTimeout(() => {
				shot = null;
				struck = null;
			}, 520);
			fx?.spark(ship, pc, 0.4 + 0.6 * tierFor(streak).intensity);
			lastPc = pc;
			sing(pc, 0.55 + 0.25 * tierFor(streak).intensity);
			learn(hit, true);
			note = null;
			announcement = `${hit.name}, ${worth}.`;
		} else {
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

	/** The beam starts at the key, so a ship that came down elsewhere still says where its note is. */
	function aimAt(ship: Element | null | undefined, pc: number) {
		if (!sky || !ship) return;
		const [box, at] = [sky.getBoundingClientRect(), ship.getBoundingClientRect()];
		shot = {
			id: ++shots,
			from: (cannon / 100) * skyWidth,
			x: at.x + at.width / 2 - box.x - sky.clientLeft,
			y: at.y + at.height / 2 - box.y - sky.clientTop,
			pc
		};
	}

	/** What the round changed, played onto the fleet and the keys under it. */
	function replay(marksBefore: typeof record.marks) {
		const moves = keysPlayed.length
			? keysPlayed
					.slice(-3)
					.flatMap((id) =>
						movesBetween(degreeProgress(rowsBefore, id), degreeProgress(games.rows, id))
					)
			: movesBetween(progressFrom(rowsBefore, NOTES, NOTE_NAMES, notes.fresh), sight);
		const pcOf = (move: Move) =>
			noteById(move.id)?.pc ??
			keysPlayed.flatMap(degreesOf).find((entry) => entry.id === move.id)?.pc;
		ending.play(moves, marksGained(marksBefore, record.marks), {
			move: (move) => {
				const pc = pcOf(move);
				if (sound && pc !== undefined && move.kind !== 'fell')
					void playChord([LOW + pc], 0.25, 0.45).catch(() => {});
			},
			mark: () => sound && void thud(0.7).catch(() => {})
		});
	}

	async function finish() {
		if (phase !== 'play') return;
		clearTimeout(cardTimer);
		cancelAnimationFrame(frame);
		phase = 'done';
		card = null;
		note = null;
		shot = null;
		const marksBefore = record.marks;
		keepRound();
		replay(marksBefore);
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
			<div
				class="sky"
				class:shielded={phase === 'play' && mode === 'endless'}
				bind:this={sky}
				bind:clientWidth={skyWidth}
				bind:clientHeight={skyHeight}
			>
				{#if phase === 'ready'}
					<svg class="scene playing" viewBox="0 {-lift} 320 {152 + lift}" aria-hidden="true">
						<InvadersScene {sight} {lift} />
					</svg>
				{:else if phase === 'done'}
					<div class="debrief">
						<svg
							viewBox="0 0 320 {fleets[0]?.name ? 14 + fleets.length * 40 : 72}"
							aria-hidden="true"
						>
							{#each fleets as fleetShown, i (fleetShown.id)}
								<g transform="translate(0 {14 + i * 40})">
									{#if fleetShown.name}
										<text class="fleet-key" x="300" y="13">{fleetShown.name}</text>
										<Formation
											ships={fleetShown.ships}
											scale={1.6}
											row={0}
											joined={joinedIn(fleetShown.id)}
										/>
									{:else}
										<Formation ships={fleetShown.ships} joined={joinedIn(fleetShown.id)} />
									{/if}
								</g>
							{/each}
						</svg>
						<p class="final"><strong>{score}</strong><span>points</span></p>
					</div>
				{/if}
				{#if phase === 'play' && battle}
					<p class="score">
						<strong>{score}</strong>
						{#if mode === 'endless'}
							<span class="sr-only">{battle.shields} of {SHIELDS} shields left</span>
						{/if}
					</p>
					{#if mode === 'endless'}
						{#each SHIELD_AT as at, i (i)}
							<svg class="bunker" viewBox="0 0 14 6" style:left="{at * 100}%" aria-hidden="true">
								{#if gone.includes(i)}
									<path d={RUBBLE} />
									{#each { length: 14 } as _, block (block)}
										<rect
											class="block"
											style:--dx="{((block * 5) % 7) - 3}px"
											style:--dy="{2 + (block % 4)}px"
											x={(block % 7) * 2}
											y={block < 7 ? 0 : 2}
											width="2"
											height="2"
										/>
									{/each}
								{:else}
									<path d={BUNKER} />
								{/if}
							</svg>
						{/each}
					{/if}
				{/if}
				{#if card}
					<button type="button" class="wave-card" onclick={endCard}>
						<span class="hub-caption">{card.caption}</span>
						<span class="muster" aria-hidden="true">
							{#each battle?.coming ?? [] as target, i (i)}
								<svg viewBox="0 0 11 8"><path d={SILHOUETTES[target.silhouette]} /></svg>
							{/each}
						</span>
						<span class="wave-title">{card.title}</span>
						<span class="wave-detail">{card.detail}</span>
					</button>
				{:else if phase === 'play' && battle}
					<!-- The rest of the wave, waiting. One that lands goes back to the end of the line. -->
					<p class="line" aria-label="{battle.coming.length} still to come">
						{#each battle.coming as target, i (i)}
							<svg viewBox="0 0 11 8" aria-hidden="true">
								<path d={SILHOUETTES[target.silhouette]} />
							</svg>
						{/each}
					</p>
					{@const next = lowest(battle.ships)?.id}
					{#each battle.ships as ship (ship.id)}
						<div
							class="ship"
							class:calm
							class:next={ship.id === next}
							data-ship={ship.id}
							style:left="{lane(ship)}%"
							style:top={depth(Math.min(1, ship.y))}
						>
							<svg viewBox="0 0 11 8" aria-hidden="true">
								<path d={SILHOUETTES[ship.silhouette]} />
							</svg>
							<span class="label">{ship.label}</span>
							{#if ship.sub}<span class="sub">{ship.sub}</span>{/if}
						</div>
					{/each}
					{#if shot}
						{#key shot.id}
							<svg class="shot" style:--tint="var(--pc-{shot.pc})" aria-hidden="true">
								<line x1={shot.from} y1={skyHeight - 18} x2={shot.x} y2={shot.y} />
								{#each DEBRIS as { dx, dy }, i (i)}
									<rect
										class="bit"
										style:--dx="{dx * 1.6}px"
										style:--dy="{dy * 1.6}px"
										x={shot.x - 4}
										y={shot.y - 4}
										width="8"
										height="8"
									/>
								{/each}
							</svg>
						{/key}
					{/if}
					<svg class="cannon" viewBox="0 0 11 5" style:left="{cannon}%" aria-hidden="true">
						<path d={CANNON} />
					</svg>
					{#if note}<p class="note">{note.text}</p>{/if}
				{/if}
			</div>
			<GameKeyboard
				{names}
				found={note?.landed && note.key !== undefined ? [note.key] : []}
				stray={note && !note.landed ? (note.key ?? null) : null}
				voice={phase !== 'play' && sound}
				record={phase === 'play' ? undefined : keyboardRecord(shown)}
				moved={movedPc}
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
						<MarkRow marks={record.marks} stamped={ending.stamped} owed={ending.owed} />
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
					{#if phase === 'ready'}
						<p class="summary">
							{FLEETS[fleet].detail}
							{#if fleet === 'degrees'}
								Open now: {keysOpen.map((entry) => entry.name).join(', ')}.
							{/if}
						</p>
					{/if}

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
						{#if phase === 'ready'}
							<p class="summary">
								{MODES[mode].detail}
								{calm ? 'Ships wait, and move down a row for each note you play.' : ''}
							</p>
						{/if}
						<button class="action" type="button" bind:this={primaryButton} onclick={start}
							>{phase === 'done' ? 'Again' : 'Play'} <span aria-hidden="true">▶</span></button
						>
						<p class="controls">Enter, Space or the sustain pedal</p>
						{#if phase === 'ready' && record.rounds > 0}<MarkRow marks={record.marks} />{/if}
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
					fresh={movedPc === undefined ? undefined : positionOf(movedPc)}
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
		/* The line of ships to come, a ship with its label, and what stands on the ground. */
		--line: 1.9rem;
		--ship: 3.9rem;
		--ground: 1.1rem;
		position: relative;
		height: clamp(15rem, 46dvh, 28rem);
		overflow: hidden;
		border: 1px solid var(--color-ground-line);
		border-bottom-color: var(--color-ink-dim);
		border-radius: 8px 8px 0 0;
		background: var(--color-ground-raised);
	}

	.sky.shielded {
		--ground: 2.6rem;
	}

	.scene {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.score {
		position: absolute;
		top: 0.5rem;
		right: 0.8rem;
		z-index: 2;
		color: var(--color-ink-muted);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.line {
		position: absolute;
		top: 0.7rem;
		left: 0.8rem;
		display: flex;
		gap: 0.35rem;
	}

	.line svg {
		width: 1.1rem;
		fill: var(--color-ink-dim);
	}

	.bunker {
		position: absolute;
		bottom: 1.15rem;
		width: 3.4rem;
		overflow: visible;
		transform: translateX(-50%);
		fill: var(--color-ink-muted);
	}

	.block {
		opacity: 0;
		animation: crumble 620ms ease-in;
	}

	@keyframes crumble {
		from {
			opacity: 1;
		}
		70% {
			opacity: 1;
		}
		to {
			opacity: 0;
			translate: var(--dx) var(--dy);
		}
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

	/* The lowest is the question. The others can wait. */
	.ship.next svg {
		fill: var(--color-ink);
	}

	.ship:not(.next) .label {
		color: var(--color-ink-muted);
	}

	.sky path {
		shape-rendering: crispEdges;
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

	.shot {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}

	.shot line {
		stroke: var(--tint);
		stroke-width: 3;
		opacity: 0;
		animation: beam 300ms var(--ease-wheel);
	}

	.bit {
		fill: var(--tint);
		opacity: 0;
		animation: burst 460ms ease-out;
	}

	@keyframes beam {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	@keyframes burst {
		0%,
		50% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			translate: var(--dx) var(--dy);
		}
	}

	.cannon {
		position: absolute;
		bottom: 0;
		width: 2.2rem;
		fill: var(--color-ink);
		transform: translateX(-50%);
		transition: left 90ms var(--ease-wheel);
	}

	.note {
		position: absolute;
		top: 1.8rem;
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

	.muster {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.7rem;
		margin-block: 0.3rem 0.5rem;
	}

	.muster svg {
		width: 2.2rem;
		fill: var(--color-ink);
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

	.debrief {
		display: grid;
		height: 100%;
		grid-template-rows: auto 1fr;
	}

	.fleet-key {
		fill: var(--color-ink-muted);
		font: 650 15px var(--font-display);
		text-anchor: middle;
	}

	.final {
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

		/*
		 * Before a battle the picture comes first and Play straight after it, with
		 * the keyboard below: together they are taller than a phone.
		 */
		.stage.idle,
		.stage.idle + .side {
			display: contents;
		}

		.stage.idle .sky {
			height: auto;
			aspect-ratio: 16 / 9;
			border-radius: 8px;
		}

		.stage.idle .sky:has(.debrief) {
			aspect-ratio: auto;
			padding-bottom: 1rem;
		}

		.stage.idle + .side .panel {
			order: 1;
		}

		.stage.idle > :global(.keys) {
			order: 2;
		}

		.stage.idle + .side .dial {
			order: 3;
		}

		:global(.in-play) .side .dial {
			display: none;
		}
	}
</style>
