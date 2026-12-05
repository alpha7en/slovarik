// Звуки, вибрация, конфетти, озвучка, всплывающие подписи.

let actx = null;
export function audio() {
  if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(freq, t0, dur, type = 'sine', vol = 0.12) {
  const c = audio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  on: true,
  ok() { if (!this.on) return; tone(660, 0, 0.11); tone(990, 0.07, 0.18); },
  soft() { if (!this.on) return; tone(520, 0, 0.08, 'sine', 0.06); },
  bad() { if (!this.on) return; tone(220, 0, 0.18, 'triangle', 0.16); tone(165, 0.1, 0.26, 'triangle', 0.14); },
  tap() { if (!this.on) return; tone(1300, 0, 0.025, 'sine', 0.025); },
  win() { if (!this.on) return; [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.24, 'triangle', 0.12)); },
  lvl() { if (!this.on) return; [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.07, 0.2, 'sine', 0.11)); },
};

export function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

// ---------- Озвучка ----------
let ruVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter(v => /^ru/i.test(v.lang));
  ruVoice = vs.find(v => /milena|милена/i.test(v.name)) || vs.find(v => /google/i.test(v.name)) || vs.find(v => v.localService) || vs[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }

export const tts = {
  ok: () => !!ruVoice,
  name: () => ruVoice ? ruVoice.name : '',
  refresh: pickVoice,
  speak(text, rate = 0.85) {
    if (!ruVoice) return false;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text).toLowerCase());
      u.voice = ruVoice; u.lang = ruVoice.lang; u.rate = rate;
      speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  },
};

// ---------- Конфетти ----------
let raf = 0;
export function confetti(count = 150) {
  const cv = document.getElementById('fx'); if (!cv) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const isClassic = document.documentElement.dataset.theme === 'classic';
  const colors = isClassic
    ? ['#2D6CDF', '#F26B1D', '#1FA971', '#F5B700', '#E5484D', '#9B5DE5']
    : ['#E8A838', '#C87620', '#5E3315', '#198C58', '#E04F16', '#F8DB94'];
  const P = Array.from({ length: count }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 90, y: H * 0.32,
    vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 14 - 4,
    s: Math.random() * 7 + 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.35,
    c: colors[Math.random() * colors.length | 0], rect: Math.random() < 0.6,
  }));
  cancelAnimationFrame(raf);
  const t0 = performance.now(); let lt = t0;
  const frame = (t) => {
    const dt = Math.min(32, t - lt) / 16; lt = t;
    g.clearRect(0, 0, W, H); let alive = 0;
    for (const p of P) {
      p.vy += 0.33 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y > H + 20) continue; alive++;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c;
      if (p.rect) g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); else { g.beginPath(); g.arc(0, 0, p.s / 3, 0, 7); g.fill(); }
      g.restore();
    }
    if (alive && t - t0 < 4500) raf = requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
  };
  raf = requestAnimationFrame(frame);
}

export function floatText(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'floater ' + cls; el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

let toastT = 0;
export function toast(msg) {
  const el = document.getElementById('toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2400);
}
