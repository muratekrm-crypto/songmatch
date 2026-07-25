# SongMatch 🎵

**Find your next favorite song.** Upload a song you love — SongMatch listens to it and finds more songs that feel the same, plus the real-life story behind every artist.

A premium red-and-black web app designed for everyone: no music jargon, just plain words.

## How to run it

No install, no build step. Either:

- open `index.html` straight in a browser, or
- serve the folder (recommended, avoids any browser file restrictions):

```bash
cd songmatch
python3 -m http.server 8000
# then open http://localhost:8000
```

## What it does

1. **You upload** — drag & drop any song (MP3, WAV, M4A…). The file never leaves your device; everything happens in your browser.
2. **We listen** — the app really analyzes the audio with the Web Audio API:
   - **Beat speed** — finds how often the loud "hits" repeat and turns it into *Slow / Medium / Fast* (plus "about N beats every minute").
   - **Mood** — measured from the song's energy and speed: *Happy, Sad, Calm,* or *Full of energy*.
   - **Type of music** — a friendly guess (*Pop, Rock, Hip-hop, Dance, R&B / Soul, Slow ballad…*) from speed, loudness and how bright the sound is.
   - **What the words talk about** — *Love, Heartbreak, Party time,* or *Life & dreams*.
3. **You discover** — a ranked list of similar songs with:
   - a **match %** ring,
   - a plain-words reason (*"It has the same fast beat and that happy feeling"*),
   - filters (*Same beat / Same mood / Same story*),
   - a **Listen** link,
   - and an **About the artist** panel with real-life info: real name, where they were born, their story, what they're famous for, and a fun fact.

No song handy? Three **sample vibe** buttons let anyone try the flow instantly.

## Design

- **Colors:** deep black background with red tones — bright red `#ff3b46`, signature red `#e50914`, deep red `#8f0710` — used for gradients, glows and accents.
- **Feel:** premium and minimal — soft glass cards, rounded corners, glowing buttons, a pulsing equalizer while the app "listens", and smooth screen transitions.
- **Words:** everyday language only. "Beat speed" instead of *tempo/BPM*, "Type of music" instead of *genre*, "The words talk about" instead of *lyrical themes*.
- Fully responsive (phone → desktop), keyboard-accessible upload, and respects reduced-motion settings.

## Honest notes (prototype limits)

- The beat, energy and brightness analysis is **real** and runs locally. The "type of music" is a rough guess from those signals.
- Browsers can't understand **sung words** by themselves, so the lyrics topic is a stable per-file pick in this demo. The production version would plug a lyrics-recognition / lyrics-database service in at `pickTheme()` (`analyzer.js`).
- Recommendations come from a built-in demo catalog of 24 well-known songs (`catalog.js`). In production this would be a full music database + streaming-service API.
- Artist facts are written from public knowledge for demonstration; a live app would pull them from a music encyclopedia API.

## Files

| File | What it is |
|---|---|
| `index.html` | The three screens: Home (upload), Listening, Results |
| `style.css` | The red & black premium theme |
| `analyzer.js` | The real audio analysis + matching logic |
| `catalog.js` | Demo song catalog with artist real-life info |
| `app.js` | Screen flow, upload handling, rendering |
