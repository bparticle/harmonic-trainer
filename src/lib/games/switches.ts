/** Switches kept in the browser: sound, fireworks. On until somebody turns one off. */
export function remembered(key: string, fallback = true): boolean {
	try {
		const stored = localStorage.getItem(key);
		return stored === null ? fallback : stored === 'on';
	} catch {
		return fallback;
	}
}

export function remember(key: string, on: boolean) {
	try {
		localStorage.setItem(key, on ? 'on' : 'off');
	} catch {
		// Remembered for this visit only.
	}
}

/** The two every game but Fifths shares. Fifths had its own first, and keeps them. */
export const SOUND = 'roundel:games:sound';
export const FIREWORKS = 'roundel:games:fireworks';
