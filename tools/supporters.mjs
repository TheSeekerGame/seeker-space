// Gives a number to whoever supported this on itch.io. They paste the download link itch
// gave them (js/claim.js); this asks itch whether it is real. The first is №1. What is kept
// in data/supporters.json is who has which number, and a mark by which the same link is
// known again: no names, no addresses, nothing from itch.
//
// Needs ITCH_API_KEY (itch.io → settings → API keys) and CLAIM_SECRET, the other half of
// CLAIM_KEY in js/config.js, both as secrets of the repository.

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as config from '../js/config.js';
import { Relays } from '../js/nostr/relays.js';
import { isTrue, tagOf } from '../js/nostr/event.js';
import { sha256, toHex } from '../js/nostr/secp.js';
import { KIND } from '../js/songs.js';
import { unseal, CLAIM_MARK } from '../js/claim.js';
import { readJson } from './collect.mjs';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
// At most this many questions to itch in one go.
const MOST = 60;
const KEPT = 1000;

// The key of one purchase as itch knows it. Null if it is not one; throws if itch did not
// say.
export async function askItch(key, { game, apiKey, get = fetch }) {
	const answer = await get(`https://api.itch.io/games/${game}/download_keys?download_key=${encodeURIComponent(key)}`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000) });
	const { download_key: found, errors } = await answer.json().catch(() => ({}));
	// Anything but a plain no is trouble with the asking: a wrong API key, too many questions.
	if (!found && !errors?.includes('invalid download key')) throw new Error(`itch.io answered ${answer.status}: ${errors?.join(', ') || 'nothing'}`);
	return found && found.game_id === game && found.key === key ? found.id : null;
}

// Goes through claims, oldest first. `ask` tells whether a link is real.
export async function settle({ claims, supporters = {}, refused = [], secret, ask }) {
	const people = structuredClone(supporters);
	const no = new Set(refused);
	let left = MOST;
	let trouble = null;
	for (const claim of [...claims].sort((a, b) => a.created_at - b.created_at)) {
		if (no.has(claim.id) || people[claim.pubkey]?.at >= claim.created_at || !(await isTrue(claim))) continue;
		if (left-- <= 0) break;
		const key = await unseal(claim.content, claim.pubkey, secret);
		let id = null;
		try {
			id = key && (await ask(key));
		} catch (error) {
			trouble = error;
			break;
		}
		if (!id) {
			no.add(claim.id);
			continue;
		}
		const mark = toHex(await sha256(new TextEncoder().encode(`${secret} ${id}`))).slice(0, 24);
		// A link that was used before takes its number along: a new device, or a lost key.
		const before = Object.entries(people).find(([, p]) => p.id === mark);
		if (before) delete people[before[0]];
		const n = before?.[1].n ?? people[claim.pubkey]?.n ?? Math.max(0, ...Object.values(people).map((p) => p.n)) + 1;
		people[claim.pubkey] = { n, at: claim.created_at, id: mark };
	}
	return { supporters: people, refused: [...no].slice(-KEPT), trouble };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { ITCH_API_KEY: apiKey, CLAIM_SECRET: secret } = process.env;
	if (!apiKey || !secret) {
		console.log('no supporters checked: ITCH_API_KEY or CLAIM_SECRET is missing');
		process.exit(0);
	}
	const relays = new Relays(config.RELAYS);
	const claims = (await relays.ask([{ kinds: [KIND.song], '#t': [`${config.TOPIC}-claim`], limit: 500 }])).filter((e) => tagOf(e, 'd') === CLAIM_MARK);
	relays.close();
	const supporters = await readJson(`${DATA}supporters.json`, {});
	const refused = await readJson(`${DATA}refused.json`, []);
	const ask = (key) => askItch(key, { game: config.SUPPORT.game, apiKey });
	const after = await settle({ claims, supporters, refused, secret, ask });
	// Asked about a link that cannot be, itch says a plain no, if it takes our key at all.
	after.trouble ||= await ask('a-link-that-cannot-be').then(() => null, (error) => error);
	const text = (x) => `${JSON.stringify(x, null, '\t')}\n`;
	if (text(after.supporters) !== text(supporters)) await writeFile(`${DATA}supporters.json`, text(after.supporters));
	if (text(after.refused) !== text(refused)) await writeFile(`${DATA}refused.json`, text(after.refused));
	console.log(`${claims.length} claims, ${Object.keys(after.supporters).length} supporters`);
	// Said aloud, so that a wrong key for itch does not go unnoticed.
	console.log(after.trouble ? `::warning::${after.trouble.message}` : 'itch.io answers');
	process.exit(0);
}
