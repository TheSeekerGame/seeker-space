// Signatures as Nostr uses them: Schnorr over secp256k1 (BIP-340), with nothing but BigInt
// and the browser's own SHA-256. The keys here sign songs, not money.

const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];

const mod = (x, m = P) => ((x % m) + m) % m;

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const fromHex = (hex) => {
	if (!/^([0-9a-f]{2})*$/.test(hex)) throw new Error('not hex');
	return Uint8Array.from(hex.match(/../g) || [], (x) => parseInt(x, 16));
};
const number = (bytes) => BigInt(`0x${toHex(bytes) || '0'}`);
const bytes32 = (n) => fromHex(n.toString(16).padStart(64, '0'));
const join = (...parts) => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
	return out;
};

export const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

const tags = new Map();
async function tagged(tag, ...parts) {
	if (!tags.has(tag)) tags.set(tag, await sha256(new TextEncoder().encode(tag)));
	const t = tags.get(tag);
	return sha256(join(t, t, ...parts));
}

// Points as [x, y, z] with the real ones at x/z², y/z³. Null is the point at infinity.
function double(p) {
	if (!p) return null;
	const [x, y, z] = p;
	const yy = (y * y) % P;
	const s = (4n * x * yy) % P;
	const m = (3n * x * x) % P;
	const x3 = mod(m * m - 2n * s);
	return [x3, mod(m * (s - x3) - 8n * yy * yy), (2n * y * z) % P];
}

function add(p, q) {
	if (!p) return q;
	if (!q) return p;
	const [x1, y1, z1] = p;
	const [x2, y2, z2] = q;
	const zz1 = (z1 * z1) % P;
	const zz2 = (z2 * z2) % P;
	const u1 = (x1 * zz2) % P;
	const u2 = (x2 * zz1) % P;
	const s1 = (((y1 * zz2) % P) * z2) % P;
	const s2 = (((y2 * zz1) % P) * z1) % P;
	if (u1 === u2) return s1 === s2 ? double(p) : null;
	const h = mod(u2 - u1);
	const r = mod(s2 - s1);
	const hh = (h * h) % P;
	const hhh = (hh * h) % P;
	const v = (u1 * hh) % P;
	const x3 = mod(r * r - hhh - 2n * v);
	return [x3, mod(r * (v - x3) - s1 * hhh), (((h * z1) % P) * z2) % P];
}

function power(base, exponent) {
	let out = 1n;
	for (let b = base, e = exponent; e; e >>= 1n, b = (b * b) % P) if (e & 1n) out = (out * b) % P;
	return out;
}

function plain(p) {
	if (!p) return null;
	const inverse = power(p[2], P - 2n);
	const square = (inverse * inverse) % P;
	return [(p[0] * square) % P, (((p[1] * square) % P) * inverse) % P];
}

// a·A + b·B, both at once.
function combine(a, A, b = 0n, B = null) {
	const both = B && add([...A, 1n], [...B, 1n]);
	let out = null;
	const length = Math.max(a.toString(2).length, b.toString(2).length);
	for (let i = BigInt(length - 1); i >= 0n; i--) {
		out = double(out);
		const inA = (a >> i) & 1n;
		const inB = (b >> i) & 1n;
		if (inA && inB) out = add(out, both);
		else if (inA) out = add(out, [...A, 1n]);
		else if (inB) out = add(out, [...B, 1n]);
	}
	return out;
}

// The point with this x and an even y.
function lift(x) {
	if (x >= P) return null;
	const c = (((x * x) % P) * x + 7n) % P;
	const y = power(c, (P + 1n) / 4n);
	if ((y * y) % P !== c) return null;
	return [x, y & 1n ? P - y : y];
}

export function newSecret() {
	for (;;) {
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		const d = number(bytes);
		if (d > 0n && d < N) return toHex(bytes);
	}
}

export function isSecret(hex) {
	if (!/^[0-9a-f]{64}$/.test(hex || '')) return false;
	const d = BigInt(`0x${hex}`);
	return d > 0n && d < N;
}

export function publicKey(secret) {
	if (!isSecret(secret)) throw new Error('not a key');
	return toHex(bytes32(plain(combine(BigInt(`0x${secret}`), G))[0]));
}

// Signs 32 bytes, given as hex. `random` is only for tests.
export async function sign(hash, secret, random = crypto.getRandomValues(new Uint8Array(32))) {
	if (!isSecret(secret)) throw new Error('not a key');
	const message = fromHex(hash);
	const secretNumber = BigInt(`0x${secret}`);
	const [px, py] = plain(combine(secretNumber, G));
	const d = py & 1n ? N - secretNumber : secretNumber;
	const masked = bytes32(d ^ number(await tagged('BIP0340/aux', random)));
	const k0 = number(await tagged('BIP0340/nonce', masked, bytes32(px), message)) % N;
	if (!k0) throw new Error('no nonce');
	const [rx, ry] = plain(combine(k0, G));
	const k = ry & 1n ? N - k0 : k0;
	const e = number(await tagged('BIP0340/challenge', bytes32(rx), bytes32(px), message)) % N;
	const signature = toHex(join(bytes32(rx), bytes32((k + e * d) % N)));
	if (!(await verify(signature, hash, toHex(bytes32(px))))) throw new Error('signature failed');
	return signature;
}

export async function verify(signature, hash, key) {
	try {
		if (!/^[0-9a-f]{128}$/.test(signature) || !/^[0-9a-f]{64}$/.test(key)) return false;
		const point = lift(BigInt(`0x${key}`));
		const r = BigInt(`0x${signature.slice(0, 64)}`);
		const s = BigInt(`0x${signature.slice(64)}`);
		if (!point || r >= P || s >= N) return false;
		const e = number(await tagged('BIP0340/challenge', bytes32(r), fromHex(key), fromHex(hash))) % N;
		const R = plain(combine(s, G, mod(N - e, N), point));
		return !!R && !(R[1] & 1n) && R[0] === r;
	} catch {
		return false;
	}
}
