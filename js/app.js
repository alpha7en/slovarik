// Словарик — тренажёр ударений и произношения
import { WORDS_RAW, WORD_GROUPS } from './words.js';
import * as C from './core.js';
import { sfx, tts, confetti, vibrate, floatText, toast, audio } from './fx.js';

const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const pw = (n, a, b, c) => `${n} ${plural(n, a, b, c)}`;

/* =========================== Состояние =========================== */
const KEY = 'slovarik.stress.v1';
const LEGACY_KEY = 'slovarik.v1';
const DEF = { sound: true, voice: true, rate: 0.85, showForm: true, sessionSize: 15, newPerSession: 5, dailyGoal: 100, haptic: true, theme: 'leopard' };
function fresh() {
  return {
    v: 1, words: {}, xp: 0, days: {}, ach: {}, best: { blitz: 0, survival: 0 },
    tot: { sessions: 0, answers: 0, correct: 0, fixed: 0, bestCombo: 0, exams: 0 },
    cats: {}, settings: { ...DEF }, custom: '', last: {}, intro: false,
  };
}
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
function hydrateState(s) {
  const f = fresh();
  if (!isObj(s) || s.v !== 1) return f;
  const settings = { ...DEF, ...(isObj(s.settings) ? s.settings : {}) };
  if (!(Number(settings.dailyGoal) > 0)) settings.dailyGoal = DEF.dailyGoal;
  if (!(Number(settings.sessionSize) > 0)) settings.sessionSize = DEF.sessionSize;
  if (!(Number(settings.newPerSession) > 0)) settings.newPerSession = DEF.newPerSession;
  if (!(Number(settings.rate) > 0)) settings.rate = DEF.rate;
  if (!['leopard', 'soft', 'classic'].includes(settings.theme)) settings.theme = DEF.theme;
  return {
    ...f,
    words: isObj(s.words) ? s.words : {},
    xp: Number.isFinite(s.xp) && s.xp >= 0 ? s.xp : 0,
    days: isObj(s.days) ? s.days : {},
    ach: isObj(s.ach) ? s.ach : {},
    best: { ...f.best, ...(isObj(s.best) ? s.best : {}) },
    tot: { ...f.tot, ...(isObj(s.tot) ? s.tot : {}) },
    cats: isObj(s.cats) ? s.cats : {},
    settings,
    custom: typeof s.custom === 'string' ? s.custom : '',
    last: isObj(s.last) ? s.last : {},
    intro: !!s.intro,
  };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return hydrateState(JSON.parse(raw));
    // Перенос только настроек оформления/звука из старой версии словарика
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const old = JSON.parse(legacy);
      const f = fresh();
      if (isObj(old?.settings)) {
        for (const k of ['sound', 'voice', 'rate', 'haptic', 'dailyGoal', 'theme', 'sessionSize', 'newPerSession']) {
          if (k in old.settings) f.settings[k] = old.settings[k];
        }
      }
      return hydrateState(f);
    }
  } catch (e) {}
  return fresh();
}
let S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const cfg = () => S.settings;
sfx.on = cfg().sound;
function applyTheme() {
  const t = cfg().theme || 'leopard';
  document.documentElement.dataset.theme = t;
  const light = document.querySelector('meta[name="theme-color"][media*="light"]');
  const dark = document.querySelector('meta[name="theme-color"][media*="dark"]');
  if (light) light.content = t === 'classic' ? '#F4EFE6' : '#F4E5CD';
  if (dark) dark.content = t === 'classic' ? '#14171D' : '#1E1510';
}
applyTheme();

let W = [], byId = new Map(), groupByBase = new Map();
function rebuild() {
  W = C.buildWords(WORDS_RAW, C.parseCustom(S.custom));
  byId = new Map(W.map(w => [w.id, w]));
  groupByBase = new Map(WORD_GROUPS.map(g => [g.base, g.family]));
}
rebuild();
const st = id => S.words[id] || (S.words[id] = C.blank());
const peek = id => S.words[id];

function status(id) {
  const s = peek(id);
  if (!s || !s.seen) return 'new';
  if (s.lvl >= 5) return 'master';
  if (s.lvl >= 3) return 'known';
  return 'learn';
}
function counts() { const c = { new: 0, learn: 0, known: 0, master: 0 }; W.forEach(w => c[status(w.id)]++); return c; }
function weakness(w) {
  const s = peek(w.id); if (!s || !s.seen) return 0.4;
  return (s.bad + 1) / (s.ok + s.bad + 2) + (5 - s.lvl) * 0.05 + (s.fix ? 0.3 : 0);
}
const isDue = (w, now = Date.now()) => { const s = peek(w.id); return !!(s && s.seen && s.due <= now); };

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function streak() {
  let n = 0; const d = new Date();
  if (!S.days[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (S.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function addXP(x) { if (!x) return; S.xp += x; const k = dayKey(); S.days[k] = (S.days[k] || 0) + x; }
const TITLES = ['Новичок', 'Ученик', 'Старательный ученик', 'Знаток ударений', 'Грамотный оратор', 'Мастер орфоэпии', 'Словесный гуру', 'Диктор', 'Академик'];
function levelInfo(xp) {
  let L = 1, need = 100, base = 0;
  while (xp >= base + need) { base += need; L++; need = 100 * L; }
  return { L, cur: xp - base, need, title: TITLES[Math.min(L - 1, TITLES.length - 1)] };
}

/* =========================== Справочники =========================== */
// Старые орфографические режимы (вставь букву, собери слово, диктант) скрыты — сейчас работаем только с ударениями и произношением.
const MODES = {
  learn:    { ic: '👀', name: 'Знакомство',      desc: 'Посмотри, закрой, поставь', long: 'Сначала рассмотри ударный слог, форму и помету произношения. Потом закрой и поставь ударение по памяти.' },
  tap:      { ic: '🎯', name: 'Поставь ударение', desc: 'Нажми на ударную гласную',  long: 'Нажми прямо на ударную гласную в слове. Для слов вроде «тво́рог / творо́г» принимаются оба варианта.' },
  pick:     { ic: '🔍', name: 'Найди верное',    desc: 'Выбери верное ударение',    long: 'Выбери правильный вариант ударения из предложенных.' },
  pron:     { ic: '🗣️', name: 'Произношение',    desc: 'Твёрдое [т], [шн], [шт]',   long: 'Тренируй трудные согласные и сочетания: [т] или [т’], [шн] или [чн], [шт], [сэ].' },
  blitz:    { ic: '⚡', name: 'Блиц 60 с',       desc: 'Верно или ошибка?',         long: '60 секунд: быстро решай, верно ли стоит ударение. Ошибка — короткая пауза.' },
  survival: { ic: '❤️', name: 'Выживание',       desc: '3 жизни, всё сложнее',      long: 'Задания усложняются от знакомства к постановке ударения без подсказок. Три ошибки — конец.' },
  exam:     { ic: '📝', name: 'Контрольная',     desc: 'Тест с оценкой',            long: 'Как настоящий зачёт по ударениям: без подсказок и проверки до конца. В конце — оценка 5/4/3/2.' },
};
const EXTRA_MODES = {
  smart:    { ic: '🧠', name: 'Умная тренировка' },
  mistakes: { ic: '🩹', name: 'Работа над ошибками' },
  word:     { ic: '🎯', name: 'Тренировка слова' },
  focus:    { ic: '🎯', name: 'Тренировка темы' },
};
const modeInfo = m => MODES[m] || EXTRA_MODES[m];
const SRC = [['all', 'Все'], ['cats', 'Темы'], ['letters', 'По буквам'], ['weak', 'Трудные'], ['unlearned', 'Не выучены'], ['due', 'Пора повторить']];
const ORD = [['random', 'Вперемешку'], ['interleave', 'Чередуя темы'], ['hard', 'Сначала трудные'], ['stale', 'Давно не было'], ['alpha', 'По алфавиту']];
const XP = { learn: 3, pick: 4, pron: 6, tap: 8, tf: 2 };
const PRAISE = ['Верно!', 'Отлично!', 'Супер!', 'Так держать!', 'Молодец!', 'Точно!', 'Безупречно!', 'Здорово!'];
const GRADE_TXT = { 5: 'Отлично!', 4: 'Хорошо!', 3: 'Неплохо, но надо подтянуть', 2: 'Нужно повторить' };
const ACH = [
  { id: 'first', ic: '🚀', name: 'Первый шаг', desc: 'Пройди первую тренировку' },
  { id: 'combo10', ic: '🔥', name: 'В ударе', desc: '10 верных ответов подряд' },
  { id: 'combo25', ic: '☄️', name: 'Неудержимый', desc: '25 верных ответов подряд' },
  { id: 'streak3', ic: '📅', name: 'Три дня подряд', desc: 'Занимайся 3 дня подряд' },
  { id: 'streak7', ic: '🗓️', name: 'Неделя', desc: '7 дней без пропусков' },
  { id: 'streak30', ic: '🏆', name: 'Месяц силы', desc: '30 дней без пропусков' },
  { id: 'know10', ic: '⭐', name: 'Десятка', desc: 'Выучи 10 форм' },
  { id: 'know30', ic: '🌟', name: 'Тридцатка', desc: 'Выучи 30 форм' },
  { id: 'master', ic: '👑', name: 'Мастер ударений', desc: 'Все слова — на уровне мастера' },
  { id: 'exam5', ic: '🎓', name: 'Отличник', desc: '«5» за контрольную из 10+ слов' },
  { id: 'blitz20', ic: '⚡', name: 'Молния', desc: '20+ очков в блице' },
  { id: 'surv25', ic: '🛡️', name: 'Непотопляемый', desc: '25+ слов в выживании' },
  { id: 'fix10', ic: '🩹', name: 'Над ошибками', desc: 'Исправь 10 трудных слов' },
  { id: 'xp1000', ic: '💎', name: 'Тысячник', desc: 'Набери 1000 XP' },
];

const pronPool = () => W.filter(w => w.pronQ);

/* =========================== UI-состояние =========================== */
let view = 'home', sheet = null, session = null, result = null;
const wf = { filter: 'all', q: '' };

/* =========================== Рендер =========================== */
function render() {
  const sh = document.querySelector('.sheet'); const shTop = sh ? sh.scrollTop : 0;
  let html;
  if (view === 'session') html = sessionHTML();
  else if (view === 'result') html = resultHTML();
  else html = ({ home: homeHTML, words: wordsHTML, stats: statsHTML, settings: settingsHTML }[view])() + tabbarHTML();
  if (sheet) html += sheetHTML();
  $app.innerHTML = html;
  document.body.classList.toggle('lock', !!sheet || view === 'session');
  const sh2 = document.querySelector('.sheet'); if (sh2 && !sheet.anim) sh2.scrollTop = shTop;
  if (sheet) sheet.anim = false;
}
function go(v) { view = v; sheet = null; render(); window.scrollTo(0, 0); if (v !== 'home') pushNav(); }

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  words: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
function tabbarHTML() {
  const t = [['home', 'Главная'], ['words', 'Слова'], ['stats', 'Прогресс'], ['settings', 'Настройки']];
  return `<nav class="tabbar">${t.map(([k, l]) => `<button class="tab ${view === k ? 'on' : ''}" data-a="tab" data-v="${k}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg><span>${l}</span></button>`).join('')}</nav>`;
}

/* ---------- Отображение слова с ударением ---------- */
function fitSize(len, max = 48, width = 320) { return Math.max(22, Math.min(max, Math.floor(width / (len * 0.62)))); }
function wordView(w, o = {}) {
  const chars = [...w.text];
  const targets = new Set(o.stressIdx !== undefined ? (Array.isArray(o.stressIdx) ? o.stressIdx : [o.stressIdx]) : w.stress);
  const wrongSet = new Set(o.wrongIdx !== undefined ? [o.wrongIdx] : []);
  let html = '';
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k];
    if (ch === ' ') { html += '<span class="sp"> </span>'; continue; }
    const cls = [];
    if (targets.has(k)) {
      cls.push('hard');
      if (ch !== 'ё' && ch !== 'Ё') cls.push('st');
    } else if (wrongSet.has(k)) {
      cls.push('badv');
      if (ch !== 'ё' && ch !== 'Ё') cls.push('st');
    }
    html += cls.length ? `<span class="${cls.join(' ')}">${esc(ch)}</span>` : esc(ch);
  }
  return `<div class="word ${o.cls || ''}" style="font-size:${o.size || fitSize(chars.length, o.max)}px">${html}</div>`;
}
function displayStressed(w, o = {}) {
  if (w.isDouble && !o.single) {
    return `<div class="dual-words">${wordView(w, { ...o, stressIdx: w.stress[0] })}<span class="dual-or">или</span>${wordView(w, { ...o, stressIdx: w.stress[1] })}</div>`;
  }
  return wordView(w, o);
}
function tappableWordHTML(w, chosen = null, locked = false) {
  const chars = [...w.text];
  const size = fitSize(chars.length, 46, 300);
  const vList = w.vowels;
  const html = chars.map((ch, i) => {
    if (!C.isVowel(ch)) return `<span class="cons">${esc(ch)}</span>`;
    const num = vList.indexOf(i) + 1;
    const isChosen = chosen === i;
    const isRight = w.stress.includes(i);
    let cls = 'vw';
    if (locked && isChosen) cls += isRight ? ' ok' : ' bad';
    else if (locked && isRight) cls += ' reveal';
    else if (isChosen) cls += ' on';
    return `<button class="${cls}" data-a="tapV" data-i="${i}" ${locked ? 'disabled' : ''} aria-label="гласная ${num}: ${esc(ch)}"><span>${esc(ch)}</span><small>${num}</small></button>`;
  }).join('');
  return `<div class="tapword" style="font-size:${size}px">${html}</div>`;
}
function badgesHTML(w, o = {}) {
  const out = [];
  if (w.form && o.form !== false) out.push(`<span class="mbadge form">${esc(w.form)}</span>`);
  if (w.pron && o.pron !== false) out.push(`<span class="mbadge pron">${esc(w.pron)}</span>`);
  if (w.isDouble && o.double !== false) out.push(`<span class="mbadge dbl">2 варианта</span>`);
  if (w.note && o.note) out.push(`<span class="mbadge note">${esc(w.note)}</span>`);
  return out.length ? `<div class="mbadges">${out.join('')}</div>` : '';
}
function ring(p, label, size = 64) {
  const r = 26, c = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" class="rb"/><circle cx="32" cy="32" r="${r}" class="rf ${p >= 1 ? 'full' : ''}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, p))}"/></svg><span>${label}</span></div>`;
}
function stackBar(c) {
  const t = W.length || 1;
  return `<div class="stack">${['master', 'known', 'learn'].map(k => c[k] ? `<i class="s-${k}" style="width:${c[k] / t * 100}%"></i>` : '').join('')}</div>`;
}
const STATUS_NAME = { new: 'новые', learn: 'учу', known: 'знаю', master: 'мастер' };
function legend(c) { return `<div class="legend">${['master', 'known', 'learn', 'new'].map(k => `<span><i class="s-${k}"></i>${STATUS_NAME[k]} ${c[k]}</span>`).join('')}</div>`; }
const dots = lvl => `<span class="dots">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('')}</span>`;

/* =========================== Главная =========================== */
function homeHTML() {
  const c = counts(), now = Date.now();
  const due = W.filter(w => isDue(w, now)).length;
  const fix = W.filter(w => peek(w.id)?.fix).length;
  const L = levelInfo(S.xp), today = S.days[dayKey()] || 0, goal = cfg().dailyGoal, sk = streak();
  const newN = Math.min(c.new, cfg().newPerSession);
  const sub = [due ? `${pw(due, 'форма', 'формы', 'форм')} к повторению` : (c.new === W.length ? 'Начни отсюда' : 'Повторять пока нечего'), newN ? `${newN} ${plural(newN, 'новая', 'новых', 'новых')}` : ''].filter(Boolean).join(' · ');
  const learned = c.known + c.master;
  return `<main class="screen">
    <header class="top">
      <div class="brand"><div class="logo">А́</div><div><b>Словарик</b><small>Ударения · ${pw(W.length, 'слово', 'слова', 'слов')}</small></div></div>
      <div class="pill streak ${today > 0 ? 'lit' : ''}" title="Дней подряд">🔥 <b>${sk}</b></div>
    </header>
    <section class="card hero">
      ${ring(today / goal, `<b>${today}</b><small>из ${goal}</small>`, 72)}
      <div class="hero-txt">
        <small class="muted">Уровень ${L.L}</small>
        <b class="title">${L.title}</b>
        <div class="bar"><i style="width:${L.cur / L.need * 100}%"></i></div>
        <small class="muted">${S.xp} XP · до уровня ${L.L + 1} ещё ${L.need - L.cur}</small>
      </div>
    </section>
    ${!S.intro ? `<section class="card intro">
      <b>Как запоминать ударения надолго</b>
      <ol><li>Каждый день — «Умная тренировка», 5–10 минут.</li><li>Слово считается выученным, когда ты сам <b>ставишь ударение</b> по памяти.</li><li>Слова вроде <b>тво́рог / творо́г</b> принимают оба варианта, а пометы <b>[шн]</b>, <b>[т]</b> тренируются отдельно.</li></ol>
      <div class="row-btns"><button class="btn small" data-a="introOk">Понятно</button><button class="btn small ghost" data-a="about">Почему так?</button></div>
    </section>` : ''}
    <button class="cta" data-a="smart">
      <span class="cta-ic">${cfg().theme === 'classic' ? '🧠' : '🐆'}</span>
      <span class="cta-t"><b>Умная тренировка</b><small>${sub}</small></span>
      <span class="cta-go">›</span>
    </button>
    ${fix ? `<button class="card fixbar" data-a="mistakes"><span class="fx-ic">🩹</span><span class="cta-t"><b>Работа над ошибками</b><small>${pw(fix, 'слово ждёт', 'слова ждут', 'слов ждут')} исправления</small></span><span class="cta-go">›</span></button>` : ''}
    <section class="card mastery" data-a="tab" data-v="words">
      <div class="mrow"><b>Выучено ${learned} из ${W.length}</b><small class="muted">${W.length ? Math.round(learned / W.length * 100) : 0}%</small></div>
      ${stackBar(c)}${legend(c)}
    </section>
    <h3 class="sec">Режимы</h3>
    <div class="modes">${Object.entries(MODES).map(([k, m]) => `<button class="mode" data-a="mode" data-m="${k}"><span class="mi">${m.ic}</span><b>${m.name}</b><small>${m.desc}</small>${k === 'blitz' && S.best.blitz ? `<em>рекорд ${S.best.blitz}</em>` : ''}${k === 'survival' && S.best.survival ? `<em>рекорд ${S.best.survival}</em>` : ''}${k === 'pron' ? `<em>${pronPool().length} сл.</em>` : ''}</button>`).join('')}</div>
  </main>`;
}

/* =========================== Слова =========================== */
function wordsHTML() {
  const c = counts();
  const F = [
    ['all', `Все ${W.length}`],
    ['pron', `Произношение ${pronPool().length}`],
    ['new', `Новые ${c.new}`],
    ['learn', `Учу ${c.learn}`],
    ['known', `Знаю ${c.known}`],
    ['master', `Мастер ${c.master}`],
    ['hard', 'Трудные'],
  ];
  return `<main class="screen">
    <header class="top"><h1>Словарь ударений</h1></header>
    <input class="search" id="wq" type="search" placeholder="Найти слово…" value="${esc(wf.q)}" autocomplete="off" autocorrect="off" spellcheck="false">
    <div class="chips scroll">${F.map(([k, l]) => `<button class="chip ${wf.filter === k ? 'on' : ''}" data-a="wf" data-v="${k}">${l}</button>`).join('')}</div>
    <div id="wlist">${wordListHTML()}</div>
  </main>`;
}
function wordListHTML() {
  const q = wf.q.trim().toLowerCase().replace(/ё/g, 'е');
  let list = W.filter(w => !q || w.text.toLowerCase().replace(/ё/g, 'е').includes(q) || w.base.toLowerCase().replace(/ё/g, 'е').includes(q));
  if (wf.filter === 'hard') list = list.filter(w => { const s = peek(w.id); return s && s.seen && (s.fix || s.bad > 0); }).sort((a, b) => weakness(b) - weakness(a));
  else if (wf.filter === 'pron') list = list.filter(w => w.pron);
  else if (wf.filter !== 'all') list = list.filter(w => status(w.id) === wf.filter);
  if (wf.filter !== 'hard') list.sort((a, b) => a.base.localeCompare(b.base, 'ru'));
  if (!list.length) return '<p class="empty">Здесь пока пусто</p>';
  let html = '', cur = '';
  for (const w of list) {
    if (wf.filter !== 'hard' && w.base !== cur) {
      cur = w.base;
      const fam = groupByBase.get(cur);
      const label = fam ? fam.join(', ') : cur;
      html += `<div class="lhead">${esc(label)}</div>`;
    }
    const s = peek(w.id), stt = status(w.id);
    const wordHtml = w.isDouble
      ? `<span class="dual-inline">${wordView(w, { size: 18, cls: 'inline', stressIdx: w.stress[0] })} / ${wordView(w, { size: 18, cls: 'inline', stressIdx: w.stress[1] })}</span>`
      : wordView(w, { size: 19, cls: 'inline' });
    html += `<button class="wrow st-${stt}" data-a="word" data-id="${esc(w.id)}"><span class="we">${esc(w.emoji)}</span><span class="wt">${wordHtml}<span class="wmeta">${w.form ? esc(w.form) : ''}${w.pron ? ` <b>${esc(w.pron)}</b>` : ''}</span></span>${s?.fix ? '<span class="tag bad">ошибка</span>' : ''}${dots(s?.lvl || 0)}</button>`;
  }
  return html;
}
function humanDur(ms) {
  const h = ms / 36e5;
  if (h < 1) return 'меньше часа';
  if (h < 24) return pw(Math.round(h), 'час', 'часа', 'часов');
  return pw(Math.round(h / 24), 'день', 'дня', 'дней');
}
function wordSheetHTML(id) {
  const w = byId.get(id); if (!w) return '';
  const s = peek(id) || C.blank();
  const next = !s.seen ? 'не начато' : s.due <= Date.now() ? 'сегодня' : 'через ' + humanDur(s.due - Date.now());
  const fam = groupByBase.get(w.base);
  const siblings = W.filter(x => x.base === w.base && x.id !== w.id);
  return `<div class="wd">
    <div class="emo xl">${esc(w.emoji)}</div>
    ${displayStressed(w, { max: 48 })}
    ${badgesHTML(w, { note: true })}
    <button class="btn ghost small" data-a="say" data-id="${esc(id)}">🔊 Послушать</button>
    ${w.hint ? `<div class="hint">💡 ${esc(w.hint)}</div>` : ''}
    ${fam && fam.length > 1 ? `<div class="family-box"><small class="muted">Формы из словаря:</small><div class="chips center">${siblings.length ? siblings.map(x => `<button class="chip" data-a="word" data-id="${esc(x.id)}">${esc(C.markStress(x.text, x.stress[0]))}</button>`).join('') : fam.map(f => `<span class="chip static">${esc(f)}</span>`).join('')}</div></div>` : ''}
    <div class="wstats">
      <div>${dots(s.lvl)}<small>уровень ${s.lvl} из 5</small></div>
      <div><b>${s.ok}</b><small>верно</small></div>
      <div><b>${s.bad}</b><small>ошибок</small></div>
      <div><b>${next}</b><small>повтор</small></div>
    </div>
    <button class="btn big" data-a="trainWord" data-id="${esc(id)}">🎯 Потренировать эту форму</button>
  </div>`;
}

/* =========================== Прогресс =========================== */
function statsHTML() {
  const c = counts(), sk = streak();
  const acc = S.tot.answers ? Math.round(S.tot.correct / S.tot.answers * 100) : 0;
  const cats = Object.entries(C.CATS).map(([k, v]) => {
    const r = S.cats[k] || { ok: 0, bad: 0 };
    const n = r.ok + r.bad;
    return { k, name: v.name, n, p: n ? r.ok / n : null, has: W.some(w => w.cats.includes(k)) };
  }).filter(x => x.has).sort((a, b) => (a.p ?? 2) - (b.p ?? 2));
  const hard = W.filter(w => { const s = peek(w.id); return s && s.bad > 0; }).sort((a, b) => weakness(b) - weakness(a)).slice(0, 8);
  const days = []; const d = new Date(); d.setDate(d.getDate() - 34);
  for (let i = 0; i < 35; i++) { const k = dayKey(d); days.push({ k, xp: S.days[k] || 0, today: i === 34 }); d.setDate(d.getDate() + 1); }
  const goal = cfg().dailyGoal;
  const activeDays = Object.keys(S.days).length;
  return `<main class="screen">
    <header class="top"><h1>Прогресс</h1></header>
    <div class="tiles3">
      <div class="card tile"><b>🔥 ${sk}</b><small>${plural(sk, 'день', 'дня', 'дней')} подряд</small></div>
      <div class="card tile"><b>⭐ ${S.xp}</b><small>XP всего</small></div>
      <div class="card tile"><b>🎯 ${acc}%</b><small>точность</small></div>
    </div>
    <section class="card">
      <div class="mrow"><b>Формы слов</b><small class="muted">выучено ${c.known + c.master} из ${W.length}</small></div>
      ${stackBar(c)}${legend(c)}
    </section>
    <section class="card">
      <div class="mrow"><b>Трудные темы</b><small class="muted">точность по группам</small></div>
      ${cats.map(x => `<div class="catrow">
        <div class="cr-top"><span>${x.name}</span><b>${x.p === null ? '—' : Math.round(x.p * 100) + '%'}</b></div>
        <div class="bar thin ${x.p !== null && x.p < 0.7 ? 'warn' : ''}"><i style="width:${x.p === null ? 0 : x.p * 100}%"></i></div>
        ${x.p !== null && x.p < 0.9 && x.n >= 2 ? `<button class="link" data-a="trainCat" data-v="${x.k}">Потренировать →</button>` : ''}
      </div>`).join('')}
    </section>
    <section class="card">
      <div class="mrow"><b>Активность</b><small class="muted">5 недель · ${pw(activeDays, 'день', 'дня', 'дней')} занятий</small></div>
      <div class="heat">${days.map(x => { const l = x.xp === 0 ? 0 : x.xp < goal / 3 ? 1 : x.xp < goal ? 2 : 3; return `<i class="h${l} ${x.today ? 'today' : ''}" title="${x.k}: ${x.xp} XP"></i>`; }).join('')}</div>
      <div class="heat-leg"><span>меньше</span><i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><span>цель дня</span></div>
    </section>
    <section class="card">
      <div class="mrow"><b>Рекорды</b></div>
      <div class="recs">
        <div><b>${S.best.blitz}</b><small>блиц</small></div>
        <div><b>${S.best.survival}</b><small>выживание</small></div>
        <div><b>${S.tot.bestCombo}</b><small>комбо</small></div>
        <div><b>${S.tot.sessions}</b><small>тренировок</small></div>
      </div>
    </section>
    ${hard.length ? `<section class="card">
      <div class="mrow"><b>Мои трудные слова</b><button class="link" data-a="trainHard">Потренировать →</button></div>
      <div class="hardlist">${hard.map(w => `<button class="hw" data-a="word" data-id="${esc(w.id)}">${esc(w.emoji)} ${esc(C.markStress(w.text, w.stress[0]))} <small>${peek(w.id).bad}✗</small></button>`).join('')}</div>
    </section>` : ''}
    <section class="card">
      <div class="mrow"><b>Награды</b><small class="muted">${Object.keys(S.ach).length} из ${ACH.length}</small></div>
      <div class="ach">${ACH.map(a => `<div class="a ${S.ach[a.id] ? 'got' : ''}"><span>${a.ic}</span><b>${a.name}</b><small>${a.desc}</small></div>`).join('')}</div>
    </section>
  </main>`;
}

/* =========================== Настройки =========================== */
function toggleHTML(k, label, sub = '') {
  return `<button class="srow" data-a="set" data-k="${k}"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><i class="sw ${cfg()[k] ? 'on' : ''}"></i></button>`;
}
function segHTML(k, label, vals, fmt = v => v) {
  return `<div class="srow col"><b>${label}</b><div class="seg">${vals.map(v => `<button class="${cfg()[k] === v ? 'on' : ''}" data-a="seg" data-k="${k}" data-v="${v}">${fmt(v)}</button>`).join('')}</div></div>`;
}
function settingsHTML() {
  const voiceTxt = tts.ok() ? `Голос: ${esc(tts.name())}` : 'Русский голос не найден — будет только текст';
  const nCustom = W.filter(w => w.custom).length;
  return `<main class="screen">
    <header class="top"><h1>Настройки</h1></header>
    <section class="card list">
      ${segHTML('theme', 'Оформление', ['leopard', 'soft', 'classic'], v => ({ leopard: '🐆 Леопард', soft: 'Нежный', classic: 'Классика' }[v]))}
    </section>
    <section class="card list">
      ${toggleHTML('voice', 'Озвучка слов', voiceTxt)}
      ${segHTML('rate', 'Скорость речи', [0.7, 0.85, 1], v => ({ 0.7: 'медленно', 0.85: 'обычно', 1: 'быстро' }[v]))}
      <button class="srow" data-a="testVoice"><span><b>🔊 Проверить голос</b></span></button>
      ${toggleHTML('sound', 'Звуки')}
      ${toggleHTML('haptic', 'Вибрация', 'На Android')}
    </section>
    <section class="card list">
      ${toggleHTML('showForm', 'Показывать форму слова', 'мн. ч., ж. р., инфинитив…')}
      ${segHTML('sessionSize', 'Заданий в умной тренировке', [10, 15, 20, 30])}
      ${segHTML('newPerSession', 'Новых слов за раз', [3, 5, 8, 10])}
      ${segHTML('dailyGoal', 'Цель на день, XP', [50, 100, 150, 250])}
    </section>
    <section class="card">
      <b>Свои слова</b>
      <p class="muted small">По одному в строке: <code>слово | эмодзи | подсказка | [помета]</code>. Ударение — апостроф после ударной гласной: <code>звони'т | 📞 | ударение на И</code>. Для двойного ударения поставь два апострофа: <code>тво'ро'г</code>. Сейчас своих слов: ${nCustom}.</p>
      <textarea id="custom" rows="4" placeholder="звони'т | 📞 | ударение на И" autocomplete="off" autocorrect="off" spellcheck="false">${esc(S.custom)}</textarea>
      <button class="btn small" data-a="saveCustom">Сохранить слова</button>
    </section>
    <section class="card list">
      <button class="srow" data-a="about"><span><b>📚 Как это работает</b><small>Методика интервальных повторений</small></span><span>›</span></button>
      <button class="srow" data-a="export"><span><b>💾 Сохранить прогресс в файл</b><small>Чтобы перенести на другое устройство</small></span></button>
      <label class="srow"><span><b>📂 Загрузить прогресс из файла</b></span><input type="file" id="importFile" accept="application/json,.json" hidden></label>
      <button class="srow danger" data-a="reset"><span><b>Сбросить прогресс</b></span></button>
    </section>
    <p class="foot">Словарь ударений: 34 словарные статьи, ${W.length} тренируемых форм. Данные хранятся только на этом устройстве.</p>
  </main>`;
}
function aboutHTML() {
  return `<div class="about">
    <h2>📚 Как это работает</h2>
    <p>Тренажёр заточен под запоминание ударений и трудных согласных <b>[шн]</b>, <b>[т]</b>, <b>[т’]</b>, <b>[н’]</b>, <b>[шт]</b>, <b>[сэ]</b>.</p>
    <h4>1. Интервальные повторения</h4><p>Слово возвращается через 1, 2, 4, 8, 16 дней. Ошибка — и оно снова в начале пути (система Лейтнера).</p>
    <h4>2. Ставь ударение сам</h4><p>Нажать на нужную гласную по памяти полезнее, чем просто перечитывать. Выбор из вариантов поднимает слово только до 2-го уровня, а самостоятельная постановка — до 5-го.</p>
    <h4>3. Смещения в формах</h4><p>Самые коварные слова — те, где ударение «прыгает» между формами (<i>положи́ть — поло́жим</i>, <i>по́нял — поняла́</i>, <i>простыня́ — про́стыни</i>, <i>сирота́ — сиро́ты</i>). Они хранятся и проверяются раздельно, а в карточке слова видны все родственные формы.</p>
    <h4>4. Двойная норма</h4><p>Если словарь разрешает два варианта (<i>тво́рог / творо́г</i>, <i>ха́ос / хао́с</i>), тренажёр засчитает любой из них и покажет оба.</p>
    <h4>5. Режим «Произношение»</h4><p>Слова с пометами <b>[т]</b>, <b>[т’]</b>, <b>[н’]</b>, <b>[шн]</b>, <b>[шн’]</b>, <b>[шт]</b>, <b>[сэ]</b> выделены в отдельный тренажёр.</p>
    <button class="btn big" data-a="closeSheet">Понятно</button>
  </div>`;
}

/* =========================== Шторка =========================== */
function sheetHTML() {
  let body = '';
  if (sheet.type === 'setup') body = setupHTML();
  else if (sheet.type === 'word') body = wordSheetHTML(sheet.id);
  else if (sheet.type === 'about') body = aboutHTML();
  return `<div class="sheet-bg ${sheet.anim ? 'anim' : ''}" data-a="closeSheet"></div><div class="sheet ${sheet.anim ? 'anim' : ''}"><div class="grab"></div><button class="sheet-x" data-a="closeSheet">✕</button>${body}</div>`;
}
const chip = (k, v, l, on) => `<button class="chip ${on ? 'on' : ''}" data-a="opt" data-k="${k}" data-v="${esc(v)}">${l}</button>`;
function defOpts(m) {
  return { src: m === 'pron' ? 'pron' : 'all', letters: [], cats: [], order: m === 'learn' ? 'alpha' : 'interleave', count: m === 'exam' ? 15 : 10 };
}
function setupHTML() {
  const m = sheet.m, o = sheet.o, M = MODES[m];
  const isPron = m === 'pron';
  const list = isPron ? order(pronPool(), o.order) : selectWords(o);
  const timed = m === 'blitz' || m === 'survival';
  const n = timed || !o.count ? list.length : Math.min(o.count, list.length);
  const letters = [...new Set(W.map(w => w.letter))].sort((a, b) => a.localeCompare(b, 'ru'));
  let warn = '';
  if (m === 'learn' && o.src === 'all') warn = 'Совет: для знакомства выбери «Не выучены» или тему.';
  if (m === 'pick' && list.length && list.filter(w => (peek(w.id)?.lvl || 0) < 2).length > list.length / 2) warn = 'Совет: «Найди верное» лучше для уже знакомых слов.';
  return `<h2>${M.ic} ${M.name}</h2><p class="muted">${M.long}</p>
    ${!isPron ? `<div class="field"><label>Какие слова</label><div class="chips">${SRC.map(([k, t]) => chip('src', k, t, o.src === k)).join('')}</div>
      ${o.src === 'letters' ? `<div class="chips letters">${letters.map(l => chip('letter', l, esc(l), o.letters.includes(l))).join('')}</div>` : ''}
      ${o.src === 'cats' ? `<div class="chips">${Object.entries(C.CATS).filter(([k]) => W.some(w => w.cats.includes(k))).map(([k, c]) => chip('cat', k, c.name, o.cats.includes(k))).join('')}</div>` : ''}
    </div>` : ''}
    ${!timed ? `<div class="field"><label>Порядок</label><div class="chips">${ORD.map(([k, t]) => chip('order', k, t, o.order === k)).join('')}</div></div>
    <div class="field"><label>Сколько слов</label><div class="chips">${[10, 15, 20, 0].map(v => chip('count', v, v || 'все', o.count === v)).join('')}</div></div>` : ''}
    ${warn ? `<p class="tip">${warn}</p>` : ''}
    <button class="btn big" data-a="start" ${list.length ? '' : 'disabled'}>${list.length ? (timed ? `Начать · ${pw(list.length, 'слово', 'слова', 'слов')} в игре` : `Начать · ${pw(n, 'слово', 'слова', 'слов')}`) : 'Нет подходящих слов'}</button>`;
}

/* =========================== Подбор слов =========================== */
function selectWords(o) {
  let list = W.slice();
  if (o.src === 'pron') list = list.filter(w => w.pronQ);
  if (o.src === 'letters' && o.letters.length) list = list.filter(w => o.letters.includes(w.letter));
  if (o.src === 'cats' && o.cats.length) list = list.filter(w => w.cats.some(c => o.cats.includes(c)));
  if (o.src === 'weak') list = list.filter(w => { const s = peek(w.id); if (!s || !s.seen) return false; const tot = s.ok + s.bad; return s.fix || (tot > 0 && s.bad / tot >= 0.2) || s.lvl < 2; });
  if (o.src === 'unlearned') list = list.filter(w => (peek(w.id)?.lvl || 0) < 3);
  if (o.src === 'due') list = list.filter(w => isDue(w));
  return order(list, o.order);
}
function order(list, ord) {
  switch (ord) {
    case 'alpha': return list.slice().sort((a, b) => a.text.localeCompare(b.text, 'ru'));
    case 'hard': return C.shuffle(list).sort((a, b) => weakness(b) - weakness(a));
    case 'stale': return C.shuffle(list).sort((a, b) => (peek(a.id)?.last || 0) - (peek(b.id)?.last || 0));
    case 'interleave': {
      const by = {};
      C.shuffle(list).forEach(w => { const k = w.base || 'other'; (by[k] = by[k] || []).push(w); });
      const keys = C.shuffle(Object.keys(by)), out = [];
      let added = true;
      while (added) { added = false; for (const k of keys) { const x = by[k].shift(); if (x) { out.push(x); added = true; } } }
      return out;
    }
    default: return C.shuffle(list);
  }
}
function smartItem(w) {
  const l = peek(w.id)?.lvl || 0, r = Math.random();
  if (w.pronQ && r < 0.25) return { type: 'pron' };
  if (l <= 0) return { type: 'tap' };
  if (l === 1) return r < 0.65 ? { type: 'tap' } : { type: 'pick' };
  if (l === 2) return r < 0.7 ? { type: 'tap' } : { type: 'pick' };
  return r < 0.85 ? { type: 'tap' } : { type: 'pick' };
}
function weave(learnWords, testFn, reviews = [], finalFn = null) {
  const out = [], delayed = [];
  let ni = 0, ri = 0;
  while (ni < learnWords.length || ri < reviews.length || delayed.length) {
    const di = delayed.findIndex(d => d.at <= out.length);
    if (di >= 0) { out.push(delayed.splice(di, 1)[0].it); continue; }
    if (ni < learnWords.length && (out.length % 3 === 0 || ri >= reviews.length)) {
      const w = learnWords[ni++];
      out.push({ id: w.id, type: 'learn' });
      delayed.push({ at: out.length + 3, it: { id: w.id, ...testFn(w) } });
      continue;
    }
    if (ri < reviews.length) { out.push(reviews[ri++]); continue; }
    out.push(delayed.shift().it);
  }
  if (finalFn) C.shuffle(learnWords).forEach(w => out.push({ id: w.id, ...finalFn(w) }));
  return out;
}
function buildSmart() {
  const now = Date.now(), size = cfg().sessionSize;
  const seen = W.filter(w => peek(w.id)?.seen);
  const due = seen.filter(w => peek(w.id).due <= now).sort((a, b) => peek(a.id).lvl - peek(b.id).lvl || peek(a.id).due - peek(b.id).due);
  const freshW = W.filter(w => !peek(w.id)?.seen);
  let nNew = due.length >= size ? Math.min(2, cfg().newPerSession) : Math.min(cfg().newPerSession, Math.ceil((size - due.length) / 2));
  nNew = Math.min(nNew, freshW.length);
  const news = C.shuffle(freshW.slice(0, Math.max(nNew * 2, 6))).slice(0, nNew);
  let rev = due.slice(0, Math.max(0, size - nNew * 2));
  if (rev.length + nNew * 2 < size) {
    const rest = seen.filter(w => !rev.includes(w)).sort((a, b) => weakness(b) - weakness(a) || peek(a.id).due - peek(b.id).due);
    rev.push(...rest.slice(0, size - nNew * 2 - rev.length));
  }
  rev = order(rev, 'interleave');
  return weave(news, () => ({ type: 'tap' }), rev.map(w => ({ id: w.id, ...smartItem(w) })), () => ({ type: 'tap' }));
}

/* =========================== Сессии =========================== */
function startSmart() {
  const q = buildSmart();
  if (!q.length) { toast('Все слова повторены! Загляни позже или выбери режим.'); return; }
  beginSession('smart', { queue: q, again: { kind: 'smart' } });
}
function startMistakes() {
  const ws = W.filter(w => peek(w.id)?.fix).sort((a, b) => (peek(b.id).lastBad || 0) - (peek(a.id).lastBad || 0)).slice(0, 12);
  if (!ws.length) { toast('Ошибок нет 🎉'); return; }
  beginSession('mistakes', { queue: weave(ws, () => ({ type: 'tap' })), again: { kind: 'mistakes' } });
}
function trainWords(ids, mode = 'word') {
  const ws = ids.map(id => byId.get(id)).filter(Boolean);
  if (!ws.length) return;
  beginSession(mode, { queue: weave(ws, () => ({ type: 'tap' })), again: { kind: 'ids', ids, mode } });
}
function startMode(m, o) {
  const list = m === 'pron' ? order(pronPool(), o.order) : selectWords(o);
  if (!list.length) { toast('Нет подходящих слов'); return; }
  const timed = m === 'blitz' || m === 'survival';
  const ws = timed || !o.count ? list : list.slice(0, o.count);
  let queue = [];
  if (!timed) {
    const type = m === 'exam' ? 'tap' : m;
    queue = ws.map(w => ({ id: w.id, type }));
  }
  beginSession(m, { queue, pool: ws, again: { kind: 'mode', m, o } });
}
function beginSession(mode, { queue = [], pool = [], again = null } = {}) {
  stopTimers();
  audio();
  session = {
    mode, queue, pool, again, i: 0, cur: null, xp: 0, combo: 0, maxCombo: 0, tn: 0, tok: 0,
    wrong: new Map(), order: [], start: Date.now(), lives: 3, score: 0, n: 0,
    requeued: {}, ups: {}, learned: {}, timers: [], tick: null, bag: [],
  };
  sheet = null; view = 'session';
  pushNav();
  if (mode === 'blitz') { session.endAt = Date.now() + 60000; session.tick = setInterval(blitzTick, 100); }
  nextItem();
}
function later(fn, ms) { if (session) session.timers.push(setTimeout(fn, ms)); }
function stopTimers() {
  if (!session) return;
  session.timers.forEach(clearTimeout); session.timers = [];
  if (session.tick) clearInterval(session.tick); session.tick = null;
}
const canSpeak = () => cfg().voice && tts.ok();
function speak(text) { if (cfg().voice) tts.speak(text, cfg().rate); }

function survType(n, w) {
  if (w.pronQ && n >= 6 && Math.random() < 0.25) return { type: 'pron' };
  if (n < 5) return { type: 'pick' };
  if (n < 12) return Math.random() < 0.6 ? { type: 'tap' } : { type: 'pick' };
  return { type: 'tap' };
}
function nextItem() {
  const s = session; if (!s) return;
  s.timers.forEach(clearTimeout); s.timers = [];
  if (s.mode === 'blitz') return blitzNext();
  let it;
  if (s.mode === 'survival') {
    if (s.lives <= 0) return endSession();
    if (!s.bag.length) s.bag = C.shuffle(s.pool.slice());
    let w = s.bag.pop();
    if (s.cur && w === s.cur.w && s.bag.length) { s.bag.unshift(w); w = s.bag.pop(); }
    it = { id: w.id, ...survType(s.n, w) };
  } else {
    if (s.i >= s.queue.length) return endSession();
    it = s.queue[s.i++];
  }
  s.cur = makeCur(it);
  render();
  if (s.cur.phase === 'look') speak(s.cur.w.text);
}
function makeCur(it) {
  const w = byId.get(it.id);
  const cur = { ...it, w, phase: 'answer', t0: Date.now(), chosen: null, _anim: true, attempts: 0 };
  if (cur.type === 'learn') cur.phase = 'look';
  if (cur.type === 'pick') cur.choices = C.stressChoices(w, 4);
  if (cur.type === 'pron') {
    if (!w.pronQ) { cur.type = 'tap'; }
    else cur.pchoices = C.shuffle([{ label: w.pronQ.right, ok: true }, { label: w.pronQ.wrong, ok: false }]);
  }
  return cur;
}

/* ---------- Ответы ---------- */
function canLevelUp(id, type) {
  const s = session;
  if (type === 'learn') return true;
  return (s.ups[id] || 0) < (s.learned[id] ? 2 : 1);
}
function finishItem(ok, info = {}) {
  const s = session, cur = s.cur, w = cur.w, id = w.id;
  cur.phase = 'feedback'; cur.ok = ok; cur.info = info;
  const isRetry = !!cur.retry;
  tally(s, id, ok, isRetry || (cur.type === 'learn' && s.mode !== 'learn'), info.wrongIdx ?? null);
  if (s.mode === 'exam') s.order.push(id);
  s.n++;
  S.tot.answers++; if (ok) S.tot.correct++;
  // статистика по категориям
  w.cats.forEach(c => {
    if (!C.CATS[c]) return;
    const r = S.cats[c] || (S.cats[c] = { ok: 0, bad: 0 });
    ok ? r.ok++ : r.bad++;
  });
  // интервальные повторения
  const res = C.review(st(id), ok, cur.type, { allowUp: canLevelUp(id, cur.type) });
  if (res.leveled) { s.ups[id] = (s.ups[id] || 0) + 1; if (cur.type === 'learn') s.learned[id] = true; }
  if (res.fixed) S.tot.fixed++;
  // очки и комбо
  if (ok) {
    s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo);
    const gain = Math.max(1, Math.round((XP[cur.type] || 5) * (1 + Math.min(s.combo, 10) * 0.1) * (isRetry ? 0.5 : 1)));
    s.xp += gain; cur.gain = gain;
    if (s.mode === 'survival') s.score++;
  } else {
    s.combo = 0;
    if (s.mode === 'survival') s.lives--;
    if (cur.type === 'learn' && cur.recovered) { cur.gain = 1; s.xp += 1; }
  }
  S.tot.bestCombo = Math.max(S.tot.bestCombo, s.maxCombo);
  if (!ok) requeue(cur);
  save();

  if (s.mode === 'exam') { sfx.soft(); floatText('✓ записано', 'mute'); nextItem(); return; }
  if (ok || cur.recovered) {
    sfx.ok(); if (cur.gain) floatText(`+${cur.gain}`);
    if (s.combo && s.combo % 10 === 0) { confetti(60); floatText(`🔥 ${s.combo} подряд!`, 'big'); }
    render();
    later(() => { if (session?.cur === cur && cur.phase === 'feedback') nextItem(); }, cur.type === 'learn' ? 1050 : 880);
  } else {
    sfx.bad(); if (cfg().haptic) vibrate([60, 40, 60]);
    render(); shake('.stage');
    later(() => speak(w.text), 250);
  }
}
function requeue(cur) {
  const s = session;
  if (['exam', 'blitz', 'survival'].includes(s.mode)) return;
  const id = cur.w.id, n = s.requeued[id] || 0;
  if (n >= 2) return;
  s.requeued[id] = n + 1;
  const at = (k) => Math.min(s.queue.length, s.i + k);
  if (cur.type === 'learn') { s.queue.splice(at(3), 0, { id, type: 'tap', retry: true }); return; }
  if (['smart', 'mistakes', 'word', 'focus', 'learn'].includes(s.mode)) {
    s.queue.splice(at(2), 0, { id, type: 'learn', retry: true });
    s.queue.splice(at(5), 0, { id, type: cur.type === 'pron' ? 'pron' : 'tap', retry: true });
  } else {
    s.queue.splice(at(3), 0, { id, type: cur.type, retry: true });
  }
}
function shake(sel) { const el = document.querySelector(sel); if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function tapVowel(idx) {
  const cur = session?.cur;
  if (!cur || !['tap', 'learn'].includes(cur.type)) return;
  if (cur.type === 'learn' && cur.phase !== 'write') return;
  if (cur.type === 'tap' && cur.phase !== 'answer') return;
  cur.chosen = idx;
  const res = C.checkStress(cur.w, idx);
  if (cur.type === 'learn') {
    if (res.ok) {
      if (cur.attempts > 0) cur.recovered = true;
      finishItem(cur.attempts === 0, { wrongIdx: cur.firstBad ?? null });
    } else {
      cur.attempts++;
      if (cur.firstBad == null) cur.firstBad = idx;
      sfx.bad(); if (cfg().haptic) vibrate(60);
      if (cur.attempts >= 2) { finishItem(false, { wrongIdx: cur.firstBad }); return; }
      cur.phase = 'look'; cur.chosen = null; render(); shake('.stage'); speak(cur.w.text);
    }
    return;
  }
  finishItem(res.ok, { wrongIdx: res.ok ? null : idx });
}
function pickChoice(i) {
  const cur = session?.cur; if (!cur || cur.phase !== 'answer' || cur.type !== 'pick') return;
  const c = cur.choices[i]; if (!c) return;
  cur.chosen = i;
  finishItem(c.ok, { wrongIdx: c.ok ? null : c.idx });
}
function pickPron(i) {
  const cur = session?.cur; if (!cur || cur.phase !== 'answer' || cur.type !== 'pron') return;
  const c = cur.pchoices[i]; if (!c) return;
  cur.chosen = i;
  finishItem(c.ok, { wrongLabel: c.ok ? null : c.label });
}

/* ---------- Блиц ---------- */
function blitzNext() {
  const s = session; let w, guard = 0;
  do { w = C.pick(s.pool); } while (s.pool.length > 1 && s.cur && w === s.cur.w && guard++ < 10);
  const wrongPool = C.wrongStressIndices(w);
  let shownIdx = C.pick(w.stress);
  let isRight = true;
  if (wrongPool.length && Math.random() < 0.5) {
    shownIdx = C.pick(wrongPool);
    isRight = false;
  }
  s.cur = { type: 'tf', w, shownIdx, isRight, phase: 'answer', t0: Date.now(), _anim: true };
  render();
}
function blitzAnswer(saysRight) {
  const s = session, cur = s?.cur; if (!cur || cur.phase !== 'answer' || s.ended) return;
  const ok = saysRight === cur.isRight;
  cur.ok = ok; cur.phase = 'shown'; s.n++;
  S.tot.answers++;
  tally(s, cur.w.id, ok, false, cur.isRight ? null : cur.shownIdx);
  if (ok) {
    S.tot.correct++; s.score++; s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo);
    const g = 2 + (s.combo >= 5 ? 1 : 0); s.xp += g;
    sfx.ok(); render(); later(blitzNext, 280);
  } else {
    s.combo = 0; sfx.bad(); if (cfg().haptic) vibrate(70);
    s.pauseAt = Date.now(); render(); shake('.stage');
    later(() => { if (session !== s || s.ended) return; s.endAt += Date.now() - s.pauseAt; s.pauseAt = 0; blitzNext(); }, 1500);
  }
  S.tot.bestCombo = Math.max(S.tot.bestCombo, s.maxCombo);
  save();
}
function blitzTick() {
  const s = session; if (!s || s.mode !== 'blitz' || s.ended) return;
  if (s.pauseAt) return;
  const left = Math.max(0, s.endAt - Date.now());
  const el = document.getElementById('tnum'); if (el) el.textContent = Math.ceil(left / 1000);
  const b = document.getElementById('tbar'); if (b) b.style.width = (left / 600) + '%';
  if (left <= 0) endSession();
}

function tally(s, id, ok, skip, wrongIdx) {
  if (!ok && !s.wrong.has(id)) s.wrong.set(id, wrongIdx ?? null);
  if (skip) return;
  s.tn++; if (ok) s.tok++;
}

/* ---------- Конец ---------- */
function checkAch(s, grade) {
  const got = [], give = id => { if (!S.ach[id]) { S.ach[id] = Date.now(); got.push(id); } };
  give('first');
  if (S.tot.bestCombo >= 10) give('combo10');
  if (S.tot.bestCombo >= 25) give('combo25');
  const sk = streak(); if (sk >= 3) give('streak3'); if (sk >= 7) give('streak7'); if (sk >= 30) give('streak30');
  const known = W.filter(w => (peek(w.id)?.lvl || 0) >= 3).length;
  if (known >= 10) give('know10'); if (known >= 30) give('know30');
  if (W.every(w => (peek(w.id)?.lvl || 0) >= 5)) give('master');
  if (s.mode === 'exam' && grade === 5 && s.tn >= 10) give('exam5');
  if (s.mode === 'blitz' && s.score >= 20) give('blitz20');
  if (s.mode === 'survival' && s.score >= 25) give('surv25');
  if (S.tot.fixed >= 10) give('fix10');
  if (S.xp >= 1000) give('xp1000');
  return got;
}
function endSession() {
  const s = session; if (!s || s.ended) return;
  s.ended = true; stopTimers();
  if (s.n === 0) { session = null; go('home'); return; }
  const n = s.tn, okN = s.tok;
  const lvlBefore = levelInfo(S.xp).L;
  let grade = null;
  if (s.mode === 'exam') {
    if (n >= 10) { const e = n - okN; grade = e === 0 ? 5 : e <= 2 ? 4 : e <= 4 ? 3 : 2; }
    else if (n > 0) { const a = okN / n; grade = a >= 0.95 ? 5 : a >= 0.8 ? 4 : a >= 0.6 ? 3 : 2; }
    if (grade === 5 && n >= 5) s.xp += 25;
    if (n > 0) S.tot.exams++;
  }
  else if (s.mode !== 'blitz' && s.mode !== 'survival' && n) { const a = okN / n; grade = a >= 0.95 ? 5 : a >= 0.8 ? 4 : a >= 0.6 ? 3 : 2; if (grade === 5) s.xp += 10; }
  let record = false;
  if (s.mode === 'blitz' && s.score > S.best.blitz) { record = true; S.best.blitz = s.score; }
  if (s.mode === 'survival' && s.score > S.best.survival) { record = true; S.best.survival = s.score; }
  const before = S.days[dayKey()] || 0;
  addXP(s.xp); S.tot.sessions++;
  const goalDone = before < cfg().dailyGoal && (S.days[dayKey()] || 0) >= cfg().dailyGoal;
  const ach = checkAch(s, grade);
  const lvlAfter = levelInfo(S.xp).L;
  save();
  result = {
    mode: s.mode, grade, n, okN, done: s.n, xp: s.xp, ms: Date.now() - s.start, maxCombo: s.maxCombo, score: s.score,
    errors: [...s.wrong.keys()].map(id => ({ id, wrongIdx: s.wrong.get(id) })),
    all: s.mode === 'exam' ? s.order.map(id => ({ id, ok: !s.wrong.has(id), wrongIdx: s.wrong.get(id) })) : null,
    ach, record, best: s.mode === 'blitz' ? S.best.blitz : S.best.survival, goalDone, levelUp: lvlAfter > lvlBefore ? lvlAfter : 0, again: s.again,
  };
  session = null; view = 'result'; render(); window.scrollTo(0, 0);
  if (grade === 5 || record || ach.length || result.levelUp || goalDone) { setTimeout(() => confetti(), 250); sfx.win(); }
  if (result.levelUp) setTimeout(() => { sfx.lvl(); toast(`Новый уровень: ${result.levelUp} — ${levelInfo(S.xp).title}!`); }, 900);
}
function quitSession() {
  const s = session; if (!s) { go('home'); return; }
  if (s.n > 0 && !confirm('Закончить тренировку? Ответы уже сохранены.')) return;
  if (s.n > 0) endSession(); else { stopTimers(); session = null; go('home'); }
}

/* =========================== Экран задания =========================== */
const sayBtn = (label = '🔊') => canSpeak() ? `<button class="round" data-a="sayCur" aria-label="Послушать">${label}</button>` : '';
function topHTML() {
  const s = session, cur = s.cur;
  let prog = 0, right = `<span class="pill">⭐ ${s.xp}</span>`;
  if (s.mode === 'blitz') { prog = Math.max(0, s.endAt - Date.now()) / 60000; right = `<span class="pill timer">⏱ <b id="tnum">${Math.ceil(Math.max(0, s.endAt - Date.now()) / 1000)}</b></span>`; }
  else if (s.mode === 'survival') { prog = Math.min(1, s.score / Math.max(25, S.best.survival + 1)); right = `<span class="pill hearts">${[0, 1, 2].map(i => i < s.lives ? '❤️' : '🤍').join('')}</span>`; }
  else prog = (s.i - 1 + (cur.phase === 'feedback' ? 1 : 0)) / s.queue.length;
  return `<div class="s-top">
    <button class="x" data-a="quit" aria-label="Выйти">✕</button>
    <div class="pbar"><i id="tbar" style="width:${Math.max(0, Math.min(1, prog)) * 100}%"></i></div>
    ${right}
  </div>
  <div class="s-sub">${modeInfo(s.mode).ic} ${modeInfo(s.mode).name}${s.mode === 'survival' ? ` · ${s.score}` : ''}${s.combo >= 3 ? `<span class="combo">🔥 ${s.combo}</span>` : ''}</div>`;
}
function exHTML(cur) {
  const w = cur.w;
  const emo = `<div class="emo">${esc(w.emoji)}</div>`;
  const formB = badgesHTML(w, { form: cfg().showForm, pron: cur.type !== 'pron', double: cur.phase !== 'answer' && cur.phase !== 'write', note: cur.phase === 'look' });
  switch (cur.type) {
    case 'learn':
      if (cur.phase === 'look') return {
        stage: `${emo}<div class="q">${cur.attempts ? 'Посмотри ещё раз и запомни ударный слог' : 'Запомни, куда падает ударение'}</div>
          ${displayStressed(w, { max: 46 })}
          ${badgesHTML(w, { note: true })}
          ${w.hint ? `<div class="hint">💡 ${esc(w.hint)}</div>` : ''}${sayBtn()}`,
        dock: `<button class="btn big" data-a="cover">🎯 Закрыть и поставить</button>`,
      };
      return {
        stage: `${emo}<div class="q">Нажми на ударную гласную</div>${formB}${tappableWordHTML(w, cur.chosen, false)}`,
        dock: `<div class="tap-tip muted small">Нажми на гласную прямо в слове или клавишу 1–${w.vowels.length}</div>`,
      };
    case 'tap': {
      const locked = cur.phase === 'feedback';
      return {
        stage: `${emo}<div class="q">${w.isDouble && session.mode !== 'exam' ? 'Нажми на любую из двух ударных гласных' : 'Нажми на ударную гласную'}</div>
          ${formB}
          ${tappableWordHTML(w, cur.chosen, locked)}`,
        dock: `<div class="tap-tip muted small">${locked ? '' : `Клавиши 1–${w.vowels.length} тоже работают`}</div>`,
      };
    }
    case 'pick': {
      const clsFor = (c, i) => {
        let cls = 'choice';
        if (cur.phase === 'feedback') {
          if (c.ok) cls += ' right';
          else if (i === cur.chosen) cls += ' wrong';
        }
        return cls;
      };
      return {
        stage: `${emo}<div class="q">Где ударение стоит правильно?</div>${formB}<div class="plain-big">${esc(w.text)}</div>`,
        dock: `<div class="choices">${cur.choices.map((c, i) => `<button class="${clsFor(c, i)}" data-a="choice" data-i="${i}" ${cur.phase !== 'answer' ? 'disabled' : ''}>${wordView(w, { stressIdx: c.idx, size: 22, cls: 'inline' })}</button>`).join('')}</div>`,
      };
    }
    case 'pron':
      return {
        stage: `${emo}<div class="q">${esc(w.pronQ.label)}</div>${badgesHTML(w, { form: cfg().showForm, pron: false, double: false })}${displayStressed(w, { max: 44 })}`,
        dock: `<div class="pchoices">${cur.pchoices.map((c, i) => {
          let cls = 'pchoice';
          if (cur.phase === 'feedback') {
            if (c.ok) cls += ' right';
            else if (i === cur.chosen) cls += ' wrong';
          }
          return `<button class="${cls}" data-a="pronPick" data-i="${i}" ${cur.phase !== 'answer' ? 'disabled' : ''}>${esc(c.label)}</button>`;
        }).join('')}</div>`,
      };
    case 'tf': {
      const shown = cur.phase === 'shown' && !cur.ok;
      return {
        stage: `<div class="q">${shown ? (cur.isRight ? 'Это было верно!' : 'Правильно так:') : 'Верно стоит ударение?'}</div>
          ${shown ? displayStressed(w, { max: 46 }) : wordView(w, { stressIdx: cur.shownIdx, cls: cur.phase === 'shown' ? 'okflash' : '', max: 48 })}
          ${shown && !cur.isRight ? `<div class="strike">${esc(C.markStress(w.text, cur.shownIdx))}</div>` : ''}
          ${formB}`,
        dock: `<div class="tf"><button class="tfb no" data-a="tf" data-v="0" ${cur.phase !== 'answer' ? 'disabled' : ''}>✗<small>Ошибка</small></button><button class="tfb yes" data-a="tf" data-v="1" ${cur.phase !== 'answer' ? 'disabled' : ''}>✓<small>Верно</small></button></div>`,
      };
    }
  }
  return { stage: '', dock: '' };
}
function feedbackHTML(cur) {
  const w = cur.w;
  if (cur.ok || cur.recovered) {
    const msg = cur.recovered ? 'Исправлено! Слово ещё вернётся' : C.pick(PRAISE);
    return `<div class="fb ok" data-a="next"><div class="fb-row"><span class="fb-ic">✓</span><b>${msg}</b>${cur.gain ? `<span class="gain">+${cur.gain}</span>` : ''}</div>
      ${displayStressed(w, { max: 30 })}${w.pron ? `<div class="mbadges"><span class="mbadge pron">${esc(w.pron)}</span></div>` : ''}</div>`;
  }
  const lost = session.mode === 'survival' ? `<span class="gain bad">−❤️</span>` : '';
  return `<div class="fb bad"><div class="fb-row"><span class="fb-ic">✗</span><b>Ошибка</b>${lost}${canSpeak() ? '<button class="sayfb" data-a="sayCur" aria-label="Послушать">🔊</button>' : ''}</div>
    <small class="muted">Правильно:</small>${displayStressed(w, { max: 38 })}
    ${w.pron ? `<div class="mbadges"><span class="mbadge pron">${esc(w.pron)}</span></div>` : ''}
    ${w.hint ? `<div class="hint">💡 ${esc(w.hint)}</div>` : ''}
    <button class="btn big" data-a="next">${session.mode === 'survival' && session.lives <= 0 ? 'Итоги' : 'Понятно'}</button></div>`;
}
function sessionHTML() {
  const s = session, cur = s?.cur; if (!cur) return '';
  const { stage, dock } = exHTML(cur);
  const anim = cur._anim ? 'enter' : ''; cur._anim = false;
  const fb = cur.phase === 'feedback' && s.mode !== 'exam' ? feedbackHTML(cur) : '';
  return `<div class="session m-${s.mode} t-${cur.type}">${topHTML()}<div class="stage ${anim}">${stage}</div><div class="dock">${dock}</div>${fb}</div>`;
}

/* =========================== Итоги =========================== */
function fmtTime(ms) { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function resultHTML() {
  const r = result, M = modeInfo(r.mode);
  const timed = r.mode === 'blitz' || r.mode === 'survival';
  const head = !r.grade && !timed ? '<div class="grade g4"><span>👍</span></div><h2>Тренировка завершена</h2>' : r.grade
    ? `<div class="grade g${r.grade}"><span>${r.grade}</span></div><h2>${GRADE_TXT[r.grade]}</h2>`
    : `<div class="grade score"><span>${r.score}</span></div><h2>${r.record ? 'Новый рекорд! 🏆' : `Рекорд: ${r.best}`}</h2>`;
  const errList = (r.all || r.errors).map(e => {
    const w = byId.get(e.id); if (!w) return '';
    const ok = r.all ? e.ok : false;
    const wrongStr = !ok && e.wrongIdx != null ? `<small class="bad-txt">было: ${esc(C.markStress(w.text, e.wrongIdx))}</small>` : '';
    return `<button class="err ${ok ? 'okk' : ''}" data-a="word" data-id="${esc(w.id)}"><span class="we">${ok ? '✅' : esc(w.emoji)}</span><span class="et">${displayStressed(w, { size: 19, cls: 'inline' })}${wrongStr}</span></button>`;
  }).join('');
  return `<main class="screen result">
    <div class="r-mode">${M.ic} ${M.name}</div>
    ${head}
    <div class="rstats">
      ${r.grade ? `<div><b>${r.okN}/${r.n}</b><small>верных ответов</small></div>` : timed ? `<div><b>${r.score}</b><small>очков</small></div>` : `<div><b>${r.done}</b><small>${plural(r.done, 'задание', 'задания', 'заданий')}</small></div>`}
      <div><b>+${r.xp}</b><small>XP</small></div>
      <div><b>${r.maxCombo}</b><small>макс. комбо</small></div>
      <div><b>${fmtTime(r.ms)}</b><small>время</small></div>
    </div>
    ${r.goalDone ? '<div class="banner">🎯 Цель дня выполнена!</div>' : ''}
    ${r.levelUp ? `<div class="banner">🆙 Уровень ${r.levelUp}: ${levelInfo(S.xp).title}</div>` : ''}
    ${r.ach.length ? `<div class="newach">${r.ach.map(id => { const a = ACH.find(x => x.id === id); return `<div class="a got pop"><span>${a.ic}</span><b>${a.name}</b><small>${a.desc}</small></div>`; }).join('')}</div>` : ''}
    ${errList ? `<h3 class="sec">${r.all ? 'Результаты' : 'Ошибки'}</h3><div class="errs">${errList}</div>` : (r.grade ? '<p class="clean">Ни одной ошибки — так держать! ✨</p>' : '')}
    <div class="rbtns">
      ${r.errors.length ? `<button class="btn big" data-a="fixErr">🩹 Отработать ошибки (${r.errors.length})</button>` : ''}
      <button class="btn big ${r.errors.length ? 'ghost' : ''}" data-a="again">🔁 Ещё раз</button>
      <button class="btn big ghost" data-a="home">🏠 На главную</button>
    </div>
  </main>`;
}

/* =========================== Действия =========================== */
const ACT = {
  tab: d => go(d.v),
  smart: () => startSmart(),
  mistakes: () => startMistakes(),
  introOk: () => { S.intro = true; save(); render(); },
  about: () => { sheet = { type: 'about', anim: true }; render(); pushNav(); },
  mode: d => { sheet = { type: 'setup', m: d.m, o: { ...defOpts(d.m), ...(S.last[d.m] || {}) }, anim: true }; render(); pushNav(); },
  opt: d => {
    const o = sheet.o, k = d.k, v = d.v;
    const tog = (arr, x) => arr.includes(x) ? arr.filter(y => y !== x) : [...arr, x];
    if (k === 'src') o.src = v;
    else if (k === 'letter') o.letters = tog(o.letters, v);
    else if (k === 'cat') o.cats = tog(o.cats, v);
    else if (k === 'order') o.order = v;
    else if (k === 'count') o.count = +v;
    render();
  },
  start: () => { const { m, o } = sheet; S.last[m] = o; save(); startMode(m, o); },
  closeSheet: () => { sheet = null; render(); },
  word: d => { sheet = { type: 'word', id: d.id, anim: true }; render(); pushNav(); },
  say: d => { const w = byId.get(d.id); if (!w) return; if (!tts.ok()) toast('Русский голос не найден на этом устройстве'); else tts.speak(w.text, cfg().rate); },
  sayCur: () => { const w = session?.cur?.w; if (w) speak(w.text); },
  trainWord: d => trainWords([d.id]),
  trainHard: () => trainWords(W.filter(w => peek(w.id)?.bad > 0).sort((a, b) => weakness(b) - weakness(a)).slice(0, 8).map(w => w.id)),
  trainCat: d => {
    const ws = W.filter(w => w.cats.includes(d.v)).sort((a, b) => weakness(b) - weakness(a)).slice(0, 10);
    if (!ws.length) return;
    beginSession('focus', { queue: order(ws, 'random').map(w => ({ id: w.id, ...(d.v === 'pron' && w.pronQ ? { type: 'pron' } : smartItem(w)) })), again: { kind: 'cat', v: d.v } });
  },
  quit: () => quitSession(),
  next: () => {
    const cur = session?.cur; if (!cur || cur.phase !== 'feedback') return;
    if (session.mode === 'survival' && session.lives <= 0) return endSession();
    nextItem();
  },
  cover: () => { const cur = session?.cur; if (!cur) return; cur.phase = 'write'; cur.chosen = null; render(); },
  tapV: d => tapVowel(+d.i),
  choice: d => pickChoice(+d.i),
  pronPick: d => pickPron(+d.i),
  tf: d => blitzAnswer(d.v === '1'),
  again: () => {
    const a = result?.again; if (!a) return go('home');
    if (a.kind === 'smart') startSmart();
    else if (a.kind === 'mistakes') startMistakes();
    else if (a.kind === 'mode') startMode(a.m, a.o);
    else if (a.kind === 'cat') ACT.trainCat({ v: a.v });
    else trainWords(a.ids, a.mode);
  },
  fixErr: () => trainWords(result.errors.map(e => e.id), 'word'),
  home: () => go('home'),
  wf: d => { wf.filter = d.v; render(); },
  set: d => {
    const k = d.k; S.settings[k] = !S.settings[k]; save();
    if (k === 'sound') sfx.on = S.settings.sound;
    if (k === 'voice' && S.settings.voice) tts.refresh();
    render();
  },
  seg: d => { S.settings[d.k] = d.k === 'theme' ? d.v : +d.v; save(); if (d.k === 'theme') applyTheme(); render(); },
  testVoice: () => { tts.refresh(); if (!tts.speak('Скучно смотреть на простыни и торты', cfg().rate)) toast('Русский голос не найден. Установите его в настройках устройства.'); else render(); },
  saveCustom: () => {
    const ta = document.getElementById('custom'); S.custom = ta.value; save(); rebuild();
    toast(`Своих слов: ${W.filter(w => w.custom).length}`); render();
  },
  export: () => {
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `slovarik-stress-${dayKey()}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  },
  reset: () => {
    if (!confirm('Сбросить весь прогресс? Это нельзя отменить.')) return;
    const keep = { settings: S.settings, custom: S.custom }; S = { ...fresh(), ...keep, intro: true }; save(); rebuild(); applyTheme(); toast('Прогресс сброшен'); go('home');
  },
};

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || !$app.contains(el) || el.disabled) return;
  const a = el.dataset.a;
  if (a === 'closeSheet' && el.classList.contains('sheet-bg') && e.target !== el) return;
  ACT[a]?.(el.dataset, el, e);
});
document.addEventListener('keydown', e => {
  if (view !== 'session' || !session?.cur || e.metaKey || e.ctrlKey || e.altKey) return;
  const cur = session.cur;
  if (e.key === 'Enter') {
    if (cur.phase === 'feedback') ACT.next();
    else if (cur.phase === 'look') ACT.cover();
    e.preventDefault(); return;
  }
  if (e.key === ' ') { if (cur.w) { speak(cur.w.text); e.preventDefault(); } return; }
  if (['tap', 'learn'].includes(cur.type) && (cur.phase === 'answer' || cur.phase === 'write') && /^[1-9]$/.test(e.key)) {
    const vi = cur.w.vowels[+e.key - 1];
    if (vi !== undefined) tapVowel(vi);
  }
  if (cur.type === 'pick' && cur.phase === 'answer' && /^[1-4]$/.test(e.key)) pickChoice(+e.key - 1);
  if (cur.type === 'pron' && cur.phase === 'answer' && /^[1-2]$/.test(e.key)) pickPron(+e.key - 1);
  if (cur.type === 'tf' && cur.phase === 'answer') {
    if (e.key === 'ArrowRight') blitzAnswer(true);
    if (e.key === 'ArrowLeft') blitzAnswer(false);
  }
});
$app.addEventListener('input', e => {
  if (e.target.id === 'wq') { wf.q = e.target.value; const l = document.getElementById('wlist'); if (l) l.innerHTML = wordListHTML(); }
});
$app.addEventListener('change', e => {
  if (e.target.id !== 'importFile') return;
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => {
    const d = JSON.parse(t);
    if (!isObj(d) || d.v !== 1 || !isObj(d.words)) throw new Error('bad');
    S = hydrateState(d);
    save(); rebuild(); applyTheme(); sfx.on = cfg().sound; toast('Прогресс загружен'); render();
  }).catch(() => toast('Не получилось прочитать файл')).finally(() => { e.target.value = ''; });
});

/* ---------- Кнопка «Назад» (Android) ---------- */
let navDepth = 0;
function pushNav() { history.pushState({ s: ++navDepth }, ''); }
window.addEventListener('popstate', () => {
  if (sheet) { sheet = null; render(); return; }
  if (view === 'session') { if (session && session.n > 0) { if (confirm('Закончить тренировку?')) endSession(); else pushNav(); } else { stopTimers(); session = null; go('home'); } return; }
  if (view !== 'home') { view = 'home'; render(); }
});

/* ---------- Старт ---------- */
render();
setTimeout(() => { if (view === 'settings') render(); }, 800);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.__slovarik = { get session() { return session; }, get state() { return S; }, words: () => W };
