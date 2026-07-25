/* ==========================================================================
   SongMatch — search & matching
   Users type a song name. We show songs with that name — always with the
   artist, so it's clear which song is which — then match the picked song
   against the whole catalog by beat, mood, story and type of music.
   ========================================================================== */

/** Small stable hash so the same song always gets the same tie-breakers. */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function speedClass(bpm) {
  if (bpm < 90) return "Slow";
  if (bpm <= 125) return "Medium";
  return "Fast";
}

/** Lowercase and drop accents so "titi" finds "Títi". */
function normalize(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Find songs whose name (or artist) matches what the user typed. */
function searchSongs(query) {
  const q = normalize(query.trim());
  if (!q) return [];
  const scored = [];
  for (const song of CATALOG) {
    const title = normalize(song.title);
    const artist = normalize(song.artist);
    let score = 0;
    if (title.startsWith(q)) score = 40;
    else if (title.split(/\s+/).some((w) => w.startsWith(q))) score = 30;
    else if (title.includes(q)) score = 20;
    else if (artist.startsWith(q)) score = 14;
    else if (artist.split(/\s+/).some((w) => w.startsWith(q))) score = 10;
    else if (artist.includes(q)) score = 6;
    if (score) scored.push({ song, score });
  }
  scored.sort((a, b) => b.score - a.score || a.song.title.localeCompare(b.song.title));
  return scored.slice(0, 6).map((x) => x.song);
}

/** Songs shown on the home screen as one-tap picks. */
const POPULAR_TITLES = ["Blinding Lights", "Kill Bill", "Espresso", "Flowers"];
function popularSongs() {
  return POPULAR_TITLES
    .map((t) => CATALOG.find((s) => s.title === t))
    .filter(Boolean);
}

/** Everything we know about the picked song, in one place. */
function profileFromSong(song) {
  return {
    song,
    name: song.title,
    artist: song.artist,
    tempo: song.tempo,
    speed: speedClass(song.tempo),
    genre: song.genre,
    mood: song.mood,
    theme: song.theme,
    seed: hashString(song.title + "|" + song.artist),
  };
}

/* ==========================================================================
   Matching — compare the picked song to every other catalog song
   ========================================================================== */

function matchSongs(profile) {
  return CATALOG.filter((song) => song !== profile.song)
    .map((song) => {
      let score = 0;
      const reasons = [];

      if (speedClass(song.tempo) === profile.speed) {
        score += 30;
        reasons.push("beat");
      } else {
        score += Math.max(0, 18 - Math.abs(song.tempo - profile.tempo) / 5);
      }
      if (song.mood === profile.mood) { score += 30; reasons.push("mood"); }
      if (song.theme === profile.theme) { score += 22; reasons.push("theme"); }
      if (song.genre === profile.genre) { score += 18; reasons.push("genre"); }

      // Tiny stable tie-breaker so equal songs don't always sort the same way.
      score += hashString(song.title + profile.seed) % 7;

      const percent = Math.min(99, Math.max(55, Math.round(52 + score * 0.45)));
      return { song, score, percent, reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 9);
}

function whyItMatches(match, profile) {
  const bits = [];
  if (match.reasons.includes("beat")) bits.push(`the same ${profile.speed.toLowerCase()} beat`);
  if (match.reasons.includes("mood")) bits.push(`that ${profile.mood.toLowerCase()} feeling`);
  if (match.reasons.includes("theme")) bits.push(`words about ${profile.theme.toLowerCase()} too`);
  if (match.reasons.includes("genre")) bits.push(`the same type of music (${match.song.genre})`);
  if (!bits.length) return "A fresh pick that still fits your vibe.";
  if (bits.length === 1) return `It has ${bits[0]}.`;
  const last = bits.pop();
  return `It has ${bits.join(", ")} and ${last}.`;
}
