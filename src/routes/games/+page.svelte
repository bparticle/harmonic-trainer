<script lang="ts">
	import { onMount } from 'svelte';
	import { getGames } from '$lib/games/context';
	import { KEYS } from '$lib/games/fifths';
	import MarkBadge from '$lib/games/MarkBadge.svelte';
	import { recipeLine, roundOfTheDay, standing, suggest } from '$lib/games/menu';
	import { LEAPS } from '$lib/games/leaps';
	import { NOTES } from '$lib/games/notes';
	import type { GameId } from '$lib/games/record';
	import FifthsScene from '$lib/games/scenes/FifthsScene.svelte';
	import FinderScene from '$lib/games/scenes/FinderScene.svelte';
	import InvadersScene from '$lib/games/scenes/InvadersScene.svelte';
	import LeapfrogScene from '$lib/games/scenes/LeapfrogScene.svelte';
	import RecipesScene from '$lib/games/scenes/RecipesScene.svelte';
	import { FRAME } from '$lib/games/scenes/scene';

	/*
	 * The way in to every game.
	 *
	 * Each game is a picture of itself, drawn from what this player has done in
	 * it, because a row of names and descriptions asked to be read before
	 * anything could be chosen. One is drawn large, with its reason, because
	 * "which should I play" is a question nobody sits down at a piano to answer.
	 * The others follow in the order the subjects build on each other: notes,
	 * then distances, then keys, then chords.
	 */

	let { data } = $props();
	const games = getGames();

	const MARKS = ['clean', 'unaided', 'quick'] as const;
	const next = $derived(suggest(games.rows, games.summaries));
	const today = $derived(roundOfTheDay(data.day, games.rows));
	const at = $derived(standing(games.rows));
	const date = $derived(new Date(`${data.day}T12:00:00Z`));

	type Id = GameId | 'recipes';
	type Entry = { id: Id; href: string; name: string; what: string; standing: string };

	const all = $derived<Entry[]>([
		{
			id: 'key-finder',
			href: '/games/key-finder',
			name: 'Key Finder',
			what: 'See a name, find its key',
			standing: at.hasNotes ? `${at.notesSolid} of ${NOTES.length} solid` : 'Starts from nothing'
		},
		{
			id: 'invaders',
			href: '/games/invaders',
			name: 'Note Invaders',
			what: 'Play a note to shoot it',
			standing: games.summaries.invaders.rounds
				? `Best ${Math.max(0, ...Object.values(games.summaries.invaders.scores))}`
				: 'Not played yet'
		},
		{
			id: 'leapfrog',
			href: '/games/leapfrog',
			name: 'Leapfrog',
			what: 'Leap from key to key, and home again',
			standing: at.hasLeaps
				? `${at.leapsSolid} of ${LEAPS.length} solid`
				: 'Starts from a half step'
		},
		{
			id: 'fifths',
			href: '/games/fifths',
			name: 'Fifths',
			what: 'Fill in the circle of keys',
			standing: at.hasKeys ? `${at.keysSolid} of ${KEYS.length} solid` : 'Starts from C, G and F'
		},
		{
			id: 'recipes',
			href: '/games/recipes',
			name: 'Recipes',
			what: 'Count out a chord, then build it',
			standing: recipeLine(data.recipes)
		}
	]);
	const first = $derived(all.find((game) => game.name === next.game) ?? all[0]);
	const rest = $derived(all.filter((game) => game !== first));

	/*
	 * A scene plays through once and stops: the large one when the page opens,
	 * any of them when it is pointed at or reached with the keyboard. It shows
	 * how the game goes, which is what a paragraph was doing before.
	 */
	let playing = $state<Id | null>(null);
	onMount(() => {
		playing = first.id;
	});
	const play = (id: Id) => (playing = id);
	const stop = (id: Id) => {
		if (playing === id) playing = null;
	};
</script>

<svelte:head>
	<title>Games — Roundel</title>
	<meta name="description" content="Short rounds for note names, keys and chords." />
</svelte:head>

{#snippet scene(id: Id)}
	<svg
		class="scene"
		class:playing={playing === id}
		viewBox="0 0 {FRAME.width} {FRAME.height}"
		aria-hidden="true"
	>
		{#if id === 'key-finder'}
			<FinderScene sight={at.sight} />
		{:else if id === 'invaders'}
			<InvadersScene sight={at.sight} />
		{:else if id === 'leapfrog'}
			<LeapfrogScene distances={at.distances} />
		{:else if id === 'fifths'}
			<FifthsScene circle={at.circle} />
		{:else}
			<RecipesScene record={data.recipes} />
		{/if}
	</svg>
{/snippet}

{#snippet marks(id: Id)}
	{#if id !== 'recipes'}
		{@const earned = games.summaries[id].marks}
		<span class="marks">
			{#each MARKS as mark (mark)}
				<MarkBadge {mark} earned={earned[mark]} />
			{/each}
			<span class="sr-only">
				Marks: {MARKS.filter((mark) => earned[mark]).join(', ') || 'none yet'}
			</span>
		</span>
	{/if}
{/snippet}

<main>
	<header>
		<h1>Games</h1>
		<a class="today" href={today.href}>
			<span class="leaf" aria-hidden="true">
				<span class="month">
					{date.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' })}
				</span>
				<span class="day">{date.getUTCDate()}</span>
			</span>
			<span>
				<span class="caption">Round of the day</span>
				<span class="round">{today.title}</span>
			</span>
		</a>
	</header>

	<a
		class="tile first"
		href={next.href}
		aria-labelledby="name-{first.id}"
		aria-describedby="why"
		onpointerenter={() => play(first.id)}
		onpointerleave={() => stop(first.id)}
		onfocus={() => play(first.id)}
		onblur={() => stop(first.id)}
	>
		{@render scene(first.id)}
		<div class="words">
			<span class="caption">Play next</span>
			<h2 class="name" id="name-{first.id}">{first.name}</h2>
			<span class="why" id="why">{next.why}</span>
			<span class="go">Play <span aria-hidden="true">▶</span></span>
			<span class="foot">
				{@render marks(first.id)}
				<span class="standing">{first.standing}</span>
			</span>
		</div>
	</a>

	<ul>
		{#each rest as game (game.id)}
			<li>
				<a
					class="tile"
					href={game.href}
					aria-labelledby="name-{game.id}"
					aria-describedby="what-{game.id}"
					onpointerenter={() => play(game.id)}
					onpointerleave={() => stop(game.id)}
					onfocus={() => play(game.id)}
					onblur={() => stop(game.id)}
				>
					{@render scene(game.id)}
					<div class="words">
						<h2 class="name" id="name-{game.id}">{game.name}</h2>
						<span class="what" id="what-{game.id}">{game.what}</span>
						<span class="foot">
							{@render marks(game.id)}
							<span class="standing">{game.standing}</span>
						</span>
					</div>
				</a>
			</li>
		{/each}
	</ul>

	<details>
		<summary>What the three marks mean</summary>
		<dl>
			<div>
				<dt><MarkBadge mark="clean" earned /> Clean</dt>
				<dd>Nine out of ten right first time.</dd>
			</div>
			<div>
				<dt><MarkBadge mark="unaided" earned /> Unaided</dt>
				<dd>Nothing shown or labelled for you.</dd>
			</div>
			<div>
				<dt><MarkBadge mark="quick" earned /> Quick</dt>
				<dd>Half your answers in under three seconds.</dd>
			</div>
		</dl>
		<p>Each is earned once, in a round of eight questions or more, and kept.</p>
	</details>
</main>

<style>
	main {
		max-width: 72rem;
		margin-inline: auto;
		padding: clamp(1.3rem, 3vw, 2.2rem) clamp(1rem, 4vw, 2rem) 3rem;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 0.9rem 2rem;
		margin-bottom: clamp(1rem, 2.5vw, 1.6rem);
	}

	h1 {
		font-size: clamp(2.3rem, 5.5vw, 4.4rem);
		font-weight: 650;
		letter-spacing: -0.075em;
		line-height: 0.94;
	}

	.caption {
		display: block;
		color: var(--color-ink-muted);
		font: 0.75rem var(--font-mono);
	}

	.today {
		display: flex;
		align-items: center;
		gap: 0.8rem;
	}

	.round {
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: var(--color-ink-dim);
		text-underline-offset: 0.25em;
	}

	.today:hover .round {
		text-decoration-color: currentColor;
	}

	.leaf {
		display: grid;
		overflow: hidden;
		width: 2.9rem;
		border: 1.5px solid var(--color-ink);
		border-radius: 6px;
		text-align: center;
	}

	.month {
		background: var(--color-ink);
		color: var(--color-ground);
		font: 500 0.65rem/1.5 var(--font-mono);
	}

	.day {
		font-size: 1.35rem;
		font-weight: 650;
		letter-spacing: -0.04em;
		line-height: 1.35;
	}

	.tile {
		display: grid;
		overflow: hidden;
		height: 100%;
		grid-template-rows: auto 1fr;
		border: 1.5px solid var(--color-ground-line);
		border-radius: 10px;
		background: var(--color-ground);
		transition: border-color 120ms linear;
	}

	.tile:hover,
	.tile:focus-visible {
		border-color: var(--color-ink);
	}

	.scene {
		display: block;
		width: 100%;
		background: var(--color-ground-raised);
	}

	.words {
		display: flex;
		flex-direction: column;
		padding: 0.9rem 1rem 0.85rem;
	}

	.name {
		font-size: 1.45rem;
		font-weight: 650;
		letter-spacing: -0.04em;
		line-height: 1.1;
	}

	.what {
		margin-top: 0.25rem;
		color: var(--color-ink-muted);
	}

	.foot {
		display: flex;
		min-height: 1.75rem;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		margin-top: auto;
		padding-top: 0.9rem;
	}

	.marks {
		display: flex;
		gap: 0.3rem;
	}

	.standing {
		margin-left: auto;
		text-align: right;
		color: var(--color-ink-muted);
		font: 0.75rem var(--font-mono);
	}

	.first {
		height: auto;
		grid-template-columns: minmax(0, 1.75fr) minmax(16rem, 1fr);
		grid-template-rows: auto;
		border-color: var(--color-ink-dim);
	}

	.first .words {
		padding: clamp(1rem, 2.4vw, 1.8rem);
	}

	.first .name {
		margin-top: 0.4rem;
		font-size: clamp(2rem, 4vw, 3.2rem);
		letter-spacing: -0.06em;
		line-height: 0.98;
	}

	.why {
		margin-top: 0.7rem;
		color: var(--color-ink-muted);
		line-height: 1.45;
	}

	.go {
		display: inline-flex;
		min-height: 2.9rem;
		align-items: center;
		align-self: start;
		gap: 1.4rem;
		margin-top: 1.2rem;
		padding: 0.55rem 1rem;
		border-radius: 6px;
		background: var(--color-ink);
		color: var(--color-ground);
		font-weight: 650;
	}

	ul {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: clamp(0.7rem, 1.6vw, 1.1rem);
		margin-top: clamp(0.7rem, 1.6vw, 1.1rem);
	}

	details {
		margin-top: 1.4rem;
		color: var(--color-ink-muted);
		font-size: 0.9rem;
		line-height: 1.5;
	}

	summary {
		min-height: 2.75rem;
		padding-top: 0.6rem;
		cursor: pointer;
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 0.8rem 2.4rem;
		margin-block: 0.5rem 0.9rem;
	}

	dt {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--color-ink);
		font-weight: 650;
	}

	/* Four across, or two and two: never three and one left over. */
	@media (max-width: 64rem) {
		ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 52rem) {
		.first {
			grid-template-columns: minmax(0, 1fr);
		}

		.go {
			align-self: stretch;
			justify-content: space-between;
		}
	}

	@media (max-width: 44rem) {
		ul {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.scene :global(*) {
			animation: none !important;
		}
	}
</style>
