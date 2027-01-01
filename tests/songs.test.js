import test from 'node:test';
import assert from 'node:assert/strict';
import { Songs, songDraft, songOf, clean, profileDraft, cleanLink, messageDraft, messageOf, hasLink, KIND, PICKS, HIDDEN, CHAT } from '../js/songs.js';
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

test('nobody fills the page, and likes count once', async () => {
	const s = store();
	for (let i = 0; i < 40; i++) s.take(await song(ana, { title: `n ${i}` }, now - i));
	const one = await song(bo, { mark: 'solo' }, now - 500);
	s.take(one);
	assert.deepEqual(s.folded(s.latest()).map((x) => x.more), [0, 0, 0, 0, 0, 34, 0]);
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

test('latest, top, and trending', async () => {
	const s = store();
	const day = 86400;
	const like = (x, who, at) => signEvent({ kind: KIND.like, content: '+', tags: [['a', x.address]], created_at: at }, who);
	const put = async (who, mark, at, from) => {
		const x = songOf(await song(who, { mark, from }, at), topic);
		s.take(x.event);
		return x;
	};
	const fans = Array.from({ length: 6 }, newSecret);
	const house = [await put(editor, 'house1', now - 20 * day), await put(editor, 'house2', now - 10 * day)];
	const old = await put(ana, 'olden', now - 60 * day);
	const warm = await put(bo, 'warm', now - 8 * day);
	const fresh = await put(bo, 'fresh', now - 600);
	s.take(await signEvent({ kind: KIND.list, tags: [['d', PICKS], ...house.map((x) => ['a', x.address])] }, editor));
	const order = (list) => list.map((x) => x.key.split('-')[0]);
	// What the house began with is under everyone else's, in its own order.
	assert.deepEqual(order(s.latest()), ['fresh', 'warm', 'olden', 'house1', 'house2']);
	// Nobody liked anything yet: the new one is first everywhere.
	assert.equal(order(s.top())[0], 'fresh');
	assert.equal(order(s.trending(now))[0], 'fresh');
	// Much liked long ago is on top; liked a little today is what trends.
	for (const who of fans) s.take(await like(old, who, now - 50 * day));
	for (const who of fans.slice(0, 2)) s.take(await like(warm, who, now - 3600));
	assert.deepEqual(order(s.top()).slice(0, 3), ['olden', 'warm', 'fresh']);
	assert.deepEqual(order(s.trending(now)).slice(0, 3), ['warm', 'fresh', 'olden']);
	// One's own likes and remixes do not make a song trend; a remix by someone else does.
	s.take(await like(fresh, bo, now));
	assert.equal(order(s.trending(now))[0], 'warm');
	await put(ana, 'mix1', now - 30 * day, house[1]);
	const before = order(s.trending(now)).indexOf('house2');
	await put(ana, 'mix2', now - 7200, house[0]);
	assert.ok(order(s.trending(now)).indexOf('house1') < before);
	// Who is hidden does not count, and the copy remembers when each like was given.
	const copy = store();
	copy.unpack(JSON.parse(JSON.stringify(s.pack())));
	assert.deepEqual(order(copy.trending(now)), order(s.trending(now)));
	s.take(await signEvent({ kind: KIND.list, tags: [['d', HIDDEN], ...fans.map((f) => ['p', publicKey(f)])] }, editor));
	assert.equal(s.likesOf(old), 0);
	// A copy from before likes had a time is still read, and a like that was not taken goes back.
	const past = store();
	past.unpack({ songs: [old.event], likes: { [old.address]: { [publicKey(bo)]: 'abc' } } });
	assert.equal(past.likesOf(old), 1);
	past.putLike(old, publicKey(bo), null);
	assert.equal(past.likesOf(old), 0);
});

test('what is said to someone, and what else is new to them', async () => {
	const s = store();
	const [me, other] = [publicKey(ana), publicKey(bo)];
	const mine = songOf(await song(ana, { mark: 'mine' }, now - 900), topic);
	s.take(mine.event);
	const say = async (who, more, at) => {
		const event = await signEvent({ ...messageDraft({ topic, ...more }), created_at: at }, who);
		s.take(event);
		return s.messages.get(event.id);
	};
	const first = await say(ana, { text: 'anyone here' }, now - 800);
	const re = await say(bo, { text: 'yes', re: first }, now - 700);
	const called = await say(bo, { text: 'hey @ana listen', to: [{ pubkey: me, name: 'ana' }] }, now - 600);
	const shared = await say(bo, { text: 'this one', song: mine, link: 'https://here/' }, now - 500);
	const plain = await say(bo, { text: 'nothing to do with it' }, now - 400);
	// Named without being seen to be named, or by many: it does not count.
	const sly = await say(bo, { text: 'buy this', to: [{ pubkey: me, name: 'ana' }] }, now - 300);
	const many = await say(bo, { text: '@a1 @a2 @a3 @a4 @a5 @ana', to: [...[1, 2, 3, 4, 5].map((i) => ({ pubkey: other, name: `a${i}` })), { pubkey: me, name: 'ana' }] }, now - 200);
	assert.deepEqual([re, called, shared, plain, sly, many].map((m) => s.meantFor(m, me)), ['reply', 'mention', 'song', null, null, null]);
	assert.equal(s.meantFor(first, me), null);
	// An answer to a song is for whoever made it, and no song goes along with it.
	const comment = await say(bo, { text: 'so deep', re: mine }, now - 950);
	assert.deepEqual([comment.reSong, comment.quoted, s.meantFor(comment, me)], [mine.address, null, 'comment']);
	s.take(await signEvent({ kind: KIND.like, content: '+', tags: [['a', mine.address]], created_at: now - 100 }, bo));
	s.take(await signEvent({ kind: KIND.like, content: '+', tags: [['a', mine.address]], created_at: now - 50 }, editor));
	s.take(await signEvent({ kind: KIND.like, content: '+', tags: [['a', mine.address]], created_at: now - 10 }, ana));
	assert.deepEqual(s.newsFor(me).map((x) => [x.type, x.who.length, x.at]), [['like', 2, now - 50], ['song', 1, now - 500], ['mention', 1, now - 600], ['reply', 1, now - 700], ['comment', 1, now - 950]]);
	assert.deepEqual(s.newsFor(me, new Set([other])).map((x) => [x.type, x.who.length]), [['like', 1]]);
	assert.deepEqual(s.newsFor(other), []);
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

test('a profile holds only what it may', async () => {
	const s = store();
	const say = (more, at = now) => signEvent({ ...profileDraft({ topic, ...more }), created_at: at }, ana);
	s.take(await say({ name: ' ana\n w ', about: 'x'.repeat(999), link: 'x.com/ana', face: 'a1.abc', banner: '<b>', pin: 'nonsense' }, now - 9));
	const p = s.profiles.get(publicKey(ana));
	assert.deepEqual([p.name, p.about.length, p.link, p.face, p.banner, p.pin], ['ana w', 160, 'https://x.com/ana', 'a1.abc', null, null]);
	s.take(await song(ana, { name: 'old name' }));
	assert.equal(s.songs.size, 1);
	assert.equal(s.nameOf(publicKey(ana)), 'ana w');
	s.take(await say({ name: 'later' }, now - 5));
	s.take(await say({ name: 'earlier' }, now - 7));
	assert.equal(s.nameOf(publicKey(ana)), 'later');
	const copy = store();
	copy.unpack(JSON.parse(JSON.stringify(s.pack())));
	assert.deepEqual(copy.pack(), s.pack());
	for (const bad of ['', 'javascript:alert(1)', 'http://x.com', 'data:text/html,x', 'https://a:b@x.com', 'nowhere', 'https://x.com:99/', 'x'.repeat(300)]) assert.equal(cleanLink(bad), '', bad);
});

test('the chat: plain words, songs of this place, no links, no flood', async () => {
	const s = store();
	const say = (who, more, at = now) => signEvent({ ...messageDraft({ topic, ...more }), created_at: at }, who);
	const a = songOf(await song(ana, { mark: 'good' }), topic);
	s.take(a.event);
	const one = await say(bo, { text: 'listen\nto this https://evil.example/x and www.bad.com', song: a, link: 'https://here/?song=good' });
	s.take(one);
	s.take(one);
	assert.deepEqual(s.said().map((m) => [m.text, m.quoted]), [['listen to this and', a.address]]);
	assert.ok(hasLink('see http://a.b') && hasLink('www.a.b') && !hasLink('3.5 or so... ok'));
	for (let i = 0; i < 30; i++) s.take(await say(ana, { text: `n ${i}` }, now - 40 + i));
	assert.equal(s.said().filter((m) => m.pubkey === publicKey(ana)).length, 8);
	assert.equal(s.said(new Set([publicKey(ana)])).length, 1);
	// An answer knows what it answers, with a song along or without.
	const answer = messageOf(await say(ana, { text: 'yes', song: a, re: { id: one.id, pubkey: one.pubkey } }), topic);
	assert.deepEqual([answer.re, answer.quoted, answer.text], [one.id, a.address, 'yes']);
	assert.equal(messageOf(await say(ana, { text: 'yes', re: { id: one.id, pubkey: one.pubkey } }), topic).quoted, null);
	assert.equal(messageOf(await say(ana, { text: 'yes', re: { id: 'x"]', pubkey: '' } }), topic).re, null);
	// Taken back by whoever said it, and by nobody else.
	const gone = (who) => signEvent({ kind: KIND.gone, tags: [['e', one.id]] }, who);
	s.take(await gone(ana));
	assert.ok(s.messages.has(one.id));
	s.take(await gone(bo));
	assert.ok(!s.messages.has(one.id));
	assert.equal(s.take(one), false);
	// An editor hides one, a person, or closes it.
	s.take(await signEvent({ kind: KIND.list, tags: [['d', HIDDEN], ['p', publicKey(ana)], ['x', CHAT]] }, editor));
	assert.equal(s.said().length, 0);
	assert.ok(s.listed(HIDDEN).has(CHAT));
	assert.ok(!JSON.stringify(s.pack()).includes('"n 3"'));
});
