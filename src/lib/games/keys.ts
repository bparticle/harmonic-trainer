/** Where Fifths saved before there was an account to save to. Read, never written. */
export const FIFTHS_KEY = 'roundel:fifths';

/**
 * The same thing from the address the app used to have, as that address handed
 * it over. Kept beside this browser's own save and not on top of it, so
 * neither can replace the other. See `$lib/moved`.
 */
export const OLD_ADDRESS_FIFTHS_KEY = 'roundel:fifths:old-address';

/** The browser save this account has already been given, word for word. */
export const importedKey = (userId: string) => `roundel:games:fifths-imported:${userId}`;

/** Every place old Fifths progress can be, and where each is marked as brought in. */
export const fifthsSaves = (userId: string) => [
	{ from: FIFTHS_KEY, mark: importedKey(userId) },
	{ from: OLD_ADDRESS_FIFTHS_KEY, mark: `${importedKey(userId)}:old-address` }
];
