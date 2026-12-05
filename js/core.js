// Ядро: разбор слов, генерация ошибок, сравнение ответов, интервальные повторения.

export const DAY = 864e5;
// Интервалы (дни) для уровней 1..5 после верного ответа
export const INTERVALS = [0, 1, 2, 4, 8, 16];
// Максимальный уровень, до которого поднимает задание данного типа.
// Узнавание (выбор) не может «выучить» слово — только письмо по памяти.
export const CAP = { learn: 1, gap: 2, pick: 2, tf: 2, build: 3, type: 5 };

export const CATS = {
  oa:     { name: 'Безударные О и А' },
  ei:     { name: 'Безударные Е, И, Я' },
  pair:   { name: 'Парные согласные' },
  dbl:    { name: 'Двойные согласные' },
  soft:   { name: 'Мягкий знак' },
  silent: { name: 'Непроизносимые согласные' },
  cap:    { name: 'Большая буква' },
  other:  { name: 'Ё, У и другие' },
};

const ALT = {
  'а': ['о'], 'о': ['а'], 'е': ['и'], 'и': ['е'], 'я': ['е', 'и'], 'ё': ['о'], 'у': ['о'], 'ы': ['и'], 'ю': ['у'], 'э': ['е'],
  'кк': ['к'], 'лл': ['л'], 'мм': ['м'], 'сс': ['с'], 'нн': ['н'], 'пп': ['п'], 'тт': ['т'], 'рр': ['р'], 'фф': ['ф'], 'жж': ['ж'],
  'г': ['к'], 'д': ['т'], 'з': ['с'], 'в': ['ф'], 'к': ['г'], 'б': ['п'], 'ж': ['ш'], 'т': ['д'], 'с': ['з'], 'п': ['б'], 'ш': ['ж'], 'ф': ['в'],
  'ст': ['с'], 'зд': ['з'], 'нт': ['н'], 'вств': ['ств'], 'лнц': ['нц'], 'рдц': ['рц'],
};

export const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (a) => a[Math.random() * a.length | 0];

export function catOf(ans) {
  if (/^[А-ЯЁ]/.test(ans)) return 'cap';
  if (ans.length === 2 && ans[0] === ans[1]) return 'dbl';
  if (ans === 'ь' || ans === 'ъ') return 'soft';
  if (ans.length >= 2) return 'silent';
  if ('ао'.includes(ans)) return 'oa';
  if ('еияэ'.includes(ans)) return 'ei';
  if ('бвгджзкпстфш'.includes(ans)) return 'pair';
  return 'other';
}

function defaultAlts(ans, nextCh) {
  if (ans === 'ь') return /[яюеёи]/.test(nextCh || '') ? ['', 'ъ'] : [''];
  if (ALT[ans]) return ALT[ans];
  const lo = ans.toLowerCase();
  if (ans !== lo) return [lo];
  return [];
}

// Свои слова без разметки: все безударные а/о/е/и/я и двойные согласные считаем трудными
export function autoMark(src) {
  let out = '';
  const ch = [...src];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if ('аоеия'.includes(c) && ch[i + 1] !== "'") { out += `[${c}]`; continue; }
    if (/[бвгджзклмнпрстфхцчшщ]/.test(c) && ch[i + 1] === c) { out += `[${c}${c}]`; i++; continue; }
    out += c;
  }
  return out;
}

export function parseWord(src) {
  let text = '';
  const groups = [], stress = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '[') {
      const j = src.indexOf(']', i);
      if (j === -1) continue;
      let inner = src.slice(i + 1, j), alts = null;
      if (inner.includes('|')) { const p = inner.split('|'); inner = p[0]; alts = p.slice(1); }
      if (inner) {
        const nextCh = src[j + 1] === "'" ? src[j + 2] : src[j + 1];
        groups.push({ start: text.length, ans: inner, alts: alts || defaultAlts(inner, nextCh) });
        text += inner;
      }
      i = j; continue;
    }
    if (ch === ']') continue;
    if (ch === "'") { if (text.length > 0) stress.push(text.length - 1); continue; }
    text += ch;
  }
  for (const g of groups) { g.end = g.start + g.ans.length; g.cat = catOf(g.ans); }
  return { text, groups, stress };
}

export function parseCustom(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => { const [w, e, h] = l.split('|').map(s => (s || '').trim()); return [w, e, h]; })
    .filter(r => r[0] && /[а-яё]/i.test(r[0]));
}

export function buildWords(raw, custom = []) {
  const out = [], seen = new Set();
  const add = ([src, emoji, hint], isCustom) => {
    if (!src.includes('[')) src = autoMark(src);
    const p = parseWord(src);
    if (!p.text || seen.has(p.text)) return;
    seen.add(p.text);
    out.push({
      id: p.text, ...p, emoji: emoji || '📝', hint: hint || '', custom: isCustom,
      letter: p.text[0].toUpperCase(),
      cats: [...new Set(p.groups.map(g => g.cat))],
    });
  };
  raw.forEach(r => add(r, false));
  custom.forEach(r => add(r, true));
  return out;
}

export function spell(w, subs = {}) {
  let out = '', pos = 0;
  w.groups.forEach((g, i) => { out += w.text.slice(pos, g.start) + (i in subs ? subs[i] : g.ans); pos = g.end; });
  return out + w.text.slice(pos);
}

const VSWAP = { 'а': ['о'], 'о': ['а'], 'е': ['и'], 'и': ['е'], 'я': ['е'] };
function extraSwaps(w, bases) {
  const chars = [...w.text];
  const inG = new Set(); w.groups.forEach(g => { for (let k = g.start; k < g.end; k++) inG.add(k); });
  const vIdx = chars.map((_, i) => i).filter(i => !inG.has(i) && !w.stress.includes(i) && VSWAP[chars[i]]);
  const vList = [];
  for (const i of vIdx) for (const r of VSWAP[chars[i]]) {
    const a = chars.slice(); a[i] = r; vList.push(a.join(''));
  }
  const combo = [];
  for (const b of bases) {
    const bc = [...b];
    if (bc.length !== chars.length) continue;
    for (const i of vIdx) for (const r of VSWAP[chars[i]]) {
      if (bc[i] === chars[i]) { const a = bc.slice(); a[i] = r; combo.push(a.join('')); }
    }
  }
  const cons = chars.map((_, i) => i).filter(i => /[бвгджзклмнпрстфхцчшщ]/.test(chars[i]) && chars[i - 1] !== chars[i] && chars[i + 1] !== chars[i]);
  const innerCons = cons.filter(i => i > 0 && i < chars.length - 1);
  const outerCons = cons.filter(i => i === 0 || i === chars.length - 1);
  const dbl = [...shuffle(innerCons), ...shuffle(outerCons)].map(i => { const a = chars.slice(); a.splice(i, 0, a[i]); return a.join(''); });
  return [...shuffle(vList), ...shuffle(combo), ...dbl];
}

// Правдоподобные ошибочные написания: сначала одна ошибка в трудном месте, потом две, затем запасные
export function misspellings(w, n = 3) {
  const out = new Set(), singles = [];
  w.groups.forEach((g, i) => g.alts.forEach(a => singles.push({ [i]: a })));
  const pairs = [];
  for (let a = 0; a < singles.length; a++) for (let b = a + 1; b < singles.length; b++) {
    if (Object.keys(singles[a])[0] !== Object.keys(singles[b])[0]) pairs.push({ ...singles[a], ...singles[b] });
  }
  const singleWords = [];
  for (const sub of shuffle(singles)) {
    const s = spell(w, sub);
    if (s !== w.text) { singleWords.push(s); out.add(s); }
    if (out.size >= n) return [...out].slice(0, n);
  }
  for (const sub of shuffle(pairs)) {
    const s = spell(w, sub); if (s !== w.text) out.add(s);
    if (out.size >= n) return [...out].slice(0, n);
  }
  for (const s of extraSwaps(w, singleWords)) {
    if (s !== w.text) out.add(s);
    if (out.size >= n) break;
  }
  return [...out].slice(0, n);
}

export function norm(s, strictYo) {
  s = String(s).replace(/\s+/g, ' ').trim();
  if (!strictYo) s = s.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  return s;
}

// Выравнивание (Левенштейн) — показывает, какие буквы перепутаны/пропущены/лишние
export function align(a, b, caseSens) {
  const A = [...a], B = [...b];
  const eq = (x, y) => caseSens ? x === y : x.toLowerCase() === y.toLowerCase();
  const n = A.length, m = B.length;
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (eq(A[i - 1], B[j - 1]) ? 0 : 1));
  const ops = []; let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (eq(A[i - 1], B[j - 1]) ? 0 : 1)) {
      ops.push({ t: eq(A[i - 1], B[j - 1]) ? 'eq' : 'sub', a: A[i - 1], b: B[j - 1], ti: i - 1 }); i--; j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { ops.push({ t: 'del', a: A[i - 1], ti: i - 1 }); i--; }
    else { ops.push({ t: 'ins', b: B[j - 1], ti: i }); j--; }
  }
  return ops.reverse();
}

export function failedGroups(w, ops) {
  const bad = new Set(); let other = false;
  for (const o of ops) {
    if (o.t === 'eq') continue;
    let hit = false;
    w.groups.forEach((g, gi) => {
      const edge = ['dbl', 'soft', 'silent'].includes(g.cat);
      const inR = o.t === 'ins'
        ? (o.ti > g.start && o.ti < g.end) || (edge && (o.ti === g.start || o.ti === g.end))
        : (o.ti >= g.start && o.ti < g.end);
      if (inR) { bad.add(gi); hit = true; }
    });
    if (!hit) other = true;
  }
  return { groups: [...bad], other };
}

export function check(w, input, strictYoSetting) {
  const strict = strictYoSetting || w.groups.some(g => /ё/i.test(g.ans));
  const cs = /[А-ЯЁ]/.test(w.text);
  const a = norm(w.text, strict), b = norm(input, strict);
  const ok = cs ? a === b : a.toLowerCase() === b.toLowerCase();
  const ops = align(a, b, cs);
  const fg = failedGroups(w, ops);
  return { ok, ops, failedGroups: fg.groups, other: fg.other, typed: input };
}

// ---------- Интервальные повторения ----------
export function blank() { return { lvl: 0, due: 0, seen: 0, ok: 0, bad: 0, streak: 0, last: 0, fix: 0, lastBad: 0 }; }

export function review(st, ok, type, o = {}) {
  const now = o.now || Date.now();
  const res = { leveled: false, fixed: false };
  st.seen++; st.last = now;
  if (ok) {
    st.ok++; st.streak++;
    const cap = CAP[type] ?? 2;
    const allow = o.allowUp !== false;
    if (o.hinted) { if (st.due <= now) st.due = now + DAY / 2; }
    else if (allow && st.lvl < cap) {
      st.lvl++; res.leveled = true;
      st.due = now + INTERVALS[st.lvl] * DAY * (o.slow ? 0.5 : 1);
    } else if (allow && type === 'type' && st.lvl >= 5) { st.due = now + 30 * DAY; }
    else if (st.due <= now) { st.due = now + DAY; }
    if (st.fix && st.streak >= 2 && (type === 'type' || type === 'build')) { st.fix = 0; res.fixed = true; }
  } else {
    st.bad++; st.streak = 0; st.lastBad = now;
    st.lvl = Math.max(0, st.lvl - (['type', 'build', 'learn'].includes(type) ? 2 : 1));
    st.due = now; st.fix = 1;
  }
  return res;
}
