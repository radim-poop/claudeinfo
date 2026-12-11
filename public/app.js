import { CELLS, ROWS, winningComponent, canStillWin, stepsToWin } from './pyramid.js';

/* ============================================================
   Konstanty a pomocníci
   ============================================================ */

const FREE = -1;
const DEAD = -2;

const PLAYER_VARS = ['--p1', '--p2', '--p3'];
const DEFAULT_NAMES = ['Hráč 1', 'Hráč 2', 'Hráč 3'];
const BOT_NAMES = ['Automat', 'Robot', 'Stroj'];
const OPTION_KEYS = ['A', 'B', 'C', 'D'];

const BOT_SKILL = { snadny: 0.52, normalni: 0.72, tezky: 0.88 };

const DIFFICULTY_LABELS = [
  '', 'úplné základy', 'lehká', 'lehčí', 'spíš lehká', 'střední',
  'zvýšená', 'těžká', 'hodně těžká', 'znalecká', 'expertní',
];

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** České skloňování podle počtu: 1 pole, 2–4 pole, 5+ polí. */
const fields = (n) => (n >= 1 && n <= 4 ? 'pole' : 'polí');

function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Levenshteinova vzdálenost – tolerance k překlepům u otevřených odpovědí. */
function editDistance(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function isAnswerCorrect(input, question) {
  const given = normalize(input);
  if (!given) return false;
  const targets = [question.answer, ...(question.accept ?? [])].map(normalize).filter(Boolean);
  for (const t of targets) {
    if (given === t) return true;
    const tolerance = t.length > 8 ? 2 : t.length > 4 ? 1 : 0;
    if (tolerance && editDistance(given, t) <= tolerance) return true;
  }
  return false;
}

/* ============================================================
   Stav
   ============================================================ */

const state = {
  config: null,      // nastavení hry ze setup obrazovky
  players: [],       // [{ name, isBot, skill, colorVar }]
  letters: [],       // 28 písmen podle pořadí polí
  pool: [],          // pole[28] => [otázka1, otázka2]
  poolPos: [],       // kolikátá varianta se u pole už použila
  owner: [],         // FREE | DEAD | index hráče
  current: 0,
  pending: null,     // { cell, question, answered }
  timerId: null,
  timeLeft: 0,
  finished: false,
  winPath: [],
  meta: null,        // { source, reason }
};

let serverConfig = { themes: [], directions: [], hasApiKey: false };
const selectedThemes = new Set();
let selectedDirection = null;
let playerCount = 2;

/* ============================================================
   Obrazovky
   ============================================================ */

function showScreen(name) {
  for (const el of document.querySelectorAll('.screen')) {
    el.classList.toggle('screen--active', el.id === `screen-${name}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ============================================================
   Nastavení
   ============================================================ */

async function initSetup() {
  try {
    const res = await fetch('/api/config');
    serverConfig = await res.json();
  } catch {
    /* server neodpověděl – necháme prázdné výchozí hodnoty */
  }

  const badge = $('apiBadge');
  if (serverConfig.hasApiKey) {
    badge.textContent = 'otázky píše Claude';
    badge.className = 'badge badge--live';
  } else {
    badge.textContent = 'offline banka otázek';
    badge.className = 'badge badge--offline';
    badge.title = 'Nastavte ANTHROPIC_API_KEY a otázky se budou generovat na míru.';
  }

  // Herní kód se ptá jen tam, kde je nastavený; ať ho hráč nepíše pokaždé,
  // pamatujeme si ho v prohlížeči.
  $('codeField').hidden = !serverConfig.requiresCode;
  if (serverConfig.requiresCode) {
    try {
      $('gameCode').value = localStorage.getItem('az-pyramida-code') ?? '';
    } catch { /* soukromý režim prohlížeče */ }
  }

  renderThemeChips();
  renderDirectionChips();
  renderPlayerRows();
  updateDifficultyLabel();
}

function renderThemeChips() {
  const wrap = $('themeChips');
  wrap.innerHTML = '';
  for (const theme of serverConfig.themes) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = theme;
    chip.addEventListener('click', () => {
      if (selectedThemes.has(theme)) selectedThemes.delete(theme);
      else if (selectedThemes.size < 8) selectedThemes.add(theme);
      syncThemeChips();
    });
    wrap.appendChild(chip);
  }
  syncThemeChips();
}

function syncThemeChips() {
  for (const chip of $('themeChips').children) {
    chip.classList.toggle('is-on', selectedThemes.has(chip.textContent));
  }
  const n = selectedThemes.size;
  $('themeCount').textContent = n ? `vybráno ${n}` : 'vyberte alespoň jedno';
}

function renderDirectionChips() {
  const wrap = $('directionChips');
  wrap.innerHTML = '';
  for (const dir of serverConfig.directions ?? []) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = dir.label;
    chip.addEventListener('click', () => {
      selectedDirection = dir;
      for (const c of wrap.children) c.classList.toggle('is-on', c === chip);
      $('directionHint').textContent = dir.hint;
    });
    wrap.appendChild(chip);
    if (!selectedDirection) chip.click();
  }
}

function renderPlayerRows() {
  const wrap = $('playerList');
  const previous = [...wrap.querySelectorAll('.player-row')].map((row) => ({
    name: row.querySelector('input[type="text"]').value,
    isBot: row.querySelector('input[type="checkbox"]').checked,
    skill: row.querySelector('select').value,
  }));

  wrap.innerHTML = '';
  for (let i = 0; i < playerCount; i++) {
    const prev = previous[i];
    const row = document.createElement('div');
    row.className = 'player-row';
    row.style.setProperty('--own', `var(${PLAYER_VARS[i]})`);
    row.innerHTML = `
      <input type="text" maxlength="18" value="${prev?.name ?? DEFAULT_NAMES[i]}" aria-label="Jméno hráče ${i + 1}">
      <label class="switch">
        <input type="checkbox" ${prev?.isBot ? 'checked' : ''}> počítač
      </label>
      <select aria-label="Síla počítače" ${prev?.isBot ? '' : 'disabled'}>
        <option value="snadny">nezkušený</option>
        <option value="normalni" selected>vyrovnaný</option>
        <option value="tezky">nemilosrdný</option>
      </select>`;

    const nameInput = row.querySelector('input[type="text"]');
    const botToggle = row.querySelector('input[type="checkbox"]');
    const skillSelect = row.querySelector('select');
    if (prev?.skill) skillSelect.value = prev.skill;

    botToggle.addEventListener('change', () => {
      skillSelect.disabled = !botToggle.checked;
      const plain = nameInput.value.trim();
      if (botToggle.checked && (plain === DEFAULT_NAMES[i] || plain === '')) nameInput.value = BOT_NAMES[i];
      else if (!botToggle.checked && plain === BOT_NAMES[i]) nameInput.value = DEFAULT_NAMES[i];
    });

    wrap.appendChild(row);
  }
}

function readPlayers() {
  return [...$('playerList').querySelectorAll('.player-row')].map((row, i) => ({
    name: row.querySelector('input[type="text"]').value.trim() || DEFAULT_NAMES[i],
    isBot: row.querySelector('input[type="checkbox"]').checked,
    skill: row.querySelector('select').value,
    colorVar: PLAYER_VARS[i],
  }));
}

function updateDifficultyLabel() {
  const d = Number($('difficulty').value);
  $('difficultyValue').textContent = d;
  $('difficultyLabel').textContent = DIFFICULTY_LABELS[d];
}

/* ============================================================
   Start hry
   ============================================================ */

/**
 * Otázky se generují po dávkách. Jedna serverless funkce nestihne napsat
 * 56 otázek v časovém limitu, takže prohlížeč pošle několik požadavků
 * naráz a výsledky slepí dohromady. Každá dávka dostane témata pootočená,
 * aby se jednotlivé části desky netrefovaly do stejných otázek.
 */
const BATCH_SIZE = 4;

function rotate(arr, by) {
  if (arr.length < 2) return [...arr];
  const n = by % arr.length;
  return [...arr.slice(n), ...arr.slice(0, n)];
}

async function fetchQuestionBatches(config, letters, onProgress) {
  const chunks = [];
  for (let i = 0; i < letters.length; i += BATCH_SIZE) {
    chunks.push(letters.slice(i, i + BATCH_SIZE));
  }

  let done = 0;
  onProgress(0, chunks.length);

  const results = await Promise.all(chunks.map(async (chunk, i) => {
    const res = await fetch('/api/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        themes: rotate(config.themes, i),
        direction: config.direction,
        difficulty: config.difficulty,
        note: config.note,
        letters: chunk,
        code: config.code || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Server odmítl požadavek.');
    onProgress(++done, chunks.length);
    return data;
  }));

  return {
    questions: results.flatMap((r) => r.questions),
    // Stačí, aby ze zabudované banky přišla jedna dávka, a hráč to má vědět.
    source: results.every((r) => r.source === 'ai') ? 'ai' : 'fallback',
    reason: results.map((r) => r.reason).find(Boolean) ?? null,
  };
}

async function startGame(reuseConfig = null) {
  let config = reuseConfig;
  if (!config) {
    if (!selectedThemes.size) {
      const err = $('setupError');
      err.textContent = 'Vyberte alespoň jedno téma — nebo si nechte témata vylosovat.';
      err.hidden = false;
      return;
    }
    $('setupError').hidden = true;
    config = {
      themes: [...selectedThemes],
      direction: selectedDirection?.label ?? 'Vyvážený mix',
      difficulty: Number($('difficulty').value),
      note: $('note').value.trim(),
      code: $('gameCode').value.trim(),
      answerMode: $('answerMode').value,
      timeLimit: Number($('timeLimit').value),
      players: readPlayers(),
    };
    if (config.code) {
      try { localStorage.setItem('az-pyramida-code', config.code); } catch { /* nevadí */ }
    }
  }

  state.config = config;
  showScreen('loading');
  $('loadingTitle').textContent = serverConfig.hasApiKey ? 'Claude píše otázky…' : 'Chystám otázky…';
  $('loadingNote').textContent = serverConfig.hasApiKey
    ? `${config.themes.join(' · ')} — obtížnost ${config.difficulty}/10`
    : 'Hraje se ze zabudované banky otázek.';

  let data;
  try {
    const boardRes = await fetch('/api/board');
    const board = await boardRes.json();
    if (!boardRes.ok) throw new Error(board.error ?? 'Nepodařilo se rozdat pole.');

    data = await fetchQuestionBatches(config, board.letters, (done, total) => {
      if (!serverConfig.hasApiKey) return;
      $('loadingNote').textContent =
        `${config.themes.join(' · ')} — obtížnost ${config.difficulty}/10 · hotovo ${done} z ${total}`;
    });
    data.letters = board.letters;
  } catch (err) {
    $('setupError').textContent = `Otázky se nepodařilo připravit: ${err.message}`;
    $('setupError').hidden = false;
    showScreen('setup');
    return;
  }

  state.letters = data.letters;
  state.pool = data.questions;
  state.poolPos = new Array(CELLS).fill(0);
  state.owner = new Array(CELLS).fill(FREE);
  state.players = config.players;
  state.current = 0;
  state.pending = null;
  state.finished = false;
  state.winPath = [];
  state.meta = { source: data.source, reason: data.reason };

  const note = $('sourceNote');
  note.textContent = data.reason ?? '';
  note.hidden = !data.reason;

  buildPyramid($('pyramid'), true);
  renderScoreboard();
  renderBoard();
  showScreen('game');
  announceTurn();
  maybeRunBot();
}

/* ============================================================
   Vykreslení pyramidy
   ============================================================ */

function buildPyramid(container, interactive) {
  container.innerHTML = '';
  container.dataset.interactive = interactive ? '1' : '0';
  let idx = 0;
  for (let r = 0; r < ROWS; r++) {
    const row = document.createElement('div');
    row.className = 'prow';
    for (let i = 0; i <= r; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.dataset.idx = String(idx);
      const letter = state.letters[idx] ?? '?';
      cell.innerHTML = `<span class="cell__face">${letter}</span>`;
      if (letter.length > 1) cell.classList.add('cell--sm');
      cell.setAttribute('aria-label', `Pole ${letter}`);
      if (interactive) cell.addEventListener('click', () => onCellClick(Number(cell.dataset.idx)));
      row.appendChild(cell);
      idx++;
    }
    container.appendChild(row);
  }
}

function renderBoard(container = $('pyramid')) {
  const interactive = container.dataset.interactive === '1' && !state.finished;
  const myTurnIsHuman = interactive && !state.players[state.current]?.isBot && !state.pending;

  for (const cell of container.querySelectorAll('.cell')) {
    const idx = Number(cell.dataset.idx);
    const owner = state.owner[idx];

    cell.classList.remove('cell--dead', 'cell--owned', 'is-selectable', 'cell--pending', 'cell--win');
    cell.style.removeProperty('--own');
    cell.disabled = true;

    if (owner >= 0) {
      cell.classList.add('cell--owned');
      cell.style.setProperty('--own', `var(${PLAYER_VARS[owner]})`);
    } else if (owner === DEAD) {
      cell.classList.add('cell--dead');
    }

    if (state.pending?.cell === idx) cell.classList.add('cell--pending');
    if (state.winPath.includes(idx)) cell.classList.add('cell--win');

    if (myTurnIsHuman && owner < 0) {
      cell.classList.add('is-selectable');
      cell.disabled = false;
    }
  }
}

function renderScoreboard() {
  const wrap = $('scoreboard');
  wrap.innerHTML = '';
  state.players.forEach((p, i) => {
    const count = state.owner.filter((o) => o === i).length;
    const steps = stepsToWin((c) => state.owner[c] === i, (c) => state.owner[c] < 0);
    const card = document.createElement('div');
    card.className = 'pcard' + (i === state.current && !state.finished ? ' is-turn' : '');
    card.style.setProperty('--own', `var(${PLAYER_VARS[i]})`);
    card.innerHTML = `
      <div class="pcard__name">${escapeHtml(p.name)}${p.isBot ? '<span class="pcard__bot">CPU</span>' : ''}</div>
      <div class="pcard__stats">
        <span class="pcard__count">${count}</span>
        <span class="pcard__label">${fields(count)}</span>
      </div>
      <div class="pcard__steps">${
        steps === Infinity
          ? 'už nemůže spojit strany'
          : steps === 0
            ? 'strany jsou spojené'
            : `k výhře chybí ${steps} ${fields(steps)}`
      }</div>`;
    wrap.appendChild(card);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function announceTurn(text) {
  const banner = $('turnBanner');
  const p = state.players[state.current];
  banner.style.setProperty('--own', `var(${PLAYER_VARS[state.current]})`);
  banner.textContent = text ?? `Na tahu ${p.name} — vyber pole`;
}

/* ============================================================
   Herní kolo
   ============================================================ */

function onCellClick(idx) {
  if (state.finished || state.pending) return;
  if (state.owner[idx] >= 0) return;
  if (state.players[state.current].isBot) return;
  askQuestion(idx);
}

function nextQuestionFor(idx) {
  const variants = state.pool[idx] ?? [];
  if (!variants.length) return null;
  const q = variants[state.poolPos[idx] % variants.length];
  state.poolPos[idx]++;
  return q;
}

function askQuestion(idx) {
  const question = nextQuestionFor(idx);
  if (!question) return;
  state.pending = { cell: idx, question, answered: false };
  renderBoard();
  openQuiz();
}

function openQuiz() {
  const { question } = state.pending;
  const player = state.players[state.current];
  const overlay = $('questionOverlay');

  overlay.querySelector('.quiz').style.setProperty('--own', `var(${PLAYER_VARS[state.current]})`);
  const letterEl = $('quizLetter');
  letterEl.textContent = question.letter;
  letterEl.classList.toggle('is-long', question.letter.length > 1);
  $('quizPlayer').textContent = player.name;
  $('quizTopic').textContent = question.topic ?? '';
  $('quizQuestion').textContent = question.question;
  $('quizPrompt').textContent =
    question.letter === '★'
      ? 'Žolík — odpověď může začínat jakkoli.'
      : `Odpověď začíná na „${question.letter}“.`;

  $('quizResult').hidden = true;
  $('btnOverride').hidden = true;

  const useChoice = state.config.answerMode === 'choice';
  $('quizOptions').hidden = !useChoice;
  $('quizOpenForm').hidden = useChoice || player.isBot;

  if (useChoice) renderOptions(question, player.isBot);
  else {
    $('quizOpenInput').value = '';
    $('quizOptions').innerHTML = '';
  }

  overlay.hidden = false;

  if (player.isBot) {
    startTimer(0);
    runBotAnswer();
  } else {
    if (!useChoice) setTimeout(() => $('quizOpenInput').focus(), 60);
    startTimer(state.config.timeLimit);
  }
}

function renderOptions(question, locked) {
  const wrap = $('quizOptions');
  wrap.innerHTML = '';
  question.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'opt';
    btn.dataset.value = opt;
    btn.innerHTML = `<span class="opt__key">${OPTION_KEYS[i]}</span><span>${escapeHtml(opt)}</span>`;
    btn.disabled = Boolean(locked);
    btn.addEventListener('click', () => submitAnswer(opt));
    wrap.appendChild(btn);
  });
}

/* ---------- časový limit ---------- */

function startTimer(seconds) {
  stopTimer();
  const bar = $('quizTimer');
  if (!seconds) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  bar.classList.remove('is-low');
  state.timeLeft = seconds;
  bar.querySelector('i').style.width = '100%';
  state.timerId = setInterval(() => {
    state.timeLeft -= 0.25;
    const pct = Math.max(0, (state.timeLeft / seconds) * 100);
    bar.querySelector('i').style.width = `${pct}%`;
    bar.classList.toggle('is-low', pct < 30);
    if (state.timeLeft <= 0) {
      stopTimer();
      submitAnswer(null, { timeout: true });
    }
  }, 250);
}

function stopTimer() {
  if (state.timerId) clearInterval(state.timerId);
  state.timerId = null;
}

/* ---------- vyhodnocení ---------- */

function submitAnswer(given, { timeout = false, forceCorrect = null } = {}) {
  if (!state.pending || state.pending.answered) return;
  stopTimer();
  state.pending.answered = true;

  const { question } = state.pending;
  const correct = forceCorrect ?? (!timeout && given != null && isAnswerCorrect(given, question));

  if (state.config.answerMode === 'choice') {
    for (const btn of $('quizOptions').children) {
      btn.disabled = true;
      const isRight = btn.dataset.value === question.answer;
      const isPicked = btn.dataset.value === given;
      if (isRight) btn.classList.add('opt--right');
      else if (isPicked) btn.classList.add('opt--wrong');
      else btn.classList.add('opt--dim');
    }
  }
  $('quizOpenForm').hidden = true;

  const verdict = $('quizVerdict');
  if (correct) {
    verdict.textContent = 'Správně';
    verdict.className = 'quiz__verdict is-ok';
  } else if (timeout) {
    verdict.textContent = `Čas vypršel — správně je ${question.answer}`;
    verdict.className = 'quiz__verdict is-bad';
  } else {
    verdict.textContent = `Špatně — správně je ${question.answer}`;
    verdict.className = 'quiz__verdict is-bad';
  }
  $('quizExplain').textContent = question.explanation ?? '';

  // U otevřených odpovědí může být hodnocení sporné – nabídneme lidský verdikt.
  const player = state.players[state.current];
  const overridable = !correct && !timeout && !player.isBot &&
    state.config.answerMode === 'open' && given && given.trim().length > 1;
  $('btnOverride').hidden = !overridable;

  $('quizResult').hidden = false;
  state.pending.correct = correct;

  if (player.isBot) setTimeout(() => { if (!$('questionOverlay').hidden) resolveTurn(); }, 2200);
}

function overrideCorrect() {
  if (!state.pending) return;
  state.pending.correct = true;
  const verdict = $('quizVerdict');
  verdict.textContent = 'Uznáno';
  verdict.className = 'quiz__verdict is-ok';
  $('btnOverride').hidden = true;
}

function resolveTurn() {
  if (!state.pending) return;
  const { cell, correct } = state.pending;
  state.owner[cell] = correct ? state.current : DEAD;
  state.pending = null;
  $('questionOverlay').hidden = true;

  const winner = checkForWinner();
  if (winner !== null) {
    finishGame(winner);
    return;
  }
  if (isDeadlocked()) {
    finishGame(bestByCount());
    return;
  }

  state.current = (state.current + 1) % state.players.length;
  renderScoreboard();
  renderBoard();
  announceTurn();
  maybeRunBot();
}

function checkForWinner() {
  for (let p = 0; p < state.players.length; p++) {
    const path = winningComponent((idx) => state.owner[idx] === p);
    if (path) {
      state.winPath = path;
      return p;
    }
  }
  return null;
}

function isDeadlocked() {
  return state.players.every(
    (_, p) => !canStillWin((idx) => state.owner[idx] === p, (idx) => state.owner[idx] < 0),
  );
}

function bestByCount() {
  const counts = state.players.map((_, p) => state.owner.filter((o) => o === p).length);
  const max = Math.max(...counts);
  const leaders = counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0);
  return leaders.length === 1 ? leaders[0] : null;
}

function finishGame(winner) {
  state.finished = true;
  stopTimer();
  renderScoreboard();
  renderBoard();

  const counts = state.players.map((_, p) => state.owner.filter((o) => o === p).length);
  const panel = $('screen-result').querySelector('.panel');

  if (winner === null) {
    panel.style.setProperty('--own', 'var(--brass)');
    $('resultTitle').textContent = 'Remíza';
    $('resultDetail').textContent = 'Cestu už nemůže dokončit nikdo a na počet polí je to nerozhodně.';
  } else {
    panel.style.setProperty('--own', `var(${PLAYER_VARS[winner]})`);
    $('resultTitle').textContent = `Vyhrává ${state.players[winner].name}`;
    $('resultDetail').textContent = state.winPath.length
      ? `Spojil všechny tři strany pyramidy cestou o ${state.winPath.length} polích. ` +
        `Konečný stav: ${state.players.map((p, i) => `${p.name} ${counts[i]}`).join(' · ')}.`
      : `Nikdo už nemohl strany spojit, rozhodl vyšší počet polí: ` +
        `${state.players.map((p, i) => `${p.name} ${counts[i]}`).join(' · ')}.`;
  }

  const wrap = $('resultBoardWrap');
  wrap.innerHTML = '';
  const mini = document.createElement('div');
  mini.className = 'pyramid';
  wrap.appendChild(mini);
  buildPyramid(mini, false);
  renderBoard(mini);

  showScreen('result');
}

/* ============================================================
   Počítačový protihráč
   ============================================================ */

function maybeRunBot() {
  const player = state.players[state.current];
  if (!player.isBot || state.finished) return;
  announceTurn(`${player.name} přemýšlí…`);
  renderBoard();
  setTimeout(() => {
    if (state.finished || state.pending) return;
    const target = chooseBotCell();
    if (target === -1) return;
    askQuestion(target);
  }, 900);
}

/** Vybere pole: nejvíc si pomůže, a když je to nerozhodné, nejvíc uškodí soupeři. */
function chooseBotCell() {
  const me = state.current;
  const available = [];
  for (let i = 0; i < CELLS; i++) if (state.owner[i] < 0) available.push(i);
  if (!available.length) return -1;

  const rivals = state.players.map((_, p) => p).filter((p) => p !== me);
  const scored = available.map((idx) => {
    const original = state.owner[idx];
    state.owner[idx] = me;
    const mine = stepsToWin((c) => state.owner[c] === me, (c) => state.owner[c] < 0);
    const theirs = Math.min(
      ...rivals.map((r) => stepsToWin((c) => state.owner[c] === r, (c) => state.owner[c] < 0)),
    );
    state.owner[idx] = original;
    // Menší je lepší: chci mít blízko k výhře a soupeře držet daleko.
    return { idx, score: mine * 2 - Math.min(theirs, 12) + Math.random() * 0.4 };
  });

  scored.sort((a, b) => a.score - b.score);
  // Slabší protihráč se občas splete i ve volbě pole.
  const skill = state.players[me].skill;
  const window = skill === 'snadny' ? 5 : skill === 'normalni' ? 2 : 1;
  const pickFrom = scored.slice(0, Math.min(window, scored.length));
  return pickFrom[Math.floor(Math.random() * pickFrom.length)].idx;
}

async function runBotAnswer() {
  const player = state.players[state.current];
  const { question } = state.pending;
  await sleep(1400 + Math.random() * 900);
  if (!state.pending || state.pending.answered) return;

  const base = BOT_SKILL[player.skill] ?? 0.7;
  const p = Math.min(0.95, Math.max(0.2, base - (state.config.difficulty - 5) * 0.025));
  const correct = Math.random() < p;

  let given = question.answer;
  if (!correct) {
    const wrong = (question.options ?? []).filter((o) => o !== question.answer);
    given = wrong.length ? wrong[Math.floor(Math.random() * wrong.length)] : '—';
  }
  submitAnswer(given, { forceCorrect: correct });
}

/* ============================================================
   Události
   ============================================================ */

function wireUp() {
  for (const btn of document.querySelectorAll('.seg__btn')) {
    btn.addEventListener('click', () => {
      playerCount = Number(btn.dataset.players);
      for (const b of document.querySelectorAll('.seg__btn')) b.classList.toggle('is-active', b === btn);
      renderPlayerRows();
    });
  }

  $('btnRandomThemes').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/random-themes');
      const { themes } = await res.json();
      selectedThemes.clear();
      themes.forEach((t) => selectedThemes.add(t));
      syncThemeChips();
    } catch { /* offline – nevadí */ }
  });
  $('btnClearThemes').addEventListener('click', () => { selectedThemes.clear(); syncThemeChips(); });

  $('difficulty').addEventListener('input', updateDifficultyLabel);
  $('btnStart').addEventListener('click', () => startGame());
  $('btnRematch').addEventListener('click', () => startGame(state.config));
  $('btnNewSetup').addEventListener('click', () => showScreen('setup'));
  $('btnQuit').addEventListener('click', () => {
    if (confirm('Opravdu ukončit rozehranou hru?')) {
      stopTimer();
      state.finished = true;
      $('questionOverlay').hidden = true;
      showScreen('setup');
    }
  });

  $('btnContinue').addEventListener('click', resolveTurn);
  $('btnOverride').addEventListener('click', overrideCorrect);
  $('quizOpenForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitAnswer($('quizOpenInput').value);
  });

  $('btnRules').addEventListener('click', () => { $('rulesOverlay').hidden = false; });
  $('btnRulesClose').addEventListener('click', () => { $('rulesOverlay').hidden = true; });
  $('rulesOverlay').addEventListener('click', (e) => {
    if (e.target === $('rulesOverlay')) $('rulesOverlay').hidden = true;
  });

  document.addEventListener('keydown', (e) => {
    if (!$('rulesOverlay').hidden && e.key === 'Escape') { $('rulesOverlay').hidden = true; return; }
    if ($('questionOverlay').hidden || !state.pending) return;

    if (!state.pending.answered && state.config.answerMode === 'choice' &&
        !state.players[state.current].isBot) {
      const i = OPTION_KEYS.indexOf(e.key.toUpperCase());
      if (i >= 0) {
        const btn = $('quizOptions').children[i];
        if (btn && !btn.disabled) btn.click();
        return;
      }
    }
    if (state.pending.answered && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (!state.players[state.current].isBot) resolveTurn();
    }
  });
}

/* ============================================================
   Start
   ============================================================ */

wireUp();
initSetup();
