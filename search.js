/* ==========================================================================
   SongMatch — search & matching
   Users type a song name. We search millions of songs live through Apple's
   free public song catalog (plus our own tagged catalog) and always show the
   artist next to each title, so it's clear which song is which. Picking a
   song reads its vibe — really analyzing its 30-second preview when we can —
   then matches it against our tagged catalog by beat, mood, story and type.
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
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i"); // Turkish dotless i has no accent to strip — map it by hand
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
const POPULAR_TITLES = [
  "Blinding Lights", "Şımarık", "Despacito",
  "Dernière Danse", "Kill Bill", "Espresso",
];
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
    year: song.year,
    artwork: "",
    previewUrl: "",
    tempo: song.tempo,
    speed: speedClass(song.tempo),
    genre: song.genre,
    genreLabel: song.genre,
    mood: song.mood,
    theme: song.theme,
    guessedTheme: false,
    lang: song.lang || "en",
    seed: hashString(song.title + "|" + song.artist),
  };
}

/** What language a live-catalog song is sung in, from its genre and letters. */
function guessLang(item) {
  const g = (item.rawGenre || "").toLowerCase();
  if (g.includes("turk") || g.includes("arabes")) return "tr";
  if (g.includes("french") || g.includes("chanson")) return "fr";
  if (g.includes("latin") || g.includes("reggaeton") || g.includes("flamenco")) return "es";
  const s = item.title + " " + item.artist;
  if (/[ğışİĞŞ]/.test(s)) return "tr";
  if (/[ñ¿¡]/.test(s)) return "es";
  if (/[àâêîôûœè]/.test(s)) return "fr";
  return "en";
}

const LANG_NAMES = { tr: "Turkish", es: "Spanish", fr: "French", en: "English" };

/* ==========================================================================
   Matching — compare the picked song to every other catalog song
   ========================================================================== */

function matchSongs(profile) {
  const selfKey = normalize(profile.name) + "|" + normalize(profile.artist);
  const profileLang = profile.lang || "en";
  const profileArtist = normalize(profile.artist);
  // For live picks the "words talk about" is a guess, so it counts less.
  const themeWeight = profile.guessedTheme ? 10 : 22;

  return CATALOG.filter(
    (song) =>
      song !== profile.song &&
      normalize(song.title) + "|" + normalize(song.artist) !== selfKey
  )
    .map((song) => {
      let score = 0;
      const reasons = [];

      if (normalize(song.artist) === profileArtist ||
          normalize(song.artist).includes(profileArtist)) {
        score += 35;
        reasons.push("artist");
      }
      if ((song.lang || "en") === profileLang) {
        // Sharing Turkish/Spanish/French is a strong bond; sharing English
        // says little, since most songs are in English.
        score += profileLang === "en" ? 6 : 26;
        if (profileLang !== "en") reasons.push("lang");
      }
      if (speedClass(song.tempo) === profile.speed) {
        score += 30;
        reasons.push("beat");
      } else {
        score += Math.max(0, 18 - Math.abs(song.tempo - profile.tempo) / 5);
      }
      if (song.mood === profile.mood) { score += 30; reasons.push("mood"); }
      if (song.theme === profile.theme) { score += themeWeight; reasons.push("theme"); }
      if (song.genre === profile.genre) { score += 20; reasons.push("genre"); }

      // Tiny stable tie-breaker so equal songs don't always sort the same way.
      score += hashString(song.title + profile.seed) % 7;

      const percent = Math.min(99, Math.max(55, Math.round(50 + score * 0.4)));
      return { song, score, percent, reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 9);
}

function whyItMatches(match, profile) {
  const bits = [];
  if (match.reasons.includes("artist")) bits.push("the same singer");
  if (match.reasons.includes("lang")) bits.push(`words sung in ${LANG_NAMES[profile.lang] || profile.lang} too`);
  if (match.reasons.includes("beat")) bits.push(`the same ${profile.speed.toLowerCase()} beat`);
  if (match.reasons.includes("mood")) bits.push(`that ${profile.mood.toLowerCase()} feeling`);
  if (match.reasons.includes("theme")) bits.push(`words about ${profile.theme.toLowerCase()} too`);
  if (match.reasons.includes("genre")) bits.push(`the same type of music (${match.song.genre})`);
  if (!bits.length) return "A fresh pick that still fits your vibe.";
  if (bits.length === 1) return `It has ${bits[0]}.`;
  const last = bits.pop();
  return `It has ${bits.join(", ")} and ${last}.`;
}

/* ==========================================================================
   Live search — Apple's free public song catalog (no account needed)
   ========================================================================== */

const SONG_API = "https://itunes.apple.com/search";

/** fetch with a timeout, so a slow or blocked network never hangs the app. */
function fetchWithTimeout(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

/** Turn the API's genre names into our friendly ones. */
function friendlyGenre(rawGenre) {
  const g = (rawGenre || "").toLowerCase();
  if (g.includes("hip") || g.includes("rap")) return GENRES.HIPHOP;
  if (g.includes("dance") || g.includes("electronic") || g.includes("house") || g.includes("techno")) return GENRES.DANCE;
  if (g.includes("rock") || g.includes("metal") || g.includes("punk") || g.includes("alternative") || g.includes("grunge")) return GENRES.ROCK;
  if (g.includes("r&b") || g.includes("soul") || g.includes("funk")) return GENRES.RNB;
  if (g.includes("latin") || g.includes("reggaeton")) return GENRES.LATIN;
  if (g.includes("reggae")) return GENRES.REGGAE;
  if (g.includes("country")) return GENRES.COUNTRY;
  if (g.includes("singer") || g.includes("songwriter") || g.includes("easy listening")) return GENRES.BALLAD;
  return GENRES.POP;
}

function remoteItem(r) {
  if (!r || !r.trackName || !r.artistName) return null;
  return {
    remote: true,
    title: r.trackName,
    artist: r.artistName,
    year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : "",
    rawGenre: r.primaryGenreName || "",
    artwork: r.artworkUrl100 || "",
    previewUrl: r.previewUrl || "",
    appleUrl: r.trackViewUrl || "",
  };
}

/* ---------- Second live catalog: Deezer (~90 million songs) ----------
   Deezer answers through JSONP — a script tag, not a fetch — so it works
   from any page, even opened straight from a file, and its request limits
   are far more generous than Apple's (~50 calls every 5 seconds). */

let jsonpCounter = 0;
function jsonp(url, ms = 6000) {
  return new Promise((resolve, reject) => {
    const cb = "__songmatchCb" + (++jsonpCounter);
    const script = document.createElement("script");
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("jsonp timeout"));
    }, ms);
    function cleanup() {
      clearTimeout(timer);
      // A very late answer just cleans itself up quietly.
      window[cb] = () => { delete window[cb]; };
      script.remove();
    }
    window[cb] = (data) => { cleanup(); resolve(data); };
    script.onerror = () => { cleanup(); reject(new Error("jsonp failed")); };
    script.src = url + (url.includes("?") ? "&" : "?") + "output=jsonp&callback=" + cb;
    document.head.appendChild(script);
  });
}

function deezerItem(t) {
  if (!t || !t.title || !t.artist || !t.artist.name) return null;
  return {
    remote: true,
    title: t.title,
    artist: t.artist.name,
    year: "", // Deezer's quick search doesn't include the year
    rawGenre: "",
    artwork: (t.album && (t.album.cover_medium || t.album.cover)) || "",
    previewUrl: t.preview || "",
    appleUrl: "",
  };
}

async function searchDeezer(query, limit = 15) {
  const data = await jsonp(
    "https://api.deezer.com/search?q=" + encodeURIComponent(query) + "&limit=" + limit
  );
  if (!data || !Array.isArray(data.data)) throw new Error("deezer search failed");
  return data.data.map(deezerItem).filter(Boolean);
}

/* ---------- Apple's song stores ----------
   Apple allows only ~20 calls per minute, so we choose stores carefully:
   always the US and Turkish stores, plus France/Spain only when the words
   being typed look French or Spanish. */

function storefrontsFor(query) {
  const stores = ["US", "TR"];
  const q = query.toLowerCase();
  if (/[éèêëàâîïôûùœ]/.test(q)) stores.push("FR");
  if (/[ñáíóú¿¡]/.test(q)) stores.push("ES");
  return stores;
}

async function fetchStorefront(query, country, limit) {
  const url = `${SONG_API}?term=${encodeURIComponent(query)}&entity=song&limit=${limit}&country=${country}`;
  const res = await fetchWithTimeout(url, 6000);
  if (!res.ok) throw new Error("search failed: " + res.status);
  const data = await res.json();
  return (data.results || []).map(remoteItem).filter(Boolean);
}

/**
 * Search the platform catalog. Every suggestion comes from Apple Music's
 * catalog, so a song we show really exists on the big platforms — and a
 * song the platforms don't have is simply not shown. Deezer steps in only
 * as an emergency backup when Apple can't be reached at all, so the search
 * never dies. Results are interleaved store by store and deduped; every
 * answer is remembered, so retyping the same thing costs nothing.
 */
const searchCache = new Map();

async function searchRemote(query) {
  const cacheKey = normalize(query.trim());
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const settled = await Promise.allSettled(
    storefrontsFor(query).map((c) => fetchStorefront(query, c, 8))
  );
  let lists = settled
    .filter((s) => s.status === "fulfilled")
    .map((s) => s.value);
  if (!lists.length) {
    // Apple is unreachable (blocked or throttled) — Deezer keeps us alive.
    lists = [await searchDeezer(query)];
  }

  const seen = new Set();
  const items = [];
  for (let i = 0; i < 15; i++) {
    for (const list of lists) {
      const item = list[i];
      if (!item) continue;
      const key = normalize(item.title) + "|" + normalize(item.artist);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }
  searchCache.set(cacheKey, items);
  return items;
}

/* ==========================================================================
   Exact platform pages for a picked song, resolved through song.link —
   a public service that finds the same song on YouTube Music, Spotify
   and Apple Music.
   ========================================================================== */

async function resolvePlatformLinks(appleUrl) {
  const res = await fetchWithTimeout(
    "https://api.song.link/v1-alpha.1/links?songIfSingle=true&url=" +
      encodeURIComponent(appleUrl),
    8000
  );
  if (!res.ok) throw new Error("link lookup failed: " + res.status);
  const data = await res.json();
  return data.linksByPlatform || {};
}

/** Drop remote results that duplicate a catalog song we already show. */
function dedupeAgainstCatalog(remoteList, localList) {
  const localKeys = new Set(
    localList.map((s) => normalize(s.title) + "|" + normalize(s.artist))
  );
  return remoteList.filter(
    (item) => !localKeys.has(normalize(item.title) + "|" + normalize(item.artist))
  );
}

/** More songs by the same artist — Apple (US + TR) and Deezer together. */
const artistCache = new Map();

async function moreFromArtist(artist, excludeTitle) {
  const cacheKey = "artist|" + normalize(artist);
  const cached = artistCache.get(cacheKey);

  const build = (lists) => {
    const seen = new Set([normalize(excludeTitle).replace(/\s*[\(\[].*$/, "")]);
    const items = [];
    for (let i = 0; i < 25 && items.length < 5; i++) {
      for (const list of lists) {
        const item = list[i];
        if (!item || normalize(item.artist) !== normalize(artist)) continue;
        // Treat "Song", "Song (Radio Edit)" and "Song [Live]" as the same song.
        const key = normalize(item.title).replace(/\s*[\(\[].*$/, "");
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(item);
        if (items.length >= 5) break;
      }
    }
    return items;
  };
  if (cached) return build(cached);

  const settled = await Promise.allSettled([
    ...["US", "TR"].map((c) =>
      fetchWithTimeout(
        `${SONG_API}?term=${encodeURIComponent(artist)}&entity=song&attribute=artistTerm&limit=25&country=${c}`,
        6000
      )
        .then((res) => {
          if (!res.ok) throw new Error("artist search failed");
          return res.json();
        })
        .then((data) => (data.results || []).map(remoteItem).filter(Boolean))
    ),
    searchDeezer('artist:"' + artist + '"', 25),
  ]);
  const lists = settled
    .filter((s) => s.status === "fulfilled")
    .map((s) => s.value);
  if (!lists.length) throw new Error("artist search unreachable");

  artistCache.set(cacheKey, lists);
  return build(lists);
}

/* ==========================================================================
   Artist info, live from Wikipedia (for songs outside our catalog)
   ========================================================================== */

async function wikiArtistInfo(artist) {
  // "Mark Ronson ft. Bruno Mars" → look up "Mark Ronson"
  const name = artist.split(/\s*(?:ft\.?\s|feat\.?\s|featuring\s|,|×)\s*/i)[0].trim();
  const lookup = async (page) => {
    const res = await fetchWithTimeout(
      "https://en.wikipedia.org/api/rest_v1/page/summary/" +
        encodeURIComponent(page.replace(/ /g, "_")), 6000);
    if (!res.ok) throw new Error("no wiki page");
    return res.json();
  };
  let d = await lookup(name);
  if (d.type && d.type.includes("disambiguation")) d = await lookup(`${name} (musician)`);
  if (!d.extract) throw new Error("no summary");
  return {
    name: d.title || name,
    who: d.description || "",
    story: d.extract,
    photo: d.thumbnail ? d.thumbnail.source : "",
  };
}

/* ==========================================================================
   Reading the vibe of a live-catalog song
   Really listens to the song's 30-second preview when the network allows;
   otherwise falls back to a sensible guess from its genre.
   ========================================================================== */

function mixToMono(audioBuffer) {
  const ch0 = audioBuffer.getChannelData(0);
  if (audioBuffer.numberOfChannels === 1) return ch0;
  const ch1 = audioBuffer.getChannelData(1);
  const out = new Float32Array(ch0.length);
  for (let i = 0; i < ch0.length; i++) out[i] = (ch0[i] + ch1[i]) / 2;
  return out;
}

/** Loudness envelope: one number per short slice of the song. */
function energyEnvelope(samples, frameSize, hop) {
  const frames = Math.floor((samples.length - frameSize) / hop);
  const env = new Float32Array(Math.max(frames, 0));
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const start = f * hop;
    for (let i = 0; i < frameSize; i += 4) {
      const v = samples[start + i];
      sum += v * v;
    }
    env[f] = Math.sqrt(sum / (frameSize / 4));
  }
  return env;
}

/** Beat speed: find the gap at which the loud hits repeat most strongly. */
function estimateTempo(env, frameRate) {
  const onset = new Float32Array(env.length);
  for (let i = 1; i < env.length; i++) {
    onset[i] = Math.max(0, env[i] - env[i - 1]);
  }
  const minBpm = 60, maxBpm = 190;
  const minLag = Math.floor((60 / maxBpm) * frameRate);
  const maxLag = Math.ceil((60 / minBpm) * frameRate);
  let bestLag = 0, bestScore = -1;
  for (let lag = minLag; lag <= maxLag && lag < onset.length; lag++) {
    let score = 0;
    for (let i = 0; i + lag < onset.length; i++) score += onset[i] * onset[i + lag];
    // Slightly prefer typical song speeds so we don't pick double/half speed.
    const bpm = (60 * frameRate) / lag;
    score *= 1 - Math.abs(bpm - 118) / 400;
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (!bestLag) return null;
  let bpm = (60 * frameRate) / bestLag;
  while (bpm < 60) bpm *= 2;
  while (bpm > 190) bpm /= 2;
  return Math.round(bpm);
}

function pickMood(bpm, energy, seed) {
  const fast = bpm > 125, slow = bpm < 90;
  const loud = energy > 0.12, quiet = energy < 0.06;
  if (fast && loud) return MOODS.ENERGY;
  if (slow && quiet) return seed % 2 ? MOODS.SAD : MOODS.CALM;
  if (slow) return MOODS.CALM;
  if (loud) return MOODS.HAPPY;
  return seed % 3 === 0 ? MOODS.CALM : MOODS.HAPPY;
}

/**
 * The story of the lyrics. A browser can't understand sung words by itself,
 * so this is a stable pick per song, nudged by its mood; the full app would
 * plug a lyrics-recognition service in here.
 */
function pickTheme(mood, seed) {
  const options = {
    [MOODS.SAD]: [THEMES.HEARTBREAK, THEMES.HEARTBREAK, THEMES.LOVE, THEMES.LIFE],
    [MOODS.CALM]: [THEMES.LOVE, THEMES.HEARTBREAK, THEMES.LIFE, THEMES.LOVE],
    [MOODS.HAPPY]: [THEMES.PARTY, THEMES.LOVE, THEMES.LIFE, THEMES.PARTY],
    [MOODS.ENERGY]: [THEMES.PARTY, THEMES.LIFE, THEMES.LOVE, THEMES.PARTY],
  };
  const list = options[mood] || Object.values(THEMES);
  return list[Math.abs(seed) % list.length];
}

/** How sharp/sparkly the sound is: how often the wave crosses zero. */
function zeroCrossingRate(samples) {
  let crossings = 0;
  const step = 4;
  for (let i = step; i < samples.length; i += step) {
    if ((samples[i] >= 0) !== (samples[i - step] >= 0)) crossings++;
  }
  return crossings / (samples.length / step);
}

/** Judge the type of music from the sound itself, when the catalog gives none. */
function pickGenreFromSound(bpm, energy, brightness, seed) {
  const fast = bpm > 125, slow = bpm < 90;
  const loud = energy > 0.12, quiet = energy < 0.06;
  const bright = brightness > 0.09;
  if (slow && quiet) return GENRES.BALLAD;
  if (slow && bright) return GENRES.RNB;
  if (slow) return seed % 2 ? GENRES.RNB : GENRES.HIPHOP;
  if (fast && loud && !bright) return GENRES.ROCK;
  if (fast && bright) return GENRES.DANCE;
  if (fast) return seed % 2 ? GENRES.POP : GENRES.HIPHOP;
  if (loud && bright) return GENRES.DANCE;
  if (loud) return GENRES.POP;
  return seed % 2 ? GENRES.POP : GENRES.RNB;
}

/** The platform's own genre names, tidied up for the screen. */
function platformGenreLabel(raw) {
  const map = {
    "hip-hop/rap": "Hip-hop",
    "r&b/soul": "R&B / Soul",
    "singer/songwriter": "Singer & songwriter",
    "alternative": "Alternative rock",
    "türkçe pop": "Turkish Pop",
    "worldwide": "World",
  };
  return map[raw.toLowerCase()] || raw;
}

/** Typical beat speeds and energy per type of music, for when we can't listen. */
const GENRE_TEMPO_GUESS = {
  [GENRES.DANCE]: 122, [GENRES.HIPHOP]: 95, [GENRES.ROCK]: 130,
  [GENRES.RNB]: 90, [GENRES.BALLAD]: 72, [GENRES.LATIN]: 100,
  [GENRES.REGGAE]: 78, [GENRES.POP]: 112, [GENRES.COUNTRY]: 104,
};
const GENRE_ENERGY_GUESS = {
  [GENRES.DANCE]: 0.16, [GENRES.HIPHOP]: 0.13, [GENRES.ROCK]: 0.16,
  [GENRES.RNB]: 0.08, [GENRES.BALLAD]: 0.05, [GENRES.LATIN]: 0.13,
  [GENRES.REGGAE]: 0.08, [GENRES.POP]: 0.11, [GENRES.COUNTRY]: 0.1,
};

async function profileFromRemote(item) {
  const seed = hashString(item.title + "|" + item.artist);
  let tempo = null, energy = null, brightness = null;

  if (item.previewUrl) {
    try {
      const res = await fetchWithTimeout(item.previewUrl, 8000);
      if (!res.ok) throw new Error("preview fetch failed");
      const buf = await res.arrayBuffer();
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const audio = await ctx.decodeAudioData(buf);
      ctx.close();
      const mono = mixToMono(audio);
      const env = energyEnvelope(mono, 2048, 512);
      tempo = estimateTempo(env, audio.sampleRate / 512);
      energy = env.reduce((a, b) => a + b, 0) / (env.length || 1);
      brightness = zeroCrossingRate(mono);
    } catch (err) {
      console.warn("SongMatch: could not listen to the preview, using a genre guess.", err);
    }
  }

  // Type of music: trust the platform's own genre when it gives one;
  // otherwise judge it from the sound of the preview itself.
  let genre, genreLabel;
  if (item.rawGenre) {
    genre = friendlyGenre(item.rawGenre);
    genreLabel = platformGenreLabel(item.rawGenre);
  } else if (tempo != null && energy != null) {
    genre = pickGenreFromSound(tempo, energy, brightness == null ? 0.08 : brightness, seed);
    genreLabel = genre;
  } else {
    genre = GENRES.POP;
    genreLabel = genre;
  }

  if (!tempo) tempo = GENRE_TEMPO_GUESS[genre] + (seed % 21) - 10;
  if (energy == null) energy = GENRE_ENERGY_GUESS[genre];

  const mood = pickMood(tempo, energy, seed);
  return {
    song: null,
    remoteItem: item,
    name: item.title,
    artist: item.artist,
    year: item.year,
    artwork: item.artwork,
    previewUrl: item.previewUrl,
    tempo,
    speed: speedClass(tempo),
    genre,
    genreLabel,
    mood,
    theme: pickTheme(mood, seed >>> 2),
    guessedTheme: true,
    lang: guessLang(item),
    seed,
  };
}
