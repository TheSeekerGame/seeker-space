// What is fine here and what is not, and telling the editors about the rest.

import { h, modal, toast, iconEl } from '../studio.js';
import { HIDDEN } from '../songs.js';
import { FOLLOW } from '../config.js';
import { button, link, person, ago, many } from './parts.js';

const NO_ANSWER = 'no answer from the network — try again';
// As in NIP-56, so that other Nostr programs understand them too.
const REASONS = [['spam', 'spam'], ['impersonation', 'pretends to be someone'], ['profanity', 'hate or threats'], ['illegal', 'illegal'], ['other', 'something else']];

export function openRules() {
	modal([
		h('h2', {}, 'rules'),
		h('ul', { class: 'plain' },
			h('li', {}, 'Only what is yours: no stolen songs, names, or pictures.'),
			h('li', {}, 'No hate, no threats, nothing illegal, no spam.'),
			h('li', {}, 'Others may remix what you publish, naming you.'),
			h('li', {}, 'What you publish is public. Copies may stay after you remove it.'),
		),
		h('p', {}, 'What breaks the rules gets hidden. If you see it, press report, or write to ', h('a', { class: 'out', href: FOLLOW, target: '_blank', rel: 'noopener' }, '@TheSeekerGame'), '.'),
	]);
}

// `about` is { song } or { pubkey }.
export function openReport(page, { song = null, pubkey = song.pubkey }) {
	const send = async (type) => {
		box.close();
		try {
			await page.net.report({ song, pubkey, type });
			toast('reported — thank you');
		} catch {
			toast(NO_ANSWER);
		}
	};
	const box = modal([
		h('h2', {}, `report ${song ? song.title : page.songs.nameOf(pubkey)}`),
		h('div', { class: 'actions left' }, ...REASONS.map(([type, label]) => button(null, label, () => send(type)))),
		h('p', { class: 'small' }, h('button', { class: 'out', type: 'button', onclick: () => (box.close(), openRules()) }, 'rules')),
	]);
}

// For editors: everything reported that is not hidden yet, the most reported first.
export class ReportsView {
	constructor(page) {
		this.page = page;
		this.title = 'reports';
		this.list = h('section', { class: 'reports' });
		this.note = h('p', { class: 'empty' });
		this.el = h('div', {}, h('h1', { class: 'over' }, 'reports'), this.list, this.note);
	}

	update() {
		const { page } = this;
		const { net, songs } = page;
		const all = net.isEditor ? songs.reported(page.me.looked) : [];
		const key = JSON.stringify(all.map((r) => [r.about, r.by.size]));
		this.note.textContent = all.length ? '' : net.isEditor ? 'nothing was reported' : 'only for editors';
		if (key === this.key) return;
		this.key = key;
		const hide = (tag, value) => () => net.list(HIDDEN, tag, value).catch(() => toast(NO_ANSWER));
		this.list.replaceChildren(...all.map(({ about, pubkey, by, types, at }) => {
			const song = songs.byAddress.get(about);
			return h('div', { class: 'report' },
				h('div', {}, song ? [link(page, { song: song.key }, { class: 'title' }, song.title), ' '] : null, person(page, pubkey, song, { size: 20 }), h('p', { class: 'muted' }, `${[...types].map((t) => REASONS.find((r) => r[0] === t)?.[1] || t).join(', ')} · ${many(by.size, 'person', 'people')} · ${ago(at)}`)),
				h('div', { class: 'doors' }, song ? button(null, 'hide the song', hide('a', song.address), { class: 'btn small' }) : null, button(null, 'hide the person', hide('p', pubkey), { class: 'btn small' }), h('button', { class: 'btn small icon', 'aria-label': 'it is fine', title: 'it is fine', onclick: () => (page.me.look(about, at), page.update()) }, iconEl('close'))),
			);
		}));
	}
}
