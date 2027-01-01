// Giving something, what it brings, and everyone who did.

import { h, modal, toast } from '../studio.js';
import { SUPPORT } from '../config.js';
import { downloadKey } from '../claim.js';
import { button, link, face, numberMark, known, fill } from './parts.js';
import { card } from './person.js';

const nextNumber = (supporters) => Math.max(0, ...Object.values(supporters).map((s) => s.n)) + 1;

export function openSupport(page) {
	const { net, me, songs } = page;
	me.begin();
	const number = net.supporters[me.pubkey]?.n;
	const input = h('input', { type: 'text', placeholder: `${SUPPORT.page}/download/…`, autocomplete: 'off', spellcheck: false, 'aria-label': 'your download link from itch.io' });
	const go = h('button', { class: 'btn', type: 'submit' }, 'get my number');
	const note = h('p', { class: 'small', role: 'status' }, me.claimed && !number ? 'Your link was sent. The number is here within an hour.' : '');
	const claim = async () => {
		const key = downloadKey(input.value, SUPPORT.page);
		if (!key) return (note.textContent = 'This is not the link from itch.io. It is on the page after you pay, and in their email.');
		go.disabled = true;
		try {
			await net.claim(key);
			input.value = '';
			note.textContent = 'Sent. The number is here within an hour.';
			page.update();
		} catch {
			toast('no answer from the network — try again');
		}
		go.disabled = false;
	};
	const name = songs.nameOf(me.pubkey);
	const shown = number || nextNumber(net.supporters);
	const box = modal([
		card(page, me.pubkey, { number: shown, name: name === 'someone' ? me.name || 'you' : name, size: 84 }),
		h('ul', { class: 'gifts' }, h('li', {}, h('b', {}, `№${shown}`), number ? ' yours for good' : ' by your name, for good'), h('li', {}, 'a ring of light around your picture'), h('li', {}, 'a background that moves'), h('li', {}, 'a place among the ', link(page, { supporters: true }, { onclick: undefined, class: 'to-list' }, 'supporters'))),
		h('div', { class: 'actions left' }, h('a', { class: 'btn primary', href: SUPPORT.page, target: '_blank', rel: 'noopener' }, number ? 'donate again' : 'donate on itch.io')),
		...(number || !net.takesClaims ? [] : [h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), claim()) }, input, go), h('p', { class: 'small' }, 'After you pay, paste the download link you get.'), note]),
		h('p', { class: 'small' }, 'Everything here is free and open. This keeps it going.'),
	]);
	box.box.classList.add('wide');
	box.box.querySelector('.to-list').addEventListener('click', () => box.close());
}

export class SupportersView {
	constructor(page) {
		this.page = page;
		this.title = 'supporters';
		this.list = h('section', { class: 'people' });
		this.free = h('div', { class: 'free' });
		this.el = h('div', { class: 'supporters' }, h('h1', {}, 'supporters'), this.list, this.free);
		this.made = new Map();
	}

	update() {
		const { page } = this;
		const all = Object.entries(page.net.supporters).sort(([, a], [, b]) => a.n - b.n);
		fill(this.list, all.map(([pubkey, { n }]) => {
			const key = `${pubkey} ${known(page, pubkey)}`;
			if (!this.made.has(key)) this.made.set(key, link(page, { by: pubkey }, { class: 'one' }, face(page, pubkey, 76), h('span', {}, page.songs.nameOf(pubkey)), numberMark(n)));
			return this.made.get(key);
		}));
		const next = nextNumber(page.net.supporters);
		if (next === this.next) return;
		this.next = next;
		this.free.replaceChildren(h('p', { class: 'muted' }, `№${next} is free`), button('heart', 'support', () => openSupport(page)));
	}
}
