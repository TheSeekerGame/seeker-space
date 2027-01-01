import test from 'node:test';
import assert from 'node:assert/strict';
import { startRelay } from '../tools/relay.mjs';
import { collect, asText } from '../tools/collect.mjs';
import { settle, askItch } from '../tools/supporters.mjs';
import { Relays } from '../js/nostr/relays.js';
import { signEvent } from '../js/nostr/event.js';
import { newSecret, publicKey } from '../js/nostr/secp.js';
import { songDraft, KIND, PICKS } from '../js/songs.js';
import { newClaimKeys, seal, CLAIM_MARK } from '../js/claim.js';

const topic = 'test';
const now = Math.floor(Date.now() / 1000);

test('the copy takes what is new, keeps what relays forget, and settles', async () => {
	const relay = await startRelay();
	const relays = new Relays([relay.url]);
	const [ana, editor] = [newSecret(), newSecret()];
	const editors = [publicKey(editor)];
	const song = async (i) => signEvent({ ...songDraft({ topic, mark: `s${100 + i}`, payload: `g10.3.dx.${i}aaaa`, title: `n ${i}`, name: 'ana' }), created_at: now - i }, ana);
	for (let i = 0; i < 20; i++) relay.events.push(await song(i));
	relay.events.push(await signEvent({ kind: KIND.profile, content: '{"name":"ana w"}' }, ana), await signEvent({ kind: KIND.list, tags: [['d', PICKS], ['a', `${KIND.song}:${publicKey(ana)}:s105`]] }, editor), { ...(await song(99)), content: 'forged' });
	const first = await collect({ relays, topic, editors, copy: null });
	assert.equal(first.pack.songs.length, 20);
	assert.ok(first.changed);
	assert.equal(first.pack.names[publicKey(ana)][0], 'ana w');
	const copy = JSON.parse(asText(first.pack));
	assert.deepEqual(copy, first.pack);
	const second = await collect({ relays, topic, editors, copy });
	assert.ok(!second.changed, 'the same again is no change');
	// The relay loses everything, and one song is taken back.
	relay.events.length = 0;
	relay.events.push(await signEvent({ kind: KIND.gone, tags: [['a', `${KIND.song}:${publicKey(ana)}:s101`], ['t', topic]], created_at: now + 1 }, ana));
	const third = await collect({ relays, topic, editors, copy });
	assert.equal(third.pack.songs.length, 19);
	assert.equal(third.pack.lists.length, 1);
	relays.close();
	relay.close();
});

test('a number for each purchase, in order, once', async () => {
	const keys = await newClaimKeys();
	const who = [newSecret(), newSecret(), newSecret(), newSecret()];
	const claim = async (i, key, at) => signEvent({ kind: KIND.song, content: await seal(key, publicKey(who[i]), keys.open), tags: [['d', CLAIM_MARK], ['t', 'x']], created_at: at }, who[i]);
	const real = { first: 11, second: 22 };
	const ask = async (key) => real[key] || null;
	const claims = [await claim(1, 'second', now - 5), await claim(0, 'first', now - 9), await claim(2, 'made up', now - 7)];
	const a = await settle({ claims, secret: keys.secret, ask });
	assert.deepEqual(who.map((s) => a.supporters[publicKey(s)]?.n), [1, 2, undefined, undefined]);
	assert.deepEqual(a.refused, [claims[2].id]);
	assert.ok(!JSON.stringify(a).includes('first') && !JSON.stringify(a.supporters).includes('"22"'));
	// Nothing is asked twice.
	const b = await settle({ claims, ...a, secret: keys.secret, ask: () => assert.fail('asked again') });
	assert.deepEqual(b.supporters, a.supporters);
	// The same link from another key moves the number.
	const c = await settle({ claims: [...claims, await claim(3, 'first', now)], ...a, secret: keys.secret, ask });
	assert.deepEqual(who.map((s) => c.supporters[publicKey(s)]?.n), [undefined, 2, undefined, 1]);
	// If itch does not answer, nobody is refused.
	const d = await settle({ claims, secret: keys.secret, ask: async () => { throw new Error('away'); } });
	assert.deepEqual([d.supporters, d.refused, d.trouble.message], [{}, [], 'away']);
});

test('itch is believed only about this one thing', async () => {
	const answer = (body, status = 200) => async () => ({ status, json: async () => body });
	const ask = (get) => askItch('abc', { game: 5, apiKey: 'k', get });
	assert.equal(await ask(answer({ download_key: { id: 9, key: 'abc', game_id: 5 } })), 9);
	assert.equal(await ask(answer({ download_key: { id: 9, key: 'abc', game_id: 6 } })), null);
	assert.equal(await ask(answer({ errors: ['invalid download key'] }, 400)), null);
	await assert.rejects(ask(answer({ errors: ['invalid key'] }, 403)));
	await assert.rejects(ask(async () => ({ status: 502, json: async () => JSON.parse('<html>') })));
});
