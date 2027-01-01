// Who you are here: a key made in this browser the first time it is needed, with nothing to
// sign up for. It is kept in this browser only, and can be carried to another one. Whoever
// has a Nostr key in an extension (NIP-07) can use that instead.

import { newSecret, publicKey, isSecret } from './nostr/secp.js';
import { encodeKey, decodeKey } from './nostr/bech32.js';
import { signEvent, idOf } from './nostr/event.js';
import { clean, NAME_LENGTH } from './songs.js';

const PLACE = 'seeker-space.me';
// Where it was under the names this had before.
const BEFORE = ['seeker-radio.me', 'playfield.me'];
const OWN = 'seeker-space.own';
const OWN_KEPT = 300;

function read(place, otherwise) {
	try {
		return JSON.parse(localStorage.getItem(place)) ?? otherwise;
	} catch {
		return otherwise;
	}
}

function write(place, value) {
	try {
		localStorage.setItem(place, JSON.stringify(value));
		return true;
	} catch {
		return false;
	}
}

function remove(place) {
	try {
		localStorage.removeItem(place);
	} catch {}
}

export class Me {
	constructor() {
		this.saved = [PLACE, ...BEFORE].map((place) => read(place, null)).find(Boolean) || {};
		if (this.saved.secret && !isSecret(this.saved.secret)) this.saved = {};
		this.pubkey = this.saved.secret ? publicKey(this.saved.secret) : this.saved.extension || null;
	}

	get name() {
		return this.saved.name || '';
	}

	set name(name) {
		this.save({ name: clean(name, NAME_LENGTH) });
	}

	// When the news was last looked at.
	get seen() {
		return this.saved.seen || 0;
	}

	set seen(at) {
		this.save({ seen: at });
	}

	// Messages to you that were seen in the chat, by their ids, before the rest of the news.
	get noticed() {
		return this.saved.noticed || [];
	}

	notice(ids) {
		this.save({ noticed: [...this.noticed, ...ids].slice(-200) });
	}

	// People whose messages are not shown here.
	get muted() {
		return new Set(this.saved.muted || []);
	}

	mute(pubkey) {
		const muted = this.muted;
		if (!muted.delete(pubkey)) muted.add(pubkey);
		this.save({ muted: [...muted].slice(-500) });
	}

	// What an editor looked at and found to be fine: what → when it was last reported.
	get looked() {
		return this.saved.looked || {};
	}

	look(about, at) {
		this.save({ looked: { ...this.looked, [about]: at } });
	}

	// The claim of a donation that was sent and is not answered yet, by its id.
	get claimed() {
		return this.saved.claimed || false;
	}

	set claimed(yes) {
		this.save({ claimed: yes });
	}

	// Whether the key was ever saved somewhere else.
	get safe() {
		return !!this.saved.safe || this.extension;
	}

	set safe(yes) {
		this.save({ safe: yes });
	}

	get extension() {
		return !!this.saved.extension;
	}

	save(more) {
		this.saved = { ...this.saved, ...more };
		write(PLACE, this.saved);
	}

	// Makes a key if there is none yet.
	begin() {
		if (this.pubkey) return;
		const secret = newSecret();
		this.save({ secret });
		this.pubkey = publicKey(secret);
	}

	// Each thing said is at least a second later than the one before: of two at the same
	// time nobody could tell which one holds.
	async sign(draft) {
		this.begin();
		const created_at = (this.last = Math.max(Math.floor(Date.now() / 1000), (this.last || 0) + 1));
		if (!this.saved.extension) return signEvent({ ...draft, created_at }, this.saved.secret);
		const event = await globalThis.nostr.signEvent({ tags: [], content: '', ...draft, created_at });
		if (event.pubkey !== this.pubkey || (await idOf(event)) !== event.id) throw new Error('signed by another key');
		return event;
	}

	// The key as text, to paste elsewhere. Null where the extension keeps it.
	get carried() {
		return this.saved.secret ? encodeKey('nsec', this.saved.secret) : null;
	}

	// Forgets who you are in this browser.
	leave() {
		for (const place of [PLACE, ...BEFORE, OWN]) remove(place);
		this.saved = {};
		this.pubkey = null;
	}

	// Becomes who somebody was at the address this had before.
	take({ secret, extension, name, safe } = {}) {
		if (!isSecret(secret) && !/^[0-9a-f]{64}$/.test(extension || '')) return false;
		this.leave();
		this.save({ ...(isSecret(secret) ? { secret } : { extension }), name: clean(name, NAME_LENGTH), safe: !!safe });
		this.pubkey = this.saved.secret ? publicKey(secret) : extension;
		return true;
	}

	// Becomes whoever has this key, which may stand among other words. False if there is none.
	become(text) {
		const key = /nsec1[02-9ac-hj-np-z]{58}/i.exec(String(text || '').replace(/\s+/g, ''))?.[0];
		const secret = key && decodeKey('nsec', key.toLowerCase());
		if (!secret || !isSecret(secret)) return false;
		this.leave();
		this.save({ secret, safe: true });
		this.pubkey = publicKey(secret);
		return true;
	}

	async useExtension() {
		const pubkey = await globalThis.nostr.getPublicKey();
		if (!/^[0-9a-f]{64}$/.test(pubkey)) throw new Error('no key');
		this.leave();
		this.save({ extension: pubkey });
		this.pubkey = pubkey;
	}

	// What was said from here, in case no relay has it yet when the page is opened again.
	get own() {
		return read(OWN, []);
	}

	keep(event) {
		write(OWN, [event, ...this.own].slice(0, OWN_KEPT));
	}
}
