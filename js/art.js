// Pictures come from SEEKER ART, as sound comes from the studio. The page does not wait for
// them, and plays without them. On a weak connection it is asked for again.
const load = (again = 0) =>
	import(`../../seeker-art/js/embed.js${again ? `?${again}` : ''}`).catch(async (error) => {
		if (again === 4) return console.warn('art', error), null;
		await new Promise((r) => setTimeout(r, 500 * 2 ** again));
		return load(again + 1);
	});

export const art = load();
