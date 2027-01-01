// Names: first come, first served, and nobody can pass for somebody else. Reports as well.

import test from 'node:test';
import assert from 'node:assert/strict';
import { signEvent } from '../js/nostr/event.js';
import { newSecret, publicKey } from '../js/nostr/secp.js';
import { HIDDEN, KIND, Songs, lookOf, profileDraft, songDraft } from '../js/songs.js';

const topic = 'test';
const now = Math.floor(Date.now() / 1000);
const DAY = 86400;
const [ana, bo, cy, editor] = Array.from({ length: 4 }, newSecret);
const who = (secret) => publicKey(secret);
const make = () => new Songs({ topic, editors: [who(editor)], reserved: ['SEEKER SPACE'] });
let n = 0;
const song = async (secret, name, at) => signEvent({ ...songDraft({ topic, mark: `mark${++n}`, payload: 'g10.3.dx.1aaaa', title: 't', name }), created_at: at }, secret);
const profile = async (secret, name, at) => signEvent({ ...profileDraft({ topic, name }), created_at: at }, secret);
const copy = (songs) => {
	const other = make();
	other.unpack(JSON.parse(JSON.stringify(songs.pack())));
	return other;
};

test('names that look the same are the same', () => {
	for (const like of ['seeker space', 'SEEKER-SPACE', 'Ѕеекеr ѕрасе', 'sééker spaçe']) assert.equal(lookOf(like), lookOf('SEEKER SPACE'), like);
	assert.equal(lookOf('Audi0'), lookOf('audio'));
	assert.notEqual(lookOf('か'), lookOf('が'));
	assert.equal(lookOf('🌫️ !'), '');
});

test('whoever was there first has the name, however early others say they were', async () => {
	let songs = make();
	songs.take(await song(ana, 'Anna', now - 100));
	assert.ok(!songs.isFree('anna', who(bo)), 'taken before the copy says so');
	assert.ok(songs.isFree('anna', who(ana)));
	songs.settleNames(now);
	songs = copy(songs);
	songs.take(await song(bo, 'ANNA', now - 90 * DAY));
	songs.settleNames(now);
	assert.equal(songs.holderOf('anna'), who(ana));
	assert.equal(songs.nameOf(who(ana)), 'Anna');
	assert.equal(songs.nameOf(who(bo)), `ANNA ·${who(bo).slice(0, 4)}`);
	const before = JSON.stringify(songs.pack());
	const same = copy(songs);
	same.settleNames(now + 60);
	assert.equal(JSON.stringify(same.pack()), before, 'the same again is no change');
});

test('a name given up is free a month later; one without a song does not last', async () => {
	const songs = make();
	songs.take(await song(ana, 'mist', now - 50));
	songs.settleNames(now);
	songs.take(await profile(ana, 'fog', now - 10));
	songs.settleNames(now);
	assert.equal(songs.holderOf('fog'), who(ana));
	assert.ok(!songs.isFree('mist', who(bo)));
	songs.settleNames(now + 31 * DAY);
	assert.ok(songs.isFree('mist', who(bo)));
	songs.take(await profile(cy, 'rain', now));
	songs.settleNames(now);
	assert.equal(songs.holderOf('rain'), who(cy));
	songs.settleNames(now + 31 * DAY);
	songs.settleNames(now + 62 * DAY);
	assert.equal(songs.holderOf('rain'), null);
});

test('some names are kept for the house, and the hidden keep none', async () => {
	const songs = make();
	songs.take(await song(bo, 'Seeker Space', now - 50));
	songs.take(await song(cy, 'cy', now - 50));
	songs.settleNames(now);
	assert.equal(songs.holderOf('seeker space'), who(editor));
	assert.match(songs.nameOf(who(bo)), /·/);
	songs.take(await signEvent({ kind: KIND.list, tags: [['d', HIDDEN], ['p', who(cy)]] }, editor));
	songs.settleNames(now);
	assert.equal(songs.holderOf('cy'), null);
	assert.equal(songs.nameOf('f'.repeat(64)), 'someone');
});

test('a name can be handed to whom it belongs to', async () => {
	const songs = new Songs({ topic, editors: [who(editor)], given: { 'Big Artist': who(ana) } });
	songs.take(await song(bo, 'big artist', now - 500));
	songs.take(await song(ana, 'Big Artist', now - 5));
	songs.settleNames(now);
	assert.deepEqual([songs.nameOf(who(ana)), songs.nameOf(who(bo))], ['Big Artist', `big artist ·${who(bo).slice(0, 4)}`]);
});

test('reports are counted by person, until hidden or looked at', async () => {
	const songs = make();
	const bad = await song(bo, 'bo', now - 50);
	songs.take(bad);
	const address = `${KIND.song}:${who(bo)}:${bad.tags[0][1]}`;
	const report = async (secret, at) => signEvent({ kind: KIND.report, tags: [['p', who(bo), 'spam'], ['a', address, 'spam'], ['t', topic]], created_at: at }, secret);
	for (const e of [await report(ana, now - 9), await report(ana, now - 8), await report(cy, now - 7)]) songs.take(e);
	const [r] = songs.reported();
	assert.deepEqual([r.about, r.by.size, [...r.types]], [address, 2, ['spam']]);
	assert.equal(songs.reported({ [address]: now - 7 }).length, 0);
	assert.equal(JSON.stringify(songs.pack()).includes('1984'), false, 'not in the copy everyone loads');
	songs.take(await signEvent({ kind: KIND.list, tags: [['d', HIDDEN], ['a', address]] }, editor));
	assert.equal(songs.reported().length, 0);
});
