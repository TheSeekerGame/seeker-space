import test from 'node:test';
import assert from 'node:assert/strict';
import { Songs, songDraft, songOf, clean, KIND, PICKS, HIDDEN } from '../js/songs.js';
import { signEvent } from '../js/nostr/event.js';
import { newSecret, publicKey } from '../js/nostr/secp.js';
import { downloadKey, newClaimKeys, seal, unseal } from '../js/claim.js';

const [ana, bo, editor] = [newSecret(), newSecret(), newSecret()];
const topic = 'test';
const now = Math.floor(Date.now() / 1000);
const song = (who, more = {}, at = now) => signEvent({ ...songDraft({ topic, payload: 'g10.3.dx.ritw', title: 'warm choir', name: 'ana', ...more }), created_at: at }, who);
const store = () => new Songs({ topic, editors: [publicKey(editor)] });

test('a song comes back as it was published, and nothing else passes for one', async () => {
	const event = await song(ana, { title: '  two\n lines \u202e ' });
	const s = songOf(event, topic);
	assert.equal(s.title, 'two lines');
	assert.equal(s.payload, 'g10.3.dx.ritw');
	assert.equal(s.key, `${event.tags[0][1]}-${publicKey(ana).slice(0, 8)}`);
	assert.equal(songOf(event, 'other'), null);
	for (const payload of ['', 'x', 'g10.<b>', 'javascript:alert(1)']) assert.equal(songOf(await song(ana, { payload }), topic), null);
	assert.equal(songOf(await song(ana, { title: ' ' }), topic), null);
	assert.equal(clean('a'.repeat(99), 60).length, 60);
});

test('events may come in any order and more than once', async () => {
	const first = await song(ana, { mark: 'aaaa', title: 'one', first: now - 90 }, now - 90);
	const second = await song(ana, { mark: 'aaaa', title: 'two', first: now - 90 }, now - 10);
	for (const order of [[first, second], [second, first], [second, first, second, first]]) {
		const s = store();
		order.forEach((e) => s.take(e));
		assert.equal(s.songs.size, 1);
		const [only] = s.newest();
		assert.equal(only.title, 'two');
		assert.equal(only.at, now - 90, 'a new title does not make it new');
	}
	// From the future, or someone else's.
	const s = store();
	assert.equal(s.take(await song(ana, {}, now + 9000)), false);
});

test('only whoever published a song can take it back', async () => {
	const event = await song(ana, { mark: 'bbbb' }, now - 50);
	const address = `${KIND.song}:${publicKey(ana)}:bbbb`;
	const byOther = await signEvent({ kind: KIND.gone, tags: [['a', address]], created_at: now }, bo);
	const byOwner = await signEvent({ kind: KIND.gone, tags: [['a', address]], created_at: now }, ana);
	const s = store();
	s.take(event);
	s.take(byOther);
	assert.equal(s.songs.size, 1);
	s.take(byOwner);
	assert.equal(s.songs.size, 0);
	s.take(event);
	assert.equal(s.songs.size, 0, 'a relay that still has it does not bring it back');
	const copy = store();
	copy.unpack(JSON.parse(JSON.stringify(s.pack())));
	copy.take(event);
	assert.equal(copy.songs.size, 0);
});

test('remixes know where they come from, however long the way', async () => {
	const s = store();
	const a = songOf(await song(ana, { mark: 'root' }), topic);
	const b = songOf(await song(bo, { mark: 'next', from: a }), topic);
	const c = songOf(await song(ana, { mark: 'last', from: b }), topic);
	for (const x of [c, a, b]) s.take(x.event);
	assert.deepEqual(s.rootsOf(s.get(c.key)).map((x) => x.key), [b.key, a.key]);
	assert.deepEqual(s.remixesOf(a.key).map((x) => x.key), [b.key]);
	assert.deepEqual(s.newsFor(publicKey(ana)).map((x) => [x.song.key, x.of.key]), [[b.key, a.key]]);
	// Two that claim to come from each other end somewhere.
	s.take((await song(ana, { mark: 'root', from: c }, now + 5)));
	assert.ok(s.rootsOf(s.get(c.key)).length < 4);
});

test('one person is one song on the page of new ones, and likes count once', async () => {
	const s = store();
	for (let i = 0; i < 40; i++) s.take(await song(ana, { title: `n ${i}` }, now - i));
	const one = await song(bo, { mark: 'solo' }, now - 500);
	s.take(one);
	assert.deepEqual(s.fresh().map((x) => x.more), [39, 0]);
	const address = `${KIND.song}:${publicKey(bo)}:solo`;
	const like = await signEvent({ kind: KIND.like, content: '+', tags: [['a', address]] }, ana);
	const again = await signEvent({ kind: KIND.like, content: '+', tags: [['a', address]], created_at: now - 3 }, ana);
	[like, again, like].forEach((e) => s.take(e));
	const target = s.get(songOf(one, topic).key);
	assert.equal(s.likesOf(target), 1);
	s.take(await signEvent({ kind: KIND.gone, tags: [['e', like.id]] }, bo));
	assert.equal(s.likesOf(target), 1);
	s.take(await signEvent({ kind: KIND.gone, tags: [['e', like.id]] }, ana));
	assert.equal(s.likesOf(target), 0);
});

test('only editors pick and hide', async () => {
	const s = store();
	const a = songOf(await song(ana, { mark: 'good' }), topic);
	const b = songOf(await song(bo, { mark: 'spam' }), topic);
	[a, b].forEach((x) => s.take(x.event));
	const list = (d, tags, who) => signEvent({ kind: KIND.list, tags: [['d', d], ...tags] }, who);
	s.take(await list(PICKS, [['a', b.address]], bo));
	assert.equal(s.picks().length, 0);
	s.take(await list(PICKS, [['a', a.address], ['a', b.address]], editor));
	assert.deepEqual(s.picks().map((x) => x.key), [a.key, b.key]);
	s.take(await list(HIDDEN, [['p', b.pubkey]], editor));
	assert.deepEqual(s.picks().map((x) => x.key), [a.key]);
	assert.deepEqual(s.newest().map((x) => x.key), [a.key]);
	const copy = store();
	copy.unpack(JSON.parse(JSON.stringify(s.pack())));
	assert.deepEqual(copy.pack(), s.pack());
});

test('a claim is read only by its key, and only as its sender’s', async () => {
	const page = 'https://c12hz.itch.io/donation';
	const key = 'YWKse5jeAeuZ8w3a5qO2b2PId1sChw2B9b637w6z';
	assert.equal(downloadKey(` ${page}/download/${key} `, page), key);
	assert.equal(downloadKey(`${page}/download/${key}?after=1`, page), key);
	for (const bad of ['', page, `https://evil.itch.io/donation/download/${key}`, `https://c12hz.itch.io/other/download/${key}`, `${page}/download/eyJleHBpcmVzIjoxNzk4ODA2NjM1LCJpZCI6NDU3NjMyM30%3d.${key}${key}`]) assert.equal(downloadKey(bad, page), null, bad);
	const keys = await newClaimKeys();
	const closed = await seal(key, 'ana', keys.open);
	assert.ok(!closed.includes(key));
	assert.equal(await unseal(closed, 'ana', keys.secret), key);
	assert.equal(await unseal(closed, 'bo', keys.secret), null);
	assert.equal(await unseal(closed, 'ana', (await newClaimKeys()).secret), null);
	assert.equal(await unseal('nonsense', 'ana', keys.secret), null);
});
