<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import Fireworks, { type FireworksApi } from '$lib/components/Fireworks.svelte';
	import { playChord, playSequence, startAudio, thud } from '$lib/audio/engine';
	import { callout, tierFor } from '$lib/effects/streak';
	import CircleBoard, { type StationView } from '$lib/games/CircleBoard.svelte';
	import GameKeyboard, { fold, LOW } from '$lib/games/GameKeyboard.svelte';
	import { Ending } from '$lib/games/ending.svelte';
	import MarkRow from '$lib/games/MarkRow.svelte';
	import Masthead from '$lib/games/Masthead.svelte';
	import { getGames } from '$lib/games/context';
	import {
		buildSet,
		chooseLens,
		eligible,
		FALLING,
		firstFall,
		heard,
		namesOnKeys,
		nextFall,
		NO_EAR,
		notes,
		openEar,
		TIMED_MS,
		whereabouts,
		type Lens,
		type Question
	} from '$lib/games/finder';
	import {
		MAX_STRENGTH,
		median,
		pickSet,
		QUICK_MS,
		requeue,
		SET_SIZE,
		SETS_PER_ROUND,
		SOLID,
		type Progress,
		type Turn
	} from '$lib/games/mastery';
	import { seededBy } from '$lib/games/menu';
	import { facesAt, noteStations, positionOf } from '$lib/games/note-circle';
	import { HEARD, nameOfKey, noteById, NOTES, type GameNote } from '$lib/games/notes';
	import { NOTE_NAMES, progressFrom, type Marks } from '$lib/games/record';
	import { holdBack, marksGained, movesBetween, type Move } from '$lib/games/replay';
	import { keyboardRecord, noteInSight } from '$lib/games/scenes/scene';
	import { FIREWORKS, remember, remembered, SOUND } from '$lib/games/switches';
	import { midi } from '$lib/midi/shared.svelte';
	import { mod12, pitchClassOfCof } from '$lib/wheel/geometry';
	import '$lib/games/game.css';

	/*
	 * Key Finder. `finder.ts` decides what to ask; this runs the round.
	 *
	 * A name is answered on the keyboard, and a lit key is answered on the
	 * circle. Those are the two places a note lives in this app, so learning
	 * which is which here is learning to read the rest of it.
	 */

	type Mode = 'round' | 'falling' | 'timed';
	const MODES: Record<Mode, { title: string; detail: string }> = {
		round: { title: 'Round', detail: 'Three sets of four. New notes come in here.' },
		falling: { title: 'Falling', detail: 'Twelve names come down. Play each before it lands.' },
		timed: { title: '60 seconds', detail: 'As many as you can find in a minute.' }
	};
	const LENS_TEXT: Record<Lens | 'intro', { title: string; short: string; long: string }> = {
		intro: {
			title: 'New note',
			short: 'See where it is, then play it',
			long: 'The key is lit. Play it to bring the note into the game.'
		},
		find: {
			title: 'Find the key',
			short: 'Play the note that is named',
			long: 'Play the named note. Any octave counts.'
		},
		name: {
			title: 'Name the key',
			short: 'Tap its name on the circle',
			long: 'One key is lit. Tap its name on the circle.'
		},
		hear: {
			title: 'By ear',
			short: 'C first, then the note to find',
			long: 'You hear C, then another note. Play the second one.'
		}
	};
	const HIT_MS = 520;
	const MISS_MS = 1700;
	const CARD_MS = 1400;

	const games = getGames();
	const sight = $derived<Progress>(progressFrom(games.rows, NOTES, NOTE_NAMES, notes.fresh));
	const ear = $derived<Progress>(
		progressFrom(games.rows, HEARD, NOTE_NAMES, () => NO_EAR, { sense: 'hear' })
	);

	let mode = $state<Mode>('round');
	let phase = $state<'ready' | 'play' | 'done'>('ready');
	let card = $state.raw<{ caption: string; title: string; detail: string } | null>(null);
	let queue = $state.raw<Turn<Question>[]>([]);
	let lens = $state<Lens | 'intro'>('find');
	let setIndex = $state(0);
	let setAnswered = 0;
	let usedLenses: Lens[] = [];
	let last: GameNote | undefined;
	let justMet: GameNote[] = [];
	let addedThisRound = false;
	/** Something was labelled or introduced, so the round was not all from memory. */
	let helped = false;
	let pips = $state.raw<Array<{ state: 'open' | 'hit' | 'slip'; pc?: number }>>([]);
	let firstHits = $state(0);
	let answered = $state(0);
	let streak = $state(0);
	let roundBest = $state(0);
	let times: number[] = [];
	let roundStart = $state.raw<{ sight: Progress; ear: Progress }>({
		sight: notes.fresh(),
		ear: NO_EAR
	});
	let upcoming = $state.raw<GameNote | undefined>(undefined);
	let result = $state.raw<{ hit: boolean; played: number | null; quick: boolean } | null>(null);
	/** Names printed on the keys for this question. Fixed when it is asked. */
	let labels = $state.raw(new Map<number, string>());
	let aim = $state<number | null>(null);
	/** Where the sight is: round every key while it could be any of them. */
	let frame = $state<'all' | number | null>('all');
	const ending = new Ending();
	/** By-ear changes. They have no ring to fill, so only the list shows them. */
	let byEar = $state.raw<Move[]>([]);
	let left = $state(TIMED_MS);
	let drop = $state(0);
	let fallMs = 8000;
	let sound = $state(true);
	let fireworks = $state(true);
	let fx: FireworksApi | null = null;
	let random = Math.random;
	let day: string | null = null;
	let shownAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let frameTimer: ReturnType<typeof setTimeout> | undefined;
	let ticking = 0;
	let announcement = $state('');
	let arena = $state<HTMLElement>();
	let cue = $state<HTMLElement>();
	let primaryButton = $state<HTMLButtonElement>();

	const question = $derived(phase === 'play' && !card ? queue[0]?.question : undefined);
	const inPlay = $derived(notes.inPlay(sight));
	const solid = $derived(inPlay.filter((note) => notes.strengthOf(sight, note) >= SOLID));
	const upNext = $derived(notes.next(sight));
	const isNew = $derived(sight.waiting.length === inPlay.length);
	/** The other two modes ask what is already known, so they need some of it. */
	const canRace = $derived(eligible(sight, ear, 'find').length >= 3);
	const tier = $derived(tierFor(streak));
	const lastPc = $derived(pips.findLast((pip) => pip.state === 'hit')?.pc ?? null);
	const best = $derived(games.summaries['key-finder']);

	const stations = $derived.by((): StationView[] => {
		if (phase !== 'play') return noteStations(shown);
		return Array.from({ length: 12 }, (_, position) => ({
			labels: question?.lens === 'name' ? facesAt(position) : []
		}));
	});

	/** The record as it is drawn: at the end of a round, with its changes still to come. */
	const shown = $derived(phase === 'done' ? holdBack(roundStart.sight, sight, ending.held) : sight);
	/** What the start screen is pointing at: the next to be shown, or the weakest. */
	const wanted = $derived(noteInSight(sight));
	const movedPc = $derived(
		phase === 'done' && ending.latest ? noteById(ending.latest.id)?.pc : undefined
	);

	const names = $derived.by((): Record<number, string> => {
		const on: Record<number, string> = {};
		if (phase !== 'play') {
			for (const note of notes.inPlay(shown)) on[LOW + note.pc] ??= note.name;
			if (on[LOW]) on[LOW + 12] = on[LOW];
			return on;
		}
		if (!question) return on;
		if (question.lens === 'find') {
			for (const [pc, name] of labels) on[LOW + pc] = name;
			if (on[LOW]) on[LOW + 12] = on[LOW];
		}
		if (result && result.played !== null && !result.hit) {
			on[fold(result.played)] = nameOfKey(mod12(result.played), question.target.side);
		}
		if (result || question.lens === 'intro') on[answerKey(question)] = question.target.name;
		return on;
	});

	/** The key to light: the one that was played, if that was right. */
	const answerKey = (asked: Question) =>
		result?.hit && result.played !== null ? fold(result.played) : LOW + asked.target.pc;

	const found = $derived(
		question && (result || question.lens === 'intro' || question.lens === 'name')
			? [answerKey(question)]
			: []
	);
	const stray = $derived(
		result && !result.hit && result.played !== null ? fold(result.played) : null
	);

	type Moved = { id: string; name: string; pc: number; was: number; at: number; ear: boolean };
	const moved = $derived.by((): Moved[] => {
		if (phase !== 'done') return [];
		const line = (move: Move, ear: boolean): Moved[] => {
			const note = noteById(move.id);
			if (!note || move.now === move.was) return [];
			const at = !ear && ending.held.includes(move) ? move.was : move.now;
			return [{ id: move.id + ear, name: note.name, pc: note.pc, was: move.was, at, ear }];
		};
		return [
			...ending.moves.flatMap((move) => line(move, false)),
			...byEar.flatMap((move) => line(move, true))
		];
	});

	onMount(() => {
		sound = remembered(SOUND);
		fireworks = remembered(FIREWORKS);
		day = page.url.searchParams.get('day');
		const asked = page.url.searchParams.get('mode');
		if (asked && asked in MODES) mode = asked as Mode;
		const offNote = midi.onNote(played);
		const offPedal = midi.onPedal(() => {
			if (document.querySelector('[aria-modal="true"]')) return false;
			return go();
		});
		window.addEventListener('keydown', onKey);
		pointOut();
		return () => {
			offNote();
			offPedal();
			window.removeEventListener('keydown', onKey);
			clearTimeout(timer);
			clearTimeout(frameTimer);
			ending.stop();
			cancelAnimationFrame(ticking);
			fx?.clear();
			if (phase === 'play') keepRound();
		};
	});

	/** Move the sight, after a moment, from wherever it is now. */
	function frameLater(note: number, after: number) {
		clearTimeout(frameTimer);
		frameTimer = setTimeout(() => (frame = note), after);
	}

	/** The start screen plays one question of its own: a name, and the sight finding it. */
	function pointOut() {
		frame = 'all';
		frameLater(LOW + wanted.pc, 600);
	}

	const saveSight = (next: Progress, touched: GameNote[] = []) =>
		games.save(next, NOTES, NOTE_NAMES, { touched });
	const saveEar = (next: Progress, touched: GameNote[] = []) =>
		games.save(next, HEARD, NOTE_NAMES, { sense: 'hear', touched });

	function keepRound() {
		if (answered === 0) return;
		games.finish({
			game: 'key-finder',
			mode,
			total: answered,
			clean: firstHits,
			best: roundBest,
			score: firstHits,
			medianMs: median(times),
			unaided: !helped
		});
	}

	function play(note: GameNote, velocity: number) {
		if (sound) void playChord([LOW + note.pc], 0.7, velocity).catch(() => {});
	}

	// -------------------------------------------------------------------------
	// The round
	// -------------------------------------------------------------------------

	function startRound() {
		if (mode !== 'round' && !canRace) mode = 'round';
		void startAudio().catch(() => {});
		clearTimeout(timer);
		cancelAnimationFrame(ticking);
		ending.stop();
		fx?.clear();
		random = seededBy(day);
		roundStart = { sight, ear };
		upcoming = undefined;
		pips = Array.from({ length: mode === 'timed' ? 0 : FALLING }, () => ({ state: 'open' }));
		firstHits = answered = streak = roundBest = 0;
		times = [];
		setIndex = setAnswered = 0;
		usedLenses = [];
		last = undefined;
		justMet = [];
		addedThisRound = sight.waiting.length > 0;
		helped = false;
		result = null;
		left = TIMED_MS;
		fallMs = firstFall(best.medianMs);
		phase = 'play';
		if (mode === 'round') return beginSet();
		lens = 'find';
		queue = [];
		more();
		showCard({ caption: MODES[mode].title, title: 'Find the key', detail: MODES[mode].detail });
	}

	/** Falling and timed ask one after another, with no sets to plan. */
	function more() {
		const [target] = pickSet(
			eligible(sight, ear, 'find'),
			(note) => notes.strengthOf(sight, note),
			random,
			{ size: 1, previous: last }
		);
		queue = [{ question: { lens: 'find', target }, attempt: 0 }];
	}

	function beginSet() {
		const waiting = NOTES.filter((note) => sight.waiting.includes(note.id));
		if (waiting.length) {
			lens = 'intro';
			helped = true;
			queue = waiting.map((target) => ({ question: { lens: 'intro', target }, attempt: 0 }));
			showCard({
				caption: waiting.length > 1 ? `${waiting.length} new notes` : 'New note',
				title: waiting.map((note) => note.name).join(' · '),
				detail: LENS_TEXT.intro.short
			});
			return;
		}
		const opened = openEar(sight, ear);
		if (opened !== ear) saveEar(opened);
		// Shown, then found: a set straight after an introduction is always Find.
		const next = justMet.length ? 'find' : chooseLens(sight, ear, usedLenses, random);
		usedLenses = [...usedLenses, next];
		lens = next;
		setAnswered = 0;
		queue = buildSet(sight, ear, next, random, { previous: last, must: justMet }).map((asked) => ({
			question: asked,
			attempt: 0 as const
		}));
		justMet = [];
		showCard({
			caption: `Set ${setIndex + 1} of ${SETS_PER_ROUND}`,
			title: LENS_TEXT[next].title,
			detail: LENS_TEXT[next].short
		});
	}

	function showCard(next: { caption: string; title: string; detail: string }) {
		card = next;
		announcement = `${next.caption}. ${next.title}. ${next.detail}.`;
		clearTimeout(timer);
		timer = setTimeout(endCard, CARD_MS);
	}

	function endCard() {
		clearTimeout(timer);
		if (!card) return;
		card = null;
		present();
		if (mode !== 'round') run();
	}

	function present() {
		const asked = queue[0]?.question;
		if (!asked) return;
		const showing = asked.lens === 'find' ? namesOnKeys(sight, asked.target) : new Map();
		labels = showing;
		if (showing.size) helped = true;
		aim = null;
		clearTimeout(frameTimer);
		if (asked.lens === 'intro' || asked.lens === 'name') frame = LOW + asked.target.pc;
		// Against the clock it would open and close faster than it can be followed.
		else frame = mode === 'timed' ? null : 'all';
		drop = 0;
		shownAt = performance.now();
		announcement = describe(asked);
		if (asked.lens === 'intro') play(asked.target, 0.6);
		if (asked.lens === 'hear') askByEar(asked.target);
	}

	function askByEar(target: GameNote) {
		void playSequence([LOW, LOW + target.pc], 0.6, 0.65).catch(() => {});
		// The clock starts when the note does, not when C does.
		if (!result) shownAt = performance.now() + 700;
	}

	/** The clock for the two modes that have one. Stops while a tab is hidden. */
	function run() {
		cancelAnimationFrame(ticking);
		let before = performance.now();
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let fallen = 0;
		const turn = (now: number) => {
			const passed = Math.min(100, now - before);
			before = now;
			if (phase !== 'play') return;
			if (mode === 'timed') {
				left = Math.max(0, left - passed);
				if (left === 0) return void finishRound();
			} else if (!result) {
				if (drop === 0) fallen = 0;
				fallen = Math.min(1, fallen + passed / fallMs);
				// Asked for less motion: it comes down in six steps instead.
				drop = calm ? Math.max(0.001, Math.floor(fallen * 6) / 6) : fallen;
				if (fallen >= 1) answer(false, null);
			}
			ticking = requestAnimationFrame(turn);
		};
		ticking = requestAnimationFrame(turn);
	}

	function answer(hit: boolean, played: number | null) {
		const turn = queue[0];
		if (phase !== 'play' || card || result || !turn) return;
		const { lens: kind, target } = turn.question;
		const took = Math.max(0, performance.now() - shownAt);
		const quick = hit && took <= QUICK_MS;

		/*
		 * It closes on the key that was played, and after a miss goes from there to
		 * the right one: how far off, and which way, without a word about it.
		 */
		if (kind === 'find' || kind === 'hear') {
			const right = LOW + target.pc;
			clearTimeout(frameTimer);
			if (played === null) frame = right;
			else if (!hit || mode !== 'timed') frame = fold(played);
			if (!hit && played !== null) frameLater(right, mode === 'timed' ? 260 : 420);
		}

		if (kind === 'intro') {
			if (hit) {
				saveSight(notes.meet(sight, target));
				justMet = [...justMet, target];
				fx?.spark(cue, target.pc, 0.6);
			}
			play(target, hit ? 0.7 : 0.4);
			result = { hit, played, quick: false };
			announcement = hit
				? `${target.name} added.`
				: `That was ${nameOfKey(mod12(played ?? 0))}. ${target.name} is lit.`;
			timer = setTimeout(advance, hit ? HIT_MS : 1100);
			return;
		}

		if (turn.attempt === 0) {
			const before = streak;
			const outcome = { hit, quick };
			if (kind === 'hear') saveEar(heard.scored(ear, target, outcome), [target]);
			else saveSight(notes.scored(sight, target, outcome), [target]);
			const pip = { state: hit ? ('hit' as const) : ('slip' as const), pc: target.pc };
			if (mode === 'timed') pips = [...pips, pip];
			else {
				const slot =
					mode === 'round' ? setIndex * SET_SIZE + Math.min(setAnswered, SET_SIZE - 1) : answered;
				pips = pips.map((held, i) => (i === slot ? pip : held));
			}
			setAnswered++;
			answered++;
			if (hit) {
				firstHits++;
				streak++;
				roundBest = Math.max(roundBest, streak);
				times.push(took);
			} else {
				streak = 0;
			}
			const words = callout({ count: before, best: 0 }, { count: streak, best: 0 });
			if (words) fx?.say(words, target.pc);
		}
		// Always the right note, so a miss says where it was by ear as well.
		play(target, hit ? 0.55 + 0.25 * tierFor(streak).intensity : 0.4);
		if (hit) fx?.spark(cue, target.pc, 0.35 + 0.6 * tierFor(streak).intensity);
		if (mode === 'falling') fallMs = nextFall(fallMs, hit);
		result = { hit, played, quick };
		announcement = hit
			? `Right${quick ? ', and quick' : ''}. ${target.name}.`
			: played === null
				? `It landed. ${target.name} is lit.`
				: `That was ${nameOfKey(mod12(played), target.side)}. ${target.name} is lit.`;
		const racing = mode === 'timed';
		timer = setTimeout(advance, hit ? (racing ? 160 : HIT_MS) : racing ? 900 : MISS_MS);
	}

	function advance() {
		clearTimeout(timer);
		if (!result) return;
		last = queue[0]?.question.target;
		const hit = result.hit;
		result = null;
		if (mode !== 'round') {
			if (mode === 'falling' && answered >= FALLING) return void finishRound();
			more();
			return present();
		}
		queue = requeue(queue, hit);
		if (queue.length) return present();
		if (lens === 'intro') return beginSet();
		setIndex++;
		if (setIndex >= SETS_PER_ROUND) return void finishRound();
		if (!addedThisRound && bringInNext()) addedThisRound = true;
		beginSet();
	}

	function bringInNext(): GameNote | undefined {
		const note = notes.next(sight);
		if (!note || !notes.readyForNext(sight)) return undefined;
		saveSight(notes.add(sight, note));
		fx?.say(`new note · ${note.name}`, note.pc);
		return note;
	}

	/** What the round changed, played onto the circle and the keys. */
	function replay(marksBefore: Marks) {
		byEar = movesBetween(roundStart.ear, ear);
		ending.play(movesBetween(roundStart.sight, sight), marksGained(marksBefore, best.marks), {
			move: (move) => {
				const note = noteById(move.id);
				if (sound && note && move.kind !== 'fell')
					void playChord([LOW + note.pc], 0.25, 0.45).catch(() => {});
			},
			mark: () => sound && void thud(0.7).catch(() => {})
		});
	}

	async function finishRound() {
		if (phase !== 'play') return;
		clearTimeout(timer);
		cancelAnimationFrame(ticking);
		phase = 'done';
		result = null;
		card = null;
		queue = [];
		frame = null;
		clearTimeout(frameTimer);
		const marksBefore = best.marks;
		keepRound();
		if (mode === 'round') upcoming = bringInNext();
		replay(marksBefore);
		const colours = [
			...new Set(
				pips.flatMap((pip) => (pip.state === 'hit' && pip.pc !== undefined ? [pip.pc] : []))
			)
		];
		if (answered >= 12 && firstHits === answered) fx?.finale(colours, 'clean round');
		announcement = `Round done. ${firstHits} of ${answered} right first time.`;
		await tick();
		primaryButton?.focus({ preventScroll: true });
	}

	// -------------------------------------------------------------------------
	// Input
	// -------------------------------------------------------------------------

	function played(note: number) {
		if (!question || result || question.lens === 'name') return;
		answer(mod12(note) === question.target.pc, note);
	}

	function tapStation(position: number) {
		if (phase !== 'play') {
			void playChord([LOW + pitchClassOfCof(position)], 0.8, 0.6).catch(() => {});
			return;
		}
		if (question?.lens !== 'name') return;
		answer(position === positionOf(question.target.pc), LOW + pitchClassOfCof(position));
	}

	/** Enter, Space, the pedal or the middle of the circle. */
	function go(): boolean {
		if (phase !== 'play') startRound();
		else if (card) endCard();
		else if (result) advance();
		else if (question?.lens === 'hear') askByEar(question.target);
		else return false;
		return true;
	}

	function onKey(event: KeyboardEvent) {
		if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		if (document.querySelector('[aria-modal="true"]')) return;
		const onButton = !!target?.closest('button, a, summary');
		const confirm = event.key === 'Enter' || event.key === ' ';
		if (event.key === 'Escape' && phase === 'play') {
			event.preventDefault();
			return void finishRound();
		}
		if (question?.lens === 'name' && !result) {
			const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
			if (direction) {
				event.preventDefault();
				aim = mod12((aim ?? (direction > 0 ? 11 : 1)) + direction);
			} else if (confirm && !onButton && aim !== null) {
				event.preventDefault();
				tapStation(aim);
			}
			return;
		}
		if (confirm && !onButton) {
			event.preventDefault();
			go();
		}
	}

	function knowThem() {
		saveSight(
			notes.open(
				sight,
				NOTES.filter((note) => !note.odd)
			)
		);
	}

	function startOver() {
		if (!confirm('Start Key Finder again from C? Every note’s progress is cleared.')) return;
		saveSight(notes.fresh());
		saveEar(NO_EAR);
		pointOut();
	}

	// -------------------------------------------------------------------------
	// Words
	// -------------------------------------------------------------------------

	function describe(asked: Question): string {
		if (asked.lens === 'intro')
			return `New note: ${asked.target.name}. ${whereabouts(asked.target)}.`;
		if (asked.lens === 'find') return `Find ${asked.target.name}.`;
		if (asked.lens === 'name') return 'One key is lit. What is it called?';
		return 'Listen: C, then the note to find.';
	}

	const hint = $derived.by(() => {
		if (!question) return '';
		if (question.lens === 'name') return '← → aim · Enter chooses';
		return `A to K on the computer keyboard${question.lens === 'hear' ? ' · Space hears it again' : ''}`;
	});
	const seconds = $derived(Math.ceil(left / 1000));
</script>

<svelte:head>
	<title>Key Finder — Roundel</title>
	<meta name="description" content="Learn the name of every key on the piano, a note at a time." />
</svelte:head>

<Fireworks
	enabled={fireworks}
	palette={page.data.settings?.colorMap}
	pc={phase === 'play' && streak >= 3 ? lastPc : null}
	intensity={tier.intensity}
	onready={(api) => (fx = api)}
/>

{#snippet hub()}
	{#if phase === 'ready'}
		<p class="hub-caption">{sight.waiting.includes(wanted.id) ? 'New note' : 'Find'}</p>
		<p class="hub-cue">{wanted.name}</p>
	{:else if phase === 'done'}
		<p class="hub-caption">First try</p>
		<p class="hub-big">{firstHits}<span>/{answered}</span></p>
		{#if roundBest >= 3}<p class="hub-hint">streak {roundBest}</p>{/if}
	{:else if card}
		<button type="button" class="hub-card" onclick={endCard}>
			<span class="hub-caption">{card.caption}</span>
			<span class="hub-title">{card.title}</span>
			<span class="hub-hint">{card.detail}</span>
		</button>
	{:else if question}
		<p class="hub-caption" class:quick={result?.quick}>
			{#if result && question.lens !== 'intro'}
				{result.hit ? (result.quick ? 'Right · quick' : 'Right') : 'Here it is'}
			{:else}
				{{ intro: 'New note', find: 'Find', name: 'Name it', hear: 'By ear' }[question.lens]}
			{/if}
		</p>
		{#if question.lens === 'hear' && !result}
			<button type="button" class="again-button" onclick={() => askByEar(question.target)}>
				Hear it again
			</button>
			<p class="hub-hint">C, then the note</p>
		{:else if question.lens === 'name' && !result}
			<p class="hub-cue small" bind:this={cue}>The lit key</p>
		{:else}
			<p
				class="hub-cue"
				bind:this={cue}
				style:color={result ? `var(--pc-${question.target.pc})` : undefined}
			>
				{question.target.name}
			</p>
			{#if stray !== null && result?.played != null}
				<p class="hub-hint">that was {nameOfKey(mod12(result.played), question.target.side)}</p>
			{:else if question.lens === 'intro'}
				<p class="hub-hint">{whereabouts(question.target)}</p>
			{/if}
		{/if}
	{/if}
{/snippet}

<main class="game" class:in-play={phase === 'play'}>
	<Masthead
		title="Key Finder"
		subtitle="Every key on the piano, by name"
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

	<section class="arena" aria-label="Key Finder" bind:this={arena}>
		<div class="field">
			{#if phase === 'play' && mode === 'falling' && !card}
				<div class="fall">
					{#if question}
						<p class="falling" style:--drop={drop}>
							<span
								bind:this={cue}
								style:color={result ? `var(--pc-${question.target.pc})` : undefined}
								>{question.target.name}</span
							>
						</p>
					{/if}
				</div>
			{:else}
				<div class="dial">
					<CircleBoard
						{stations}
						{hub}
						label="The twelve notes round the circle, with C at 12 o’clock"
						whoLivesAt={facesAt}
						armed={question?.lens === 'name'}
						listen={phase !== 'play'}
						marked={phase === 'ready' ? positionOf(wanted.pc) : undefined}
						fresh={movedPc === undefined ? undefined : positionOf(movedPc)}
						{aim}
						impact={result && question?.lens === 'name'
							? {
									firedAt: result.played === null ? null : positionOf(result.played),
									target: {
										name: question.target.name,
										position: positionOf(question.target.pc)
									},
									hit: result.hit
								}
							: undefined}
						onaim={(position) => (aim = position)}
						onfire={tapStation}
					/>
				</div>
			{/if}
			<GameKeyboard
				{names}
				{found}
				{stray}
				voice={phase !== 'play' && sound}
				record={phase === 'play' ? undefined : keyboardRecord(shown)}
				moved={movedPc}
				sight={phase === 'done' || card ? null : frame}
			/>
		</div>

		<div class="panel">
			{#if phase === 'play'}
				{#if mode === 'timed'}
					<p class="clock" aria-label="{seconds} seconds left">
						{seconds}<span>s</span>
						<small>{firstHits} found</small>
					</p>
				{:else}
					<ol class="pips" aria-label="Round progress: {answered} of {pips.length}">
						{#each { length: SETS_PER_ROUND } as _, set (set)}
							<li
								class="set"
								class:current={mode === 'round' && set === setIndex && lens !== 'intro'}
							>
								{#each { length: SET_SIZE } as _, slot (slot)}
									{@const pip = pips[set * SET_SIZE + slot]}
									<span
										class="pip {pip?.state ?? 'open'}"
										style:--pitch={pip?.pc !== undefined ? `var(--pc-${pip.pc})` : undefined}
									></span>
								{/each}
							</li>
						{/each}
					</ol>
				{/if}
				<div class="lens">
					<h2>
						{LENS_TEXT[lens].title}{#if queue[0]?.attempt === 1}<span class="again">again</span
							>{/if}
					</h2>
					<p>{LENS_TEXT[lens].long}</p>
				</div>
				<p class="controls">{hint}</p>
				<button type="button" class="quiet" onclick={() => void finishRound()}
					>End round <kbd>Esc</kbd></button
				>
			{:else}
				{#if phase === 'done'}
					<h2>{answered >= 12 && firstHits === answered ? 'Clean round' : 'Round done'}</h2>
					<p class="summary">
						{#if mode === 'timed'}
							{firstHits} found{left === 0 ? ' in a minute' : ''}{best.scores.timed > firstHits
								? ` · best ${best.scores.timed}`
								: ' · your best'}
						{:else}
							{firstHits} of {answered} right first time{roundBest >= 2
								? ` · best streak ${roundBest}`
								: ''}
						{/if}
					</p>
					<MarkRow marks={best.marks} stamped={ending.stamped} owed={ending.owed} />
					{#if moved.length}
						<ul class="moved" aria-label="Notes that moved">
							{#each moved.slice(0, 6) as note (note.id)}
								<li style:--pitch="var(--pc-{note.pc})">
									<span class="moved-name">{note.name}</span>
									<span class="meter" aria-label="strength {note.at} of {MAX_STRENGTH}">
										{#each { length: MAX_STRENGTH } as _, i (i)}
											<i class:filled={i < note.at}></i>
										{/each}
									</span>
									<span class="delta">
										{#if note.ear}<small>by ear</small>{/if}
										<span aria-hidden="true"
											>{note.at > note.was ? '↑' : note.at < note.was ? '↓' : '·'}</span
										>
									</span>
								</li>
							{/each}
						</ul>
					{/if}
					{#if upcoming}
						<p class="news">
							Next round brings in <strong style:color="var(--pc-{upcoming.pc})"
								>{upcoming.name}</strong
							>.
						</p>
					{/if}
				{:else if isNew}
					<h2>Learn the keys a note at a time.</h2>
				{:else}
					<h2>{solid.length} of {inPlay.length} notes solid</h2>
					{#if upNext}<p class="summary">{upNext.name} comes in when they all are.</p>{/if}
				{/if}

				{#if canRace}
					<div class="choices" role="group" aria-label="Kind of round">
						{#each Object.entries(MODES) as [id, entry] (id)}
							<button
								type="button"
								class="choice"
								class:on={mode === id}
								aria-pressed={mode === id}
								onclick={() => (mode = id as Mode)}>{entry.title}</button
							>
						{/each}
					</div>
					{#if phase === 'ready'}<p class="summary">{MODES[mode].detail}</p>{/if}
				{/if}
				<button class="action" type="button" bind:this={primaryButton} onclick={startRound}
					>{phase === 'done' ? 'Next round' : 'Play'} <span aria-hidden="true">▶</span></button
				>
				<p class="controls">Enter, Space or the sustain pedal</p>
				{#if phase === 'ready' && best.rounds > 0}<MarkRow marks={best.marks} />{/if}
				<div class="extras">
					{#if isNew}
						<button type="button" class="quiet" onclick={knowThem}
							>I can already name the keys</button
						>
					{:else if phase === 'ready'}
						{#if upNext && sight.waiting.length === 0}
							<button
								type="button"
								class="quiet"
								onclick={() => saveSight(notes.add(sight, upNext))}>Add {upNext.name} now</button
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
	.field {
		display: grid;
		gap: clamp(0.8rem, 2.5vw, 1.6rem);
	}

	/* The circle and the keyboard are both needed at once, so they share the height. */
	.field .dial {
		max-width: clamp(17rem, 44dvh, 30rem);
	}

	.fall {
		position: relative;
		height: clamp(17rem, 44dvh, 30rem);
		border-bottom: 1px solid var(--color-ink-dim);
	}

	.falling {
		position: absolute;
		inset: 0 0 4.5rem;
		text-align: center;
	}

	.falling span {
		position: relative;
		top: calc(var(--drop) * 100%);
		display: inline-block;
		font-size: 4rem;
		font-weight: 650;
		letter-spacing: -0.05em;
		line-height: 4.5rem;
	}

	.again-button {
		min-height: 2.75rem;
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--color-ink-dim);
		border-radius: 6px;
		font-weight: 650;
		cursor: pointer;
	}

	.clock {
		font: 500 3.4rem/1 var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.clock span {
		color: var(--color-ink-dim);
		font-size: 0.45em;
	}

	.clock small {
		margin-left: 0.8rem;
		color: var(--color-ink-muted);
		font-size: 0.95rem;
	}
</style>
