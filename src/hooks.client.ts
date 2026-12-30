import type { ClientInit } from '@sveltejs/kit';
import { OLD_ADDRESS_FIFTHS_KEY } from '$lib/games/keys';
import { carriedFifths, isHandover } from '$lib/moved';

/**
 * Keep what the old address handed over, before any page looks for it.
 *
 * Kept at once and not sent from here: whoever arrives may still have to sign
 * in, and the save has to be waiting when they have.
 */
export const init: ClientInit = () => {
	if (!isHandover(location.hash)) return;
	const raw = carriedFifths(location.hash, document.referrer);
	try {
		if (raw) localStorage.setItem(OLD_ADDRESS_FIFTHS_KEY, raw);
	} catch {
		// The old address still has it, and hands it over again next time.
	}
	history.replaceState(history.state, '', location.pathname + location.search);
};
