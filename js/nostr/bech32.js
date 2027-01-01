// Keys as people see them: "npub1…" for the public one, "nsec1…" for the secret one.

import { toHex, fromHex } from './secp.js';

const LETTERS = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function checksum(values) {
	let c = 1;
	for (const v of values) {
		const top = c >>> 25;
		c = ((c & 0x1ffffff) << 5) ^ v;
		[0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => (top >> i) & 1 && (c ^= g));
	}
	return c;
}

const spread = (prefix) => [...prefix].map((c) => c.charCodeAt(0) >> 5).concat(0, [...prefix].map((c) => c.charCodeAt(0) & 31));

function regroup(list, from, to, pad) {
	let held = 0;
	let bits = 0;
	const out = [];
	for (const x of list) {
		held = (held << from) | x;
		bits += from;
		while (bits >= to) {
			bits -= to;
			out.push((held >> bits) & ((1 << to) - 1));
		}
		held &= (1 << bits) - 1;
	}
	if (pad && bits) out.push((held << (to - bits)) & ((1 << to) - 1));
	else if (!pad && (bits >= from || held)) throw new Error('bad padding');
	return out;
}

export function encodeKey(prefix, hex) {
	const data = regroup(fromHex(hex), 8, 5, true);
	const sum = checksum([...spread(prefix), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
	return `${prefix}1${[...data, ...[25, 20, 15, 10, 5, 0].map((s) => (sum >> s) & 31)].map((x) => LETTERS[x]).join('')}`;
}

// The key in hex, or null if this is not one of that kind.
export function decodeKey(prefix, text) {
	const clean = String(text || '').trim().toLowerCase();
	if (!clean.startsWith(`${prefix}1`)) return null;
	const values = [...clean.slice(prefix.length + 1)].map((c) => LETTERS.indexOf(c));
	if (values.includes(-1) || checksum([...spread(prefix), ...values]) !== 1) return null;
	try {
		const hex = toHex(Uint8Array.from(regroup(values.slice(0, -6), 5, 8, false)));
		return hex.length === 64 ? hex : null;
	} catch {
		return null;
	}
}
