// Events: everything said on Nostr is one, signed by whoever says it (NIP-01).

import { sha256, toHex, sign, verify, publicKey } from './secp.js';

const HEX64 = /^[0-9a-f]{64}$/;

export async function idOf({ pubkey, created_at, kind, tags, content }) {
	return toHex(await sha256(new TextEncoder().encode(JSON.stringify([0, pubkey, created_at, kind, tags, content]))));
}

export async function signEvent(draft, secret) {
	const event = { created_at: Math.floor(Date.now() / 1000), tags: [], content: '', ...draft, pubkey: publicKey(secret) };
	event.id = await idOf(event);
	event.sig = await sign(event.id, secret);
	return event;
}

// Whether it has the shape of an event; what comes from a relay could be anything.
export function isEvent(e) {
	return (
		!!e &&
		typeof e === 'object' &&
		HEX64.test(e.id) &&
		HEX64.test(e.pubkey) &&
		typeof e.sig === 'string' &&
		Number.isInteger(e.kind) &&
		Number.isInteger(e.created_at) &&
		typeof e.content === 'string' &&
		Array.isArray(e.tags) &&
		e.tags.every((t) => Array.isArray(t) && t.every((x) => typeof x === 'string'))
	);
}

export async function isTrue(e) {
	return isEvent(e) && (await idOf(e)) === e.id && verify(e.sig, e.id, e.pubkey);
}

export const tagOf = (event, name) => event.tags.find((t) => t[0] === name)?.[1];
export const tagsOf = (event, name) => event.tags.filter((t) => t[0] === name).map((t) => t[1]);
// What an event that replaces itself is known by.
export const addressOf = (event) => `${event.kind}:${event.pubkey}:${tagOf(event, 'd') || ''}`;
