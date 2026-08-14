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
  if (/[ğışİĞŞöüÖÜ]/.test(s)) return "tr";
  if (/[ñ¿¡]/.test(s)) return "es";
  if (/[àâêîôûœè]/.test(s)) return "fr";
  return "en";
}

const LANG_NAMES = { tr: "Turkish", es: "Spanish", fr: "French", en: "English" };

/* ---------- The surest way to know a song's language: its real words ----------
   Every language leans on its own little words. When we have the lyrics,
   counting those words tells us the language with high confidence. */

const LANG_STOPWORDS = {
  tr: ["bir", "bu", "ve", "ben", "sen", "beni", "seni", "bana", "sana", "ama",
    "gibi", "yok", "değil", "çok", "diye", "daha", "aşk", "gece", "seviyorum",
    "olsun", "artık", "şimdi", "hiç", "neden", "böyle", "kalbim", "sensiz",
    "yine", "kadar", "her", "canım", "gel", "beraber", "unutma"],
  es: ["el", "la", "los", "las", "que", "de", "y", "tu", "te", "mi", "no",
    "por", "para", "como", "está", "quiero", "amor", "corazón", "noche",
    "nunca", "siempre", "cuando", "porque", "vida", "conmigo", "eres",
    "todo", "nada", "más", "solo"],
  fr: ["je", "tu", "le", "la", "les", "de", "et", "que", "ne", "pas", "mon",
    "ma", "mes", "pour", "avec", "est", "c'est", "dans", "tout", "rien",
    "jamais", "toujours", "amour", "nuit", "cœur", "moi", "toi", "suis",
    "comme", "quand"],
  en: ["the", "you", "and", "to", "of", "it", "my", "in", "me", "we", "your",
    "is", "on", "for", "all", "but", "with", "love", "never", "always",
    "night", "heart", "when", "what", "don't", "know", "like", "just",
    "want", "got"],
};

function detectLangFromText(text) {
  const words = normalize(text).split(/[^a-z']+/).filter(Boolean);
  if (words.length < 15) return null;
  let best = null, bestShare = 0;
  for (const [lang, stops] of Object.entries(LANG_STOPWORDS)) {
    const stopSet = new Set(stops.map(normalize));
    let hits = 0;
    for (const w of words) if (stopSet.has(w)) hits++;
    const share = hits / words.length;
    if (share > bestShare) { bestShare = share; best = lang; }
  }
  return bestShare >= 0.05 ? best : null;
}

/* ==========================================================================
   Matching — compare the picked song to every other catalog song
   ========================================================================== */

/** Which types of music are close cousins of each other. */
const GENRE_NEIGHBORS = {
  [GENRES.POP]: [GENRES.DANCE, GENRES.RNB, GENRES.COUNTRY],
  [GENRES.DANCE]: [GENRES.POP, GENRES.LATIN],
  [GENRES.RNB]: [GENRES.POP, GENRES.HIPHOP, GENRES.REGGAE],
  [GENRES.HIPHOP]: [GENRES.RNB],
  [GENRES.ROCK]: [GENRES.POP],
  [GENRES.BALLAD]: [GENRES.RNB, GENRES.POP, GENRES.COUNTRY],
  [GENRES.LATIN]: [GENRES.DANCE, GENRES.POP],
  [GENRES.REGGAE]: [GENRES.RNB, GENRES.HIPHOP],
  [GENRES.COUNTRY]: [GENRES.POP, GENRES.BALLAD],
};

function matchSongs(profile) {
  const selfKey = normalize(profile.name) + "|" + normalize(profile.artist);
  const profileLang = profile.lang || "en";
  const profileArtist = normalize(profile.artist);
  const neighbors = GENRE_NEIGHBORS[profile.genre] || [];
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

      // The type of music leads: same type first, close cousins second,
      // everything else only as a last resort.
      const genreRank =
        song.genre === profile.genre ? 0 : neighbors.includes(song.genre) ? 1 : 2;
      if (genreRank === 0) { score += 45; reasons.push("genre"); }
      else if (genreRank === 1) { score += 15; reasons.push("genreClose"); }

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

      // Tiny stable tie-breaker so equal songs don't always sort the same way.
      score += hashString(song.title + profile.seed) % 7;

      const percent = Math.min(99, Math.max(55, Math.round(48 + score * 0.38)));
      return { song, score, percent, reasons, genreRank };
    })
    .sort((a, b) => a.genreRank - b.genreRank || b.score - a.score);
}

function whyItMatches(match, profile) {
  const bits = [];
  if (match.reasons.includes("genre")) bits.push(`the same type of music (${match.song.genre})`);
  if (match.reasons.includes("genreClose")) bits.push(`a close type of music (${match.song.genre})`);
  if (match.reasons.includes("artist")) bits.push("the same singer");
  if (match.reasons.includes("lang")) bits.push(`words sung in ${LANG_NAMES[profile.lang] || profile.lang} too`);
  if (match.reasons.includes("beat")) bits.push(`the same ${profile.speed.toLowerCase()} beat`);
  if (match.reasons.includes("mood")) bits.push(`that ${profile.mood.toLowerCase()} feeling`);
  if (match.reasons.includes("theme")) bits.push(`words about ${profile.theme.toLowerCase()} too`);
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
    albumId: (t.album && t.album.id) || null,
  };
}

/** The real genre of a backup-catalog song, from its album page. */
async function deezerAlbumGenre(albumId) {
  const d = await jsonp("https://api.deezer.com/album/" + albumId);
  const name = d && d.genres && d.genres.data && d.genres.data[0] && d.genres.data[0].name;
  if (!name) throw new Error("no album genre");
  return name;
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

/* ---------- Reading the actual words: lyrics from LRCLIB ----------
   LRCLIB is a free, open lyrics library (no account needed). When it has
   the song, we read the real words and see what they talk about — in
   Turkish, English, Spanish or French. */

function cleanSongTitle(title) {
  return title.replace(/\s*[\(\[].*$/, "").trim();
}

function cleanArtistName(artist) {
  return artist.split(/\s*(?:ft\.?\s|feat\.?\s|featuring\s|,|&|×)\s*/i)[0].trim();
}

async function fetchLyrics(artist, title) {
  const base = "https://lrclib.net/api";
  const a = encodeURIComponent(cleanArtistName(artist));
  const t = encodeURIComponent(cleanSongTitle(title));
  let record = null;
  const res = await fetchWithTimeout(`${base}/get?artist_name=${a}&track_name=${t}`, 6000);
  if (res.ok) {
    record = await res.json();
  } else {
    const res2 = await fetchWithTimeout(`${base}/search?artist_name=${a}&track_name=${t}`, 6000);
    if (!res2.ok) throw new Error("lyrics lookup failed");
    const list = await res2.json();
    record = Array.isArray(list) && list.length ? list[0] : null;
  }
  if (!record) throw new Error("no lyrics found");
  const text = record.plainLyrics ||
    (record.syncedLyrics || "").replace(/\[[^\]]*\]/g, " ");
  if (!text.trim()) throw new Error("no lyrics text");
  return text;
}

/** Words that signal each story, across our four languages. */
const THEME_WORDS = {
  [THEMES.LOVE]: [
    "love", "lover", "in love", "heart", "kiss", "aşk", "ask", "sevgil",
    "seviyorum", "sevdim", "kalb", "kalp", "yürek", "canım", "canim", "öp",
    "amor", "quiero", "te amo", "corazón", "corazon", "beso", "querte",
    "amour", "aime", "cœur", "coeur", "embrasse",
  ],
  [THEMES.HEARTBREAK]: [
    "goodbye", "tears", "cry", "broken", "without you", "miss you", "alone",
    "hurt", "sorry", "ayrıl", "ayril", "veda", "unut", "gözyaş", "gozyas",
    "hüzün", "huzun", "acı", "aci", "yalnız", "yalniz", "pişman", "pisman",
    "sensiz", "adiós", "adios", "llor", "dolor", "olvid", "triste", "perdí",
    "perdi", "seul", "pleur", "quitte", "pardonne", "chagrin",
  ],
  [THEMES.PARTY]: [
    "dance", "dancing", "party", "club", "tonight", "shake", "dj",
    "dans", "oyna", "eğlen", "eglen", "gece boyu",
    "baila", "bailando", "fiesta", "rumba", "perreo",
    "danse", "fête", "fete", "bouge", "soirée", "soiree",
  ],
  [THEMES.LIFE]: [
    "life", "dream", "world", "believe", "alive", "free", "road",
    "hayat", "dünya", "dunya", "hayal", "umut", "kader", "yol", "yaşa", "yasa",
    "vida", "sueño", "sueno", "mundo", "camino", "libre",
    "vie", "rêve", "reve", "monde", "chemin", "libre",
  ],
};

/** What the real words talk about. Returns a theme, or null if unclear. */
function themeFromLyrics(text) {
  const t = normalize(text);
  const scores = {};
  for (const [theme, words] of Object.entries(THEME_WORDS)) {
    let score = 0;
    for (const word of words) {
      const hits = t.split(normalize(word)).length - 1;
      score += hits;
    }
    scores[theme] = score;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!ranked[0][1] || ranked[0][1] < 2) return null;
  return ranked[0][0];
}

/**
 * The story of the lyrics when we couldn't read the real words —
 * a stable pick per song, nudged by its mood.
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

/* ---------- Listening deeper: is the song in a bright or a dark key? ----------
   Songs in a major key sound bright and happy; songs in a minor key sound
   dark and emotional. We find out by measuring which notes the song leans
   on — the same clue human ears use. */

function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = i + k + len / 2;
        const or_ = re[b] * cr - im[b] * ci;
        const oi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - or_; im[b] = im[a] - oi;
        re[a] += or_; im[a] += oi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

function pearsonRotated(chroma, profile, rot) {
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < 12; i++) {
    const x = chroma[(i + rot) % 12], y = profile[i];
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  const cov = sxy - (sx * sy) / 12;
  const den = Math.sqrt((sxx - (sx * sx) / 12) * (syy - (sy * sy) / 12));
  return den ? cov / den : 0;
}

const KEY_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KEY_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Returns { mode: "major"|"minor", brightness (Hz) } or null. */
function detectKeyAndBrightness(mono, sr) {
  const N = 4096;
  if (mono.length < N) return null;
  const chroma = new Float32Array(12);
  const hop = Math.max(N, Math.floor(mono.length / 40));
  const re = new Float32Array(N), im = new Float32Array(N);
  let centroidSum = 0, frames = 0;
  for (let start = 0; start + N <= mono.length; start += hop) {
    for (let i = 0; i < N; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
      re[i] = mono[start + i] * w;
      im[i] = 0;
    }
    fftInPlace(re, im);
    let mag = 0, weighted = 0;
    for (let b = 1; b < N / 2; b++) {
      const f = (b * sr) / N;
      const m = Math.hypot(re[b], im[b]);
      mag += m; weighted += m * f;
      if (f >= 55 && f <= 4000) {
        const pc = ((Math.round(12 * Math.log2(f / 440)) % 12) + 21) % 12;
        chroma[pc] += m;
      }
    }
    if (mag > 0) { centroidSum += weighted / mag; frames++; }
  }
  if (!frames) return null;
  let best = { mode: null, r: -2 };
  for (let rot = 0; rot < 12; rot++) {
    const rMaj = pearsonRotated(chroma, KEY_MAJOR, rot);
    const rMin = pearsonRotated(chroma, KEY_MINOR, rot);
    if (rMaj > best.r) best = { mode: "major", r: rMaj };
    if (rMin > best.r) best = { mode: "minor", r: rMin };
  }
  return { mode: best.mode, brightness: centroidSum / frames };
}

/** Judge the type of music from the sound itself, when the catalog gives none. */
function pickGenreFromSound(bpm, energy, brightnessHz, seed) {
  const fast = bpm > 125, slow = bpm < 90;
  const loud = energy > 0.12, quiet = energy < 0.06;
  const bright = brightnessHz > 1900;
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

/** Mood from what we actually heard: key, speed and loudness. */
function pickMoodFromSound(bpm, energy, mode, seed) {
  if (!mode) return pickMood(bpm, energy, seed);
  const fast = bpm >= 120, slow = bpm <= 95;
  const loud = energy > 0.1;
  if (mode === "minor") return fast ? MOODS.ENERGY : MOODS.SAD;
  if (fast) return loud ? MOODS.ENERGY : MOODS.HAPPY;
  if (slow) return MOODS.CALM;
  return loud ? MOODS.HAPPY : MOODS.CALM;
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

/** Really listen to the 30-second preview: beat, loudness, key, brightness. */
async function analyzePreview(item) {
  if (!item.previewUrl) throw new Error("no preview");
  const res = await fetchWithTimeout(item.previewUrl, 8000);
  if (!res.ok) throw new Error("preview fetch failed");
  const buf = await res.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const audio = await ctx.decodeAudioData(buf);
  ctx.close();
  const mono = mixToMono(audio);
  const env = energyEnvelope(mono, 2048, 512);
  const key = detectKeyAndBrightness(mono, audio.sampleRate);
  return {
    tempo: estimateTempo(env, audio.sampleRate / 512),
    energy: env.reduce((a, b) => a + b, 0) / (env.length || 1),
    mode: key ? key.mode : null,
    brightness: key ? key.brightness : null,
  };
}

async function profileFromRemote(item) {
  const seed = hashString(item.title + "|" + item.artist);

  // Three real lookups at once: the sound, the words, and (when the catalog
  // gave no genre) the album's genre page.
  const [audioR, lyricsR, albumGenreR] = await Promise.allSettled([
    analyzePreview(item),
    fetchLyrics(item.artist, item.title),
    item.rawGenre || !item.albumId
      ? Promise.reject(new Error("not needed"))
      : deezerAlbumGenre(item.albumId),
  ]);

  const audio = audioR.status === "fulfilled" ? audioR.value : null;
  let tempo = audio && audio.tempo;
  let energy = audio ? audio.energy : null;

  // Type of music: the platform's own genre first, then the album's genre,
  // then a judgement from the sound itself.
  const rawGenre =
    item.rawGenre ||
    (albumGenreR.status === "fulfilled" ? albumGenreR.value : "");
  let genre, genreLabel, genreSource;
  if (rawGenre) {
    genre = friendlyGenre(rawGenre);
    genreLabel = platformGenreLabel(rawGenre);
    genreSource = "platform";
  } else if (audio && tempo) {
    genre = pickGenreFromSound(tempo, energy, audio.brightness || 1500, seed);
    genreLabel = genre;
    genreSource = "sound";
  } else {
    genre = GENRES.POP;
    genreLabel = genre;
    genreSource = "guess";
  }

  if (!tempo) tempo = GENRE_TEMPO_GUESS[genre] + (seed % 21) - 10;
  if (energy == null) energy = GENRE_ENERGY_GUESS[genre];

  // Mood: from what we actually heard — key (bright/dark), speed, loudness.
  const mood = audio
    ? pickMoodFromSound(tempo, energy, audio.mode, seed)
    : pickMood(tempo, energy, seed);

  // The words: read the real lyrics when they exist — for what they talk
  // about AND for what language they're sung in.
  let theme = null, lyricsFound = false, langFromLyrics = null;
  if (lyricsR.status === "fulfilled") {
    theme = themeFromLyrics(lyricsR.value);
    if (theme) lyricsFound = true;
    langFromLyrics = detectLangFromText(lyricsR.value);
  }
  if (!theme) theme = pickTheme(mood, seed >>> 2);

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
    genreSource,
    mood,
    moodSource: audio ? "sound" : "guess",
    theme,
    lyricsFound,
    guessedTheme: !lyricsFound,
    lang: langFromLyrics || guessLang(item),
    langSource: langFromLyrics ? "lyrics" : "guess",
    seed,
  };
}
