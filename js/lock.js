// What a phone shows while it is locked, and what the play key of a keyboard does: the song,
// its cover, and the buttons for it. Browsers give that only to a page with a media element
// that plays, and the sound here is made as it goes; so a silent one goes along with it.

import { art } from './art.js';

// Anything shorter is taken for the sound of a button.
const SILENCE_S = 60;
const COVER_PX = 448;
const COVERS_KEPT = 30;

function silence() {
	const rate = 8000;
	const size = rate * SILENCE_S;
	const bytes = new Uint8Array(44 + size).fill(128);
	const view = new DataView(bytes.buffer);
	const text = (at, word) => [...word].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
	text(0, 'RIFF');
	view.setUint32(4, 36 + size, true);
	text(8, 'WAVEfmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate, true);
	view.setUint16(32, 1, true);
	view.setUint16(34, 8, true);
	text(36, 'data');
	view.setUint32(40, size, true);
	return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

export class Lock {
	// `look(kit, song)` gives the picture of a song; `play`, `next`, and `previous` are what
	// the buttons do.
	constructor(player, { look, play, next, previous }) {
		this.player = player;
		this.look = look;
		this.does = { play, next, previous };
		this.session = navigator.mediaSession;
		this.covers = new Map();
		this.song = null;
		if (!this.session || typeof MediaMetadata !== 'function') this.session = null;
	}

	// Must be called while something is pressed, like the sound itself.
	begin() {
		if (!this.session) return;
		if (!this.element) this.make();
		// Until the player has heard of it.
		this.asked = true;
		this.element.play().catch(() => {});
	}

	// It came to nothing.
	drop() {
		this.asked = false;
		if (!this.player.playing) this.element?.pause();
	}

	make() {
		const el = (this.element = new Audio(silence()));
		el.loop = true;
		// A phone may stop or start it by itself: headphones pulled out, a call that is over.
		el.addEventListener('pause', () => el.paused && this.player.pause());
		el.addEventListener('play', () => !el.paused && this.player.resume());
		this.on('play', () => this.does.play());
		this.on('pause', () => this.player.pause());
	}

	on(action, fn) {
		try {
			this.session.setActionHandler(action, fn);
		} catch {
			// Not every browser knows every button.
		}
	}

	// Says what is going on. `song` is { key, title, name }, `more` whether others follow.
	update(song, more) {
		if (!this.element || !song) return;
		const { player, session, element } = this;
		if (player.playing || player.waiting) this.asked = false;
		const on = player.playing || player.waiting || this.asked;
		if (on !== !element.paused) on ? element.play().catch(() => {}) : element.pause();
		session.playbackState = on ? 'playing' : 'paused';
		const said = JSON.stringify([song.key, song.title, song.name]);
		if (said !== this.said) {
			this.said = said;
			this.song = song;
			this.tell(song, this.covers.get(this.nameOf(song)));
			this.coverOf(song).then((cover) => cover && this.said === said && this.tell(song, cover));
		}
		if (more !== this.more) {
			this.more = more;
			this.on('nexttrack', more ? () => this.does.next() : null);
			this.on('previoustrack', more ? () => this.does.previous() : null);
		}
		this.place();
	}

	tell(song, cover) {
		this.session.metadata = new MediaMetadata({ title: song.title, artist: song.name, album: 'SEEKER SPACE', artwork: cover ? [{ src: cover, sizes: `${COVER_PX}x${COVER_PX}`, type: 'image/jpeg' }] : [] });
	}

	// Where in the song it is, for the line under it.
	place() {
		if (!this.element || !this.session.setPositionState) return;
		const duration = this.player.waiting ? 0 : this.player.seconds;
		try {
			duration ? this.session.setPositionState({ duration, position: Math.min(duration, this.player.progress * duration), playbackRate: 1 }) : this.session.setPositionState();
		} catch {}
	}

	nameOf(song) {
		return `${song.key} ${song.art || ''}`;
	}

	// The cover as a JPEG in a link of its own. Made ahead for what comes next (`ready`): a
	// locked phone may not draw.
	coverOf(song) {
		const name = this.nameOf(song);
		const have = this.covers.get(name);
		if (have) return Promise.resolve(have);
		return (async () => {
			const kit = await art;
			const look = kit && ((song.art && kit.readArt(song.art)) || (await this.look(kit, song)));
			if (!look) return null;
			const canvas = document.createElement('canvas');
			if (!(await kit.drawArt(canvas, look, { width: COVER_PX, height: COVER_PX, dpr: 1 }))) return null;
			const cover = canvas.toDataURL('image/jpeg', 0.86);
			this.covers.set(name, cover);
			if (this.covers.size > COVERS_KEPT) this.covers.delete(this.covers.keys().next().value);
			return cover;
		})().catch(() => null);
	}

	async ready(songs) {
		if (!this.element || document.hidden) return;
		for (const song of songs) await this.coverOf(song);
	}
}
