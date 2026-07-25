/* ==========================================================================
   SongMatch — song listener
   Really listens to the uploaded file with the Web Audio API:
     · beat speed  → found by measuring how often the loud "hits" repeat
     · energy      → how loud and lively the song is overall
     · brightness  → how sharp / sparkly the sound is
   From those we describe the song in plain words (type, mood, beat, story).
   If the file can't be decoded, we fall back to a stable guess based on the
   file itself so the demo always works.
   ========================================================================== */

/** Small stable hash so the same file always gets the same fallback result. */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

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
  // Onset strength: how much louder each slice is than the one before.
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
    const preference = 1 - Math.abs(bpm - 118) / 400;
    score *= preference;
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (!bestLag) return null;
  let bpm = (60 * frameRate) / bestLag;
  while (bpm < 60) bpm *= 2;
  while (bpm > 190) bpm /= 2;
  return Math.round(bpm);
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

function speedClass(bpm) {
  if (bpm < 90) return "Slow";
  if (bpm <= 125) return "Medium";
  return "Fast";
}

function pickGenre(bpm, energy, brightness, seed) {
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
 * so this demo makes a stable pick per file; the full app would plug in a
 * lyrics-recognition service here. Moods nudge the pick so it feels right.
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

/** Analyze an uploaded audio file. Always resolves with a full profile. */
async function analyzeFile(file) {
  const seed = hashString(file.name + "|" + file.size);
  let bpm = null, energy = null, brightness = null;

  try {
    const arrayBuf = await file.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const audio = await ctx.decodeAudioData(arrayBuf);
    ctx.close();

    // Listen to up to 70 seconds from the middle of the song.
    const sr = audio.sampleRate;
    const mono = mixToMono(audio);
    const span = Math.min(mono.length, 70 * sr);
    const start = Math.max(0, Math.floor((mono.length - span) / 2));
    const clip = mono.subarray(start, start + span);

    const frameSize = 2048, hop = 512;
    const env = energyEnvelope(clip, frameSize, hop);
    const frameRate = sr / hop;

    bpm = estimateTempo(env, frameRate);
    energy = env.reduce((a, b) => a + b, 0) / (env.length || 1);
    brightness = zeroCrossingRate(clip);
  } catch (err) {
    // File couldn't be decoded — fall through to the stable fallback below.
    console.warn("SongMatch: could not decode audio, using fallback.", err);
  }

  if (!bpm) bpm = 70 + (seed % 110);                    // 70–179
  if (energy == null) energy = 0.04 + ((seed >> 3) % 100) / 700;
  if (brightness == null) brightness = 0.04 + ((seed >> 5) % 100) / 900;

  const mood = pickMood(bpm, energy, seed);
  return {
    name: file.name.replace(/\.[a-z0-9]+$/i, ""),
    tempo: bpm,
    speed: speedClass(bpm),
    genre: pickGenre(bpm, energy, brightness, seed),
    mood,
    theme: pickTheme(mood, seed >>> 2),
    seed,
  };
}

/** Ready-made profiles for the "no file handy" demo buttons. */
const DEMO_PROFILES = {
  party: {
    name: "Sample: fast & happy",
    tempo: 126, speed: "Fast",
    genre: GENRES.DANCE, mood: MOODS.HAPPY, theme: THEMES.PARTY, seed: 11,
  },
  heartbreak: {
    name: "Sample: slow & emotional",
    tempo: 72, speed: "Slow",
    genre: GENRES.BALLAD, mood: MOODS.SAD, theme: THEMES.HEARTBREAK, seed: 23,
  },
  chill: {
    name: "Sample: smooth & chill",
    tempo: 92, speed: "Medium",
    genre: GENRES.RNB, mood: MOODS.CALM, theme: THEMES.LOVE, seed: 37,
  },
};

/* ==========================================================================
   Matching — compare the profile to every catalog song
   ========================================================================== */

function matchSongs(profile) {
  return CATALOG.map((song) => {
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
