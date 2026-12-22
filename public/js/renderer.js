// Cartoon Ballpark 2.5D Canvas Renderer for Sandlot Sluggers

export const WORLD_W = 1200;
export const WORLD_H = 760;

// Shared perspective projection from field feet (fx, fy, fz) -> logical canvas (x, y, scale)
export function fieldToScreen(fx, fy, fz = 0) {
  const clampedY = Math.max(-28, fy);
  const denom = 1 + clampedY / 285;
  const x = 600 + (fx * 3.15) / denom;
  const y = 612 - (fy * 2.75) / denom - (fz * 2.55) / denom;
  const scale = 1 / denom;
  return { x, y, scale };
}

// Outfield fence distance in feet by spray angle (radians, 0 = dead center, ±PI/4 = foul poles)
export function fenceDistanceAtAngle(angleRad) {
  const clamped = Math.min(Math.PI / 4, Math.abs(angleRad));
  const t = clamped / (Math.PI / 4); // 0 center -> 1 foul pole
  return 355 - 45 * t * t;
}

const INK = '#1e1b18';

export class CartoonRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.time = 0;

    // Pre-generate cartoon crowd members in bleachers
    this.crowd = [];
    const shirtColors = ['#ff595e', '#ffca3a', '#4ea8de', '#8ac926', '#ff924c', '#c77dff', '#ffffff'];
    const skinColors = ['#ffd5b5', '#f3b78b', '#d99164', '#8d5524', '#ffe0c8'];
    for (let row = 0; row < 3; row++) {
      const count = 42 - row * 2;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count;
        const angle = -0.84 + u * 1.68;
        const dist = fenceDistanceAtAngle(angle) + 22 + row * 15;
        this.crowd.push({
          fx: Math.sin(angle) * dist,
          fy: Math.cos(angle) * dist,
          fz: 18 + row * 10,
          shirt: shirtColors[(i * 7 + row * 3) % shirtColors.length],
          skin: skinColors[(i * 5 + row * 2) % skinColors.length],
          phase: (i * 0.73 + row * 1.4) % (Math.PI * 2),
        });
      }
    }

    // Fluffy drifting clouds
    this.clouds = [
      { x: 140, y: 74, s: 1.05, speed: 7.5 },
      { x: 430, y: 52, s: 0.82, speed: 5.2 },
      { x: 780, y: 66, s: 1.15, speed: 6.4 },
      { x: 1060, y: 88, s: 0.9, speed: 8.1 },
    ];

    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
  }

  render(state, dt) {
    this.time += dt;
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > WORLD_W + 220) c.x = -220;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Compute world-to-viewport transform (fit full playfield while letting sky/grass bleed edge-to-edge)
    const baseScale = Math.min(this.viewW / WORLD_W, this.viewH / WORLD_H);
    const camZoom = state.camera.zoom || 1;
    const totalScale = baseScale * camZoom;

    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 14 : 0;

    // Background full-bleed sky + grass fill so no black letterboxing ever appears
    const horizonScreenY =
      this.viewH / 2 + (175 - state.camera.y) * totalScale;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(120, horizonScreenY));
    skyGrad.addColorStop(0, '#4bb8f0');
    skyGrad.addColorStop(0.65, '#8ee0ff');
    skyGrad.addColorStop(1, '#fff3c4');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.fillStyle = '#38a846';
    ctx.fillRect(0, Math.max(0, horizonScreenY - 12), this.viewW, this.viewH);

    // Apply world camera transform
    ctx.translate(this.viewW / 2 + shakeX, this.viewH / 2 + shakeY);
    ctx.scale(totalScale, totalScale);
    ctx.translate(-state.camera.x, -state.camera.y);

    this._drawSkyAndScenery(ctx, state);
    this._drawBleachersAndCrowd(ctx, state);
    this._drawOutfieldFence(ctx);
    this._drawFieldTurfAndDiamond(ctx);

    // Depth-sorted entities: fielders, runners, pitcher, batter, catcher
    this._drawAllCharacters(ctx, state);

    // Ball + shadow + trail
    if (state.ball && state.ball.visible) {
      this._drawBall(ctx, state.ball);
    }

    // Batting timing ring or Pitching meter in world/HUD overlay space
    if (state.phase === 'PITCH_FLIGHT' && state.isPlayerBatting) {
      this._drawTimingReticle(ctx, state);
    }

    // Particles & fireworks
    this._drawParticles(ctx, state.particles);

    // Comic starburst callouts
    this._drawCallouts(ctx, state.callouts);

    ctx.restore();

    // Screen-space pitching meter so it's always razor-sharp and readable
    if (state.phase === 'PITCH_METER' && !state.isPlayerBatting) {
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      this._drawPitchMeter(ctx, state);
      ctx.restore();
    }
  }

  _drawSkyAndScenery(ctx, state) {
    // Sunny cartoon sun with rotating rays
    const sunX = 1045;
    const sunY = 72;
    ctx.save();
    ctx.translate(sunX, sunY);
    ctx.rotate(this.time * 0.18);
    ctx.fillStyle = 'rgba(255, 224, 102, 0.35)';
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10);
      ctx.beginPath();
      ctx.moveTo(-10, -44);
      ctx.lineTo(0, -68);
      ctx.lineTo(10, -44);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(sunX, sunY, 36, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe066';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Drifting cartoon clouds
    for (const c of this.clouds) {
      this._drawCloud(ctx, c.x, c.y, c.s);
    }

    // Rolling neighborhood hills & stylized trees in distance
    ctx.beginPath();
    ctx.moveTo(-400, 230);
    ctx.quadraticCurveTo(180, 128, 560, 165);
    ctx.quadraticCurveTo(930, 118, 1600, 230);
    ctx.lineTo(1600, 320);
    ctx.lineTo(-400, 320);
    ctx.closePath();
    ctx.fillStyle = '#68c962';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Stadium light towers left & right
    this._drawLightTower(ctx, 210, 185);
    this._drawLightTower(ctx, 990, 185);

    // Classic green centerfield scoreboard behind bleachers
    ctx.save();
    ctx.fillStyle = '#1f5b3a';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    this._roundRect(ctx, 515, 62, 170, 62, 10);
    ctx.fill();
    ctx.stroke();

    // Little pennant flags atop scoreboard
    const flagColors = ['#ff595e', '#ffca3a', '#4ea8de', '#ff595e'];
    for (let i = 0; i < 4; i++) {
      const fx = 532 + i * 44;
      const wave = Math.sin(this.time * 5 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(fx, 62);
      ctx.lineTo(fx, 42);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(fx, 43);
      ctx.lineTo(fx + 22, 48 + wave);
      ctx.lineTo(fx, 55);
      ctx.closePath();
      ctx.fillStyle = flagColors[i];
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#ffe999';
    ctx.font = '700 16px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SANDLOT PARK', 600, 86);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px Fredoka, sans-serif';
    const subText =
      state.mode === 'derby'
        ? `DERBY • ${state.derby.homeRuns} HR`
        : `INN ${state.inning} • ${state.score.player} - ${state.score.cpu}`;
    ctx.fillText(subText, 600, 108);
    ctx.restore();
  }

  _drawCloud(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(-28, 6, 18, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(-6, -8, 24, Math.PI, Math.PI * 1.9);
    ctx.arc(22, -2, 20, Math.PI * 1.1, Math.PI * 2.05);
    ctx.arc(34, 9, 14, Math.PI * 1.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawLightTower(ctx, x, y) {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#d7dfe8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x - 3, y - 92);
    ctx.lineTo(x + 3, y - 92);
    ctx.lineTo(x + 6, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#475569';
    this._roundRect(ctx, x - 26, y - 116, 52, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff9c4';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.beginPath();
        ctx.arc(x - 16 + c * 11, y - 108 + r * 11, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawBleachersAndCrowd(ctx, state) {
    // Curved wooden bleacher deck behind fence
    ctx.save();
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = -0.88 + (i / steps) * 1.76;
      const d = fenceDistanceAtAngle(a) + 56;
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 48);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = -0.88 + (i / steps) * 1.76;
      const d = fenceDistanceAtAngle(a) + 6;
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 10);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = '#c58042';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Cheering cartoon crowd
    const cheerBoost = state.crowdCheerTimer > 0 ? 1 : 0;
    for (const fan of this.crowd) {
      const p = fieldToScreen(fan.fx, fan.fy, fan.fz);
      const bob =
        cheerBoost > 0
          ? Math.abs(Math.sin(this.time * 14 + fan.phase)) * 8
          : Math.sin(this.time * 2.4 + fan.phase) * 1.4;
      const r = 9.2 * p.scale;

      // Body
      ctx.fillStyle = fan.shirt;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y + r * 1.15 - bob, r * 1.05, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head
      ctx.fillStyle = fan.skin;
      ctx.beginPath();
      ctx.arc(p.x, p.y - bob, r * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawOutfieldFence(ctx) {
    ctx.save();
    const steps = 36;
    const topPts = [];
    const botPts = [];

    for (let i = 0; i <= steps; i++) {
      const a = -0.82 + (i / steps) * 1.64;
      const d = fenceDistanceAtAngle(a);
      const fx = Math.sin(a) * d;
      const fy = Math.cos(a) * d;
      topPts.push(fieldToScreen(fx, fy, 15));
      botPts.push(fieldToScreen(fx, fy, 0));
    }

    // Fence wall face
    ctx.beginPath();
    topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    for (let i = steps; i >= 0; i--) {
      ctx.lineTo(botPts[i].x, botPts[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = '#257042';
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Yellow home run rail along top of fence
    ctx.beginPath();
    topPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = '#ffca3a';
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Distance markers & playful signs
    const markers = [
      { angle: -0.62, text: '310', bg: '#e94b3c' },
      { angle: -0.26, text: 'SUNNY SODA', bg: '#ffca3a', dark: true },
      { angle: 0, text: '355 FT', bg: '#1e1b18' },
      { angle: 0.27, text: 'CRUNCH PEANUTS', bg: '#4ea8de' },
      { angle: 0.62, text: '310', bg: '#e94b3c' },
    ];
    for (const m of markers) {
      const d = fenceDistanceAtAngle(m.angle);
      const p = fieldToScreen(Math.sin(m.angle) * d, Math.cos(m.angle) * d, 7.5);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = m.bg;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      const w = m.text.length > 6 ? 78 : 42;
      this._roundRect(ctx, -w / 2, -8, w, 15, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = m.dark ? INK : '#fff';
      ctx.font = '700 8.5px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.text, 0, 0);
      ctx.restore();
    }

    // Tall yellow foul poles
    for (const sign of [-1, 1]) {
      const a = sign * (Math.PI / 4);
      const d = fenceDistanceAtAngle(a);
      const base = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 0);
      const top = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 56);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.lineWidth = 7;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffca3a';
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawFieldTurfAndDiamond(ctx) {
    ctx.save();

    // Base outfield grass polygon clipped inside fence
    const steps = 36;
    ctx.beginPath();
    ctx.moveTo(-360, 820);
    for (let i = 0; i <= steps; i++) {
      const a = -0.82 + (i / steps) * 1.64;
      const d = fenceDistanceAtAngle(a);
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.lineTo(1560, 820);
    ctx.closePath();
    ctx.fillStyle = '#47bd52';
    ctx.fill();

    // Alternating mowed grass bands clipped to field
    ctx.save();
    ctx.clip();
    for (let r = 0; r < 14; r++) {
      if (r % 2 === 0) continue;
      const y0 = r * 28;
      const y1 = y0 + 28;
      const pL0 = fieldToScreen(-290, y0, 0);
      const pR0 = fieldToScreen(290, y0, 0);
      const pR1 = fieldToScreen(290, y1, 0);
      const pL1 = fieldToScreen(-290, y1, 0);
      ctx.beginPath();
      ctx.moveTo(pL0.x, pL0.y);
      ctx.lineTo(pR0.x, pR0.y);
      ctx.lineTo(pR1.x, pR1.y);
      ctx.lineTo(pL1.x, pL1.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
    }

    // Warning track dirt strip along fence
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = -0.82 + (i / steps) * 1.64;
      const d = fenceDistanceAtAngle(a);
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = -0.82 + (i / steps) * 1.64;
      const d = fenceDistanceAtAngle(a) - 18;
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = '#d89b5d';
    ctx.fill();
    ctx.restore();

    // Infield Dirt Arc
    ctx.beginPath();
    const homeDirt = fieldToScreen(0, -16, 0);
    ctx.moveTo(homeDirt.x, homeDirt.y);
    for (let i = 0; i <= 26; i++) {
      const a = -0.9 + (i / 26) * 1.8;
      const d = 152;
      const p = fieldToScreen(Math.sin(a) * d, Math.cos(a) * d, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = '#e5a462';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#b9783a';
    ctx.stroke();

    // Inner Grass Diamond
    const bH = fieldToScreen(0, 14, 0);
    const b1 = fieldToScreen(52, 63.6, 0);
    const b2 = fieldToScreen(0, 114, 0);
    const b3 = fieldToScreen(-52, 63.6, 0);
    ctx.beginPath();
    ctx.moveTo(bH.x, bH.y);
    ctx.lineTo(b1.x, b1.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(b3.x, b3.y);
    ctx.closePath();
    ctx.fillStyle = '#47bd52';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#33993d';
    ctx.stroke();

    // Chalk Foul Lines
    const homePt = fieldToScreen(0, 0, 0);
    const lfPole = fieldToScreen(-Math.sin(Math.PI / 4) * 310, Math.cos(Math.PI / 4) * 310, 0);
    const rfPole = fieldToScreen(Math.sin(Math.PI / 4) * 310, Math.cos(Math.PI / 4) * 310, 0);
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lfPole.x, lfPole.y);
    ctx.lineTo(homePt.x, homePt.y);
    ctx.lineTo(rfPole.x, rfPole.y);
    ctx.stroke();

    // Pitcher's Mound
    const mound = fieldToScreen(0, 60.5, 0);
    ctx.beginPath();
    ctx.ellipse(mound.x, mound.y, 26, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#d7924f';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#a8692f';
    ctx.stroke();

    // Pitching rubber
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.fillRect(mound.x - 10, mound.y - 2, 20, 4);
    ctx.strokeRect(mound.x - 10, mound.y - 2, 20, 4);

    // Batter's boxes
    ctx.strokeStyle = 'rgba(255, 253, 245, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(homePt.x - 54, homePt.y - 18, 30, 38);
    ctx.strokeRect(homePt.x + 24, homePt.y - 18, 30, 38);

    // Home Plate pentagon
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(homePt.x - 12, homePt.y - 6);
    ctx.lineTo(homePt.x + 12, homePt.y - 6);
    ctx.lineTo(homePt.x + 12, homePt.y + 3);
    ctx.lineTo(homePt.x, homePt.y + 11);
    ctx.lineTo(homePt.x - 12, homePt.y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bases (1st, 2nd, 3rd)
    const baseCoords = [
      { fx: 63.6, fy: 63.6 },
      { fx: 0, fy: 127.3 },
      { fx: -63.6, fy: 63.6 },
    ];
    for (const bc of baseCoords) {
      const p = fieldToScreen(bc.fx, bc.fy, 0);
      const sz = 11 * p.scale;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - sz * 0.65);
      ctx.lineTo(p.x + sz, p.y);
      ctx.lineTo(p.x, p.y + sz * 0.65);
      ctx.lineTo(p.x - sz, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawAllCharacters(ctx, state) {
    const drawList = [];

    const offenseColors = state.isPlayerBatting
      ? { jersey: '#e94b3c', cap: '#c92a2a', trim: '#ffca3a', pants: '#fff9ea' }
      : { jersey: '#2f80ed', cap: '#1c5db6', trim: '#8ee0ff', pants: '#fff9ea' };
    const defenseColors = state.isPlayerBatting
      ? { jersey: '#2f80ed', cap: '#1c5db6', trim: '#8ee0ff', pants: '#fff9ea' }
      : { jersey: '#e94b3c', cap: '#c92a2a', trim: '#ffca3a', pants: '#fff9ea' };

    // Fielders
    for (const f of state.fielders) {
      drawList.push({
        fy: f.fy,
        draw: () => this._drawFielder(ctx, f, defenseColors),
      });
    }

    // Active base runners (static on base or running)
    for (const r of state.runners) {
      drawList.push({
        fy: r.fy,
        draw: () => this._drawRunner(ctx, r, offenseColors),
      });
    }

    // Pitcher
    drawList.push({
      fy: 60.5,
      draw: () => this._drawPitcher(ctx, state.pitcher, defenseColors),
    });

    // Batter (when at plate)
    if (state.batter.visible) {
      drawList.push({
        fy: -2,
        draw: () => this._drawBatter(ctx, state.batter, offenseColors),
      });
    }

    // Catcher
    drawList.push({
      fy: -14,
      draw: () => this._drawCatcher(ctx, state.catcher, defenseColors),
    });

    // Sort far-to-near (largest fy drawn first)
    drawList.sort((a, b) => b.fy - a.fy);
    for (const item of drawList) {
      item.draw();
    }
  }

  _drawFielder(ctx, f, colors) {
    const p = fieldToScreen(f.fx, f.fy, 0);
    const s = p.scale * 1.05;
    const isMoving = Math.hypot(f.vx || 0, f.vy || 0) > 4;
    const bounce = isMoving ? Math.abs(Math.sin(this.time * 16 + f.phase)) * 6 : Math.sin(this.time * 3 + f.phase) * 1.4;
    const diveTilt = f.diveTimer > 0 ? (f.diveDir || 1) * 0.55 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s, s);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bounce);
    ctx.rotate(diveTilt);

    // Legs
    const legSwing = isMoving ? Math.sin(this.time * 16 + f.phase) * 6 : 0;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, -14);
    ctx.lineTo(-6 + legSwing, 0);
    ctx.moveTo(5, -14);
    ctx.lineTo(6 - legSwing, 0);
    ctx.stroke();

    // Torso (jersey)
    ctx.fillStyle = colors.jersey;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    this._roundRect(ctx, -11, -34, 22, 22, 8);
    ctx.fill();
    ctx.stroke();

    // Mitt on left hand
    const mittRaise = f.catchTimer > 0 ? -12 : 0;
    ctx.fillStyle = '#9b5a27';
    ctx.beginPath();
    ctx.arc(-15, -24 + mittRaise, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = f.skin;
    ctx.beginPath();
    ctx.arc(0, -44, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-3.5, -44, 1.8, 0, Math.PI * 2);
    ctx.arc(3.5, -44, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Cap
    ctx.fillStyle = colors.cap;
    ctx.beginPath();
    ctx.arc(0, -47, 12, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(2, -47, 13, 3.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = colors.cap;
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawRunner(ctx, r, colors) {
    const p = fieldToScreen(r.fx, r.fy, 0);
    const s = p.scale * 1.08;
    const isMoving = r.moving;
    const stride = isMoving ? Math.sin(this.time * 20 + r.id) : 0;
    const bounce = isMoving ? Math.abs(stride) * 7 : Math.sin(this.time * 3.5 + r.id) * 1.5;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s, s);

    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -bounce);
    if (isMoving) ctx.rotate((r.facing || 1) * 0.14);

    // Legs pumping
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(-4 + stride * 9, 0);
    ctx.moveTo(4, -14);
    ctx.lineTo(4 - stride * 9, 0);
    ctx.stroke();

    // Jersey
    ctx.fillStyle = colors.jersey;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    this._roundRect(ctx, -11, -34, 22, 22, 8);
    ctx.fill();
    ctx.stroke();

    // Gold stripe
    ctx.fillStyle = colors.trim;
    ctx.fillRect(-9, -24, 18, 4);

    // Head
    ctx.fillStyle = '#ffd5b5';
    ctx.beginPath();
    ctx.arc(0, -45, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Batting helmet
    ctx.fillStyle = colors.cap;
    ctx.beginPath();
    ctx.arc(0, -47, 12.5, Math.PI * 0.92, Math.PI * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawPitcher(ctx, pitcher, colors) {
    const p = fieldToScreen(0, 60.5, 0);
    const s = p.scale * 1.32;
    const wind = pitcher.windup || 0; // 0..1
    const follow = pitcher.followThrough || 0; // 0..1

    const squashX = 1 + Math.sin(wind * Math.PI) * 0.08 - follow * 0.06;
    const squashY = 1 - Math.sin(wind * Math.PI) * 0.06 + follow * 0.06;
    const idleBob = wind === 0 && follow === 0 ? Math.sin(this.time * 3.2) * 1.5 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s * squashX, s * squashY);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 18, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -idleBob);

    // Leg kick during windup
    const kickY = Math.sin(wind * Math.PI) * 14;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -15);
    ctx.lineTo(-8, 0);
    ctx.moveTo(6, -15);
    ctx.lineTo(10, -kickY);
    ctx.stroke();

    // Torso
    ctx.fillStyle = colors.jersey;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    this._roundRect(ctx, -13, -38, 26, 25, 9);
    ctx.fill();
    ctx.stroke();

    // Pitching arm animation
    const armAngle = -0.3 - wind * 2.2 + follow * 2.1;
    ctx.save();
    ctx.translate(12, -32);
    ctx.rotate(armAngle);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, 4);
    ctx.stroke();
    // Baseball held in hand during windup
    if (wind > 0.05 && follow === 0) {
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(16, 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Glove hand
    ctx.fillStyle = '#9b5a27';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-15, -24, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = '#f8c9a4';
    ctx.beginPath();
    ctx.arc(0, -49, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Expressive eyes + brow
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-4.5, -49, 2.2, 0, Math.PI * 2);
    ctx.arc(4.5, -49, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Sweat drop if just gave up a homer
    if (pitcher.mood === 'shocked') {
      ctx.fillStyle = '#5ec2f2';
      ctx.beginPath();
      ctx.arc(15, -54, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Cap
    ctx.fillStyle = colors.cap;
    ctx.beginPath();
    ctx.arc(0, -53, 13.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -53, 15, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawBatter(ctx, batter, colors) {
    const p = fieldToScreen(-15.5, -2, 0);
    const s = 1.48;
    const swing = batter.swingProgress || 0; // 0 = ready, 0..1 = swinging
    const breath = swing === 0 ? Math.sin(this.time * 4.2) * 2.2 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s, s);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 24, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swing swoosh arc when mid-swing
    if (swing > 0.12 && swing < 0.85) {
      ctx.save();
      ctx.strokeStyle = batter.isPower ? 'rgba(255, 196, 36, 0.75)' : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = batter.isPower ? 14 : 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(14, -38, 44, -1.7, -1.7 + swing * 2.7);
      ctx.stroke();
      ctx.restore();
    }

    ctx.translate(0, -breath);

    // Legs & cleats
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, -18);
    ctx.lineTo(-11, 0);
    ctx.moveTo(7, -18);
    ctx.lineTo(12, 0);
    ctx.stroke();

    // Torso (turns smoothly with swing)
    const bodyTwist = swing > 0 ? Math.sin(Math.min(1, swing * 1.6) * Math.PI * 0.5) * 0.22 : -0.06;
    ctx.rotate(bodyTwist);

    ctx.fillStyle = colors.jersey;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    this._roundRect(ctx, -15, -48, 30, 32, 11);
    ctx.fill();
    ctx.stroke();

    // Jersey number on back
    ctx.fillStyle = colors.trim;
    ctx.font = '700 13px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(batter.number || '9', 0, -28);

    // Head & batting helmet
    ctx.fillStyle = '#ffd5b5';
    ctx.beginPath();
    ctx.arc(0, -61, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = colors.cap;
    ctx.beginPath();
    ctx.arc(0, -64, 15, Math.PI * 0.88, Math.PI * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Helmet bill facing pitcher/plate
    ctx.beginPath();
    ctx.ellipse(11, -63, 9, 3.6, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cartoon Wooden Bat!
    ctx.save();
    ctx.translate(10, -40);
    // Ready angle: cocked back over shoulder (-2.25 rad); swings forward across plate (+0.85 rad)
    let batAngle = -2.25 + Math.sin(this.time * 4.2) * 0.06;
    if (batter.isPower && swing === 0) batAngle -= 0.22;
    if (swing > 0) {
      const eased = 1 - Math.pow(1 - Math.min(1, swing * 1.45), 3);
      batAngle = -2.3 + eased * 3.35;
    }
    ctx.rotate(batAngle);

    // Bat barrel gradient
    const batGrad = ctx.createLinearGradient(0, -6, 56, 6);
    batGrad.addColorStop(0, '#c77d38');
    batGrad.addColorStop(0.6, '#f4c27f');
    batGrad.addColorStop(1, batter.isPower ? '#ffca3a' : '#e5a45b');

    ctx.fillStyle = batGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -2.5);
    ctx.lineTo(48, -6.5);
    ctx.quadraticCurveTo(56, 0, 48, 6.5);
    ctx.lineTo(0, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hands gripping bat handle
    ctx.fillStyle = '#ffd5b5';
    ctx.beginPath();
    ctx.arc(4, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawCatcher(ctx, catcher, colors) {
    const p = fieldToScreen(0, -14, 0);
    const s = 1.35;
    const pop = catcher.popTimer > 0 ? Math.sin(catcher.popTimer * Math.PI * 6) * 4 : 0;

    ctx.save();
    ctx.translate(p.x, p.y + 8);
    ctx.scale(s, s);

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 22, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crouched chest protector
    ctx.fillStyle = colors.cap;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    this._roundRect(ctx, -16, -32, 32, 26, 10);
    ctx.fill();
    ctx.stroke();

    // Mitt
    ctx.fillStyle = '#8b4c20';
    ctx.beginPath();
    ctx.arc(-14, -24 - pop, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Catcher helmet
    ctx.fillStyle = colors.jersey;
    ctx.beginPath();
    ctx.arc(0, -44, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawBall(ctx, ball) {
    const ground = fieldToScreen(ball.fx, ball.fy, 0);
    const pos = fieldToScreen(ball.fx, ball.fy, ball.fz);

    // Shadow on field
    const shadowAlpha = Math.max(0.08, 0.34 - ball.fz * 0.004);
    const shadowR = Math.max(3, (7.5 - ball.fz * 0.04) * ground.scale);
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, shadowR * 1.25, shadowR * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Motion Trail
    if (ball.trail && ball.trail.length > 1) {
      for (let i = 1; i < ball.trail.length; i++) {
        const prev = fieldToScreen(ball.trail[i - 1].fx, ball.trail[i - 1].fy, ball.trail[i - 1].fz);
        const cur = fieldToScreen(ball.trail[i].fx, ball.trail[i].fy, ball.trail[i].fz);
        const ratio = i / ball.trail.length;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(cur.x, cur.y);
        ctx.strokeStyle = ball.trailColor || 'rgba(255,255,255,0.6)';
        ctx.globalAlpha = ratio * 0.65;
        ctx.lineWidth = Math.max(2, ratio * 11 * cur.scale);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Cartoon Baseball with red stitching
    const r = Math.max(4.5, 8.2 * pos.scale);
    ctx.translate(pos.x, pos.y);
    ctx.rotate(this.time * 16);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, 2.3 * pos.scale);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red seams
    ctx.strokeStyle = '#e94b3c';
    ctx.lineWidth = Math.max(1.1, 1.7 * pos.scale);
    ctx.beginPath();
    ctx.arc(-r * 0.55, 0, r * 0.68, -0.7, 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.55, 0, r * 0.68, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();

    ctx.restore();
  }

  _drawTimingReticle(ctx, state) {
    const p = fieldToScreen(state.pitch.targetX, 0, 2.8);
    const prog = state.pitch.progress; // 0 -> 1.18
    const sweetR = state.batter.isPower ? 18 : 23;
    const outerR = Math.max(10, sweetR + (1 - prog) * 68);
    const distToSweet = Math.abs(1 - prog);
    const isSweet = distToSweet <= (state.batter.isPower ? 0.08 : 0.11);

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle strike zone box
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(-32, -26, 64, 52);
    ctx.setLineDash([]);

    // Sweet-spot target circle
    ctx.beginPath();
    ctx.arc(0, 0, sweetR, 0, Math.PI * 2);
    ctx.fillStyle = isSweet ? 'rgba(255, 202, 58, 0.36)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = isSweet ? '#ffca3a' : '#ffffff';
    ctx.stroke();

    // Shrinking approach ring
    if (prog < 1.12) {
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.lineWidth = isSweet ? 5 : 3.5;
      ctx.strokeStyle = isSweet ? '#ff595e' : '#ffca3a';
      ctx.stroke();
    }

    ctx.restore();
  }

  _getPitchMeterY(meterH, frameLeft, frameRight) {
    const frameAboveY = 34;
    const frameBelowY = meterH + 12;
    const margin = 16;
    let y = this.viewH - 165;

    if (typeof document !== 'undefined') {
      const hudBottom = document.getElementById('hud-bottom');
      const activeControls =
        hudBottom && !hudBottom.classList.contains('hidden')
          ? hudBottom.querySelector('.control-group:not(.hidden)') || hudBottom
          : null;
      const obstacles = [activeControls, document.getElementById('status-pill')];

      let lowestAllowedFrameBottom = this.viewH - margin;
      for (const el of obstacles) {
        if (!el || el.classList.contains('hidden')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const overlapsX = rect.right > frameLeft - 8 && rect.left < frameRight + 8;
        if (overlapsX) {
          lowestAllowedFrameBottom = Math.min(lowestAllowedFrameBottom, rect.top - margin);
        }
      }
      y = Math.min(y, lowestAllowedFrameBottom - frameBelowY);

      const hudTop = document.getElementById('hud-top');
      if (hudTop && !hudTop.classList.contains('hidden')) {
        const topRect = hudTop.getBoundingClientRect();
        if (topRect.height > 0) {
          const minY = topRect.bottom + 12 + frameAboveY;
          y = Math.max(minY, y);
        }
      }
    }

    return y;
  }

  _drawPitchMeter(ctx, state) {
    const meterW = Math.min(340, this.viewW - 48);
    const meterH = 30;
    const x = (this.viewW - meterW) / 2;
    const y = this._getPitchMeterY(meterH, x - 8, x + meterW + 8);

    ctx.save();
    // Outer cartoon frame
    ctx.fillStyle = '#fff9ea';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    this._roundRect(ctx, x - 8, y - 34, meterW + 16, meterH + 46, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.font = '700 14px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TAP / SPACE IN THE GOLDEN SWEET SPOT!', this.viewW / 2, y - 13, meterW);

    // Track
    ctx.fillStyle = '#f06449';
    this._roundRect(ctx, x, y, meterW, meterH, 12);
    ctx.fill();

    // Good zone (green)
    const goodX = x + meterW * 0.28;
    const goodW = meterW * 0.44;
    ctx.fillStyle = '#47bd52';
    ctx.fillRect(goodX, y, goodW, meterH);

    // Sweet spot zone (gold)
    const sweetX = x + meterW * 0.42;
    const sweetW = meterW * 0.16;
    ctx.fillStyle = '#ffca3a';
    ctx.fillRect(sweetX, y, sweetW, meterH);

    // Border over bar
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    this._roundRect(ctx, x, y, meterW, meterH, 12);
    ctx.stroke();

    // Moving baseball cursor
    const cursorX = x + state.pitchMeter.pos * meterW;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cursorX, y + meterH / 2, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#e94b3c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cursorX - 7, y + meterH / 2, 9, -0.7, 0.7);
    ctx.stroke();

    ctx.restore();
  }

  _drawParticles(ctx, particles) {
    for (const pt of particles) {
      const p = pt.screenSpace ? { x: pt.x, y: pt.y, scale: 1 } : fieldToScreen(pt.fx, pt.fy, pt.fz);
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      const r = Math.max(2, pt.size * p.scale * (0.5 + 0.5 * alpha));
      ctx.beginPath();
      if (pt.star) {
        this._drawStar(ctx, p.x, p.y, 5, r * 1.5, r * 0.65);
      } else {
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      if (pt.outline) ctx.stroke();
      ctx.restore();
    }
  }

  _drawCallouts(ctx, callouts) {
    for (const c of callouts) {
      const t = 1 - c.life / c.maxLife;
      const popScale = t < 0.18 ? 0.4 + (t / 0.18) * 0.78 : t < 0.3 ? 1.18 - ((t - 0.18) / 0.12) * 0.18 : 1;
      const alpha = c.life < 0.35 ? c.life / 0.35 : 1;
      const floatY = c.y - t * 38;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(c.x, floatY);
      ctx.scale(popScale, popScale);
      ctx.rotate(c.rot || 0);

      // Comic starburst backdrop for big moments
      if (c.big) {
        ctx.fillStyle = c.bg || '#ffca3a';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        this._drawStar(ctx, 0, 0, 12, 138, 94);
        ctx.fill();
        ctx.stroke();
      }

      ctx.font = `700 ${c.big ? 46 : 34}px Fredoka, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = INK;
      ctx.lineJoin = 'round';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color || '#ffffff';
      ctx.fillText(c.text, 0, 0);

      if (c.sub) {
        ctx.font = '700 20px Fredoka, sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeText(c.sub, 0, 38);
        ctx.fillStyle = '#fff9ea';
        ctx.fillText(c.sub, 0, 38);
      }

      ctx.restore();
    }
  }

  _drawStar(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
