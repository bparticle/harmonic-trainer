import { FIFTHS_KEY } from '$lib/games/keys';

/**
 * Roundel used to live at another address, and a browser keeps what a site
 * stored under the address that stored it. Fifths saved nowhere else then, so
 * a plain redirect leaves that progress where the new address cannot read it.
 *
 * The old address answers with one small page instead. It reads the save and
 * goes to the same page here with the save in the link's fragment, the part a
 * browser never sends to a server. Nothing at the old address is changed, so a
 * handover that goes wrong can be made again on the next visit.
 */
export const OLD_ADDRESS = 'https://siriuspiano.vercel.app';
export const NEW_ADDRESS = 'https://roundelpiano.vercel.app';

const FRAGMENT = '#fifths=';
/** A full save is about 250 characters. Anything far past that is not one. */
const LONGEST = 2000;

/** What the old address answers with, or null when this is not the old address. */
export function fromOldAddress(request: Request, url: URL, isData: boolean): Response | null {
	if (url.origin !== OLD_ADDRESS) return null;
	const reads = request.method === 'GET' || request.method === 'HEAD';
	if (!reads || isData || !request.headers.get('accept')?.includes('text/html')) {
		return new Response(null, {
			status: 307,
			headers: { location: NEW_ADDRESS + url.pathname + url.search }
		});
	}
	return new Response(HANDOVER, {
		headers: {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
			'x-robots-tag': 'noindex',
			// The new address checks who sent it, so the browser has to say.
			'referrer-policy': 'origin'
		}
	});
}

const HANDOVER = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Roundel has moved</title>
<style>body{margin:2rem;background:#0c0d11;color:#f4f5f8;font:1rem system-ui,sans-serif}a{color:inherit}</style>
<script>
var saved = null;
try { saved = localStorage.getItem(${JSON.stringify(FIFTHS_KEY)}); } catch (e) {}
location.replace(${JSON.stringify(NEW_ADDRESS)} + location.pathname + location.search +
	(saved && saved.length <= ${LONGEST} ? ${JSON.stringify(FRAGMENT)} + encodeURIComponent(saved) : location.hash));
</script>
<noscript><meta http-equiv="refresh" content="0;url=${NEW_ADDRESS}/"></noscript>
</head>
<body><p>Roundel has moved to <a href="${NEW_ADDRESS}/">${new URL(NEW_ADDRESS).host}</a>.</p></body>
</html>
`;

export const isHandover = (hash: string) => hash.startsWith(FRAGMENT);

/**
 * The save a link brought, or null.
 *
 * Anybody can write a link, so it only counts coming from the old address.
 */
export function carriedFifths(hash: string, referrer: string): string | null {
	if (!isHandover(hash)) return null;
	try {
		if (new URL(referrer).origin !== OLD_ADDRESS) return null;
		const raw = decodeURIComponent(hash.slice(FRAGMENT.length));
		if (raw.length > LONGEST) return null;
		const saved: unknown = JSON.parse(raw);
		return saved && typeof saved === 'object' ? raw : null;
	} catch {
		return null;
	}
}
