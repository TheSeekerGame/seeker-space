// The small things every view is put together from.

import { h, svg, iconEl } from '../studio.js';
import { readSong, drawCover } from '../studio.js';
import { EDITORS } from '../config.js';

const line = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICONS = {
	heart: line('<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>'),
	remix: line('<circle cx="6" cy="5.500" r="2.200"/><circle cx="6" cy="18.500" r="2.200"/><circle cx="18" cy="9" r="2.200"/><path d="M6 7.700v8.600M18 11.200c0 3.800-6 3.300-10.400 5.800"/>'),
	next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.500v13l9.500-6.500z" fill="currentColor"/><path d="M18 5.500v13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
	person: line('<circle cx="12" cy="8.500" r="3.800"/><path d="M4.800 20c.8-3.800 3.700-5.800 7.200-5.800s6.400 2 7.200 5.800"/>'),
	pick: line('<path d="m12 3.500 2.500 5.600 6 .6-4.500 4.100 1.300 6L12 16.700l-5.300 3.100 1.300-6L3.500 9.700l6-.6z"/>'),
};

export const icon = (name) => (ICONS[name] ? svg(ICONS[name]) : iconEl(name));

export const button = (name, label, onclick, more = {}) => h('button', { class: 'btn', ...more, onclick }, name ? icon(name) : null, label);

// A link within the page, which goes there without loading it again.
export function link(page, to, attrs, ...children) {
	return h('a', {
		href: page.address(to),
		...attrs,
		onclick: (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
			event.preventDefault();
			page.go(to);
		},
	}, ...children);
}

export const ago = (at) => {
	const s = Math.max(0, Date.now() / 1000 - at);
	for (const [size, name] of [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'min']]) if (s >= size) return `${Math.floor(s / size)} ${name} ago`;
	return 'now';
};

// Songs as they were read, by what holds them; the page asks for the same ones often.
const comps = new Map();
export function compOf(song) {
	if (!comps.has(song.payload)) comps.set(song.payload, readSong(song.payload).then((comp) => Object.assign(comp, { name: song.title })));
	return comps.get(song.payload);
}

// Draws covers as they come into sight.
const sight = new IntersectionObserver(
	(entries) => {
		for (const { target, isIntersecting } of entries) {
			if (!isIntersecting) continue;
			sight.unobserve(target);
			target.paint();
		}
	},
	{ rootMargin: '300px' },
);

export function cover(song, size, { unreadable } = {}) {
	const canvas = h('canvas', { class: 'cover', width: 1, height: 1, 'aria-hidden': 'true' });
	canvas.paint = () =>
		compOf(song).then(
			(comp) => drawCover(canvas, comp, Math.round(size * Math.min(2, devicePixelRatio || 1))),
			() => unreadable?.(),
		);
	sight.observe(canvas);
	return canvas;
}

// Someone's name, with the number they have for supporting this.
export function person(page, pubkey, song = null) {
	const number = page.net.supporters[pubkey]?.n;
	// Anyone can take any name; only an editor has the star.
	return link(page, { by: pubkey }, { class: 'person' }, page.songs.nameOf(pubkey, song), EDITORS.includes(pubkey) ? h('small', { class: 'number', title: 'picks the songs' }, '✦') : null, number ? h('small', { class: 'number', title: `supporter ${number}` }, `№${number}`) : null);
}

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export { many };

// A song as a tile. It is made once; what changes in it is written again.
export class Tile {
	constructor(page, song, { playlist }) {
		this.page = page;
		this.song = song;
		this.glyph = h('span', { class: 'glyph' });
		this.play = h('button', { class: 'face', onclick: () => page.press(song, playlist()) }, cover(song, 220, { unreadable: () => page.unreadable(song) }), this.glyph);
		this.counts = h('span', { class: 'counts' });
		this.more = h('span', { class: 'more' });
		this.who = h('span', {});
		this.el = h('article', { class: 'tile' }, this.play, link(page, { song: song.key }, { class: 'title' }, song.title), h('div', { class: 'under' }, this.who, this.more, this.counts));
	}

	update({ more = 0 } = {}) {
		const { page, song } = this;
		const on = page.current?.key === song.key && (page.player.playing || page.player.waiting);
		this.el.classList.toggle('on', on);
		this.el.classList.toggle('waiting', on && page.player.waiting);
		if (this.was !== on) {
			this.was = on;
			this.glyph.replaceChildren(iconEl(on ? 'stop' : 'play'));
			this.play.setAttribute('aria-label', `${on ? 'stop' : 'play'} ${song.title}`);
		}
		const likes = page.songs.likesOf(song);
		const remixes = page.songs.remixesOf(song.key).length;
		const key = [likes, remixes, more, page.songs.nameOf(song.pubkey, song), page.net.supporters[song.pubkey]?.n].join();
		if (key === this.key) return this.el;
		this.key = key;
		this.who.replaceChildren(person(page, song.pubkey, song));
		this.more.replaceChildren(...(more ? [link(page, { by: song.pubkey }, { title: `${many(more, 'more song')} by them` }, `+${more}`)] : []));
		this.counts.replaceChildren(...[likes ? h('span', { title: many(likes, 'like') }, icon('heart'), likes) : null, remixes ? h('span', { title: many(remixes, 'remix', 'remixes') }, icon('remix'), remixes) : null].filter(Boolean));
		return this.el;
	}
}
