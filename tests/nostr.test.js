import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH } from 'node:crypto';
import { publicKey, sign, verify, newSecret, isSecret } from '../js/nostr/secp.js';
import { encodeKey, decodeKey } from '../js/nostr/bech32.js';
import { signEvent, isTrue } from '../js/nostr/event.js';

const low = (s) => s.toLowerCase();

// From the test vectors of BIP-340.
test('signatures are those of BIP-340', async () => {
	const vectors = [
		['0000000000000000000000000000000000000000000000000000000000000003', 'F9308A019258C31049344F85F89D5229B531C845836F99B08601F113BCE036F9', '0000000000000000000000000000000000000000000000000000000000000000', '0000000000000000000000000000000000000000000000000000000000000000', 'E907831F80848D1069A5371B402410364BDF1C5F8307B0084C55F1CE2DCA821525F66A4A85EA8B71E482A74F382D2CE5EBEEE8FDB2172F477DF4900D310536C0'],
		['B7E151628AED2A6ABF7158809CF4F3C762E7160F38B4DA56A784D9045190CFEF', 'DFF1D77F2A671C5F36183726DB2341BE58FEAE1DA2DECED843240F7B502BA659', '0000000000000000000000000000000000000000000000000000000000000001', '243F6A8885A308D313198A2E03707344A4093822299F31D0082EFA98EC4E6C89', '6896BD60EEAE296DB48A229FF71DFE071BDE413E6D43F917DC8DCF8C78DE33418906D11AC976ABCCB20B091292BFF4EA897EFCB639EA871CFA95F6DE339E4B0A'],
		['C90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B14E5C9', 'DD308AFEC5777E13121FA72B9CC1B7CC0139715309B086C960E18FD969774EB8', 'C87AA53824B4D7AE2EB035A2B5BBBCCC080E76CDC6D1692C4B0B62D798E6D906', '7E2D58D8B3BCDF1ABADEC7829054F90DDA9805AAB56C77333024B9D0A508B75C', '5831AAEED7B44BB74E5EAB94BA9D4294C49BCF2A60728D8B4C200F50DD313C1BAB745879A5AD954A72C45A91C3A51D3C7ADEA98D82F8481E0E1E03674A6F3FB7'],
	];
	for (const [secret, key, random, message, signature] of vectors) {
		assert.equal(publicKey(low(secret)), low(key));
		assert.equal(await sign(low(message), low(secret), Uint8Array.from(Buffer.from(random, 'hex'))), low(signature));
		assert.ok(await verify(low(signature), low(message), low(key)));
		const spoiled = low(signature).replace(/.$/, (c) => (c === '0' ? '1' : '0'));
		assert.ok(!(await verify(spoiled, low(message), low(key))));
	}
	// A key that is not on the curve, and numbers that are too large.
	const [, key, , message, signature] = vectors[1].map(low);
	assert.ok(!(await verify(signature, message, 'eefdea4cdb677750a420fee807eacf21eb9898ae79b9768766e4faa04a2d4a34')));
	assert.ok(!(await verify(signature.slice(0, 64) + 'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141', message, key)));
	assert.ok(!(await verify('fffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f' + signature.slice(64), message, key)));
});

test('keys are those another library makes', () => {
	for (let i = 0; i < 20; i++) {
		const secret = newSecret();
		const other = createECDH('secp256k1');
		other.setPrivateKey(Buffer.from(secret, 'hex'));
		assert.equal(publicKey(secret), other.getPublicKey('hex', 'compressed').slice(2));
	}
	for (const bad of ['', null, 'ff'.repeat(32), '00'.repeat(32), 'zz']) assert.ok(!isSecret(bad));
});

test('keys read and write as npub and nsec', () => {
	// From NIP-19.
	const hex = '67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa';
	const nsec = 'nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5';
	assert.equal(encodeKey('nsec', hex), nsec);
	assert.equal(decodeKey('nsec', ` ${nsec} `), hex);
	assert.equal(decodeKey('npub', nsec), null);
	assert.equal(decodeKey('nsec', nsec.replace('v', 'w')), null);
});

test('an event holds only as it was signed', async () => {
	const event = await signEvent({ kind: 1, tags: [['t', 'żółć 🎛']], content: 'a "quoted"\nline' }, newSecret());
	assert.ok(await isTrue(event));
	assert.ok(!(await isTrue({ ...event, content: 'another' })));
	assert.ok(!(await isTrue({ ...event, created_at: event.created_at + 1 })));
	assert.ok(!(await isTrue({ ...event, tags: [['t']], id: 5 })));
	assert.ok(!(await isTrue(null)));
});
