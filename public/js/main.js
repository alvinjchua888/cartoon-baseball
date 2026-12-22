// Entry point: wires Canvas, Game Engine, Sound Effects, Keyboard/Pointer controls, and HUD

import { SoundEffects } from './audio.js';
import { CartoonRenderer } from './renderer.js';
import { BaseballGame } from './game.js';

const canvas = document.getElementById('ballpark-canvas');
const hudTop = document.getElementById('hud-top');
const hudBottom = document.getElementById('hud-bottom');
const scoreboardMatch = document.getElementById('scoreboard-match');
const scoreboardDerby = document.getElementById('scoreboard-derby');
const statusPill = document.getElementById('status-pill');
const statusText = document.getElementById('status-text');

const controlsBatting = document.getElementById('controls-batting');
const controlsPitching = document.getElementById('controls-pitching');

const overlayTitle = document.getElementById('overlay-title');
const overlayHelp = document.getElementById('overlay-help');
const overlayPause = document.getElementById('overlay-pause');
const overlayGameover = document.getElementById('overlay-gameover');

const btnSound = document.getElementById('btn-sound');
const btnPower = document.getElementById('btn-power-toggle');
const btnSwing = document.getElementById('btn-swing');
const btnThrow = document.getElementById('btn-throw');
const btnThrowLabel = document.getElementById('btn-throw-label');
const pitchBtns = Array.from(document.querySelectorAll('.pitch-btn'));

const sfx = new SoundEffects();
const renderer = new CartoonRenderer(canvas);

function updateHud(state, records) {
  // Title stats
  document.getElementById('stat-wins').textContent = records.wins;
  document.getElementById('stat-best-derby').textContent = records.bestDerby.toLocaleString();
  document.getElementById('stat-longest-hr').textContent = `${records.longestHr} ft`;

  const inGame = state.mode !== 'title';
  hudTop.classList.toggle('hidden', !inGame);
  hudBottom.classList.toggle('hidden', !inGame || state.phase === 'GAME_OVER');
  statusPill.classList.toggle('hidden', !inGame || state.phase === 'GAME_OVER');

  if (!inGame) return;

  statusText.textContent = state.statusText;

  if (state.mode === 'derby') {
    scoreboardMatch.classList.add('hidden');
    scoreboardDerby.classList.remove('hidden');
    document.getElementById('derby-score').textContent = state.derby.score.toLocaleString();
    document.getElementById('derby-hrs').textContent = state.derby.homeRuns;
    document.getElementById('derby-streak').textContent = `x${Math.max(1, Math.min(5, state.derby.streak))}`;
    document.getElementById('derby-outs-left').textContent = state.derby.outsLeft;
  } else {
    scoreboardDerby.classList.add('hidden');
    scoreboardMatch.classList.remove('hidden');
    document.getElementById('score-player').textContent = state.score.player;
    document.getElementById('score-cpu').textContent = state.score.cpu;
    document.getElementById('inning-half').textContent = state.half === 'top' ? '▲' : '▼';
    document.getElementById('inning-num').textContent = state.inning;

    document.getElementById('base-1').classList.toggle('occupied', Boolean(state.bases[0]));
    document.getElementById('base-2').classList.toggle('occupied', Boolean(state.bases[1]));
    document.getElementById('base-3').classList.toggle('occupied', Boolean(state.bases[2]));

    for (let i = 1; i <= 3; i++) {
      document.getElementById(`ball-${i}`).classList.toggle('on', state.balls >= i);
    }
    for (let i = 1; i <= 2; i++) {
      document.getElementById(`strike-${i}`).classList.toggle('on', state.strikes >= i);
      document.getElementById(`out-${i}`).classList.toggle('on', state.outs >= i);
    }
  }

  // Toggle batting vs pitching controls
  controlsBatting.classList.toggle('hidden', !state.isPlayerBatting);
  controlsPitching.classList.toggle('hidden', state.isPlayerBatting);

  btnPower.classList.toggle('active', state.batter.isPower);
  btnPower.setAttribute('aria-pressed', String(state.batter.isPower));

  btnThrowLabel.textContent = state.phase === 'PITCH_METER' ? 'RELEASE!' : 'THROW!';

  for (const btn of pitchBtns) {
    btn.classList.toggle('selected', btn.dataset.pitch === state.selectedPitch);
  }
}

function showGameOver(state) {
  const emoji = document.getElementById('gameover-emoji');
  const title = document.getElementById('gameover-title');
  const sub = document.getElementById('gameover-subtitle');

  if (state.mode === 'derby') {
    emoji.textContent = state.derby.homeRuns >= 5 ? '🏆' : '⚾';
    title.textContent = 'DERBY COMPLETE!';
    sub.textContent =
      state.derby.homeRuns >= 5
        ? 'Absolute ballpark legend — the bleachers are roaring!'
        : 'Great batting practice! Grab the bat and chase a new record.';
    document.getElementById('sum-label-1').textContent = 'Derby Score';
    document.getElementById('sum-val-1').textContent = state.derby.score.toLocaleString();
    document.getElementById('sum-label-2').textContent = 'Home Runs';
    document.getElementById('sum-val-2').textContent = state.derby.homeRuns;
    document.getElementById('sum-label-3').textContent = 'Longest Blast';
    document.getElementById('sum-val-3').textContent = `${state.stats.longestHr} ft`;
    document.getElementById('sum-label-4').textContent = 'Best Record';
    document.getElementById('sum-val-4').textContent = game.records.bestDerby.toLocaleString();
  } else {
    const won = state.score.player > state.score.cpu;
    emoji.textContent = won ? '🏆' : '⚾';
    title.textContent = won ? 'SLUGGERS WIN!' : 'CRUSHERS TAKE IT!';
    sub.textContent = won
      ? 'Way to swing for the fences and shut them down!'
      : 'Tough battle on the diamond — ready for a rematch?';
    document.getElementById('sum-label-1').textContent = 'Final Score';
    document.getElementById('sum-val-1').textContent = `${state.score.player} – ${state.score.cpu}`;
    document.getElementById('sum-label-2').textContent = 'Hits';
    document.getElementById('sum-val-2').textContent = state.stats.hits;
    document.getElementById('sum-label-3').textContent = 'Home Runs';
    document.getElementById('sum-val-3').textContent = state.stats.homeRuns;
    document.getElementById('sum-label-4').textContent = 'Longest Blast';
    document.getElementById('sum-val-4').textContent =
      state.stats.longestHr > 0 ? `${state.stats.longestHr} ft` : '—';
  }

  overlayGameover.classList.remove('hidden');
}

const game = new BaseballGame(sfx, updateHud, showGameOver);

// ==================== BUTTON WIRING ====================

function startMode(mode) {
  sfx.unlock();
  sfx.playButtonClick();
  overlayTitle.classList.add('hidden');
  overlayPause.classList.add('hidden');
  overlayGameover.classList.add('hidden');
  overlayHelp.classList.add('hidden');
  game.startMode(mode);
}

document.getElementById('btn-start-match').addEventListener('click', () => startMode('match'));
document.getElementById('btn-start-derby').addEventListener('click', () => startMode('derby'));

btnPower.addEventListener('click', (e) => {
  e.stopPropagation();
  game.togglePowerSwing();
});

btnSwing.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  sfx.unlock();
  game.triggerPrimaryAction();
});

btnThrow.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  sfx.unlock();
  game.triggerPrimaryAction();
});

for (const btn of pitchBtns) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    game.selectPitch(btn.dataset.pitch);
  });
}

// Tap / click directly on ballpark canvas to swing or lock pitch meter
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  sfx.unlock();
  game.triggerPrimaryAction();
});

// Utility buttons
btnSound.addEventListener('click', () => {
  const muted = sfx.toggleMute();
  btnSound.textContent = muted ? '🔇' : '🔊';
  if (!muted) sfx.playButtonClick();
});

document.getElementById('btn-help').addEventListener('click', () => {
  sfx.playButtonClick();
  game.paused = true;
  overlayHelp.classList.remove('hidden');
});

document.getElementById('btn-close-help').addEventListener('click', () => {
  sfx.playButtonClick();
  overlayHelp.classList.add('hidden');
  game.paused = false;
});

document.getElementById('btn-menu').addEventListener('click', () => {
  sfx.playButtonClick();
  game.paused = true;
  overlayPause.classList.remove('hidden');
});

document.getElementById('btn-resume').addEventListener('click', () => {
  sfx.playButtonClick();
  overlayPause.classList.add('hidden');
  game.paused = false;
});

document.getElementById('btn-restart').addEventListener('click', () => {
  startMode(game.state.mode === 'derby' ? 'derby' : 'match');
});

function backToTitle() {
  sfx.playButtonClick();
  overlayPause.classList.add('hidden');
  overlayGameover.classList.add('hidden');
  overlayHelp.classList.add('hidden');
  overlayTitle.classList.remove('hidden');
  game.resetToTitle();
}

document.getElementById('btn-back-title').addEventListener('click', backToTitle);
document.getElementById('btn-gameover-title').addEventListener('click', backToTitle);
document.getElementById('btn-play-again').addEventListener('click', () => {
  startMode(game.state.mode);
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  if (e.code === 'Escape') {
    if (!overlayHelp.classList.contains('hidden')) {
      overlayHelp.classList.add('hidden');
      game.paused = false;
    } else if (game.state.mode !== 'title' && game.state.phase !== 'GAME_OVER') {
      const opening = overlayPause.classList.contains('hidden');
      overlayPause.classList.toggle('hidden', !opening);
      game.paused = opening;
    }
    return;
  }

  if (game.paused || game.state.mode === 'title' || game.state.phase === 'GAME_OVER') return;

  if (e.code === 'Space' || e.code === 'Enter') {
    const interactive =
      e.target instanceof Element
        ? e.target.closest('button, a[href], input, select, textarea, [role="button"]')
        : null;
    if (interactive && interactive !== btnSwing && interactive !== btnThrow) return;
    e.preventDefault();
    sfx.unlock();
    game.triggerPrimaryAction();
  } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    game.togglePowerSwing();
  } else if (!game.state.isPlayerBatting) {
    if (e.key === '1') game.selectPitch('fastball');
    else if (e.key === '2') game.selectPitch('curveball');
    else if (e.key === '3') game.selectPitch('changeup');
    else if (e.key === '4') game.selectPitch('knuckle');
  }
});

window.addEventListener('resize', () => renderer.resize());

// ==================== MAIN LOOP ====================

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  game.update(dt);
  renderer.render(game.state, dt);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
