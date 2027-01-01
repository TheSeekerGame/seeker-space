// A relay in memory, for trying the page and testing it without the real ones. It knows as
// much of NIP-01 as the page asks for, and forgets everything when it stops.

import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { isTrue, addressOf, tagOf } from '../js/nostr/event.js';

const replaces = (kind) => kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000) || (kind >= 30000 && kind < 40000);

function fits(event, filter) {
	return Object.entries(filter).every(([key, want]) =>
		key === 'ids' ? want.includes(event.id)
		: key === 'kinds' ? want.includes(event.kind)
		: key === 'authors' ? want.includes(event.pubkey)
		: key === 'since' ? event.created_at >= want
		: key === 'until' ? event.created_at <= want
		: key[0] === '#' ? event.tags.some((t) => t[0] === key.slice(1) && want.includes(t[1]))
		: true,
	);
}

// The text frames in `data`, and what is left of it.
function unframe(data) {
	const out = [];
	while (data.length >= 2) {
		const op = data[0] & 15;
		let size = data[1] & 127;
		let at = 2;
		if (size === 126) [size, at] = [data.length < 4 ? Infinity : data.readUInt16BE(2), 4];
		else if (size === 127) [size, at] = [data.length < 10 ? Infinity : Number(data.readBigUInt64BE(2)), 10];
		if (data.length < at + 4 + size) break;
		const mask = data.subarray(at, at + 4);
		const body = Buffer.from(data.subarray(at + 4, at + 4 + size));
		for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
		out.push([op, body.toString()]);
		data = data.subarray(at + 4 + size);
	}
	return [out, data];
}

function frame(text, op = 1) {
	const body = Buffer.from(text);
	const head = body.length < 126 ? Buffer.from([128 | op, body.length]) : body.length < 65536 ? Buffer.from([128 | op, 126, body.length >> 8, body.length & 255]) : Buffer.from([128 | op, 127, 0, 0, 0, 0, ...[24, 16, 8, 0].map((s) => (body.length >>> s) & 255)]);
	return Buffer.concat([head, body]);
}

export function startRelay(port = 0) {
	const events = [];
	const clients = new Set();
	const server = createServer((req, res) => res.end('a relay'));
	server.on('upgrade', (req, socket) => {
		const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
		socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
		const client = { subs: new Map(), send: (m) => socket.writable && socket.write(frame(JSON.stringify(m))) };
		clients.add(client);
		let held = Buffer.alloc(0);
		socket.on('data', async (data) => {
			const [frames, rest] = unframe(Buffer.concat([held, data]));
			held = rest;
			for (const [op, text] of frames) {
				if (op === 8) socket.end(frame('', 8));
				if (op !== 1) continue;
				const [type, id, ...filters] = JSON.parse(text);
				if (type === 'CLOSE') client.subs.delete(id);
				else if (type === 'REQ') {
					client.subs.set(id, filters);
					const found = new Set(filters.flatMap((f) => events.filter((e) => fits(e, f)).sort((a, b) => b.created_at - a.created_at).slice(0, f.limit ?? 5000)));
					for (const e of found) client.send(['EVENT', id, e]);
					client.send(['EOSE', id]);
				} else if (type === 'EVENT') {
					const event = id;
					if (!(await isTrue(event))) {
						client.send(['OK', event?.id, false, 'invalid: signature']);
						continue;
					}
					if (replaces(event.kind)) {
						const old = events.findIndex((e) => e.kind === event.kind && e.pubkey === event.pubkey && tagOf(e, 'd') === tagOf(event, 'd'));
						if (old >= 0) events.splice(old, 1);
					}
					if (event.kind === 5) {
						const gone = new Set(event.tags.map((t) => t[1]));
						for (let i = events.length - 1; i >= 0; i--) if (events[i].pubkey === event.pubkey && (gone.has(events[i].id) || gone.has(addressOf(events[i])))) events.splice(i, 1);
					}
					events.push(event);
					client.send(['OK', event.id, true, '']);
					for (const c of clients) for (const [sub, list] of c.subs) if (list.some((f) => fits(event, f))) c.send(['EVENT', sub, event]);
				}
			}
		});
		const leave = () => clients.delete(client);
		socket.on('close', leave);
		socket.on('error', leave);
	});
	return new Promise((resolve) =>
		server.listen(port, '127.0.0.1', () =>
			resolve({
				url: `ws://127.0.0.1:${server.address().port}`,
				events,
				close: () => {
					server.closeAllConnections();
					server.close();
				},
			}),
		),
	);
}
