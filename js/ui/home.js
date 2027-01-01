// The front: picks, and everything new.

import { h } from '../studio.js';
import { button, link } from './parts.js';

const PAGE = 48;

export class Home {
	constructor(page, fresh) {
		this.page = page;
		this.fresh = fresh;
		this.count = PAGE;
		this.grid = h('section', { class: 'grid' });
		this.note = h('p', { class: 'empty' });
		this.rest = button(null, 'more', () => ((this.count += PAGE), page.update()));
		this.tabs = ['picks', 'new'].map((id) => link(page, { fresh: id === 'new' }, {}, id));
		this.seg = h('nav', { class: 'seg' }, ...this.tabs);
		this.el = h('div', { class: 'home' }, this.seg, this.grid, this.note, h('div', { class: 'center' }, this.rest));
		this.playlist = this.playlist.bind(this);
	}

	// Without picks there is only what is new.
	get list() {
		const { songs } = this.page;
		const picks = songs.picks().map((song) => ({ song, more: 0 }));
		this.any = picks.length > 0;
		return this.any && !this.fresh ? picks : songs.fresh();
	}

	playlist() {
		return this.list.map((x) => x.song);
	}

	update() {
		const list = this.list;
		this.seg.hidden = !this.any;
		this.tabs.forEach((tab, i) => tab.classList.toggle('on', this.fresh === !!i));
		const tiles = list.slice(0, this.count).map(({ song, more }) => this.page.tile(song, this.playlist, { more }));
		// Only what moved is moved: a tile keeps its place under the pointer.
		if (tiles.length !== this.grid.children.length || tiles.some((t, i) => this.grid.children[i] !== t)) this.grid.replaceChildren(...tiles);
		this.rest.hidden = list.length <= this.count;
		this.note.textContent = list.length ? '' : this.page.net.settled ? 'nothing here yet' : '…';
	}
}
