// Talks to several relays at once. Each keeps what it is sent, or not, as it likes; what
// one has lost another may still have.

import { isEvent } from './event.js';

const PATIENCE_MS = 7000;
const RETRY_MS = [1500, 4000, 10000, 30000];

class Relay {
	constructor(url, pool) {
		this.url = url;
		this.pool = pool;
		this.tries = 0;
		this.waiting = new Map();
		this.open();
	}

	open() {
		this.up = new Promise((resolve) => {
			let ws;
			try {
				ws = new WebSocket(this.url);
			} catch {
				return resolve(false);
			}
			this.ws = ws;
			const late = setTimeout(() => {
				resolve(false);
				ws.close();
			}, PATIENCE_MS);
			ws.onopen = () => {
				clearTimeout(late);
				this.tries = 0;
				resolve(true);
				for (const [id, sub] of this.pool.subs) this.send(['REQ', id, ...sub.filters]);
			};
			ws.onmessage = ({ data }) => this.receive(data);
			ws.onerror = () => {};
			ws.onclose = () => {
				clearTimeout(late);
				resolve(false);
				for (const sub of this.pool.subs.values()) this.pool.finished(sub, this);
				for (const done of this.waiting.values()) done(false);
				this.waiting.clear();
				if (this.pool.closed) return;
				this.again = setTimeout(() => this.open(), RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]);
			};
		});
	}

	send(message) {
		if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(message));
	}

	receive(data) {
		let message;
		try {
			message = JSON.parse(data);
		} catch {
			return;
		}
		if (!Array.isArray(message)) return;
		const [type, id, body, note] = message;
		const sub = this.pool.subs.get(id);
		if (type === 'EVENT' && sub && isEvent(body)) sub.onEvent(body, this.url);
		else if ((type === 'EOSE' || type === 'CLOSED') && sub) this.pool.finished(sub, this);
		else if (type === 'OK') {
			this.waiting.get(id)?.(body === true, note);
			this.waiting.delete(id);
		}
	}
}

export class Relays {
	constructor(urls) {
		this.subs = new Map();
		this.count = 0;
		this.closed = false;
		this.list = urls.map((url) => new Relay(url, this));
	}

	// Asks every relay, and goes on listening. `onEvent` is told of each event, perhaps more
	// than once; `onDone` once all have told what they had, or had their time.
	listen(filters, { onEvent, onDone } = {}) {
		const id = `p${++this.count}`;
		const sub = { id, filters, onEvent, onDone, left: new Set(this.list) };
		this.subs.set(id, sub);
		for (const relay of this.list) relay.send(['REQ', id, ...filters]);
		sub.timer = setTimeout(() => this.done(sub), PATIENCE_MS);
		return () => {
			clearTimeout(sub.timer);
			this.subs.delete(id);
			for (const relay of this.list) relay.send(['CLOSE', id]);
		};
	}

	// Everything there is for a question, once.
	async ask(filters) {
		const found = new Map();
		await new Promise((resolve) => {
			const stop = this.listen(filters, {
				onEvent: (e) => found.set(e.id, e),
				onDone: () => {
					stop();
					resolve();
				},
			});
		});
		return [...found.values()];
	}

	finished(sub, relay) {
		sub.left.delete(relay);
		if (!sub.left.size) this.done(sub);
	}

	done(sub) {
		if (sub.over) return;
		sub.over = true;
		clearTimeout(sub.timer);
		sub.onDone?.();
	}

	// Sends an event to all of them. Resolves with the relays that took it as soon as one
	// has, or with none once all have refused.
	async publish(event, { all = false } = {}) {
		const took = [];
		const notes = [];
		const each = this.list.map(async (relay) => {
			if (!(await relay.up)) return;
			const ok = await new Promise((resolve) => {
				const late = setTimeout(() => resolve(false), PATIENCE_MS);
				relay.waiting.set(event.id, (yes, note) => {
					clearTimeout(late);
					if (note) notes.push(`${relay.url}: ${note}`);
					resolve(yes);
				});
				relay.send(['EVENT', event]);
			});
			if (!ok) throw new Error('refused');
			took.push(relay.url);
			return relay.url;
		});
		if (all) await Promise.allSettled(each);
		else await Promise.any(each.map((p) => p.then((url) => url || Promise.reject(new Error('away'))))).catch(() => {});
		return { took, notes };
	}

	close() {
		this.closed = true;
		for (const relay of this.list) {
			clearTimeout(relay.again);
			relay.ws?.close();
		}
	}
}
