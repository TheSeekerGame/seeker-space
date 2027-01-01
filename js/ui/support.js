// Giving something, what it brings, and everyone who did.

import { h, modal, toast } from '../studio.js';
import { SUPPORT } from '../config.js';
import { downloadKey } from '../claim.js';
import { button, icon, link, face, eyeMark, known, fill } from './parts.js';
import { card, openAccount } from './person.js';

const ON_ITS_WAY = 'Sent. It is confirmed in about 10 minutes.';

export function openSupport(page) {
	const { net, me, songs } = page;
	me.begin();
	const gave = !!net.supporters[me.pubkey];
	const input = h('input', { type: 'text', placeholder: 'the link', autocomplete: 'off', spellcheck: false, 'aria-label': 'your download link from itch.io' });
	const go = h('button', { class: 'btn', type: 'submit' }, 'confirm');
	const note = h('p', { class: 'small', role: 'status' }, me.claimed && !gave ? ON_ITS_WAY : '');
	const claim = async () => {
		const key = downloadKey(input.value, SUPPORT.page);
		if (!key) return (note.textContent = `This is not the link from itch.io. It begins with ${SUPPORT.page}/download/`);
		// The name is theirs from then on, so there has to be one.
		if (!me.name && !songs.ownName(me.pubkey)) return openAccount(page, claim);
		go.disabled = true;
		try {
			await net.claim(key);
			input.value = '';
			note.textContent = ON_ITS_WAY;
			page.update();
		} catch {
			toast('no answer from the network — try again');
		}
		go.disabled = false;
	};
	const name = songs.ownName(me.pubkey) ? songs.nameOf(me.pubkey) : me.name || 'you';
	const donate = (label) => h('a', { class: 'btn primary', href: SUPPORT.page, target: '_blank', rel: 'noopener' }, icon('heart'), label);
	const box = modal([
		card(page, me.pubkey, { gave: true, name, size: 84 }),
		h('h3', { class: 'perks' }, 'supporter perks:'),
		h('ul', { class: 'gifts' }, h('li', {}, 'your name becomes exclusive'), h('li', {}, 'the Seeker’s eye by your name'), h('li', {}, 'a ring of light around your picture'), h('li', {}, 'animated background'), h('li', {}, 'a place among the ', link(page, { supporters: true }, { onclick: undefined, class: 'to-list' }, 'supporters')), h('li', {}, 'future surprise freebies 👀')),
		...(gave || !net.takesClaims
			? [h('p', {}, gave ? 'All of it is yours for good. Thank you.' : ''), h('div', { class: 'actions left' }, donate(gave ? 'donate again' : 'donate on itch.io'))]
			: [
					h('ol', { class: 'steps' },
						h('li', {}, h('p', {}, 'Give as much as you like.'), donate('donate on itch.io')),
						h('li', {}, h('p', {}, 'itch.io gives you a download link, on the page and by email. Copy it.')),
						h('li', {}, h('p', {}, 'Paste it here.'), h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), claim()) }, input, go), note),
					),
				]),
		h('p', { class: 'small' }, 'Everything here is free and open. Your support keeps it going.'),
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
		fill(this.list, all.map(([pubkey]) => {
			const key = `${pubkey} ${known(page, pubkey)}`;
			if (!this.made.has(key)) this.made.set(key, link(page, { by: pubkey }, { class: 'one' }, face(page, pubkey, 76), h('span', {}, page.songs.nameOf(pubkey)), eyeMark(page, pubkey)));
			return this.made.get(key);
		}));
		if (this.any === !!all.length) return;
		this.any = !!all.length;
		this.free.replaceChildren(...(all.length ? [] : [h('p', { class: 'muted' }, 'nobody yet — be the first')]), button('heart', 'support', () => openSupport(page)));
	}
}
