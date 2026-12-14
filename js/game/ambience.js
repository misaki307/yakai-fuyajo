// =============================================================
//  環境音：お店の入口に近づくと、そのジャンルの音がもれてくる（Web Audio でその場で鳴らす。音のファイルは使わない）
//  ・音楽街：クラブの低音（4つ打ちのキックとベース）
//  ・歓楽街：ラウンジのエレピの和音と、シャンパンの泡
//  ・路地裏：ジャズバーのウッドベースとブラシ、ときどきグラスの音
//  ・生活エリア：コンビニのドアチャイムと、冷蔵ケースのうなり
//  ・大通り：車の通る低いうなり、ときどき遠くのクラクション
//  ・いつも：海の底の低い水の音
//  ・BGM（水の中を泳いでいる音楽）：ゆらゆら揺れる和音（D→Bm→G→A、1つ 8 秒）＋水の中で響くポロン（こだま）＋ときどき泡。
//    全体を水ごしのようにこもらせ（ゆっくり開いたり閉じたり）、長い残響をかける。速く泳ぐと、こもりが少し晴れる（泳ぐときの水を切る音は、息を吸う音に聞こえるので入れない）。
//    お店の音が聞こえているところ・店の中では小さくなる。デモ中も鳴る。調整：BGM_VOL
//  音の大きさは入口までの距離（45m で聞こえなくなる）、左右は向き。店の中ではその店のジャンルの音だけ（こもらせない）
//  下のバーの 🔊 で消せる（localStorage に覚える）
// =============================================================
const GENRE_SOUND = { kanraku: 'lounge', ongaku: 'club', roji: 'jazz', life: 'chime', odori: 'traffic' };
const LOC_GENRE = { snack: 'roji', streamer: 'life' }; // ドアの店の中
const RANGE = 45;
const BGM_VOL = 1.0;
// BGM の和音（Hz）
const BGM_CHORDS = [
  [146.83, 220, 277.18, 329.63, 369.99], // Dmaj9
  [123.47, 185, 220, 293.66, 329.63], // Bm11
  [98, 146.83, 185, 220, 246.94], // Gmaj9
  [110, 164.81, 246.94, 277.18, 329.63], // Asus2
];
const BGM_BAR = 8; // 1つの和音の秒数

export class Ambience {
  constructor(facilities) {
    this.sources = facilities
      .filter((f) => f.genre)
      .map((f) => ({ x: f.entry ? f.entry.x : f.x, z: f.entry ? f.entry.z : f.z, g: f.genre.id }));
    this.ctx = null;
    let saved = null;
    try {
      // 前の名前で覚えた音のオン・オフがあれば、いまの名前へ移す
      if (localStorage.getItem('yakai_sound') == null) {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k !== 'yakai_sound' && k.endsWith('_sound')) {
            localStorage.setItem('yakai_sound', localStorage.getItem(k));
            localStorage.removeItem(k);
            break;
          }
        }
      }
      saved = localStorage.getItem('yakai_sound');
    } catch (e) {
      /* 使えないときは鳴らす */
    }
    this.on = saved !== 'off';
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.8 : 0;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    // 白いノイズ（2秒）を使い回す
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // ジャンルごとの出口：音量 → こもらせるフィルター → 左右
    this.voices = {};
    for (const g of Object.keys(GENRE_SOUND)) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      gain.connect(lp);
      if (pan) lp.connect(pan).connect(this.master);
      else lp.connect(this.master);
      this.voices[g] = { gain, lp, pan, level: 0, next: 0, bar: 0 };
    }
    // 海の底の水の音（いつも、小さく）
    {
      const src = ctx.createBufferSource();
      src.buffer = nb;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const g = ctx.createGain();
      g.gain.value = 0.09;
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 0.08;
      lg.gain.value = 0.04;
      lfo.connect(lg).connect(g.gain);
      src.connect(lp).connect(g).connect(this.master);
      src.start();
      lfo.start();
      this.sea = g;
    }
    this.buildBgm();
    // 先の音を少しずつ予約する
    this.timer = setInterval(() => this.schedule(), 60);
  }

  // ---------- BGM：水の中を泳いでいる音楽 ----------
  buildBgm() {
    const ctx = this.ctx;
    // 出口：音量 → 水ごしにこもらせるフィルター → そのまま＋残響
    const vol = ctx.createGain();
    vol.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.9;
    const lpLfo = ctx.createOscillator(); // こもりが、ゆっくり波のように変わる
    const lpDepth = ctx.createGain();
    lpLfo.frequency.value = 0.07;
    lpDepth.gain.value = 320;
    lpLfo.connect(lpDepth).connect(lp.frequency);
    lpLfo.start();
    const verb = ctx.createConvolver();
    verb.buffer = this.makeVerb(4.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.75;
    const dry = ctx.createGain();
    dry.gain.value = 0.55;
    vol.connect(lp);
    lp.connect(dry).connect(this.master);
    lp.connect(verb).connect(wet).connect(this.master);
    // こだま（ポロンの音だけ）：0.48 秒ごとに、こもりながら返ってくる
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.48;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const fbLp = ctx.createBiquadFilter();
    fbLp.type = 'lowpass';
    fbLp.frequency.value = 1600;
    delay.connect(fbLp).connect(fb).connect(delay);
    fbLp.connect(vol);
    const pluck = ctx.createGain();
    pluck.connect(vol);
    pluck.connect(delay);
    // 和音のゆらぎ（音程がほんの少し揺れる＝水の中の感じ）
    const vib = ctx.createOscillator();
    const vibDepth = ctx.createGain();
    vib.frequency.value = 0.23;
    vibDepth.gain.value = 9; // セント
    vib.connect(vibDepth);
    vib.start();
    this.bgm = { vol, lp, pluck, vibDepth, level: 0, nextBar: ctx.currentTime + 0.2, nextPluck: ctx.currentTime + 2, nextBubble: ctx.currentTime + 5, bar: 0, speed: 0, prev: null };
  }

  // 残響の響き（ノイズを少しずつ小さく。左右で別のノイズ）
  makeVerb(sec) {
    const ctx = this.ctx;
    const n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lpv = 0;
      for (let i = 0; i < n; i++) {
        lpv += (Math.random() * 2 - 1 - lpv) * 0.35; // 高い音を少し落とす
        d[i] = lpv * Math.pow(1 - i / n, 2.6);
      }
    }
    return b;
  }

  // BGM の音の予約
  bgmSchedule(ahead) {
    const B = this.bgm;
    if (!B || B.level < 0.003) {
      if (B) {
        const now = this.ctx.currentTime;
        B.nextBar = Math.max(B.nextBar, now);
        B.nextPluck = Math.max(B.nextPluck, now);
        B.nextBubble = Math.max(B.nextBubble, now);
      }
      return;
    }
    while (B.nextBar < ahead) {
      const t = B.nextBar;
      const c = BGM_CHORDS[B.bar % BGM_CHORDS.length];
      c.forEach((f, i) => {
        this.pad(B.vol, t + i * 0.12, f, BGM_BAR + 3, 0.022);
      });
      B.chord = c;
      B.bar++;
      B.nextBar = t + BGM_BAR;
    }
    while (B.nextPluck < ahead) {
      const t = B.nextPluck;
      const c = B.chord || BGM_CHORDS[0];
      if (Math.random() < 0.7) {
        const f = c[1 + Math.floor(Math.random() * (c.length - 1))] * (Math.random() < 0.6 ? 2 : 4);
        this.tone(B.pluck, t, f, 2.6, { vol: 0.03, attack: 0.012 });
        this.tone(B.pluck, t, f * 2.01, 0.9, { vol: 0.006, attack: 0.01 });
      }
      B.nextPluck = t + [0.48, 0.96, 0.96, 1.44][Math.floor(Math.random() * 4)];
    }
    while (B.nextBubble < ahead) {
      const t = B.nextBubble;
      const n = 3 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const f = 380 + Math.random() * 520;
        this.tone(B.vol, t + k * (0.05 + Math.random() * 0.12), f, 0.08, { vol: 0.03, attack: 0.004, slide: f * 2.4 });
      }
      B.nextBubble = t + 3 + Math.random() * 6;
    }
  }

  // ゆっくりふくらんで、ゆっくり消える和音の1音（ゆらぎをかける）
  //  ※ 2つの音を少しずらして重ねると 1秒に1回くらいのうなりが出て、心臓の鼓動のように聞こえるので、1つだけにした。根音の低い音も同じ理由で鳴らさない
  pad(out, t, freq, dur, vol, type = 'triangle') {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 2.8);
    g.gain.setValueAtTime(vol, t + dur - 4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    for (const det of [0]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = det;
      this.bgm.vibDepth.connect(o.detune);
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
      o.onended = () => this.bgm.vibDepth.disconnect(o.detune);
    }
  }

  toggle() {
    this.on = !this.on;
    try {
      localStorage.setItem('yakai_sound', this.on ? 'on' : 'off');
    } catch (e) {
      /* 覚えられなくても動く */
    }
    if (this.master) this.master.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.1);
    return this.on;
  }

  // 毎フレーム：ジャンルごとに、いちばん近い入口までの距離で音量・こもり・左右を決める
  update(dt, cam, dir, active, enabled, music = enabled) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const indoorG = LOC_GENRE[active];
    const rx = -dir.z;
    const rz = dir.x; // 右の向き
    for (const [g, v] of Object.entries(this.voices)) {
      let best = null;
      let bd = Infinity;
      if (active === 'outdoor') {
        for (const s of this.sources) {
          if (s.g !== g) continue;
          const d = Math.hypot(s.x - cam.x, s.z - cam.z);
          if (d < bd) {
            bd = d;
            best = s;
          }
        }
      }
      let level = 0;
      let cut = 900;
      let pan = 0;
      if (indoorG) {
        level = indoorG === g ? 0.55 : 0;
        cut = 5000;
      } else if (best && bd < RANGE) {
        const k = 1 - bd / RANGE;
        level = k * k * 0.9;
        cut = 500 + k * k * 3500; // 近いほど、こもらない
        const dx = (best.x - cam.x) / (bd || 1);
        const dz = (best.z - cam.z) / (bd || 1);
        pan = Math.max(-0.8, Math.min(0.8, dx * rx + dz * rz)) * Math.min(1, bd / 6);
      }
      if (!enabled) level = 0;
      v.level = level;
      v.gain.gain.setTargetAtTime(level, now, 0.25);
      v.lp.frequency.setTargetAtTime(cut, now, 0.25);
      if (v.pan) v.pan.pan.setTargetAtTime(pan, now, 0.25);
    }
    if (this.sea) this.sea.gain.setTargetAtTime(enabled && active === 'outdoor' ? 0.09 : enabled ? 0.03 : 0, now, 0.5);
    // BGM：お店の音が聞こえているほど小さく。泳ぐ速さで、こもりが少し晴れる
    const B = this.bgm;
    if (B) {
      let shop = 0;
      for (const v of Object.values(this.voices)) shop = Math.max(shop, v.level);
      const level = !music ? 0 : (active === 'outdoor' ? 1 - Math.min(0.6, shop) : 0.35) * BGM_VOL;
      B.level = level;
      B.vol.gain.setTargetAtTime(level, now, 0.8);
      if (B.prev && dt > 0) {
        const v = Math.hypot(cam.x - B.prev.x, cam.y - B.prev.y, cam.z - B.prev.z) / dt;
        B.speed += ((v > 30 ? 0 : v) - B.speed) * Math.min(1, dt * 2);
      }
      B.prev = { x: cam.x, y: cam.y, z: cam.z };
      const sp = Math.min(1, B.speed / 6); // 0 = 止まっている、1 = 速く泳いでいる
      B.lp.frequency.setTargetAtTime(820 + sp * 600, now, 1.2);
    }
  }

  // ---------- 音の予約（聞こえているジャンルだけ） ----------
  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.25;
    this.bgmSchedule(ahead);
    for (const [g, v] of Object.entries(this.voices)) {
      if (v.level < 0.005) {
        v.next = Math.max(v.next, ctx.currentTime);
        continue;
      }
      while (v.next < ahead) this[GENRE_SOUND[g]](v, v.next);
    }
  }

  // 道中のできごと・操作の効果音（encounters.js・main.js）。音はすべてその場で作る（音のファイルは使わない）
  //  o.pan：左右（-1〜1）　o.vol：音量の倍率
  fx(kind, o = {}) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.on) return;
    // 同じ音を短い間にくり返さない（ボタンの連打・知らせが重なったとき）
    const nowMs = performance.now();
    this._last = this._last || {};
    const gapMs = { ui: 60, stroke: 200, fishpass: 250, scatter: 400, eat: 250 }[kind] ?? 120;
    if (nowMs - (this._last[kind] || 0) < gapMs) return;
    this._last[kind] = nowMs;
    let out = this.master;
    if (o.pan != null && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      p.connect(this.master);
      out = p;
      setTimeout(() => p.disconnect(), 6000);
    }
    const V = o.vol ?? 1;
    const t = ctx.currentTime + 0.02;
    if (this.sfx(kind, out, t, V)) return;
    if (kind === 'school' || kind === 'flyover') {
      // ざーっと水を切る音（大きな影は低く、長く）
      const low = kind === 'flyover';
      for (let k = 0; k < 3; k++) this.hiss(out, t + k * (low ? 0.9 : 0.35), low ? 3.2 : 1.6, { vol: low ? 0.07 : 0.05, freq: low ? 380 : 1400, q: 0.7, type: 'bandpass' });
      if (low) this.tone(out, t, 55, 4, { vol: 0.08, attack: 1.2 });
    } else if (kind === 'vent') {
      // ごぼごぼ：低いうなり＋泡のはじける音
      this.hiss(out, t, 3.5, { vol: 0.12, freq: 260, q: 0.8, type: 'lowpass' });
      for (let k = 0; k < 26; k++) {
        const f = 300 + Math.random() * 700;
        this.tone(out, t + Math.random() * 3.5, f, 0.09, { vol: 0.05, slide: f * 2.2 });
      }
    } else if (kind === 'plankton' || kind === 'jelly') {
      // きらきら：高い音がいくつか
      const notes = kind === 'plankton' ? [1568, 2093, 2637, 3136] : [784, 988, 1175, 1568];
      notes.forEach((f, k) => this.tone(out, t + k * 0.22 + Math.random() * 0.05, f, 1.6, { vol: 0.035, attack: 0.02 }));
    }
  }

  // 効果音（あれば true）
  sfx(kind, out, t, V) {
    const B = (f0, f1, at, dur, vol) => {
      // ぽこっ：上へすべる短い泡の音
      this.tone(out, at, f0, dur, { vol: vol * V, slide: f1, attack: 0.004 });
    };
    switch (kind) {
      case 'fishpass': {
        // 魚の群れが横を通りすぎる：しゅわーっと水を切る音（近づいて遠ざかる）＋細かいひれのはばたき
        const ctx = this.ctx;
        const s = ctx.createBufferSource();
        s.buffer = this.noise;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 1.1;
        f.frequency.setValueAtTime(700, t);
        f.frequency.exponentialRampToValueAtTime(2600, t + 0.55);
        f.frequency.exponentialRampToValueAtTime(500, t + 1.5);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.11 * V, t + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
        // ひれのはばたき（音量を細かくふるわせる）
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = 17 + Math.random() * 8;
        lg.gain.value = 0.035 * V;
        lfo.connect(lg).connect(g.gain);
        s.connect(f).connect(g).connect(out);
        s.start(t, Math.random() * 1.5);
        s.stop(t + 1.7);
        lfo.start(t);
        lfo.stop(t + 1.7);
        return true;
      }
      case 'scatter':
        // 群れがぱっと逃げる：短いはばたきが重なる
        for (let k = 0; k < 7; k++) this.hiss(out, t + k * 0.045 + Math.random() * 0.03, 0.16, { vol: 0.06 * V, freq: 1800 + Math.random() * 1600, q: 1.4, type: 'bandpass' });
        return true;
      case 'stroke':
        // ひれのひとかき：とても小さな水の音
        this.hiss(out, t, 0.5, { vol: 0.022 * V, freq: 420, q: 0.8, type: 'bandpass' });
        return true;
      case 'ui':
        // ボタン：小さな泡がはじける
        B(520, 980, t, 0.09, 0.07);
        return true;
      case 'open':
        // パネル・地図をひらく：泡が2つ
        B(440, 880, t, 0.1, 0.06);
        B(660, 1320, t + 0.07, 0.1, 0.05);
        return true;
      case 'photo':
        // 撮影：カシャッ（2回の短いノイズ）＋小さな高い音
        this.hiss(out, t, 0.05, { vol: 0.16 * V, freq: 3500, q: 0.7, type: 'highpass' });
        this.hiss(out, t + 0.09, 0.07, { vol: 0.12 * V, freq: 2500, q: 0.7, type: 'highpass' });
        this.tone(out, t + 0.02, 2400, 0.25, { vol: 0.025 * V });
        return true;
      case 'observe':
        // 観察をはじめる：ソナーのピン
        this.tone(out, t, 1320, 1.4, { vol: 0.06 * V, attack: 0.003 });
        this.tone(out, t + 0.35, 1320, 1.0, { vol: 0.02 * V, attack: 0.003 });
        return true;
      case 'discover':
        // 新種・新しい個体の発見：上がっていく分散和音＋泡
        [784, 988, 1175, 1568, 1976].forEach((f, k) => this.tone(out, t + k * 0.09, f, 1.4 - k * 0.1, { vol: 0.07 * V, type: 'triangle', attack: 0.01 }));
        for (let k = 0; k < 6; k++) B(400 + Math.random() * 400, 1400, t + 0.3 + Math.random() * 0.6, 0.12, 0.03);
        return true;
      case 'meet':
        // 住人に出会った
        [659, 988].forEach((f, k) => this.tone(out, t + k * 0.12, f, 0.9, { vol: 0.05 * V, type: 'triangle' }));
        return true;
      case 'rare':
        // めずらしい子：きらきら
        [1047, 1319, 1568, 2093, 2637].forEach((f, k) => this.tone(out, t + k * 0.07, f, 1.6, { vol: 0.05 * V, attack: 0.01 }));
        return true;
      case 'title':
      case 'mission':
        // 称号・ミッション達成：明るい3音
        [523, 659, 784, 1047].forEach((f, k) => this.tone(out, t + k * 0.1, f, k === 3 ? 1.3 : 0.4, { vol: 0.06 * V, type: 'triangle' }));
        return true;
      case 'note':
        // 観察ノートに書いた
        this.tone(out, t, 880, 0.5, { vol: 0.04 * V, type: 'triangle' });
        this.tone(out, t + 0.1, 1175, 0.7, { vol: 0.035 * V, type: 'triangle' });
        return true;
      case 'throw':
        // エサを投げる：ひゅっ＋ぽちゃん
        this.hiss(out, t, 0.25, { vol: 0.06 * V, freq: 1200, q: 0.9, type: 'bandpass' });
        B(180, 520, t + 0.18, 0.18, 0.09);
        for (let k = 0; k < 4; k++) B(500 + Math.random() * 500, 1500, t + 0.25 + Math.random() * 0.4, 0.08, 0.03);
        return true;
      case 'eat':
        // 食べた：ぱくっ
        B(300, 200, t, 0.07, 0.07);
        B(350, 230, t + 0.12, 0.07, 0.06);
        return true;
      case 'fav':
        // 大好物：ハートの音（ふわっと上がる）
        [784, 1047, 1319].forEach((f, k) => this.tone(out, t + k * 0.11, f, 0.9, { vol: 0.055 * V, attack: 0.02 }));
        return true;
      case 'buddy':
        // なついて一緒に泳ぎだした
        [988, 784, 1175].forEach((f, k) => this.tone(out, t + k * 0.13, f, 0.8, { vol: 0.045 * V, type: 'triangle' }));
        return true;
      case 'warp':
        // ワープ・ドア：泡がいっせいに上がる音
        this.hiss(out, t, 0.9, { vol: 0.09 * V, freq: 700, q: 0.6, type: 'bandpass' });
        for (let k = 0; k < 14; k++) B(250 + Math.random() * 500, 1600, t + Math.random() * 0.7, 0.1, 0.035);
        return true;
      case 'arrive':
        // 目的地に着いた
        [1047, 1568].forEach((f, k) => this.tone(out, t + k * 0.15, f, 1.2, { vol: 0.05 * V }));
        return true;
      case 'route':
        // 道案内を出した
        [784, 1047].forEach((f, k) => this.tone(out, t + k * 0.08, f, 0.5, { vol: 0.045 * V, type: 'triangle' }));
        return true;
      case 'bump':
        // 壁にぶつかった：こもったどん
        this.tone(out, t, 90, 0.35, { vol: 0.12 * V, slide: 55 });
        this.hiss(out, t, 0.2, { vol: 0.04 * V, freq: 300, q: 0.7, type: 'lowpass' });
        return true;
      case 'toast':
        // そのほかの知らせ
        B(660, 990, t, 0.12, 0.04);
        return true;
    }
    return false;
  }

  tone(out, t, freq, dur, { type = 'sine', vol = 0.2, attack = 0.005, slide = 0 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(out, t, dur, { vol = 0.1, freq = 6000, q = 1, type = 'highpass' } = {}) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }

  // 音楽街：124BPM の4つ打ち（キック＋裏のベース＋ハイハット）
  club(v, t) {
    const beat = 60 / 124;
    this.tone(v.gain, t, 150, 0.32, { vol: 0.9, slide: 42 });
    const bassNotes = [55, 55, 65.4, 49];
    this.tone(v.gain, t + beat / 2, bassNotes[v.bar % 4], 0.2, { type: 'sawtooth', vol: 0.22 });
    this.hiss(v.gain, t + beat / 2, 0.04, { vol: 0.05, freq: 8000 });
    v.bar = (v.bar + 1) % 16;
    v.next = t + beat;
  }

  // 歓楽街：エレピの和音（2小節ごと）＋シャンパンの泡
  lounge(v, t) {
    const chords = [
      [146.8, 185, 220, 277.2],
      [123.5, 146.8, 185, 220],
      [98, 123.5, 146.8, 185],
      [110, 138.6, 164.8, 185],
    ];
    const c = chords[v.bar % 4];
    c.forEach((f, i) => {
      this.tone(v.gain, t + i * 0.02, f * 2, 3.2, { type: 'triangle', vol: 0.07, attack: 0.03 });
      this.tone(v.gain, t + i * 0.02, f * 4, 1.2, { vol: 0.02, attack: 0.01 });
    });
    for (let k = 0; k < 6; k++) this.hiss(v.gain, t + Math.random() * 3, 0.03, { vol: 0.025, freq: 7000 + Math.random() * 3000, type: 'bandpass', q: 6 });
    v.bar++;
    v.next = t + 3.4;
  }

  // 路地裏：92BPM のウッドベースとブラシ、ときどきグラス
  jazz(v, t) {
    const beat = 60 / 92;
    const walk = [73.4, 87.3, 98, 110, 98, 82.4, 73.4, 65.4];
    this.tone(v.gain, t, walk[v.bar % 8], beat * 0.9, { type: 'triangle', vol: 0.3, attack: 0.01 });
    this.hiss(v.gain, t, beat * 0.7, { vol: 0.03, freq: 2500, type: 'bandpass', q: 0.7 });
    if (Math.random() < 0.08) {
      const tc = t + Math.random() * beat;
      this.tone(v.gain, tc, 2637, 0.6, { vol: 0.05 });
      this.tone(v.gain, tc, 3951, 0.4, { vol: 0.03 });
    }
    v.bar++;
    v.next = t + beat;
  }

  // 生活エリア：ドアのチャイム（オリジナルの4音）と、冷蔵ケースのうなり
  chime(v, t) {
    [659.3, 523.3, 587.3, 784].forEach((f, i) => this.tone(v.gain, t + i * 0.32, f, 0.9, { vol: 0.12, attack: 0.005 }));
    this.tone(v.gain, t, 120, 7, { vol: 0.04, attack: 1 });
    v.next = t + 7 + Math.random() * 6;
  }

  // 大通り：車が通る低いうなり（ふくらんで消える）、ときどき遠くのクラクション
  traffic(v, t) {
    const ctx = this.ctx;
    const dur = 3 + Math.random() * 2;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180 + Math.random() * 120;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(v.gain);
    s.start(t);
    s.stop(t + dur + 0.1);
    if (Math.random() < 0.15) {
      const th = t + Math.random() * 2;
      this.tone(v.gain, th, 392, 0.35, { type: 'sawtooth', vol: 0.05 });
      this.tone(v.gain, th, 494, 0.35, { type: 'sawtooth', vol: 0.04 });
    }
    v.next = t + dur * 0.6 + Math.random() * 2.5;
  }
}
