// The page: where you are in it, what plays, and the bar that stays at the bottom.

import { h, Player, toast, iconEl } from '../studio.js';
import { STUDIO } from '../config.js';
import { isKey } from '../songs.js';
import { encodeKey, decodeKey } from '../nostr/bech32.js';
import { Lock } from '../lock.js';
import { Me } from '../me.js';
import { Network } from '../network.js';
import { icon, button, followUs, link, person, face, known, cover, ownCover, compOf, many, Tile } from './parts.js';
import { Home, WAYS } from './home.js';
import { SongView } from './song.js';
import { PersonView } from './person.js';
import { StartView, takeOld } from './account.js';
import { openPublish } from './publish.js';
import { openSupport, SupportersView } from './support.js';
import { Stream } from './stream.js';
import { openRules, ReportsView } from './rules.js';
import { openShare } from './share.js';
import { told } from './news.js';

const TITLE = document.title;
const SEEN_MS = 250;
// How often the heart on top beats.
const BEAT_MS = 45000;

export class Page {
	constructor(root) {
		this.me = new Me();
		this.net = new Network(this.me);
		this.songs = this.net.songs;
		this.player = new Player();
		this.current = null;
		this.playlist = [];
		this.lock = new Lock(this.player, { look: ownCover, play: () => this.current && !this.player.playing && this.press(this.current), next: () => this.next(), previous: () => this.next(-1) });
		this.ticks = 0;
		this.tiles = new Map();
		this.liking = new Set();
		this.main = h('main', {});
		this.badge = h('i', { class: 'count', hidden: true });
		this.news = [];
		const you = h('a', { class: 'btn icon you', href: '?you', 'aria-label': 'you', title: 'you', onclick: (e) => (e.preventDefault(), this.go({ you: true })) });
		this.you = you;
		this.stream = new Stream(this);
		this.reports = link(this, { reports: true }, { hidden: true });
		this.support = h('button', { class: 'btn support', onclick: () => ((this.asked = true), openSupport(this)), 'aria-label': 'support' }, icon('heart'), h('span', {}, 'support'));
		this.net.onAnswer = (yes) => toast(yes ? 'confirmed — thank you' : 'itch.io does not know that link — try it again');
		this.bar = h('footer', { class: 'bar', hidden: true });
		root.replaceChildren(
			h('header', { class: 'top' }, link(this, {}, { class: 'brand' }, TITLE), followUs(), this.support, h('a', { class: 'btn primary', href: STUDIO }, icon('notes'), h('b', {}, 'make', h('span', {}, ' a song'))), this.stream.door, you),
			this.main,
			followUs('last'),
			h('nav', { class: 'foot' }, this.reports, link(this, { supporters: true }, {}, 'supporters'), h('button', { type: 'button', onclick: openRules }, 'rules'), h('a', { href: STUDIO }, 'seeker audio'), h('a', { href: '../seeker-art/' }, 'seeker art'), h('a', { href: 'https://github.com/TheSeekerGame/seeker-space', rel: 'noopener' }, 'open source')),
			this.bar,
		);
		root.after(this.stream.el);
		this.buildBar();

		this.songs.subscribe(() => this.update());
		this.player.on('change', () => this.update());
		this.player.on('end', () => this.next());
		addEventListener('popstate', () => this.arrive());
		document.addEventListener('pointerdown', () => this.player.audio.ctx && this.player.audio.wake(), { capture: true });
		document.addEventListener('keydown', (event) => {
			if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
			if (/^(INPUT|TEXTAREA|BUTTON|A|VIDEO)$/.test(event.target.tagName) || document.querySelector('.scrim')) return;
			event.preventDefault();
			const song = this.view?.song || this.current || this.view?.playlist?.()[0];
			if (song) this.press(song, this.playlist.length ? this.playlist : this.view.playlist?.());
		});
		setInterval(() => this.tick(), SEEN_MS);
		setTimeout(() => this.beat(), 15000);
		setInterval(() => this.beat(), BEAT_MS);
	}

	// The heart beats now and then, for those who have not given anything or looked yet, and
	// not while something else on top wants to be pressed.
	beat() {
		if (document.hidden || this.asked || this.net.supporters[this.me.pubkey] || this.me.claimed || this.you.classList.contains('urgent') || document.querySelector('.scrim')) return;
		this.support.classList.add('beat');
		setTimeout(() => this.support.classList.remove('beat'), 3800);
	}

	async open() {
		const query = new URLSearchParams(location.search);
		takeOld(this);
		this.arrive();
		await this.net.open();
		if (query.has('publish')) openPublish(this, { payload: query.get('publish'), from: query.get('from') });
	}

	// --- Where you are -----------------------------------------------------------------

	address({ song, by, you, way, style, supporters, reports }) {
		const query = new URLSearchParams();
		if (song) query.set('song', song);
		if (by) query.set('by', encodeKey('npub', by));
		if (style) query.set('style', style);
		// What a developer set stays.
		for (const keep of ['relays', 'topic', 'editors', 'claims', 'before']) if (new URLSearchParams(location.search).has(keep)) query.set(keep, new URLSearchParams(location.search).get(keep));
		const text = [you ? 'you' : way && way !== WAYS[0] ? way : supporters ? 'supporters' : reports ? 'reports' : '', query.toString()].filter(Boolean).join('&');
		return text ? `?${text}` : location.pathname;
	}

	go(to, { replace = false } = {}) {
		history[replace ? 'replaceState' : 'pushState'](null, '', this.address(to));
		this.arrive();
	}

	arrive() {
		const query = new URLSearchParams(location.search);
		const song = query.get('song');
		const by = query.has('you') ? 'me' : decodeKey('npub', query.get('by')) || null;
		this.view?.leave?.();
		this.view = isKey(song) ? new SongView(this, song) : by === 'me' && !this.me.pubkey ? new StartView(this) : by ? new PersonView(this, by) : query.has('supporters') ? new SupportersView(this) : query.has('reports') ? new ReportsView(this) : new Home(this, WAYS.find((way) => query.has(way)), /^[a-z]{1,20}$/.exec(query.get('style') || '')?.[0]);
		this.main.replaceChildren(this.view.el);
		scrollTo(0, 0);
		this.update();
	}

	update() {
		this.news = this.me.pubkey ? this.songs.newsFor(this.me.pubkey, this.me.muted) : [];
		this.view?.update();
		this.title = this.player.playing && this.current ? `${this.current.title} — ${TITLE}` : this.view?.title ? `${this.view.title} — ${TITLE}` : TITLE;
		const { pubkey } = this.me;
		const yours = pubkey ? known(this, pubkey) : 'nobody';
		if (yours !== this.yours) {
			this.yours = yours;
			this.you.replaceChildren(pubkey ? face(this, pubkey, 32) : icon('person'), this.badge);
		}
		// Named on another device: known here as well.
		const named = pubkey && (this.songs.profiles.get(pubkey)?.name || (!this.me.name && this.songs.ownName(pubkey)));
		if (named && named !== this.me.name) this.me.name = named;
		this.you.classList.toggle('urgent', !!pubkey && !this.me.safe && (this.songs.by(pubkey).length > 0 || this.songs.profiles.has(pubkey)));
		const reported = this.net.isEditor ? this.songs.reported(this.me.looked).length : 0;
		this.reports.hidden = !this.net.isEditor;
		this.reports.textContent = reported ? `reports (${reported})` : 'reports';
		this.stream.update();
		this.tellNews();
		this.updateBar();
		const song = this.current;
		this.lock.update(song && { key: song.key, title: song.title, name: this.songs.nameOf(song.pubkey, song), art: song.art, payload: song.payload }, !!this.following);
	}

	// One tile for each song, for as long as the page is open.
	tile(song, playlist, more) {
		const id = `${song.event.id}`;
		let tile = this.tiles.get(id);
		if (!tile) this.tiles.set(id, (tile = new Tile(this, song, { playlist: () => tile.playlist() })));
		tile.playlist = playlist;
		return tile.update(more);
	}

	// What cannot be played is not shown.
	unreadable(song) {
		this.songs.songs.delete(song.key);
		this.songs.byAddress.delete(song.address);
		this.songs.changed();
	}

	// What is new to you: a number by your picture, and a word when it happens.
	tellNews() {
		const noticed = new Set(this.me.noticed);
		const fresh = this.news.filter((x) => x.at > this.me.seen && !noticed.has(x.message?.id));
		const n = fresh.length > 9 ? '9+' : fresh.length;
		this.badge.hidden = !n;
		this.badge.textContent = n;
		this.you.setAttribute('aria-label', n ? `you, ${many(fresh.length, 'notification')}` : 'you');
		document.title = `${n ? `(${n}) ` : ''}${this.title}`;
		if (!this.net.settled) return;
		// Only what happens from now on.
		this.toldAt ??= Date.now() / 1000 - 5;
		const [last] = fresh;
		if (!last || last.at <= this.toldAt) return;
		this.toldAt = last.at;
		toast(told(this, last));
	}

	// --- What plays --------------------------------------------------------------------

	// Plays a song, or stops it if it is the one playing. `playlist` is what comes after it.
	async press(song, playlist = null) {
		if (this.current?.key === song.key && (this.player.playing || this.player.waiting)) return this.player.stop();
		this.lock.begin();
		if (this.current?.key === song.key && this.player.paused) return this.player.resume();
		this.playlist = playlist || this.playlist;
		this.current = song;
		const starting = this.player.audio.start();
		let comp;
		try {
			comp = await compOf(song);
		} catch {
			this.lock.drop();
			toast('this song cannot be played here');
			return this.unreadable(song);
		}
		if (this.current !== song) return;
		try {
			await starting;
			await this.player.play(comp);
		} catch (error) {
			console.warn('play', error);
			this.lock.drop();
			return toast('no sound here — reload to try again');
		}
		this.lookAhead();
	}

	// What comes after this one, or `by` so many from it.
	from(by) {
		const { length } = this.playlist;
		const at = this.playlist.findIndex((s) => s.key === this.current?.key);
		return length > 1 ? this.playlist[(Math.max(at, by > 0 ? -1 : 0) + by + length) % length] : null;
	}

	get following() {
		return this.from(1);
	}

	next(by = 1) {
		const song = this.from(by);
		if (song) this.press(song);
	}

	// The next one starts at once if it was listened to beforehand.
	lookAhead() {
		clearTimeout(this.ahead);
		this.ahead = setTimeout(() => {
			if (!this.following || !this.player.playing) return;
			compOf(this.following).then((comp) => this.player.prepare(comp), () => {});
			this.lock.ready([1, 2, 3, 4].map((by) => this.from(by)).filter(Boolean));
		}, 1500);
	}

	remixUrl(song) {
		return `${STUDIO}?s=${song.payload}&from=${song.key}`;
	}

	async like(song) {
		// One press at a time.
		if (this.liking.has(song.address)) return;
		this.liking.add(song.address);
		try {
			await this.net.like(song);
		} catch {
			toast('no answer from the network — try again');
		}
		this.liking.delete(song.address);
	}

	share(song) {
		openShare(this, song);
	}

	// --- The bar ------------------------------------------------------------------------

	buildBar() {
		this.line = h('i', { class: 'line' });
		this.thumb = h('div', { class: 'thumb' });
		this.words = h('div', { class: 'words' });
		this.toggle = h('button', { class: 'btn icon', onclick: () => this.current && this.press(this.current) });
		this.skip = h('button', { class: 'btn icon', 'aria-label': 'next', title: 'next', onclick: () => this.next() }, icon('next'));
		this.heart = h('button', { class: 'btn icon heart', onclick: () => this.like(this.current) }, icon('heart'));
		this.remix = h('a', { class: 'btn', title: 'open it in the studio and make your own version' }, icon('remix'), h('span', {}, 'remix'));
		this.bar.append(this.line, this.thumb, this.words, this.toggle, this.skip, this.heart, this.remix);
	}

	updateBar() {
		const song = this.current;
		// Its own page says all that the bar would.
		this.bar.hidden = !song || this.view?.key === song.key;
		if (!song) return;
		const on = this.player.playing || this.player.waiting;
		const key = [song.event.id, known(this, song.pubkey, song)].join();
		if (this.barOf !== key) {
			this.barOf = key;
			this.thumb.replaceChildren(link(this, { song: song.key }, { 'aria-label': song.title }, cover(song, 44)));
			this.words.replaceChildren(link(this, { song: song.key }, { class: 'title' }, song.title), person(this, song.pubkey, song));
			this.remix.href = this.remixUrl(song);
		}
		if (this.barOn !== on) {
			this.barOn = on;
			this.toggle.replaceChildren(iconEl(on ? 'stop' : 'play'));
			this.toggle.setAttribute('aria-label', on ? 'stop' : 'play');
		}
		this.bar.classList.toggle('waiting', this.player.waiting);
		this.skip.hidden = !this.following;
		this.mark(this.heart, song);
	}

	// A heart, full where it is given.
	mark(el, song) {
		const liked = !!this.me.pubkey && !!this.songs.likedBy(song, this.me.pubkey);
		el.classList.toggle('given', liked);
		el.setAttribute('aria-pressed', String(liked));
		el.setAttribute('aria-label', liked ? 'take the like back' : 'like');
	}

	tick() {
		// Now and then, as the two clocks are not the same.
		if (this.player.playing && ++this.ticks % 20 === 0) this.lock.place();
		if (this.player.playing && !document.hidden) this.line.style.transform = `scaleX(${this.player.progress.toFixed(4)})`;
	}
}

export { button };
