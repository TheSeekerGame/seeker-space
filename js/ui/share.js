// Handing something on: a song as a video or a link, or someone's page as a link.

import { h, modal, toast, clipWay, videoMaker, xIntentUrl, svg } from '../studio.js';
import { button, compOf, followUs } from './parts.js';

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77zm-1.08 16.17h1.7L7.41 4.74H5.58z"/></svg>';
const FACEBOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.600 21.500v-8.600h2.900l.45-3.400H13.600V7.350c0-.98.27-1.650 1.680-1.650h1.770V2.650c-.3-.04-1.350-.15-2.580-.15-2.550 0-4.300 1.560-4.300 4.420V9.500H7.300v3.400h2.870v8.600z"/></svg>';

// `text` is what a post says above the link.
function ways({ title, url, text }, ...more) {
	const copy = () => navigator.clipboard.writeText(url).then(() => toast('link copied'), () => toast('select the link and copy it'));
	return [
		h('div', { class: 'link-box' }, h('code', {}, url), button('copy', 'copy link', copy, { class: 'btn small' })),
		h('div', { class: 'actions left' },
			h('a', { class: 'btn', href: xIntentUrl(`${text}\n${url}`), target: '_blank', rel: 'noopener' }, svg(X), 'post the link'),
			h('a', { class: 'btn', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, target: '_blank', rel: 'noopener' }, svg(FACEBOOK), 'facebook'),
			...more,
			navigator.share ? button('share', 'more…', () => navigator.share({ title, text, url }).catch(() => {})) : null,
		),
	];
}

export function openLink({ title, url, text }) {
	modal([h('h2', {}, title), ...ways({ title, url, text })]);
}

// A while after it is out a song has a page of its own, which shows its cover where links are
// shown as cards (tools/pages.mjs). Null until then.
async function ownPage(song) {
	const url = new URL(`s/${song.key}/`, location.origin + location.pathname).href;
	return fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(2000) }).then((answer) => (answer.ok ? url : null), () => null);
}

export async function openShare(page, song, { fresh = false } = {}) {
	const stop = new AbortController();
	const [comp, own, clips] = await Promise.all([compOf(song), ownPage(song), clipWay()]);
	const url = own || new URL(page.address({ song: song.key }), location.href).href;
	const box = modal(
		[
			h('h2', {}, fresh ? `${song.title} is out` : song.title),
			clips ? videoMaker(page.player, comp, url, stop) : h('p', { class: 'small' }, 'to make a video of it, open this page in Chrome or Safari'),
			...ways({ title: song.title, url, text: `${song.title}\nmade with @TheSeekerGame` }, button('talk', 'in the chat', () => (box.close(), page.stream.attach(song)))),
			own ? null : h('p', { class: 'small' }, 'links show the cover in about 10 minutes'),
			fresh ? h('div', { class: 'after' }, followUs()) : null,
		].filter(Boolean),
		{ onClose: () => stop.abort() },
	);
}
