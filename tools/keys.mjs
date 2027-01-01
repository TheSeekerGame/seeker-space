// Makes the two keys a copy of SEEKER SPACE needs, in .keys/, which git leaves alone:
//   house.txt   whoever pastes it on the page (you → another device) is its editor
//   claims.txt  CLAIM_SECRET, a secret of the repository (tools/supporters.mjs)
// and prints the public halves, for js/config.js. Keys that are there are kept.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { newSecret, publicKey } from '../js/nostr/secp.js';
import { encodeKey, decodeKey } from '../js/nostr/bech32.js';
import { newClaimKeys } from '../js/claim.js';

const PLACE = fileURLToPath(new URL('../.keys/', import.meta.url));
await mkdir(PLACE, { recursive: true, mode: 0o700 });
const once = async (name, make) => {
	try {
		return (await readFile(PLACE + name, 'utf8')).trim();
	} catch {
		const text = await make();
		await writeFile(PLACE + name, `${text}\n`, { mode: 0o600, flag: 'wx' });
		return text;
	}
};
const house = await once('house.txt', () => encodeKey('nsec', newSecret()));
console.log(`EDITORS    ${publicKey(decodeKey('nsec', house))}`);
let open = null;
await once('claims.txt', async () => {
	const pair = await newClaimKeys();
	open = pair.open;
	await writeFile(`${PLACE}claims.open.txt`, `${open}\n`);
	return pair.secret;
});
console.log(`CLAIM_KEY  ${open || (await readFile(`${PLACE}claims.open.txt`, 'utf8')).trim()}`);
