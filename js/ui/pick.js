// Choosing a picture: roll it, go back, or open everything about it.

import { h, modal, toast } from '../studio.js';
import { art } from '../art.js';
import { button, picture } from './parts.js';

// Opens SEEKER ART's own controls for a picture. Gives its code, or null if it is left as it
// was.
export async function makeArt({ code, otherwise, format }) {
	const kit = await art;
	if (!kit) return toast('pictures are not available right now'), null;
	const maker = new kit.ArtMaker({ art: (code && kit.readArt(code)) || (await otherwise(kit)), format });
	return new Promise((resolve) => {
		let done = null;
		const box = modal([maker.el, h('div', { class: 'actions' }, button(null, 'use it', () => ((done = maker.code), box.close()), { class: 'btn primary' }))], { onClose: () => resolve(done) });
		box.box.classList.add('making-art');
	});
}

// A picture with ✦ under it. `show` makes the element for a code.
export class Pick {
	constructor({ code = null, otherwise, format, name = '', show = (c) => picture(c, otherwise, 150), onchange }) {
		this.code = code;
		this.before = [];
		this.place = h('div', { class: 'picked' });
		this.back = button('left', null, () => this.set(this.before.pop(), true), { type: 'button', class: 'btn small icon', 'aria-label': 'back', disabled: true });
		const roll = async () => {
			const kit = await art;
			if (kit) this.set(kit.writeArt(kit.randomArt({ format })));
		};
		const more = async () => {
			const chosen = await makeArt({ code: this.code, otherwise, format });
			if (chosen) this.set(chosen);
		};
		this.controls = h('div', { class: 'rolls' }, button(null, `✦ ${name}`.trim(), roll, { type: 'button', class: 'btn small', 'aria-label': `another ${name || 'picture'}` }), this.back, button(null, 'more', more, { type: 'button', class: 'btn small' }));
		this.show = show;
		this.onchange = onchange;
		this.set(code, true);
	}

	set(code, back = false) {
		if (!back) this.before.push(this.code);
		this.code = code;
		this.back.disabled = !this.before.length;
		const el = this.show(code);
		if (el) this.place.replaceChildren(el);
		this.onchange?.(code);
	}
}
