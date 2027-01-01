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

	// People whose messages are not shown here.
	get muted() {
		return new Set(this.saved.muted || []);
	}

	mute(pubkey) {
		const muted = this.muted;
		if (!muted.delete(pubkey)) muted.add(pubkey);
		this.save({ muted: [...muted].slice(-500) });
	}

	get claimed() {
		return this.saved.claimed || false;
	}

	set claimed(yes) {
		this.save({ claimed: yes });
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

	// Becomes whoever has this key. False if it is not one.
	become(text) {
		const secret = decodeKey('nsec', text);
		if (!secret || !isSecret(secret)) return false;
		this.saved = {};
		this.save({ secret });
		this.pubkey = publicKey(secret);
		return true;
	}

	async useExtension() {
		const pubkey = await globalThis.nostr.getPublicKey();
		if (!/^[0-9a-f]{64}$/.test(pubkey)) throw new Error('no key');
		this.saved = {};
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
