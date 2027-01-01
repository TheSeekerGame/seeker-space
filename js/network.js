// Brings in what is known: first the copy kept with the page, which is there at once, then
// whatever the relays have that is newer. And says things for you.

import { RELAYS, TOPIC, EDITORS, RESERVED, GIVEN, CLAIM_KEY } from './config.js';
import { Relays } from './nostr/relays.js';
import { isTrue } from './nostr/event.js';
import { Songs, KIND, PICKS, HIDDEN, CHAT, songDraft, profileDraft, messageDraft } from './songs.js';
import { seal, CLAIM_MARK } from './claim.js';

// Looks this much further back than the copy: a relay may have been slow to tell.
const OVERLAP_S = 3 * 86400;
// How often to look for the answer to a claim.
const ANSWER_MS = 60000;

export class Network {
	constructor(me) {
		this.me = me;
		this.songs = new Songs({ topic: TOPIC, editors: EDITORS, reserved: RESERVED, given: GIVEN });
		this.supporters = {};
		// True once everyone has been asked.
		this.settled = false;
		this.line = Promise.resolve();
		this.known = new Set();
		this.tagged = new Map();
	}

	async open() {
		const get = (file) => fetch(`data/${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
		const [copy, supporters] = await Promise.all([get('songs.json'), get('supporters.json')]);
		if (copy && copy.topic === TOPIC) this.songs.unpack(copy);
		if (supporters) this.supporters = supporters;
		if (this.me.claimed) this.awaitAnswer();
		for (const event of this.me.own) this.songs.take(event);
		for (const { event } of this.songs.songs.values()) this.known.add(event.id);
		this.songs.changed();
		this.relays = new Relays(RELAYS);
		const since = copy?.at ? { since: copy.at - OVERLAP_S } : {};
		this.relays.listen(
			[
				{ kinds: [KIND.song], '#t': [TOPIC], ...since, limit: 500 },
				{ kinds: [KIND.song], '#t': [`${TOPIC}-profile`], ...since, limit: 500 },
				{ kinds: [KIND.like, KIND.gone], '#t': [TOPIC], ...since, limit: 2000 },
				{ kinds: [KIND.message], '#t': [TOPIC], limit: 200 },
				...(this.isEditor ? [{ kinds: [KIND.report], '#t': [TOPIC], limit: 500 }] : []),
				...(EDITORS.length ? [{ kinds: [KIND.list], authors: EDITORS, '#d': [PICKS, HIDDEN] }] : []),
			],
			{ onEvent: (e) => this.hear(e), onDone: () => this.line.then(() => this.settle()) },
		);
	}

	settle() {
		this.settled = true;
		this.songs.changed();
	}

	// One after the other, so that checking signatures never holds up the page.
	hear(event) {
		if (this.known.has(event.id)) return;
		this.known.add(event.id);
		this.line = this.line.then(async () => {
			if (await isTrue(event)) this.songs.take(event);
			if (this.known.size % 8 === 0) await new Promise((r) => setTimeout(r));
		});
	}

	// Looks for one song that is not in the copy and not among the newest.
	async find(key) {
		for (const e of await this.relays.ask([{ kinds: [KIND.song], '#d': [key.split('-')[0]], '#t': [TOPIC] }])) this.hear(e);
		await this.line;
		return this.songs.get(key);
	}

	// Signs and sends. Throws if nobody took it. `before` is called once it is signed.
	async say(draft, before = null) {
		const event = await this.me.sign(draft);
		before?.(event);
		const { took, notes } = await this.relays.publish(event);
		if (!took.length) throw new Error(notes.join('; ') || 'no relay answered');
		this.known.add(event.id);
		return event;
	}

	async publish({ payload, title, name, art, from, mark, first }) {
		const event = await this.say(songDraft({ topic: TOPIC, payload, title, name, art, from, mark, first, link: location.origin + location.pathname }));
		this.me.keep(event);
		this.songs.take(event);
		return this.songs.byAddress.get(`${KIND.song}:${event.pubkey}:${event.tags[0][1]}`);
	}

	async remove(song) {
		const event = await this.say({ kind: KIND.gone, tags: [['a', song.address], ['e', song.event.id], ['k', String(KIND.song)], ['t', TOPIC]] });
		this.me.keep(event);
		this.songs.take(event);
	}

	async like(song) {
		this.me.begin();
		const have = this.songs.likedBy(song, this.me.pubkey);
		// It shows at once, and is put back if nobody took it.
		const shown = (event) => this.songs.take(event);
		const event = await this.say(have ? { kind: KIND.gone, tags: [['e', have.id], ['k', String(KIND.like)], ['t', TOPIC]] } : { kind: KIND.like, content: '+', tags: [['e', song.event.id], ['a', song.address], ['p', song.pubkey], ['k', String(KIND.song)], ['t', TOPIC]] }, shown).catch((error) => {
			this.songs.putLike(song, this.me.pubkey, have);
			throw error;
		});
		this.me.keep(event);
	}

	// Tells the editors about a song or a person.
	async report({ song, pubkey, type }) {
		await this.say({ kind: KIND.report, tags: [['p', pubkey, type], ...(song ? [['a', song.address, type], ['e', song.event.id, type]] : []), ['t', TOPIC]] });
	}

	// What is known of someone, as they wrote it.
	profile(pubkey) {
		const { name = '', about = '', link = '', face = null, banner = null, pin = null } = this.songs.profiles.get(pubkey) || {};
		return { name, about, link, face, banner, pin };
	}

	// Changes some of what you say of yourself. The name goes on everything said with this key.
	async introduce(more) {
		this.me.begin();
		const now = this.profile(this.me.pubkey);
		const event = await this.say(profileDraft({ topic: TOPIC, ...now, name: now.name || this.me.name, ...more }));
		this.me.keep(event);
		this.songs.take(event);
		const { name } = this.profile(this.me.pubkey);
		if (name) this.me.name = name;
	}

	async tell({ text, song, re, to }) {
		const link = song ? `${location.origin}${location.pathname}?song=${song.key}` : '';
		this.songs.take(await this.say(messageDraft({ topic: TOPIC, text, song, link, re, to, name: this.me.name })));
	}

	async untell(message) {
		this.songs.take(await this.say({ kind: KIND.gone, tags: [['e', message.id], ['k', String(KIND.message)], ['t', TOPIC]] }));
	}

	// For editors: puts something on a list, or takes it off. `tag` says what it is: a song
	// (a), a person (p), a message (e), or the chat as a whole (x).
	async list(which, tag, value) {
		const have = this.songs.listed(which);
		const tagFor = (v) => (v === value ? tag : v.includes(':') ? 'a' : v === CHAT ? 'x' : this.tagged.get(v) || (this.songs.messages.has(v) ? 'e' : 'p'));
		for (const event of this.songs.lists.values()) for (const [t, v] of event.tags) if (t === 'e' || t === 'p') this.tagged.set(v, t);
		const next = have.has(value) ? [...have].filter((v) => v !== value) : [value, ...have];
		this.songs.take(await this.say({ kind: KIND.list, tags: [['d', which], ['title', which === PICKS ? 'picks' : 'hidden'], ['t', TOPIC], ...next.map((v) => [tagFor(v), v])] }));
	}

	get takesClaims() {
		return !!CLAIM_KEY;
	}

	async claim(key) {
		this.me.begin();
		const { id } = await this.say({ kind: KIND.song, content: await seal(key, this.me.pubkey, CLAIM_KEY), tags: [['d', CLAIM_MARK], ['t', `${TOPIC}-claim`]] });
		this.me.claimed = id;
		this.awaitAnswer();
	}

	// Looks now and then whether the claim was answered, and says so once: with true, or with
	// false for a link that itch.io did not know.
	async awaitAnswer() {
		clearTimeout(this.waiting);
		const get = (file) => fetch(`data/${file}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
		const [supporters, refused] = document.hidden ? [] : await Promise.all([get('supporters.json'), get('refused.json')]);
		if (supporters) this.supporters = supporters;
		const yes = !!this.supporters[this.me.pubkey];
		if (yes || refused?.includes(this.me.claimed)) {
			this.me.claimed = false;
			if (yes) this.songs.holdNames((await get('songs.json'))?.held);
			this.onAnswer?.(yes);
			this.songs.changed();
		} else this.waiting = setTimeout(() => this.awaitAnswer(), ANSWER_MS);
	}

	get isEditor() {
		return EDITORS.includes(this.me.pubkey);
	}
}
