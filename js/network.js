// Brings in what is known: first the copy kept with the page, which is there at once, then
// whatever the relays have that is newer. And says things for you.

import { RELAYS, TOPIC, EDITORS, CLAIM_KEY } from './config.js';
import { Relays } from './nostr/relays.js';
import { isTrue } from './nostr/event.js';
import { Songs, KIND, PICKS, HIDDEN, songDraft } from './songs.js';
import { seal, CLAIM_MARK } from './claim.js';

// Looks this much further back than the copy: a relay may have been slow to tell.
const OVERLAP_S = 3 * 86400;

export class Network {
	constructor(me) {
		this.me = me;
		this.songs = new Songs({ topic: TOPIC, editors: EDITORS });
		this.supporters = {};
		// True once everyone has been asked.
		this.settled = false;
		this.line = Promise.resolve();
		this.known = new Set();
	}

	async open() {
		const get = (file) => fetch(`data/${file}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
		const [copy, supporters] = await Promise.all([get('songs.json'), get('supporters.json')]);
		if (copy && copy.topic === TOPIC) this.songs.unpack(copy);
		if (supporters) this.supporters = supporters;
		for (const event of this.me.own) this.songs.take(event);
		for (const { event } of this.songs.songs.values()) this.known.add(event.id);
		this.songs.changed();
		this.relays = new Relays(RELAYS);
		const since = copy?.at ? { since: copy.at - OVERLAP_S } : {};
		this.relays.listen(
			[
				{ kinds: [KIND.song], '#t': [TOPIC], ...since, limit: 500 },
				{ kinds: [KIND.like, KIND.gone], '#t': [TOPIC], ...since, limit: 2000 },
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

	// Signs and sends. Throws if nobody took it.
	async say(draft) {
		const event = await this.me.sign(draft);
		const { took, notes } = await this.relays.publish(event);
		if (!took.length) throw new Error(notes.join('; ') || 'no relay answered');
		this.known.add(event.id);
		return event;
	}

	async publish({ payload, title, name, from, mark, first }) {
		const event = await this.say(songDraft({ topic: TOPIC, payload, title, name, from, mark, first, link: location.origin + location.pathname }));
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
		const event = await this.say(have ? { kind: KIND.gone, tags: [['e', have], ['k', String(KIND.like)], ['t', TOPIC]] } : { kind: KIND.like, content: '+', tags: [['e', song.event.id], ['a', song.address], ['p', song.pubkey], ['k', String(KIND.song)], ['t', TOPIC]] });
		this.me.keep(event);
		this.songs.take(event);
	}

	// A new name goes on everything said with this key. What an extension keeps has one.
	async rename(name) {
		this.me.name = name;
		if (!this.me.pubkey || this.me.extension || !this.me.name) return;
		this.songs.take(await this.say({ kind: KIND.profile, content: JSON.stringify({ name: this.me.name }) }));
	}

	// For editors: puts a song, or a person, on a list, or takes it off.
	async list(which, address) {
		const have = [...this.songs.listed(which)];
		const next = have.includes(address) ? have.filter((a) => a !== address) : [address, ...have];
		this.songs.take(await this.say({ kind: KIND.list, tags: [['d', which], ['title', which === PICKS ? 'picks' : 'hidden'], ['t', TOPIC], ...next.map((a) => [a.includes(':') ? 'a' : 'p', a])] }));
	}

	get takesClaims() {
		return !!CLAIM_KEY;
	}

	async claim(key) {
		this.me.begin();
		await this.say({ kind: KIND.song, content: await seal(key, this.me.pubkey, CLAIM_KEY), tags: [['d', CLAIM_MARK], ['t', `${TOPIC}-claim`]] });
		this.me.claimed = true;
	}

	get isEditor() {
		return EDITORS.includes(this.me.pubkey);
	}
}
