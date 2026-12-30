import { getContext, setContext } from 'svelte';
import type { GameRecord } from './store.svelte';

/*
 * One record for every page under `/games`, made by their layout. Moving
 * between games keeps it, so nothing has to be fetched again to be right.
 */
const KEY = Symbol('games');

export const setGames = (record: GameRecord) => setContext(KEY, record);
export const getGames = () => getContext<GameRecord>(KEY);
