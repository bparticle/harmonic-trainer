/** A path from rows of text, a square for every `#`. How the ships are drawn. */
export function pixels(rows: readonly string[]): string {
	return rows
		.flatMap((row, y) =>
			[...row.matchAll(/#+/g)].map(
				(run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`
			)
		)
		.join('');
}

/** Who is standing on the key in Leapfrog, facing up the keyboard. 14 by 9. */
export const FROG = pixels([
	'         ###  ',
	'        ## ## ',
	'     #########',
	'   ###########',
	'  ####### ### ',
	' ########     ',
	'####  ####    ',
	'### ###  ##   ',
	' ####### ###  '
]);
