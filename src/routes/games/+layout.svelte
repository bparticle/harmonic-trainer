<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { setGames } from '$lib/games/context';
	import { GameRecord } from '$lib/games/store.svelte';

	let { data, children } = $props();

	const games = untrack(() => new GameRecord(data.userId, data.facts, data.summaries));
	setGames(games);
	onMount(() => games.open());
</script>

{@render children()}

{#if games.trouble}
	<p class="trouble" role="status">
		Your last answers are not saved to your account yet. They are kept in this browser and will be
		sent when the connection is back.
	</p>
{/if}

<style>
	.trouble {
		max-width: 38rem;
		margin: 0 auto;
		padding: 0 1rem 2rem;
		color: var(--color-ink-muted);
		font-size: 0.85rem;
		line-height: 1.45;
		text-align: center;
	}
</style>
