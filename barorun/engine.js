// מנוע התוכנית: פונקציות טהורות בלי מסכים. כל המספרים של שיטת האימון נמצאים ב-RULES.
(function (root) {
  const RULES = {
    // קצב כמכפלה של קצב 3000 מטר (1 = קצב 3000, גבוה יותר = איטי יותר)
    pace: { fast: 0.95, race: 1.0, tempo: 1.09, easyFrom: 1.30, easyTo: 1.45, longFrom: 1.33, longTo: 1.50, recFrom: 1.43, recTo: 1.57 },
    // תחושת מאמץ לפי נשימה. לא עובדים עם דופק.
    feel: { easy: 'נשימה קלה, אפשר לדבר', tempo: 'מתחיל להיות קשה לנשום', race: 'נושמים כבד ומאומץ', hill: 'קשה לנשום, אבל בשליטה' },
    // אינטרוולים של 400: בכל שבוע עומס מוסיפים חזרה, גם מבלוק לבלוק (8,9,10 ואז 11,12,13).
    // כשהאימון כבר לא נכנס בזמן, מקצרים מנוחה במקום. בשבוע קל יורדים 4 חזרות מהשיא (10 ל-6, 13 ל-9)
    reps400: { min: 4, start: 8, rest: 2, restStep: 0.5, minRest: 1, overTime: 1.35, light: 4, taper: 0.6 },
    hardShare: 0.25,                           // חלק הק"מ העצימים מתוך השבוע. אימון האיכות השני מתקצר כדי לא לעבור אותו
    // נקודת ההתחלה מהשאלון. מי שרץ רק קל מתחיל מ-200×5. סדר המרחקים בבנייה: 200, 300, 400, מרחק לכל בלוק
    start: { hard: 1, baseStep: 0.2, buildStep: 0.4, carry: 0.8, minSecond: 0.8, minSecondNew: 1.2 }, // ק"מ בעצימות: מינימום, תוספת לשבוע בבסיס ובבנייה, וכמה מהבסיס עובר לאינטרוולים
    shortReps: [200, 300, 400], repRest: { 200: 1, 300: 1.5, 400: 2 },
    peakWeeks: 1, buildMax: 8, buildShare: 0.55, // חלוקה לתקופות מיום המבחן אחורה. מה שנשאר הוא בסיס
    warmMin: { 20: 4, 30: 6, 45: 10 },          // ריצה קלה לפני התרגילים בחימום
    coolMin: { 20: 3, 30: 4, 45: 6 },
    deloadEvery: { slow: 3, normal: 4 },       // כל כמה שבועות מורידים עומס
    testEvery: { slow: 6, normal: 4 },         // כל כמה שבועות עושים טסט
    taperDays: 10, taperLoad: { far: 0.75, near: 0.55 },
    // בלוק של חודש: 3 שבועות עולים בהדרגה, ובשבוע הקל חוזרים לנקודת ההתחלה של הבלוק. הבלוק הבא ממשיך מאיפה שעצרנו: 2-4-6-0 ואז 8-10-12-6
    startLoad: 0.8, loadStep: 0.06, maxLoad: 1.1,
    longStep: { 20: 0.5, 30: 0.5, 45: 1 }, slowLongStep: 0.5, longMax: 1.5, // ק"מ שמוסיפים לריצה הארוכה בכל שבוע, ותקרה ביחס לזמן האימון
    prepFrom: 2,                               // תקופת הכנה רק כשיש לפחות שני בלוקים לפני הבנייה
    transitionDays: 14,                        // תוכנית שמתחילה סמוך למבחן נפתחת בשבוע מעבר קל
    feedback: { easy: 0.04, ok: 0, hard: -0.08 },
    adjMin: 0.7, adjMax: 1.15,
    // הערכה ראשונית בלבד לשיפור, אחוז לשבוע ותקרה למחזור. אחרי טסט משתמשים בקצב השיפור האישי
    gain: [{ under: 750, week: 0.35, cap: 6 }, { under: 1020, week: 0.6, cap: 10 }, { under: Infinity, week: 1.0, cap: 15 }],
    // מתחילים מאפס, שלב לכל שבוע עומס: [דקות ריצה, דקות הליכה, דקות ריצה רצופה באימון השלישי]
    zero: [[0.5, 2, 2], [0.75, 2, 3], [1, 1.5, 4], [1.5, 1.5, 6], [2, 1.5, 8], [3, 1.5, 10], [4, 1.5, 13], [5, 1, 16], [6, 1, 20], [8, 1, 24]],
    zeroReady: { 2000: 7, 3000: 8 },           // מהשלב הזה אפשר לרוץ את המרחק ברצף, ועושים טסט בשבוע הקל הבא
    zeroWeeks: { 2000: 12, 3000: 15 },         // כמה שבועות זה לוקח כולל שבועות קלים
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

  // מה הרץ עושה היום, מתוך השאלון: ק"מ שבועי, ק"מ בעצימות בשבוע (hard) ובאימון מהיר אחד (sess)
  function current(st) {
    const n = st.profile.now; if (!n || st.profile.level === 'zero') return null;
    const base = t3k(st), pace = base ? base / 3 * RULES.pace.tempo : 330, q = Math.min(n.fast || 0, n.runs);
    const sess = !q ? 0 : n.kind === 'reps' ? n.reps * n.dist / 1000 : (n.mins || 0) * 60 / pace;
    return { ...n, sess, hard: q * sess, fast: q, km: n.runs ? n.long + q * (sess + 3) + Math.max(0, n.runs - 1 - q) * n.easy : 0 };
  }
  // מי שחדש בריצה, חוזר מהפסקה או נפצע הרבה: עולים לאט יותר ומורידים עומס כל 3 שבועות
  const careful = st => { const n = current(st); return !!n && (n.since === 'new' || n.injury === 'often' || n.status === 'back' || n.status === 'base'); };
  // אותה עצימות במרחקים שונים, למשל 3 ק"מ = 200×15 = 300×10 = 400×8
  const equal = km => RULES.shortReps.map(d => ({ dist: d, reps: Math.max(3, Math.round(km * 1000 / d)) }));
  const repPace = (z, d) => d <= 200 ? z.fast : d <= 300 ? (z.fast + z.race) / 2 : z.race;
  const repRoom = m => m * RULES.reps400.overTime - RULES.warmMin[m] - 2 - RULES.coolMin[m];

  // האינטרוולים של כל שבוע בבנייה. בכל שבוע משתנה דבר אחד: עוד חזרות, פחות מנוחה, או מרחק ארוך יותר באותו ק"מ
  function ladder(st, weeks, light, held, from) {
    const z = zones(st); if (!z) return {};
    const r = RULES.reps400, m = st.profile.minutes, c = current(st), room = repRoom(m), time = (d, n, rest) => n * repPace(z, d) * d / 60000 + (n - 1) * rest, fits = x => time(x.d, x.n, x.rest) <= room;
    let x, i = 2;
    if (c) {
      i = c.fast && c.kind === 'reps' && c.dist <= 400 ? RULES.shortReps.indexOf(c.dist) : from < 2 ? 0 : from < 3 ? 1 : 2;
      const d = RULES.shortReps[i]; x = { d, n: Math.max(3, Math.round(from * 1000 / d)), rest: c.fast && c.kind === 'reps' && c.rest ? clamp(c.rest, 1, 3) : RULES.repRest[d] };
      while (!fits(x) && x.n > 3) x.n--;
    } else { const main = m - RULES.warmMin[m] - 2 - RULES.coolMin[m], min = z.race * 0.4 / 60; x = { d: 400, n: clamp(Math.round((main + r.rest) / (min + r.rest)), r.min, r.start), rest: r.rest }; }
    const first = { ...x }, out = { first }; let started = false, rested = false;
    weeks.forEach(w => {
      if (light(w)) { out[w] = { d: x.d, n: Math.max(x.d === 200 ? 4 : 3, x.n - Math.min(x.d === 400 ? r.light : 99, Math.ceil(x.n * 0.4))), rest: Math.max(x.rest, RULES.repRest[x.d]) }; rested = started; return; }
      if (started && !held.includes(w - 1)) {
        const next = RULES.shortReps[RULES.shortReps.indexOf(x.d) + 1];
        if (rested && next) { x = { d: next, n: Math.max(3, Math.round(x.n * x.d / next)), rest: Math.max(x.rest, RULES.repRest[next]) }; while (!fits(x) && x.n > 3) x.n--; }
        else { const add = Math.max(1, Math.round(clamp(x.n * x.d / 1000 * 0.2, 0.2, 0.4) * 1000 / x.d)); let k = add; while (k && !fits({ ...x, n: x.n + k })) k--; if (k) x = { ...x, n: x.n + k }; else if (x.rest > r.minRest) x = { ...x, rest: x.rest - r.restStep }; }
      }
      started = true; rested = false; out[w] = { ...x };
    });
    return out;
  }

  // קצב השיפור האישי, אחוז לשבוע, מתוך התוצאות האחרונות
  function personalRate(st) {
    const rs = st.results.slice(-3); if (rs.length < 2) return null;
    const a = rs[0], b = rs[rs.length - 1], weeks = diff(a.date, b.date) / 7; if (weeks < 3) return null;
    const x = convert(a.sec, a.dist, 3000), y = convert(b.sec, b.dist, 3000);
    return clamp((x - y) / x * 100 / weeks, 0.1, 2);
  }

  // כמה שבועות עד ליעד. מה שלא נכנס במחזור אחד ממשיך למחזור הבא, אחרי 4 שבועות קלים
  function weeksTo(st, goal) {
    const p = st.profile, r = latest(st); let t = convert(r.sec, r.dist, p.dist), total = 0, own = personalRate(st);
    for (let i = 0; i < 8; i++) {
      const g = RULES.gain.find(x => adjusted(st, convert(t, p.dist, 3000)) < x.under), rate = own || g.week, need = (t - goal) / t * 100; own = null;
      if (need <= g.cap) return Math.ceil(total + Math.max(0, need) / rate);
      total += g.cap / rate + 4; t *= 1 - g.cap / 100;
    }
    return null;
  }
  function realism(st, today) {
    const p = st.profile, weeks = Math.max(0, diff(today, p.testDate) / 7);
    if (p.level === 'zero') {
      const need = RULES.zeroWeeks[p.dist];
      return { state: weeks >= need + 4 ? 'ok' : weeks >= need ? 'push' : 'no', weeks, needWeeks: need, zero: true };
    }
    const r = latest(st); if (!r) return null;
    const now = convert(r.sec, r.dist, p.dist), g = RULES.gain.find(x => adjusted(st, t3k(st)) < x.under);
    const need = (now - p.goal) / now * 100, own = personalRate(st), rate = own || g.week, can = Math.min(g.cap, rate * weeks);
    const state = need <= can ? 'ok' : need <= can * 1.5 ? 'push' : 'no';
    return { state, weeks, now, need, likely: now * (1 - can / 100), at: w => now * (1 - Math.min(g.cap, rate * w) / 100), needWeeks: weeksTo(st, p.goal), personal: !!own, overCap: need > g.cap, met: need <= 0 };
  }

  function feedback(st) {
    const since = latest(st) ? latest(st).date : '';
    let load = 1, pace = 1, prev = null;
    Object.keys(st.log).sort().forEach(d => {
      const f = st.log[d].feel; if (!f) return;
      load = clamp(load + RULES.feedback[f], RULES.adjMin, RULES.adjMax);
      if (d > since) {
        const h = (st.log[d].run || {}).hit; // מדידת GPS: מהר מהיעד בלי להתאמץ מדי, או לאט מהיעד בלי שהיה קל
        if (h && h <= 0.97 && f !== 'hard') pace -= 0.01; else if (h && h >= 1.04 && f !== 'easy') pace += 0.01;
        if (f === prev && f === 'easy') pace -= 0.01;
        if (f === prev && f === 'hard') pace += 0.02;
        prev = f;
      }
    });
    return { load, pace: clamp(pace, 0.95, 1.08) };
  }

  // קצבי אימון מתוך קצב 3000 מטר (שניות לק"מ)
  const zonesAt = k => { const z = RULES.pace; return { fast: k * z.fast, race: k * z.race, tempo: k * z.tempo, easy: [k * z.easyFrom, k * z.easyTo], long: [k * z.longFrom, k * z.longTo], rec: [k * z.recFrom, k * z.recTo] }; };
  function zones(st) { const base = t3k(st); return base ? zonesAt(base / 3 * feedback(st).pace) : null; }
  // מחשבון: כל הקצבים לתוצאה אחת. reps: זמן לכל חזרה, times: תוצאות שוות ערך
  function paces(sec, dist, factor = 1) {
    const k = convert(sec, dist, 3000) / 3 * factor, z = zonesAt(k);
    return { ...z, reps: [200, 300, 400, 600, 800, 1000].map(d => ({ dist: d, pace: repPace(z, d), sec: repPace(z, d) * d / 1000 })), times: [1000, 1500, 2000, 3000, 5000, 10000].map(d => ({ dist: d, sec: convert(sec, dist, d) })) };
  }
  // כמה מהר רצו בפועל את הקטעים המהירים מול היעד. קטן מ-1 זה מהר יותר. ב-GPS סומכים רק על מספיק מרחק
  function analyse(steps, km, secs) {
    let d = 0, t = 0, want = 0;
    steps.forEach((x, i) => { if (x.kind !== 'work' || x.move || typeof x.pace !== 'number' || x.watch || (secs[i] || 0) < 40) return; d += km[i] || 0; t += secs[i]; want += secs[i] / x.pace; });
    if (d < 0.6) return null; const hit = want / d; return hit > 0.7 && hit < 1.4 ? { hit, pace: t / d, target: t / want } : null;
  }

  const step = (kind, label, min, pace, move, feel) => ({ kind, label, sec: Math.round(min * 60), pace: pace || null, move: move || null, feel: feel ? RULES.feel[feel] : null });
  function warm(st, z) {
    const m = st.profile.minutes;
    return [step('easy', 'ריצה קלה לחימום', RULES.warmMin[m], z && z.easy, null, 'easy'), step('drill', 'ברכיים גבוהות', 0.5, null, 'knees'),
      step('rest', 'הליכה', 0.5), step('drill', 'עקב לישבן', 0.5, null, 'kicks'), step('rest', 'הליכה', 0.5)];
  }
  function reps(n, min, rest, label, pace, feel, restKind = 'rest', restLabel = 'מנוחה בהליכה') {
    const out = [];
    for (let i = 0; i < n; i++) { out.push(step('work', `${label} ${i + 1} מתוך ${n}`, min, pace, null, feel)); if (i < n - 1) out.push(step(restKind, restLabel, rest)); }
    return out;
  }
  const mins = steps => Math.round(steps.reduce((a, s) => a + s.sec, 0) / 60);
  const minText = m => m === 1 ? 'דקה' : m === 0.5 ? '30 שניות' : m === 1.5 ? 'דקה וחצי' : m === 0.75 ? '45 שניות' : m === 2.5 ? '2 דקות וחצי' : m === 2 ? '2 דקות' : `${m} דקות`;

  function make(type, st, load, o) {
    const p = st.profile, z = zones(st), m = p.minutes, main = m - RULES.warmMin[m] - 2 - RULES.coolMin[m]; // main: הדקות שנשארות לחלק העיקרי
    const cool = () => step('easy', 'ריצה קלה לשחרור', RULES.coolMin[m], z && z.easy, null, 'easy');
    let s;
    if (type === 'zero') {
      const g = clamp(o.zeroStage, 0, RULES.zero.length - 1), [r, w, c0] = RULES.zero[g], cont = Math.min(c0, m === 20 ? 20 : 24), kind = o.zeroKind;
      const wu = m === 20 ? 3 : 5, cd = m === 20 ? 2 : 4, room = Math.min(m - wu - cd, 18 + g * 2) * clamp(load / RULES.startLoad, 0.7, 1);
      const time = kind === 'short' ? room * 0.8 : kind === 'cont' ? room - cont - 2 : room, n = Math.max(kind === 'cont' ? 0 : 2, Math.floor((time + w) / (r + w)));
      const steps = [step('rest', 'הליכה מתגברת לחימום', wu)];
      if (kind === 'cont') { steps.push(step('work', 'ריצה רצופה', cont, null, null, 'easy')); if (n) steps.push(step('rest', 'הליכה', 2)); }
      steps.push(...reps(n, r, w, 'ריצה', null, 'easy', 'rest', 'הליכה'), step('rest', 'הליכה לשחרור', cd));
      const rw = `${n} × ${minText(r)} ריצה, ${minText(w)} הליכה`;
      s = { title: kind === 'cont' ? 'ריצה רצופה' : 'ריצה והליכה', why: 'לאט, בקצב שאפשר לדבר בו. אם מתנשפים, מאטים. מהירות תגיע אחר כך.', main: kind === 'cont' ? `${minText(cont)} ברצף${n ? ` ואז ${rw}` : ''}` : rw, steps };
    } else if (type === 'intervals') {
      let { d, n, rest } = o.iv;
      if (o.taper) { const km = n * d / 1000; d = Math.min(d, 300); n = km / (d === 300 ? 0.4 : 0.2) * RULES.reps400.taper; rest = Math.max(rest, RULES.repRest[d]); } // לפני המבחן: קצר, מהיר ומעט
      const v = o.taper ? z.fast : repPace(z, d);
      n = Math.max(3, Math.round(n * clamp(o.mult || 1, 0.6, 1.1)));
      s = { title: 'אינטרוולים', why: 'כל החזרות באותו קצב, גם האחרונה. בלי מסלול מדוד רצים לפי הטיימר.', main: `${n} × ${d} מטר, מנוחה ${minText(rest)}`, pace: v, reps: n, rest, dist: d, steps: [...warm(st, z), ...reps(n, v * d / 60000, rest, `${d} מטר,`, v, 'race'), cool()] };
    } else if (type === 'fartlek') {
      // קצר ועצים: מתאים למבחן של 2000 ו-3000 יותר מפארטלק ארוך
      const x = clamp((o.baseStep || 0) - (o.drop ? 2 : 0), 0, 2), min = [0.5, 0.75, 1][x], easy = [1, 1.5, 1.5][x], n = Math.max(4, Math.min(Math.round((main + easy) / (min + easy) * load), 14, Math.floor((o.cap || 99) * z.race / 60 / min)));
      s = { title: 'פארטלק קצר', why: 'משחק של מהיר וקל בלי לעצור. מכין את הגוף לאינטרוולים.', main: `${n} × ${minText(min)} מהיר, ${minText(easy)} קל`, pace: z.race, steps: [...warm(st, z), ...reps(n, min, easy, 'מהיר', z.race, 'race', 'easy', 'ריצה קלה'), cool()] };
    } else if (type === 'short') {
      const min = z.fast * 0.2 / 60, n = clamp(Math.min(Math.round((main + 1) / (min + 1) * load), Math.floor((o.cap || 99) / 0.2)), 4, 12);
      s = { title: 'מהירות קצרה', why: 'חזרות קצרות ומהירות, כדי שיישאר לכם סיום חזק במבחן.', main: `${n} × 200 מטר, מנוחה דקה`, pace: z.fast, steps: [...warm(st, z), ...reps(n, min, 1, '200 מטר,', z.fast, 'race'), cool()] };
    } else if (type === 'hills') {
      const min = [0.5, 0.75, 1][clamp((o.baseStep || 0) - (o.drop ? 2 : 0), 0, 2)], down = min * 2, n = clamp(Math.min(Math.round((main + down) / (min + down) * load), Math.floor((o.cap || 99) * z.tempo / 60 / min)), 4, 10);
      s = { title: 'עליות', why: 'בונה כוח וטכניקה. בעלייה מתונה, לפי מאמץ ולא לפי קצב. בירידה רצים קל.', main: `${n} × ${minText(min)} בעלייה`, steps: [...warm(st, z), ...reps(n, min, down, 'עלייה', null, 'hill', 'easy', 'ירידה בריצה קלה'), cool()] };
    } else if (type === 'progress') {
      const total = Math.max(14, Math.round(m * 0.9 * load)), end = Math.max(3, Math.min(Math.round(total * 0.25), Math.floor((o.cap || 99) * z.tempo / 60)));
      s = { title: 'ריצה מתגברת', why: 'מתחילים קל ומסיימים חזק. מלמד לסיים ריצה מהר גם כשעייפים.', main: `${minText(total - end)} קל, ${minText(end)} מהר`, steps: [step('easy', 'ריצה קלה', total - end, z.easy, null, 'easy'), step('work', 'מגבירים', end, z.tempo, null, 'tempo')] };
    } else if (type === 'tempo') {
      const total = Math.max(6, Math.min(Math.round(main * 0.9 * load), Math.floor((o.cap || 99) * z.tempo / 60))), n = total > 12 ? 2 : 1, min = Math.round(total / n);
      s = { title: 'ריצת קצב', why: 'מלמד את הגוף להחזיק קצב לא נוח לאורך זמן, בדיוק כמו במבחן.', main: n > 1 ? `${n} × ${minText(min)}, מנוחה דקה` : minText(min), pace: z.tempo, steps: [...warm(st, z), ...reps(n, min, 1, 'קצב', z.tempo, 'tempo'), cool()] };
    } else if (type === 'sharpen') {
      s = { title: 'ריצת חידוד', why: 'קצר וקל, רק להעיר את הרגליים. מסיימים רעננים.', main: '10 דקות קל ו-3 הגברות קצרות', steps: [step('easy', 'ריצה קלה', 10, z.easy, null, 'easy'), ...reps(3, 0.25, 1, 'הגברה', z.fast, null), step('rest', 'הליכה לשחרור', 3)] };
    } else if (type === 'easy') {
      const c = current(st), full = Math.round(m * 0.85 * load), known = c ? (c.easy || c.long || 2) + 0.5 * (o.level || 0) : 99, min = Math.max(12, Math.min(full, Math.round(known * (z.easy[0] + z.easy[1]) / 120 * clamp(o.mult || 1, 0.6, 1.1))));
      s = { title: 'ריצה קלה', why: 'בונה סיבולת. אם אי אפשר לדבר תוך כדי, מאטים.', main: minText(min), pace: z.easy, steps: [step('easy', 'ריצה קלה', min, z.easy, null, 'easy')] };
    } else if (type === 'long') {
      const per = (z.long[0] + z.long[1]) / 120, c = current(st), inc = isSlow(st) || careful(st) || (c && c.long < 6) ? RULES.slowLongStep : RULES.longStep[m], half = v => Math.round(v * 2) / 2;
      // מתחילים מהריצה הארוכה שעושים היום
      const from = c ? Math.max(2, c.long) - inc : half(m * 0.75 / per), top = Math.max(Math.floor(m * RULES.longMax / per * 2) / 2, c ? c.long + 2 : 0); // תמיד נשאר לאן לגדול
      const km = Math.max(2, half((Math.min(from + inc * ((o.level || 0) + (o.drop || 0)), top) - inc * (o.drop || 0)) * clamp(o.mult || 1, 0.6, 1.1))), min = Math.round(km * per);
      s = { title: 'ריצה ארוכה קלה', why: 'המרחק עולה קצת בכל שבוע ויורד בשבוע הקל. הקצב נשאר קל.', main: `${km} ק"מ`, km, pace: z.long, steps: [step('easy', 'ריצה ארוכה קלה', min, z.long, null, 'easy')] };
    } else if (type === 'strength') {
      const n = load < 0.7 || m === 20 || p.level === 'zero' || o.phase === 'build' ? 2 : 3, steps = [];
      const ex = [['squat', 'סקוואט'], ['lunge', 'מכרעים'], ['bridge', 'גשר ישבן'], ['calf', 'עליות תאומים'], ['plank', 'פלאנק']];
      for (let r = 0; r < n; r++) ex.forEach(([id, name]) => { steps.push(step('work', `${name}, סבב ${r + 1}`, 0.6667, null, id)); steps.push(step('rest', 'מנוחה', 0.3334)); });
      steps.pop();
      s = { title: 'כוח לרצים', why: 'רגליים וליבה חזקות מחזיקות טכניקה בסוף הריצה. בלי ציוד.', main: `${n} סבבים של 5 תרגילים`, steps };
    } else {
      const off = type === 'official';
      s = { title: off ? 'יום המבחן' : 'טסט התקדמות', why: off ? (p.level === 'zero' ? 'רצים קל ורצוף. מותר ללכת, העיקר לסיים.' : 'פותחים בקצב היעד, שומרים באמצע ונותנים הכול בסוף.') : (p.level === 'zero' ? 'רצים קל, בלי לעצור. הזמן לא חשוב, רק הרצף.' : 'רצים את המרחק הכי מהר שאפשר בקצב אחיד. התוצאה מעדכנת את כל התוכנית.'), main: `${p.dist} מטר`, isTest: true, pace: p.level === 'zero' ? null : p.goal / p.dist * 1000, steps: z ? warm(st, z) : [step('rest', 'הליכה מהירה לחימום', 5)] };
    }
    return { type, ...s, minutes: mins(s.steps) + (s.isTest ? Math.round((p.goal || 1200) / 60) : 0) };
  }

  // ק"מ של אימון: סך הכול, ומתוכו כמה בעצימות. הליכה ותרגילים לא נספרים
  function volume(s, st) {
    const z = zones(st); if (!z || !s.steps) return { km: 0, hard: 0 };
    const easy = (z.easy[0] + z.easy[1]) / 2; let km = 0, hard = 0;
    s.steps.forEach(x => { if (x.kind === 'easy') km += x.sec / (Array.isArray(x.pace) ? (x.pace[0] + x.pace[1]) / 2 : easy); else if (x.kind === 'work' && !x.move) { const d = x.sec / (x.pace || z.tempo); km += d; hard += d; } });
    if (s.isTest) { km += st.profile.dist / 1000; hard += st.profile.dist / 1000; }
    return { km, hard };
  }
  const weekVolume = (list, st) => list.reduce((a, s) => { const v = volume(s, st); return { km: a.km + v.km, hard: a.hard + v.hard }; }, { km: 0, hard: 0 });

  const EXTRA = { 2: [], 3: ['long'], 4: ['easy', 'long'], 5: ['easy', 'strength', 'long'] };
  const QUALITY = new Set(['intervals', 'tempo', 'fartlek', 'hills', 'progress', 'test', 'sharpen', 'short']);
  // שני אימוני איכות רחוקים ככל האפשר זה מזה. אם אין יום הפרדה, השני הופך לריצה קלה
  function layout(days) {
    let best = [0, 1], score = 0;
    for (let i = 0; i < days.length; i++) for (let j = i + 1; j < days.length; j++) { const g = (days[j] - days[i] + 7) % 7, d = Math.min(g, 7 - g); if (d > score) { score = d; best = [i, j]; } }
    const extra = EXTRA[days.length].slice();
    return days.map((_, i) => i === best[0] ? 'q1' : i === best[1] ? (score > 1 ? 'q2' : 'q2easy') : extra.shift());
  }
  // מתחילים: עד 3 ימי ריצה עם יום הפרדה, ושאר הימים כוח
  function zeroLayout(days) {
    const ok = a => a.every((i, x) => a.every((j, y) => { if (x >= y) return true; const g = (days[j] - days[i] + 7) % 7; return Math.min(g, 7 - g) > 1; }));
    let best = [0];
    for (let b = 1; b < 1 << days.length; b++) { const a = days.map((_, i) => i).filter(i => b >> i & 1); if (a.length <= 3 && a.length > best.length && ok(a)) best = a; }
    const kinds = { 1: ['cont'], 2: ['main', 'cont'], 3: ['short', 'main', 'cont'] }[best.length];
    return days.map((_, i) => best.includes(i) ? kinds[best.indexOf(i)] : 'strength');
  }
  // חלוקה לתקופות לפי מספר השבועות, מהמבחן אחורה
  function periods(W, cycle = 4) {
    const rest = Math.max(0, W - RULES.peakWeeks); let base = rest - Math.min(RULES.buildMax, Math.ceil(rest * RULES.buildShare));
    // לפני הבנייה עוצרים בשבוע קל, כדי שהבנייה תתחיל בלוק שלם
    if (base >= cycle - 1) base = Math.max(cycle, Math.round(base / cycle) * cycle);
    const prep = base >= cycle * RULES.prepFrom ? cycle : 0;
    return { prep, base: base - prep, build: rest - base, peak: W - rest };
  }

  function build(st, today) {
    const p = st.profile, zero = p.level === 'zero', slow = isSlow(st), k = slow || careful(st) ? 'slow' : 'normal', cur = zero ? null : current(st);
    const totalDays = diff(p.start, p.testDate), W = Math.max(1, Math.ceil(totalDays / 7));
    const fb = feedback(st), list = [], days = [...p.days].sort(), P = periods(W, RULES.deloadEvery[k]), fit = !zero && !slow && days.length >= 4, pre = P.prep + P.base;
    const rested = st.results.some(r => r.kind === 'official' && r.date <= p.start && diff(r.date, p.start) <= RULES.transitionDays);
    const startDow = parse(p.start).getDay(), rel = d => (d - startDow + 7) % 7;
    // השבוע של התוכנית מתחיל ביום ההתחלה, לא ביום ראשון
    const order = days.sort((a, b) => rel(a) - rel(b)), slots = zero ? zeroLayout(order) : layout(order), testIdx = zero ? slots.indexOf('cont') : slots.findIndex(x => x[0] === 'q' && x[1] === '2');
    const thisWeek = Math.floor(diff(p.start, today) / 7) + 1, weekOf = d => Math.floor(diff(p.start, d) / 7) + 1, light = n => n % RULES.deloadEvery[k] === 0;
    // מתחילים: עולים שלב אחרי שבוע שבו בוצעו לפחות חצי מהריצות ורובן לא היו קשות מדי
    const runs = slots.filter(x => x !== 'strength').length, passed = n => {
      if (n >= thisWeek) return true;
      const l = Object.keys(st.log).filter(d => weekOf(d) === n && st.log[d].type === 'zero').map(d => st.log[d].feel);
      return l.length >= Math.ceil(runs / 2) && l.filter(f => f === 'hard').length <= l.length / 2;
    };
    const stageAt = n => { let c = 0; for (let x = 1; x < n; x++) if (!light(x) && passed(x)) c++; return Math.max(0, light(n) ? c - 2 : c); };
    const zeroTest = n => { let c = 0; for (let x = 1; x < n; x++) if (!light(x) && passed(x)) c++; return light(n) && c - 1 >= RULES.zeroReady[p.dist]; };
    for (let i = 0; i < totalDays; i++) {
      const date = add(p.start, i), dow = parse(date).getDay(), left = totalDays - i, w = Math.floor(i / 7), n = w + 1;
      // יום לפני המבחן: חידוד קל למי שמתאמן הרבה ומנוחה יומיים לפני, ולכל השאר מנוחה מלאה
      if (left === 1 && fit) { list.push({ date, week: n, type: 'sharpen', taper: true, phase: 'peak' }); continue; }
      if (!days.includes(dow) || left === 1 || (left === 2 && fit)) continue;
      const taper = left <= RULES.taperDays, idx = order.indexOf(dow), slot = slots[idx];
      const phase = rested && w === 0 && W > 3 ? 'transition' : w < P.prep ? 'prep' : w < pre ? 'base' : w < pre + P.build ? 'build' : 'peak';
      const deload = !taper && n % RULES.deloadEvery[k] === 0, testWeek = !taper && left > 14 && (zero ? zeroTest(n) : n % RULES.testEvery[k] === 0);
      let type = slot;
      // מעבר: רק קל. הכנה: אימון איכות קטן אחד. בסיס: עליות ופארטלק. בנייה: אינטרוולים וטמפו
      if (slot === 'q1') type = { transition: 'easy', prep: 'progress', base: p.hills ? 'hills' : 'fartlek' }[phase] || 'intervals';
      if (slot === 'q2') type = { transition: 'easy', prep: 'easy', base: p.hills ? 'fartlek' : 'progress' }[phase] || 'tempo';
      if (cur && type === 'tempo' && cur.weak === 'finish' && phase === 'build' && (w - pre) % 2) type = 'short'; // חסר סיום מהיר: טמפו ומהירות קצרה לסירוגין
      if (cur && type === 'tempo' && cur.weak === 'legs' && phase === 'build' && p.hills && (w - pre) % 2) type = 'hills'; // חסר כוח ברגליים: ממשיכים עליות גם בבנייה
      if (slot === 'q2easy') type = 'easy';
      const firstBlock = w < RULES.deloadEvery[k];
      if (cur && slot === 'q2' && (cur.other === 'lots' || (firstBlock && !cur.fast))) type = 'easy'; // אימון איכות אחד בלבד
      if (cur && slot === 'easy' && firstBlock && cur.runs <= 2) type = 'strength'; // לא מוסיפים בבת אחת הרבה ימי ריצה
      if (zero) type = slot === 'strength' ? 'strength' : 'zero';
      if (taper && (type === 'long' || type === 'strength' || left <= 3) && !zero) type = 'easy';
      if (testWeek && idx === testIdx) type = 'test';
      list.push({ date, week: n, type, deload, taper, near: left <= 7, phase, second: slot === 'q2', zeroStage: stageAt(n), zeroKind: slot });
    }
    // גם ביום שלפני טסט לא מתאמנים חזק
    list.filter(x => x.type === 'test').forEach(x => { const b = list.findIndex(y => y.date === add(x.date, -1)); if (b >= 0) { if (fit) list[b].type = 'sharpen'; else list.splice(b, 1); } const a = list.find(y => y.date === add(x.date, 1)); if (a && QUALITY.has(a.type)) a.type = 'easy'; });
    list.push({ date: p.testDate, week: W, type: 'official', phase: 'peak' });

    // אימונים שהתפספסו
    // אימון אחד: ממשיכים הלאה. שבוע שלם: לא מעלים עומס. שבועיים ומעלה: גם יורדים
    const pain = st.pain, back = pain && (pain.level === 'light' ? add(pain.date, 3) : pain.resumed || null);
    const paused = d => !!pain && d >= pain.date && (!back || d < back);
    const missed = list.filter(s => s.date < today && !st.log[s.date] && !paused(s.date));
    missed.forEach(s => { s.missed = true; });
    const held = [];
    for (let n = 1; n < thisWeek && n <= W; n++) if (!Object.keys(st.log).some(d => Math.floor(diff(p.start, d) / 7) + 1 === n) && list.some(s => s.week === n)) held.push(n);
    const last = Object.keys(st.log).filter(d => d < today).sort().pop() || p.start;
    const cut = diff(last, today) >= 14 ? 0.75 : 1;
    // מיקום בהתקדמות האינטרוולים: שבועות עומס בבנייה, בלי שבועות קלים ובלי שבועות שהתפספסו
    const since = (from, n) => { let c = 0; for (let x = from + 1; x < n; x++) if (!light(x) && !held.includes(x)) c++; return c; };
    // דרגת העומס: בלוק ראשון 1,2,3 ואז 0. בלוק שני ממשיך 4,5,6 ואז 3. שבוע שלם שהתפספס לא נספר כעלייה
    const cyc = RULES.deloadEvery[k], up = cyc - 1, levelOf = n => Math.max(0, Math.floor((n - 1) / cyc) * up + (light(n) ? 0 : (n - 1) % cyc + 1) - held.filter(x => x < n).length);
    // בשבוע קל יורדים מהשיא של הבלוק בפועל, כדי שגם מי שהגיע לתקרה יקבל הקלה אמיתית
    const loadOf = s => {
      if (s.taper) return s.near ? RULES.taperLoad.near : RULES.taperLoad.far;
      const drop = light(s.week) ? up : 0;
      return Math.min(RULES.maxLoad, RULES.startLoad + RULES.loadStep * (levelOf(s.week) + drop)) - RULES.loadStep * drop;
    };

    // יעד הק"מ בעצימות: מתחילים ממה שעושים היום ועולים לאט בבסיס, ואז בבנייה
    const loadsTo = (a, b) => { let c = 0; for (let x = a + 1; x < b; x++) if (!light(x) && !held.includes(x)) c++; return c; };
    const G = RULES.start, slowBy = careful(st) ? 0.5 : 1, sess0 = cur ? Math.max(G.hard, cur.sess) : 0, week0 = cur ? Math.max(G.hard, cur.hard) : 0;
    const grow = n => (G.baseStep * loadsTo(0, Math.min(n, pre + 1)) + (n > pre + 1 ? G.buildStep * loadsTo(pre, n) : 0)) * slowBy;
    const from = cur ? Math.max(sess0, (sess0 + grow(pre + 1)) * G.carry) : 0, iv = ladder(st, Array.from({ length: Math.max(0, W - pre) }, (_, i) => pre + 1 + i), light, held, from);
    list.sort((a, b) => a.date < b.date ? -1 : 1);
    const sessions = list.map(s => {
      const done = st.log[s.date];
      if (done) return { ...s, ...done.snap, date: s.date, week: s.week, done, missed: false };
      let load = loadOf(s) * fb.load, type = s.type;
      if (s.date >= today && diff(today, s.date) < 7) load *= cut;
      if (paused(s.date) && s.date >= today) return { ...s, type: 'rest', title: 'מנוחה', main: 'עד שהכאב עובר', why: '', steps: [], minutes: 0, paused: true };
      if (back && s.date >= back && diff(back, s.date) < 7) { load *= 0.7; if (QUALITY.has(type) || type === 'long') type = zero ? 'zero' : 'easy'; }
      const o = { ...s, mult: load / loadOf(s), level: levelOf(s.week), drop: light(s.week) ? up : 0, iv: s.taper ? iv.first : iv[s.week] || iv.first, baseStep: since(P.prep, s.week) };
      return { ...s, ...make(type, st, load, o), date: s.date, week: s.week, load, remake: (cap, t) => make(t || type, st, load, { ...o, cap }) };
    });
    // העצימות השבועית. אימון ראשון: לא יותר ממה שהרץ בנה עד עכשיו. אימון שני: רק מה שנשאר מהשבוע
    if (!zero && zones(st)) {
      const todo = s => s.remake && s.date >= today;
      if (cur) sessions.forEach(s => {
        if (!todo(s) || !['fartlek', 'hills', 'progress'].includes(s.type) || s.second) return;
        const cap = (sess0 + grow(s.week)) * (s.deload ? 0.6 : 1); if (volume(s, st).hard > cap) Object.assign(s, s.remake(cap));
      });
      sessions.forEach(s => {
        if (!s.second || !todo(s) || !['tempo', 'fartlek', 'progress', 'short', 'hills'].includes(s.type)) return;
        const rest = weekVolume(sessions.filter(x => x.week === s.week && x !== s), st), own = volume(s, st), H = RULES.hardShare;
        const share = Math.max(0, (H * (rest.km + own.km - own.hard) - rest.hard) / (1 - H)), left = cur ? week0 + grow(s.week) - rest.hard : 99, allowed = Math.min(share, left);
        if (cur && left < (cur.fast ? G.minSecond : G.minSecondNew)) Object.assign(s, s.remake(1, 'easy')); else if (own.hard > allowed) Object.assign(s, s.remake(allowed || 0.1));
      });
    }
    sessions.forEach(s => { delete s.remake; });
    // אימון שבוצע ביום שאינו ביומן הרגיל (למשל אימון שהועבר)
    Object.keys(st.log).forEach(d => { if (!sessions.some(s => s.date === d) && d >= p.start) sessions.push({ ...st.log[d].snap, date: d, week: Math.floor(diff(p.start, d) / 7) + 1, done: st.log[d] }); });
    sessions.sort((a, b) => a.date < b.date ? -1 : 1);
    return { sessions, weeks: W, cut, held: held.includes(thisWeek - 1), periods: P, missed: missed.length, feedback: fb, painBack: back, painPaused: paused(today) };
  }
  root.BR_ENGINE = { RULES, current, careful, equal, iso, parse, add, diff, convert, fmt, latest, t3k, realism, weekVolume, volume, personalRate, periods, layout, zones, paces, analyse, weeksTo, feedback, build, make, QUALITY };
})(typeof window === 'undefined' ? module.exports : window);
