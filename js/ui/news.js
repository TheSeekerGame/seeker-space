// What others did with your songs, and what was said to you: as a list on your own page, as a
// number by your picture, and as a word at the bottom of the page when it happens.

import { h } from '../studio.js';
import { link, person, known, ago, many } from './parts.js';

const SHOWN = 6;
const DID = { like: 'liked', remix: 'remixed', reply: 'replied to you', comment: 'replied to', mention: 'mentioned you', song: 'shared' };

// The song it is about, where the sentence needs one.
const about = ({ type, song, of }) => (type === 'remix' ? of : type === 'like' || type === 'song' || type === 'comment' ? song : null);
// What the first of them called themselves there, if it is theirs.
const said = ({ type, message, song }) => message || (type === 'remix' ? song : null);
const others = (who) => (who.length > 1 ? ` and ${many(who.length - 1, 'other')}` : '');

// The same in plain words.
export function told({ songs }, item) {
	const song = about(item);
	return `${songs.nameOf(item.who[0], said(item))}${others(item.who)} ${DID[item.type]}${song ? ` ${song.title}` : ''}`;
}

export class News {
	constructor(page) {
		this.page = page;
		this.count = SHOWN;
		// What is new stays marked for as long as this is open.
		this.seen = page.me.seen;
		this.noticed = new Set(page.me.noticed);
		this.el = h('section', { class: 'news' });
	}

	update() {
		const { page } = this;
		const list = page.news;
		const fresh = (x) => x.at > this.seen && !this.noticed.has(x.message?.id);
		const key = [this.count, ...list.slice(0, this.count + 1).map((x) => [x.type, x.at, x.who.length, known(page, x.who[0], said(x)), ago(x.at)])].join();
		if (list.length && list[0].at > page.me.seen) page.me.seen = list[0].at;
		if (key === this.key) return;
		this.key = key;
		this.el.replaceChildren(
			...(list.length ? [h('h2', {}, 'notifications')] : []),
			...list.slice(0, this.count).map((x) => this.row(x, fresh(x))),
			...(list.length > this.count ? [h('button', { class: 'rest', onclick: () => ((this.count += 20), this.update()) }, 'more')] : []),
		);
	}

	row(item, fresh) {
		const { page } = this;
		const { type, message, who, at } = item;
		const song = about(item);
		return h('div', { class: fresh ? 'fresh' : '' },
			h('p', {}, person(page, who[0], said(item), { size: 20 }), h('span', {}, `${others(who)} ${DID[type]} `, song ? link(page, { song: song.key }, { class: 'title' }, song.title) : null), h('time', {}, ago(at))),
			message?.text ? h('button', { class: 'quote', title: 'in the chat', onclick: () => page.stream.show(message.id) }, h('span', {}, message.text)) : null,
			type === 'remix' ? h('p', { class: 'made' }, link(page, { song: item.song.key }, { class: 'title' }, item.song.title)) : null,
		);
	}
}
