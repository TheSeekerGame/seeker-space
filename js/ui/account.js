// Your account: making one, taking it along, and leaving it. It is a key and nothing else,
// so whoever loses it cannot be let in again.

import { h, modal, toast } from '../studio.js';
import { HOME, BEFORE, MOVED } from '../config.js';
import { button } from './parts.js';
import { openAccount } from './person.js';

// In groups, to be written down without getting lost.
const grouped = (key) => key.match(/.{1,4}/g).join(' ');

const asFile = (key, name) => `SEEKER SPACE account${name ? `: ${name}` : ''}

${key}

This key is the account. Whoever has it can take it, so do not show this file to anyone.

To log in: open ${HOME}?you, press "log in", and paste the key or open this file.
`;

export function openBackup(page) {
	const { me, songs } = page;
	me.begin();
	const key = me.carried;
	if (!key) return toast('your Nostr extension keeps your key');
	const name = songs.ownName(me.pubkey) || me.name;
	const safe = (text) => {
		me.safe = true;
		toast(text);
		page.update();
	};
	const code = h('code', { class: 'key' }, '•••• '.repeat(16).trim());
	const wrote = button(null, 'I wrote it down', () => (box.close(), safe('good — keep it safe')), { class: 'btn', hidden: true });
	const show = button(null, 'show', () => {
		code.textContent = grouped(key);
		code.classList.add('shown');
		show.hidden = true;
		wrote.hidden = false;
	});
	const download = () => {
		const url = URL.createObjectURL(new Blob([asFile(key, name)], { type: 'text/plain' }));
		h('a', { href: url, download: `seeker-space-${(name || 'account').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account'}.txt` }).click();
		setTimeout(() => URL.revokeObjectURL(url), 10000);
		safe('saved — keep the file safe');
	};
	const box = modal([
		h('h2', {}, 'back up your account'),
		h('p', {}, 'This key is your account. There is no password and no email, so if you lose it, nobody can bring your account back.'),
		code,
		h('div', { class: 'actions left' }, button(null, 'download', download, { class: 'btn primary' }), button('copy', 'copy', () => navigator.clipboard.writeText(key).then(() => safe('copied — keep it safe'), () => toast('copying is not allowed here'))), show, wrote),
		h('ul', { class: 'plain' }, h('li', {}, 'Keep it somewhere safe. On paper is best.'), h('li', {}, 'Show it to nobody. Whoever has it can take your account.'), h('li', {}, 'Log in with it on any other device.')),
	]);
}

export function openLogout(page) {
	const { me } = page;
	const leave = () => {
		me.leave();
		location.assign(page.address({}));
	};
	const { safe } = me;
	const box = modal([
		h('h2', {}, safe ? 'log out?' : 'back up first'),
		h('p', {}, me.extension ? 'Your Nostr extension keeps your key.' : safe ? 'To come back you need your key.' : 'You have not saved your key yet. Without it, this account is gone for good.'),
		h('div', { class: 'actions' }, button(null, safe ? 'log out' : 'log out anyway', leave), ...(safe ? [] : [button(null, 'back up account', () => (box.close(), openBackup(page)), { class: 'btn primary' })])),
	]);
}

// Accounts made before this had its domain are kept for the old address. They are asked for
// there, and taken only when they were asked for.
const ASKED = 'seeker-space.asked';

function fetchOld() {
	sessionStorage.setItem(ASKED, '1');
	location.assign(BEFORE);
}

export function takeOld(page) {
	const found = /^#account=(.*)$/.exec(location.hash);
	if (!found) return;
	history.replaceState(history.state, '', location.pathname + location.search);
	if (!sessionStorage.getItem(ASKED)) return;
	sessionStorage.removeItem(ASKED);
	let old = null;
	try {
		old = JSON.parse(decodeURIComponent(found[1]));
	} catch {}
	toast(old && page.me.take(old) ? 'your account is here' : 'no account at the old address in this browser');
}

export function openLogin(page) {
	const { me } = page;
	const input = h('input', { type: 'password', name: 'password', placeholder: 'your key', autocomplete: 'current-password', spellcheck: false, 'aria-label': 'your key' });
	const file = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true });
	const enter = (text) => {
		if (!me.become(text)) return toast('this is not a key');
		location.assign(page.address({ you: true }));
		location.reload();
	};
	file.addEventListener('change', async () => file.files[0] && enter(file.files[0].size < 20000 ? await file.files[0].text() : ''));
	modal([
		h('h2', {}, 'log in'),
		h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), enter(input.value)) }, input, h('button', { class: 'btn primary', type: 'submit' }, 'log in')),
		h('div', { class: 'actions left' }, button(null, 'open the file', () => file.click()), file, globalThis.nostr ? button(null, 'use my Nostr extension', () => me.useExtension().then(() => (location.assign(page.address({ you: true })), location.reload()), () => toast('the extension gave no key'))) : null, MOVED ? button(null, 'from the old address', fetchOld, { title: 'made here before seekerspace.net, in this browser' }) : null),
	]);
	input.focus();
}

// Your page while you are nobody yet.
export class StartView {
	constructor(page) {
		this.page = page;
		this.title = 'you';
		this.el = h('div', { class: 'start' },
			h('h1', {}, 'your account'),
			h('p', {}, 'No email, no password. Your account is a key that only you have.'),
			h('div', { class: 'doors' }, button(null, 'new account', () => openAccount(page, () => page.arrive()), { class: 'btn primary' }), button(null, 'log in', () => openLogin(page))),
		);
	}

	// What was made elsewhere on the page is shown here.
	update() {
		if (this.page.me.pubkey && !document.querySelector('.scrim')) this.page.arrive();
	}
}
