// Ядро тренажёра ударений: гласные, разбор своих слов, генерация ошибок, интервальные повторения.

export const DAY = 864e5;
export const INTERVALS = [0, 1, 2, 4, 8, 16];
// Максимальный уровень, до которого поднимает задание данного типа.
// Узнавание (выбор) не может «выучить» слово — только самостоятельная постановка ударения.
export const CAP = { learn: 1, pick: 2, tf: 2, pron: 3, tap: 5 };

export const VOWELS = 'аеёиоуыэюяАЕЁИОУЫЭЮЯ';
export const isVowel = (ch) => VOWELS.includes(ch);

export const CATS = {
  verbs:   { name: 'Глаголы' },
  plurals: { name: 'Множественное число' },
  nouns:   { name: 'Существительные' },
  pron:    { name: 'Произношение [ ]' },
  double:  { name: 'Двойное ударение' },
  yo:      { name: 'С буквой Ё' },
};

export const shuffle = (a) => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.random() * (i + 1) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const pick = (a) => a[Math.random() * a.length | 0];

export function vowelIndices(text) {
  const out = [];
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) if (isVowel(chars[i])) out.push(i);
  return out;
}

// Форматирует слово со знаком ударения (комбинирующий акут U+0301) на указанном индексе (или всех ударных)
export function markStress(text, idx) {
  const chars = [...text];
  const targets = Array.isArray(idx) ? new Set(idx) : new Set([idx]);
  return chars.map((ch, i) => (targets.has(i) && ch !== 'ё' && ch !== 'Ё' ? ch + '\u0301' : ch)).join('');
}

// Разбор пользовательской строки:
// звони'т | 📞 | Ударение на И | [помета]
// Для двойного ударения: тво'ро'г | 🥣 | Допустимы оба варианта
export function parseStressInput(src) {
  let text = '';
  const stress = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'") {
      if (text.length > 0 && isVowel(text[text.length - 1])) stress.push(text.length - 1);
      continue;
    }
    if (ch === '\u0301') {
      if (text.length > 0 && isVowel(text[text.length - 1])) stress.push(text.length - 1);
      continue;
    }
    text += ch;
  }
  const uniq = [...new Set(stress)].sort((a, b) => a - b);
  return { text: text.trim(), stress: uniq };
}

export function parseCustom(text) {
  return String(text || '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(l => {
      const parts = l.split('|').map(s => (s || '').trim());
      const parsed = parseStressInput(parts[0] || '');
      if (!parsed.text || !parsed.stress.length) return null;
      const cats = ['custom'];
      if (parsed.stress.length > 1) cats.push('double');
      const pron = parts[3] && /^\[.+\]$/.test(parts[3]) ? parts[3] : '';
      if (pron) cats.push('pron');
      return {
        base: parsed.text,
        text: parsed.text,
        stress: parsed.stress,
        form: parsed.stress.length > 1 ? '2 варианта' : 'своё слово',
        pron,
        emoji: parts[1] || '📝',
        hint: parts[2] || '',
        note: '',
        cats,
        custom: true,
      };
    })
    .filter(Boolean);
}

export function buildWords(raw, custom = []) {
  const out = [];
  const seen = new Set();
  const add = (r, isCustom) => {
    if (!r || !r.text) return;
    const id = r.id || r.text;
    if (seen.has(id)) return;
    seen.add(id);
    const vowels = vowelIndices(r.text);
    const stress = [...new Set(r.stress || [])].filter(i => vowels.includes(i)).sort((a, b) => a - b);
    if (!stress.length) return;
    const cats = [...new Set(r.cats || [])];
    if (stress.length > 1 && !cats.includes('double')) cats.push('double');
    out.push({
      id,
      base: r.base || r.text,
      text: r.text,
      stress,
      vowels,
      form: r.form || '',
      pron: r.pron || '',
      pronQ: r.pronQ || null,
      emoji: r.emoji || '📝',
      hint: r.hint || '',
      note: r.note || '',
      cats,
      custom: !!isCustom,
      letter: r.text[0].toUpperCase(),
      isDouble: stress.length > 1,
      hasYo: /[ёЁ]/.test(r.text),
    });
  };
  raw.forEach(r => add(r, false));
  custom.forEach(r => add(r, true));
  return out;
}

// Возвращает все неверные позиции ударения в слове
export function wrongStressIndices(w) {
  const ok = new Set(w.stress);
  return w.vowels.filter(i => !ok.has(i));
}

// Генерация вариантов для режима «Найди верное»
// Для слов с 2 гласными вернёт 2 варианта; для 3+ — до 4 вариантов.
export function stressChoices(w, max = 4) {
  const rightIdx = pick(w.stress);
  const wrongs = shuffle(wrongStressIndices(w)).slice(0, max - 1);
  const opts = shuffle([
    { idx: rightIdx, ok: true, label: markStress(w.text, rightIdx) },
    ...wrongs.map(idx => ({ idx, ok: false, label: markStress(w.text, idx) })),
  ]);
  return opts;
}

// Проверка ответа в режиме постановки ударения
export function checkStress(w, chosenIdx) {
  const ok = w.stress.includes(chosenIdx);
  return { ok, chosenIdx, expected: w.stress };
}

// ---------- Интервальные повторения (Лейтнер) ----------
export function blank() {
  return { lvl: 0, due: 0, seen: 0, ok: 0, bad: 0, streak: 0, last: 0, fix: 0, lastBad: 0 };
}

export function review(st, ok, type, o = {}) {
  const now = o.now || Date.now();
  const res = { leveled: false, fixed: false };
  st.seen++;
  st.last = now;
  if (ok) {
    st.ok++;
    st.streak++;
    const cap = CAP[type] ?? 2;
    const allow = o.allowUp !== false;
    if (o.hinted) {
      if (st.due <= now) st.due = now + DAY / 2;
    } else if (allow && st.lvl < cap) {
      st.lvl++;
      res.leveled = true;
      st.due = now + INTERVALS[st.lvl] * DAY * (o.slow ? 0.5 : 1);
    } else if (allow && type === 'tap' && st.lvl >= 5) {
      st.due = now + 30 * DAY;
    } else if (st.due <= now) {
      st.due = now + DAY;
    }
    if (st.fix && st.streak >= 2 && (type === 'tap' || type === 'pron')) {
      st.fix = 0;
      res.fixed = true;
    }
  } else {
    st.bad++;
    st.streak = 0;
    st.lastBad = now;
    st.lvl = Math.max(0, st.lvl - (['tap', 'learn', 'pron'].includes(type) ? 2 : 1));
    st.due = now;
    st.fix = 1;
  }
  return res;
}
