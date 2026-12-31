import { gapFor, type Mark, type Move } from './replay';

/** Long enough to look up from the keys and see the record as it was. */
const LOOK_MS = 700;
const MARK_MS = 420;

/**
 * The end of a round, played onto the picture.
 *
 * It never holds anything up: the next round can be started from the first
 * moment, and whatever had not been shown yet is simply already true. Asked for
 * less motion, it is all there at once, in silence.
 */
export class Ending {
	moves = $state.raw<Move[]>([]);
	gained = $state.raw<Mark[]>([]);
	#at = $state(0);
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** Changes not on the picture yet. */
	readonly held = $derived(this.moves.slice(this.#at));
	/** The change just made, which is the one to look at. */
	readonly latest = $derived<Move | undefined>(this.moves[this.#at - 1]);
	/** Marks earned in this round and stamped on already. */
	readonly stamped = $derived(this.gained.slice(0, Math.max(0, this.#at - this.moves.length)));
	/** Marks still to be stamped, drawn as not earned until they are. */
	readonly owed = $derived(this.gained.slice(Math.max(0, this.#at - this.moves.length)));

	play(
		moves: Move[],
		gained: Mark[],
		sounds: { move: (move: Move) => void; mark: (mark: Mark) => void }
	) {
		this.stop();
		this.moves = moves;
		this.gained = gained;
		const steps = moves.length + gained.length;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			this.#at = steps;
			return;
		}
		this.#at = 0;
		const gap = gapFor(Math.max(1, moves.length));
		const next = () => {
			const i = this.#at++;
			if (i < moves.length) sounds.move(moves[i]);
			else sounds.mark(gained[i - moves.length]);
			if (this.#at >= steps) return;
			this.#timer = setTimeout(next, this.#at < moves.length ? gap : MARK_MS);
		};
		if (steps) this.#timer = setTimeout(next, LOOK_MS);
	}

	stop() {
		clearTimeout(this.#timer);
	}
}
