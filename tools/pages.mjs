// A page of its own for each song, so that a link to it shows its cover and its name where
// links are shown as cards. Whoever opens it is taken to the song. Run by
// .github/workflows/site.yml once the site is put together:
//
//   node tools/pages.mjs site cards
//
// The first folder is the site; the second keeps the pictures from one time to the next.

import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as config from '../js/config.js';
import { Songs } from '../js/songs.js';
import { readJson } from './collect.mjs';
import { openPage } from './chrome.mjs';
import { startSite } from './serve.mjs';

const DATA = fileURLToPath(new URL('../data/', import.meta.url));
// Raised when cards look different from before, so that all of them are made again.
const LOOK = 1;
// What is not done by then is done the next time; until then a link has the common picture.
const MOST_MS = 240000;

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// What is on a card, and the name of its picture: another one when any of it changes.
export function cardOf(songs, song) {
	const card = { payload: song.payload, art: song.art, title: song.title, name: songs.nameOf(song.pubkey, song) };
	return { ...card, file: `${createHash('sha256').update(JSON.stringify([LOOK, card])).digest('hex').slice(0, 16)}.jpg` };
}

export function pageOf(song, card, { home = config.HOME, picture = null } = {}) {
	const title = escape(`${card.title} by ${card.name}`);
	const text = 'Play it, or make your own version.';
	const url = `${home}s/${song.key}/`;
	const image = picture ? `${url}${picture}` : `${home}og.png`;
	return `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>${title}</title>
		<meta name="description" content="${text}" />
		<meta name="theme-color" content="#000000" />
		<link rel="canonical" href="${url}" />
		<link rel="icon" href="../../favicon.png" />
		<meta property="og:type" content="music.song" />
		<meta property="og:site_name" content="SEEKER SPACE" />
		<meta property="og:url" content="${url}" />
		<meta property="og:title" content="${title}" />
		<meta property="og:description" content="${text}" />
		<meta property="og:image" content="${image}" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content="${title}" />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:site" content="@TheSeekerGame" />
		<meta name="twitter:title" content="${title}" />
		<meta name="twitter:description" content="${text}" />
		<meta name="twitter:image" content="${image}" />
		<style>body { background: #000; color: #ececef; font: 14px monospace; } a { color: inherit; }</style>
		<script>location.replace('../../?song=${song.key}');</script>
	</head>
	<body><a href="../../?song=${song.key}">${title}</a></body>
</html>
`;
}

// Makes the pictures that are not in `keep` yet, and says which there are.
async function draw(cards, keep, { software }) {
	await mkdir(keep, { recursive: true });
	const have = new Set(await readdir(keep));
	const wanted = new Set(cards.map((c) => c.file));
	for (const file of have) if (!wanted.has(file)) await rm(join(keep, file));
	const missing = cards.filter((c) => !have.has(c.file));
	if (!missing.length) return have;
	const end = Date.now() + MOST_MS;
	const site = await startSite();
	let page;
	try {
		page = await openPage(`${site.url}/seeker-space/tools/card.html`, { width: 1200, height: 630, software });
		while ((await page.run('document.title')) !== 'ready') {
			if (Date.now() > end || page.errors.length) throw new Error(`the card page does not open: ${page.errors.join(' ')}`);
			await new Promise((done) => setTimeout(done, 100));
		}
		for (const card of missing) {
			if (Date.now() > end) break;
			try {
				if (!(await page.run(`show(${JSON.stringify(card)})`))) throw new Error('nothing was drawn');
				await writeFile(join(keep, card.file), await page.photo());
				have.add(card.file);
			} catch (error) {
				console.log(`::warning::no card for ${JSON.stringify(card.title)}: ${error.message.split('\n')[0]}`);
			}
		}
	} finally {
		await page?.close();
		site.close();
	}
	return have;
}

export async function makePages({ copy, site, keep, editors = config.EDITORS, reserved = config.RESERVED, given = config.GIVEN, topic = config.TOPIC, software = false, home = config.HOME }) {
	const songs = new Songs({ topic, editors, reserved, given });
	songs.unpack(copy);
	const list = songs.newest().map((song) => ({ song, card: cardOf(songs, song) }));
	// A site without cards is better than none.
	const have = await draw(list.map((x) => x.card), keep, { software }).catch((error) => (console.log(`::warning::${error.message}`), new Set()));
	let pictures = 0;
	for (const { song, card } of list) {
		const folder = join(site, 's', song.key);
		await mkdir(folder, { recursive: true });
		const picture = have.has(card.file) ? card.file : null;
		if (picture) await copyFile(join(keep, picture), join(folder, picture)), pictures++;
		await writeFile(join(folder, 'index.html'), pageOf(song, card, { home, picture }));
	}
	return { pages: list.length, pictures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [site, keep] = process.argv.slice(2);
	const { pages, pictures } = await makePages({ copy: await readJson(`${DATA}songs.json`, {}), site, keep, topic: process.env.TOPIC || config.TOPIC, software: !!process.env.CI });
	console.log(`${pages} pages, ${pictures} with a card`);
	process.exit(0);
}
