// מנוע התוכנית: פונקציות טהורות בלי מסכים. כל המספרים של שיטת האימון נמצאים ב-RULES.
(function (root) {
  const RULES = {
    // קצב כמכפלה של קצב 3000 מטר (1 = קצב 3000, גבוה יותר = איטי יותר)
    pace: { fast: 0.95, race: 1.0, tempo: 1.09, easyFrom: 1.30, easyTo: 1.45 },
    workMin: { 20: 7, 30: 10, 45: 16 },        // דקות מאמץ באימון איכות
    warmMin: { 20: 3, 30: 6, 45: 8 },          // ריצה קלה לפני התרגילים בחימום
    coolMin: { 20: 3, 30: 4, 45: 6 },
    deloadEvery: { slow: 3, normal: 4 },       // כל כמה שבועות מורידים עומס
    testEvery: { slow: 6, normal: 4 },         // כל כמה שבועות עושים טסט
    deloadLoad: 0.65, taperLoad: 0.5,
    startLoad: 0.75, endLoad: 1.1,
    feedback: { easy: 0.04, ok: 0, hard: -0.08 },
    adjMin: 0.7, adjMax: 1.15,
    // שיפור סביר בזמן, אחוז לשבוע, ותקרה למחזור אחד. לפי זמן 3000 מותאם
    gain: [{ under: 750, week: 0.35, cap: 6 }, { under: 1020, week: 0.6, cap: 10 }, { under: Infinity, week: 1.0, cap: 15 }],
    // מאפס: [דקות ריצה, דקות הליכה, חזרות]
    zero: [[1, 2, 7], [1, 1.5, 9], [2, 2, 6], [2, 1, 8], [3, 1, 6], [5, 1.5, 4], [8, 2, 3], [10, 1, 2], [15, 1, 2], [25, 0, 1]],
    freshDays: 60                              // תוצאה ישנה מזה מחייבת מבחן פתיחה
  };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const convert = (sec, from, to) => sec * Math.pow(to / from, 1.06);
  const fmt = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const latest = st => st.results.length ? st.results[st.results.length - 1] : null;
  const t3k = st => { const r = latest(st); return r ? convert(r.sec, r.dist, 3000) : null; };
  const adjusted = (st, sec) => st.profile.sex === 'f' ? sec * 0.88 : sec;
  const isSlow = st => st.profile.level === 'zero' || adjusted(st, t3k(st) || 0) > 1020;

  function realism(st, today) {
    const p = st.profile, weeks = Math.max(0, diff(today, p.testDate) / 7);
    if (p.level === 'zero') {
      const need = RULES.zero.length + 6;
      return { state: weeks >= need ? 'ok' : weeks >= RULES.zero.length ? 'push' : 'no', weeks, needWeeks: need, zero: true };
    }
    const r = latest(st); if (!r) return null;
    const now = convert(r.sec, r.dist, p.dist), g = RULES.gain.find(x => adjusted(st, t3k(st)) < x.under);
    const need = (now - p.goal) / now * 100, can = Math.min(g.cap, g.week * weeks);
    const state = need <= can ? 'ok' : need <= can * 1.5 ? 'push' : 'no';
    return { state, weeks, now, need, likely: now * (1 - can / 100), needWeeks: Math.ceil(Math.max(0, need) / g.week), overCap: need > g.cap, met: need <= 0 };
  }

  function feedback(st) {
    const since = latest(st) ? latest(st).date : '';
    let load = 1, pace = 1, prev = null;
    Object.keys(st.log).sort().forEach(d => {
      const f = st.log[d].feel; if (!f) return;
      load = clamp(load + RULES.feedback[f], RULES.adjMin, RULES.adjMax);
      if (d > since) {
        if (f === prev && f === 'easy') pace -= 0.01;
        if (f === prev && f === 'hard') pace += 0.02;
        prev = f;
      }
    });
    return { load, pace: clamp(pace, 0.95, 1.08) };
  }

  function zones(st) {
    const base = t3k(st); if (!base) return null;
    const k = base / 3 * feedback(st).pace, z = RULES.pace;
    return { fast: k * z.fast, race: k * z.race, tempo: k * z.tempo, easy: [k * z.easyFrom, k * z.easyTo] };
  }

  const step = (kind, label, min, pace, move) => ({ kind, label, sec: Math.round(min * 60), pace: pace || null, move: move || null });
  function warm(st, z) {
    const m = st.profile.minutes;
    return [step('easy', 'ריצה קלה לחימום', RULES.warmMin[m], z && z.easy), step('drill', 'ברכיים גבוהות', 0.5, null, 'knees'),
      step('rest', 'הליכה', 0.5), step('drill', 'עקב לישבן', 0.5, null, 'kicks'), step('rest', 'הליכה', 0.5)];
  }
  function reps(n, min, rest, label, pace) {
    const out = [];
    for (let i = 0; i < n; i++) { out.push(step('work', `${label} ${i + 1} מתוך ${n}`, min, pace)); if (i < n - 1) out.push(step('rest', 'מנוחה בהליכה', rest)); }
    return out;
  }
  const mins = steps => Math.round(steps.reduce((a, s) => a + s.sec, 0) / 60);
  const minText = m => m === 1 ? 'דקה' : m === 0.5 ? '30 שניות' : m === 1.5 ? 'דקה וחצי' : m === 2 ? '2 דקות' : `${m} דקות`;

  function make(type, st, load, phase, zeroStage) {
    const p = st.profile, z = zones(st), m = p.minutes;
    const cool = () => step('easy', 'ריצה קלה לשחרור', RULES.coolMin[m], z && z.easy);
    let s;
    if (type === 'zero') {
      const [r, w, n0] = RULES.zero[clamp(zeroStage, 0, RULES.zero.length - 1)];
      const n = Math.max(1, Math.round(n0 * clamp(load, 0.6, 1) * (m === 20 ? 0.75 : 1)));
      const steps = [step('rest', 'הליכה מהירה לחימום', 4)];
      for (let i = 0; i < n; i++) { steps.push(step('work', n > 1 ? `ריצה ${i + 1} מתוך ${n}` : 'ריצה רצופה', r)); if (w && i < n - 1) steps.push(step('rest', 'הליכה', w)); }
      steps.push(step('rest', 'הליכה לשחרור', 3));
      s = { title: w ? 'ריצה והליכה' : 'ריצה רצופה', why: 'בונים ריצה רצופה בלי להעמיס. לאט, בקצב שאפשר לדבר בו.', main: n > 1 ? `${n} × ${minText(r)} ריצה, ${minText(w)} הליכה` : `${minText(r)} ריצה`, steps };
    } else if (type === 'intervals') {
      const [min, rest, pace] = { base: [1, 1, z.fast], build: [2, 1.5, z.race], peak: [3, 2, z.race] }[phase];
      const n = Math.max(3, Math.round(RULES.workMin[m] * load / min));
      s = { title: 'אינטרוולים', why: 'זה האימון שמשפר הכי הרבה את המהירות. כל החזרות באותו קצב.', main: `${n} × ${minText(min)}, מנוחה ${minText(rest)}`, pace, steps: [...warm(st, z), ...reps(n, min, rest, 'מהיר', pace), cool()] };
    } else if (type === 'tempo') {
      const total = RULES.workMin[m] * 1.25 * load, min = Math.max(3, Math.round(total / (m === 20 ? 1 : 2))), n = m === 20 ? 1 : 2;
      s = { title: 'ריצת קצב', why: 'מלמד את הגוף להחזיק קצב לא נוח לאורך זמן, בדיוק כמו במבחן.', main: n > 1 ? `${n} × ${minText(min)}, מנוחה דקה` : minText(min), pace: z.tempo, steps: [...warm(st, z), ...reps(n, min, 1, 'קצב', z.tempo), cool()] };
    } else if (type === 'easy' || type === 'long') {
      const min = Math.max(12, Math.round(m * (type === 'long' ? 1.1 : 0.9) * load));
      s = { title: type === 'long' ? 'ריצה ארוכה' : 'ריצה קלה', why: 'בונה סיבולת. אם אי אפשר לדבר תוך כדי, מאטים.', main: minText(min), pace: z.easy, steps: [step('easy', 'ריצה קלה', min, z.easy)] };
    } else if (type === 'strength') {
      const n = load < 0.7 || m === 20 ? 2 : 3, steps = [];
      const ex = [['squat', 'סקוואט'], ['lunge', 'מכרעים'], ['bridge', 'גשר ישבן'], ['calf', 'עליות תאומים'], ['plank', 'פלאנק']];
      for (let r = 0; r < n; r++) ex.forEach(([id, name]) => { steps.push(step('work', `${name}, סבב ${r + 1}`, 0.6667, null, id)); steps.push(step('rest', 'מנוחה', 0.3334)); });
      steps.pop();
      s = { title: 'כוח לרצים', why: 'רגליים וליבה חזקות מחזיקות טכניקה בסוף הריצה. בלי ציוד.', main: `${n} סבבים של 5 תרגילים`, steps };
    } else {
      const off = type === 'official';
      s = { title: off ? 'יום המבחן' : 'טסט התקדמות', why: off ? 'פותחים בקצב היעד, שומרים באמצע ונותנים הכול בסוף.' : 'רצים את המרחק הכי מהר שאפשר בקצב אחיד. התוצאה מעדכנת את כל התוכנית.', main: `${p.dist} מטר`, isTest: true, pace: p.level === 'zero' ? null : p.goal / p.dist * 1000, steps: z ? warm(st, z) : [step('rest', 'הליכה מהירה לחימום', 5)] };
    }
    return { type, ...s, minutes: mins(s.steps) + (s.isTest ? Math.round((p.goal || 1200) / 60) : 0) };
  }

  const SLOTS = { 2: ['intervals', 'tempo'], 3: ['intervals', 'easy', 'tempo'], 4: ['intervals', 'easy', 'tempo', 'long'], 5: ['intervals', 'easy', 'tempo', 'strength', 'long'] };
  const QUALITY = new Set(['intervals', 'tempo', 'test']);

  function build(st, today) {
    const p = st.profile, zero = p.level === 'zero', slow = isSlow(st), k = slow ? 'slow' : 'normal';
    const totalDays = diff(p.start, p.testDate), W = Math.max(1, Math.ceil(totalDays / 7));
    const fb = feedback(st), list = [], days = [...p.days].sort();
    // שלב נוכחי למי שמתחיל מאפס: לפי אימונים שבוצעו, לא לפי הלוח
    const zdone = Object.values(st.log).filter(l => l.type === 'zero');
    let zstage = Math.floor(zdone.length / days.length);
    if (zdone.length && zdone[zdone.length - 1].feel === 'hard') zstage = Math.max(0, zstage - 1);

    for (let i = 0; i < totalDays; i++) {
      const date = add(p.start, i), dow = parse(date).getDay(), left = totalDays - i;
      if (!days.includes(dow) || left === 1) continue;
      const w = Math.floor(i / 7), taper = left <= 7, n = w + 1;
      // המקום בתוך השבוע של התוכנית, שמתחיל ביום ההתחלה ולא ביום ראשון
      const startDow = parse(p.start).getDay(), rel = d => (d - startDow + 7) % 7;
      const order = [...days].sort((a, b) => rel(a) - rel(b)), idx = order.indexOf(dow);
      const deload = !taper && n % RULES.deloadEvery[k] === 0;
      const testWeek = !taper && n % RULES.testEvery[k] === 0 && left > 10;
      let type = zero ? (days.length > 3 && idx === 3 ? 'strength' : 'zero') : SLOTS[days.length][idx];
      if (taper && type === 'long') type = 'easy';
      if (taper && left <= 3 && !zero) type = 'easy';
      const testIdx = zero ? order.length - 1 : SLOTS[days.length].indexOf('tempo');
      if (testWeek && idx === testIdx) type = 'test';
      const ramp = RULES.startLoad + (RULES.endLoad - RULES.startLoad) * w / Math.max(W - 1, 5);
      list.push({ date, week: n, type, deload, taper, base: taper ? RULES.taperLoad : deload ? ramp * RULES.deloadLoad : ramp, phase: left <= 28 ? 'peak' : left <= 63 ? 'build' : 'base', zeroStage: zstage + Math.max(0, Math.floor(diff(today, date) / 7)) });
    }
    list.push({ date: p.testDate, week: W, type: 'official', base: 1, phase: 'peak' });

    // אימונים שהתפספסו
    const carried = new Set(Object.values(st.log).map(l => l.carried).filter(Boolean));
    const pain = st.pain, back = pain && (pain.level === 'light' ? add(pain.date, 3) : pain.resumed || null);
    const paused = d => !!pain && d >= pain.date && (!back || d < back);
    const missed = list.filter(s => s.date < today && !st.log[s.date] && !carried.has(s.date) && !paused(s.date));
    missed.forEach(s => { s.missed = true; });
    const todayS = list.find(s => s.date === today), at = n => list.find(s => s.date === add(today, n));
    const m = missed.filter(s => QUALITY.has(s.type) && diff(s.date, today) <= 3).pop();
    const yst = st.log[add(today, -1)], tm = at(1);
    let carriedNow = null;
    if (m && !st.log[today] && !paused(today) && diff(today, p.testDate) > 3 && !(yst && QUALITY.has(yst.type)) && !(tm && QUALITY.has(tm.type)) && (!todayS || ['easy', 'long', 'strength'].includes(todayS.type))) {
      const c = { ...m, missed: false, date: today, carried: m.date };
      if (todayS) Object.assign(todayS, c); else list.push(c);
      m.carriedTo = today; carriedNow = m.date;
    }
    // הורדת עומס אחרי היעדרות
    const recent = missed.filter(s => diff(s.date, today) <= 7).length;
    const last = Object.keys(st.log).filter(d => d < today).sort().pop() || p.start;
    const gap = diff(last, today), cut = gap >= 14 ? 0.6 : gap >= 7 && missed.length ? 0.75 : recent >= 2 ? 0.85 : 1;

    list.sort((a, b) => a.date < b.date ? -1 : 1);
    const sessions = list.map(s => {
      const done = st.log[s.date];
      if (done) return { ...s, ...done.snap, date: s.date, week: s.week, done, missed: false };
      let load = s.base * fb.load, type = s.type;
      if (s.date >= today && diff(today, s.date) < 7) load *= cut;
      if (paused(s.date) && s.date >= today) return { ...s, type: 'rest', title: 'מנוחה', main: 'עד שהכאב עובר', why: '', steps: [], minutes: 0, paused: true };
      if (back && s.date >= back && diff(back, s.date) < 7) { load *= 0.7; if (QUALITY.has(type) || type === 'long') type = zero ? 'zero' : 'easy'; }
      return { ...s, ...make(type, st, load, s.phase, s.zeroStage), date: s.date, week: s.week, load };
    });
    // אימון שבוצע ביום שאינו ביומן הרגיל (למשל אימון שהועבר)
    Object.keys(st.log).forEach(d => { if (!sessions.some(s => s.date === d) && d >= p.start) sessions.push({ ...st.log[d].snap, date: d, week: Math.floor(diff(p.start, d) / 7) + 1, done: st.log[d] }); });
    sessions.sort((a, b) => a.date < b.date ? -1 : 1);
    return { sessions, weeks: W, cut, carriedNow, missed: missed.length, feedback: fb, painBack: back, painPaused: paused(today) };
  }
  root.BR_ENGINE = { RULES, iso, parse, add, diff, convert, fmt, latest, t3k, realism, zones, feedback, build, make, QUALITY };
})(typeof window === 'undefined' ? module.exports : window);
