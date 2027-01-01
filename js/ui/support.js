// Giving something, and the number that comes with it.

import { h, modal, toast } from '../studio.js';
import { SUPPORT } from '../config.js';
import { downloadKey } from '../claim.js';

export function openSupport(page) {
	const { net, me } = page;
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
	modal(
		[
			h('h2', {}, number ? `supporter №${number}` : 'support'),
			h('p', {}, 'Everything here is free, and stays free. Donations pay for the time it takes.'),
			h('div', { class: 'actions left' }, h('a', { class: 'btn primary', href: SUPPORT.page, target: '_blank', rel: 'noopener' }, 'donate on itch.io')),
			...(number || !net.takesClaims ? [] : [h('p', {}, 'Then paste the download link you get, and a supporter number goes by your name.'), h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), claim()) }, input, go), note]),
		],
	);
}
