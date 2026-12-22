// Core Game Logic & Baseball State Machine for Sandlot Sluggers

import { WORLD_W, WORLD_H, fenceDistanceAtAngle } from './renderer.js';

export const PITCH_TYPES = {
  fastball: {
    id: 'fastball',
    label: 'Fastball',
    flightTime: 0.68,
    curveX: 0,
    wiggle: 0,
    color: '#ff595e',
  },
  curveball: {
    id: 'curveball',
    label: 'Curveball',
    flightTime: 0.84,
    curveX: 16,
    wiggle: 0,
    color: '#2cb5e8',
  },
  changeup: {
    id: 'changeup',
    label: 'Slowball',
    flightTime: 1.02,
    curveX: -4,
    wiggle: 0,
    color: '#ffca3a',
  },
  knuckle: {
    id: 'knuckle',
    label: 'Wiggleball',
    flightTime: 0.92,
    curveX: 0,
    wiggle: 9.5,
    color: '#b47aff',
  },
};

const BASE_COORDS = [
  { fx: 0, fy: 0 }, // 0: Home
  { fx: 63.6, fy: 63.6 }, // 1: 1B
  { fx: 0, fy: 127.3 }, // 2: 2B
  { fx: -63.6, fy: 63.6 }, // 3: 3B
];

const FIELDER_HOMES = [
  { role: '1B', fx: 72, fy: 82, skin: '#ffd5b5' },
  { role: '2B', fx: 38, fy: 118, skin: '#f3b78b' },
  { role: 'SS', fx: -38, fy: 118, skin: '#d99164' },
  { role: '3B', fx: -72, fy: 82, skin: '#ffe0c8' },
  { role: 'LF', fx: -125, fy: 215, skin: '#f3b78b' },
  { role: 'CF', fx: 0, fy: 255, skin: '#8d5524' },
  { role: 'RF', fx: 125, fy: 215, skin: '#ffd5b5' },
];

const STORAGE_KEY = 'sandlot_sluggers_records_v1';

export class BaseballGame {
  constructor(sfx, onHudUpdate, onGameOver) {
    this.sfx = sfx;
    this.onHudUpdate = onHudUpdate;
    this.onGameOver = onGameOver;
    this.records = this._loadRecords();
    this.paused = false;
    this.resetToTitle();
  }

  _loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { wins: 0, bestDerby: 0, longestHr: 0, ...JSON.parse(raw) };
    } catch {
      // ignore storage issues
    }
    return { wins: 0, bestDerby: 0, longestHr: 0 };
  }

  _saveRecords() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // ignore
    }
  }

  resetToTitle() {
    this.state = this._createBaseState('title');
    this.paused = false;
    this._emitHud();
  }

  startMode(mode) {
    this.paused = false;
    this.state = this._createBaseState(mode);
    this.state.statusText =
      mode === 'derby'
        ? 'Home Run Derby — Crush it out of the park!'
        : 'Top of the 1st — Sluggers up to bat!';
    this._setupNextAtBat();
    this._emitHud();
  }

  _createBaseState(mode) {
    return {
      mode, // 'title' | 'match' | 'derby'
      phase: mode === 'title' ? 'IDLE' : 'READY',
      // Match state
      inning: 1,
      maxInnings: 3,
      half: 'top', // 'top' = Player batting, 'bottom' = Player pitching
      isPlayerBatting: true,
      score: { player: 0, cpu: 0 },
      balls: 0,
      strikes: 0,
      outs: 0,
      bases: [null, null, null], // indices 0=1B, 1=2B, 2=3B
      stats: { hits: 0, homeRuns: 0, longestHr: 0, strikeouts: 0 },
      // Derby state
      derby: { score: 0, homeRuns: 0, streak: 0, outsLeft: 10 },
      // Actors
      pitcher: { windup: 0, followThrough: 0, mood: 'ready' },
      batter: { visible: true, swingProgress: 0, swung: false, isPower: false, number: '9' },
      catcher: { popTimer: 0 },
      fielders: FIELDER_HOMES.map((h, i) => ({
        ...h,
        homeX: h.fx,
        homeY: h.fy,
        vx: 0,
        vy: 0,
        phase: i * 1.1,
        diveTimer: 0,
        diveDir: 1,
        catchTimer: 0,
      })),
      runners: [],
      // Ball & Pitch state
      ball: { visible: false, fx: 0, fy: 60.5, fz: 5, vx: 0, vy: 0, vz: 0, trail: [], trailColor: '#fff' },
      pitch: {
        type: 'fastball',
        progress: 0,
        duration: 0.72,
        targetX: 0,
        curveSign: 1,
        isStrike: true,
        quality: 0.7,
        aiSwingAt: null,
      },
      selectedPitch: 'fastball',
      pitchMeter: { pos: 0.1, dir: 1, speed: 1.55 },
      // Active hit resolution
      batted: {
        active: false,
        bounces: 0,
        isHomeRun: false,
        isFoul: false,
        distanceFt: 0,
        fielded: false,
        throwTarget: null,
        throwProgress: 0,
        throwFrom: null,
        elapsed: 0,
        batterRunner: null,
        intendedBases: 1,
      },
      // Camera & juice
      camera: { x: WORLD_W / 2, y: WORLD_H / 2, zoom: 1, targetX: WORLD_W / 2, targetY: WORLD_H / 2, targetZoom: 1 },
      hitStop: 0,
      shake: 0,
      crowdCheerTimer: 0,
      phaseTimer: 0,
      particles: [],
      callouts: [],
      statusText: 'Ready!',
      batterCounter: 1,
    };
  }

  togglePowerSwing() {
    if (this.state.mode === 'title' || !this.state.isPlayerBatting) return;
    this.state.batter.isPower = !this.state.batter.isPower;
    this.sfx.playButtonClick();
    this._emitHud();
  }

  selectPitch(pitchId) {
    if (!PITCH_TYPES[pitchId]) return;
    this.state.selectedPitch = pitchId;
    this.sfx.playButtonClick();
    this._emitHud();
  }

  // Unified primary action (Click/Tap/Space)
  triggerPrimaryAction() {
    if (this.paused || this.state.mode === 'title') return;
    const st = this.state;

    if (st.isPlayerBatting) {
      if (st.phase === 'PITCH_FLIGHT' && !st.batter.swung) {
        this._performSwing();
      } else if (st.phase === 'READY' || st.phase === 'WINDUP') {
        // Early impatience click gently nudges if waiting
        if (st.phase === 'READY' && st.phaseTimer > 0.15) {
          st.phaseTimer = 0.05;
        }
      }
    } else {
      // Player is pitching
      if (st.phase === 'PITCH_SELECT') {
        this._startPitchMeter();
      } else if (st.phase === 'PITCH_METER') {
        this._lockPitchMeter();
      }
    }
  }

  _setupNextAtBat() {
    const st = this.state;
    st.balls = 0;
    st.strikes = 0;
    st.batterCounter = (st.batterCounter % 9) + 1;
    st.batter.number = String(st.batterCounter);
    this._resetForNextPitch();
  }

  _resetForNextPitch() {
    const st = this.state;
    st.batter.visible = true;
    st.batter.swingProgress = 0;
    st.batter.swung = false;
    st.pitcher.windup = 0;
    st.pitcher.followThrough = 0;
    st.pitcher.mood = 'ready';
    st.ball.visible = false;
    st.ball.trail = [];
    st.batted.active = false;

    // Reset fielders to home positions
    for (const f of st.fielders) {
      f.fx = f.homeX;
      f.fy = f.homeY;
      f.vx = 0;
      f.vy = 0;
      f.diveTimer = 0;
      f.catchTimer = 0;
    }

    // Rebuild standing base runners
    this._syncStandingRunners();

    // Reset camera
    st.camera.targetX = WORLD_W / 2;
    st.camera.targetY = WORLD_H / 2;
    st.camera.targetZoom = 1;

    if (st.isPlayerBatting) {
      st.phase = 'READY';
      st.phaseTimer = st.mode === 'derby' ? 0.65 : 0.85;
      st.statusText = st.mode === 'derby' ? 'Get set — next pitch coming!' : 'Watch the pitcher...';
    } else {
      st.phase = 'PITCH_SELECT';
      st.statusText = 'Pick a pitch (1–4) and hit THROW!';
    }
    this._emitHud();
  }

  _syncStandingRunners() {
    const st = this.state;
    st.runners = [];
    if (st.mode === 'derby') return;
    for (let i = 0; i < 3; i++) {
      if (st.bases[i]) {
        const coord = BASE_COORDS[i + 1];
        st.runners.push({
          id: i + 1,
          baseIndex: i + 1,
          targetBase: i + 1,
          fx: coord.fx,
          fy: coord.fy,
          moving: false,
          facing: 1,
          scored: false,
          out: false,
        });
      }
    }
  }

  _startAiWindup() {
    const st = this.state;
    const pool =
      st.mode === 'derby'
        ? ['fastball', 'fastball', 'changeup', 'curveball']
        : ['fastball', 'fastball', 'curveball', 'changeup', 'knuckle'];
    const chosenId = pool[Math.floor(Math.random() * pool.length)];
    const cfg = PITCH_TYPES[chosenId];

    st.pitch.type = chosenId;
    // In Derby, every pitch is a hittable strike; in Match, 82% strikes so casual players get lots of action
    const isStrike = st.mode === 'derby' ? true : Math.random() < 0.82;
    st.pitch.isStrike = isStrike;
    st.pitch.targetX = isStrike
      ? (Math.random() - 0.5) * 8
      : (Math.random() < 0.5 ? -1 : 1) * (15 + Math.random() * 6);
    st.pitch.curveSign = Math.random() < 0.5 ? -1 : 1;
    st.pitch.duration = cfg.flightTime * (st.mode === 'derby' ? 1.06 : 1);
    st.pitch.progress = 0;

    st.phase = 'WINDUP';
    st.phaseTimer = 0.58;
    st.statusText = `Incoming ${cfg.label}!`;
    this._emitHud();
  }

  _startPitchMeter() {
    const st = this.state;
    st.phase = 'PITCH_METER';
    st.pitchMeter.pos = 0.05;
    st.pitchMeter.dir = 1;
    st.pitchMeter.speed = st.selectedPitch === 'fastball' ? 1.85 : 1.5;
    st.statusText = 'Tap / Space inside the golden zone!';
    this._emitHud();
  }

  _lockPitchMeter() {
    const st = this.state;
    const dist = Math.abs(st.pitchMeter.pos - 0.5);
    const quality = Math.max(0, 1 - dist * 2.1); // 1.0 = dead center, ~0 = edge
    const cfg = PITCH_TYPES[st.selectedPitch];

    st.pitch.type = st.selectedPitch;
    st.pitch.quality = quality;
    st.pitch.isStrike = dist <= 0.34;
    st.pitch.targetX = st.pitch.isStrike
      ? (st.pitchMeter.pos - 0.5) * 14
      : Math.sign(st.pitchMeter.pos - 0.5) * 18;
    st.pitch.curveSign = st.pitchMeter.pos < 0.5 ? -1 : 1;
    st.pitch.duration = cfg.flightTime * (1.06 - quality * 0.14);
    st.pitch.progress = 0;

    // Decide AI batter swing behavior
    const swingChance = st.pitch.isStrike ? 0.82 - quality * 0.18 : 0.28 + quality * 0.12;
    if (Math.random() < swingChance) {
      // Better player pitch quality increases AI timing error -> more whiffs & weak popups!
      const spread = 0.09 + quality * 0.18;
      st.pitch.aiSwingAt = 1.0 + (Math.random() - 0.5) * 2 * spread;
    } else {
      st.pitch.aiSwingAt = null;
    }

    if (quality > 0.82) {
      this._addCallout('PAINTED!', 'Great Pitch!', 600, 340, '#ffca3a', false);
    }

    st.phase = 'WINDUP';
    st.phaseTimer = 0.45;
    st.statusText = `Throwing ${cfg.label}...`;
    this._emitHud();
  }

  _releasePitch() {
    const st = this.state;
    const cfg = PITCH_TYPES[st.pitch.type];
    st.phase = 'PITCH_FLIGHT';
    st.pitch.progress = 0;
    st.pitcher.windup = 0;
    st.pitcher.followThrough = 1;
    st.ball.visible = true;
    st.ball.fx = 0;
    st.ball.fy = 56;
    st.ball.fz = 5.5;
    st.ball.trail = [];
    st.ball.trailColor = cfg.color;
    this.sfx.playPitchWhoosh(st.pitch.type);
  }

  _performSwing() {
    const st = this.state;
    st.batter.swung = true;
    st.batter.swingProgress = 0.01;
    this.sfx.playSwingWhoosh(st.batter.isPower);

    const err = st.pitch.progress - 1.0; // negative = early, positive = late
    const absErr = Math.abs(err);
    const power = st.batter.isPower;

    // If ball was way outside the zone, slightly harder to square up
    const outsidePenalty = st.pitch.isStrike ? 0 : 0.045;
    const effErr = absErr + outsidePenalty;

    const perfectWin = power ? 0.042 : 0.056;
    const solidWin = power ? 0.105 : 0.132;
    const contactWin = power ? 0.175 : 0.21;

    if (effErr > contactWin) {
      // Whiff! Wait for ball to reach catcher mitt
      return;
    }

    // Contact made!
    this._launchBattedBall(err, effErr, perfectWin, solidWin, power);
  }

  _launchBattedBall(err, effErr, perfectWin, solidWin, power) {
    const st = this.state;
    const isPerfect = effErr <= perfectWin;
    const isSolid = !isPerfect && effErr <= solidWin;

    // Spray angle: early = pull left (-), late = push right (+)
    let sprayRad = err * 4.3 + (Math.random() - 0.5) * 0.14;
    const isFoul = Math.abs(sprayRad) > Math.PI / 4 + 0.04;

    if (!isFoul) {
      sprayRad = Math.max(-0.74, Math.min(0.74, sprayRad));
    }

    let speed; // feet per second horizontal + vertical combined feel
    let launchDeg;

    if (isFoul) {
      speed = 115 + Math.random() * 35;
      launchDeg = 32 + Math.random() * 25;
      this.sfx.playBatCrack('foul');
    } else if (isPerfect) {
      speed = (power ? 158 : 144) + Math.random() * 14;
      launchDeg = (power ? 31 : 27) + (Math.random() - 0.5) * 7;
      this.sfx.playBatCrack('perfect');
      st.hitStop = 0.07;
      st.shake = 0.75;
      this._spawnBurst(0, 0, 3.2, '#ffca3a', 18, true);
    } else if (isSolid) {
      speed = (power ? 128 : 118) + Math.random() * 20;
      launchDeg = 14 + Math.random() * 22;
      this.sfx.playBatCrack('solid');
      st.hitStop = 0.035;
      st.shake = 0.35;
      this._spawnBurst(0, 0, 3.2, '#ffffff', 10, false);
    } else {
      // Weak grounder or pop fly
      if (Math.random() < 0.52) {
        speed = 76 + Math.random() * 28;
        launchDeg = 3 + Math.random() * 8;
      } else {
        speed = 74 + Math.random() * 24;
        launchDeg = 48 + Math.random() * 16;
      }
      this.sfx.playBatCrack('foul');
    }

    // Scale AI hits slightly gentler so matches stay fun and competitive
    if (!st.isPlayerBatting && !isFoul) {
      speed *= 0.91;
    }

    const launchRad = (launchDeg * Math.PI) / 180;
    const vHoriz = speed * Math.cos(launchRad);
    const vz = speed * Math.sin(launchRad);
    const vx = Math.sin(sprayRad) * vHoriz;
    const vy = Math.cos(sprayRad) * vHoriz;

    st.ball.fx = 0;
    st.ball.fy = 2;
    st.ball.fz = 3.2;
    st.ball.vx = vx;
    st.ball.vy = vy;
    st.ball.vz = vz;
    st.ball.trail = [];
    st.ball.trailColor = isPerfect ? '#ffca3a' : isSolid ? '#ffffff' : '#ffe6a7';

    // Estimate flight distance for HR detection
    const gravity = 38; // snappy arcade gravity (ft/s^2)
    const airTime = (vz + Math.sqrt(vz * vz + 2 * gravity * 3.2)) / gravity;
    const estDist = Math.round(vHoriz * airTime);
    const fenceDist = fenceDistanceAtAngle(sprayRad);
    const isHomeRun = !isFoul && estDist > fenceDist + 8 && launchDeg >= 18;

    st.batted = {
      active: true,
      bounces: 0,
      isHomeRun,
      isFoul,
      distanceFt: Math.max(estDist, isHomeRun ? Math.round(fenceDist + 24 + Math.random() * 55) : estDist),
      fielded: false,
      throwTarget: null,
      throwProgress: 0,
      throwFrom: null,
      elapsed: 0,
      batterRunner: null,
      intendedBases: isHomeRun ? 4 : estDist > 265 ? 3 : estDist > 195 ? 2 : 1,
    };

    st.phase = 'BALL_IN_PLAY';

    if (isFoul) {
      this._addCallout('FOUL BALL!', '', 600, 320, '#ffca3a', false);
    } else {
      if (isPerfect && !isHomeRun) {
        this._addCallout('CRUSHED!', '', 600, 320, '#ffca3a', false);
      }
      // Send batter + existing runners running (in Match mode)
      if (st.mode === 'match') {
        st.batter.visible = false;
        const batterRunner = {
          id: 99,
          baseIndex: 0,
          targetBase: isHomeRun ? 4 : st.batted.intendedBases,
          fx: 0,
          fy: 0,
          moving: true,
          facing: 1,
          scored: false,
          out: false,
          isBatter: true,
        };
        st.batted.batterRunner = batterRunner;
        st.runners.push(batterRunner);

        // Advance existing runners
        for (const r of st.runners) {
          if (r.isBatter) continue;
          const adv = isHomeRun ? 4 : Math.min(4, r.baseIndex + Math.max(1, st.batted.intendedBases));
          r.targetBase = adv;
          r.moving = true;
        }
      }
    }
    this._emitHud();
  }

  update(dt) {
    const st = this.state;
    if (this.paused || st.mode === 'title') {
      // Gently update ambient particles/callouts even on title
      this._updateParticlesAndCallouts(dt);
      return;
    }

    if (st.hitStop > 0) {
      st.hitStop = Math.max(0, st.hitStop - dt);
      return;
    }

    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 2.8);
    if (st.crowdCheerTimer > 0) st.crowdCheerTimer = Math.max(0, st.crowdCheerTimer - dt);
    if (st.catcher.popTimer > 0) st.catcher.popTimer = Math.max(0, st.catcher.popTimer - dt);
    if (st.pitcher.followThrough > 0) st.pitcher.followThrough = Math.max(0, st.pitcher.followThrough - dt * 2.2);

    if (st.batter.swingProgress > 0 && st.batter.swingProgress < 1) {
      st.batter.swingProgress = Math.min(1, st.batter.swingProgress + dt * 4.4);
    }

    // Smooth camera follow
    st.camera.x += (st.camera.targetX - st.camera.x) * Math.min(1, dt * 4.5);
    st.camera.y += (st.camera.targetY - st.camera.y) * Math.min(1, dt * 4.5);
    st.camera.zoom += (st.camera.targetZoom - st.camera.zoom) * Math.min(1, dt * 4.5);

    this._updateParticlesAndCallouts(dt);

    switch (st.phase) {
      case 'READY':
        st.phaseTimer -= dt;
        if (st.phaseTimer <= 0) {
          this._startAiWindup();
        }
        break;

      case 'PITCH_METER':
        st.pitchMeter.pos += st.pitchMeter.dir * st.pitchMeter.speed * dt;
        if (st.pitchMeter.pos >= 1) {
          st.pitchMeter.pos = 1;
          st.pitchMeter.dir = -1;
        } else if (st.pitchMeter.pos <= 0) {
          st.pitchMeter.pos = 0;
          st.pitchMeter.dir = 1;
        }
        break;

      case 'WINDUP':
        st.phaseTimer -= dt;
        st.pitcher.windup = Math.min(1, 1 - st.phaseTimer / 0.52);
        if (st.phaseTimer <= 0) {
          this._releasePitch();
        }
        break;

      case 'PITCH_FLIGHT':
        this._updatePitchFlight(dt);
        break;

      case 'BALL_IN_PLAY':
        this._updateBallInPlay(dt);
        break;

      case 'PLAY_RESOLVE':
        this._updateRunners(dt);
        st.phaseTimer -= dt;
        if (st.phaseTimer <= 0) {
          this._finishPlayTransition();
        }
        break;

      case 'INNING_SWITCH':
        st.phaseTimer -= dt;
        if (st.phaseTimer <= 0) {
          this._setupNextAtBat();
        }
        break;

      default:
        break;
    }
  }

  _updatePitchFlight(dt) {
    const st = this.state;
    const cfg = PITCH_TYPES[st.pitch.type];
    st.pitch.progress += dt / st.pitch.duration;
    const t = st.pitch.progress;

    // Calculate cartoon trajectory from mound (0, 56, 5.5) -> home (targetX, 0, 2.8)
    const fy = 56 * (1 - t);
    const curveOffset = Math.sin(t * Math.PI) * cfg.curveX * st.pitch.curveSign;
    const wiggleOffset = cfg.wiggle ? Math.sin(t * Math.PI * 5) * cfg.wiggle * Math.sin(t * Math.PI) : 0;
    const fx = st.pitch.targetX * t + curveOffset + wiggleOffset;
    const fz = 5.5 * (1 - t) + 2.8 * t + Math.sin(t * Math.PI) * 1.9;

    st.ball.fx = fx;
    st.ball.fy = fy;
    st.ball.fz = fz;
    st.ball.trail.push({ fx, fy, fz });
    if (st.ball.trail.length > 12) st.ball.trail.shift();

    // AI batter swing check when player is pitching
    if (!st.isPlayerBatting && !st.batter.swung && st.pitch.aiSwingAt !== null && t >= st.pitch.aiSwingAt) {
      this._performSwing();
      if (st.phase !== 'PITCH_FLIGHT') return;
    }

    // Ball reaches catcher mitt
    if (t >= 1.18) {
      st.ball.visible = false;
      st.catcher.popTimer = 0.3;
      this.sfx.playMittPop();
      this._resolvePitchTakenOrMissed();
    }
  }

  _resolvePitchTakenOrMissed() {
    const st = this.state;

    if (st.mode === 'derby') {
      // In Derby, swinging and missing OR taking a pitch counts as an out!
      st.derby.outsLeft -= 1;
      st.derby.streak = 0;
      this.sfx.playOutCall();
      this._addCallout(
        st.batter.swung ? 'WHIFF!' : 'TAKEN!',
        `${st.derby.outsLeft} outs left`,
        600,
        340,
        '#ff595e',
        false
      );
      this._enterResolve(0.95);
      return;
    }

    if (st.batter.swung || st.pitch.isStrike) {
      st.strikes += 1;
      this.sfx.playStrikeCall();
      if (st.strikes >= 3) {
        st.outs += 1;
        if (!st.isPlayerBatting) st.stats.strikeouts += 1;
        this._addCallout('STRIKEOUT!', 'You’re out!', 600, 330, '#ff595e', true);
        st.statusText = 'Strike three — OUT!';
        this._enterResolve(1.25, true);
      } else {
        this._addCallout(
          st.batter.swung ? `STRIKE ${st.strikes}!` : `CALLED STRIKE ${st.strikes}`,
          '',
          600,
          340,
          '#ffca3a',
          false
        );
        st.statusText = `Count: ${st.balls}–${st.strikes}`;
        this._enterResolve(0.9, false);
      }
    } else {
      st.balls += 1;
      this.sfx.playBallCall();
      if (st.balls >= 4) {
        this._awardWalk();
      } else {
        this._addCallout(`BALL ${st.balls}`, '', 600, 340, '#47bd52', false);
        st.statusText = `Ball ${st.balls} — Count ${st.balls}–${st.strikes}`;
        this._enterResolve(0.85, false);
      }
    }
  }

  _awardWalk() {
    const st = this.state;
    this.sfx.playSafeChime();
    let runs = 0;
    // Force runners forward
    if (st.bases[0]) {
      if (st.bases[1]) {
        if (st.bases[2]) {
          runs += 1;
        }
        st.bases[2] = true;
      }
      st.bases[1] = true;
    }
    st.bases[0] = true;
    if (runs > 0) this._addRuns(runs);
    this._addCallout('BALL FOUR!', runs > 0 ? 'Walk-in Run!' : 'Take Your Base!', 600, 330, '#47bd52', false);
    st.statusText = 'Walk — runner takes first!';
    this._enterResolve(1.2, true);
  }

  _updateBallInPlay(dt) {
    const st = this.state;
    const b = st.ball;
    const hit = st.batted;
    hit.elapsed += dt;

    // Move runners while ball is in play
    this._updateRunners(dt);

    // Update fielders chasing ball
    for (const f of st.fielders) {
      if (f.diveTimer > 0) f.diveTimer = Math.max(0, f.diveTimer - dt);
      if (f.catchTimer > 0) f.catchTimer = Math.max(0, f.catchTimer - dt);
    }

    // If fielded and throwing to a base
    if (hit.fielded && hit.throwTarget) {
      hit.throwProgress += dt * 2.8;
      const t = Math.min(1, hit.throwProgress);
      const from = hit.throwFrom;
      const to = hit.throwTarget;
      b.fx = from.fx + (to.fx - from.fx) * t;
      b.fy = from.fy + (to.fy - from.fy) * t;
      b.fz = 5 + Math.sin(t * Math.PI) * 14;
      b.trail.push({ fx: b.fx, fy: b.fy, fz: b.fz });
      if (b.trail.length > 10) b.trail.shift();

      if (t >= 1) {
        this.sfx.playMittPop();
        this._resolveThrowArrival();
      }
      return;
    }

    // Ball physics
    const gravity = 38;
    b.fx += b.vx * dt;
    b.fy += b.vy * dt;
    b.vz -= gravity * dt;
    b.fz += b.vz * dt;

    b.trail.push({ fx: b.fx, fy: b.fy, fz: Math.max(0, b.fz) });
    if (b.trail.length > 18) b.trail.shift();

    // Dynamic camera pan toward outfield on deep hits
    const distNow = Math.hypot(b.fx, b.fy);
    st.camera.targetX = WORLD_W / 2 + Math.max(-120, Math.min(120, b.fx * 0.45));
    st.camera.targetY = WORLD_H / 2 - Math.min(80, Math.max(0, b.fy - 60) * 0.28);
    st.camera.targetZoom = 1 + Math.min(0.14, distNow / 2400);

    // Foul ball check
    if (hit.isFoul && (hit.elapsed > 1.05 || b.fz <= 0)) {
      this._resolveFoulBall();
      return;
    }

    // Check outfield fence crossing for Home Run!
    const sprayAngle = Math.atan2(b.fx, Math.max(1, b.fy));
    const fenceDist = fenceDistanceAtAngle(sprayAngle);
    if (!hit.isFoul && distNow >= fenceDist) {
      if (hit.isHomeRun || b.fz >= 11) {
        this._resolveHomeRun();
        return;
      } else {
        // Bounces off outfield wall!
        b.vx *= -0.4;
        b.vy *= -0.45;
        b.fx = Math.sin(sprayAngle) * (fenceDist - 4);
        b.fy = Math.cos(sprayAngle) * (fenceDist - 4);
        hit.bounces += 1;
      }
    }

    // Ground bounce
    if (b.fz <= 0) {
      b.fz = 0;
      hit.bounces += 1;
      if (Math.abs(b.vz) > 8) {
        b.vz = -b.vz * 0.46;
        b.vx *= 0.78;
        b.vy *= 0.78;
        this._spawnBurst(b.fx, b.fy, 1, '#e5a462', 6, false);
      } else {
        b.vz = 0;
        b.vx *= Math.pow(0.28, dt);
        b.vy *= Math.pow(0.28, dt);
      }
    }

    // Fielder AI pursuit (when fair and not a Home Run)
    if (!hit.isFoul && !hit.isHomeRun) {
      this._updateFielderPursuit(dt);
    }

    // Safety finish if a grounded ball slows to a crawl or takes too long
    if (st.phase === 'BALL_IN_PLAY' && hit.bounces > 0 && hit.elapsed > 3.8 && !hit.fielded) {
      this._resolveSafeHit(hit.intendedBases);
    }
  }

  _updateFielderPursuit(dt) {
    const st = this.state;
    const b = st.ball;
    const hit = st.batted;

    // Pick closest fielder to ball
    let closest = null;
    let bestDist = Infinity;
    for (const f of st.fielders) {
      const d = Math.hypot(f.fx - b.fx, f.fy - b.fy);
      if (d < bestDist) {
        bestDist = d;
        closest = f;
      }
    }
    if (!closest) return;

    const speed = 56; // ft/s cartoon hustle
    const dx = b.fx - closest.fx;
    const dy = b.fy - closest.fy;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      closest.vx = (dx / dist) * speed;
      closest.vy = (dy / dist) * speed;
      closest.fx += closest.vx * dt;
      closest.fy += closest.vy * dt;
    }

    // Check catch (fly out before bounce OR ground ball pickup)
    const reachRadius = hit.bounces === 0 ? 15 : 16;
    if (dist <= reachRadius && b.fz <= 9.5 && hit.elapsed > 0.28) {
      closest.catchTimer = 0.5;
      closest.vx = 0;
      closest.vy = 0;

      if (hit.bounces === 0) {
        // Caught on the fly!
        closest.diveTimer = dist > 8 ? 0.45 : 0;
        closest.diveDir = dx >= 0 ? 1 : -1;
        this.sfx.playMittPop();
        this._spawnBurst(closest.fx, closest.fy, 4, '#ffffff', 10, false);
        this._resolveFlyOut();
      } else {
        // Fielded on the ground — throw to 1st base (or if deep outfield, runners score/stay safe!)
        hit.fielded = true;
        this.sfx.playMittPop();
        this._spawnBurst(closest.fx, closest.fy, 2, '#e5a462', 8, false);

        if (st.mode === 'derby') {
          this._resolveDerbyNonHr(false);
          return;
        }

        const ballDist = Math.hypot(b.fx, b.fy);
        if (ballDist < 145) {
          // Infield throw to 1st base!
          hit.throwFrom = { fx: closest.fx, fy: closest.fy };
          hit.throwTarget = { ...BASE_COORDS[1] };
          hit.throwProgress = 0;
          b.trailColor = '#ffffff';
        } else {
          // Outfield hit — safe single / double / triple!
          this._resolveSafeHit(hit.intendedBases);
        }
      }
    }
  }

  _resolveThrowArrival() {
    const st = this.state;
    const br = st.batted.batterRunner;
    // Check if batter runner already reached 1st base
    const reachedFirst = br && br.baseIndex >= 1;
    if (reachedFirst) {
      this._resolveSafeHit(1);
    } else {
      // Thrown out at first!
      st.outs += 1;
      this.sfx.playOutCall();
      if (br) {
        br.out = true;
        br.moving = false;
      }

      if (st.outs >= 3) {
        // Third out by batter-runner before reaching 1st: suppress runs and stop advancing
        for (const r of st.runners) {
          r.moving = false;
        }
        st.bases = [null, null, null];
        this._addCallout('OUT AT 1ST!', 'Side retired!', 600, 320, '#ff595e', false);
        st.statusText = 'Thrown out at first base — side retired!';
      } else {
        const runs = this._finalizeSurvivingRunners();
        if (runs > 0) this._addRuns(runs);
        this._addCallout(
          'OUT AT 1ST!',
          runs > 0 ? `+${runs} ${runs === 1 ? 'RUN' : 'RUNS'} SCORED!` : 'Nice play!',
          600,
          320,
          '#ff595e',
          false
        );
        st.statusText =
          runs > 0
            ? `Thrown out at first — ${runs} run${runs > 1 ? 's' : ''} score!`
            : 'Thrown out at first base!';
      }

      this._enterResolve(1.2, true);
    }
  }

  _resolveFlyOut() {
    const st = this.state;
    st.ball.visible = false;

    if (st.mode === 'derby') {
      this._resolveDerbyNonHr(true);
      return;
    }

    st.outs += 1;
    this.sfx.playOutCall();
    this._addCallout('CAUGHT! OUT!', 'Great grab!', 600, 320, '#ff595e', true);
    st.statusText = 'Fly ball caught for an out!';
    // Runners return to original bases on fly out
    this._syncStandingRunners();
    this._enterResolve(1.25, true);
  }

  _resolveFoulBall() {
    const st = this.state;
    st.ball.visible = false;
    if (st.mode === 'derby') {
      st.derby.outsLeft -= 1;
      st.derby.streak = 0;
      this.sfx.playOutCall();
      this._addCallout('FOUL — OUT!', `${st.derby.outsLeft} outs left`, 600, 330, '#ff595e', false);
      this._enterResolve(1.0);
      return;
    }
    if (st.strikes < 2) {
      st.strikes += 1;
    }
    st.statusText = `Foul ball! Count: ${st.balls}–${st.strikes}`;
    this._enterResolve(0.85, false);
  }

  _resolveDerbyNonHr(caught) {
    const st = this.state;
    st.ball.visible = false;
    st.derby.outsLeft -= 1;
    st.derby.streak = 0;
    this.sfx.playOutCall();
    this._addCallout(
      caught ? 'CAUGHT — OUT!' : 'SHORT — OUT!',
      `${st.batted.distanceFt} ft • ${st.derby.outsLeft} outs left`,
      600,
      320,
      '#ff595e',
      false
    );
    st.statusText = `Not deep enough (${st.batted.distanceFt} ft)!`;
    this._enterResolve(1.15);
  }

  _resolveSafeHit(basesEarned) {
    const st = this.state;
    st.ball.visible = false;
    if (st.mode === 'derby') {
      this._resolveDerbyNonHr(false);
      return;
    }

    if (st.isPlayerBatting) st.stats.hits += 1;
    this.sfx.playSafeChime();
    this.sfx.playCrowdCheer(0.6);
    st.crowdCheerTimer = 1.6;

    const labels = { 1: 'SINGLE!', 2: 'DOUBLE!', 3: 'TRIPLE!' };
    const hitLabel = labels[basesEarned] || 'BASE HIT!';

    // Compute exact new bases & runs scored cleanly
    let runs = 0;
    const newBases = [null, null, null];
    for (let i = 2; i >= 0; i--) {
      if (st.bases[i]) {
        const dest = i + 1 + basesEarned;
        if (dest >= 4) runs += 1;
        else newBases[dest - 1] = true;
      }
    }
    if (basesEarned >= 4) runs += 1;
    else newBases[basesEarned - 1] = true;

    st.bases = newBases;
    if (runs > 0) this._addRuns(runs);

    this._addCallout(
      hitLabel,
      runs > 0 ? `+${runs} ${runs === 1 ? 'RUN' : 'RUNS'} SCORED!` : `${st.batted.distanceFt} ft`,
      600,
      315,
      '#47bd52',
      basesEarned >= 2
    );
    st.statusText = `${hitLabel} ${runs > 0 ? `${runs} run${runs > 1 ? 's' : ''} score!` : ''}`;
    this._enterResolve(1.45, true);
  }

  _resolveHomeRun() {
    const st = this.state;
    const distFt = st.batted.distanceFt;
    st.ball.visible = false;
    st.pitcher.mood = 'shocked';
    st.crowdCheerTimer = 3.2;
    st.shake = 0.85;
    this.sfx.playHomeRunFanfare();

    // Launch celebratory cartoon fireworks above bleachers!
    const fwColors = ['#ff595e', '#ffca3a', '#4ea8de', '#8ac926', '#ff924c'];
    for (let i = 0; i < 4; i++) {
      const fx = -160 + i * 105;
      const fy = 330 + (i % 2) * 20;
      const fz = 65 + (i % 2) * 25;
      this._spawnBurst(fx, fy, fz, fwColors[i % fwColors.length], 20, true);
    }

    if (st.isPlayerBatting) {
      if (distFt > st.stats.longestHr) st.stats.longestHr = distFt;
      if (distFt > this.records.longestHr) {
        this.records.longestHr = distFt;
        this._saveRecords();
      }
    }

    if (st.mode === 'derby') {
      st.derby.homeRuns += 1;
      st.derby.streak += 1;
      const mult = Math.min(5, st.derby.streak);
      const pts = Math.round(distFt * mult);
      st.derby.score += pts;
      st.stats.homeRuns += 1;

      const title = st.derby.streak >= 3 ? `ON FIRE! x${mult}` : 'HOME RUN!!';
      this._addCallout(title, `${distFt} FT • +${pts} PTS`, 600, 295, '#ffca3a', true);
      st.statusText = `BOOM! ${distFt} ft blast!`;
      this._enterResolve(1.85);
      return;
    }

    // Match mode Home Run!
    if (st.isPlayerBatting) {
      st.stats.hits += 1;
      st.stats.homeRuns += 1;
    }
    const runnersOn = st.bases.filter(Boolean).length;
    const runs = 1 + runnersOn;
    st.bases = [null, null, null];
    this._addRuns(runs);

    const hrTitle = runs === 4 ? 'GRAND SLAM!!' : runs > 1 ? `${runs}-RUN HOMER!!` : 'HOME RUN!!';
    this._addCallout(hrTitle, `${distFt} FEET!`, 600, 295, '#ffca3a', true);
    st.statusText = `${hrTitle} (${distFt} ft)`;
    this._enterResolve(2.1, true);
  }

  _addRuns(runs) {
    const st = this.state;
    if (st.isPlayerBatting) st.score.player += runs;
    else st.score.cpu += runs;
  }

  _finalizeSurvivingRunners() {
    const st = this.state;
    const newBases = [null, null, null];
    let runs = 0;
    for (const r of st.runners) {
      if (r.out) continue;
      const finalBase = r.scored ? 4 : Math.min(4, Math.max(r.baseIndex, r.targetBase));
      if (finalBase >= 4) {
        runs += 1;
      } else if (finalBase >= 1 && finalBase <= 3) {
        newBases[finalBase - 1] = true;
      }
    }
    st.bases = newBases;
    return runs;
  }

  _updateRunners(dt) {
    const st = this.state;
    const runSpeed = 46; // ft/s around basepaths
    for (const r of st.runners) {
      if (!r.moving || r.out || r.scored) continue;
      const nextIdx = Math.min(4, Math.floor(r.baseIndex) + 1);
      const dest = BASE_COORDS[nextIdx % 4];
      const dx = dest.fx - r.fx;
      const dy = dest.fy - r.fy;
      const dist = Math.hypot(dx, dy);
      r.facing = dx >= 0 ? 1 : -1;

      if (dist <= runSpeed * dt + 1) {
        r.fx = dest.fx;
        r.fy = dest.fy;
        r.baseIndex = nextIdx;
        if (r.baseIndex >= 4) {
          r.scored = true;
          r.moving = false;
          this._spawnBurst(0, 0, 2, '#ffca3a', 10, true);
        } else if (r.baseIndex >= r.targetBase) {
          r.moving = false;
        }
      } else {
        r.fx += (dx / dist) * runSpeed * dt;
        r.fy += (dy / dist) * runSpeed * dt;
      }
    }
  }

  _enterResolve(duration, nextBatter = false) {
    const st = this.state;
    st.phase = 'PLAY_RESOLVE';
    st.phaseTimer = duration;
    st._nextBatterAfterResolve = nextBatter;
    this._emitHud();
  }

  _finishPlayTransition() {
    const st = this.state;

    // Home Run Derby end check
    if (st.mode === 'derby') {
      if (st.derby.outsLeft <= 0) {
        this._finishGame();
        return;
      }
      this._setupNextAtBat();
      return;
    }

    // Match mode: check 3 outs -> switch half inning
    if (st.outs >= 3) {
      st.outs = 0;
      st.bases = [null, null, null];
      st.runners = [];

      if (st.half === 'top') {
        st.half = 'bottom';
        st.isPlayerBatting = false;
        this._addCallout('SIDE RETIRED!', 'Your turn to pitch!', 600, 320, '#4ea8de', true);
        st.statusText = `Bottom of Inning ${st.inning} — Time to pitch!`;
        st.phase = 'INNING_SWITCH';
        st.phaseTimer = 1.65;
        this._emitHud();
        return;
      } else {
        // End of full inning — check game over (allow extra innings if tied!)
        if (st.inning >= st.maxInnings && st.score.player !== st.score.cpu) {
          this._finishGame();
          return;
        }
        st.inning += 1;
        st.half = 'top';
        st.isPlayerBatting = true;
        const label = st.inning > st.maxInnings ? `EXTRA INNING ${st.inning}!` : `INNING ${st.inning}!`;
        this._addCallout(label, 'Sluggers up to bat!', 600, 320, '#ffca3a', true);
        st.statusText = `Top of Inning ${st.inning} — Sluggers batting!`;
        st.phase = 'INNING_SWITCH';
        st.phaseTimer = 1.65;
        this._emitHud();
        return;
      }
    }

    if (st._nextBatterAfterResolve) {
      this._setupNextAtBat();
    } else {
      this._resetForNextPitch();
    }
  }

  _finishGame() {
    const st = this.state;
    st.phase = 'GAME_OVER';
    if (st.mode === 'match' && st.score.player > st.score.cpu) {
      this.records.wins += 1;
      this.sfx.playHomeRunFanfare();
    } else if (st.mode === 'derby' && st.derby.score > this.records.bestDerby) {
      this.records.bestDerby = st.derby.score;
      this.sfx.playHomeRunFanfare();
    } else {
      this.sfx.playSafeChime();
    }
    this._saveRecords();
    this._emitHud();
    if (this.onGameOver) this.onGameOver(st, this.records);
  }

  _spawnBurst(fx, fy, fz, color, count, star = false) {
    const st = this.state;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 18 + Math.random() * 52;
      st.particles.push({
        fx,
        fy,
        fz,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.5,
        vz: 14 + Math.random() * 36,
        color,
        size: star ? 7 + Math.random() * 5 : 4 + Math.random() * 4,
        star,
        outline: true,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
      });
    }
  }

  _addCallout(text, sub, x, y, color, big = false) {
    this.state.callouts.push({
      text,
      sub,
      x,
      y,
      color,
      bg: '#fff9ea',
      big,
      rot: (Math.random() - 0.5) * 0.08,
      life: big ? 1.55 : 1.1,
      maxLife: big ? 1.55 : 1.1,
    });
  }

  _updateParticlesAndCallouts(dt) {
    const st = this.state;
    for (let i = st.particles.length - 1; i >= 0; i--) {
      const p = st.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        st.particles.splice(i, 1);
        continue;
      }
      p.fx += p.vx * dt;
      p.fy += p.vy * dt;
      p.vz -= 42 * dt;
      p.fz = Math.max(0, p.fz + p.vz * dt);
    }

    for (let i = st.callouts.length - 1; i >= 0; i--) {
      st.callouts[i].life -= dt;
      if (st.callouts[i].life <= 0) {
        st.callouts.splice(i, 1);
      }
    }
  }

  _emitHud() {
    if (this.onHudUpdate) this.onHudUpdate(this.state, this.records);
  }
}
