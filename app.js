/* ==========================================================================
   SongMatch — app flow
   Home (upload) → Listening (animation while we analyze) → Results
   ========================================================================== */

const $ = (id) => document.getElementById(id);

const screens = {
  home: $("screen-home"),
  analyzing: $("screen-analyzing"),
  results: $("screen-results"),
};

let currentMatches = [];
let currentProfile = null;
let currentObjectUrl = null;

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  // Force the enter animation to replay.
  void screens[name].offsetWidth;
  screens[name].classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- Upload ---------- */

const dropzone = $("dropzone");
const fileInput = $("fileInput");

$("browseBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  fileInput.click();
});
dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

["dragenter", "dragover"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  })
);
["dragleave", "drop"].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
  })
);
dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) handleFile(file);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleFile(fileInput.files[0]);
  fileInput.value = "";
});

document.querySelectorAll(".chip-demo").forEach((btn) =>
  btn.addEventListener("click", () => {
    const profile = DEMO_PROFILES[btn.dataset.demo];
    runFlow(Promise.resolve({ ...profile }), profile.name, null);
  })
);

function handleFile(file) {
  if (!file.type.startsWith("audio/") && !/\.(mp3|wav|m4a|aac|ogg|flac|opus|wma)$/i.test(file.name)) {
    dropzone.querySelector(".dropzone-title").textContent = "That doesn't look like a song — try an audio file";
    return;
  }
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = URL.createObjectURL(file);
  runFlow(analyzeFile(file), file.name, currentObjectUrl);
}

/* ---------- Listening screen ---------- */

const STATUS_LINES = [
  "Listening to your song…",
  "Feeling the beat…",
  "Reading the mood…",
  "Checking what the words say…",
  "Finding songs you'll love…",
];

function runFlow(analysisPromise, displayName, audioUrl) {
  showScreen("analyzing");
  $("analyzingFile").textContent = displayName;
  const statusEl = $("analyzingStatus");
  const bar = $("progressBar");
  bar.style.width = "4%";

  let step = 0;
  statusEl.textContent = STATUS_LINES[0];
  const ticker = setInterval(() => {
    step = Math.min(step + 1, STATUS_LINES.length - 1);
    statusEl.textContent = STATUS_LINES[step];
    bar.style.width = `${8 + (step / (STATUS_LINES.length - 1)) * 80}%`;
  }, 850);

  const minWait = new Promise((res) => setTimeout(res, 4400));

  Promise.all([analysisPromise, minWait])
    .then(([profile]) => {
      clearInterval(ticker);
      bar.style.width = "100%";
      currentProfile = profile;
      setTimeout(() => renderResults(profile, audioUrl), 350);
    })
    .catch(() => {
      clearInterval(ticker);
      statusEl.textContent = "Hmm, we couldn't read that file — try another one.";
      setTimeout(() => showScreen("home"), 2200);
    });
}

/* ---------- Results ---------- */

function renderResults(profile, audioUrl) {
  $("songName").textContent = profile.name;
  $("traitGenre").textContent = profile.genre;
  $("traitMood").textContent = profile.mood;
  $("traitBeat").textContent = profile.speed;
  $("traitBeatExtra").textContent =
    `About ${profile.tempo} beats every minute`;
  $("traitTheme").textContent = profile.theme;

  const player = $("songPlayer");
  if (audioUrl) {
    player.src = audioUrl;
    player.hidden = false;
  } else {
    player.removeAttribute("src");
    player.hidden = true;
  }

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

function initialsOf(artist) {
  return artist
    .replace(/^(The|A)\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function renderMatchCards(list) {
  const grid = $("matchGrid");
  grid.innerHTML = "";

  list.forEach((match, i) => {
    const { song } = match;
    const card = document.createElement("article");
    card.className = "match-card";
    card.style.animationDelay = `${i * 60}ms`;

    const searchQuery = encodeURIComponent(`${song.artist} ${song.title}`);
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
           href="https://www.youtube.com/results?search_query=${searchQuery}">▶ Listen</a>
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
  const player = $("songPlayer");
  player.pause();
  showScreen("home");
}

$("restartBtn").addEventListener("click", goHome);
$("logoHome").addEventListener("click", (e) => {
  e.preventDefault();
  goHome();
});
