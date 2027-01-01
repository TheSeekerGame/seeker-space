// Keeps a copy of everything published in data/songs.json. The page opens with it at once,
// and a song stays even if every relay has dropped it. Run by .github/workflows/site.yml a
// few times an hour; by hand:  npm run collect

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as config from '../js/config.js';
import { Relays } from '../js/nostr/relays.js';
import { isTrue } from '../js/nostr/event.js';
import { Songs, KIND, PICKS, HIDDEN } from '../js/songs.js';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const OVERLAP_S = 3 * 86400;
const PAGE = 500;
// The copy is one file that everyone loads. Beyond this it has to be more than one.
const MOST = 5000;
const MOST_EACH = 300;

export async function readJson(file, otherwise) {
	try {
		return JSON.parse(await readFile(file, 'utf8'));
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
		return otherwise;
	}
}

// Asks until there is nothing older: a relay tells only so much at a time.
export async function askAll(relays, filter) {
	const found = new Map();
	let until;
	for (let round = 0; round < 40; round++) {
		const some = await relays.ask([{ ...filter, limit: PAGE, ...(until ? { until } : {}) }]);
		const before = found.size;
		for (const e of some) found.set(e.id, e);
		if (some.length < PAGE || found.size === before) break;
		until = Math.min(...some.map((e) => e.created_at));
	}
	return [...found.values()];
}

// One line for each thing, so that what changed can be read.
export function asText(pack) {
	const lines = (value) => (Array.isArray(value) ? `[\n${value.map((v) => JSON.stringify(v)).join(',\n')}\n]` : value && typeof value === 'object' ? `{\n${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}` : JSON.stringify(value));
	return `{\n${Object.entries(pack).map(([k, v]) => `${JSON.stringify(k)}:${lines(v)}`).join(',\n')}\n}\n`;
}

// Whether there was anything new.
export async function collect({ relays, topic, editors, reserved = [], given = {}, supporters = {}, copy }) {
	const songs = new Songs({ topic, editors, reserved, given });
	if (copy) songs.unpack(copy);
	const { at: _, ...pack } = copy || {};
	const before = JSON.stringify({ topic, ...songs.pack() });
	const since = copy?.at ? { since: copy.at - OVERLAP_S } : {};
	const events = (
		await Promise.all([
			askAll(relays, { kinds: [KIND.song], '#t': [topic], ...since }),
			askAll(relays, { kinds: [KIND.song], '#t': [`${topic}-profile`], ...since }),
			askAll(relays, { kinds: [KIND.like, KIND.gone], '#t': [topic], ...since }),
			editors.length ? relays.ask([{ kinds: [KIND.list], authors: editors, '#d': [PICKS, HIDDEN] }]) : [],
		])
	).flat();
	const have = new Set([...songs.songs.values()].map((s) => s.event.id));
	let taken = 0;
	for (const event of events.sort((a, b) => a.created_at - b.created_at)) if (!have.has(event.id) && (await isTrue(event)) && songs.take(event)) taken++;
	// What people call themselves elsewhere on Nostr, if they do.
	const people = [...new Set([...songs.songs.values()].map((s) => s.pubkey))];
	for (let i = 0; i < people.length; i += 200) for (const event of await relays.ask([{ kinds: [KIND.name], authors: people.slice(i, i + 200) }])) if (await isTrue(event)) songs.take(event);
	trim(songs);
	songs.settleNames(supporters);
	const now = { topic, ...songs.pack() };
	return { changed: JSON.stringify(now) !== before || !pack.songs, taken, pack: { at: Math.floor(Date.now() / 1000), ...now } };
}

// Picks stay; of the rest the newest.
function trim(songs) {
	const picks = songs.listed(PICKS);
	const each = new Map();
	let all = 0;
	for (const song of songs.newest()) {
		const n = (each.get(song.pubkey) || 0) + 1;
		each.set(song.pubkey, n);
		if (picks.has(song.address) || (n <= MOST_EACH && ++all <= MOST)) continue;
		songs.songs.delete(song.key);
		songs.byAddress.delete(song.address);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const list = (name, otherwise) => process.env[name]?.split(',') || otherwise;
	const topic = process.env.TOPIC || config.TOPIC;
	const relays = new Relays(list('RELAYS', config.RELAYS));
	const file = `${DATA}songs.json`;
	const { changed, taken, pack } = await collect({ relays, topic, editors: list('EDITORS', config.EDITORS), reserved: config.RESERVED, given: config.GIVEN, supporters: await readJson(`${DATA}supporters.json`, {}), copy: await readJson(file, null) });
	relays.close();
	if (changed) await writeFile(file, asText(pack));
	console.log(`${pack.songs.length} songs, ${taken} new things${changed ? '' : ', nothing changed'}`);
	process.exit(0);
}
