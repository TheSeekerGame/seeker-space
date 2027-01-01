// What goes on here, as one line of things: songs as they come out, remixes, supporters, and
// what people say. At the side of the page, or over it where there is no room.

import { h, toast, iconEl, modal } from '../studio.js';
import { MESSAGE_LENGTH, HIDDEN, CHAT, hasLink } from '../songs.js';
import { icon, button, link, person, face, known, cover, ago, many } from './parts.js';
import { openAccount } from './person.js';
import { openLogin } from './account.js';

const SHOWN = 120;
const SONGS_SHOWN = 60;
const NAMES_SHOWN = 5;
const PLACE = 'seeker-space.stream';
// Songs someone puts out within this long of each other are told of as one.
const TOGETHER_S = 6 * 3600;
const wide = matchMedia('(min-width: 1100px)');
// There is little room, and everything here is some time ago.
const since = (at) => ago(at).replace(' ago', '');

const remember = (what) => {
	try {
		if (what) localStorage.setItem(PLACE, JSON.stringify(what));
		return JSON.parse(localStorage.getItem(PLACE)) || {};
	} catch {
		return {};
	}
};

export class Stream {
	constructor(page) {
		this.page = page;
		this.saved = remember();
		this.dot = h('i', { class: 'dot', hidden: true });
		this.door = h('button', { class: 'btn icon talk', 'aria-label': 'chat', title: 'chat', onclick: () => this.toggle() }, icon('talk'), this.dot);
		this.lines = h('div', { class: 'lines', role: 'log' });
		this.rows = new Map();
		this.chip = h('div', { class: 'chip', hidden: true });
		this.reChip = h('div', { class: 'chip re', hidden: true });
		// Who can be called by name, once there is an @.
		this.names = h('div', { class: 'names', hidden: true });
		this.named = new Map();
		// The way to what was said to you and not seen yet.
		this.call = h('button', { class: 'call', hidden: true, onclick: () => this.find(this.calls[0].id) });
		this.lines.addEventListener('scroll', () => this.notice(), { passive: true });
		document.addEventListener('visibilitychange', () => this.notice());
		this.input = h('input', { type: 'text', maxlength: MESSAGE_LENGTH, placeholder: 'say something', 'aria-label': 'say something', autocomplete: 'off', enterkeyhint: 'send' });
		this.add = h('button', { type: 'button', class: 'btn icon small', title: 'add the song that plays', 'aria-label': 'add the song that plays', onclick: () => this.attach(this.song ? null : page.current) }, icon('note'));
		this.form = h('form', { onsubmit: (e) => (e.preventDefault(), this.send()), oninput: () => this.suggest(), onkeydown: (e) => this.key(e) }, this.names, this.reChip, this.chip, h('div', { class: 'row' }, this.input, this.add, h('button', { class: 'btn icon small primary', 'aria-label': 'send' }, icon('send'))));
		// Who talks has an account.
		this.join = h('div', { class: 'join', hidden: true }, button('person', 'make an account to talk', () => openAccount(page, () => (page.update(), this.input.focus()))), button(null, 'log in', () => openLogin(page)));
		this.closed = h('p', { class: 'muted', hidden: true }, 'the chat is closed for now');
		this.pause = button(null, 'close the chat', () => page.net.list(HIDDEN, 'x', CHAT).catch(() => toast('no answer from the network — try again')), { class: 'btn small', hidden: true });
		this.el = h('aside', { class: 'stream' }, h('header', {}, h('b', {}, 'live'), this.pause, h('button', { class: 'btn icon small', 'aria-label': 'close', onclick: () => this.toggle(false) }, iconEl('close'))), h('div', { class: 'talked' }, this.lines, this.call), this.form, this.join, this.closed);
		this.open = wide.matches && !this.saved.closed;
		wide.addEventListener('change', () => this.toggle(wide.matches && !this.saved.closed, false));
		this.place();
		setInterval(() => this.open && !document.hidden && this.times(), 30000);
	}

	toggle(open = !this.open, keep = wide.matches) {
		if (!open) this.reach = null;
		this.open = open;
		if (keep) remember((this.saved = { ...this.saved, closed: !open }));
		this.place();
		this.update();
		if (open) this.down();
	}

	place() {
		document.body.classList.toggle('with-stream', this.open);
		this.door.setAttribute('aria-expanded', String(this.open));
	}

	// Songs and supporters as the lines about them, and what was said, oldest first.
	get items() {
		const { songs, net, me } = this.page;
		const muted = me.muted;
		const out = [];
		for (const song of songs.newest().slice(0, SONGS_SHOWN).reverse()) {
			if (muted.has(song.pubkey)) continue;
			const last = out.at(-1);
			const of = songs.get(song.from);
			if (!of && last?.songs && !last.of && last.pubkey === song.pubkey && song.at - last.at < TOGETHER_S) {
				last.songs.push(song);
				last.at = song.at;
			} else out.push({ songs: [song], of, pubkey: song.pubkey, at: song.at });
		}
		for (const [pubkey, { n, at }] of Object.entries(net.supporters)) out.push({ number: n, pubkey, at });
		const from = out[0]?.at || 0;
		for (const message of songs.said(muted)) out.push({ message, pubkey: message.pubkey, at: message.at });
		out.sort((a, b) => a.at - b.at);
		// As far back as what is looked for.
		const reach = this.reach ? out.findIndex((x) => x.message?.id === this.reach) : -1;
		return out.slice(reach >= 0 ? Math.min(reach, Math.max(0, out.length - SHOWN)) : -SHOWN).filter((x) => x.at >= from || x.message);
	}

	update() {
		const { page } = this;
		const { songs, net, me } = page;
		const said = songs.said(me.muted);
		const last = said.at(-1);
		this.heard = new Map(said.map((m) => [m.id, m]));
		this.shut = songs.listed(HIDDEN).has(CHAT);
		if (this.open && last) this.look(last.at);
		this.dot.hidden = this.open || !last || last.at <= (this.saved.seen || 0) || last.pubkey === me.pubkey;
		if (!this.open) return;
		const { lines } = this;
		const low = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 60;
		const rows = new Map();
		for (const item of this.items) {
			const re = this.heard.get(item.message?.re);
			const key = [item.message?.id || item.number || item.songs.map((s) => s.event.id).join(), known(page, item.pubkey, item.songs?.[0]), item.message?.quoted && !!songs.byAddress.get(item.message.quoted), item.of && known(page, item.of.pubkey, item.of), re && known(page, re.pubkey, re), !!songs.byAddress.get(item.message?.reSong), this.shut, item.message && songs.meantFor(item.message, me.pubkey), item.message?.to.map((t) => known(page, t.pubkey)), net.isEditor].join(' ');
			rows.set(key, this.rows.get(key) || this.row(item));
		}
		const list = [...rows.values()];
		if (list.length !== lines.children.length || list.some((el, i) => lines.children[i] !== el)) {
			lines.replaceChildren(...list);
			if (low || !this.rows.size) this.down();
		}
		this.rows = rows;
		const { shut } = this;
		const nobody = !me.name && !songs.ownName(me.pubkey);
		this.form.hidden = shut || nobody;
		// Somebody who just logged in is not asked before it is known who they are.
		this.join.hidden = shut || !nobody || (!!me.pubkey && !net.settled);
		this.closed.hidden = !shut;
		this.pause.hidden = !net.isEditor;
		this.pause.textContent = shut ? 'open the chat' : 'close the chat';
		this.add.hidden = !page.current && !this.song;
		this.playing();
		this.notice();
	}

	// What was said to you is seen once it is in sight. What is not leads there.
	notice() {
		const { page } = this;
		const { me, songs } = page;
		if (!this.open || document.hidden || !me.pubkey) return void (this.call.hidden = true);
		const noticed = new Set(me.noticed);
		const waiting = page.news.filter((x) => x.message && x.at > me.seen && !noticed.has(x.message.id));
		const room = this.lines.getBoundingClientRect();
		const seen = [];
		this.calls = [];
		for (const { type, message, who } of waiting) {
			const el = this.lines.querySelector(`[data-id="${message.id}"]`);
			const r = el?.getBoundingClientRect();
			if (r?.height && r.top >= room.top - 8 && r.bottom <= room.bottom + 8) seen.push(message.id);
			else this.calls.push({ id: message.id, type, who: who[0], message, below: !!r && r.top > room.top });
		}
		// The oldest first, and on from there.
		this.calls.reverse();
		const [first] = this.calls;
		this.call.hidden = !first;
		if (first) {
			const text = this.calls.length > 1 ? `${this.calls.length} for you` : `${songs.nameOf(first.who, first.message)} ${{ reply: 'replied to you', comment: 'replied to your song', mention: 'mentioned you', song: 'shared your song' }[first.type]}`;
			if (this.call.textContent !== text) this.call.replaceChildren(iconEl('back'), text);
			this.call.classList.toggle('below', first.below);
		}
		if (!seen.length) return;
		me.notice(seen);
		page.tellNews();
	}

	// The little players in it follow what plays.
	playing() {
		const { current, player } = this.page;
		for (const el of this.lines.querySelectorAll('.little')) {
			const on = el.dataset.key === current?.key && (player.playing || player.waiting);
			if (el.classList.contains('on') === on) continue;
			el.classList.toggle('on', on);
			el.querySelector('.glyph').replaceChildren(iconEl(on ? 'stop' : 'play'));
		}
	}

	row(item) {
		const { page } = this;
		const { pubkey, at, message } = item;
		const time = h('time', { 'data-at': at }, since(at));
		const who = person(page, pubkey, item.songs?.[0] || (message && { name: message.name }));
		const reply = (name, onclick) => (this.shut ? null : h('button', { class: 'reply', 'aria-label': `reply to ${name}`, onclick }, icon('reply'), 'reply'));
		const pic = link(page, { by: pubkey }, { class: 'pic-door', tabindex: -1, 'aria-hidden': 'true' }, face(page, pubkey, 30));
		if (message) {
			const song = page.songs.byAddress.get(message.quoted);
			const own = pubkey === page.me.pubkey;
			const act = own || page.net.isEditor ? h('button', { class: 'act', 'aria-label': 'take it away', onclick: () => this.takeAway(message, own) }, iconEl('close')) : null;
			const re = this.heard.get(message.re);
			const reSong = page.songs.byAddress.get(message.reSong);
			const mine = page.songs.meantFor(message, page.me.pubkey);
			return h('div', { class: `line-of said ${mine ? 'to-me' : ''}`, 'data-id': message.id }, pic, h('div', {}, h('p', { class: 'by' }, who, h('span', { class: 'meta' }, time, reply(page.songs.nameOf(pubkey, message), () => this.answer(message)), act)), re || reSong ? this.quote(re || reSong) : null, message.text ? h('p', { class: 'text' }, ...this.words(message)) : null, song ? this.little(song) : null));
		}
		if (item.number) return h('div', { class: 'line-of' }, pic, h('div', {}, h('p', { class: 'by' }, who, h('span', {}, 'supports SEEKER SPACE'), h('span', { class: 'meta' }, time, reply(page.songs.nameOf(pubkey), () => this.greet(pubkey))))));
		const { songs, of } = item;
		const song = songs.at(-1);
		return h('div', { class: 'line-of', 'data-songs': songs.map((s) => s.key).join(' ') }, pic, h('div', {}, h('p', { class: 'by' }, who, h('span', {}, of ? 'remixed ' : songs.length > 1 ? `put out ${many(songs.length, 'song')}` : 'put out a song', of ? link(page, { song: of.key }, { class: 'title' }, of.title) : null), h('span', { class: 'meta' }, time, reply(song.title, () => this.answer(song)))), this.little(song)));
	}

	little(song) {
		const { page } = this;
		return h('div', { class: 'little', 'data-key': song.key }, h('button', { class: 'face', 'aria-label': `play ${song.title}`, onclick: () => page.press(song) }, cover(song, 44), h('span', { class: 'glyph' }, iconEl('play'))), h('div', {}, link(page, { song: song.key }, { class: 'title' }, song.title), person(page, song.pubkey, song)));
	}

	// Off one's own, or, for editors, off everyone's page.
	async takeAway(message, own) {
		const { net } = this.page;
		const no = () => toast('no answer from the network — try again');
		if (own) return net.untell(message).catch(no);
		const box = modal([h('h2', {}, this.page.songs.nameOf(message.pubkey, message)), h('p', {}, message.text), h('div', { class: 'actions' }, button(null, 'hide the message', () => (box.close(), net.list(HIDDEN, 'e', message.id).catch(no))), button(null, 'hide the person', () => (box.close(), net.list(HIDDEN, 'p', message.pubkey).catch(no))))]);
	}

	// What was said, with those it names as links to them.
	words({ text, to }) {
		const { page } = this;
		const out = [];
		for (let rest = text; rest; ) {
			const next = to.map((t) => ({ ...t, i: rest.indexOf(`@${t.name}`) })).filter((t) => t.i >= 0).sort((a, b) => a.i - b.i || b.name.length - a.name.length)[0];
			if (!next) return [...out, rest];
			out.push(rest.slice(0, next.i), link(page, { by: next.pubkey }, { class: 'at' }, `@${page.songs.nameOf(next.pubkey)}`));
			rest = rest.slice(next.i + next.name.length + 1);
		}
		return out;
	}

	// The names that go on from what stands after the @.
	suggest() {
		const { songs, me } = this.page;
		const at = /(?:^|\s)@([^@]{0,38})$/.exec(this.input.value.slice(0, this.input.selectionStart));
		const begun = at?.[1].toLowerCase();
		const list = at ? songs.people().filter((who) => who !== me.pubkey && !me.muted.has(who)).map((who) => ({ who, name: songs.nameOf(who) })).filter(({ name }) => name.toLowerCase().startsWith(begun)).slice(0, NAMES_SHOWN) : [];
		this.names.hidden = !list.length;
		this.names.replaceChildren(...list.map(({ who, name }, i) => h('button', { type: 'button', class: i ? '' : 'on', onpointerdown: (e) => e.preventDefault(), onclick: () => this.name(who, name, begun.length) }, face(this.page, who, 22), h('span', {}, name))));
	}

	// Puts a name where it was begun.
	name(who, name, begun) {
		const { input } = this;
		const end = input.selectionStart;
		const before = `${input.value.slice(0, end - begun)}${name} `;
		const text = before + input.value.slice(end).trimStart();
		if (text.length > MESSAGE_LENGTH) return;
		this.named.set(name, who);
		input.value = text;
		input.setSelectionRange(before.length, before.length);
		this.names.hidden = true;
		input.focus();
	}

	key(event) {
		const { names } = this;
		const on = names.querySelector('.on');
		const done = () => (event.preventDefault(), event.stopPropagation());
		if (!names.hidden && on) {
			const to = { ArrowDown: on.nextElementSibling || names.firstChild, ArrowUp: on.previousElementSibling || names.lastChild }[event.key];
			if (to) return done(), on.classList.remove('on'), to.classList.add('on');
			if (event.key === 'Enter' || event.key === 'Tab') return done(), on.click();
			if (event.key === 'Escape') return done(), void (names.hidden = true);
		}
		if (event.key === 'Escape' && this.re) return done(), this.answer(null);
	}

	// Who a text calls by name: those picked, and who was written out in full.
	calledIn(text) {
		const { songs, me } = this.page;
		if (!text.includes('@')) return [];
		const all = new Map(songs.people().filter((who) => who !== me.pubkey).reverse().map((who) => [songs.nameOf(who), who]));
		for (const [name, who] of this.named) all.set(name, who);
		const out = [];
		for (const [name, pubkey] of [...all].sort(([a], [b]) => b.length - a.length)) {
			const i = text.indexOf(`@${name}`);
			if (i < 0 || /[\p{L}\p{N}]/u.test(text[i + name.length + 1] || '')) continue;
			out.push({ pubkey, name });
			// A shorter name within this one is not meant.
			text = text.replaceAll(`@${name}`, ' ');
		}
		return out;
	}

	// Opens the chat where something was said.
	show(id) {
		this.reach = id;
		if (!this.open) this.toggle(true);
		else this.update();
		requestAnimationFrame(() => this.find(id) || toast('it is not here any more'));
	}

	// What a message answers, which leads to it.
	quote(re) {
		const { songs, me } = this.page;
		return h('button', { class: `quote ${re.pubkey === me.pubkey ? 'to-me' : ''}`, onclick: () => this.find(re) || this.page.go({ song: re.key }) }, ...this.gist(re, songs));
	}

	gist(message, songs = this.page.songs) {
		return [h('b', {}, songs.nameOf(message.pubkey, message)), h('span', {}, message.text || message.title || songs.byAddress.get(message.quoted)?.title || 'a song')];
	}

	// A message, by its id or whole, or a song.
	find(what) {
		const id = what.id || what;
		const where = what.key ? `[data-songs~="${what.key}"]` : `[data-id="${id}"]`;
		if (!what.key && !this.lines.querySelector(where)) {
			this.reach = id;
			this.update();
		}
		const el = this.lines.querySelector(where);
		if (!el) return false;
		el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
		el.animate([{ background: '#26262c' }, { background: '#26262c', offset: 0.5 }, {}], 1600);
		return true;
	}

	// Whoever has no account yet makes one, and then goes on.
	known(then) {
		const { page } = this;
		if (page.me.name || page.songs.ownName(page.me.pubkey)) return true;
		openAccount(page, () => (page.update(), then()));
		return false;
	}

	// Begins with someone's name.
	greet(pubkey) {
		if (!this.known(() => this.greet(pubkey))) return;
		const name = this.page.songs.nameOf(pubkey);
		this.named.set(name, pubkey);
		this.input.value = `@${name} ${this.input.value}`.slice(0, MESSAGE_LENGTH);
		this.input.focus();
	}

	// What is said next answers this message or song, or nothing.
	answer(message) {
		if (message && !this.known(() => this.answer(message))) return;
		this.re = message;
		this.reChip.hidden = !message;
		this.reChip.replaceChildren(...(message ? [icon('reply'), h('span', { class: 'gist' }, ...this.gist(message)), h('button', { type: 'button', 'aria-label': 'no reply', onclick: () => this.answer(null) }, iconEl('close'))] : []));
		if (message) this.input.focus();
	}

	// A song to go along with what is said.
	attach(song) {
		this.song = song;
		this.chip.hidden = !song;
		this.chip.replaceChildren(...(song ? [icon('note'), h('span', { class: 'title' }, song.title), h('button', { type: 'button', 'aria-label': 'take it off', onclick: () => this.attach(null) }, iconEl('close'))] : []));
		if (song && !this.open) this.toggle(true);
		if (song) this.input.focus();
	}

	async send() {
		const { page, song, re } = this;
		const text = this.input.value.trim();
		if (!text && !song) return this.input.focus();
		const here = /(?:[?&]song=|\/s\/)([a-z0-9]{4,24}-[0-9a-f]{8})/.exec(text);
		const linked = here && page.songs.get(here[1]);
		if (linked && !song) {
			this.input.value = text.replace(/\S*(?:[?&]song=|\/s\/)\S*/, '').trim();
			return this.attach(linked);
		}
		if (hasLink(text)) return toast('only links to songs here');
		if (Date.now() - (this.sent || 0) < 1500) return;
		this.sent = Date.now();
		this.input.value = '';
		this.names.hidden = true;
		this.attach(null);
		this.answer(null);
		try {
			await page.net.tell({ text, song, re, to: this.calledIn(text) });
			this.named.clear();
			this.down();
		} catch (error) {
			console.warn('chat', error);
			this.input.value = text;
			if (song) this.attach(song);
			if (re) this.answer(re);
			toast('no answer from the network — try again');
		}
		this.input.focus();
	}

	look(at) {
		if (at > (this.saved.seen || 0)) remember((this.saved = { ...this.saved, seen: at }));
	}

	down() {
		this.lines.scrollTop = this.lines.scrollHeight;
	}

	times() {
		for (const el of this.lines.querySelectorAll('time')) el.textContent = since(Number(el.dataset.at));
	}
}
