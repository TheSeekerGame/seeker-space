// A supporter's claim: the link itch.io gave them after they paid, readable by nobody but
// the script that checks it (tools/supporters.mjs). A claim is said on Nostr like
// everything else, so the page needs no server; what is in it is closed with a key made
// for this one claim and the public half of ours.

const enc = new TextEncoder();
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
export const CLAIM_MARK = 'seeker-radio-claim';

const to64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const from64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// The part of a buyer's page on itch.io that is theirs alone. What a free download gives
// is longer and no key.
export function downloadKey(text, page) {
	const path = new URL(page);
	const match = /^\s*https?:\/\/([^/\s]+)(\/[^/\s]+)\/download\/([A-Za-z0-9_-]{20,64})\/?(?:[?#]\S*)?\s*$/.exec(String(text || ''));
	return match && match[1].toLowerCase() === path.host && match[2].toLowerCase() === path.pathname ? match[3] : null;
}

async function shared(ours, theirs, use) {
	const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, ours, 256);
	const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
	return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(CLAIM_MARK) }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}

export async function newClaimKeys() {
	const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
	return { open: to64(await crypto.subtle.exportKey('raw', pair.publicKey)), secret: to64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) };
}

// `who` is bound to it: nobody else can send the same claim as their own.
export async function seal(key, who, open) {
	const theirs = await crypto.subtle.importKey('raw', from64(open), CURVE, false, []);
	const once = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const closed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(who) }, await shared(once.privateKey, theirs, 'encrypt'), enc.encode(key));
	return [await crypto.subtle.exportKey('raw', once.publicKey), iv, closed].map(to64).join('.');
}

export async function unseal(text, who, secret) {
	try {
		const [point, iv, closed] = text.split('.').map(from64);
		const ours = await crypto.subtle.importKey('pkcs8', from64(secret), CURVE, false, ['deriveBits']);
		const theirs = await crypto.subtle.importKey('raw', point, CURVE, false, []);
		const key = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(who) }, await shared(ours, theirs, 'decrypt'), closed);
		return new TextDecoder().decode(key);
	} catch {
		return null;
	}
}
