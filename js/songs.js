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
// as a song. `re` is the message or the song it answers, `to` are those it names: [{ pubkey, name }], with
// the name as it is written after an @.
export function messageDraft({ topic, text, name, song = null, link = '', re = null, to = [] }) {
	return {
		kind: KIND.message,
		content: [clean(text, MESSAGE_LENGTH), song && link].filter(Boolean).join('\n'),
		tags: [['t', topic], ...(name ? [['name', clean(name, NAME_LENGTH)]] : []), ...(song ? [['q', song.address]] : []), ...(!re ? [] : re.address ? [['a', re.address, '', 'reply']] : [['q', re.id, '', re.pubkey]]), ...to.slice(0, NAMED_MOST).map(({ pubkey, name: as }) => ['p', pubkey, '', as])],
	};
}

const isHex = (x) => /^[0-9a-f]{64}$/.test(x);
// Nobody calls more people than this at once.
const NAMED_MOST = 5;

const LINKS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi;
export const hasLink = (text) => String(text).search(LINKS) >= 0;

export function messageOf(event, topic) {
	if (event.kind !== KIND.message || !tagsOf(event, 't').includes(topic) || event.content.length > 2000) return null;
	const quotes = tagsOf(event, 'q');
	const quoted = quotes.find((q) => q.startsWith(`${KIND.song}:`)) || null;
	const re = quotes.find((q) => isHex(q)) || null;
	const reSong = event.tags.find(([t, a, , how]) => t === 'a' && how === 'reply' && a.startsWith(`${KIND.song}:`))?.[1] || null;
	const text = clean(event.content.replace(LINKS, ' '), MESSAGE_LENGTH);
	// Nobody is named who cannot be seen to be.
	const to = event.tags.filter(([t, who, , as]) => t === 'p' && isHex(who) && as && as === clean(as, NAME_LENGTH + 8)).slice(0, NAMED_MOST).map(([, pubkey, , as]) => ({ pubkey, name: as })).filter(({ name: as }) => text.includes(`@${as}`));
	if (!text && !quoted) return null;
	return { id: event.id, pubkey: event.pubkey, text, name: clean(tagOf(event, 'name'), NAME_LENGTH), quoted, re, reSong, to, at: event.created_at };
}

// Nobody is heard more often than this in a minute, and no more is kept than this.
const PER_MINUTE = 8;
const MESSAGES_KEPT = 300;
const PROFILES_KEPT = 5000;
// More songs than this in a row by one person, liked by nobody, are told of as so many more.
const IN_A_ROW = 6;
// What makes a song trend: after how long a like is worth half, and a new song nothing more.
const LIKE_HALF_S = 3 * 86400;
const NEW_S = 3 * 86400;
const NEW_WORTH = 0.75;
const REMIX_WORTH = 1.5;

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
		// address → (who → the event that says so, and when)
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
			: event.kind === KIND.like ? this.takeLike(tagsOf(event, 'a').at(-1), event.pubkey, event.id, event.created_at)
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

	takeLike(address, who, id, at = 0) {
		if (!address?.startsWith(`${KIND.song}:`) || this.gone.has(id)) return false;
		if (!this.likes.has(address)) this.likes.set(address, new Map());
		const all = this.likes.get(address);
		const have = all.get(who);
		if (have && (have.id !== id || have.at >= at)) return false;
		all.set(who, { id, at });
		return true;
	}

	// Puts back what was there before a like, or a like taken back, that nobody took in.
	putLike(song, who, was) {
		const all = this.likes.get(song.address);
		if (was) this.gone.delete(was.id);
		if (was) all?.set(who, was);
		else all?.delete(who);
		this.changed();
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
				if (all.get(event.pubkey)?.id !== id) continue;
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

	// The same, with the beginning of their key where the name is somebody else's.
	nameOf(pubkey, song = null) {
		const name = this.ownName(pubkey, song);
		return !name ? 'someone' : this.isFree(name, pubkey) ? name : this.marked(name, pubkey);
	}

	marked(name, pubkey) {
		return `${name} ·${pubkey.slice(0, 4)}`;
	}

	// Who a name belongs to, or null.
	holderOf(name) {
		const look = lookOf(name);
		return this.given.has(look) ? this.given.get(look) : this.held.get(look)?.who || null;
	}

	// Whether someone can have a name as it is. Anyone may use any name; only supporters have
	// theirs for themselves.
	isFree(name, pubkey) {
		const holder = this.holderOf(name);
		return !holder || holder === pubkey;
	}

	holdNames(held = {}) {
		this.held = new Map(Object.entries(held).map(([look, [who, left = 0]]) => [look, { who, left }]));
	}

	// Gives supporters the names they use: who had one before, then who supported first. Only
	// the script that keeps the copy does this. `supporters` is data/supporters.json.
	settleNames(supporters = {}, now = Math.floor(Date.now() / 1000)) {
		const hidden = this.listed(HIDDEN);
		const may = (who) => supporters[who] && !hidden.has(who);
		const held = new Map();
		const given = new Map();
		for (const [look, { who, left }] of this.held) {
			if (this.given.has(look) || !may(who)) continue;
			if (lookOf(this.ownName(who)) === look) held.set(look, { who, left: 0 });
			else if (now - (left || now) < GIVEN_UP_S && (left || now) >= (given.get(who)?.left || 0)) given.set(who, { look, left: left || now });
		}
		// Of what somebody no longer uses, the last one is kept for a while.
		for (const [who, { look, left }] of given) held.set(look, { who, left });
		for (const who of Object.keys(supporters).filter(may).sort((a, b) => supporters[a].n - supporters[b].n)) {
			const look = lookOf(this.ownName(who));
			if (!NOBODY.has(look) && !this.given.has(look) && !held.has(look)) held.set(look, { who, left: 0 });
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

	// Every song, the newest first. What the house put here to begin with comes under what
	// people made, in the order the house gave it.
	latest() {
		const first = this.picks().filter((s) => this.editors.has(s.pubkey));
		const base = new Set(first);
		return [...this.newest().filter((s) => !base.has(s)), ...first];
	}

	// The most liked of all time. Of two with as many likes, the newer.
	top() {
		const likes = new Map(this.shown.map((s) => [s, this.likesOf(s)]));
		return this.latest().sort((a, b) => likes.get(b) - likes.get(a));
	}

	// What is liked now: a like counts half as much three days later, and half of that after
	// three more. To be remixed counts for more than a like, and a song that just came out
	// gets a little of its own, so that it is heard at all. Nobody counts for their own songs.
	trending(now = Date.now() / 1000) {
		const score = new Map();
		const add = (song, worth) => score.set(song, (score.get(song) || 0) + worth);
		const faded = (at) => 2 ** (-Math.max(0, now - at) / LIKE_HALF_S);
		const hidden = this.listed(HIDDEN);
		const remixed = new Set();
		for (const song of this.shown) {
			add(song, NEW_WORTH * Math.max(0, 1 - Math.max(0, now - song.at) / NEW_S));
			for (const [who, { at }] of this.likes.get(song.address) || []) if (who !== song.pubkey && !hidden.has(who)) add(song, faded(at));
			const of = this.get(song.from);
			const once = `${song.pubkey} ${song.from}`;
			if (!of || of.pubkey === song.pubkey || remixed.has(once)) continue;
			remixed.add(once);
			add(of, REMIX_WORTH * faded(song.at));
		}
		return this.latest().sort((a, b) => score.get(b) - score.get(a));
	}

	// Songs for a page: [{ song, more }]. Nobody fills it: of many in a row by one person that
	// no one liked, the first few are there, with how many more there are.
	folded(list) {
		const out = [];
		let row = 0;
		for (const song of list) {
			const last = out.at(-1);
			const plain = !this.editors.has(song.pubkey) && !this.likesOf(song);
			row = plain ? (last?.song.pubkey === song.pubkey ? row + 1 : 1) : 0;
			if (row > IN_A_ROW) last.more++;
			else out.push({ song, more: 0 });
		}
		return out;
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
		const all = this.likes.get(song.address);
		if (!all?.size) return 0;
		const hidden = this.listed(HIDDEN);
		return [...all.keys()].filter((who) => !hidden.has(who)).length;
	}

	likedBy(song, pubkey) {
		return this.likes.get(song.address)?.get(pubkey) || null;
	}

	// How a message is meant for someone: an answer, by name, or with a song of theirs. Or null.
	meantFor(message, pubkey) {
		if (!pubkey || message.pubkey === pubkey) return null;
		if (message.re && this.messages.get(message.re)?.pubkey === pubkey) return 'reply';
		if (this.byAddress.get(message.reSong)?.pubkey === pubkey) return 'comment';
		if (message.to.some((t) => t.pubkey === pubkey)) return 'mention';
		return this.byAddress.get(message.quoted)?.pubkey === pubkey ? 'song' : null;
	}

	// What others did with someone's songs or said to them, newest first: [{ type, who, song,
	// of, message, at }]. Likes of one song are one thing.
	newsFor(pubkey, muted = new Set()) {
		const hidden = this.listed(HIDDEN);
		const other = (who) => who !== pubkey && !hidden.has(who) && !muted.has(who);
		const mine = new Map(this.by(pubkey).map((s) => [s.key, s]));
		const out = [];
		for (const song of this.shown) if (mine.has(song.from) && other(song.pubkey)) out.push({ type: 'remix', who: [song.pubkey], song, of: mine.get(song.from), at: song.at });
		for (const song of mine.values()) {
			const likes = [...(this.likes.get(song.address) || [])].filter(([who, { at }]) => at && other(who)).sort(([, a], [, b]) => b.at - a.at);
			if (likes.length) out.push({ type: 'like', who: likes.map(([who]) => who), song, at: likes[0][1].at });
		}
		for (const message of this.said(muted)) {
			const type = this.meantFor(message, pubkey);
			if (type) out.push({ type, who: [message.pubkey], message, song: this.byAddress.get(type === 'comment' ? message.reSong : message.quoted) || null, at: message.at });
		}
		return out.sort((a, b) => b.at - a.at);
	}

	// Everyone with a name here, those heard last first.
	people() {
		const hidden = this.listed(HIDDEN);
		const all = new Set([...[...this.messages.values()].sort((a, b) => b.at - a.at), ...this.newest()].map((x) => x.pubkey));
		for (const who of this.profiles.keys()) all.add(who);
		return [...all].filter((who) => !hidden.has(who) && this.ownName(who));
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
			likes: Object.fromEntries([...this.likes].filter(([a, all]) => all.size && this.byAddress.has(a)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([a, all]) => [a, Object.fromEntries([...all].sort(([a], [b]) => (a < b ? -1 : 1)).map(([who, { id, at }]) => [who, [id, at]]))])),
			gone: Object.fromEntries([...this.gone].filter(([a]) => a.includes(':')).sort()),
			held: Object.fromEntries([...this.held].sort(([a], [b]) => (a < b ? -1 : 1)).map(([look, { who, left }]) => [look, left ? [who, left] : [who]])),
		};
	}

	unpack({ songs = [], lists = [], profiles = [], names = {}, likes = {}, gone = {}, held = {} }) {
		this.holdNames(held);
		for (const [a, at] of Object.entries(gone)) this.gone.set(a, Math.max(at, this.gone.get(a) || 0));
		for (const event of [...songs, ...lists, ...profiles]) this.take(event);
		for (const [who, [name, at]] of Object.entries(names)) if ((this.names.get(who)?.at || 0) < at) this.names.set(who, { name, at });
		for (const [a, all] of Object.entries(likes)) for (const [who, like] of Object.entries(all)) this.takeLike(a, who, ...[like].flat());
		this.changed();
	}
}
