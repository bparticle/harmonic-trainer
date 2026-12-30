<script lang="ts">
	import { getGames } from '$lib/games/context';
	import { KEYS } from '$lib/games/fifths';
	import { recipeLine, roundOfTheDay, standing, suggest } from '$lib/games/menu';
	import { NOTES } from '$lib/games/notes';
	import type { GameId } from '$lib/games/record';

	/*
	 * The way in to every game.
	 *
	 * One round is suggested, with its reason, because "which should I play" is a
	 * question nobody sits down at a piano to answer. The rest is a list in the
	 * order the subjects build on each other: notes, then keys, then chords.
	 */

	let { data } = $props();
	const games = getGames();

	const next = $derived(suggest(games.rows, games.summaries));
	const today = $derived(roundOfTheDay(data.day, games.rows));
	const at = $derived(standing(games.rows));

	function marks(game: GameId): string[] {
		const earned = games.summaries[game].marks;
		return (['clean', 'unaided', 'quick'] as const).filter((mark) => earned[mark]);
	}

	const sections = $derived([
		{
			title: 'Notes',
			games: [
				{
					href: '/games/key-finder',
					name: 'Key Finder',
					what: 'Find the key for a name, the name for a key, and both by ear.',
					standing: at.hasNotes
						? `${at.notesSolid} of ${NOTES.length} names solid`
						: 'Starts from nothing',
					marks: marks('key-finder')
				},
				{
					href: '/games/invaders',
					name: 'Note Invaders',
					what: 'Names come down towards the keys. Play one to shoot it.',
					standing: games.summaries.invaders.rounds
						? `Best ${Math.max(0, ...Object.values(games.summaries.invaders.scores))}`
						: 'Uses the notes Key Finder has shown you',
					marks: marks('invaders')
				}
			]
		},
		{
			title: 'Keys',
			games: [
				{
					href: '/games/fifths',
					name: 'Fifths',
					what: 'Where each major key lives on the circle, and its signature.',
					standing: at.hasKeys
						? `${at.keysSolid} of ${KEYS.length} keys solid`
						: 'Starts from C, G and F',
					marks: marks('fifths')
				}
			]
		},
		{
			title: 'Chords',
			games: [
				{
					href: '/games/recipes',
					name: 'Recipes',
					what: 'What a chord is made of, counted out and then built.',
					standing: recipeLine(data.recipes),
					marks: []
				}
			]
		}
	]);
</script>

<svelte:head>
	<title>Games — Roundel</title>
	<meta name="description" content="Short rounds for note names, keys and chords." />
</svelte:head>

<main>
	<h1>Games</h1>

	<section class="next" aria-labelledby="next-title">
		<div>
			<p class="caption">Play next</p>
			<h2 id="next-title">{next.game}</h2>
			<p class="why">{next.why}</p>
		</div>
		<a class="go" href={next.href}>Play <span aria-hidden="true">▶</span></a>
	</section>

	<p class="today">
		<span class="caption">Round of the day</span>
		<a href={today.href}>{today.title}</a>
	</p>

	{#each sections as section (section.title)}
		<section class="group" aria-labelledby="group-{section.title}">
			<h2 id="group-{section.title}">{section.title}</h2>
			<ul>
				{#each section.games as game (game.href)}
					<li>
						<a href={game.href}>
							<span class="name">{game.name}</span>
							<span class="what">{game.what}</span>
							<span class="standing">
								{game.standing}{#if game.marks.length}<span class="marks"
										>{game.marks.join(' · ')}</span
									>{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	<details>
		<summary>What clean, unaided and quick mean</summary>
		<p>
			Each is earned once, in a round of eight questions or more, and kept. <strong>Clean</strong>
			is nine out of ten right first time. <strong>Unaided</strong> is a round with nothing shown or
			labelled for you. <strong>Quick</strong> is half your answers in under three seconds.
		</p>
	</details>
</main>

<style>
	main {
		max-width: 56rem;
		margin-inline: auto;
		padding: clamp(1.3rem, 4vw, 2.6rem) clamp(1rem, 4vw, 2rem) 3rem;
	}

	h1 {
		font-size: clamp(2.3rem, 5.5vw, 4.4rem);
		font-weight: 650;
		letter-spacing: -0.075em;
		line-height: 0.94;
	}

	.caption {
		color: var(--color-ink-muted);
		font: 0.75rem var(--font-mono);
	}

	.next {
		display: flex;
		align-items: end;
		justify-content: space-between;
		gap: 1rem 2rem;
		margin-top: clamp(1.4rem, 4vw, 2.4rem);
		padding-block: 1.3rem;
		border-block: 1px solid var(--color-ground-line);
	}

	.next h2 {
		margin-top: 0.3rem;
		font-size: clamp(1.7rem, 4vw, 2.6rem);
		font-weight: 650;
		letter-spacing: -0.05em;
		line-height: 1.05;
	}

	.why {
		max-width: 32rem;
		margin-top: 0.4rem;
		color: var(--color-ink-muted);
		line-height: 1.45;
	}

	.go {
		display: inline-flex;
		flex: none;
		min-height: 2.9rem;
		align-items: center;
		gap: 1.4rem;
		padding: 0.55rem 1rem;
		border-radius: 6px;
		background: var(--color-ink);
		color: var(--color-ground);
		font-weight: 650;
	}

	.go:hover {
		background: var(--color-ink-muted);
	}

	.today {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 1rem;
		padding-block: 0.5rem;
	}

	.today a {
		display: inline-flex;
		min-height: 2.75rem;
		align-items: center;
		text-decoration: underline;
		text-decoration-color: var(--color-ink-dim);
		text-underline-offset: 0.25em;
	}

	.today a:hover {
		text-decoration-color: currentColor;
	}

	.group {
		margin-top: 1.6rem;
	}

	.group h2 {
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--color-ground-line);
		color: var(--color-ink-muted);
		font-size: 0.95rem;
		font-weight: 500;
	}

	li a {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 0.2rem 1.4rem;
		padding-block: 0.95rem;
		border-bottom: 1px solid var(--color-ground-line);
	}

	li a:hover {
		background: var(--color-ground-raised);
	}

	.name {
		font-size: 1.25rem;
		font-weight: 650;
		letter-spacing: -0.03em;
	}

	.what {
		color: var(--color-ink-muted);
		line-height: 1.4;
	}

	.standing {
		display: grid;
		justify-items: end;
		gap: 0.2rem;
		color: var(--color-ink-muted);
		font: 0.75rem var(--font-mono);
		text-align: right;
	}

	.marks {
		color: var(--color-ink);
	}

	details {
		max-width: 38rem;
		margin-top: 1.6rem;
		color: var(--color-ink-muted);
		font-size: 0.9rem;
		line-height: 1.5;
	}

	summary {
		min-height: 2.75rem;
		padding-top: 0.6rem;
		cursor: pointer;
	}

	strong {
		color: var(--color-ink);
		font-weight: 650;
	}

	@media (max-width: 44rem) {
		.next {
			align-items: stretch;
			flex-direction: column;
		}

		.go {
			justify-content: space-between;
		}

		li a {
			grid-template-columns: minmax(0, 1fr);
		}

		.standing {
			justify-items: start;
			text-align: left;
		}
	}
</style>
