// Serves the page as it is online, next to the studio it takes its sound from, with a relay
// of its own:
//
//   npm start            http://127.0.0.1:8480/seeker-space/?topic=seeker-space&relays=ws://127.0.0.1:8481
//
// At the root it is as on its own domain: this page, with the studio and SEEKER ART as folders.
// Those two are looked for beside this folder.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRelay } from './relay.mjs';

const here = resolve(fileURLToPath(new URL('..', import.meta.url)));
const beside = (...names) => names.map((n) => resolve(here, '..', n)).find(existsSync);
const art = process.env.SEEKER_ART || beside('seeker-art');
const studio = beside('seeker-audio', 'SeekerAudio');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

export function startSite(port = 0) {
	const server = createServer(async (req, res) => {
		try {
			const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
			let [, site, ...rest] = path.split('/');
			const root = site === 'seeker-audio' ? studio : site === 'seeker-art' ? art : here;
			if (root === here && site !== 'seeker-space') rest = [site, ...rest];
			if (!root || rest.some((p) => p.startsWith('.'))) throw new Error('not here');
			let file = join(root, ...rest);
			if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
			res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
			res.end(await readFile(file));
		} catch {
			res.writeHead(404).end('not found');
		}
	});
	return new Promise((done) => server.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	if (!studio) console.log('The studio is not beside this folder: git clone https://github.com/TheSeekerGame/seeker-audio ../seeker-audio');
	const relay = await startRelay(8481);
	const site = await startSite(8480);
	console.log(`${site.url}/seeker-space/?topic=seeker-space&relays=${relay.url}`);
}
