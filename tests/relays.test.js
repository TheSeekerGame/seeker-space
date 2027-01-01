import test from 'node:test';
import assert from 'node:assert/strict';
import { startRelay } from '../tools/relay.mjs';
import { Relays } from '../js/nostr/relays.js';
import { signEvent } from '../js/nostr/event.js';
import { newSecret } from '../js/nostr/secp.js';

test('what is published is found, by others and later, even if a relay is away', async () => {
	const [a, b] = await Promise.all([startRelay(), startRelay()]);
	const me = new Relays([a.url, 'ws://127.0.0.1:9', b.url]);
	const other = new Relays([b.url]);
	const heard = [];
	other.listen([{ kinds: [30078], '#t': ['x'] }], { onEvent: (e) => heard.push(e.id) });
	const secret = newSecret();
	const event = await signEvent({ kind: 30078, tags: [['d', 'one'], ['t', 'x']], content: 'long '.repeat(20000) }, secret);
	const { took } = await me.publish(event, { all: true });
	assert.equal(took.length, 2);
	assert.deepEqual((await me.ask([{ kinds: [30078], '#t': ['x'] }])).map((e) => e.id), [event.id]);
	assert.deepEqual(heard, [event.id]);
	// A false one is refused, and said to be.
	assert.deepEqual((await me.publish({ ...event, content: 'x' })).took, []);
	me.close();
	other.close();
	a.close();
	b.close();
});
