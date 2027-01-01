// Handing a song on: a video of it, or its link.

import { h, modal, toast, clipWay, videoMaker, xIntentUrl, svg } from '../studio.js';
import { button, compOf } from './parts.js';

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77zm-1.08 16.17h1.7L7.41 4.74H5.58z"/></svg>';

export async function openShare(page, song, { fresh = false } = {}) {
	const url = new URL(page.address({ song: song.key }), location.href).href;
	const stop = new AbortController();
	const comp = await compOf(song);
	const copy = () => navigator.clipboard.writeText(url).then(() => toast('link copied'), () => toast('select the link and copy it'));
	modal(
		[
			h('h2', {}, fresh ? `${song.title} is out` : song.title),
			(await clipWay()) ? videoMaker(page.player, comp, url, stop) : null,
			h('div', { class: 'link-box' }, h('code', {}, url), button('copy', 'copy link', copy, { class: 'btn small' })),
			h('div', { class: 'actions left' },
				h('a', { class: 'btn', href: xIntentUrl(`${song.title}\nmade with @TheSeekerGame\n${url}`), target: '_blank', rel: 'noopener' }, svg(X), 'post the link'),
				navigator.share ? button('share', 'more…', () => navigator.share({ title: song.title, url }).catch(() => {})) : null,
			),
		].filter(Boolean),
		{ onClose: () => stop.abort() },
	);
}
