# SEEKER SPACE

Songs made with [SEEKER AUDIO](https://github.com/TheSeekerGame/seeker-audio): play them, remix them, publish yours.

**https://seekerspace.net/**

A song here is not a recording. It is a few hundred characters that the engine turns into sound in your browser, so any song can be opened, changed, and published again, and every remix knows what it was made from.

## How it works

There is no server and no account.

- **Songs are [Nostr](https://github.com/nostr-protocol/nips) events**, signed in your browser with a key made the first time you publish, and sent to several public relays. Likes, names, and removals are events too.
- **The repository keeps a copy.** A [workflow](.github/workflows/site.yml) collects new songs into [data/songs.json](data/songs.json) a few times an hour. The page opens with that, then listens to the relays for anything newer. A song stays even if every relay drops it.
- **An account is a key**, and nothing else: no email, no password. *Back up account* gives it as a file or to be written down, and *log in* takes it on any other device. Whoever loses it cannot be let in again, so the button pulses until it was saved once ([js/ui/account.js](js/ui/account.js)).
- **Anyone may use any name; supporters have theirs for themselves.** The workflow keeps who has which name in the same file as the songs, and names that look alike count as one. Anybody else who uses it gets the first letters of their key after it. A name given up is free a month later. `RESERVED` and `GIVEN` in [js/config.js](js/config.js) are for names that belong to someone from the start.
- **Reports** are events too (kind `1984`, NIP-56). Editors see them under *reports* at the bottom of the page and can hide a song or a person for everyone.
- **Links show the cover.** The same workflow makes a page for each song, `s/<song>/`, with a picture drawn from its cover and its name ([tools/pages.mjs](tools/pages.mjs)). It only takes whoever opens it to the song.
- **Sound and videos** come from the studio, through one file made for other pages: [`v2/js/embed.js`](https://github.com/TheSeekerGame/seeker-audio/blob/main/v2/js/embed.js).
- **Pictures** come from [SEEKER ART](https://github.com/TheSeekerGame/seeker-art) in the same way. A cover, a profile picture, and a background are a few characters each, and your device draws them, so nothing is uploaded.
- **The chat** is on the relays only and is not kept here. Links stay out of it, except to songs. *reply* answers a message or a song that came out, and what it answers is shown above it. An `@` and a name calls someone. What is meant for you is lit, and a button leads to what you have not seen.
- **Notifications.** A number by your picture: likes and remixes of your songs, answers, your name in the chat, and songs of yours that someone put there. The list is on your own page. Editors can hide a message or a person, or close the chat; anyone can mute anyone for themselves.
- **Latest, trending, top.** *Latest* is every song, the newest first. *Top* is the most liked of all time. *Trending* is what is liked now: a like counts half as much three days later, a remix by someone else counts for more than a like, and a new song gets a little of its own so that it is heard at all. Each goes together with a style. No place can be bought.
- **Supporters** are those who [donated](https://c12hz.itch.io/donation) and pasted their download link. They have the Seeker's eye by their name, the name for themselves, a ring around their picture, and an animated background. No song and no tool is locked behind it. The link is encrypted in the browser, so that only the workflow can read it, and checked with itch.io.

### The song event

Kind `30078`, one per song, replaced when it is renamed:

| tag | |
| --- | --- |
| `d` | the song's own mark |
| `t` | `seeker-space` |
| `title`, `name` | the song, and who made it |
| `song` | the song itself, as in a SEEKER AUDIO link (`?s=…`) |
| `from` | what it was made from: `<d>-<first 8 of the key>`, as in the address of its page |
| `published_at` | when it first appeared |
| `art` | its cover, as a SEEKER ART code; without one it gets a cover of its own |
| `license` | `CC-BY-4.0` |

A profile is also kind `30078`, with `d` `seeker-space-profile`, `t` `seeker-space-profile`, and `name`, `about`, `link`, `face`, `banner`, and `pin` (the song that comes first). A chat message is kind `9` with `t` `seeker-space`, `q` for a song that goes along and for the message it answers, `a` with `reply` for the song it answers (`['a', address, '', 'reply']`), and `p` for everyone it calls by name (`['p', key, '', 'the name as written']`).

Any Nostr client can read and write these. What is not valid is ignored.

## Run it

```
git clone https://github.com/TheSeekerGame/seeker-audio
git clone https://github.com/TheSeekerGame/seeker-art
git clone https://github.com/TheSeekerGame/seeker-space
cd seeker-space
npm start
```

No build step and nothing to install; Node 22 or newer. `npm start` serves the page with a relay of its own, so nothing you try leaves your computer. `npm test` runs the tests.

To run your own copy, change [js/config.js](js/config.js) and turn on GitHub Pages with "GitHub Actions" as the source. The workflow starts itself again every 10 minutes if the repository has an environment called `later` with a wait timer of 10 minutes; disable the workflow to stop it.

## License

[AGPL-3.0](LICENSE): use it, change it, run your own, and keep your version open too. Songs belong to those who made them, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
