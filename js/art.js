// Pictures come from SEEKER ART, as sound comes from the studio. The page does not wait for
// them, and plays without them.
export const art = import('../../seeker-art/js/embed.js').catch((error) => (console.warn('art', error), null));
