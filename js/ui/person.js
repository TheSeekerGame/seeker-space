// Someone's page: their pictures, what they say of themselves, and their songs. If it is
// you, also what others made of yours, and the way to another device.

import { h, modal, toast } from '../studio.js';
import { NAME_LENGTH, ABOUT_LENGTH, cleanLink, HIDDEN } from '../songs.js';
import { button, link, person, face, banner, numberMark, known, ago, many, fill } from './parts.js';
import { Pick } from './pick.js';
import { openSupport } from './support.js';
import { openLink } from './share.js';

const NEWS = 12;
const NO_ANSWER = 'no answer from the network — try again';

// The top of a page: the background, the round picture, and the name. Also what a profile
// being changed looks like, and what one would look like with a number.
export function card(page, pubkey, { profile = page.net.profile(pubkey), number = page.net.supporters[pubkey]?.n, name = page.songs.nameOf(pubkey), size = 128 } = {}, ...rest) {
	return h('div', { class: `card ${number ? 'ringed' : ''}` }, h('div', { class: 'sky' }, banner(page, pubkey, profile)), h('div', { class: 'who' }, face(page, pubkey, size, profile, number), h('div', { class: 'said' }, h('h1', {}, name, numberMark(number)), ...rest)));
}

const shortLink = (href) => href.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');

export class PersonView {
	constructor(page, who) {
		this.page = page;
		this.own = who === 'me' || who === page.me.pubkey;
		this.who = who;
		this.head = h('div', { class: 'head' });
		this.news = h('section', { class: 'news' });
		this.grid = h('section', { class: 'grid' });
		this.others = h('h2', { class: 'over' });
		this.theirs = h('section', { class: 'grid small' });
		this.note = h('p', { class: 'empty' });
		this.el = h('div', { class: 'someone' }, this.head, this.news, this.grid, this.note, this.others, this.theirs);
		this.playlist = this.playlist.bind(this);
		this.seen = page.me.seen;
	}

	get pubkey() {
		return this.who === 'me' ? this.page.me.pubkey : this.who;
	}

	get title() {
		return this.own ? 'you' : this.page.songs.nameOf(this.pubkey);
	}

	// What they put first is first.
	playlist() {
		const { songs, net } = this.page;
		const list = songs.by(this.pubkey);
		const first = songs.get(net.profile(this.pubkey).pin);
		return first && first.pubkey === this.pubkey ? [first, ...list.filter((s) => s !== first)] : list;
	}

	update() {
		const { page } = this;
		const { songs, net, me } = page;
		if (this.own && !me.pubkey) me.begin();
		const list = this.playlist();
		const remixes = list.flatMap((s) => songs.remixesOf(s.key)).filter((s) => s.pubkey !== this.pubkey);
		const likes = list.reduce((sum, s) => sum + songs.likesOf(s), 0);
		const muted = me.muted.has(this.pubkey);
		const hidden = songs.listed(HIDDEN).has(this.pubkey);
		const key = [known(page, this.pubkey), list.length, remixes.length, likes, me.claimed, muted, hidden].join();
		if (key !== this.headOf) {
			this.headOf = key;
			const profile = net.profile(this.pubkey);
			const stats = [many(list.length, 'song'), remixes.length ? `${many(remixes.length, 'remix', 'remixes')} by others` : null, likes ? many(likes, 'like') : null].filter(Boolean).join(' · ');
			const doors = this.own
				? [button('draw', 'edit profile', () => this.edit()), button('share', 'share', () => this.share()), button(null, 'another device', () => this.carry()), ...(net.supporters[this.pubkey] ? [] : [button('heart', me.claimed ? 'number on its way' : 'support', () => openSupport(page))])]
				: [
						...(list.length ? [button('play', 'play', () => page.press(list[0], this.playlist()), { class: 'btn primary' })] : []),
						button('share', 'share', () => this.share()),
						button(null, muted ? 'muted' : 'mute', () => (me.mute(this.pubkey), page.update()), { class: `btn ${muted ? 'on' : ''}`, title: 'their messages and new songs, for you' }),
						...(net.isEditor ? [button(null, hidden ? 'hidden' : 'hide', () => net.list(HIDDEN, 'p', this.pubkey).catch(() => toast(NO_ANSWER)), { class: `btn ${hidden ? 'on' : ''}`, title: 'for everyone' })] : []),
					];
			const name = this.own ? songs.nameOf(this.pubkey) : undefined;
			this.head.replaceChildren(
				card(page, this.pubkey, { name: this.own && name === 'someone' ? me.name || 'you' : name },
					profile.about ? h('p', {}, profile.about) : null,
					h('p', { class: 'muted' }, stats, profile.link ? h('a', { class: 'out', href: profile.link, target: '_blank', rel: 'noopener nofollow ugc' }, shortLink(profile.link)) : null),
					h('div', { class: 'doors' }, ...doors),
				),
			);
		}
		if (this.own) {
			const news = songs.newsFor(this.pubkey).slice(0, NEWS);
			this.news.replaceChildren(...news.map(({ song, of, at }) => h('div', { class: at > this.seen ? 'fresh' : '' }, person(page, song.pubkey, song, { size: 20 }), ' made ', link(page, { song: song.key }, { class: 'title' }, song.title), ' from ', link(page, { song: of.key }, { class: 'title' }, of.title), h('span', { class: 'muted' }, ago(at)))));
			if (news.length && news[0].at > me.seen) me.seen = news[0].at;
		}
		fill(this.grid, list.map((song) => page.tile(song, this.playlist, {})));
		const pinned = net.profile(this.pubkey).pin;
		[...this.grid.children].forEach((el, i) => el.classList.toggle('first', i === 0 && list[0].key === pinned && list.length > 1));
		this.others.textContent = remixes.length ? 'remixed by others' : '';
		fill(this.theirs, remixes.slice(0, 24).map((song) => page.tile(song, () => remixes, {})));
		this.note.textContent = list.length ? '' : !net.settled ? '…' : this.own ? 'your songs will be here' : 'nothing here yet';
	}

	share() {
		const url = new URL(this.page.address({ by: this.pubkey }), location.href).href;
		const name = this.page.songs.nameOf(this.pubkey);
		openLink({ title: name, url, text: this.own ? `my songs, made with @TheSeekerGame\n${url}` : `${name}\n${url}` });
	}

	edit() {
		const { page } = this;
		const { net, me, songs } = page;
		const now = net.profile(this.pubkey);
		const number = net.supporters[this.pubkey]?.n;
		const name = h('input', { type: 'text', value: now.name || me.name, maxlength: NAME_LENGTH, placeholder: 'your name', 'aria-label': 'your name' });
		const about = h('input', { type: 'text', value: now.about, maxlength: ABOUT_LENGTH, placeholder: 'about you', 'aria-label': 'about you' });
		const href = h('input', { type: 'text', inputmode: 'url', value: now.link && shortLink(now.link), maxlength: 200, placeholder: 'a link, like x.com/you', 'aria-label': 'a link' });
		const preview = h('div', {});
		let [pic, sky] = [];
		const show = () => pic && sky && preview.replaceChildren(card(page, this.pubkey, { profile: { face: pic.code, banner: sky.code }, number, name: name.value.trim() || 'your name', size: 84 }));
		pic = new Pick({ code: now.face, otherwise: (kit) => kit.artFor(this.pubkey, { format: 'face' }), format: 'face', name: 'picture', show: () => null, onchange: show });
		sky = new Pick({ code: now.banner, otherwise: (kit) => kit.artFor(this.pubkey, { format: 'banner' }), format: 'banner', name: 'background', show: () => null, onchange: show });
		name.addEventListener('input', () => (preview.querySelector('h1').firstChild.textContent = name.value.trim() || 'your name'));
		const save = h('button', { class: 'btn primary', type: 'submit' }, 'save');
		const done = async () => {
			const clear = cleanLink(href.value);
			if (href.value.trim() && !clear) return toast('that link does not look right'), href.focus();
			save.disabled = true;
			try {
				await net.introduce({ name: name.value, about: about.value, link: clear, face: pic.code, banner: sky.code });
				box.close();
			} catch {
				toast(NO_ANSWER);
				save.disabled = false;
			}
		};
		show();
		const box = modal([h('form', { class: 'editing', onsubmit: (e) => (e.preventDefault(), done()) }, preview, h('div', { class: 'two' }, pic.controls, sky.controls), name, about, href, h('div', { class: 'actions' }, save))]);
		box.box.classList.add('wide');
	}

	// Your key, to be you somewhere else too.
	carry() {
		const { me } = this.page;
		me.begin();
		const key = me.carried;
		const input = h('input', { type: 'password', placeholder: 'paste a key from another device', autocomplete: 'off', 'aria-label': 'key' });
		const become = () => {
			if (input.value.trim() === key) return toast('that is this device');
			const sure = !this.page.songs.by(me.pubkey).length || confirm('Songs published from this device stay with its own key. Go on?');
			if (!sure) return;
			if (!me.become(input.value)) return toast('this is not a key');
			location.reload();
		};
		modal([
			h('h2', {}, 'another device'),
			...(key
				? [h('p', {}, 'Your key is you: whoever has it can publish and remove songs in your name. Keep a copy, and paste it on the other device.'), h('div', { class: 'actions left' }, button('copy', 'copy my key', () => navigator.clipboard.writeText(key).then(() => toast('copied — keep it to yourself'), () => toast('copying is not allowed here'))))]
				: [h('p', {}, 'Your Nostr extension keeps your key.')]),
			h('form', { class: 'row', onsubmit: (e) => (e.preventDefault(), become()) }, input, h('button', { class: 'btn', type: 'submit' }, 'use it here')),
			globalThis.nostr && !me.extension ? h('div', { class: 'actions left' }, button(null, 'use my Nostr extension', () => me.useExtension().then(() => location.reload(), () => toast('the extension gave no key')))) : null,
		].filter(Boolean));
	}
}
