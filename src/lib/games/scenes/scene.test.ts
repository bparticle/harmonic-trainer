import { describe, expect, it } from 'vitest';
import { emptyRecord } from '$lib/recipes/round';
import { STOPS } from '$lib/recipes/line';
import { freshProgress } from '../fifths';
import { notes } from '../finder';
import { leaps } from '../leapfrog';
import type { Progress } from '../mastery';
import {
	fleetOf,
	keyboardRecord,
	keyInSight,
	leapInSight,
	leapRecord,
	lineView,
	noteInSight,
	shipInSight
} from './scene';
import { pixels } from './pixels';

const knowing = (strength: Record<string, number>, waiting: string[] = []): Progress => ({
	strength,
	waiting,
	bestStreak: 0
});

describe('what the drawings show', () => {
	it('starts with three dashed keys and claims nothing', () => {
		const record = keyboardRecord(notes.fresh());
		expect(record.filter((key) => key.look === 'waiting')).toHaveLength(3);
		expect(record.every((key) => key.fill === 0 && !key.solid && key.look !== 'met')).toBe(true);
	});

	it('fills a key by all the names it is asked by', () => {
		const one = keyboardRecord(knowing({ 'A#': 5 }))[10];
		expect(one).toEqual({ fill: 1, look: 'met', solid: true });
		const both = keyboardRecord(knowing({ 'A#': 5, Bb: 0 }, ['Bb']))[10];
		expect(both).toEqual({ fill: 0.5, look: 'met', solid: true });
	});

	it('puts the sight on what is next to be shown, then on the weakest', () => {
		expect(noteInSight(knowing({ C: 5, F: 1, E: 0 }, ['E'])).id).toBe('E');
		expect(noteInSight(knowing({ C: 5, F: 1, E: 4 })).id).toBe('F');
		expect(keyInSight(freshProgress()).name).toBe('C');
		expect(keyInSight(knowing({ C: 5, G: 2, F: 4 })).name).toBe('G');
	});

	it('sends down a ship the player can shoot, when there is one', () => {
		expect(shipInSight(knowing({ C: 5, F: 3, E: 1 })).id).toBe('F');
		expect(shipInSight(notes.fresh()).id).toBe('E');
	});

	it('gives every key a ship, and only the ones met a name', () => {
		const fleet = fleetOf(knowing({ C: 4, F: 1, E: 0, Bb: 3 }, ['E']));
		expect(fleet).toHaveLength(12);
		expect(fleet[0]).toEqual({ pc: 0, silhouette: 0, look: 'solid', label: 'C' });
		expect(fleet[4]).toMatchObject({ look: 'absent', label: undefined });
		expect(fleet[5].look).toBe('met');
		expect(fleet[10]).toEqual({ pc: 10, silhouette: 2, look: 'solid', label: 'B♭' });
	});

	it('draws the recipe line as far as it has been ridden', () => {
		const record = emptyRecord();
		expect(lineView(record).stops[0].look).toBe('next');
		expect(lineView(record).tones.map((tone) => tone.offset)).toEqual([0, 1]);

		record.half = { rounds: 2, best: 1 };
		record.whole = { rounds: 1, best: 0.5 };
		const view = lineView(record);
		expect(view.stops.slice(0, 4).map((stop) => stop.look)).toEqual([
			'clean',
			'played',
			'next',
			'ahead'
		]);
	});

	it('still has a shape to draw when every stop has been ridden', () => {
		const record = emptyRecord();
		for (const stop of STOPS) record[stop.id] = { rounds: 1, best: 1 };
		const view = lineView(record);
		expect(view.stops.every((stop) => stop.look === 'clean')).toBe(true);
		expect(view.tones.length).toBeGreaterThan(2);
	});

	it('turns rows of text into runs of squares', () => {
		expect(pixels(['## #'])).toBe('M0 0h2v1h-2zM3 0h1v1h-1z');
	});

	it('lays the leaps out as the keys they reach from the middle', () => {
		const record = leapRecord(knowing({ '+4': 5, '-12': 2, '+12': 0 }, ['+12']));
		expect(record).toHaveLength(25);
		expect(record[12].look).toBe('none');
		expect(record[16]).toEqual({ fill: 1, look: 'met', solid: true });
		expect(record[0]).toEqual({ fill: 0.4, look: 'met', solid: false });
		expect(record[24].look).toBe('waiting');
		expect(record.filter((key) => key.look !== 'none')).toHaveLength(3);
		expect(leapInSight(leaps.fresh()).id).toBe('+1');
		expect(leapInSight(knowing({ '+1': 5, '+2': 1, '+7': 4 })).id).toBe('+2');
	});
});
