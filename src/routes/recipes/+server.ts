import { redirect, type RequestHandler } from '@sveltejs/kit';

/** Where this used to be. Bookmarks and installed copies still ask for it. */
export const GET: RequestHandler = () => redirect(308, '/games/recipes');
