import { describe, expect, it } from 'vitest';
import { seeded } from '$lib/recipes/line';
import {
	availableLenses,
	buildSet,
	eligible,
	firstFall,
	heard,
	namesOnKeys,
	NO_EAR,
	nextFall,
	notes,
	openEar,
	whereabouts
} from './finder';
import type { Progress } from './mastery';
import { noteById, NOTES } from './notes';

const at = (count: number, strength: number): Progress => ({
	strength: Object.fromEntries(NOTES.slice(0, count).map((note) => [note.id, strength])),
	waiting: [],
	bestStreak: 0
});
const n = (id: string) => noteById(id)!;

describe('Key Finder', () => {
	it('starts with three notes to be shown, and asks nothing before that', () => {
		const fresh = notes.fresh();
		expect(fresh.waiting).toEqual(['C', 'F', 'E']);
		expect(availableLenses(fresh, NO_EAR)).toEqual([]);
	});

	it('brings in every natural, then sharps, then flats, one at a time', () => {
		let progress = at(3, 3);
		const order: string[] = [];
		while (notes.readyForNext(progress)) {
			const next = notes.next(progress)!;
			order.push(next.name);
			progress = notes.meet(notes.add(progress, next), next);
			progress = { ...progress, strength: { ...progress.strength, [next.id]: 3 } };
		}
		expect(order.slice(0, 5)).toEqual(['B', 'D', 'G', 'A', 'F♯']);
		expect(order.at(-1)).toBe('F♭');
	});

	it('prints the names of weak notes only, and spells the one asked for', () => {
		const progress = { ...at(17, 4), strength: { ...at(17, 4).strength, D: 1, 'A#': 1, Bb: 1 } };
		expect(namesOnKeys(progress, n('D'))).toEqual(
			new Map([
				[2, 'D'],
				[10, 'A♯']
			])
		);
		expect(namesOnKeys(progress, n('Bb')).get(10)).toBe('B♭');
		expect(namesOnKeys(at(17, 2), n('C')).size).toBe(0);
	});

	it('never asks to name a key by one of its odd names', () => {
		const names = eligible(at(21, 5), NO_EAR, 'name').map((note) => note.name);
		expect(names).toHaveLength(17);
		expect(names).not.toContain('E♯');
	});

	it('needs three different keys before a kind of question is worth a set', () => {
		expect(availableLenses(at(3, 0), NO_EAR)).toEqual(['find']);
		expect(availableLenses(at(3, 1), NO_EAR)).toEqual(['find', 'name']);
	});

	it('opens the ear only on notes solid by sight, three first and then one', () => {
		expect(openEar(at(7, 2), NO_EAR)).toEqual(NO_EAR);
		const first = openEar(at(7, 3), NO_EAR);
		expect(heard.met(first).map((note) => note.name)).toEqual(['C', 'G', 'E']);
		expect(openEar(at(7, 3), first)).toEqual(first);
		const solid = { ...first, strength: { C: 3, G: 3, E: 3 } };
		expect(heard.met(openEar(at(7, 3), solid)).map((note) => note.name)).toEqual([
			'C',
			'G',
			'E',
			'F'
		]);
		expect(availableLenses(at(7, 3), first)).toContain('hear');
	});

	it('asks a note just shown, and never the same one twice running', () => {
		for (let seed = 1; seed < 200; seed++) {
			const set = buildSet(at(8, 3), NO_EAR, 'find', seeded(seed), { must: [n('F#')] });
			expect(set).toHaveLength(4);
			expect(set.map((q) => q.target.id)).toContain('F#');
			set.slice(1).forEach((q, i) => expect(q.target).not.toBe(set[i].target));
		}
	});

	it('says where each note is', () => {
		expect(whereabouts(n('D'))).toBe('Between the two black keys');
		expect(whereabouts(n('Bb'))).toBe('The black key just left of B');
		expect(whereabouts(n('E#'))).toBe('The next key right of E, and it is a white one');
		for (const note of NOTES) expect(whereabouts(note)).toBeTruthy();
	});

	it('falls at your own speed, a little quicker each time and slower after a miss', () => {
		expect(firstFall(null)).toBe(8000);
		expect(firstFall(1500)).toBe(4500);
		expect(nextFall(5000, true)).toBeLessThan(5000);
		expect(nextFall(5000, false)).toBeGreaterThan(5000);
	});
});
