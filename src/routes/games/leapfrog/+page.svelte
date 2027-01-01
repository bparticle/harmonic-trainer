<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import Fireworks, { type FireworksApi } from '$lib/components/Fireworks.svelte';
	import { keyCentre, keyLayout } from '$lib/components/Keyboard.svelte';
	import { playChord, playSequence, startAudio, thud } from '$lib/audio/engine';
	import { callout, tierFor } from '$lib/effects/streak';
	import GameKeyboard from '$lib/games/GameKeyboard.svelte';
	import { Ending } from '$lib/games/ending.svelte';
	import MarkRow from '$lib/games/MarkRow.svelte';
	import Masthead from '$lib/games/Masthead.svelte';
	import TripCircle from '$lib/games/TripCircle.svelte';
	import { getGames } from '$lib/games/context';
	import {
		COUNT,
		COUNT_BELOW,
		EAR_POOL,
		FROM,
		heardLeaps,
		introduce,
		land,
		leaps,
		letterKey,
		MIDDLE,
		openLeapEar,
		planTrip,
		together,
		TRIP,
		type Step,
		type Trip
	} from '$lib/games/leapfrog';
	import { counted, HEARD_LEAPS, inWords, leapById, LEAPS, type Leap } from '$lib/games/leaps';
	import { MAX_STRENGTH, median, QUICK_MS, SOLID, type Progress } from '$lib/games/mastery';
	import { seededBy } from '$lib/games/menu';
	import { nameOfKey } from '$lib/games/notes';
	import { LEAP_NAMES, progressFrom } from '$lib/games/record';
	import { holdBack, marksGained, movesBetween } from '$lib/games/replay';
	import { leapInSight, leapRecord } from '$lib/games/scenes/scene';
	import { FIREWORKS, remember, remembered, SOUND } from '$lib/games/switches';
	import { midi } from '$lib/midi/shared.svelte';
	import HopBand, { type Arc, type Mark } from '$lib/recipes/HopBand.svelte';
	import { mod12 } from '$lib/wheel/geometry';
	import '$lib/games/game.css';

	/*
	 * Leapfrog. `leapfrog.ts` plans the trip and judges a key; this walks it.
	 *
	 * You start by standing somewhere, so the hand and the drawing begin on the
	 * same note, and after a miss you stand on the right key before going on. The
	 * next leap is measured from there, and a hand left on the wrong key would
	 * measure it wrong.
	 */

	type Mode = 'trip' | 'ear';
	const MODES: Record<Mode, { title: string; detail: string }> = {
		trip: { title: 'By name', detail: 'Eight leaps, and the last one brings you home.' },
		ear: { title: 'By ear', detail: 'The same trip, with each leap played instead of named.' }
	};
	type Ask = { kind: 'start' } | { kind: 'intro' | 'leap'; step: Step };
	type Result =
		| { kind: 'hit'; quick: boolean }
		/** `by` is how far was played instead; null when the question was passed. */
		| { kind: 'miss'; by: number | null; settled: boolean };

	const NOTHING: Progress = { strength: {}, waiting: [], bestStreak: 0 };
	const HIT_MS = 680;
	const capital = (words: string) => words[0].toUpperCase() + words.slice(1);

	const games = getGames();
	const sight = $derived<Progress>(progressFrom(games.rows, LEAPS, LEAP_NAMES, leaps.fresh));
	const savedEar = $derived<Progress>(
		progressFrom(games.rows, HEARD_LEAPS, LEAP_NAMES, () => NOTHING, { sense: 'hear' })
	);
	/** With anything that is ready to be heard already in it. */
	const ear = $derived(openLeapEar(sight, savedEar));

	let mode = $state<Mode>('trip');
	let phase = $state<'ready' | 'play' | 'done'>('ready');
	let asks = $state.raw<Ask[]>([]);
	let at = $state(0);
	let trip = $state.raw<Trip | null>(null);
	/** How many leaps of the trip have been landed. */
	let landed = $state(0);
	let result = $state.raw<Result | null>(null);
	/** Something to say about a key that was not an answer. */
	let aside = $state('');
	/** The key last stood on, as it was really played. */
	let stood = $state(MIDDLE);
	/** The last key was one of the drawn ones, or a letter, and not a real piano's. */
	let drawn = $state(true);
	let pressed = false;
	let justMet: Leap[] = [];
	let helped = false;
	let pips = $state.raw<Array<{ state: 'open' | 'hit' | 'slip'; pc?: number }>>([]);
	let firstHits = $state(0);
	let answered = $state(0);
	let streak = $state(0);
	let roundBest = $state(0);
	let times: number[] = [];
	let roundStart = $state.raw<Progress>(NOTHING);
	let upcoming = $state.raw<Leap | undefined>(undefined);
	const ending = new Ending();
	let sound = $state(true);
	let fireworks = $state(true);
	let fx: FireworksApi | null = null;
	let random = Math.random;
	let day: string | null = null;
	let shownAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let announcement = $state('');
	let cue = $state<HTMLElement>();
	let lane = $state<HTMLElement>();
	let primaryButton = $state<HTMLButtonElement>();

	const ask = $derived(phase === 'play' ? asks[at] : undefined);
	const step = $derived(ask && ask.kind !== 'start' ? ask.step : undefined);
	const kept = $derived(mode === 'ear' ? ear : sight);
	const inPlay = $derived(Object.keys(kept.strength));
	const solid = $derived(inPlay.filter((id) => kept.strength[id] >= SOLID));
	const upNext = $derived(leaps.next(sight));
	const isNew = $derived(sight.waiting.length === Object.keys(sight.strength).length);
	const canHear = $derived(heardLeaps.met(ear).length >= EAR_POOL);
	const best = $derived(games.summaries.leapfrog);
	const tier = $derived(tierFor(streak));
	const lastPc = $derived(pips.findLast((pip) => pip.state === 'hit')?.pc ?? null);
	/** The half steps are counted out while a leap is new. Settled when it is asked. */
	let counting = $state(false);

	/** The record as it is drawn: at the end of a trip, with its changes still to come. */
	const shown = $derived(phase === 'done' ? holdBack(roundStart, kept, ending.held) : kept);
	const wanted = $derived(introduce(leapInSight(kept)));
	const movedAt = $derived(
		phase === 'done' && ending.latest
			? MIDDLE + (leapById(ending.latest.id)?.by ?? 0) - FROM
			: undefined
	);

	// -------------------------------------------------------------------------
	// What is drawn
	// -------------------------------------------------------------------------

	const reached = $derived(result?.kind === 'hit' || (result?.kind === 'miss' && result.settled));
	const strayAt = $derived.by(() => {
		if (!step || result?.kind !== 'miss' || result.by === null) return null;
		const key = step.from + result.by;
		return key >= FROM && key < FROM + COUNT ? key : null;
	});

	const arcs = $derived.by((): Arc[] => {
		if (phase === 'ready') return [{ id: 'next', from: wanted.from, to: wanted.to, look: 'ghost' }];
		if (!step) return [];
		const { from, to } = step;
		if (ask?.kind === 'intro')
			return [{ id: 'leap', from, to, look: result?.kind === 'hit' ? 'solid' : 'ghost' }];
		if (!result) return [];
		const right: Arc = { id: 'leap', from, to, look: reached ? 'solid' : 'ghost' };
		return strayAt === null ? [right] : [{ id: 'stray', from, to: strayAt, look: 'stray' }, right];
	});

	const marks = $derived.by((): Mark[] => {
		const on = (note: number, name: string, look: Mark['look'] = 'on'): Mark => ({
			note,
			pc: mod12(note),
			name,
			look
		});
		if (phase === 'ready')
			return [on(wanted.from, wanted.fromName), on(wanted.to, wanted.toName, 'open')];
		if (ask?.kind === 'start' && trip) return [on(trip.home, trip.homeName)];
		if (!step) return [];
		const here = on(step.from, step.fromName);
		if (ask?.kind === 'leap' && !result) return [here];
		const there = on(step.to, step.toName, reached ? 'on' : 'open');
		return strayAt === null
			? [here, there]
			: [here, there, on(strayAt, nameOfKey(mod12(strayAt)), 'stray')];
	});

	const frog = $derived.by(() => {
		if (phase === 'ready') return { at: wanted.from, way: wanted.leap.way };
		if (phase === 'done') return { at: MIDDLE };
		if (ask?.kind === 'start') return trip ? { at: trip.home } : undefined;
		if (!step) return undefined;
		if (reached) return { at: step.to, leapt: step.from, way: step.leap.way };
		// It looks where it is going, except by ear: which way is half the question.
		const told = mode === 'trip' || result || ask?.kind === 'intro';
		return { at: step.from, way: told ? step.leap.way : (trip?.steps[landed - 1]?.leap.way ?? 1) };
	});

	/** So a real key lights the one it stands for, however far along it is. */
	const shift = $derived.by(() => {
		if (drawn || phase !== 'play') return 0;
		const here = step ? (reached ? step.to : step.from) : (trip?.home ?? stood);
		return 12 * Math.round((stood - here) / 12);
	});

	const found = $derived.by(() => {
		if (ask?.kind === 'start') return trip ? [trip.home] : [];
		if (!step) return [];
		return result || ask?.kind === 'intro' ? [step.from, step.to] : [step.from];
	});

	/** Between trips every ring has its distance in it, counted from the middle. */
	const names = $derived.by((): Record<number, string> => {
		if (phase === 'play') return {};
		return Object.fromEntries(
			Object.keys(shown.strength).flatMap((id) => {
				const leap = leapById(id);
				return leap ? [[MIDDLE + leap.by, String(leap.half)]] : [];
			})
		);
	});

	const path = $derived.by(() => {
		if (!trip) return [];
		return [trip.home, ...trip.steps.slice(0, landed).map((made) => made.to)].map(mod12);
	});

	const moved = $derived.by(() => {
		if (phase !== 'done') return [];
		return ending.moves.flatMap((move) => {
			const leap = leapById(move.id);
			if (!leap || move.now === move.was) return [];
			const now = ending.held.includes(move) ? move.was : move.now;
			return [{ id: move.id, name: capital(inWords(leap)), was: move.was, now }];
		});
	});

	// -------------------------------------------------------------------------
	// Coming and going
	// -------------------------------------------------------------------------

	onMount(() => {
		sound = remembered(SOUND);
		fireworks = remembered(FIREWORKS);
		day = page.url.searchParams.get('day');
		if (page.url.searchParams.get('mode') === 'ear' && canHear) mode = 'ear';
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
			clearTimeout(timer);
			ending.stop();
			fx?.clear();
			if (phase === 'play') keepRound();
		};
	});

	const saveSight = (next: Progress, touched: Leap[] = []) =>
		games.save(next, LEAPS, LEAP_NAMES, { touched });
	const saveEar = (next: Progress, touched: Leap[] = []) =>
		games.save(next, HEARD_LEAPS, LEAP_NAMES, { sense: 'hear', touched });

	function keepRound() {
		if (answered === 0) return;
		games.finish({
			game: 'leapfrog',
			mode,
			total: answered,
			clean: firstHits,
			best: roundBest,
			score: firstHits,
			medianMs: median(times),
			unaided: !helped
		});
	}

	function play(notes: number[], velocity: number) {
		if (sound) void playChord(notes, 0.7, velocity).catch(() => {});
	}

	// -------------------------------------------------------------------------
	// The trip
	// -------------------------------------------------------------------------

	function startRound() {
		if (mode === 'ear' && !canHear) mode = 'trip';
		void startAudio().catch(() => {});
		clearTimeout(timer);
		ending.stop();
		fx?.clear();
		random = seededBy(day);
		roundStart = mode === 'ear' ? savedEar : sight;
		if (mode === 'ear') saveEar(ear);
		upcoming = undefined;
		firstHits = answered = streak = roundBest = 0;
		pips = Array.from({ length: TRIP }, () => ({ state: 'open' }));
		times = [];
		trip = null;
		landed = 0;
		justMet = [];
		helped = false;
		phase = 'play';
		const waiting = mode === 'trip' ? LEAPS.filter((leap) => sight.waiting.includes(leap.id)) : [];
		if (!waiting.length) return setOut();
		helped = true;
		asks = waiting.map((leap) => ({ kind: 'intro', step: introduce(leap) }));
		at = 0;
		present();
	}

	function setOut() {
		const course = mode === 'ear' ? heardLeaps : leaps;
		trip = planTrip(course.met(kept), (leap) => course.strengthOf(kept, leap), random, {
			must: justMet
		});
		pips = trip.steps.map(() => ({ state: 'open' }));
		asks = [{ kind: 'start' }, ...trip.steps.map((step): Ask => ({ kind: 'leap', step }))];
		at = 0;
		present();
	}

	function present() {
		result = null;
		aside = '';
		const now = asks[at];
		if (!now) return;
		counting = false;
		shownAt = performance.now();
		if (now.kind === 'start') {
			announcement = `Start on ${trip?.homeName}. Play it.`;
			look(trip?.home ?? MIDDLE, 0);
			return;
		}
		const { leap, from, to, fromName } = now.step;
		look(from, leap.way);
		counting =
			now.kind === 'intro' || (mode === 'trip' && leaps.strengthOf(sight, leap) < COUNT_BELOW);
		if (counting) helped = true;
		if (now.kind === 'intro') {
			if (sound) void playSequence([from, to], 0.5, 0.6).catch(() => {});
			announcement = `New leap: ${inWords(leap)}, ${counted(leap.half)}. From ${fromName}, play ${now.step.toName}.`;
			return;
		}
		if (mode === 'ear') {
			announcement = `From ${fromName}. Listen for the leap.`;
			return hearIt();
		}
		announcement = `From ${fromName}, ${inWords(leap)}${counting ? `, ${counted(leap.half)}` : ''}.`;
	}

	function hearIt() {
		if (!step) return;
		const { from, to, leap } = step;
		const both = together(ear, leap);
		void (both ? playChord([from, to], 1.1, 0.6) : playSequence([from, to], 0.6, 0.65)).catch(
			() => {}
		);
		// The clock starts once there is something to answer.
		if (!result) shownAt = performance.now() + (both ? 120 : 700);
	}

	/**
	 * On a phone two octaves are wider than the screen while a trip is on, so a
	 * finger fits a key. Everything within an octave of here, on the side the
	 * leap goes, is brought into view: always the whole octave, or how far it
	 * moved would be a hint.
	 */
	function look(from: number, way: number) {
		void tick().then(() => {
			if (!lane || lane.scrollWidth <= lane.clientWidth) return;
			const { keys, width } = keyLayout(FROM, COUNT);
			const key = (note: number) =>
				keyCentre(keys[Math.min(COUNT - 1, Math.max(0, note - FROM))]) / width;
			const middle = (key(from) + key(from + 12 * way)) / 2;
			lane.scrollTo({
				left: middle * lane.scrollWidth - lane.clientWidth / 2,
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
			});
		});
	}

	function played(note: number) {
		const onDrawing = pressed;
		pressed = false;
		if (!ask) return;
		drawn = onDrawing;
		if (ask.kind === 'start') {
			if (!trip || result) return;
			if (mod12(note) !== mod12(trip.home)) {
				aside = `That was ${nameOfKey(mod12(note))}`;
				return;
			}
			stood = note;
			result = { kind: 'hit', quick: false };
			aside = '';
			play([trip.home], 0.55);
			timer = setTimeout(advance, 320);
			return;
		}
		const { from, to, moved: shifted } = ask.step;
		if (result) {
			// After a miss: stand on the right key, in whichever octave, and go on.
			if (result.kind === 'miss' && !result.settled && mod12(note) === mod12(to)) {
				stood = note;
				settle();
			}
			return;
		}
		// From the hand; or from the drawing, for the one leap it has just moved back for.
		const real = ask.kind === 'intro' ? [from] : shifted ? [stood, from] : [stood];
		const landing = land(ask.step, note, drawn ? [from] : real);
		if (landing.kind !== 'miss') stood = note;
		if (landing.kind === 'still') return play([from], 0.4);
		if (ask.kind === 'intro') return meet(ask.step, landing);
		answer(ask.step, landing);
	}

	function meet(shownStep: Step, landing: Exclude<ReturnType<typeof land>, { kind: 'still' }>) {
		if (landing.kind === 'miss') {
			aside = `That was ${distance(landing.by)}`;
			play([shownStep.to], 0.4);
			return;
		}
		saveSight(leaps.meet(sight, shownStep.leap));
		justMet = [...justMet, shownStep.leap];
		aside = '';
		play([shownStep.to], 0.65);
		fx?.spark(cue, mod12(shownStep.to), 0.6);
		result = { kind: 'hit', quick: false };
		announcement = `${capital(inWords(shownStep.leap))} added.`;
		timer = setTimeout(advance, HIT_MS);
	}

	function answer(asked: Step, landing: { kind: 'hit' } | { kind: 'miss'; by: number | null }) {
		const took = Math.max(0, performance.now() - shownAt);
		const hit = landing.kind === 'hit';
		const quick = hit && took <= QUICK_MS;
		const { leap } = asked;
		const pc = mod12(asked.to);

		/*
		 * Where the last leap lands is no secret: it is home. Finding it says that
		 * home was remembered, so it cannot make the leap any stronger. Missing it
		 * still counts.
		 */
		if (!(asked.last && hit)) {
			const outcome = { hit, quick };
			if (mode === 'ear') saveEar(heardLeaps.scored(ear, leap, outcome), [leap]);
			else saveSight(leaps.scored(sight, leap, outcome), [leap]);
			if (hit) times.push(took);
		}
		pips = pips.map((held, i) => (i === answered ? { state: hit ? 'hit' : 'slip', pc } : held));
		answered++;
		const before = streak;
		if (hit) {
			firstHits++;
			streak++;
			roundBest = Math.max(roundBest, streak);
		} else {
			streak = 0;
		}
		const words = callout({ count: before, best: 0 }, { count: streak, best: 0 });
		if (words) fx?.say(words, pc);

		if (landing.kind === 'hit') {
			landed++;
			result = { kind: 'hit', quick };
			play([asked.to], 0.55 + 0.25 * tier.intensity);
			fx?.spark(cue, pc, 0.35 + 0.6 * tier.intensity);
			announcement = `Right${quick ? ', and quick' : ''}. ${asked.toName}.`;
			timer = setTimeout(advance, HIT_MS);
			return;
		}
		result = { kind: 'miss', by: landing.by, settled: false };
		// Both ends, so the distance that was asked for is what is heard.
		if (sound) void playSequence([asked.from, asked.to], 0.4, 0.5).catch(() => {});
		announcement = `${landing.by === null ? '' : `That was ${distance(landing.by)}. `}${capital(inWords(leap))} is ${asked.toName}. Play it to go on.`;
	}

	/** Standing on the right key after a miss. */
	function settle() {
		if (!step || result?.kind !== 'miss' || result.settled) return;
		result = { ...result, settled: true };
		landed++;
		play([step.to], 0.5);
		timer = setTimeout(advance, 460);
	}

	function advance() {
		clearTimeout(timer);
		const introduced = ask?.kind === 'intro';
		at++;
		if (at < asks.length) return present();
		if (introduced) return setOut();
		void finishRound();
	}

	function bringInNext(): Leap | undefined {
		const leap = leaps.next(sight);
		if (!leap || !leaps.readyForNext(sight)) return undefined;
		saveSight(leaps.add(sight, leap));
		return leap;
	}

	async function finishRound() {
		if (phase !== 'play') return;
		clearTimeout(timer);
		phase = 'done';
		result = null;
		const marksBefore = best.marks;
		keepRound();
		if (mode === 'trip') upcoming = bringInNext();
		ending.play(movesBetween(roundStart, kept), marksGained(marksBefore, best.marks), {
			move: (move) => {
				const leap = leapById(move.id);
				if (leap && move.kind !== 'fell') play([MIDDLE, MIDDLE + leap.by], 0.4);
			},
			mark: () => sound && void thud(0.7).catch(() => {})
		});
		if (cameHome && firstHits === answered) fx?.finale([...new Set(path)], 'clean trip');
		announcement = `${cameHome ? 'Home again' : 'Trip ended'}. ${firstHits} of ${answered} right first time.`;
		await tick();
		lane?.scrollTo({ left: 0 });
		primaryButton?.focus({ preventScroll: true });
	}
	const cameHome = $derived(!!trip && landed === trip.steps.length);

	// -------------------------------------------------------------------------
	// Input
	// -------------------------------------------------------------------------

	/** Enter, Space or the pedal. */
	function go(): boolean {
		if (phase !== 'play') startRound();
		else if (ask?.kind === 'start' && trip) {
			pressed = drawn;
			played(trip.home);
		} else if (result?.kind === 'miss') settle();
		else if (ask?.kind === 'leap' && mode === 'ear' && !result) hearIt();
		else return false;
		return true;
	}

	function pass() {
		if (ask?.kind === 'leap' && !result) answer(ask.step, { kind: 'miss', by: null });
	}

	function onKey(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		if (event.key === 'Escape' && phase === 'play') {
			event.preventDefault();
			return void finishRound();
		}
		if ((event.key === 'Enter' || event.key === ' ') && !target?.closest('button, a, summary')) {
			event.preventDefault();
			go();
		}
	}

	/** A letter names a note. Which one of them depends on which way the leap goes. */
	function letter(offset: number): number | null {
		if (step) return letterKey(step, mod12(offset));
		if (ask && trip) return mod12(offset) === mod12(trip.home) ? trip.home : MIDDLE + mod12(offset);
		return offset <= 12 ? MIDDLE + offset : null;
	}

	function startOver() {
		if (!confirm('Start Leapfrog again from the half step? Every leap’s progress is cleared.'))
			return;
		mode = 'trip';
		saveSight(leaps.fresh());
		saveEar(NOTHING);
	}

	const distance = (by: number) => {
		const leap = LEAPS.find((entry) => entry.by === by);
		return leap ? inWords(leap) : 'farther';
	};
</script>

<svelte:head>
	<title>Leapfrog — Roundel</title>
	<meta name="description" content="Learn every interval on the piano, a leap at a time." />
</svelte:head>

<Fireworks
	enabled={fireworks}
	palette={page.data.settings?.colorMap}
	pc={phase === 'play' && streak >= 3 ? lastPc : null}
	intensity={tier.intensity}
	onready={(api) => (fx = api)}
/>

<main class="game" class:in-play={phase === 'play'}>
	<Masthead
		title="Leapfrog"
		subtitle="Every distance on the piano, by name and by ear"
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

	<section class="arena" aria-label="Leapfrog">
		<div class="field">
			<div class="question" class:over={phase === 'done'} bind:this={cue}>
				{#if phase === 'ready'}
					<p class="hub-caption">
						{kept.waiting.includes(wanted.leap.id) ? 'New leap' : 'Work on'}
					</p>
					<p class="cue">{capital(inWords(wanted.leap))}</p>
					<p class="hint">{counted(wanted.leap.half)}</p>
				{:else if phase === 'done'}
					{#if trip}
						<div class="map"><TripCircle {path} homeName={trip.homeName} /></div>
					{/if}
					<div class="score">
						<p class="hub-caption">First try</p>
						<p class="cue figure">{firstHits}<span>/{answered}</span></p>
						{#if roundBest >= 3}<p class="hint">streak {roundBest}</p>{/if}
					</div>
				{:else if ask?.kind === 'start'}
					<p class="hub-caption">Start on</p>
					<p class="cue">{trip?.homeName}</p>
					<p class="hint">{aside || 'Play it, in any octave'}</p>
				{:else if step}
					<p class="hub-caption" class:quick={result?.kind === 'hit' && result.quick}>
						{#if ask?.kind === 'intro'}
							New leap from {step.fromName}
						{:else if result?.kind === 'hit'}
							{result.quick ? 'Right · quick' : 'Right'}
						{:else}
							From {step.fromName}
						{/if}
					</p>
					{#if mode === 'ear' && !result}
						<p class="cue">
							<button type="button" class="again-button" onclick={hearIt}>Hear it again</button>
						</p>
						<p class="hint">{together(ear, step.leap) ? 'Both notes together' : ''}</p>
					{:else}
						<p class="cue">{capital(inWords(step.leap))}</p>
						<p class="hint">
							{#if result?.kind === 'miss'}
								{#if result.by !== null}That was {distance(result.by)}.{/if}
								<strong>Play {step.toName} to go on</strong>
							{:else if aside}
								{aside}
							{:else}
								{counting ? counted(step.leap.half) : ''}
							{/if}
						</p>
					{/if}
				{/if}
			</div>
			<div class="lane" bind:this={lane}>
				<div class="world">
					<HopBand from={FROM} count={COUNT} {arcs} {marks} {frog} />
					<GameKeyboard
						from={FROM}
						count={COUNT}
						{shift}
						onpress={() => (pressed = true)}
						{letter}
						{names}
						{found}
						stray={strayAt}
						voice={phase !== 'play' && sound}
						record={phase === 'play' ? undefined : leapRecord(shown)}
						moved={movedAt}
					/>
				</div>
			</div>
		</div>

		<div class="panel">
			{#if phase === 'play'}
				<ol class="pips" aria-label="Trip: {answered} of {pips.length} leaps">
					<li class="set">
						{#each pips as pip, i (i)}
							<span
								class="pip {pip.state}"
								style:--pitch={pip.pc !== undefined ? `var(--pc-${pip.pc})` : undefined}
							></span>
						{/each}
					</li>
				</ol>
				{#if trip}
					<div class="map"><TripCircle {path} homeName={trip.homeName} /></div>
				{/if}
				<p class="controls">
					A to K name the notes{mode === 'ear' ? ' · Space hears it again' : ''}
				</p>
				<div class="extras">
					{#if ask?.kind === 'leap' && !result}
						<button type="button" class="quiet" onclick={pass}>Show me</button>
					{/if}
					<button type="button" class="quiet" onclick={() => void finishRound()}
						>End trip <kbd>Esc</kbd></button
					>
				</div>
			{:else}
				{#if phase === 'done'}
					<h2>
						{cameHome ? (firstHits === answered ? 'Clean trip' : 'Home again') : 'Trip ended'}
					</h2>
					<MarkRow marks={best.marks} stamped={ending.stamped} owed={ending.owed} />
					{#if moved.length}
						<ul class="moved" aria-label="Leaps that moved">
							{#each moved.slice(0, 6) as leap (leap.id)}
								<li>
									<span>{leap.name}</span>
									<span class="meter" aria-label="strength {leap.now} of {MAX_STRENGTH}">
										{#each { length: MAX_STRENGTH } as _, i (i)}
											<i class:filled={i < leap.now}></i>
										{/each}
									</span>
									<span class="delta" aria-hidden="true"
										>{leap.now > leap.was ? '↑' : leap.now < leap.was ? '↓' : '·'}</span
									>
								</li>
							{/each}
						</ul>
					{/if}
					{#if upcoming}
						<p class="news">Next trip brings in <strong>{inWords(upcoming)}</strong>.</p>
					{/if}
				{:else if isNew}
					<h2>Learn the distances a leap at a time.</h2>
				{:else}
					<h2>{solid.length} of {inPlay.length} leaps solid</h2>
					{#if upNext && mode === 'trip'}
						<p class="summary">{capital(inWords(upNext))} comes in when they all are.</p>
					{/if}
				{/if}

				{#if canHear}
					<div class="choices" role="group" aria-label="Kind of trip">
						{#each Object.entries(MODES) as [id, entry] (id)}
							<button
								type="button"
								class="choice"
								class:on={mode === id}
								aria-pressed={mode === id}
								onclick={() => {
									if (phase === 'done') phase = 'ready';
									mode = id as Mode;
								}}>{entry.title}</button
							>
						{/each}
					</div>
				{/if}
				{#if phase === 'ready'}<p class="summary">{MODES[mode].detail}</p>{/if}
				<button class="action" type="button" bind:this={primaryButton} onclick={startRound}
					>{phase === 'done' ? 'Next trip' : 'Play'} <span aria-hidden="true">▶</span></button
				>
				<p class="controls">Enter, Space or the sustain pedal</p>
				{#if phase === 'ready' && best.rounds > 0}<MarkRow marks={best.marks} />{/if}
				<div class="extras">
					{#if isNew}
						<button type="button" class="quiet" onclick={() => saveSight(leaps.open(sight))}
							>I already know my intervals</button
						>
					{:else if phase === 'ready'}
						{#if upNext && sight.waiting.length === 0}
							<button
								type="button"
								class="quiet"
								onclick={() => saveSight(leaps.add(sight, upNext))}
								>Add {inWords(upNext)} now</button
							>
						{/if}
						<button type="button" class="quiet" onclick={startOver}>Start over</button>
					{/if}
				</div>
			{/if}
		</div>
		<p class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
	</section>
</main>

<style>
	/* Two octaves want more of the page than a circle does. */
	.arena {
		grid-template-columns: minmax(0, 2.3fr) minmax(14rem, 1fr);
	}

	.field {
		display: grid;
		min-width: 0;
		gap: clamp(0.6rem, 2vw, 1.2rem);
	}

	/* Its height never changes, so the keys stay where the hand expects them. */
	.question {
		display: grid;
		grid-template-rows: 1.2rem auto 1.6rem;
		justify-items: center;
		gap: 0.35rem;
		text-align: center;
	}

	/* The trip that was made, beside how it went. */
	.question.over {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(1rem, 5vw, 3rem);
	}

	.question.over .map {
		max-width: clamp(8.5rem, 24dvh, 13rem);
	}

	.score {
		text-align: left;
	}

	.cue {
		display: grid;
		min-height: 1.1em;
		align-items: center;
		font-size: clamp(2rem, 5.4vw, 3.8rem);
		font-weight: 650;
		letter-spacing: -0.05em;
		line-height: 1.05;
	}

	.figure {
		display: block;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-weight: 500;
	}

	.figure span {
		color: var(--color-ink-dim);
		font-size: 0.5em;
	}

	.hint {
		color: var(--color-ink-muted);
	}

	.hint strong {
		color: var(--color-ink);
		font-weight: 650;
	}

	.again-button {
		min-height: 2.75rem;
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--color-ink-dim);
		border-radius: 6px;
		font-size: 1rem;
		letter-spacing: 0;
		cursor: pointer;
	}

	.map {
		width: 100%;
		max-width: 15rem;
	}

	.moved li {
		grid-template-columns: 1fr auto 1rem;
	}

	.moved .meter {
		--pitch: var(--color-ink);
	}

	@media (max-width: 52rem) {
		.arena {
			grid-template-columns: minmax(0, 1fr);
		}

		.map {
			max-width: 10rem;
		}
	}

	@media (max-width: 40rem) {
		/* Next trip has to be on the screen with them. */
		.moved li:nth-child(n + 5) {
			display: none;
		}

		.lane {
			overflow-x: auto;
			margin-inline: -1rem;
			padding-top: 0.5rem;
			scrollbar-width: none;
		}

		.in-play .world {
			width: 150%;
		}
	}
</style>
