// Someone's songs; and, if it is you, your name, what others made of yours, and the way to
// another device.

import { h, modal, toast } from '../studio.js';
import { NAME_LENGTH } from '../songs.js';
import { button, link, person, ago, many } from './parts.js';
import { openSupport } from './support.js';

const NEWS = 12;

export class PersonView {
	constructor(page, who) {
		this.page = page;
		this.own = who === 'me' || who === page.me.pubkey;
		this.who = who;
		this.grid = h('section', { class: 'grid' });
		this.head = h('div', { class: 'head' });
		this.news = h('section', { class: 'news' });
		this.note = h('p', { class: 'empty' });
		this.el = h('div', { class: 'someone' }, this.head, this.news, this.grid, this.note);
		this.playlist = this.playlist.bind(this);
		this.seen = page.me.seen;
	}

	get pubkey() {
		return this.who === 'me' ? this.page.me.pubkey : this.who;
	}

	get title() {
		return this.own ? 'you' : this.page.songs.nameOf(this.pubkey);
	}

	playlist() {
		return this.page.songs.by(this.pubkey);
	}

	update() {
		const { page } = this;
		const { songs, net, me } = page;
		const list = this.pubkey ? this.playlist() : [];
		const number = net.supporters[this.pubkey]?.n;
		const name = this.own ? me.name || (list.length ? songs.nameOf(this.pubkey) : '') : songs.nameOf(this.pubkey);
		const key = [name, number, list.length, me.claimed].join();
		if (key !== this.headOf) {
			this.headOf = key;
			this.head.replaceChildren(
				...(this.own ? [this.nameField(name)] : [h('h1', {}, name)]),
				h('p', { class: 'muted' }, [many(list.length, 'song'), number ? `supporter №${number}` : null].filter(Boolean).join(' · ')),
				...(this.own ? [h('div', { class: 'doors' }, button(null, 'another device', () => this.carry(), { class: 'btn small' }), number ? null : button('heart', me.claimed ? 'number on its way' : 'support', () => openSupport(page), { class: 'btn small' }))] : []),
			);
		}
		if (this.own && this.pubkey) {
			const news = songs.newsFor(this.pubkey).slice(0, NEWS);
			this.news.replaceChildren(...news.map(({ song, of, at }) => h('div', { class: at > this.seen ? 'fresh' : '' }, person(page, song.pubkey, song), ' made ', link(page, { song: song.key }, { class: 'title' }, song.title), ' from ', link(page, { song: of.key }, { class: 'title' }, of.title), h('span', { class: 'muted' }, ago(at)))));
			if (news.length && news[0].at > me.seen) me.seen = news[0].at;
		}
		const tiles = list.map((song) => page.tile(song, this.playlist, {}));
		if (tiles.length !== this.grid.children.length || tiles.some((t, i) => this.grid.children[i] !== t)) this.grid.replaceChildren(...tiles);
		this.note.textContent = list.length ? '' : !net.settled && this.pubkey ? '…' : this.own ? 'your songs will be here' : 'nothing here yet';
	}

	nameField(name) {
		const input = h('input', { class: 'name', type: 'text', value: name, maxlength: NAME_LENGTH, placeholder: 'your name', 'aria-label': 'your name' });
		const save = () => {
			if (input.value.trim() === name) return;
			this.page.net.rename(input.value).then(() => this.page.update(), () => toast('no answer from the network — try again'));
		};
		input.addEventListener('change', save);
		input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
		return input;
	}

	// Your key, to be you somewhere else too.
	carry() {
		const { me } = this.page;
		me.begin();
		const key = me.carried;
		const input = h('input', { type: 'password', placeholder: 'paste a key from another device', autocomplete: 'off', 'aria-label': 'key' });
		const become = () => {
			if (input.value.trim() === key) return toast('that is this device');
			const sure = !this.page.songs.by(me.pubkey).length || confirm('Songs published from this device stay with its own key. Go on?');
			if (!sure) return;
			if (!me.become(input.value)) return toast('this is not a key');
			location.reload();
		};
		modal([
			h('h2', {}, 'another device'),
			...(key
				? [h('p', {}, 'Your key is you: whoever has it can publish and remove songs in your name. Keep a copy, and paste it on the other device.'), h('div', { class: 'actions left' }, button('copy', 'copy my key', () => navigator.clipboard.writeText(key).then(() => toast('copied — keep it to yourself'), () => toast('copying is not allowed here'))))]
				: [h('p', {}, 'Your Nostr extension keeps your key.')]),
			h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), become()) }, input, h('button', { class: 'btn', type: 'submit' }, 'use it here')),
			globalThis.nostr && !me.extension ? h('div', { class: 'actions left' }, button(null, 'use my Nostr extension', () => me.useExtension().then(() => location.reload(), () => toast('the extension gave no key')))) : null,
		].filter(Boolean));
	}
}
