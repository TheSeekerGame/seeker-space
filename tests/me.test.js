import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
const { Me } = await import('../js/me.js');

test('a key is made when first needed, stays, and moves to another browser', async () => {
	const me = new Me();
	assert.equal(me.pubkey, null);
	const a = await me.sign({ kind: 1 });
	assert.equal(a.pubkey, me.pubkey);
	me.name = '  ana\n ';
	const again = new Me();
	assert.deepEqual([again.pubkey, again.name], [me.pubkey, 'ana']);
	const carried = me.carried;
	kept.clear();
	const other = new Me();
	assert.equal(other.become('nsec1nonsense'), false);
	assert.ok(other.become(carried));
	assert.equal(other.pubkey, a.pubkey);
});

test('what is said twice in a second is still said one after the other', async () => {
	const me = new Me();
	const said = [await me.sign({ kind: 7 }), await me.sign({ kind: 7 }), await me.sign({ kind: 7, created_at: 5 })];
	assert.equal(new Set(said.map((e) => e.id)).size, 3);
	assert.ok(said[0].created_at < said[1].created_at && said[1].created_at < said[2].created_at);
});

test('a key is found among other words, and leaving forgets it', async () => {
	kept.clear();
	const me = new Me();
	me.begin();
	assert.equal(me.safe, false);
	const [who, key] = [me.pubkey, me.carried];
	me.leave();
	assert.deepEqual([me.pubkey, new Me().pubkey, kept.size], [null, null, 0]);
	const back = new Me();
	assert.ok(back.become(`SEEKER SPACE account: ana\n\n${key.match(/.{1,4}/g).join(' ')}\n\nThis key is the account.`));
	assert.deepEqual([back.pubkey, back.safe, new Me().pubkey], [who, true, who]);
	assert.equal(back.become(key.slice(0, -1) + (key.endsWith('q') ? 'p' : 'q')), false);
	assert.equal(back.pubkey, who);
});
