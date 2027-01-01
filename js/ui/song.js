// One song: what it looks like while it plays, where it came from, and what became of it.

import { h, LiveWeb, describe, modal, toast, iconEl } from '../studio.js';
import { PICKS, HIDDEN, TITLE_LENGTH, clean } from '../songs.js';
import { icon, button, link, person, cover, ownCover, compOf, ago, fill } from './parts.js';
import { makeArt } from './pick.js';
import { openReport } from './rules.js';

let web = null;

export class SongView {
	constructor(page, key) {
		this.page = page;
		this.key = key;
		this.el = h('div', { class: 'song' });
		this.playlist = this.playlist.bind(this);
	}

	get song() {
		return this.page.songs.get(this.key);
	}

	get title() {
		return this.song?.title;
	}

	playlist() {
		const { songs } = this.page;
		return [this.song, ...songs.remixesOf(this.key), ...songs.rootsOf(this.song)].filter(Boolean);
	}

	leave() {
		web?.rest();
	}

	build(song) {
		const { page } = this;
		this.was = this.toolsOf = null;
		web ||= new LiveWeb(page.player);
		this.center = h('span', { class: 'center-glyph' });
		this.face = h('button', { class: 'stage', onclick: () => page.press(song, this.playlist()) }, web.el, this.center);
		this.about = h('p', { class: 'about' });
		this.by = h('p', { class: 'by' });
		this.heart = button('heart', h('span', {}), () => page.like(song), { class: 'btn heart' });
		this.from = h('div', { class: 'from' });
		this.versions = h('section', { class: 'grid small' });
		this.head = h('h2', {}, '');
		this.tools = h('div', { class: 'tools' });
		this.el.replaceChildren(
			h('div', { class: 'sheet' },
				this.face,
				h('div', { class: 'side' },
					cover(song, 120),
					h('h1', {}, song.title),
					this.by,
					this.about,
					h('div', { class: 'doors' }, h('a', { class: 'btn primary', href: page.remixUrl(song), title: 'open it in the studio and make your own version' }, icon('remix'), 'remix'), this.heart, button('share', 'share', () => page.share(song))),
					this.from,
					this.tools,
				),
			),
			this.head,
			this.versions,
		);
		compOf(song).then(
			(comp) => {
				if (this.built !== song.event.id || !this.el.isConnected) return;
				web.set(comp);
				const { style, bpm, base, seconds } = describe(comp);
				this.about.textContent = [style, `${bpm} bpm`, `${base} hz`, `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`].filter(Boolean).join(' · ');
			},
			() => page.unreadable(song),
		);
	}

	update() {
		const { page, song } = this;
		if (!song) return this.look();
		if (this.built !== song.event.id) {
			this.built = song.event.id;
			this.build(song);
		}
		const { songs, player } = page;
		const on = page.current?.key === song.key && (player.playing || player.waiting);
		this.face.classList.toggle('on', on);
		this.face.setAttribute('aria-label', on ? 'stop' : 'play');
		if (this.was !== on) this.center.replaceChildren(iconEl(on ? 'stop' : 'play'));
		this.was = on;
		page.mark(this.heart, song);
		this.heart.lastChild.textContent = songs.likesOf(song) || 'like';
		this.by.replaceChildren(person(page, song.pubkey, song, { size: 26 }), h('span', { class: 'muted' }, ago(song.at)));
		// The way back: what it was made from, and that from.
		const roots = songs.rootsOf(song);
		this.from.replaceChildren(...(roots.length ? [h('span', { class: 'muted' }, 'from'), ...roots.map((s) => h('div', {}, link(page, { song: s.key }, { class: 'title' }, s.title), person(page, s.pubkey, s)))] : []));
		const versions = songs.remixesOf(song.key);
		this.head.textContent = versions.length ? 'remixes' : '';
		const tiles = versions.map((s) => page.tile(s, this.playlist, {}));
		fill(this.versions, tiles);
		this.updateTools(song);
	}

	// For whoever made it, and for editors.
	updateTools(song) {
		const { page } = this;
		const { songs, net, me } = page;
		const mine = song.pubkey === me.pubkey;
		const picked = songs.listed(PICKS).has(song.address);
		const hidden = songs.listed(HIDDEN);
		const pinned = mine && net.profile(me.pubkey).pin === song.key;
		const key = [mine, pinned, net.isEditor, picked, hidden.has(song.address), hidden.has(song.pubkey)].join();
		if (key === this.toolsOf) return;
		this.toolsOf = key;
		const list = (which, tag, value) => () => net.list(which, tag, value).catch(() => toast('no answer from the network — try again'));
		this.tools.replaceChildren(
			...(mine ? [button('picture', 'cover', () => this.recover(song), { class: 'btn small' }), button('draw', 'rename', () => this.rename(song), { class: 'btn small' }), button('pin', pinned ? 'pinned' : 'pin', () => net.introduce({ pin: pinned ? null : song.key }).catch(() => toast('no answer from the network — try again')), { class: `btn small ${pinned ? 'on' : ''}`, title: 'first on your page' }), button('trash', 'remove', () => this.remove(song), { class: 'btn small' })] : net.isEditor ? [] : [button(null, 'report', () => openReport(page, { song }), { class: 'btn small quiet' })]),
			...(net.isEditor ? [button('pick', picked ? 'picked' : 'pick', list(PICKS, 'a', song.address), { class: `btn small ${picked ? 'on' : ''}` })] : []),
			...(net.isEditor && !mine ? [button(null, hidden.has(song.address) ? 'hidden' : 'hide', list(HIDDEN, 'a', song.address), { class: `btn small ${hidden.has(song.address) ? 'on' : ''}` }), button(null, hidden.has(song.pubkey) ? 'person hidden' : 'hide person', list(HIDDEN, 'p', song.pubkey), { class: `btn small ${hidden.has(song.pubkey) ? 'on' : ''}` })] : []),
		);
	}

	// The same song, with something about it changed.
	again(song, more) {
		const parent = this.page.songs.get(song.from);
		return this.page.net.publish({ payload: song.payload, title: song.title, art: song.art, name: this.page.me.name || song.name, from: song.from && { key: song.from, pubkey: parent?.pubkey || '' }, mark: song.key.split('-')[0], first: song.at, ...more });
	}

	async recover(song) {
		const code = await makeArt({ code: song.art, otherwise: (kit) => ownCover(kit, song), format: 'cover' });
		if (code && code !== song.art) await this.again(song, { art: code }).catch(() => toast('no answer from the network — try again'));
	}

	rename(song) {
		const input = h('input', { type: 'text', value: song.title, maxlength: TITLE_LENGTH, 'aria-label': 'title' });
		const save = async () => {
			const title = clean(input.value, TITLE_LENGTH);
			if (!title) return input.focus();
			try {
				await this.again(song, { title });
				box.close();
			} catch {
				toast('no answer from the network — try again');
			}
		};
		const box = modal([h('form', { onsubmit: (e) => (e.preventDefault(), save()) }, input, h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'submit' }, 'save')))]);
		input.select();
	}

	remove(song) {
		const box = modal([
			h('h2', {}, `remove ${song.title}?`),
			h('p', {}, 'It goes from here. Copies others already have may stay.'),
			h('div', { class: 'actions' }, button(null, 'keep it', () => box.close()), button('trash', 'remove', async () => {
				try {
					await this.page.net.remove(song);
					box.close();
					this.page.go({ you: true }, { replace: true });
				} catch {
					toast('no answer from the network — try again');
				}
			}, { class: 'btn primary' })),
		]);
	}

	// Not known yet: asked for once everyone has told what is new.
	look() {
		const { net } = this.page;
		if (this.built) {
			this.built = null;
			web?.rest();
		}
		this.el.replaceChildren(h('p', { class: 'empty' }, this.looked ? 'this song is not here' : '…'));
		if (!net.settled || this.looking) return;
		this.looking = true;
		net.find(this.key).then(() => {
			this.looked = true;
			this.page.update();
		});
	}
}
