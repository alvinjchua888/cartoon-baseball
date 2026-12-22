// Synthesized Web Audio sound effects for Sandlot Sluggers

export class SoundEffects {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _ready() {
    if (this.muted) return false;
    this.unlock();
    return Boolean(this.ctx);
  }

  playPitchWhoosh(pitchType = 'fastball') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = pitchType === 'knuckle' ? 'triangle' : 'sine';
    const startFreq = pitchType === 'fastball' ? 540 : pitchType === 'changeup' ? 320 : 420;
    const endFreq = pitchType === 'curveball' ? 190 : 210;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playSwingWhoosh(isPower = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.14);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isPower ? 520 : 680, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.12);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isPower ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  playBatCrack(quality = 'solid') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Wooden crack transient
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.09);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = quality === 'perfect' ? 1900 : quality === 'foul' ? 1100 : 1500;
    filter.Q.value = 1.3;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(quality === 'perfect' ? 0.55 : 0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);

    // Sweet-spot cartoon pop tone
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(quality === 'perfect' ? 760 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(quality === 'perfect' ? 240 : 160, now + 0.11);
    oscGain.gain.setValueAtTime(quality === 'perfect' ? 0.32 : 0.2, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);

    if (quality === 'perfect') {
      const ping = this.ctx.createOscillator();
      const pingGain = this.ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(1046.5, now + 0.02);
      ping.frequency.exponentialRampToValueAtTime(1568, now + 0.22);
      pingGain.gain.setValueAtTime(0.16, now + 0.02);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      ping.connect(pingGain);
      pingGain.connect(this.ctx.destination);
      ping.start(now + 0.02);
      ping.stop(now + 0.26);
    }
  }

  playMittPop() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.08);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playStrikeCall() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(330, 0.1, 0.14, 'square', now);
    this._tone(247, 0.16, 0.14, 'square', now + 0.1);
  }

  playBallCall() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(440, 0.09, 0.1, 'triangle', now);
    this._tone(523.25, 0.12, 0.1, 'triangle', now + 0.08);
  }

  playOutCall() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(293.66, 0.11, 0.15, 'sawtooth', now);
    this._tone(220, 0.22, 0.15, 'sawtooth', now + 0.11);
  }

  playSafeChime() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(523.25, 0.09, 0.14, 'triangle', now);
    this._tone(659.25, 0.09, 0.14, 'triangle', now + 0.08);
    this._tone(783.99, 0.16, 0.16, 'triangle', now + 0.16);
  }

  playHomeRunFanfare() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Classic ballpark organ charge fanfare!
    const notes = [
      { f: 392.0, t: 0.0, d: 0.11 },
      { f: 523.25, t: 0.11, d: 0.11 },
      { f: 659.25, t: 0.22, d: 0.11 },
      { f: 783.99, t: 0.33, d: 0.2 },
      { f: 659.25, t: 0.55, d: 0.11 },
      { f: 783.99, t: 0.67, d: 0.38 },
    ];
    for (const n of notes) {
      this._tone(n.f, n.d, 0.14, 'triangle', now + n.t);
      this._tone(n.f * 2, n.d, 0.05, 'sine', now + n.t);
    }
    this.playCrowdCheer(1.1);
  }

  playCrowdCheer(duration = 0.7) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.linearRampToValueAtTime(1450, now + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(850, now + duration);
    filter.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  playButtonClick() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(620, 0.05, 0.09, 'triangle', now);
  }

  _tone(freq, dur, vol, type, startTime) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }
}
