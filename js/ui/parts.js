// The small things every view is put together from.

import { h, svg, iconEl } from '../studio.js';
import { readSong, describe } from '../studio.js';
import { art } from '../art.js';
import { EDITORS, FOLLOW } from '../config.js';
import { clean, NAME_LENGTH } from '../songs.js';

const line = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICONS = {
	heart: line('<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>'),
	remix: line('<circle cx="6" cy="5.500" r="2.200"/><circle cx="6" cy="18.500" r="2.200"/><circle cx="18" cy="9" r="2.200"/><path d="M6 7.700v8.600M18 11.200c0 3.800-6 3.300-10.400 5.800"/>'),
	next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.500v13l9.500-6.500z" fill="currentColor"/><path d="M18 5.500v13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
	person: line('<circle cx="12" cy="8.500" r="3.800"/><path d="M4.800 20c.8-3.800 3.700-5.800 7.200-5.800s6.400 2 7.200 5.800"/>'),
	talk: line('<path d="M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z"/>'),
	reply: line('<path d="m9 7-5 5 5 5"/><path d="M4 12h9.500a6.500 6.500 0 0 1 6.500 6.500"/>'),
	note: line('<path d="M9.500 17.500V5.500l9-2v12"/><circle cx="7" cy="17.500" r="2.500"/><circle cx="16" cy="15.500" r="2.500"/>'),
	notes: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6.200l11-2.700v12.300" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 9.600l11-2.700V3.500L9 6.200z" fill="currentColor"/><ellipse cx="6.300" cy="18" rx="3.300" ry="2.600" fill="currentColor"/><ellipse cx="17.300" cy="15.800" rx="3.300" ry="2.600" fill="currentColor"/></svg>',
	send: line('<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>'),
	picture: line('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9.500" r="1.600"/><path d="m5 18 5-5 3 3 2.500-2.500L19 17"/>'),
	pin: line('<path d="M9 4h6l-.8 6 3.300 3.500h-11L9.800 10z"/><path d="M12 13.500V20"/>'),
};

export const icon = (name) => (ICONS[name] ? svg(ICONS[name]) : iconEl(name));

export const button = (name, label, onclick, more = {}) => h('button', { class: 'btn', ...more, onclick }, name ? icon(name) : null, label);

export const followUs = (more = '') => h('a', { class: `btn follow ${more}`, href: FOLLOW, target: '_blank', rel: 'noopener', title: '@TheSeekerGame on X' }, icon('roll'), 'follow us');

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
	if (!comps.has(song.payload))
		comps.set(song.payload, readSong(song.payload).then((comp) => {
			const { style } = describe(comp);
			styles.set(song.payload, style ? { id: comp.style, name: style } : null);
			return Object.assign(comp, { name: song.title });
		}));
	return comps.get(song.payload);
}

// The kind of music a song is, as { id, name }: null if it is none in particular, undefined
// until the song has been read.
const styles = new Map();
export const styleOf = (song) => styles.get(song.payload);

// Reads the songs whose kind is not known, a few at a time so that nothing stands still.
// True if there were any.
export async function readStyles(songs) {
	const left = songs.filter((song) => styleOf(song) === undefined);
	for (let i = 0; i < left.length; i += 8) {
		await Promise.allSettled(left.slice(i, i + 8).map(compOf));
		for (const song of left.slice(i, i + 8)) if (styleOf(song) === undefined) styles.set(song.payload, null);
		await new Promise((r) => setTimeout(r));
	}
	return left.length > 0;
}

// Draws pictures as they come into sight, the small ones after the large.
const LARGE = 100;
const large = new Set();
const sight = new IntersectionObserver(
	(entries) => {
		const seen = entries.filter((x) => x.isIntersecting).map((x) => x.target);
		for (const canvas of seen.sort((a, b) => b.across - a.across)) {
			sight.unobserve(canvas);
			if (canvas.across < LARGE) canvas.paint();
			else {
				const done = canvas.paint().finally(() => large.delete(done));
				large.add(done);
			}
		}
	},
	{ rootMargin: '300px' },
);

const sharp = () => Math.min(2, devicePixelRatio || 1);

// A canvas with a picture in it: the one written down in `code`, or whatever `otherwise`
// gives where there is none. `width` and `height` are as it is seen.
export function picture(code, otherwise, width, height = width, className = '') {
	const canvas = h('canvas', { class: `picture ${className}`, width: 1, height: 1, 'aria-hidden': 'true' });
	canvas.paint = async () => {
		const kit = await art;
		if (!kit) return;
		if (width < LARGE) await Promise.allSettled(large);
		const look = (code && kit.readArt(code)) || (await otherwise(kit));
		if (look) await kit.drawArt(canvas, look, { width, height, dpr: sharp(), first: !!canvas.closest('.modal') });
		canvas.classList.add('drawn');
	};
	canvas.across = width;
	sight.observe(canvas);
	return canvas;
}

// How fast a kind of music feels, for the picture of a song nobody has chosen one for.
const PACE = { ambient: 'slow', deep: 'slow', cinematic: 'slow', chime: 'slow', dnb: 'fast', neuro: 'fast', breakcore: 'fast', pulse: 'fast' };
export const ownCover = async (kit, song) => kit.artFor(song.payload, { format: 'cover', pace: PACE[(await compOf(song)).style] || 'steady' });

export function cover(song, size, { unreadable } = {}) {
	if (unreadable) compOf(song).catch(unreadable);
	return picture(song.art, (kit) => ownCover(kit, song).catch(() => null), size, size, 'cover');
}

// Someone's picture, round; with a ring of light for supporters.
export function face(page, pubkey, size, profile = page.net.profile(pubkey), gave = !!page.net.supporters[pubkey]) {
	return h('span', { class: `pic ${gave ? 'ringed' : ''}`, style: { '--size': `${size}px` } }, picture(profile.face, (kit) => kit.artFor(pubkey, { format: 'face' }), size));
}

export const banner = (page, pubkey, profile = page.net.profile(pubkey)) => picture(profile.banner, (kit) => kit.artFor(pubkey, { format: 'banner' }), 1480, 300, 'banner-picture');

// What anything that shows someone has to follow.
export const known = (page, pubkey, song = null) => [page.songs.nameOf(pubkey, song), page.songs.profiles.get(pubkey)?.at, !!page.net.supporters[pubkey]].join();

// The Seeker's eye, by the names of the house and of those who gave something.
export const eyeMark = (page, pubkey, gave = !!page.net.supporters[pubkey]) => (EDITORS.includes(pubkey) ? h('small', { class: 'mark', title: 'SEEKER SPACE' }, icon('roll')) : gave ? h('small', { class: 'mark', title: 'supporter' }, icon('roll')) : null);

// Someone's name, with the eye if they have it. `size` is for their picture.
export function person(page, pubkey, song = null, { size = 0 } = {}) {
	return link(page, { by: pubkey }, { class: 'person' }, size ? face(page, pubkey, size) : null, h('span', {}, page.songs.nameOf(pubkey, song)), eyeMark(page, pubkey));
}

// Says under a field for a name when the name is reserved by somebody else, and how it would
// look then.
export function nameNote(page, input) {
	const note = h('p', { class: 'small taken', role: 'status' });
	const look = () => (note.textContent = page.songs.isFree(input.value, page.me.pubkey) ? '' : page.me.pubkey ? `reserved — you would be ${page.songs.marked(clean(input.value, NAME_LENGTH), page.me.pubkey)}` : 'reserved — yours would have a mark after it');
	input.addEventListener('input', look);
	look();
	return note;
}

// Puts elements into a place, moving only what has moved.
export function fill(place, list) {
	if (list.length !== place.children.length || list.some((el, i) => place.children[i] !== el)) place.replaceChildren(...list);
}

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export { many };

// A song as a tile. It is made once; what changes in it is written again.
export class Tile {
	constructor(page, song, { playlist }) {
		this.page = page;
		this.song = song;
		compOf(song).then(() => this.update(), () => null);
		this.glyph = h('span', { class: 'glyph' });
		this.play = h('button', { class: 'face', onclick: () => page.press(song, playlist()) }, cover(song, 220, { unreadable: () => page.unreadable(song) }), this.glyph);
		this.counts = h('span', { class: 'counts' });
		this.heart = h('button', { class: 'heart', onclick: () => page.like(song) }, icon('heart'), h('span', {}));
		this.more = h('span', { class: 'more' });
		this.who = h('span', {});
		this.style = h('span', { class: 'style' });
		this.el = h('article', { class: 'tile' }, this.play, link(page, { song: song.key }, { class: 'title' }, song.title), this.style, h('div', { class: 'under' }, this.who, this.more, this.counts, this.heart));
	}

	update({ more = this.count || 0 } = {}) {
		this.count = more;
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
		const style = styleOf(song);
		const { way } = page.view || {};
		page.mark(this.heart, song);
		this.heart.lastChild.textContent = likes || '';
		this.heart.title = likes ? many(likes, 'like') : 'like';
		const key = [remixes, more, style?.id, way, known(page, song.pubkey, song)].join();
		if (key === this.key) return this.el;
		this.key = key;
		this.style.replaceChildren(...(style ? [link(page, { way, style: style.id }, { title: `more ${style.name}` }, style.name)] : []));
		this.who.replaceChildren(person(page, song.pubkey, song, { size: 18 }));
		this.more.replaceChildren(...(more ? [link(page, { by: song.pubkey }, { title: `${many(more, 'more song')} by them` }, `+${more}`)] : []));
		this.counts.replaceChildren(...(remixes ? [h('span', { title: many(remixes, 'remix', 'remixes') }, icon('remix'), remixes)] : []));
		return this.el;
	}
}
