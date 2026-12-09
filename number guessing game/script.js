(() => {
  'use strict';

  const DIFFICULTIES = {
    easy:    { label: 'Easy',    min: 1, max: 50,   attempts: 7, multiplier: 1.0, base: 100 },
    classic: { label: 'Classic', min: 1, max: 100,  attempts: 5, multiplier: 1.5, base: 150 },
    hard:    { label: 'Hard',    min: 1, max: 500,  attempts: 8, multiplier: 2.5, base: 250 },
    insane:  { label: 'Insane',  min: 1, max: 1000, attempts: 9, multiplier: 4.0, base: 400 },
  };

  const STORAGE_KEY = 'pulseguess_save_v1';

  // --- DOM Elements ---
  const el = {
    canvas: document.getElementById('fx-canvas'),
    gameCard: document.getElementById('game-card'),
    soundToggle: document.getElementById('sound-toggle'),
    soundIcon: document.getElementById('sound-icon'),
    statsBtn: document.getElementById('stats-btn'),
    howToBtn: document.getElementById('how-to-btn'),
    currentScore: document.getElementById('current-score'),
    bestScore: document.getElementById('best-score'),
    winStreak: document.getElementById('win-streak'),
    modeBadge: document.getElementById('mode-badge'),
    modeBtns: document.querySelectorAll('.seg-btn'),
    diffBtns: document.querySelectorAll('.diff-btn'),
    diffGroup: document.getElementById('difficulty-group'),
    duelSetup: document.getElementById('duel-setup'),
    duelMin: document.getElementById('duel-min'),
    duelMax: document.getElementById('duel-max'),
    duelSecretInput: document.getElementById('duel-secret-input'),
    duelStartBtn: document.getElementById('duel-start-btn'),
    duelError: document.getElementById('duel-error'),
    playArea: document.getElementById('play-area'),
    attemptsCount: document.getElementById('attempts-count'),
    attemptsOrbs: document.getElementById('attempts-orbs'),
    rangeLowLabel: document.getElementById('range-low-label'),
    rangeHighLabel: document.getElementById('range-high-label'),
    rangeActiveBar: document.getElementById('range-active-bar'),
    rangeGuessMarker: document.getElementById('range-guess-marker'),
    feedbackBox: document.getElementById('feedback-box'),
    tempEmoji: document.getElementById('temp-emoji'),
    feedbackTitle: document.getElementById('feedback-title'),
    feedbackSub: document.getElementById('feedback-sub'),
    tempPill: document.getElementById('temp-pill'),
    guessForm: document.getElementById('guess-form'),
    guessInput: document.getElementById('guess-input'),
    hintBtn: document.getElementById('hint-btn'),
    restartBtn: document.getElementById('restart-btn'),
    hintBanner: document.getElementById('hint-banner'),
    historyCount: document.getElementById('history-count'),
    guessHistory: document.getElementById('guess-history'),
    resultOverlay: document.getElementById('result-overlay'),
    resultEmoji: document.getElementById('result-emoji'),
    resultTitle: document.getElementById('result-title'),
    resultDesc: document.getElementById('result-desc'),
    resultNumber: document.getElementById('result-number'),
    resultScore: document.getElementById('result-score'),
    highscoreEntry: document.getElementById('highscore-entry'),
    playerNameInput: document.getElementById('player-name-input'),
    saveScoreBtn: document.getElementById('save-score-btn'),
    playAgainBtn: document.getElementById('play-again-btn'),
    statsModal: document.getElementById('stats-modal'),
    howtoModal: document.getElementById('howto-modal'),
    statGames: document.getElementById('stat-games'),
    statWinrate: document.getElementById('stat-winrate'),
    statBestStreak: document.getElementById('stat-best-streak'),
    leaderboardList: document.getElementById('leaderboard-list'),
    clearStatsBtn: document.getElementById('clear-stats-btn'),
  };

  // --- Persistent Stats ---
  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
    return {
      bestScore: 0,
      streak: 0,
      bestStreak: 0,
      gamesPlayed: 0,
      wins: 0,
      soundEnabled: true,
      leaderboard: [],
    };
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch (_) {
      // Ignore storage errors
    }
  }

  let save = loadSave();

  // --- Game State ---
  const state = {
    gameMode: 'solo', // 'solo' | 'daily' | 'duel'
    difficulty: 'classic',
    secret: 42,
    min: 1,
    max: 100,
    lowBound: 1,
    highBound: 100,
    maxAttempts: 5,
    attemptsLeft: 5,
    guesses: [],
    hintUsed: false,
    roundScore: 0,
    roundOver: false,
    pendingLeaderboardScore: null,
  };

  // --- Web Audio Synthesizer (Zero external assets) ---
  let audioCtx = null;

  function ensureAudio() {
    if (!save.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration = 0.12, type = 'sine', volume = 0.14, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const sfx = {
    click: () => playTone(520, 0.05, 'triangle', 0.08),
    low: () => {
      playTone(260, 0.1, 'triangle', 0.12, 0);
      playTone(340, 0.12, 'triangle', 0.12, 0.07);
    },
    high: () => {
      playTone(380, 0.1, 'triangle', 0.12, 0);
      playTone(260, 0.12, 'triangle', 0.12, 0.07);
    },
    hint: () => {
      playTone(660, 0.1, 'sine', 0.1, 0);
      playTone(880, 0.16, 'sine', 0.1, 0.08);
    },
    win: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((note, i) => {
        playTone(note, 0.22, 'triangle', 0.15, i * 0.09);
      });
    },
    lose: () => {
      playTone(280, 0.18, 'sawtooth', 0.1, 0);
      playTone(210, 0.28, 'sawtooth', 0.1, 0.16);
    },
  };

  // --- Canvas Particle & Confetti Engine ---
  const ctx2d = el.canvas.getContext('2d');
  const ambientParticles = [];
  const confettiParticles = [];

  function resizeCanvas() {
    el.canvas.width = window.innerWidth;
    el.canvas.height = window.innerHeight;
  }

  function initAmbient() {
    ambientParticles.length = 0;
    const count = Math.min(45, Math.floor(window.innerWidth / 28));
    for (let i = 0; i < count; i++) {
      ambientParticles.push({
        x: Math.random() * el.canvas.width,
        y: Math.random() * el.canvas.height,
        r: Math.random() * 2.2 + 0.8,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        alpha: Math.random() * 0.4 + 0.1,
      });
    }
  }

  function spawnConfetti() {
    const colors = ['#00cec9', '#6c5ce7', '#fdcb6e', '#ff7675', '#55efc4', '#a29bfe'];
    const cx = el.canvas.width / 2;
    const cy = el.canvas.height * 0.42;
    for (let i = 0; i < 110; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 9 + 3;
      confettiParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4,
        size: Math.random() * 7 + 4,
        color: colors[i % colors.length],
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 12,
        life: 1,
      });
    }
  }

  function tickCanvas() {
    ctx2d.clearRect(0, 0, el.canvas.width, el.canvas.height);

    for (const p of ambientParticles) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0) p.x = el.canvas.width;
      if (p.x > el.canvas.width) p.x = 0;
      if (p.y < 0) p.y = el.canvas.height;
      if (p.y > el.canvas.height) p.y = 0;

      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx2d.fillStyle = `rgba(165, 180, 252, ${p.alpha})`;
      ctx2d.fill();
    }

    for (let i = confettiParticles.length - 1; i >= 0; i--) {
      const c = confettiParticles[i];
      c.x += c.vx;
      c.y += c.vy;
      c.vy += 0.24; // gravity
      c.vx *= 0.99;
      c.rot += c.vRot;
      c.life -= 0.011;

      if (c.life <= 0) {
        confettiParticles.splice(i, 1);
        continue;
      }

      ctx2d.save();
      ctx2d.translate(c.x, c.y);
      ctx2d.rotate((c.rot * Math.PI) / 180);
      ctx2d.globalAlpha = Math.max(0, c.life);
      ctx2d.fillStyle = c.color;
      ctx2d.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
      ctx2d.restore();
    }

    requestAnimationFrame(tickCanvas);
  }

  // --- Deterministic Daily Seed ---
  function getDailySecret(min, max) {
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}-${min}-${max}`;
    let hash = 2166136261;
    for (let i = 0; i < dateStr.length; i++) {
      hash ^= dateStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const normalized = (hash >>> 0) / 4294967296;
    return Math.floor(normalized * (max - min + 1)) + min;
  }

  // --- UI Helpers ---
  function updateHeaderStats() {
    el.currentScore.textContent = state.roundScore;
    el.bestScore.textContent = save.bestScore;
    el.winStreak.textContent = `${save.streak} 🔥`;
    el.soundIcon.textContent = save.soundEnabled ? '🔊' : '🔇';

    const modeLabel =
      state.gameMode === 'daily'
        ? 'Daily'
        : state.gameMode === 'duel'
        ? '2P Duel'
        : DIFFICULTIES[state.difficulty].label;
    el.modeBadge.textContent = modeLabel;
  }

  function renderAttempts() {
    el.attemptsCount.textContent = state.attemptsLeft;
    el.attemptsOrbs.innerHTML = '';
    for (let i = 0; i < state.maxAttempts; i++) {
      const orb = document.createElement('span');
      orb.className = 'orb';
      if (i >= state.attemptsLeft) {
        orb.classList.add('used');
      } else if (state.attemptsLeft === 1) {
        orb.classList.add('critical');
      }
      el.attemptsOrbs.appendChild(orb);
    }
  }

  function renderRangeBar(lastGuess = null) {
    const span = state.max - state.min;
    const leftPct = ((state.lowBound - state.min) / span) * 100;
    const widthPct = Math.max(2, ((state.highBound - state.lowBound) / span) * 100);

    el.rangeLowLabel.textContent = state.lowBound;
    el.rangeHighLabel.textContent = state.highBound;
    el.rangeActiveBar.style.left = `${leftPct}%`;
    el.rangeActiveBar.style.width = `${widthPct}%`;

    if (lastGuess !== null) {
      const markerPct = ((lastGuess - state.min) / span) * 100;
      el.rangeGuessMarker.style.left = `${Math.min(100, Math.max(0, markerPct))}%`;
      el.rangeGuessMarker.classList.remove('hidden');
    } else {
      el.rangeGuessMarker.classList.add('hidden');
    }
  }

  function setFeedback(cssClass, emoji, title, sub, pillText = '') {
    el.feedbackBox.className = `feedback-box ${cssClass}`;
    void el.feedbackBox.offsetWidth; // trigger reflow for pop animation
    el.feedbackBox.classList.add('pop');

    el.tempEmoji.textContent = emoji;
    el.feedbackTitle.textContent = title;
    el.feedbackSub.textContent = sub;

    if (pillText) {
      el.tempPill.textContent = pillText;
      el.tempPill.classList.remove('hidden');
    } else {
      el.tempPill.classList.add('hidden');
    }
  }

  function shakeCard() {
    el.gameCard.classList.remove('shake');
    void el.gameCard.offsetWidth;
    el.gameCard.classList.add('shake');
  }

  function renderHistory() {
    el.historyCount.textContent = `${state.guesses.length} ${state.guesses.length === 1 ? 'guess' : 'guesses'}`;
    if (state.guesses.length === 0) {
      el.guessHistory.innerHTML = '<span class="history-empty">Your guesses will appear here...</span>';
      return;
    }

    el.guessHistory.innerHTML = '';
    state.guesses.forEach((g) => {
      const pill = document.createElement('span');
      pill.className = `history-pill ${g.dir}`;
      const arrow = g.dir === 'low' ? '↑' : g.dir === 'high' ? '↓' : '★';
      pill.textContent = `${g.val} ${arrow}`;
      el.guessHistory.appendChild(pill);
    });
  }

  // --- Round Lifecycle ---
  function startRound(customSecret = null) {
    const cfg = DIFFICULTIES[state.difficulty];
    state.min = cfg.min;
    state.max = cfg.max;
    state.lowBound = cfg.min;
    state.highBound = cfg.max;
    state.maxAttempts = cfg.attempts;
    state.attemptsLeft = cfg.attempts;
    state.guesses = [];
    state.hintUsed = false;
    state.roundOver = false;
    state.roundScore = 0;
    state.pendingLeaderboardScore = null;

    el.gameCard.classList.remove('win-glow');
    el.resultOverlay.classList.add('hidden');
    el.highscoreEntry.classList.add('hidden');
    el.hintBanner.classList.add('hidden');
    el.hintBtn.disabled = false;

    if (state.gameMode === 'duel' && customSecret === null) {
      el.duelMin.textContent = cfg.min;
      el.duelMax.textContent = cfg.max;
      el.duelSecretInput.value = '';
      el.duelError.classList.add('hidden');
      el.duelSetup.classList.remove('hidden');
      el.playArea.classList.add('hidden');
      el.duelSecretInput.focus();
      updateHeaderStats();
      return;
    }

    el.duelSetup.classList.add('hidden');
    el.playArea.classList.remove('hidden');

    if (customSecret !== null) {
      state.secret = customSecret;
    } else if (state.gameMode === 'daily') {
      state.secret = getDailySecret(cfg.min, cfg.max);
    } else {
      state.secret = Math.floor(Math.random() * (cfg.max - cfg.min + 1)) + cfg.min;
    }

    el.guessInput.min = cfg.min;
    el.guessInput.max = cfg.max;
    el.guessInput.value = '';
    el.guessInput.focus();

    setFeedback(
      'neutral',
      state.gameMode === 'daily' ? '📅' : state.gameMode === 'duel' ? '⚔️' : '🎲',
      state.gameMode === 'duel' ? 'Player 2: Start Guessing!' : 'Make your first guess!',
      `Guess a number between ${cfg.min} and ${cfg.max}`
    );

    renderAttempts();
    renderRangeBar();
    renderHistory();
    updateHeaderStats();
  }

  function getProximityInfo(guess) {
    const span = state.max - state.min;
    const dist = Math.abs(guess - state.secret);
    const ratio = dist / span;

    if (ratio <= 0.03 || dist <= 2) return { cls: 'scorching', emoji: '💥', pill: 'Scorching!' };
    if (ratio <= 0.08) return { cls: 'hot', emoji: '🔥', pill: 'Very Hot' };
    if (ratio <= 0.18) return { cls: 'warm', emoji: '🌤️', pill: 'Warm' };
    if (ratio <= 0.35) return { cls: 'cold', emoji: '🧊', pill: 'Cold' };
    return { cls: 'cold', emoji: '❄️', pill: 'Freezing' };
  }

  function handleGuess(e) {
    e.preventDefault();
    if (state.roundOver) return;

    const raw = el.guessInput.value.trim();
    const guess = Number.parseInt(raw, 10);

    if (!Number.isInteger(guess) || guess < state.min || guess > state.max) {
      shakeCard();
      setFeedback('cold', '⚠️', 'Out of range!', `Enter a whole number between ${state.min} and ${state.max}.`);
      return;
    }

    if (state.guesses.some((g) => g.val === guess)) {
      shakeCard();
      setFeedback('warm', '🔁', `Already tried ${guess}`, 'Pick a new number inside the active zone!');
      el.guessInput.select();
      return;
    }

    state.attemptsLeft -= 1;

    if (guess === state.secret) {
      state.guesses.push({ val: guess, dir: 'hit' });
      finishRound(true);
      return;
    }

    const dir = guess < state.secret ? 'low' : 'high';
    if (dir === 'low' && guess + 1 > state.lowBound) {
      state.lowBound = guess + 1;
    } else if (dir === 'high' && guess - 1 < state.highBound) {
      state.highBound = guess - 1;
    }

    state.guesses.push({ val: guess, dir });
    const prox = getProximityInfo(guess);

    if (dir === 'low') {
      sfx.low();
      setFeedback(prox.cls, prox.emoji, 'Too Low! Go Higher ↑', `Try a number above ${guess}.`, prox.pill);
    } else {
      sfx.high();
      setFeedback(prox.cls, prox.emoji, 'Too High! Go Lower ↓', `Try a number below ${guess}.`, prox.pill);
    }

    shakeCard();
    renderAttempts();
    renderRangeBar(guess);
    renderHistory();

    if (state.attemptsLeft <= 0) {
      finishRound(false);
    } else {
      el.guessInput.value = '';
      el.guessInput.focus();
    }
  }

  function finishRound(won) {
    state.roundOver = true;
    renderAttempts();
    renderRangeBar(state.secret);
    renderHistory();

    const cfg = DIFFICULTIES[state.difficulty];
    save.gamesPlayed += 1;

    if (won) {
      const attemptsUsed = state.maxAttempts - state.attemptsLeft;
      const rawPoints = cfg.base - (attemptsUsed - 1) * 18 - (state.hintUsed ? 15 : 0);
      const earned = Math.max(25, Math.round(rawPoints * cfg.multiplier));
      state.roundScore = earned;

      save.wins += 1;
      save.streak += 1;
      if (save.streak > save.bestStreak) save.bestStreak = save.streak;
      if (earned > save.bestScore) save.bestScore = earned;

      sfx.win();
      spawnConfetti();
      el.gameCard.classList.add('win-glow');
      setFeedback('win', '🎉', 'Bullseye!', `You found ${state.secret} in ${attemptsUsed} ${attemptsUsed === 1 ? 'try' : 'tries'}!`, 'Winner!');

      el.resultEmoji.textContent = '🎉';
      el.resultTitle.textContent = state.gameMode === 'duel' ? 'Player 2 Wins!' : 'You Nailed It!';
      el.resultDesc.textContent = `Guessed ${state.secret} in ${attemptsUsed} of ${state.maxAttempts} attempts.`;
      el.resultNumber.textContent = state.secret;
      el.resultScore.textContent = `+${earned}`;

      // Check Top 5 Leaderboard eligibility (Solo & Daily)
      if (state.gameMode !== 'duel') {
        const qualifies =
          save.leaderboard.length < 5 || earned > save.leaderboard[save.leaderboard.length - 1].score;
        if (qualifies) {
          state.pendingLeaderboardScore = earned;
          el.playerNameInput.value = '';
          el.highscoreEntry.classList.remove('hidden');
        }
      }
    } else {
      state.roundScore = 0;
      save.streak = 0;
      sfx.lose();
      shakeCard();

      el.resultEmoji.textContent = '💀';
      el.resultTitle.textContent = state.gameMode === 'duel' ? 'Player 1 Wins!' : 'Out of Attempts!';
      el.resultDesc.textContent = 'So close! Better luck on the next round.';
      el.resultNumber.textContent = state.secret;
      el.resultScore.textContent = '0';
    }

    persistSave();
    updateHeaderStats();

    setTimeout(() => {
      el.resultOverlay.classList.remove('hidden');
    }, won ? 450 : 280);
  }

  // --- Hint System ---
  function giveHint() {
    if (state.roundOver || state.hintUsed) return;
    state.hintUsed = true;
    el.hintBtn.disabled = true;
    sfx.hint();

    const parity = state.secret % 2 === 0 ? 'EVEN' : 'ODD';
    const mid = Math.floor((state.lowBound + state.highBound) / 2);
    const half = state.secret <= mid ? `in the lower half (${state.lowBound}–${mid})` : `in the upper half (${mid + 1}–${state.highBound})`;

    el.hintBanner.textContent = `💡 Hint: The secret number is ${parity} and lies ${half}.`;
    el.hintBanner.classList.remove('hidden');
  }

  // --- Leaderboard & Modals ---
  function renderStatsModal() {
    el.statGames.textContent = save.gamesPlayed;
    const rate = save.gamesPlayed ? Math.round((save.wins / save.gamesPlayed) * 100) : 0;
    el.statWinrate.textContent = `${rate}%`;
    el.statBestStreak.textContent = save.bestStreak;

    if (save.leaderboard.length === 0) {
      el.leaderboardList.innerHTML = '<li class="lb-empty">No scores recorded yet. Win a round!</li>';
      return;
    }

    el.leaderboardList.innerHTML = '';
    save.leaderboard.forEach((entry, idx) => {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = `#${idx + 1} ${entry.name} (${entry.mode})`;
      const right = document.createElement('strong');
      right.className = 'mono';
      right.textContent = `${entry.score} pts`;
      li.append(left, right);
      el.leaderboardList.appendChild(li);
    });
  }

  function saveHighScore() {
    if (state.pendingLeaderboardScore === null) return;
    const name = el.playerNameInput.value.trim() || 'Player';
    save.leaderboard.push({
      name,
      score: state.pendingLeaderboardScore,
      mode: DIFFICULTIES[state.difficulty].label,
    });
    save.leaderboard.sort((a, b) => b.score - a.score);
    save.leaderboard = save.leaderboard.slice(0, 5);
    state.pendingLeaderboardScore = null;
    persistSave();
    el.highscoreEntry.classList.add('hidden');
    sfx.hint();
  }

  // --- Event Listeners ---
  el.guessForm.addEventListener('submit', handleGuess);
  el.hintBtn.addEventListener('click', giveHint);
  el.restartBtn.addEventListener('click', () => {
    sfx.click();
    startRound();
  });
  el.playAgainBtn.addEventListener('click', () => {
    sfx.click();
    startRound();
  });

  el.saveScoreBtn.addEventListener('click', saveHighScore);

  el.soundToggle.addEventListener('click', () => {
    save.soundEnabled = !save.soundEnabled;
    persistSave();
    updateHeaderStats();
    if (save.soundEnabled) sfx.click();
  });

  el.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.click();
      el.modeBtns.forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      state.gameMode = btn.dataset.gameMode;
      startRound();
    });
  });

  el.diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.click();
      el.diffBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.difficulty = btn.dataset.diff;
      startRound();
    });
  });

  el.duelStartBtn.addEventListener('click', () => {
    const cfg = DIFFICULTIES[state.difficulty];
    const val = Number.parseInt(el.duelSecretInput.value.trim(), 10);
    if (!Number.isInteger(val) || val < cfg.min || val > cfg.max) {
      el.duelError.textContent = `Please enter a valid number between ${cfg.min} and ${cfg.max}.`;
      el.duelError.classList.remove('hidden');
      return;
    }
    sfx.click();
    startRound(val);
  });

  el.statsBtn.addEventListener('click', () => {
    sfx.click();
    renderStatsModal();
    el.statsModal.classList.remove('hidden');
  });

  el.howToBtn.addEventListener('click', () => {
    sfx.click();
    el.howtoModal.classList.remove('hidden');
  });

  document.querySelectorAll('[data-close-modal]').forEach((node) => {
    node.addEventListener('click', () => {
      document.getElementById(node.dataset.closeModal).classList.add('hidden');
    });
  });

  el.clearStatsBtn.addEventListener('click', () => {
    save = {
      bestScore: 0,
      streak: 0,
      bestStreak: 0,
      gamesPlayed: 0,
      wins: 0,
      soundEnabled: save.soundEnabled,
      leaderboard: [],
    };
    persistSave();
    updateHeaderStats();
    renderStatsModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      el.statsModal.classList.add('hidden');
      el.howtoModal.classList.add('hidden');
    } else if ((e.key === 'r' || e.key === 'R') && state.roundOver && document.activeElement !== el.playerNameInput) {
      startRound();
    }
  });

  // --- Boot ---
  window.addEventListener('resize', () => {
    resizeCanvas();
    initAmbient();
  });

  resizeCanvas();
  initAmbient();
  requestAnimationFrame(tickCanvas);
  startRound();
})();
