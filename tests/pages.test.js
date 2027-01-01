// Pages of songs: what somebody wrote stays text, and a page is there without its picture.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardOf, makePages, pageOf } from '../tools/pages.mjs';
import { signEvent } from '../js/nostr/event.js';
import { newSecret, publicKey } from '../js/nostr/secp.js';
import { HIDDEN, KIND, Songs, songDraft } from '../js/songs.js';

const topic = 'test';
const [ana, editor] = [newSecret(), newSecret()];
const editors = [publicKey(editor)];

async function some() {
	const songs = new Songs({ topic, editors });
	for (const [mark, title] of [['aaaa1', '"><script>alert(1)</script>'], ['aaaa2', 'fog & rain'], ['aaaa3', 'hidden one']]) assert.ok(songs.take(await signEvent(songDraft({ topic, mark, payload: 'g10.3.dx.1aaaa', title, name: "ana's" }), ana)));
	assert.ok(songs.take(await signEvent({ kind: KIND.list, tags: [['d', HIDDEN], ['a', `${KIND.song}:${publicKey(ana)}:aaaa3`]] }, editor)));
	return songs;
}

test('a title cannot be more than text', async () => {
	const songs = await some();
	const song = songs.newest().find((s) => s.title.includes('script'));
	const page = pageOf(song, cardOf(songs, song), { picture: 'x.jpg' });
	assert.equal(page.match(/<script/g).length, 1);
	assert.ok(!page.includes('alert(1)</'));
	assert.ok(page.includes(`location.replace('../../?song=${song.key}')`));
	assert.ok(page.includes(`/s/${song.key}/x.jpg"`));
});

test('another title, cover, or name is another picture', async () => {
	const songs = await some();
	const [song] = songs.newest();
	const file = cardOf(songs, song).file;
	assert.equal(cardOf(songs, { ...song }).file, file);
	assert.notEqual(cardOf(songs, { ...song, title: 'x' }).file, file);
	assert.notEqual(cardOf(songs, { ...song, art: 'a2.c1' }).file, file);
});

test('every song that is not hidden has a page, and pictures are kept and cleared', async () => {
	const songs = await some();
	const place = await mkdtemp(join(tmpdir(), 'pages-'));
	const [site, keep] = [join(place, 'site'), join(place, 'cards')];
	await mkdir(keep);
	const cards = songs.newest().map((s) => cardOf(songs, s).file);
	// All are there already, so no browser is needed; one is of nothing any more.
	for (const file of [...cards, 'old.jpg']) await writeFile(join(keep, file), file);
	const copy = JSON.parse(JSON.stringify(songs.pack()));
	assert.deepEqual(await makePages({ copy, site, keep, editors, topic }), { pages: 2, pictures: 2 });
	assert.deepEqual((await readdir(keep)).sort(), [...cards].sort());
	for (const song of songs.newest()) {
		const html = await readFile(join(site, 's', song.key, 'index.html'), 'utf8');
		const file = /og:image" content="[^"]*\/([^"/]+)"/.exec(html)[1];
		assert.equal(await readFile(join(site, 's', song.key, file), 'utf8'), file);
	}
	await rm(place, { recursive: true });
});
