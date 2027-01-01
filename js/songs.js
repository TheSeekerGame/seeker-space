// What is known: songs, who made them, what was made from what, and what people like. It
// is put together from events that arrive in any order and more than once, here in the
// page and in the script that keeps a copy of everything (tools/collect.mjs).

import { tagOf, tagsOf, addressOf } from './nostr/event.js';

export const KIND = { profile: 0, gone: 5, like: 7, list: 30004, song: 30078 };
export const TITLE_LENGTH = 60;
export const NAME_LENGTH = 30;
export const PICKS = 'playfield-picks';
export const HIDDEN = 'playfield-hidden';

const PAYLOAD = /^[gz][A-Za-z0-9_.-]{5,20000}$/;
const KEY = /^[a-z0-9]{4,24}-[0-9a-f]{8}$/;
// A clock may be a little wrong, and no more.
const AHEAD = 600;

// One line of plain text, of a length that fits.
export function clean(text, length) {
	return [...String(text ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, length).join('').trim();
}

export const isKey = (key) => KEY.test(key || '');

// A song's name in addresses: its own mark and the beginning of its maker's key.
export const keyOf = (mark, pubkey) => `${mark}-${pubkey.slice(0, 8)}`;

export function newMark() {
	return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
}

// The draft of a song to sign.
export function songDraft({ topic, mark = newMark(), payload, title, name, from = null, first = null, link }) {
	const now = Math.floor(Date.now() / 1000);
	return {
		kind: KIND.song,
		created_at: now,
		content: '',
		tags: [
			['d', mark],
			['t', topic],
			['title', clean(title, TITLE_LENGTH)],
			['name', clean(name, NAME_LENGTH)],
			['song', payload],
			['published_at', String(first || now)],
			...(from ? [['from', from.key], ['p', from.pubkey]] : []),
			['license', 'CC-BY-4.0'],
			...(link ? [['r', link]] : []),
			['alt', `A song: ${clean(title, TITLE_LENGTH)}${link ? ` ${link}` : ''}`],
		],
	};
}

// The song in an event, or null where there is none.
export function songOf(event, topic) {
	if (event.kind !== KIND.song || !tagsOf(event, 't').includes(topic)) return null;
	const mark = tagOf(event, 'd');
	const payload = tagOf(event, 'song');
	const title = clean(tagOf(event, 'title'), TITLE_LENGTH);
	const key = keyOf(mark || '', event.pubkey);
	if (!KEY.test(key) || !PAYLOAD.test(payload || '') || !title) return null;
	const first = Number(tagOf(event, 'published_at'));
	const from = tagOf(event, 'from');
	return {
		key,
		address: addressOf(event),
		pubkey: event.pubkey,
		title,
		name: clean(tagOf(event, 'name'), NAME_LENGTH),
		payload,
		from: isKey(from) && from !== key ? from : null,
		// When it was first put here: never later than what says so.
		at: Number.isInteger(first) && first > 1.7e9 && first <= event.created_at ? first : event.created_at,
		event,
	};
}

export class Songs {
	constructor({ topic, editors = [] }) {
		this.topic = topic;
		this.editors = new Set(editors);
		this.songs = new Map();
		this.byAddress = new Map();
		this.names = new Map();
		// address → (who → the event that says so)
		this.likes = new Map();
		this.gone = new Map();
		this.lists = new Map();
		this.listeners = new Set();
	}

	subscribe(fn) {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	// Many changes at once are told once.
	changed() {
		if (this.telling) return;
		this.telling = true;
		queueMicrotask(() => {
			this.telling = false;
			for (const fn of this.listeners) fn(this);
		});
	}

	// Takes in an event whose signature is known to be true. Whether it told anything new.
	take(event) {
		if (event.created_at > Date.now() / 1000 + AHEAD) return false;
		const news =
			event.kind === KIND.song ? this.takeSong(event)
			: event.kind === KIND.like ? this.takeLike(tagsOf(event, 'a').at(-1), event.pubkey, event.id)
			: event.kind === KIND.gone ? this.takeGone(event)
			: event.kind === KIND.profile ? this.takeName(event)
			: event.kind === KIND.list ? this.takeList(event)
			: false;
		if (news) this.changed();
		return news;
	}

	takeSong(event) {
		const song = songOf(event, this.topic);
		if (!song || (this.gone.get(song.address) || 0) >= event.created_at) return false;
		const have = this.songs.get(song.key);
		if (have) {
			if (have.address !== song.address) return false;
			if (have.event.created_at > event.created_at || have.event.id === event.id) return false;
		}
		this.songs.set(song.key, song);
		this.byAddress.set(song.address, song);
		return true;
	}

	takeLike(address, who, id) {
		if (!address?.startsWith(`${KIND.song}:`) || this.gone.has(id)) return false;
		if (!this.likes.has(address)) this.likes.set(address, new Map());
		const all = this.likes.get(address);
		if (all.has(who)) return false;
		all.set(who, id);
		return true;
	}

	// Whoever said something may take it back.
	takeGone(event) {
		let news = false;
		for (const address of tagsOf(event, 'a')) {
			if (address.split(':')[1] !== event.pubkey || (this.gone.get(address) || 0) >= event.created_at) continue;
			this.gone.set(address, event.created_at);
			const song = this.byAddress.get(address);
			if (!song || song.event.created_at > event.created_at) continue;
			this.songs.delete(song.key);
			this.byAddress.delete(address);
			news = true;
		}
		for (const id of tagsOf(event, 'e')) {
			for (const all of this.likes.values()) {
				if (all.get(event.pubkey) !== id) continue;
				all.delete(event.pubkey);
				this.gone.set(id, event.created_at);
				news = true;
			}
		}
		return news;
	}

	takeName(event) {
		const have = this.names.get(event.pubkey);
		if (have && have.at >= event.created_at) return false;
		let name = '';
		try {
			const about = JSON.parse(event.content);
			name = clean(about.display_name || about.name, NAME_LENGTH);
		} catch {
			return false;
		}
		if (!name) return false;
		this.names.set(event.pubkey, { name, at: event.created_at });
		return true;
	}

	takeList(event) {
		const which = tagOf(event, 'd');
		if (!this.editors.has(event.pubkey) || (which !== PICKS && which !== HIDDEN)) return false;
		const id = `${which} ${event.pubkey}`;
		const have = this.lists.get(id);
		if (have && have.created_at >= event.created_at) return false;
		this.lists.set(id, event);
		return true;
	}

	// --- Asking ------------------------------------------------------------------------

	nameOf(pubkey, song = null) {
		return this.names.get(pubkey)?.name || song?.name || this.by(pubkey)[0]?.name || 'someone';
	}

	// Addresses on the editors' lists, in their order.
	listed(which) {
		const out = new Set();
		for (const pubkey of this.editors) for (const address of this.lists.get(`${which} ${pubkey}`)?.tags.filter((t) => t[0] === 'a' || t[0] === 'p').map((t) => t[1]) || []) out.add(address);
		return out;
	}

	get shown() {
		const hidden = this.listed(HIDDEN);
		return [...this.songs.values()].filter((s) => !hidden.has(s.address) && !hidden.has(s.pubkey));
	}

	get(key) {
		return this.songs.get(key) || null;
	}

	picks() {
		const hidden = this.listed(HIDDEN);
		return [...this.listed(PICKS)].map((a) => this.byAddress.get(a)).filter((s) => s && !hidden.has(s.address) && !hidden.has(s.pubkey));
	}

	newest() {
		return this.shown.sort((a, b) => b.at - a.at);
	}

	// The newest song of everyone, with how many more there are: nobody fills the page.
	fresh() {
		const all = new Map();
		for (const song of this.newest()) {
			const have = all.get(song.pubkey);
			if (have) have.more++;
			else all.set(song.pubkey, { song, more: 0 });
		}
		return [...all.values()];
	}

	by(pubkey) {
		return [...this.songs.values()].filter((s) => s.pubkey === pubkey).sort((a, b) => b.at - a.at);
	}

	remixesOf(key) {
		return this.shown.filter((s) => s.from === key).sort((a, b) => b.at - a.at);
	}

	// What a song was made from, and that from, back to the first.
	rootsOf(song) {
		const out = [];
		for (let s = this.get(song.from); s && !out.includes(s) && s !== song; s = this.get(s.from)) out.push(s);
		return out;
	}

	likesOf(song) {
		return this.likes.get(song.address)?.size || 0;
	}

	likedBy(song, pubkey) {
		return this.likes.get(song.address)?.get(pubkey) || null;
	}

	// What others did with someone's songs, newest first.
	newsFor(pubkey) {
		const mine = this.by(pubkey);
		const keys = new Map(mine.map((s) => [s.key, s]));
		return this.newest().filter((s) => s.pubkey !== pubkey && keys.has(s.from)).map((s) => ({ song: s, of: keys.get(s.from), at: s.at }));
	}

	// Everything as the kept copy has it.
	pack() {
		const lists = [...this.lists.values()];
		const people = new Set([...this.songs.values()].map((s) => s.pubkey));
		return {
			songs: [...this.songs.values()].sort((a, b) => b.at - a.at).map((s) => s.event),
			lists,
			names: Object.fromEntries([...this.names].filter(([who]) => people.has(who)).sort().map(([who, { name, at }]) => [who, [name, at]])),
			likes: Object.fromEntries([...this.likes].filter(([a, all]) => all.size && this.byAddress.has(a)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([a, all]) => [a, Object.fromEntries([...all].sort())])),
			gone: Object.fromEntries([...this.gone].filter(([a]) => a.includes(':')).sort()),
		};
	}

	unpack({ songs = [], lists = [], names = {}, likes = {}, gone = {} }) {
		for (const [a, at] of Object.entries(gone)) this.gone.set(a, Math.max(at, this.gone.get(a) || 0));
		for (const event of [...songs, ...lists]) this.take(event);
		for (const [who, [name, at]] of Object.entries(names)) if ((this.names.get(who)?.at || 0) < at) this.names.set(who, { name, at });
		for (const [a, all] of Object.entries(likes)) for (const [who, id] of Object.entries(all)) this.takeLike(a, who, id);
		this.changed();
	}
}
