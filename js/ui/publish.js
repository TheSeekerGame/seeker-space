// Publishing: a title, a name, and it is there.

import { h, modal, toast } from '../studio.js';
import { isKey, clean, TITLE_LENGTH, NAME_LENGTH } from '../songs.js';
import { button, link, ownCover, compOf, nameNote } from './parts.js';
import { Pick } from './pick.js';
import { readSong } from '../studio.js';
import { openShare } from './share.js';
import { openRules } from './rules.js';
import { STUDIO } from '../config.js';

export async function openPublish(page, { payload, from }) {
	// The address is for arriving only: loading the page again should not ask again.
	page.go({}, { replace: true });
	let comp;
	try {
		comp = await readSong(payload);
	} catch {
		return toast('that song could not be read');
	}
	const { songs, net, me } = page;
	const parent = isKey(from) ? songs.get(from) || (await net.find(from)) : null;
	const same = songs.newest().find((s) => s.payload === payload);
	if (same) {
		page.go({ song: same.key }, { replace: true });
		return toast(same.key === parent?.key ? 'nothing in it has changed yet' : 'this song is already here');
	}
	const song = { payload, title: comp.name };
	const look = new Pick({ otherwise: (kit) => ownCover(kit, song), format: 'cover', name: 'cover' });
	const title = h('input', { type: 'text', value: comp.name, maxlength: TITLE_LENGTH, 'aria-label': 'title', placeholder: 'title', required: true });
	// Who has an account publishes as who they are; for anyone else this makes one.
	const known = songs.ownName(me.pubkey) || me.name;
	const name = h('input', { type: 'text', value: known, maxlength: NAME_LENGTH, 'aria-label': 'your name', placeholder: 'your name', autocomplete: 'nickname' });
	const go = h('button', { class: 'btn primary', type: 'submit' }, 'publish');
	const publish = async () => {
		const clear = clean(title.value, TITLE_LENGTH);
		if (!clear) return title.focus();
		if (!clean(name.value, NAME_LENGTH)) return name.focus();
		go.disabled = true;
		go.textContent = 'publishing…';
		try {
			me.name = name.value;
			const profile = songs.profiles.get(me.pubkey);
			if (profile?.name !== me.name) await net.introduce({ name: me.name });
			const done = await net.publish({ payload, title: clear, name: me.name, art: look.code, from: parent && { key: parent.key, pubkey: parent.pubkey } });
			if (!done) throw new Error('not read back');
			box.close();
			page.player.stop();
			page.go({ song: done.key }, { replace: true });
			openShare(page, done, { fresh: true });
		} catch (error) {
			console.warn('publish', error);
			toast('no answer from the network — try again');
			go.disabled = false;
			go.textContent = 'publish';
		}
	};
	const box = modal(
		[
			h('form', { class: 'publish', onsubmit: (e) => (e.preventDefault(), publish()) },
				h('div', { class: 'look' }, h('button', { type: 'button', class: 'face', 'aria-label': 'play', onclick: () => (page.player.playing ? page.player.stop() : compOf(song).then((c) => page.player.play(c))) }, look.place), look.controls),
				h('div', { class: 'fields' }, title, ...(known ? [h('p', { class: 'muted' }, 'by ', h('b', {}, songs.nameOf(me.pubkey) === 'someone' ? known : songs.nameOf(me.pubkey)))] : [name, nameNote(page, name), h('p', { class: 'small hint' }, 'The name of your account. You can change it any time.')]), parent ? h('p', { class: 'muted' }, 'from ', h('b', {}, parent.title), ' by ', songs.nameOf(parent.pubkey, parent)) : null, go),
			),
			h('p', { class: 'small' }, 'Anyone may play it, share it, and make their own version, naming you (', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, 'CC BY'), '). ', h('button', { class: 'out', type: 'button', onclick: openRules }, 'rules')),
			h('p', { class: 'small' }, h('a', { class: 'out', href: STUDIO }, 'back to the studio')),
		],
		{ onClose: () => page.current || page.player.stop() },
	);
	title.select();
}

export { link, button };
