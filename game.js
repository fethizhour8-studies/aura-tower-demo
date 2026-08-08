(() => {
  "use strict";

  const W = 900;
  const H = 1600;
  const BLOCK_H = 66;
  const BLOCK_DEPTH = 17;
  const BASE_Y = 1265;
  const MAX_TIME = 15.5;
  const START_TIME = 11.8;
  const PERFECT_RATIO = 0.028;
  const MIN_OVERLAP = 18;
  const TAU = Math.PI * 2;

  const THEMES = [
    { name: "ORCHID", bg1: "#0a0823", bg2: "#060719", aura: "#8c6cff", colors: ["#8458ff", "#38bdf8", "#f15ec4", "#4de8b8", "#f6bc4c"] },
    { name: "ARCTIC", bg1: "#06182a", bg2: "#040914", aura: "#4be4ff", colors: ["#31d6ff", "#3e8cff", "#7c6cff", "#39e6c4", "#b8f4ff"] },
    { name: "SOLAR", bg1: "#24100f", bg2: "#090512", aura: "#ff8b5f", colors: ["#ff9855", "#ffce57", "#ff5aa5", "#a76cff", "#52e7c0"] },
    { name: "VERDANT", bg1: "#06221e", bg2: "#040c12", aura: "#63f5c6", colors: ["#4ce5a7", "#43d9ef", "#a3ef67", "#ffd65a", "#8a77ff"] },
    { name: "NOVA", bg1: "#190824", bg2: "#050411", aura: "#ff70e7", colors: ["#ff6fd8", "#b86dff", "#5f8eff", "#61ecdf", "#ffd45b"] },
  ];

  const $ = (id) => document.getElementById(id);
  const canvas = $("gameCanvas");
  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  const loadingScreen = $("loadingScreen");
  const menuScreen = $("menuScreen");
  const gameOverScreen = $("gameOverScreen");
  const pauseScreen = $("pauseScreen");
  const playButton = $("playButton");
  const replayButton = $("replayButton");

  const menuBestScore = $("menuBestScore");
  const menuBestHeight = $("menuBestHeight");
  const resultKicker = $("resultKicker");
  const resultTitle = $("resultTitle");
  const resultScore = $("resultScore");
  const resultHeight = $("resultHeight");
  const resultPerfects = $("resultPerfects");
  const resultStreak = $("resultStreak");
  const recordLine = $("recordLine");

  const Bridge = window.PlayablesBridge;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const rgba = (hex, a) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const formatScore = (v) => Math.floor(v).toLocaleString("en-US");

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.ambient = [];
      this.enabled = Bridge ? Bridge.getAudioEnabled() : true;
      this.unlocked = false;
      this.paused = false;
    }
    async unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.8 : 0;
        this.master.connect(this.ctx.destination);
      }
      try { if (this.ctx.state === "suspended" && !this.paused) await this.ctx.resume(); } catch (_) {}
      this.unlocked = true;
      this.startAmbient();
    }
    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (this.master && this.ctx) {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setTargetAtTime(this.enabled ? 0.8 : 0, this.ctx.currentTime, 0.03);
      }
    }
    pause() {
      this.paused = true;
      if (this.ctx && this.ctx.state === "running") this.ctx.suspend().catch(() => {});
    }
    resume() {
      this.paused = false;
      if (this.ctx && this.unlocked && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    }
    startAmbient() {
      if (!this.ctx || this.ambient.length) return;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 650;
      const ambientGain = this.ctx.createGain();
      ambientGain.gain.value = 0.025;
      ambientGain.connect(filter);
      filter.connect(this.master);
      [55, 82.4].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = i ? "triangle" : "sine";
        osc.frequency.value = freq;
        osc.connect(ambientGain);
        osc.start();
        this.ambient.push(osc);
      });
    }
    blip(type, power = 1) {
      if (!this.ctx || !this.master || !this.enabled || this.paused) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      let f0 = 180, f1 = 120, dur = .11, vol = .09;
      if (type === "perfect") { f0 = 520 + power * 22; f1 = 920 + power * 35; dur = .22; vol = .11; osc.type = "sine"; }
      if (type === "clean") { f0 = 300; f1 = 460; dur = .12; vol = .075; }
      if (type === "rush") { f0 = 320; f1 = 1200; dur = .42; vol = .12; osc.type = "triangle"; }
      if (type === "fail") { f0 = 180; f1 = 52; dur = .45; vol = .12; osc.type = "sawtooth"; }
      if (type === "milestone") { f0 = 440; f1 = 760; dur = .32; vol = .095; }
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + .015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      filter.frequency.value = 2400;
      osc.connect(filter); filter.connect(gain); gain.connect(this.master);
      osc.start(now); osc.stop(now + dur + .03);
      if (type === "perfect") {
        const o2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        o2.type = "sine";
        o2.frequency.setValueAtTime(f0 * 1.5, now + .035);
        o2.frequency.exponentialRampToValueAtTime(f1 * 1.25, now + dur);
        g2.gain.setValueAtTime(.0001, now + .035);
        g2.gain.exponentialRampToValueAtTime(vol * .6, now + .06);
        g2.gain.exponentialRampToValueAtTime(.0001, now + dur);
        o2.connect(g2); g2.connect(this.master); o2.start(now + .035); o2.stop(now + dur + .04);
      }
    }
  }

  const audio = new AudioEngine();

  class AuraTower {
    constructor() {
      this.view = { scale: 1, ox: 0, oy: 0, cw: 1, ch: 1, dpr: 1 };
      this.state = "loading";
      this.wasStateBeforePause = "menu";
      this.lastT = performance.now();
      this.raf = 0;
      this.time = 0;
      this.visualTime = 0;
      this.save = { v: 2, bestScore: 0, bestHeight: 0, bestPerfectStreak: 0, totalRuns: 0 };
      this.blocks = [];
      this.mover = null;
      this.fragments = [];
      this.particles = [];
      this.rings = [];
      this.floaters = [];
      this.stars = this.makeStars(90);
      this.camera = 0;
      this.cameraTarget = 0;
      this.shake = 0;
      this.flash = 0;
      this.scorePulse = 0;
      this.zonePulse = 0;
      this.rushPulse = 0;
      this.run = null;
      this.spawnDelay = 0;
      this.finishDelay = 0;
      this.attractPhase = 0;
      this.attractBlocks = this.makeAttractTower();
      this.resize();
      window.addEventListener("resize", () => this.resize(), { passive: true });
      this.bindInput();
      this.bindBridge();
      window.AuraTowerGame = this;
    }

    makeStars(n) {
      const a = [];
      let seed = 7331;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < n; i++) a.push({ x: rnd() * W, y: rnd() * H, r: .8 + rnd() * 2.5, p: rnd() * TAU, s: .2 + rnd() * .8 });
      return a;
    }

    makeAttractTower() {
      const widths = [480, 455, 440, 416, 398, 390, 370];
      let x = W / 2;
      return widths.map((width, i) => {
        x += i % 2 ? 10 : -8;
        return { x, y: BASE_Y - i * BLOCK_H, width, colorIndex: i, perfect: i > 3 };
      });
    }

    bindBridge() {
      if (!Bridge) return;
      Bridge.onAudioChanged((enabled) => audio.setEnabled(enabled));
      Bridge.onPause(() => this.pauseFromYouTube());
      Bridge.onResume(() => this.resumeFromYouTube());
    }

    bindInput() {
      playButton.addEventListener("click", () => { audio.unlock(); this.startRun(); });
      replayButton.addEventListener("click", () => { audio.unlock(); this.startRun(); });

      canvas.addEventListener("pointerdown", (e) => {
        if (this.state !== "playing") return;
        audio.unlock();
        this.drop();
        canvas.focus({ preventScroll: true });
      }, { passive: true });

      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") return;
        if (e.key !== " " && e.key !== "Enter") return;
        if (e.target && e.target.tagName === "BUTTON") return;
        e.preventDefault();
        audio.unlock();
        if (this.state === "menu") this.startRun();
        else if (this.state === "playing") this.drop();
        else if (this.state === "gameover") this.startRun();
      });
    }

    resize() {
      const cw = Math.max(1, window.innerWidth);
      const ch = Math.max(1, window.innerHeight);
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
      const scale = Math.min(cw / W, ch / H);
      this.view = { scale, ox: (cw - W * scale) / 2, oy: (ch - H * scale) / 2, cw, ch, dpr };
    }

    async init() {
      const loaded = Bridge ? await Bridge.loadData() : null;
      if (loaded && Number(loaded.v) >= 1) {
        this.save.bestScore = Math.max(0, Number(loaded.bestScore) || 0);
        this.save.bestHeight = Math.max(0, Number(loaded.bestHeight) || 0);
        this.save.bestPerfectStreak = Math.max(0, Number(loaded.bestPerfectStreak) || 0);
        this.save.totalRuns = Math.max(0, Number(loaded.totalRuns) || 0);
      }
      this.updateMenuStats();
      loadingScreen.classList.remove("visible");
      menuScreen.classList.add("visible");
      this.state = "menu";
      if (Bridge) Bridge.gameReady();
      this.lastT = performance.now();
      this.raf = requestAnimationFrame((t) => this.loop(t));
      playButton.focus({ preventScroll: true });
    }

    updateMenuStats() {
      menuBestScore.textContent = formatScore(this.save.bestScore);
      menuBestHeight.textContent = String(this.save.bestHeight);
    }

    startRun() {
      if (this.state === "paused") return;
      menuScreen.classList.remove("visible");
      gameOverScreen.classList.remove("visible");
      pauseScreen.classList.remove("visible");
      this.state = "playing";
      this.blocks = [{ x: W / 2, y: BASE_Y, width: 500, colorIndex: 0, perfect: true }];
      this.fragments = [];
      this.particles = [];
      this.rings = [];
      this.floaters = [];
      this.camera = 0;
      this.cameraTarget = 0;
      this.shake = 0;
      this.flash = 0;
      this.spawnDelay = 0;
      this.finishDelay = 0;
      this.run = {
        score: 0,
        height: 0,
        time: START_TIME,
        streak: 0,
        bestStreak: 0,
        perfects: 0,
        aura: 0,
        rush: 0,
        zone: 0,
        startedAt: performance.now(),
      };
      this.spawnMover();
      canvas.focus({ preventScroll: true });
      audio.blip("milestone");
    }

    spawnMover() {
      if (!this.run) return;
      const top = this.blocks[this.blocks.length - 1];
      const y = BASE_Y - (this.run.height + 1) * BLOCK_H;
      const zone = Math.floor(this.run.height / 10) % THEMES.length;
      this.run.zone = zone;
      const fromLeft = this.run.height % 2 === 0;
      const width = top.width;
      const margin = 58;
      this.mover = {
        x: fromLeft ? margin + width / 2 : W - margin - width / 2 - BLOCK_DEPTH,
        y,
        width,
        dir: fromLeft ? 1 : -1,
        speed: Math.min(780, 315 + this.run.height * 16 + Math.floor(this.run.height / 10) * 22),
        colorIndex: this.run.height + 1,
        trail: [],
      };
    }

    drop() {
      if (this.state !== "playing" || !this.mover || !this.run) return;
      const top = this.blocks[this.blocks.length - 1];
      const m = this.mover;
      const topL = top.x - top.width / 2;
      const topR = top.x + top.width / 2;
      const movL = m.x - m.width / 2;
      const movR = m.x + m.width / 2;
      const overlapL = Math.max(topL, movL);
      const overlapR = Math.min(topR, movR);
      const overlap = overlapR - overlapL;
      const delta = Math.abs(m.x - top.x);
      const perfectThreshold = Math.max(8, top.width * PERFECT_RATIO);

      if (overlap <= MIN_OVERLAP) {
        this.makeFallingPiece(m.x, m.y, m.width, m.colorIndex, m.dir * 120, -40);
        this.mover = null;
        this.fail("miss");
        return;
      }

      const perfect = delta <= perfectThreshold;
      const accuracy = clamp(overlap / top.width, 0, 1);
      let newX, newWidth;

      if (perfect) {
        newX = top.x;
        newWidth = top.width;
        this.run.streak += 1;
        this.run.bestStreak = Math.max(this.run.bestStreak, this.run.streak);
        this.run.perfects += 1;
        this.run.time = Math.min(MAX_TIME, this.run.time + 2.55);
        this.run.aura = Math.min(100, this.run.aura + 26);
        const base = 780 + this.run.height * 62;
        const bonus = 520 + this.run.streak * 185;
        const mult = this.run.rush > 0 ? 2 : 1;
        this.addScore((base + 700 + bonus) * mult);
        this.perfectFX(newX, m.y, newWidth);
        audio.blip("perfect", Math.min(9, this.run.streak));
      } else {
        newX = (overlapL + overlapR) / 2;
        newWidth = overlap;
        const cutW = m.width - overlap;
        if (cutW > 2) {
          const leftCut = movL < overlapL;
          const cutX = leftCut ? movL + cutW / 2 : overlapR + cutW / 2;
          this.makeFallingPiece(cutX, m.y, cutW, m.colorIndex, (leftCut ? -1 : 1) * (85 + cutW * .35), -35);
          this.sparkEdge(leftCut ? overlapL : overlapR, m.y + BLOCK_H * .4, THEMES[this.run.zone].colors[m.colorIndex % 5], 14);
        }
        if (accuracy > .93) {
          this.run.streak = Math.max(0, this.run.streak - 1);
          this.run.aura = Math.min(100, this.run.aura + 12);
          audio.blip("clean");
        } else {
          this.run.streak = 0;
          this.run.aura = Math.min(100, this.run.aura + 4);
          audio.blip("drop");
        }
        this.run.time = Math.min(MAX_TIME, this.run.time + .85 + accuracy * .85);
        const base = 680 + this.run.height * 55;
        const precision = Math.round(Math.pow(accuracy, 3.1) * 720);
        const mult = this.run.rush > 0 ? 2 : 1;
        this.addScore((base + precision) * mult);
        this.impactFX(newX, m.y, newWidth, accuracy);
      }

      this.blocks.push({ x: newX, y: m.y, width: newWidth, colorIndex: m.colorIndex, perfect });
      this.run.height += 1;
      this.mover = null;
      this.cameraTarget = Math.max(0, this.run.height * BLOCK_H + 560 - BASE_Y);

      if (this.run.aura >= 100 && this.run.rush <= 0) this.beginRush();
      if (this.run.height > 0 && this.run.height % 10 === 0) this.milestone();

      if (newWidth < 48) {
        this.floatText("THREAD THE NEEDLE", W / 2, 350, "#ffd65a", 30, 1.1);
      }

      this.spawnDelay = perfect ? 0.075 : 0.105;
    }

    addScore(points) {
      if (!this.run) return;
      this.run.score += Math.round(points);
      this.scorePulse = 1;
    }

    beginRush() {
      this.run.aura = 0;
      this.run.rush = 6.5;
      this.rushPulse = 1;
      this.floatText("AURA RUSH ×2", W / 2, 330, "#7df7de", 48, 1.35);
      for (let i = 0; i < 44; i++) this.spawnParticle(W / 2, 520, THEMES[this.run.zone].aura, 90 + Math.random() * 320, Math.random() * TAU, 1.1 + Math.random() * .7, 3 + Math.random() * 4);
      audio.blip("rush");
    }

    milestone() {
      const nextZone = Math.floor(this.run.height / 10) % THEMES.length;
      this.run.zone = nextZone;
      this.zonePulse = 1;
      this.flash = Math.max(this.flash, .3);
      this.rings.push({ x: W / 2, y: 690, r: 20, life: 1, color: THEMES[nextZone].aura });
      this.floatText(`${this.run.height} HIGH · ${THEMES[nextZone].name}`, W / 2, 390, THEMES[nextZone].aura, 34, 1.35);
      audio.blip("milestone");
    }

    perfectFX(x, y, width) {
      const c = THEMES[this.run.zone].colors[this.run.height % 5];
      this.shake = Math.max(this.shake, 8);
      this.flash = Math.max(this.flash, .18);
      this.rings.push({ x, y: y + BLOCK_H * .4, r: width * .18, life: 1, color: c });
      for (let i = 0; i < 32; i++) this.spawnParticle(x + (Math.random() - .5) * width, y + BLOCK_H * .2, c, 110 + Math.random() * 340, Math.random() * TAU, .7 + Math.random() * .55, 2 + Math.random() * 5);
      this.floatText(this.run.streak > 1 ? `PERFECT ×${this.run.streak}` : "PERFECT", x, y - 44, "#ffffff", 34 + Math.min(10, this.run.streak), .8);
    }

    impactFX(x, y, width, accuracy) {
      const c = THEMES[this.run.zone].colors[this.run.height % 5];
      this.shake = Math.max(this.shake, 2.5 + (1 - accuracy) * 4);
      this.rings.push({ x, y: y + BLOCK_H * .42, r: Math.max(24, width * .12), life: .6, color: rgba(c, .85) });
      for (let i = 0; i < 10; i++) this.spawnParticle(x + (Math.random() - .5) * width * .7, y + BLOCK_H * .2, c, 60 + Math.random() * 150, Math.random() * TAU, .45 + Math.random() * .4, 2 + Math.random() * 3);
    }

    sparkEdge(x, y, color, n) {
      for (let i = 0; i < n; i++) this.spawnParticle(x, y, color, 80 + Math.random() * 240, -Math.PI * .85 + Math.random() * Math.PI * .7, .45 + Math.random() * .5, 1.5 + Math.random() * 3);
    }

    spawnParticle(x, y, color, speed, angle, life, size) {
      if (this.particles.length > 220) this.particles.shift();
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, maxLife: life, size, color, grav: 260 + Math.random() * 260 });
    }

    makeFallingPiece(x, y, width, colorIndex, vx, vy) {
      this.fragments.push({ x, y, width, colorIndex, vx, vy, rot: 0, vr: (Math.random() - .5) * 5.5, life: 3 });
    }

    floatText(text, x, y, color, size, life) {
      this.floaters.push({ text, x, y, color, size, life, maxLife: life });
    }

    fail(reason) {
      if (this.state !== "playing" || !this.run) return;
      this.state = "ending";
      audio.blip("fail");
      this.shake = 13;
      this.flash = .35;
      this.floatText(reason === "time" ? "AURA DEPLETED" : "MISSED", W / 2, 380, "#ff85c8", 42, .9);
      this.finishDelay = 0.62;
    }

    async finishRun() {
      if (!this.run || this.state === "gameover") return;
      this.state = "gameover";
      const score = Math.floor(this.run.score);
      const height = this.run.height;
      const prevBest = this.save.bestScore;
      const newScore = score > this.save.bestScore;
      const newHeight = height > this.save.bestHeight;
      this.save.bestScore = Math.max(this.save.bestScore, score);
      this.save.bestHeight = Math.max(this.save.bestHeight, height);
      this.save.bestPerfectStreak = Math.max(this.save.bestPerfectStreak, this.run.bestStreak);
      this.save.totalRuns += 1;

      resultScore.textContent = formatScore(score);
      resultHeight.textContent = String(height);
      resultPerfects.textContent = String(this.run.perfects);
      resultStreak.textContent = String(this.run.bestStreak);
      resultKicker.textContent = newScore ? "NEW PERSONAL BEST" : "RUN COMPLETE";
      resultTitle.textContent = newScore ? "AURA ASCENDED" : (height >= 20 ? "TOWERING RUN" : height >= 10 ? "SO CLOSE" : "RUN IT BACK");
      recordLine.textContent = newScore ? `New best · +${formatScore(score - prevBest)}` : newHeight ? "New height record" : `Best · ${formatScore(this.save.bestScore)}`;
      this.updateMenuStats();

      let saved = true;
      if (Bridge) saved = await Bridge.saveData(this.save);
      if (newScore && saved && Bridge) await Bridge.sendScore(this.save.bestScore);

      gameOverScreen.classList.add("visible");
      replayButton.focus({ preventScroll: true });
    }

    pauseFromYouTube() {
      if (this.state === "paused") return;
      this.wasStateBeforePause = this.state;
      this.state = "paused";
      pauseScreen.classList.add("visible");
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      audio.pause();
      if (Bridge && this.run) Bridge.saveData(this.save);
    }

    resumeFromYouTube() {
      if (this.state !== "paused") return;
      pauseScreen.classList.remove("visible");
      this.state = this.wasStateBeforePause || "menu";
      audio.resume();
      this.lastT = performance.now();
      if (!this.raf) this.raf = requestAnimationFrame((t) => this.loop(t));
    }

    update(dt) {
      this.visualTime += dt;
      if (this.state === "menu") this.attractPhase += dt;
      if (this.state !== "playing" && this.state !== "ending") {
        this.updateFX(dt);
        return;
      }

      if (this.state === "ending") {
        this.finishDelay -= dt;
        if (this.finishDelay <= 0) this.finishRun();
        this.updateFX(dt);
        return;
      }

      if (this.state === "playing" && this.run) {
        const drain = this.run.rush > 0 ? .42 : 1;
        this.run.time -= dt * drain;
        if (this.run.rush > 0) this.run.rush = Math.max(0, this.run.rush - dt);
        if (this.run.time <= 0) {
          this.run.time = 0;
          this.fail("time");
        }

        if (!this.mover && this.spawnDelay > 0) {
          this.spawnDelay -= dt;
          if (this.spawnDelay <= 0) this.spawnMover();
        }

        if (this.mover) {
          const m = this.mover;
          const left = 52 + m.width / 2;
          const right = W - 52 - m.width / 2 - BLOCK_DEPTH;
          m.x += m.dir * m.speed * dt;
          if (m.x < left) { m.x = left; m.dir = 1; }
          if (m.x > right) { m.x = right; m.dir = -1; }
          m.trail.push({ x: m.x, life: 1 });
          if (m.trail.length > 7) m.trail.shift();
          m.trail.forEach((t) => t.life -= dt * 3.2);
        }
      }

      this.camera = lerp(this.camera, this.cameraTarget, 1 - Math.pow(.002, dt));
      this.updateFX(dt);
    }

    updateFX(dt) {
      this.shake = Math.max(0, this.shake - dt * 26);
      this.flash = Math.max(0, this.flash - dt * 2.8);
      this.scorePulse = Math.max(0, this.scorePulse - dt * 5.2);
      this.zonePulse = Math.max(0, this.zonePulse - dt * 1.4);
      this.rushPulse = Math.max(0, this.rushPulse - dt * 1.6);

      for (const f of this.fragments) {
        f.vy += 1250 * dt;
        f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt; f.life -= dt;
      }
      this.fragments = this.fragments.filter((f) => f.life > 0 && f.y < H + 250);

      for (const p of this.particles) {
        p.vy += p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      }
      this.particles = this.particles.filter((p) => p.life > 0);

      for (const r of this.rings) { r.life -= dt * .85; r.r += dt * 180; }
      this.rings = this.rings.filter((r) => r.life > 0);

      for (const f of this.floaters) { f.life -= dt; f.y -= dt * 34; }
      this.floaters = this.floaters.filter((f) => f.life > 0);
    }

    loop(t) {
      if (this.state === "paused") { this.raf = 0; return; }
      const dt = Math.min(.034, Math.max(0, (t - this.lastT) / 1000));
      this.lastT = t;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame((nt) => this.loop(nt));
    }

    render() {
      const { dpr, cw, ch, scale, ox, oy } = this.view;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const zone = this.run ? this.run.zone : 0;
      this.drawOuterBackground(cw, ch, zone);
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);
      this.drawStageBackground(zone);

      const sx = this.shake ? (Math.random() - .5) * this.shake : 0;
      const sy = this.shake ? (Math.random() - .5) * this.shake * .55 : 0;
      ctx.save();
      ctx.translate(sx, sy);
      this.drawGround(zone);
      if (this.state === "menu" || this.state === "loading") this.drawAttract(zone);
      else this.drawGame(zone);
      ctx.restore();

      this.drawFX(zone);
      if (this.run && (this.state === "playing" || this.state === "ending")) this.drawHUD(zone);
      if (this.flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${this.flash * .22})`;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    drawOuterBackground(cw, ch, zone) {
      const th = THEMES[zone % THEMES.length];
      const g = ctx.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, th.bg1); g.addColorStop(1, th.bg2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    }

    drawStageBackground(zone) {
      const th = THEMES[zone % THEMES.length];
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, th.bg1); g.addColorStop(.52, "#080a21"); g.addColorStop(1, th.bg2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      const glow = ctx.createRadialGradient(W / 2, 690, 40, W / 2, 690, 690);
      glow.addColorStop(0, rgba(th.aura, .13 + (this.run && this.run.rush > 0 ? .08 : 0)));
      glow.addColorStop(.55, rgba(th.aura, .035)); glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let x = -80; x <= W + 80; x += 18) {
          const y = 260 + k * 95 + Math.sin(x * .009 + this.visualTime * (.12 + k * .03) + k) * (52 + k * 15);
          if (x === -80) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineWidth = 52 + k * 20;
        ctx.strokeStyle = rgba(th.colors[(k + 1) % 5], .018 + (this.run && this.run.rush > 0 ? .018 : 0));
        ctx.stroke();
      }
      ctx.restore();

      for (const s of this.stars) {
        const a = .16 + (Math.sin(this.visualTime * s.s + s.p) + 1) * .09;
        ctx.fillStyle = rgba(th.colors[Math.floor(s.p * 10) % 5], a);
        ctx.beginPath(); ctx.arc(s.x, (s.y + this.visualTime * 4 * s.s) % H, s.r, 0, TAU); ctx.fill();
      }

      const vignette = ctx.createRadialGradient(W / 2, H * .47, H * .2, W / 2, H * .47, H * .78);
      vignette.addColorStop(.55, "rgba(0,0,0,0)"); vignette.addColorStop(1, "rgba(0,0,0,.46)");
      ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
    }

    drawGround(zone) {
      const th = THEMES[zone % THEMES.length];
      const y = BASE_Y + 150 + this.camera;
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 3; i++) {
        const rr = 210 + i * 95;
        ctx.beginPath();
        ctx.ellipse(W / 2, y, rr, rr * .26, 0, 0, TAU);
        ctx.strokeStyle = rgba(th.aura, .12 - i * .025);
        ctx.lineWidth = 28 - i * 5;
        ctx.stroke();
      }
      const rg = ctx.createRadialGradient(W / 2, y - 10, 20, W / 2, y - 10, 300);
      rg.addColorStop(0, rgba(th.aura, .16)); rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(W / 2, y, 325, 95, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }

    drawAttract(zone) {
      const bob = Math.sin(this.attractPhase * .8) * 7;
      for (let i = 0; i < this.attractBlocks.length; i++) {
        const b = this.attractBlocks[i];
        this.drawBlock(b.x, b.y + bob, b.width, b.colorIndex, zone, i === this.attractBlocks.length - 1, 1);
      }
      const top = this.attractBlocks[this.attractBlocks.length - 1];
      const mw = top.width;
      const mx = W / 2 + Math.sin(this.attractPhase * 1.35) * 165;
      this.drawMoverTrail(mx, top.y - BLOCK_H + bob, mw, top.colorIndex + 1, zone, 1);
      this.drawBlock(mx, top.y - BLOCK_H + bob, mw, top.colorIndex + 1, zone, true, 1);
    }

    drawGame(zone) {
      const cam = this.camera;
      for (const b of this.blocks) this.drawBlock(b.x, b.y + cam, b.width, b.colorIndex, Math.floor((this.blocks.indexOf(b) - 1) / 10 + zone) % THEMES.length, b.perfect, 1);

      if (this.mover) {
        this.drawMoverTrail(this.mover.x, this.mover.y + cam, this.mover.width, this.mover.colorIndex, zone, .9);
        this.drawBlock(this.mover.x, this.mover.y + cam, this.mover.width, this.mover.colorIndex, zone, false, 1);
      }
      for (const f of this.fragments) {
        ctx.save();
        ctx.translate(f.x, f.y + cam); ctx.rotate(f.rot);
        this.drawBlock(0, 0, f.width, f.colorIndex, zone, false, clamp(f.life, 0, 1));
        ctx.restore();
      }
    }

    drawMoverTrail(x, y, width, colorIndex, zone, alpha) {
      const th = THEMES[zone % THEMES.length];
      const c = th.colors[colorIndex % th.colors.length];
      const dir = this.mover ? this.mover.dir : 1;
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 1; i <= 5; i++) {
        const a = alpha * (0.055 - i * .008);
        ctx.fillStyle = rgba(c, Math.max(0, a));
        ctx.fillRect(x - width / 2 - dir * i * 18, y + 7, width, BLOCK_H * .65);
      }
      ctx.restore();
    }

    drawBlock(x, y, width, colorIndex, zone, perfect, alpha = 1) {
      if (width <= 0) return;
      const th = THEMES[((zone % THEMES.length) + THEMES.length) % THEMES.length];
      const base = th.colors[((colorIndex % th.colors.length) + th.colors.length) % th.colors.length];
      const left = x - width / 2;
      const right = x + width / 2;
      const h = BLOCK_H * .72;
      const d = Math.min(BLOCK_DEPTH, Math.max(7, width * .08));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = rgba(base, perfect ? .42 : .25);
      ctx.shadowBlur = perfect ? 24 : 14;

      const front = ctx.createLinearGradient(0, y, 0, y + h);
      front.addColorStop(0, this.tint(base, 1.13));
      front.addColorStop(.55, base);
      front.addColorStop(1, this.tint(base, .82));
      ctx.fillStyle = front;
      ctx.fillRect(left, y, width, h);
      ctx.shadowBlur = 0;

      ctx.fillStyle = this.tint(base, .72);
      ctx.beginPath();
      ctx.moveTo(right, y); ctx.lineTo(right + d, y - d); ctx.lineTo(right + d, y + h - d); ctx.lineTo(right, y + h); ctx.closePath(); ctx.fill();

      const topG = ctx.createLinearGradient(left, y - d, right, y);
      topG.addColorStop(0, this.tint(base, 1.28)); topG.addColorStop(1, this.tint(base, 1.03));
      ctx.fillStyle = topG;
      ctx.beginPath();
      ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.lineTo(right + d, y - d); ctx.lineTo(left + d, y - d); ctx.closePath(); ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,.22)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(left + 4, y + 2); ctx.lineTo(right - 3, y + 2); ctx.stroke();

      if (perfect) {
        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = "rgba(255,255,255,.065)";
        const shimmerX = left + ((this.visualTime * 150 + colorIndex * 29) % Math.max(40, width + 80)) - 40;
        ctx.beginPath();
        ctx.moveTo(shimmerX, y); ctx.lineTo(shimmerX + 28, y); ctx.lineTo(shimmerX + 2, y + h); ctx.lineTo(shimmerX - 26, y + h); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }

    tint(hex, factor) {
      const h = hex.replace("#", "");
      const n = parseInt(h, 16);
      const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
      const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
      const b = clamp(Math.round((n & 255) * factor), 0, 255);
      return `rgb(${r},${g},${b})`;
    }

    drawFX(zone) {
      const cam = this.camera;
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (const r of this.rings) {
        ctx.globalAlpha = clamp(r.life, 0, 1) * .55;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 5 * clamp(r.life, .2, 1);
        ctx.beginPath(); ctx.ellipse(r.x, r.y + cam, r.r, r.r * .28, 0, 0, TAU); ctx.stroke();
      }
      for (const p of this.particles) {
        const a = clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(p.x, p.y + cam, p.size * a, 0, TAU); ctx.fill();
      }
      ctx.restore();

      for (const f of this.floaters) {
        const t = clamp(f.life / f.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 2.3);
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = `1000 ${f.size * (1 + (1 - t) * .08)}px system-ui, sans-serif`;
        ctx.fillStyle = f.color;
        ctx.shadowColor = f.color; ctx.shadowBlur = 20;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }
    }

    drawHUD(zone) {
      if (!this.run) return;
      const th = THEMES[zone % THEMES.length];
      ctx.save();
      ctx.textBaseline = "alphabetic";

      // Aura time pill.
      const tx = 70, ty = 62, tw = 175, thh = 62;
      ctx.fillStyle = "rgba(4,7,22,.48)";
      this.roundRect(tx, ty, tw, thh, 24); ctx.fill();
      const pct = clamp(this.run.time / MAX_TIME, 0, 1);
      const tg = ctx.createLinearGradient(tx, 0, tx + tw, 0); tg.addColorStop(0, "#7df7de"); tg.addColorStop(1, "#58c9ff");
      ctx.fillStyle = tg; this.roundRect(tx + 8, ty + thh - 10, (tw - 16) * pct, 4, 2); ctx.fill();
      ctx.font = "900 34px system-ui, sans-serif"; ctx.fillStyle = this.run.time < 3 ? "#ff7eae" : "#7df7de"; ctx.textAlign = "left";
      ctx.fillText(`${this.run.time.toFixed(1)}s`, tx + 18, ty + 40);

      // Score.
      const pulse = 1 + this.scorePulse * .055;
      ctx.save(); ctx.translate(W / 2, 82); ctx.scale(pulse, pulse);
      ctx.font = "1000 66px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff"; ctx.shadowColor = rgba(th.aura, .34); ctx.shadowBlur = 18;
      ctx.fillText(formatScore(this.run.score), 0, 0); ctx.restore();
      ctx.font = "900 23px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#7df7de"; ctx.shadowBlur = 0;
      ctx.fillText(`${this.run.height} HIGH`, W / 2, 118);

      // Best.
      ctx.textAlign = "right"; ctx.font = "900 14px system-ui, sans-serif"; ctx.fillStyle = "#ffd65a"; ctx.fillText("BEST", W - 70, 73);
      ctx.font = "1000 25px system-ui, sans-serif"; ctx.fillStyle = "#ffffff"; ctx.fillText(formatScore(Math.max(this.save.bestScore, this.run.score)), W - 70, 102);

      // Aura charge meter across top.
      const mx = 260, my = 145, mw = 380, mh = 10;
      ctx.fillStyle = "rgba(255,255,255,.08)"; this.roundRect(mx, my, mw, mh, 5); ctx.fill();
      const ag = ctx.createLinearGradient(mx, 0, mx + mw, 0); ag.addColorStop(0, "#7df7de"); ag.addColorStop(.55, th.aura); ag.addColorStop(1, "#ff70dd");
      ctx.fillStyle = ag; this.roundRect(mx, my, mw * (this.run.aura / 100), mh, 5); ctx.fill();
      ctx.font = "800 12px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,.68)";
      ctx.fillText(this.run.rush > 0 ? `AURA RUSH ×2 · ${this.run.rush.toFixed(1)}s` : `AURA ${Math.floor(this.run.aura)}%`, W / 2, 179);

      if (this.run.streak >= 2) {
        ctx.font = "1000 18px system-ui, sans-serif"; ctx.fillStyle = "#ffffff"; ctx.textAlign = "center";
        ctx.fillText(`PERFECT STREAK ×${this.run.streak}`, W / 2, 218);
      }

      if (this.run.height <= 2) {
        const a = clamp(1 - this.run.height * .24, .25, 1);
        ctx.globalAlpha = a;
        ctx.font = "900 20px system-ui, sans-serif"; ctx.fillStyle = "#ffffff"; ctx.textAlign = "center";
        ctx.fillText("TAP WHEN THE BLOCK LINES UP", W / 2, 1450);
        ctx.font = "700 15px system-ui, sans-serif"; ctx.fillStyle = "rgba(255,255,255,.62)";
        ctx.fillText("Perfect drops preserve width + charge Aura Rush", W / 2, 1482);
      }

      if (this.run.rush > 0) {
        ctx.globalCompositeOperation = "screen";
        const alpha = .04 + Math.sin(this.visualTime * 6) * .015;
        ctx.fillStyle = rgba(th.aura, alpha);
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    roundRect(x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr); ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
    }

    getState() {
      return {
        state: this.state,
        score: this.run ? Math.floor(this.run.score) : 0,
        height: this.run ? this.run.height : 0,
        time: this.run ? this.run.time : 0,
        bestScore: this.save.bestScore,
        bestHeight: this.save.bestHeight,
      };
    }
  }

  const game = new AuraTower();
  game.init().catch(() => {
    loadingScreen.querySelector("h1").textContent = "Tap to retry";
    loadingScreen.addEventListener("click", () => window.location.reload(), { once: true });
  });
})();
