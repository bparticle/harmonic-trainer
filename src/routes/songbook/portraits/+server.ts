import { error, json } from '@sveltejs/kit';
import { findPortraits } from '$lib/server/portraits';
import type { RequestHandler } from './$types';

/** Artists' pictures. Behind the session gate, like the songbook it serves. */
export const GET: RequestHandler = async ({ url }) => {
	const names = url.searchParams.getAll('name').filter((name) => name && name.length <= 80);
	if (!names.length || names.length > 25) error(400, 'Ask for between 1 and 25 artists.');

	try {
		return json(
			{ portraits: await findPortraits(names) },
			{ headers: { 'cache-control': 'private, max-age=604800' } }
		);
	} catch {
		error(502, 'Wikipedia could not be reached.');
	}
};
