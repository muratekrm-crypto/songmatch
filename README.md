# SongMatch 🎵

**Find your next favorite song.** Type the name of a song you love — SongMatch reads its vibe and finds more songs that feel the same, plus the real-life story behind every artist.

A premium red-and-black web app designed for everyone: no music jargon, just plain words.

## How to run it

No install, no build step. Either:

- open `index.html` straight in a browser, or
- serve the folder:

```bash
cd songmatch
python3 -m http.server 8000
# then open http://localhost:8000
```

## What it does

1. **You type a name** — a big search box with instant suggestions. Every suggestion shows the **artist and year next to the song name**, so you always know exactly which song you're picking (there can be many songs with the same name). Popular one-tap picks are right below for people who don't know where to start.
2. **We read its vibe** — the picked song's profile in four plain-word tiles:
   - **Type of music** — *Pop, Rock, Hip-hop, Dance, R&B / Soul, Slow ballad, Latin, Reggae*
   - **Mood** — *Happy, Sad, Calm,* or *Full of energy*
   - **Beat speed** — *Slow / Medium / Fast*, plus "about N beats every minute"
   - **The words talk about** — *Love, Heartbreak, Party time,* or *Life & dreams*
3. **You discover** — a ranked list of similar songs with:
   - a **match %** ring,
   - a plain-words reason (*"It has the same fast beat and that happy feeling"*),
   - filters (*Same beat / Same mood / Same story*),
   - a **Listen** link,
   - and an **About the artist** panel with real-life info: real name, where they were born, their story, what they're famous for, and a fun fact.

## Design

- **Colors:** deep black background with red tones — bright red `#ff3b46`, signature red `#e50914`, deep red `#8f0710` — used for gradients, glows and accents.
- **Feel:** premium and minimal — soft glass cards, rounded corners, glowing buttons, a pulsing equalizer while the app reads the song, and smooth screen transitions.
- **Words:** everyday language only. "Beat speed" instead of *tempo/BPM*, "Type of music" instead of *genre*, "The words talk about" instead of *lyrical themes*.
- Fully responsive (phone → desktop), keyboard-friendly search (arrow keys + Enter), and respects reduced-motion settings.

## Honest notes (prototype limits)

- Search and suggestions come from a built-in demo catalog of 37 well-known songs (`catalog.js`), each tagged with its beat speed, mood, type and story. In production this would be a full music database + streaming-service API, and the vibe data would come from real audio analysis on the server.
- Artist facts are written from public knowledge for demonstration; a live app would pull them from a music encyclopedia API.

## Files

| File | What it is |
|---|---|
| `index.html` | The three screens: Home (search), Reading the vibe, Results |
| `style.css` | The red & black premium theme |
| `search.js` | Song search, profiles and matching logic |
| `catalog.js` | Demo song catalog with artist real-life info |
| `app.js` | Screen flow, search box, rendering |
