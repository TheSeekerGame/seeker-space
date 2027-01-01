// The front: picks, and everything new, all of it or one kind of music.

import { h } from '../studio.js';
import { button, link, fill, styleOf, readStyles } from './parts.js';

const PAGE = 48;

export class Home {
	constructor(page, fresh, style = null) {
		this.page = page;
		this.fresh = fresh;
		this.style = style;
		this.count = PAGE;
		this.grid = h('section', { class: 'grid' });
		this.note = h('p', { class: 'empty' });
		this.rest = button(null, 'more', () => ((this.count += PAGE), page.update()));
		this.tabs = ['picks', 'new'].map((id) => link(page, { fresh: id === 'new', style }, {}, id));
		this.seg = h('nav', { class: 'seg' }, ...this.tabs);
		this.styles = h('select', { class: `styles ${style ? 'on' : ''}`, 'aria-label': 'style', onchange: () => page.go({ fresh, style: this.styles.value || null }) });
		this.el = h('div', { class: 'home' }, h('div', { class: 'ways' }, this.seg, this.styles), this.grid, this.note, h('div', { class: 'center' }, this.rest));
		this.playlist = this.playlist.bind(this);
	}

	// Everything there is to choose from, of any style.
	get all() {
		const { songs, me } = this.page;
		const picks = songs.picks();
		// Without picks there is only what is new.
		this.any = picks.length > 0;
		return this.any && !this.fresh ? picks : songs.newest().filter((song) => !me.muted.has(song.pubkey));
	}

	get list() {
		const all = this.all;
		const wanted = (song) => !this.style || styleOf(song)?.id === this.style;
		if (this.any && !this.fresh) return all.filter(wanted).map((song) => ({ song, more: 0 }));
		const { muted } = this.page.me;
		return this.page.songs.fresh((song) => !muted.has(song.pubkey) && wanted(song));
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
		this.seg.hidden = !this.any;
		this.tabs.forEach((tab, i) => tab.classList.toggle('on', this.fresh === !!i));
		const tiles = list.slice(0, this.count).map(({ song, more }) => this.page.tile(song, this.playlist, { more }));
		fill(this.grid, tiles);
		this.rest.hidden = list.length <= this.count;
		this.note.textContent = list.length ? '' : this.page.net.settled && !this.reading ? 'nothing here yet' : '…';
	}
}
