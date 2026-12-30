<script lang="ts">
	/*
	 * The top of a game page: its name, the streak while a round is on, and the
	 * switches. Styled by `game.css`.
	 */
	let {
		title,
		subtitle,
		streak = null,
		switches
	}: {
		title: string;
		subtitle: string;
		/** The current run, or null between rounds. */
		streak?: number | null;
		switches: Array<{ label: string; on: boolean; toggle: () => void }>;
	} = $props();
</script>

<header class="masthead">
	<div class="title">
		<h1>{title}</h1>
		{#if streak === null}<p>{subtitle}</p>{/if}
	</div>
	<div class="tools">
		{#if streak !== null}
			<p class="streak" class:hot={streak >= 3}><span>Streak</span><strong>{streak}</strong></p>
		{/if}
		{#each switches as entry (entry.label)}
			<button
				type="button"
				class="toggle"
				class:on={entry.on}
				aria-pressed={entry.on}
				onclick={entry.toggle}>{entry.label}</button
			>
		{/each}
	</div>
</header>
