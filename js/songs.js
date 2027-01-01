// What is known: songs, who made them, what was made from what, and what people like. It
// is put together from events that arrive in any order and more than once, here in the
// page and in the script that keeps a copy of everything (tools/collect.mjs).

import { tagOf, tagsOf, addressOf } from './nostr/event.js';

export const KIND = { name: 0, gone: 5, like: 7, message: 9, report: 1984, list: 30004, song: 30078 };
export const TITLE_LENGTH = 60;
export const NAME_LENGTH = 30;
export const ABOUT_LENGTH = 160;
export const MESSAGE_LENGTH = 280;
export const PICKS = 'seeker-space-picks';
export const HIDDEN = 'seeker-space-hidden';
export const PROFILE = 'seeker-space-profile';
// On the list of what is hidden, this stands for the chat.
export const CHAT = 'chat';

const PAYLOAD = /^[gz][A-Za-z0-9_.-]{5,20000}$/;
const KEY = /^[a-z0-9]{4,24}-[0-9a-f]{8}$/;
// A picture, as SEEKER ART writes it.
const ART = /^a\d{1,3}\.[A-Za-z0-9_.-]{1,400}$/;
// A clock may be a little wrong, and no more.
const AHEAD = 600;

// One line of plain text, of a length that fits.
export function clean(text, length) {
	return [...String(text ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, length).join('').trim();
}

// Letters that look like others, and digits that do.
const ALIKE = Object.fromEntries([...'0o 1i li аa еe оo рp сc уy хx іi јj ѕs кk мm тt вb нh αa εe οo ρp υu ιi κk νv τt'.split(' ')].map((p) => [...p]));

// What a name is known by: names that look the same are the same name. Empty where there is
// nothing to hold on to.
const looks = new Map();
export function lookOf(name) {
	if (looks.has(name)) return looks.get(name);
	const look = [...String(name || '').normalize('NFKD').replace(/[\u0300-\u036f\ufe00-\ufe0f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '')].map((c) => ALIKE[c] || c).join('');
	if (looks.size > 5000) looks.clear();
	looks.set(name, look);
	return look;
}

// A name somebody gave up stays theirs for this long, so that nobody is taken for them.
const GIVEN_UP_S = 30 * 86400;
const NOBODY = new Set(['', 'someone', 'you', 'nobody', 'anonymous'].map(lookOf));

export const isKey = (key) => KEY.test(key || '');
export const isArt = (code) => ART.test(code || '');

// A song's name in addresses: its own mark and the beginning of its maker's key.
export const keyOf = (mark, pubkey) => `${mark}-${pubkey.slice(0, 8)}`;

export function newMark() {
	return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
}

// The draft of a song to sign.
export function songDraft({ topic, mark = newMark(), payload, title, name, art = null, from = null, first = null, link }) {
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
			...(art ? [['art', art]] : []),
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
	const art = tagOf(event, 'art');
	return {
		key,
		address: addressOf(event),
		pubkey: event.pubkey,
		title,
		name: clean(tagOf(event, 'name'), NAME_LENGTH),
		payload,
		art: isArt(art) ? art : null,
		from: isKey(from) && from !== key ? from : null,
		// When it was first put here: never later than what says so.
		at: Number.isInteger(first) && first > 1.7e9 && first <= event.created_at ? first : event.created_at,
		event,
	};
}

// A link somebody may put on their page: to the web, and not too long.
export function cleanLink(text) {
	let clear = String(text ?? '').trim();
	if (!clear || clear.length > 200) return '';
	if (!/^[a-z][a-z0-9+.-]*:/i.test(clear)) clear = `https://${clear.replace(/^\/+/, '')}`;
	try {
		const url = new URL(clear);
		return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.port ? url.href : '';
	} catch {
		return '';
	}
}

export function profileDraft({ topic, name, about, link, face, banner, pin }) {
	const tags = { name: clean(name, NAME_LENGTH), about: clean(about, ABOUT_LENGTH), link: cleanLink(link), face, banner, pin };
	return { kind: KIND.song, content: '', tags: [['d', PROFILE], ['t', `${topic}-profile`], ...Object.entries(tags).filter(([, value]) => value)] };
}

// What someone says of themselves, or null.
export function profileOf(event, topic) {
	if (event.kind !== KIND.song || tagOf(event, 'd') !== PROFILE || !tagsOf(event, 't').includes(`${topic}-profile`)) return null;
	const art = (name) => (isArt(tagOf(event, name)) ? tagOf(event, name) : null);
	const pin = tagOf(event, 'pin');
	return {
		name: clean(tagOf(event, 'name'), NAME_LENGTH),
		about: clean(tagOf(event, 'about'), ABOUT_LENGTH),
		link: cleanLink(tagOf(event, 'link')),
		face: art('face'),
		banner: art('banner'),
		pin: isKey(pin) ? pin : null,
		at: event.created_at,
		event,
	};
}

// Something said in the chat. Links stay out of it, except to a song here, which goes along
// as a song.
export function messageDraft({ topic, text, name, song = null, link = '' }) {
	return {
		kind: KIND.message,
		content: [clean(text, MESSAGE_LENGTH), song && link].filter(Boolean).join('\n'),
		tags: [['t', topic], ...(name ? [['name', clean(name, NAME_LENGTH)]] : []), ...(song ? [['q', song.address]] : [])],
	};
}

const LINKS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi;
export const hasLink = (text) => String(text).search(LINKS) >= 0;

export function messageOf(event, topic) {
	if (event.kind !== KIND.message || !tagsOf(event, 't').includes(topic) || event.content.length > 2000) return null;
	const quoted = tagOf(event, 'q');
	const text = clean(event.content.replace(LINKS, ' '), MESSAGE_LENGTH);
	if (!text && !quoted) return null;
	return { id: event.id, pubkey: event.pubkey, text, name: clean(tagOf(event, 'name'), NAME_LENGTH), quoted: quoted?.startsWith(`${KIND.song}:`) ? quoted : null, at: event.created_at };
}

// Nobody is heard more often than this in a minute, and no more is kept than this.
const PER_MINUTE = 8;
const MESSAGES_KEPT = 300;
const PROFILES_KEPT = 5000;

export class Songs {
	constructor({ topic, editors = [], reserved = [], given = {} }) {
		this.topic = topic;
		// Names that are not for whoever comes first: how each looks → who has it.
		this.given = new Map([...reserved.map((name) => [lookOf(name), editors[0] || null]), ...Object.entries(given).map(([name, who]) => [lookOf(name), who])]);
		// How a name looks → who it belongs to, and since when they no longer use it.
		this.held = new Map();
		this.editors = new Set(editors);
		this.songs = new Map();
		this.byAddress = new Map();
		this.names = new Map();
		this.profiles = new Map();
		this.messages = new Map();
		// address → (who → the event that says so)
		this.likes = new Map();
		this.gone = new Map();
		this.lists = new Map();
		this.reports = new Map();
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
			event.kind === KIND.song ? this.takeProfile(event) || this.takeSong(event)
			: event.kind === KIND.message ? this.takeMessage(event)
			: event.kind === KIND.like ? this.takeLike(tagsOf(event, 'a').at(-1), event.pubkey, event.id)
			: event.kind === KIND.gone ? this.takeGone(event)
			: event.kind === KIND.name ? this.takeName(event)
			: event.kind === KIND.list ? this.takeList(event)
			: event.kind === KIND.report ? this.takeReport(event)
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

	takeProfile(event) {
		const profile = profileOf(event, this.topic);
		if (!profile || this.profiles.get(event.pubkey)?.at >= profile.at) return false;
		this.profiles.set(event.pubkey, profile);
		return true;
	}

	takeMessage(event) {
		const message = messageOf(event, this.topic);
		if (!message || this.messages.has(event.id) || this.gone.has(event.id)) return false;
		this.messages.set(event.id, message);
		if (this.messages.size > MESSAGES_KEPT * 1.5) for (const { id } of [...this.messages.values()].sort((a, b) => a.at - b.at).slice(0, this.messages.size - MESSAGES_KEPT)) this.messages.delete(id);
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
			const message = this.messages.get(id);
			if (message && message.pubkey === event.pubkey) {
				this.messages.delete(id);
				this.gone.set(id, event.created_at);
				news = true;
			}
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

	// A report is about a song or, without one, about a person.
	takeReport(event) {
		const person = event.tags.find((t) => t[0] === 'p');
		const song = event.tags.find((t) => t[0] === 'a');
		if (!/^[0-9a-f]{64}$/.test(person?.[1] || '') || !tagsOf(event, 't').includes(this.topic) || this.reports.has(event.id)) return false;
		this.reports.set(event.id, { about: song?.[1] || person[1], pubkey: person[1], who: event.pubkey, type: clean(song?.[2] || person[2] || 'other', 20), at: event.created_at });
		return true;
	}

	// What was reported and is not hidden: [{ about, pubkey, by, types, at }]. `looked` says
	// what an editor found to be fine, and when.
	reported(looked = {}) {
		const hidden = this.listed(HIDDEN);
		const all = new Map();
		for (const { about, pubkey, who, type, at } of this.reports.values()) {
			if (hidden.has(about) || hidden.has(pubkey) || this.editors.has(pubkey) || at <= (looked[about] || 0) || (about.includes(':') && !this.byAddress.has(about))) continue;
			if (!all.has(about)) all.set(about, { about, pubkey, by: new Set(), types: new Set(), at: 0 });
			const r = all.get(about);
			r.by.add(who);
			r.types.add(type);
			r.at = Math.max(r.at, at);
		}
		return [...all.values()].sort((a, b) => b.by.size - a.by.size || b.at - a.at);
	}

	// --- Asking ------------------------------------------------------------------------

	// What someone calls themselves.
	ownName(pubkey, song = null) {
		return this.profiles.get(pubkey)?.name || this.names.get(pubkey)?.name || song?.name || this.by(pubkey)[0]?.name || '';
	}

	// The same, with a mark where the name is somebody else's.
	nameOf(pubkey, song = null) {
		const name = this.ownName(pubkey, song);
		const holder = name && this.holderOf(name);
		return !name ? 'someone' : holder && holder !== pubkey ? `${name} ·${pubkey.slice(0, 4)}` : name;
	}

	// Who a name belongs to, or null.
	holderOf(name) {
		const look = lookOf(name);
		if (this.given.has(look)) return this.given.get(look);
		return this.held.get(look)?.who || null;
	}

	// Whether someone may take a name. Those who took it a moment ago are asked as well.
	isFree(name, pubkey) {
		const look = lookOf(name);
		if (NOBODY.has(look)) return true;
		const holder = this.holderOf(name);
		if (holder) return holder === pubkey;
		for (const [who, name] of this.callThemselves()) if (who !== pubkey && lookOf(name) === look) return false;
		return true;
	}

	// Everyone here, with the name they use.
	callThemselves() {
		const out = new Map();
		for (const s of [...this.songs.values()].sort((a, b) => b.at - a.at)) if (!out.get(s.pubkey)) out.set(s.pubkey, this.profiles.get(s.pubkey)?.name || this.names.get(s.pubkey)?.name || s.name);
		for (const [who, { name }] of this.profiles) if (name) out.set(who, name);
		return out;
	}

	// Gives names out, first come, first served. Only the script that keeps the copy does
	// this: what an event says of its own time proves nothing, so what counts is who was
	// there when it looked. A name without a song is kept for a while only.
	settleNames(now = Math.floor(Date.now() / 1000)) {
		const hidden = this.listed(HIDDEN);
		const first = new Map();
		for (const s of this.songs.values()) first.set(s.pubkey, Math.min(first.get(s.pubkey) ?? Infinity, s.event.created_at));
		const names = this.callThemselves();
		const uses = (who, look) => !hidden.has(who) && lookOf(names.get(who)) === look && (first.has(who) || (this.profiles.get(who)?.at || 0) > now - GIVEN_UP_S);
		const held = new Map();
		const given = new Map();
		for (const [look, { who, left }] of this.held) {
			if (this.given.has(look) || hidden.has(who)) continue;
			if (uses(who, look)) held.set(look, { who, left: 0 });
			else if (now - (left || now) < GIVEN_UP_S && (left || now) >= (given.get(who)?.left || 0)) given.set(who, { look, left: left || now });
		}
		// One each of those, the last one.
		for (const [who, { look, left }] of given) held.set(look, { who, left });
		const since = (who) => this.profiles.get(who)?.name ? this.profiles.get(who).at : (first.get(who) ?? Infinity);
		for (const who of [...names.keys()].sort((a, b) => since(a) - since(b) || (a < b ? -1 : 1))) {
			const look = lookOf(names.get(who));
			if (!NOBODY.has(look) && !this.given.has(look) && !held.has(look) && uses(who, look)) held.set(look, { who, left: 0 });
		}
		this.held = held;
	}

	// Addresses, people, and messages on the editors' lists, in their order.
	listed(which) {
		const out = new Set();
		for (const pubkey of this.editors) for (const address of this.lists.get(`${which} ${pubkey}`)?.tags.filter((t) => t[0] === 'a' || t[0] === 'p' || t[0] === 'e' || (t[0] === 'x' && t[1] === CHAT)).map((t) => t[1]) || []) out.add(address);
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

	// What was said, oldest first. `muted` are people this listener does not want to hear.
	said(muted = new Set()) {
		const hidden = this.listed(HIDDEN);
		const lately = new Map();
		return [...this.messages.values()]
			.filter((m) => !hidden.has(m.id) && !hidden.has(m.pubkey) && !muted.has(m.pubkey))
			.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
			.filter((m) => {
				const times = (lately.get(m.pubkey) || []).filter((at) => at > m.at - 60);
				if (times.length >= PER_MINUTE) return false;
				lately.set(m.pubkey, [...times, m.at]);
				return true;
			})
			.slice(-MESSAGES_KEPT);
	}

	// Everything as the kept copy has it. What was said in the chat is not kept.
	pack() {
		const lists = [...this.lists.values()];
		const people = new Set([...this.songs.values()].map((s) => s.pubkey));
		return {
			songs: [...this.songs.values()].sort((a, b) => b.at - a.at).map((s) => s.event),
			lists,
			profiles: [...this.profiles.values()].map((p) => p.event).sort((a, b) => b.created_at - a.created_at).slice(0, PROFILES_KEPT),
			names: Object.fromEntries([...this.names].filter(([who]) => people.has(who)).sort().map(([who, { name, at }]) => [who, [name, at]])),
			likes: Object.fromEntries([...this.likes].filter(([a, all]) => all.size && this.byAddress.has(a)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([a, all]) => [a, Object.fromEntries([...all].sort())])),
			gone: Object.fromEntries([...this.gone].filter(([a]) => a.includes(':')).sort()),
			held: Object.fromEntries([...this.held].sort(([a], [b]) => (a < b ? -1 : 1)).map(([look, { who, left }]) => [look, left ? [who, left] : [who]])),
		};
	}

	unpack({ songs = [], lists = [], profiles = [], names = {}, likes = {}, gone = {}, held = {} }) {
		for (const [look, [who, left = 0]] of Object.entries(held)) this.held.set(look, { who, left });
		for (const [a, at] of Object.entries(gone)) this.gone.set(a, Math.max(at, this.gone.get(a) || 0));
		for (const event of [...songs, ...lists, ...profiles]) this.take(event);
		for (const [who, [name, at]] of Object.entries(names)) if ((this.names.get(who)?.at || 0) < at) this.names.set(who, { name, at });
		for (const [a, all] of Object.entries(likes)) for (const [who, id] of Object.entries(all)) this.takeLike(a, who, id);
		this.changed();
	}
}
