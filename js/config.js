// Everything about this copy of SEEKER SPACE that another one would change.

const host = globalThis.location?.hostname || '';
const query = new URLSearchParams(globalThis.location?.search || '');
export const LOCAL = host === 'localhost' || host === '127.0.0.1';

// Where this is online.
export const HOME = 'https://seekerspace.net/';

// The page that hands over an account made at the address this had before its domain.
export const BEFORE = LOCAL ? query.get('before') : 'https://theseekergame.github.io/seeker-audio/v2/account.html';
export const MOVED = LOCAL ? !!BEFORE : host === 'seekerspace.net';

// Where songs are kept. More of them means a song is harder to lose and slower to ask for.
export const RELAYS = (LOCAL && query.get('relays')?.split(',')) || ['wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom', 'wss://relay.nostr.net', 'wss://purplerelay.com'];

// What marks a song as one of these. While working on the page, songs go somewhere else.
export const TOPIC = (LOCAL && query.get('topic')) || (LOCAL ? 'seeker-space-test' : 'seeker-space');

// The studio, where songs are made.
export const STUDIO = '../seeker-audio/v2/';

// Whose picks are on the front page, and who may hide a song from everyone. Public keys.
export const EDITORS = (LOCAL && query.get('editors')?.split(',')) || ['7e9a45561e4469a961cdf9777448e1cf797c09d2ae34743be531b6aa82fbee00'];

// Names nobody else may take. They belong to the first editor.
export const RESERVED = ['SEEKER', 'THE SEEKER', 'THE SEEKER GAME', 'SEEKER SPACE', 'SEEKER AUDIO', 'SEEKER ART', 'SEEKER RADIO', 'SEEKER NET', 'admin', 'moderator', 'official', 'support'];

// Names handed to whom they belong to, whoever took them first: { 'name': public key as 64 letters }.
export const GIVEN = {};

// Where we are to be followed.
export const FOLLOW = 'https://x.com/TheSeekerGame';

// The donation on itch.io. Whoever gave something gets the eye by their name, and the name for themselves.
export const SUPPORT = { page: 'https://c12hz.itch.io/donation', game: 4576323 };

// Claims are readable only with the other half of this key (js/claim.js).
export const CLAIM_KEY = (LOCAL && query.get('claims')) || 'BPhpKb/TefXWbjMOCT3Olgtx1+60eGSMPMpq14MjiMBwMhYHhsMUVDC9XZtv0qoYU0OrKFRjyBSEOQ6sLuhhuH0=';
