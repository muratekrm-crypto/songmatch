/* ==========================================================================
   SongMatch — app flow
   Home (type a song name) → Reading its vibe (animation) → Results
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

function listenUrl(song) {
  return "https://www.youtube.com/results?search_query=" +
    encodeURIComponent(`${song.artist} ${song.title}`);
}

/* ---------- Search ---------- */

const searchInput = $("searchInput");
const suggestBox = $("suggestBox");
let suggestions = [];
let activeIndex = -1;

function renderSuggestions(list, query) {
  suggestions = list;
  activeIndex = -1;
  suggestBox.innerHTML = "";

  if (!query.trim()) {
    closeSuggestions();
    return;
  }

  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "suggest-empty";
    empty.textContent = "We don't know that one yet — try another song name.";
    suggestBox.appendChild(empty);
  } else {
    list.forEach((song, i) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "suggest-item";
      item.setAttribute("role", "option");
      item.dataset.index = i;
      item.innerHTML = `
        <span class="suggest-avatar" aria-hidden="true">${initialsOf(song.artist)}</span>
        <span class="suggest-text">
          <span class="suggest-title">${song.title}</span>
          <span class="suggest-artist">${song.artist} · ${song.year}</span>
        </span>
        <span class="suggest-go" aria-hidden="true">→</span>`;
      item.addEventListener("click", () => chooseSong(song));
      suggestBox.appendChild(item);
    });
  }

  suggestBox.hidden = false;
  searchInput.setAttribute("aria-expanded", "true");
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
  renderSuggestions(searchSongs(searchInput.value), searchInput.value);
});

searchInput.addEventListener("focus", () => {
  if (searchInput.value.trim()) {
    renderSuggestions(searchSongs(searchInput.value), searchInput.value);
  }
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
    if (pick) chooseSong(pick);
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
  chip.addEventListener("click", () => chooseSong(song));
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

function chooseSong(song) {
  closeSuggestions();
  searchInput.blur();
  showScreen("analyzing");
  $("analyzingFile").textContent = `${song.title} — ${song.artist}`;
  const statusEl = $("analyzingStatus");
  const bar = $("progressBar");
  bar.style.width = "6%";

  let step = 0;
  statusEl.textContent = STATUS_LINES[0];
  const ticker = setInterval(() => {
    step = Math.min(step + 1, STATUS_LINES.length - 1);
    statusEl.textContent = STATUS_LINES[step];
    bar.style.width = `${10 + (step / (STATUS_LINES.length - 1)) * 80}%`;
  }, 650);

  setTimeout(() => {
    clearInterval(ticker);
    bar.style.width = "100%";
    setTimeout(() => renderResults(profileFromSong(song)), 300);
  }, 3300);
}

/* ---------- Results ---------- */

function renderResults(profile) {
  currentProfile = profile;
  $("songName").textContent = profile.name;
  $("songArtist").textContent = `by ${profile.artist} · ${profile.song.year}`;
  $("songListen").href = listenUrl(profile.song);
  $("traitGenre").textContent = profile.genre;
  $("traitMood").textContent = profile.mood;
  $("traitBeat").textContent = profile.speed;
  $("traitBeatExtra").textContent = `About ${profile.tempo} beats every minute`;
  $("traitTheme").textContent = profile.theme;

  currentMatches = matchSongs(profile);
  setFilter("all");
  showScreen("results");
}

const filterChips = document.querySelectorAll(".filter-chips .chip");
filterChips.forEach((chip) =>
  chip.addEventListener("click", () => setFilter(chip.dataset.filter))
);

function setFilter(filter) {
  filterChips.forEach((c) => c.classList.toggle("active", c.dataset.filter === filter));
  const list =
    filter === "all"
      ? currentMatches
      : currentMatches.filter((m) => m.reasons.includes(filter));
  renderMatchCards(list);
  $("noMatches").hidden = list.length > 0;
}

function renderMatchCards(list) {
  const grid = $("matchGrid");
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
      <div class="match-actions">
        <a class="link-listen" target="_blank" rel="noopener"
           href="${listenUrl(song)}">▶ Listen</a>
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
