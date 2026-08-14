# SongMatch 🎵

**Find your next favorite song.** Type the name of a song you love — SongMatch searches millions of songs live, reads the picked song's vibe, and finds more songs that feel the same, plus the real-life story behind every artist.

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

1. **You type a name** — a big search box with instant suggestions from two places at once:
   - **the platform catalog, live** — every suggestion comes from Apple Music's public search API (the same catalog Shazam identifies songs against), asked through its US and Turkish stores (plus France/Spain when the typed words look French or Spanish). A song the platforms don't have is simply not shown. Deezer's keyless API stands by as an emergency backup so search never dies, and results are cached and rate-limit friendly.
   - **our own tagged catalog** of 103 well-known songs across English, Turkish, Spanish and French.

   Every suggestion shows the **artist and year next to the song name**, so you always know exactly which song you're picking — type "Unstoppable" and you'll see Sia's and The Score's versions side by side, with cover art.
2. **We read its vibe** — for live-catalog songs the app really works it out, and each tile says where its answer came from:
   - **Beat speed** — measured from the 30-second preview's audio wave.
   - **Mood** — from the song's musical key (major sounds bright, minor sounds dark — detected by analyzing which notes the song leans on), plus speed and loudness.
   - **The words talk about** — the real lyrics are fetched from LRCLIB (a free open lyrics library) and read for love / heartbreak / party / life words in Turkish, English, Spanish and French. Only when no lyrics exist does a guess step in — and the tile says so.
   - **Type of music** — the platform's own genre label; for backup-catalog songs the album's genre page is fetched, and only as a last resort is it judged from the sound.
3. **You discover**:
   - **About the artist** — real-life info for the picked song's artist: curated stories for catalog artists, and **live Wikipedia summaries with a photo** for everyone else.
   - **Songs you'll love** — ranked matches with a match % ring, plain-words reasons, and filters (*Same beat / Same mood / Same story*). Matching is language-aware (a Turkish pick favors Turkish songs) and same-artist-aware, and the "type of music" shown is the platform's own genre name — judged from the actual sound when the catalog gives none.
   - **More from this artist** — fresh songs by the same artist from the live catalog, each with a tap-to-play 30-second taste.
   - **Listen on YouTube Music, Spotify and Apple Music** — three buttons on the picked song. The exact page on each platform is resolved live through the public song.link service (marked with a check when confirmed); until then the buttons open the song in each platform's own search. Match cards carry the same three links.
   - A 30-second player for your picked song.

If the internet is unreachable, everything falls back to the built-in catalog with a friendly message — the app never dead-ends.

## Why not Spotify / YouTube APIs?

Spotify, YouTube and Apple Music's full APIs all require registered developer accounts, secret keys, or paid tokens — none of which can live safely inside a public web page. Apple's *search* API and Deezer's search API are the two big catalogs that are free, keyless, and browser-friendly, so the app uses both. Swapping in Spotify/YouTube later only means replacing `searchRemote()` and `moreFromArtist()` in `search.js` with server-side calls.

## Design

- **Colors:** deep black background with red tones — bright red `#ff3b46`, signature red `#e50914`, deep red `#8f0710` — used for gradients, glows and accents.
- **Feel:** premium and minimal — soft glass cards, rounded corners, glowing buttons, a pulsing equalizer while the app reads the song, and smooth screen transitions.
- **Words:** everyday language only. "Beat speed" instead of *tempo/BPM*, "Type of music" instead of *genre*, "The words talk about" instead of *lyrical themes*.
- Fully responsive (phone → desktop), keyboard-friendly search (arrow keys + Enter), and respects reduced-motion settings.

## Honest notes (prototype limits)

- Similar-song matches come from our tagged catalog of 103 songs, because matching needs vibe tags (beat, mood, story, type). A production version would tag songs at scale with server-side audio analysis.
- Browsers can't understand sung words, so "The words talk about" is a stable per-song pick nudged by the song's mood; production would plug in a lyrics service at `pickTheme()`.
- Curated artist facts in `catalog.js` are written from public knowledge; live artist info comes from Wikipedia.

## Files

| File | What it is |
|---|---|
| `index.html` | The three screens: Home (search), Reading the vibe, Results |
| `style.css` | The red & black premium theme |
| `search.js` | Live + local search, preview-audio analysis, artist info, matching |
| `catalog.js` | Tagged song catalog with curated artist stories |
| `app.js` | Screen flow, search box, rendering |
