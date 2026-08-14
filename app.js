/* ==========================================================================
   SongMatch — app flow
   Home (type a song name, live search) → Reading its vibe → Results
   ========================================================================== */

const $ = (id) => document.getElementById(id);

const screens = {
  home: $("screen-home"),
  analyzing: $("screen-analyzing"),
  results: $("screen-results"),
};

let currentMatches = [];
let currentProfile = null;

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  // Force the enter animation to replay.
  void screens[name].offsetWidth;
  screens[name].classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function initialsOf(artist) {
  return artist
    .replace(/^(The|A)\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function listenUrl(title, artist) {
  return "https://music.youtube.com/search?q=" +
    encodeURIComponent(`${artist} ${title}`);
}

/** The three platform links for a song. Exact page when we have it,
    otherwise the song opened in that platform's own search. */
function platformLinksHtml(title, artist, appleUrl) {
  const q = encodeURIComponent(`${artist} ${title}`);
  return `
    <a class="platform-link" target="_blank" rel="noopener" data-platform="youtubeMusic"
       href="https://music.youtube.com/search?q=${q}">YouTube Music</a>
    <a class="platform-link" target="_blank" rel="noopener" data-platform="spotify"
       href="https://open.spotify.com/search/${q}">Spotify</a>
    <a class="platform-link" target="_blank" rel="noopener" data-platform="appleMusic"
       href="${appleUrl || `https://music.apple.com/us/search?term=${q}`}">Apple Music</a>`;
}

function bigArtwork(url) {
  return url ? url.replace("100x100", "300x300") : "";
}

/* ---------- Search (built-in catalog + live song catalog) ---------- */

const searchInput = $("searchInput");
const suggestBox = $("suggestBox");
let suggestions = [];   // unified rows: {remote, title, artist, year, song?, artwork?}
let activeIndex = -1;
let searchToken = 0;
let debounceTimer = null;

function localRows(query) {
  return searchSongs(query).map((song) => ({
    remote: false,
    song,
    title: song.title,
    artist: song.artist,
    year: song.year,
    artwork: "",
  }));
}

function renderSuggestions(rows, note) {
  suggestions = rows;
  activeIndex = -1;
  suggestBox.innerHTML = "";

  rows.forEach((row, i) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "suggest-item";
    item.setAttribute("role", "option");
    item.dataset.index = i;
    const avatar = row.artwork
      ? `<img class="suggest-avatar" src="${row.artwork}" alt="" loading="lazy" />`
      : `<span class="suggest-avatar" aria-hidden="true">${initialsOf(row.artist)}</span>`;
    item.innerHTML = `
      ${avatar}
      <span class="suggest-text">
        <span class="suggest-title">${row.title}</span>
        <span class="suggest-artist">${row.artist}${row.year ? " · " + row.year : ""}</span>
      </span>
      <span class="suggest-go" aria-hidden="true">→</span>`;
    item.addEventListener("click", () => chooseRow(row));
    suggestBox.appendChild(item);
  });

  if (note) {
    const el = document.createElement("div");
    el.className = "suggest-empty";
    el.textContent = note;
    suggestBox.appendChild(el);
  }

  if (rows.length || note) {
    suggestBox.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  } else {
    closeSuggestions();
  }
}

async function runSearch(query) {
  const token = ++searchToken;
  const trimmed = query.trim();
  if (!trimmed) {
    closeSuggestions();
    return;
  }

  const local = localRows(query);

  // One letter isn't enough to search the big catalogs — show local hits only.
  if (trimmed.length < 2) {
    renderSuggestions(local, local.length ? "" : "Keep typing…");
    return;
  }

  renderSuggestions(local, "Searching millions of songs…");

  let note = "";
  let remote = [];
  try {
    remote = dedupeAgainstCatalog(
      await searchRemote(query),
      local.map((r) => r.song)
    );
  } catch (err) {
    note = local.length
      ? ""
      : "Can't reach the big song catalogs right now — try a popular song below, or check your internet.";
  }
  if (token !== searchToken) return; // a newer search took over

  const rows = local.concat(remote).slice(0, 10);
  if (!rows.length && !note) {
    note = "We couldn't find that one — check the spelling and try again.";
  }
  renderSuggestions(rows, note);
}

function closeSuggestions() {
  suggestBox.hidden = true;
  searchInput.setAttribute("aria-expanded", "false");
  activeIndex = -1;
}

function highlightActive() {
  const items = suggestBox.querySelectorAll(".suggest-item");
  items.forEach((el, i) => el.classList.toggle("active", i === activeIndex));
  if (activeIndex >= 0 && items[activeIndex]) {
    items[activeIndex].scrollIntoView({ block: "nearest" });
  }
}

searchInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runSearch(searchInput.value), 450);
});

searchInput.addEventListener("focus", () => {
  if (searchInput.value.trim()) runSearch(searchInput.value);
});

searchInput.addEventListener("keydown", (e) => {
  if (suggestBox.hidden && e.key !== "Enter") return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeIndex = Math.min(activeIndex + 1, suggestions.length - 1);
    highlightActive();
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeIndex = Math.max(activeIndex - 1, 0);
    highlightActive();
  } else if (e.key === "Enter") {
    const pick = suggestions[activeIndex >= 0 ? activeIndex : 0];
    if (pick) chooseRow(pick);
  } else if (e.key === "Escape") {
    closeSuggestions();
  }
});

document.addEventListener("click", (e) => {
  if (!$("searchwrap").contains(e.target)) closeSuggestions();
});

/* Popular one-tap picks on the home screen */

popularSongs().forEach((song) => {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "chip chip-popular";
  chip.innerHTML =
    `<b>${song.title}</b><span class="chip-artist">${song.artist}</span>`;
  chip.addEventListener("click", () =>
    chooseRow({ remote: false, song, title: song.title, artist: song.artist }));
  $("popularChips").appendChild(chip);
});

/* ---------- Reading-the-vibe screen ---------- */

const STATUS_LINES = [
  "Found it! Reading its vibe…",
  "Feeling the beat…",
  "Reading the mood…",
  "Checking what the words say…",
  "Finding songs you'll love…",
];

function chooseRow(row) {
  closeSuggestions();
  searchInput.blur();
  showScreen("analyzing");
  $("analyzingFile").textContent = `${row.title} — ${row.artist}`;
  const statusEl = $("analyzingStatus");
  const bar = $("progressBar");
  bar.style.width = "6%";

  let step = 0;
  statusEl.textContent = STATUS_LINES[0];
  const ticker = setInterval(() => {
    step = Math.min(step + 1, STATUS_LINES.length - 1);
    statusEl.textContent = STATUS_LINES[step];
    bar.style.width = `${10 + (step / (STATUS_LINES.length - 1)) * 80}%`;
  }, 750);

  const work = row.remote
    ? profileFromRemote(row)
    : Promise.resolve(profileFromSong(row.song));
  const minWait = new Promise((res) => setTimeout(res, 3600));

  Promise.all([work, minWait])
    .then(([profile]) => {
      clearInterval(ticker);
      bar.style.width = "100%";
      setTimeout(() => renderResults(profile), 300);
    })
    .catch(() => {
      clearInterval(ticker);
      statusEl.textContent = "Hmm, something went wrong — please try again.";
      setTimeout(goHome, 2200);
    });
}

/* ---------- Results ---------- */

function renderResults(profile) {
  currentProfile = profile;
  $("songName").textContent = profile.name;
  const langName = LANG_NAMES[profile.lang] || "";
  $("songArtist").textContent =
    `by ${profile.artist}${profile.year ? " · " + profile.year : ""}` +
    (langName ? ` · sung in ${langName}` : "");

  // The three platforms, with exact pages filled in as soon as we have them.
  const appleUrl = profile.remoteItem ? profile.remoteItem.appleUrl : "";
  const platformRow = $("songPlatforms");
  platformRow.innerHTML = platformLinksHtml(profile.name, profile.artist, appleUrl);
  if (appleUrl) {
    const token = (renderResults.linkToken = (renderResults.linkToken || 0) + 1);
    resolvePlatformLinks(appleUrl)
      .then((links) => {
        if (token !== renderResults.linkToken) return;
        for (const a of platformRow.querySelectorAll(".platform-link")) {
          const hit = links[a.dataset.platform];
          if (hit && hit.url) {
            a.href = hit.url;
            a.classList.add("verified");
          }
        }
      })
      .catch(() => { /* keep the search links — they always work */ });
  }

  $("traitGenre").textContent = profile.genreLabel || profile.genre;
  $("traitMood").textContent = profile.mood;
  $("traitBeat").textContent = profile.speed;
  $("traitBeatExtra").textContent = `About ${profile.tempo} beats every minute`;
  $("traitTheme").textContent = profile.theme;

  // Say where each answer came from, so nothing pretends to be more than it is.
  const setExtra = (id, text) => {
    const el = $(id);
    el.textContent = text || "";
    el.hidden = !text;
  };
  if (profile.song) {
    // Curated catalog songs are hand-tagged — no captions needed.
    setExtra("traitGenreExtra", "");
    setExtra("traitMoodExtra", "");
    setExtra("traitThemeExtra", "");
  } else {
    setExtra("traitGenreExtra",
      profile.genreSource === "platform" ? "The platform's own label"
        : profile.genreSource === "sound" ? "Judged from the sound"
        : "Our best guess");
    setExtra("traitMoodExtra",
      profile.moodSource === "sound" ? "From the song's key, speed and loudness" : "Our best guess");
    setExtra("traitThemeExtra",
      profile.lyricsFound ? "From the song's real words" : "Our best guess");
  }

  const art = $("songArt");
  const artIcon = $("songArtIcon");
  if (profile.artwork) {
    art.src = bigArtwork(profile.artwork);
    art.hidden = false;
    artIcon.style.display = "none";
  } else {
    art.removeAttribute("src");
    art.hidden = true;
    artIcon.style.display = "";
  }

  const player = $("previewPlayer");
  const playerLabel = $("previewLabel");
  if (profile.previewUrl) {
    player.src = profile.previewUrl;
    player.hidden = false;
    playerLabel.hidden = false;
  } else {
    player.removeAttribute("src");
    player.hidden = true;
    playerLabel.hidden = true;
  }

  currentMatches = matchSongs(profile);
  setFilter("all");
  renderArtistCard(profile);
  renderMoreFromArtist(profile);
  showScreen("results");
}

/* "About the artist" card for the picked song */

function renderArtistCard(profile) {
  const card = $("artistCard");
  const title = $("artistCardTitle");
  const body = $("artistCardBody");
  const photo = $("artistCardPhoto");
  title.textContent = `About ${profile.artist}`;
  photo.hidden = true;
  photo.removeAttribute("src");

  if (profile.song) {
    const a = profile.song.about;
    body.innerHTML = `
      <p class="artist-fact"><span class="fact-tag">Real name</span> ${a.realName}</p>
      <p class="artist-fact"><span class="fact-tag">Born</span> ${a.born}</p>
      <p class="artist-fact"><span class="fact-tag">Their story</span> ${a.from}</p>
      <p class="artist-fact"><span class="fact-tag">Famous for</span> ${a.knownFor}</p>
      <p class="artist-fact"><span class="fact-tag">Fun fact</span> ${a.fact}</p>`;
    card.hidden = false;
    return;
  }

  // Live pick: fetch the artist's real story from Wikipedia.
  card.hidden = false;
  body.innerHTML = `<p class="artist-fact">Looking up the artist's story…</p>`;
  const token = (renderArtistCard.token = (renderArtistCard.token || 0) + 1);
  wikiArtistInfo(profile.artist)
    .then((info) => {
      if (token !== renderArtistCard.token) return;
      if (info.photo) {
        photo.src = info.photo;
        photo.hidden = false;
      }
      body.innerHTML = `
        ${info.who ? `<p class="artist-fact"><span class="fact-tag">Who they are</span> ${info.who}</p>` : ""}
        <p class="artist-fact">${info.story}</p>
        <p class="artist-fact artist-source">From Wikipedia</p>`;
    })
    .catch(() => {
      if (token !== renderArtistCard.token) return;
      body.innerHTML =
        `<p class="artist-fact">We couldn't load this artist's story right now.</p>`;
    });
}

/* "More from this artist" — live from the big song catalog */

let miniAudio = null;
let miniPlayingBtn = null;

function stopMiniAudio() {
  if (miniAudio) {
    miniAudio.pause();
    miniAudio = null;
  }
  if (miniPlayingBtn) {
    miniPlayingBtn.textContent = "▶";
    miniPlayingBtn = null;
  }
}

function renderMoreFromArtist(profile) {
  const section = $("moreSection");
  const list = $("moreList");
  section.hidden = true;
  list.innerHTML = "";
  stopMiniAudio();

  const token = (renderMoreFromArtist.token = (renderMoreFromArtist.token || 0) + 1);
  moreFromArtist(profile.artist, profile.name)
    .then((items) => {
      if (token !== renderMoreFromArtist.token || !items.length) return;
      $("moreTitle").textContent = `More from ${profile.artist}`;
      items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "more-row";
        const avatar = item.artwork
          ? `<img class="more-art" src="${item.artwork}" alt="" loading="lazy" />`
          : `<span class="more-art more-art-blank" aria-hidden="true">${initialsOf(item.artist)}</span>`;
        row.innerHTML = `
          ${avatar}
          <span class="more-text">
            <span class="more-title">${item.title}</span>
            <span class="more-year">${item.year || ""}</span>
          </span>
          ${item.previewUrl ? `<button class="play-mini" type="button" aria-label="Play a taste of ${item.title}">▶</button>` : ""}
          <a class="link-listen" target="_blank" rel="noopener"
             href="${listenUrl(item.title, item.artist)}">Listen</a>`;
        const playBtn = row.querySelector(".play-mini");
        if (playBtn) {
          playBtn.addEventListener("click", () => {
            if (miniPlayingBtn === playBtn) {
              stopMiniAudio();
              return;
            }
            stopMiniAudio();
            miniAudio = new Audio(item.previewUrl);
            miniAudio.play().catch(() => {});
            miniAudio.addEventListener("ended", stopMiniAudio);
            miniPlayingBtn = playBtn;
            playBtn.textContent = "❚❚";
          });
        }
        list.appendChild(row);
      });
      section.hidden = false;
    })
    .catch(() => { /* no network — just keep the section hidden */ });
}

/* ---------- Match filters & cards ---------- */

const filterChips = document.querySelectorAll(".filter-chips .chip");
filterChips.forEach((chip) =>
  chip.addEventListener("click", () => setFilter(chip.dataset.filter))
);

function setFilter(filter) {
  filterChips.forEach((c) => c.classList.toggle("active", c.dataset.filter === filter));
  const apply = (list) =>
    filter === "all" ? list : list.filter((m) => m.reasons.includes(filter));

  // The same or a close type of music only — unrelated types appear only
  // when there would otherwise be almost nothing to show.
  const shelf = (list, size) => {
    const close = list.filter((m) => m.genreRank < 2);
    const pool = close.length >= 3 ? close : list;
    return pool.slice(0, size);
  };

  const container = $("matchSections");
  container.innerHTML = "";
  const lang = (currentProfile && currentProfile.lang) || "en";

  // A non-English pick gets two shelves: its own language first, then English.
  let sections;
  if (lang !== "en") {
    sections = [
      {
        title: `${LANG_NAMES[lang]} songs`,
        list: shelf(apply(currentMatches.filter((m) => (m.song.lang || "en") === lang)), 6),
      },
      {
        title: "English songs",
        list: shelf(apply(currentMatches.filter((m) => (m.song.lang || "en") === "en")), 6),
      },
    ];
  } else {
    sections = [{ title: "", list: shelf(apply(currentMatches), 9) }];
  }

  let any = false;
  for (const section of sections) {
    if (!section.list.length) continue;
    any = true;
    if (section.title) {
      const heading = document.createElement("h3");
      heading.className = "match-section-title";
      heading.textContent = section.title;
      container.appendChild(heading);
    }
    const grid = document.createElement("div");
    grid.className = "match-grid";
    renderMatchCards(section.list, grid);
    container.appendChild(grid);
  }
  $("noMatches").hidden = any;
}

function renderMatchCards(list, grid) {
  grid.innerHTML = "";

  list.forEach((match, i) => {
    const { song } = match;
    const card = document.createElement("article");
    card.className = "match-card";
    card.style.animationDelay = `${i * 60}ms`;

    const about = song.about;

    card.innerHTML = `
      <div class="match-top">
        <div class="match-avatar" aria-hidden="true">${initialsOf(song.artist)}</div>
        <div>
          <h3 class="match-title">${song.title}</h3>
          <p class="match-artist">${song.artist} · ${song.year}</p>
        </div>
        <div class="match-ring" style="--match:${match.percent}" role="img"
             aria-label="${match.percent} percent match">
          <span><b>${match.percent}%</b><small>match</small></span>
        </div>
      </div>
      <p class="match-why"><strong>Why it matches:</strong> ${whyItMatches(match, currentProfile)}</p>
      <div class="platform-links platform-links-small">
        ${platformLinksHtml(song.title, song.artist, "")}
      </div>
      <div class="match-actions">
        <button class="btn-artist" type="button" aria-expanded="false">About the artist</button>
      </div>
      <div class="artist-panel">
        <div class="artist-inner">
          <p class="artist-fact"><span class="fact-tag">Real name</span> ${about.realName}</p>
          <p class="artist-fact"><span class="fact-tag">Born</span> ${about.born}</p>
          <p class="artist-fact"><span class="fact-tag">Their story</span> ${about.from}</p>
          <p class="artist-fact"><span class="fact-tag">Famous for</span> ${about.knownFor}</p>
          <p class="artist-fact"><span class="fact-tag">Fun fact</span> ${about.fact}</p>
        </div>
      </div>
    `;

    const toggle = card.querySelector(".btn-artist");
    const panel = card.querySelector(".artist-panel");
    toggle.addEventListener("click", () => {
      const open = panel.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = open ? "Hide artist info" : "About the artist";
    });

    grid.appendChild(card);
  });
}

/* ---------- Navigation ---------- */

function goHome() {
  stopMiniAudio();
  const player = $("previewPlayer");
  player.pause();
  showScreen("home");
  searchInput.value = "";
  closeSuggestions();
  searchInput.focus();
}

$("restartBtn").addEventListener("click", goHome);
$("logoHome").addEventListener("click", (e) => {
  e.preventDefault();
  goHome();
});
