// The front: every song, the latest first, or what is liked now, or most of all, and of each
// all of it or one kind of music.

import { h } from '../studio.js';
import { button, link, fill, styleOf, readStyles } from './parts.js';

const PAGE = 48;
export const WAYS = ['latest', 'trending', 'top'];

export class Home {
	constructor(page, way = WAYS[0], style = null) {
		this.page = page;
		this.way = way;
		this.style = style;
		this.count = PAGE;
		this.grid = h('section', { class: 'grid' });
		this.note = h('p', { class: 'empty' });
		this.rest = button(null, 'more', () => ((this.count += PAGE), page.update()));
		this.seg = h('nav', { class: 'seg' }, ...WAYS.map((id) => link(page, { way: id, style }, id === way ? { class: 'on', 'aria-current': 'true' } : {}, id)));
		this.styles = h('select', { class: `styles ${style ? 'on' : ''}`, 'aria-label': 'style', onchange: () => page.go({ way, style: this.styles.value || null }) });
		this.el = h('div', { class: 'home' }, h('div', { class: 'ways' }, this.seg, this.styles), this.grid, this.note, h('div', { class: 'center' }, this.rest));
		this.playlist = this.playlist.bind(this);
	}

	// Everything there is, of any style, in its order.
	get all() {
		const { songs, me, net } = this.page;
		let all = songs[this.way]();
		if (this.way !== WAYS[0]) {
			// Nothing moves away under a finger: the order stays until one comes back to it.
			if (this.order) all = all.sort((a, b) => (this.order.get(a.key) ?? Infinity) - (this.order.get(b.key) ?? Infinity) || 0);
			else if (net.settled) this.order = new Map(all.map((s, i) => [s.key, i]));
		}
		return all.filter((song) => !me.muted.has(song.pubkey));
	}

	get list() {
		return this.page.songs.folded(this.all.filter((song) => !this.style || styleOf(song)?.id === this.style));
	}

	playlist() {
		return this.list.map((x) => x.song);
	}

	// Only the styles that are here, by name.
	offer(all) {
		const here = new Map(all.map(styleOf).filter(Boolean).map(({ id, name }) => [id, name]));
		if (this.style && !here.has(this.style)) here.set(this.style, this.style);
		const list = [...here].sort(([, a], [, b]) => a.localeCompare(b));
		const key = list.join();
		this.styles.hidden = list.length < 2 && !this.style;
		if (key === this.offered) return;
		this.offered = key;
		this.styles.replaceChildren(h('option', { value: '' }, 'any style'), ...list.map(([id, name]) => h('option', { value: id }, name)));
		this.styles.value = this.style || '';
	}

	update() {
		const all = this.all;
		// What is not read yet is read now, and then looked at again.
		if (!this.reading && all.some((song) => styleOf(song) === undefined)) {
			this.reading = true;
			readStyles(all).then(() => {
				this.reading = false;
				if (this.page.view === this) this.page.update();
			});
		}
		this.offer(all);
		const list = this.list;
		const tiles = list.slice(0, this.count).map(({ song, more }) => this.page.tile(song, this.playlist, { more }));
		fill(this.grid, tiles);
		this.rest.hidden = list.length <= this.count;
		this.note.textContent = list.length ? '' : this.page.net.settled && !this.reading ? 'nothing here yet' : '…';
	}
}
