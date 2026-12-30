(function () {
  const E = window.BR_ENGINE, D = window.BR_DATA, FIG = window.BR_FIG, I = window.BR_ICON, KEY = 'barorun_v1';
  const $ = s => document.querySelector(s), app = $('#app'), nav = $('#nav'), sheet = $('#sheet'), player = $('#player');
  const N = window.BR_NATIVE || null; // קיים רק באפליקציית האייפון
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'], now = () => E.iso(new Date());
  const T = s => `<span class="ltr num">${E.fmt(s)}</span>`;
  const date = s => { const d = E.parse(s); return `${d.getDate()}.${d.getMonth() + 1}`; };
  const pace = p => p == null ? '' : Array.isArray(p) ? `<span class="ltr num">${E.fmt(p[0])}–${E.fmt(p[1])}</span> לק"מ` : `${T(p)} לק"מ`;
  const cat = id => D.CATEGORIES.find(c => c.id === id);
  let view = 'today', S = load(), onb = null, plan = null, timer = null;

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); if (N) N.save(JSON.stringify(S)); } catch (e) { /* מצב פרטי: ממשיכים בלי שמירה */ } }

  /* ---------- מסלול ---------- */
  function oval(frac) {
    // מתחילים מאמצע הישורת התחתונה ורצים נגד כיוון השעון
    const path = 'M160 132H246A58 58 0 0 0 246 16H74A58 58 0 0 0 74 132Z', arc = Math.PI * 58, L = 172 * 2 + 2 * arc; let s = Math.min(Math.max(frac, 0), 1) * L, x, y;
    if (s <= 86) { x = 160 + s; y = 132; } else if ((s -= 86) <= arc) { const a = s / 58; x = 246 + 58 * Math.sin(a); y = 74 + 58 * Math.cos(a); }
    else if ((s -= arc) <= 172) { x = 246 - s; y = 16; } else if ((s -= 172) <= arc) { const a = s / 58; x = 74 - 58 * Math.sin(a); y = 74 - 58 * Math.cos(a); } else { x = 74 + s - arc; y = 132; }
    return `<svg class="mini" viewBox="0 0 320 148" fill="none" aria-hidden="true"><rect x="3" y="3" width="314" height="142" rx="71" stroke="#38423b" stroke-width="4"/><path d="${path}" stroke="#38423b" stroke-width="14"/><path d="${path}" stroke="#2e8b57" stroke-width="14" pathLength="100" stroke-dasharray="${frac > 0 ? Math.min(frac, 1) * 100 : 0.01} 200"/><circle cx="${x}" cy="${y}" r="15" fill="#ffd84a" stroke="#0e110f" stroke-width="5"/></svg>`;
  }
  const LOGO = `<div class="logo"><svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true"><rect width="44" height="44" fill="#0e110f"/><rect x="9" y="14" width="26" height="16" rx="8" stroke="#fff" stroke-width="2.500"/><circle cx="29" cy="15" r="3.200" fill="#ffd84a"/></svg><span><b>barorun</b><small>הכנה לבר-אור</small></span></div>`;

  /* ---------- הרשמה ---------- */
  const opt = (name, val, label, small, on, type = 'radio') => `<label><input type="${type}" name="${name}" value="${val}" ${on ? 'checked' : ''}><span>${label}${small ? `<small>${small}</small>` : ''}</span></label>`;
  const timeIn = (id, sec) => `<div class="time"><label>דקות<input type="number" inputmode="numeric" id="${id}-m" min="4" max="59" value="${sec ? Math.floor(sec / 60) : ''}"></label><i>:</i><label>שניות<input type="number" inputmode="numeric" id="${id}-s" min="0" max="59" value="${sec ? Math.round(sec) % 60 : ''}"></label></div>`;
  function readTime(id, dist) {
    const m = +$(`#${id}-m`).value, s = +($(`#${id}-s`).value || 0), t = m * 60 + s;
    if (!Number.isInteger(m) || !Number.isInteger(s) || s > 59 || s < 0) return null;
    return t >= dist * 0.145 && t <= dist * 0.9 ? t : null; // בערך 2:25 עד 15:00 לק"מ
  }
  const BAD_TIME = 'הזמן לא נראה תקין. בדקו דקות ושניות.';

  const numIn = (id, label, val, hint, unit) => `<label><span class="lab">${label}</span><span class="unit"><input type="number" inputmode="decimal" step="any" min="0" id="${id}" value="${val || ''}">${unit ? `<span>${unit}</span>` : ''}</span>${hint ? `<small class="soft">${hint}</small>` : ''}</label>`;
  // סדר המסכים: מבחן, תוצאה, נפח, מהירות, גוף, יעד, ימים. מתחילים מאפס מדלגים על השאלון
  const steps = o => o.have === 'zero' ? [1, 2, 3, 4] : (o.now || {}).runs === 0 ? [1, 2, 5, 7, 3, 4] : [1, 2, 5, 6, 7, 3, 4];
  const km1 = x => Math.round(x * 10) / 10;
  const same = km => E.equal(km).map(x => `<span class="ltr num">${x.dist}×${x.reps}</span>`).join(' או ');
  const pick = n => (document.querySelector(`#onb [name=${n}]:checked`) || {}).value;
  function sum5() { const el = $('#q-km'); if (!el) return; const r = +pick('runs') || 0, l = +$('#long').value, e = r > 1 ? +$('#easy').value : 0; el.hidden = !(r && l && (r === 1 || e)); el.innerHTML = `<span>נפח שבועי משוער</span><b><span class="num">${km1(l + (r - 1) * e)}</span> ק"מ</b>`; }
  // סיכום חי של העצימות במסך המהירות
  function sum6() {
    const el = $('#q-sum'); if (!el) return; const n = +pick('fast'), r = pick('kind') === 'reps' && +pick('kdist') * +$('#reps').value / 1000;
    el.innerHTML = pick('fast') === undefined ? '' : !n ? `נתחיל מק"מ אחד בעצימות, למשל ${`<span class="ltr num">200×5</span>`}.` : r > 0 ? `זה ${km1(r)} ק"מ בעצימות. בערך כמו ${same(r)}.` : '';
  }
  // סיכום השאלון: איפה הרץ היום ומה זה משנה בתוכנית
  function startNote() {
    const c = E.current(S); if (!c) return ''; const n = c.sess, L = [];
    L.push(c.runs ? `היום אתם על בערך ${Math.round(c.km)} ק"מ בשבוע, מהם ${km1(c.hard)} בעצימות.` : 'היום אתם לא רצים באופן קבוע.');
    L.push(n >= 1 ? `אימון מהיר אחד שלכם הוא ${km1(n)} ק"מ בעצימות, בערך כמו ${same(n)}. משם עולים.` : 'מתחילים מק"מ אחד בעצימות, בערך כמו <span class="ltr num">200×5</span>, ועולים לאט.');
    if (E.careful(S)) L.push(c.injury === 'often' ? 'בגלל הפציעות עולים לאט, ויש שבוע קל כל 3 שבועות.' : c.status === 'back' ? 'אחרי הפסקה חוזרים בהדרגה: עולים לאט, ויש שבוע קל כל 3 שבועות.' : 'הגוף עוד מתרגל לריצה, אז עולים לאט ויש שבוע קל כל 3 שבועות.');
    if (c.other === 'lots') L.push('יש לכם עוד הרבה ספורט, אז יש רק אימון ריצה קשה אחד בשבוע.');
    else if (c.weak === 'finish') L.push('בבנייה יש גם חזרות קצרות של 200, בשביל סיום מהיר.');
    else if (c.weak === 'legs' && S.profile.hills) L.push('עליות ממשיכות גם בבנייה, כדי לחזק את הרגליים.');
    else if (c.weak === 'pace') L.push('בריצות הקצב שומרים על מהירות אחידה. זה מה שמונע פתיחה מהירה מדי.');
    return L.map(x => `<li>${x}</li>`).join('');
  }

  function welcome() {
    nav.hidden = true;
    app.innerHTML = `<header class="head wrap">${LOGO}<span class="chip mint"><span class="num">2000 / 3000 מ'</span></span></header><main class="wrap">
      <section class="ink"><div class="top-row"><span class="dim">מסלול אישי למבחן</span><span class="chip night">יעד בר-אור</span></div>
        <div class="oval"><svg viewBox="0 0 320 156" fill="none" aria-hidden="true"><rect x="6" y="6" width="308" height="144" rx="72" stroke="#27302b" stroke-width="2"/><rect x="16" y="16" width="288" height="124" rx="62" stroke="#1f6b45" stroke-width="8"/><rect x="26" y="26" width="268" height="104" rx="52" stroke="#829187" stroke-dasharray="4 4"/><path d="M220 6V30" stroke="#fff" stroke-width="3"/><circle cx="96" cy="17" r="9" fill="#ffd84a" stroke="#0e110f" stroke-width="2.500"/></svg><div><span class="dim">יעד לוחמים, לדוגמה</span><b>14:29</b></div></div>
        <dl class="tri"><div><dt>קצב יעד</dt><dd class="sun num">4:50</dd></div><div><dt>מרחק</dt><dd class="num">3000</dd></div><div><dt>תוכנית</dt><dd class="txt">עד המבחן</dd></div></dl></section>
      <section><h1>תוכנית ריצה אישית עד יום המבחן</h1><p class="soft" style="font-size:18px">מזינים תוצאה, יעד ותאריך. מקבלים אימונים שמתאימים לרמה שלכם ומשתנים לפי איך שהלך.</p></section>
      <div class="tri why"><div>${I('speed', 22)}קצב אישי</div><div>${I('air', 22)}לפי נשימה</div><div>${I('bag', 22)}בלי ציוד</div></div>
      <button class="btn" data-a="start">בונים לי תוכנית${I('go', 22)}</button></main>`;
  }

  const STATUS = [['baror', 'מתכונן לבר-אור בקרוב'], ['kashag', 'מתכונן לכש"ג בקרוב'], ['base', 'רק מתחיל לבנות בסיס'], ['back', 'חוזר לריצה אחרי הפסקה'], ['keep', 'שומר על כושר קבוע']];
  function onboarding() {
    nav.hidden = true; const o = onb, st = o.step; o.now = o.now || {}; let body = '';
    if (st === 1) body = `<h1>על המבחן</h1>|<fieldset><legend>איזה מרחק?</legend><div class="opts">${opt('dist', 2000, '2000 מטר', '', o.dist === 2000)}${opt('dist', 3000, '3000 מטר', '', o.dist === 3000)}</div></fieldset>
      <fieldset><legend>לפי איזה סטנדרט?</legend><div class="opts">${opt('sex', 'm', 'גברים', '', o.sex === 'm')}${opt('sex', 'f', 'נשים', '', o.sex === 'f')}</div></fieldset>
      <fieldset><legend>לאן מתכוננים?</legend><div class="opts">${D.CATEGORIES.map(c => opt('cat', c.id, c.name, c.note, o.cat === c.id)).join('')}</div></fieldset>`;
    if (st === 2) body = `<h1>איפה אתם היום</h1>|<fieldset><legend>יש תוצאת בר-אור מהחודשיים האחרונים?</legend><div class="opts one">${opt('have', 'yes', 'כן, יש לי תוצאה', '', o.have === 'yes')}${opt('have', 'no', 'לא, או שהיא ישנה', 'נתחיל במבחן פתיחה', o.have === 'no')}${opt('have', 'zero', 'קשה לי לרוץ 2 ק"מ ברצף', 'נתחיל בריצה והליכה', o.have === 'zero')}</div></fieldset>
      <div id="res" ${o.have === 'yes' ? '' : 'hidden'} style="display:grid;gap:22px"><fieldset><legend>המרחק שרצתם</legend><div class="opts">${opt('rdist', 2000, '2000 מטר', '', o.rdist === 2000)}${opt('rdist', 3000, '3000 מטר', '', o.rdist === 3000)}</div></fieldset>
      <div><span class="lab">הזמן</span>${timeIn('r', o.rsec)}</div><label><span class="lab">מתי</span><input type="date" id="rdate" max="${now()}" min="${E.add(now(), -E.RULES.freshDays)}" value="${o.rdate || ''}"></label></div>`;
    if (st === 3) {
      const tg = ((cat(o.cat).targets || {})[o.sex] || {})[o.dist] || [], cur = o.have === 'yes' ? E.convert(o.rsec, o.rdist, o.dist) : null;
      if (!o.goal) o.goal = Math.round(tg.length ? tg[0].sec : cur ? cur * 0.94 : 0) || null;
      body = `<h1>היעד</h1>|<label><span class="lab">תאריך המבחן</span><input type="date" id="tdate" min="${E.add(now(), 3)}" max="${E.add(now(), 182)}" value="${o.testDate || ''}"></label>
        <div><span class="lab">${o.have === 'zero' ? `זמן היעד בהמשך, אחרי שרצים ברצף` : `זמן היעד ל-${o.dist} מטר`}</span>${tg.length ? `<div class="opts" style="margin-bottom:14px">${tg.map(x => opt('tg', x.sec, `${x.name} ${T(x.sec)}`, '', o.goal === x.sec)).join('')}</div>` : ''}${timeIn('g', o.goal)}
        <p class="small soft" style="margin-top:12px">${tg.length ? tg.map(x => tg.length > 1 ? `${x.name}: ${D.SRC[x.src]}` : D.SRC[x.src]).join('<br>') : `לא מצאנו סף שפורסם עבור ${cat(o.cat).name}. בררו מול הגורם שבוחן אתכם והזינו את הזמן.`}</p></div>`;
    }
    if (st === 4) body = `<h1>מתי מתאמנים</h1>|<fieldset><legend>באילו ימים? בין 2 ל-5</legend><div class="opts seven">${['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map((d, i) => `<label><input type="checkbox" name="days" value="${i}" aria-label="${DAYS[i]}" ${o.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>כמה זמן לאימון?</legend><div class="opts three">${[20, 30, 45].map(m => opt('minutes', m, `${m} דקות`, '', o.minutes === m)).join('')}</div>${o.have === 'zero' ? '' : '<p class="small soft" style="margin-top:10px">הריצה הארוכה השבועית גדלה לאט, ויכולה להיות ארוכה מהזמן הזה.</p>'}</fieldset>
      <fieldset><legend>יש עלייה מתונה קרובה לרוץ בה?</legend><div class="opts">${opt('hills', 'yes', 'כן', '', o.hills)}${opt('hills', 'no', 'לא', '', !o.hills)}</div></fieldset>
      <fieldset><legend>בריאות</legend><label class="check"><input type="checkbox" id="health" ${o.health ? 'checked' : ''}><span>אין לי מחלת לב, כאבים בחזה, עילפון במאמץ, פציעה פעילה או הגבלה רפואית. אם יש, קודם אישור מרופא.</span></label></fieldset>`;
    if (st === 5) body = `<h1>כמה אתם רצים היום</h1>|<p class="soft">עונים לפי שבוע רגיל בחודש האחרון. משם מתחילה התוכנית.</p>
      <fieldset><legend>כמה ריצות בשבוע?</legend><div class="opts seven nums">${[0, 1, 2, 3, 4, 5, 6].map(x => opt('runs', x, x === 6 ? '6+' : String(x), '', o.now.runs === x)).join('')}</div></fieldset>
      <div class="sub" id="q-vol" ${o.now.runs ? '' : 'hidden'}><div class="two">${numIn('long', 'ריצה ארוכה ביותר', o.now.long, '', 'ק"מ')}
      <div id="q-easy" ${o.now.runs > 1 ? '' : 'hidden'}>${numIn('easy', 'ריצה קלה רגילה', o.now.easy, '', 'ק"מ')}</div></div><p class="small soft">הארוכה: הכי רחוק שרצתם ברצף בשבועיים האחרונים.</p><p class="strip" id="q-km"></p>
      <fieldset><legend>כמה זמן אתם רצים ככה?</legend><div class="opts three">${opt('since', 'new', 'פחות מחודש', '', o.now.since === 'new')}${opt('since', 'mid', '1–3 חודשים', '', o.now.since === 'mid')}${opt('since', 'long', 'יותר מ-3', '', o.now.since === 'long')}</div></fieldset></div>
      <fieldset><legend>מה המצב שלכם עכשיו?</legend><div class="opts">${STATUS.map(([v, n]) => opt('status', v, n, '', o.now.status === v)).join('')}</div></fieldset>`;
    if (st === 6) body = `<h1>כמה מהר אתם מתאמנים</h1>|<p class="soft">אימון מהיר הוא אימון שבו נושמים כבד: אינטרוולים, פארטלק, עליות או ריצת קצב.</p>
      <fieldset><legend>כמה אימונים מהירים בשבוע?</legend><div class="opts three">${opt('fast', 0, 'אין', 'רץ רק קל', o.now.fast === 0)}${opt('fast', 1, '1', '', o.now.fast === 1)}${opt('fast', 2, '2 ומעלה', '', o.now.fast === 2)}</div></fieldset>
      <div class="sub" id="q-fast" ${o.now.fast ? '' : 'hidden'}><fieldset><legend>איזה אימון עשיתם לאחרונה?</legend><div class="opts">${opt('kind', 'reps', 'אינטרוולים', 'למשל 10 × 300', o.now.kind === 'reps')}${opt('kind', 'mix', 'פארטלק או עליות', '', o.now.kind === 'mix')}${opt('kind', 'tempo', 'ריצת קצב רצופה', '', o.now.kind === 'tempo')}</div></fieldset>
      <div class="sub" id="q-reps" ${o.now.kind === 'reps' ? '' : 'hidden'}><fieldset><legend>איזה מרחק כל חזרה?</legend><div class="opts three">${[200, 300, 400, 600, 800, 1000].map(x => opt('kdist', x, x + ' מ\'', '', o.now.dist === x)).join('')}</div></fieldset>${numIn('reps', 'כמה חזרות?', o.now.reps)}
      <fieldset><legend>כמה מנוחה בין חזרות?</legend><div class="opts">${opt('krest', 1, 'דקה או פחות', '', o.now.rest === 1)}${opt('krest', 1.5, 'דקה וחצי', '', o.now.rest === 1.5)}${opt('krest', 2, '2 דקות', '', o.now.rest === 2)}${opt('krest', 3, '3 דקות ומעלה', '', o.now.rest === 3)}</div></fieldset></div>
      <div id="q-mins" ${['mix', 'tempo'].includes(o.now.kind) ? '' : 'hidden'}>${numIn('mins', 'כמה דקות מהירות בסך הכול?', o.now.mins, 'רק הקטעים המהירים, בלי חימום ומנוחות', 'דקות')}</div></div><p class="sum" id="q-sum" aria-live="polite"></p>`;
    if (st === 7) body = `<h1>הגוף והמבחן</h1>|<fieldset><legend>היו פציעות ריצה בחצי השנה האחרונה?</legend><div class="opts one">${opt('injury', 'none', 'לא', '', o.now.injury === 'none')}${opt('injury', 'past', 'אחת, והיא עברה', '', o.now.injury === 'past')}${opt('injury', 'often', 'כמה, או אחת שחוזרת', 'העומס יעלה לאט יותר', o.now.injury === 'often')}</div></fieldset>
      <fieldset><legend>עושים עוד ספורט מאומץ בשבוע?</legend><div class="opts three">${opt('other', 'none', 'לא', '', o.now.other === 'none')}${opt('other', 'some', '1–2 פעמים', '', o.now.other === 'some')}${opt('other', 'lots', '3 ומעלה', '', o.now.other === 'lots')}</div></fieldset>
      <fieldset><legend>מה הכי קשה לכם במבחן?</legend><div class="opts">${opt('weak', 'air', 'נגמר האוויר', '', o.now.weak === 'air')}${opt('weak', 'pace', 'פותחים מהר ונשברים', '', o.now.weak === 'pace')}${opt('weak', 'legs', 'הרגליים כבדות', '', o.now.weak === 'legs')}${opt('weak', 'finish', 'אין כוח לסיום מהיר', '', o.now.weak === 'finish')}</div></fieldset>`;
    const path = steps(o), at = path.indexOf(st);
    const [h, f] = body.split('|');
    app.innerHTML = `<header class="wrap onb"><div class="bar1"><button type="button" class="round" data-a="back" aria-label="חזרה">${I('back')}</button><span>שלב ${at + 1} מתוך ${path.length} <b class="chip black num">${Math.round((at + 1) / path.length * 100)}%</b></span></div><div class="prog"><i style="width:${(at + 1) / path.length * 100}%"></i></div>${h}</header><main class="wrap" style="padding-bottom:40px"><form id="onb" novalidate>${f}<p class="err" role="alert"></p><div class="two foot"><button type="button" class="btn alt" data-a="back">חזרה</button><button class="btn">${st === 4 ? 'לתוכנית שלי' : 'המשך'}</button></div></form></main>`;
    if (st === 6) sum6(); if (st === 5) sum5(); scrollTo(0, 0);
  }
  function onbSubmit(form) {
    const o = onb, v = n => (form.querySelector(`[name=${n}]:checked`) || {}).value, fail = m => { form.querySelector('.err').textContent = m; };
    if (o.step === 1) { const nd = +v('dist'), ns = v('sex'), nc = v('cat'); if (!nd || !ns || !nc) return fail('בחרו תשובה בכל שאלה.'); if (nd !== o.dist || ns !== o.sex || nc !== o.cat) o.goal = null; Object.assign(o, { dist: nd, sex: ns, cat: nc }); o.rdist = o.rdist || nd; }
    if (o.step === 2) {
      if (!v('have')) return fail('בחרו אחת מהאפשרויות.');
      if (v('have') === 'yes') { const rd = +v('rdist'), t = readTime('r', rd), d = $('#rdate').value; if (!t) return fail(BAD_TIME); if (!d || d > now()) return fail('הזינו את תאריך הריצה.'); if (E.diff(d, now()) > E.RULES.freshDays) return fail('התוצאה בת יותר מחודשיים. בחרו "לא, או שהיא ישנה".'); if (o.rsec !== t) o.goal = null; Object.assign(o, { rdist: rd, rsec: t, rdate: d }); }
      o.have = v('have');
    }
    const num = (id, lo, hi) => { const x = +$('#' + id).value; return x >= lo && x <= hi ? x : null; };
    if (o.step === 5) {
      if (v('runs') === undefined) return fail('בחרו כמה ריצות בשבוע.'); const runs = +v('runs'), n = { ...o.now, runs, long: 0, easy: 0, since: 'new' };
      if (runs) { n.long = num('long', 0.5, 42); if (!n.long) return fail('הזינו את הריצה הארוכה, בין חצי ל-42 ק"מ.'); if (runs > 1) { n.easy = num('easy', 0.5, 30); if (!n.easy) return fail('הזינו את הריצה הקלה, בין חצי ל-30 ק"מ.'); if (n.easy > n.long) return fail('הריצה הקלה ארוכה מהריצה הארוכה. בדקו את המספרים.'); } if (!v('since')) return fail('בחרו כמה זמן אתם רצים ככה.'); n.since = v('since'); }
      else n.fast = 0;
      n.status = v('status'); if (!n.status) return fail('בחרו מה המצב שלכם עכשיו.');
      o.now = n;
    }
    if (o.step === 6) {
      if (v('fast') === undefined) return fail('בחרו כמה אימונים מהירים בשבוע.'); const fast = +v('fast'), n = { ...o.now, fast, kind: null, reps: 0, dist: 0, rest: 0, mins: 0 };
      if (fast > n.runs) return fail(`בחרתם ${n.runs === 1 ? 'ריצה אחת' : n.runs + ' ריצות'} בשבוע. אי אפשר יותר אימונים מהירים מזה.`);
      if (fast) { n.kind = v('kind'); if (!n.kind) return fail('בחרו איזה אימון עשיתם.');
        if (n.kind === 'reps') { n.dist = +v('kdist'); n.reps = num('reps', 1, 40); n.rest = +v('krest'); if (!n.dist || !n.reps || !n.rest) return fail('בחרו מרחק, חזרות (עד 40) ומנוחה.'); if (n.dist * n.reps > 15000) return fail('יותר מ-15 ק"מ מהירים באימון אחד? בדקו את המספרים.'); }
        else { n.mins = num('mins', 1, 60); if (!n.mins) return fail('הזינו בין דקה ל-60 דקות.'); } }
      o.now = n;
    }
    if (o.step === 7) { if (!v('injury') || !v('other') || !v('weak')) return fail('בחרו תשובה בכל שאלה.'); Object.assign(o.now, { injury: v('injury'), other: v('other'), weak: v('weak') }); }
    if (o.step === 3) { const d = $('#tdate').value, g = readTime('g', o.dist); if (!d || d < E.add(now(), 3) || d > E.add(now(), 182)) return fail('בחרו תאריך בין 3 ימים לחצי שנה מהיום.'); if (!g) return fail(BAD_TIME); Object.assign(o, { testDate: d, goal: g }); }
    if (o.step === 4) {
      const days = [...form.querySelectorAll('[name=days]:checked')].map(x => +x.value); if (days.length < 2 || days.length > 5) return fail('בחרו בין 2 ל-5 ימים.');
      if (!$('#health').checked) return fail('בלי האישור הזה אי אפשר להתחיל. אם משהו מהרשימה נכון, פנו קודם לרופא.');
      const was = o.edit ? JSON.stringify(S.profile.now) : null, now1 = o.have === 'zero' ? undefined : o.now, moved = o.edit && now1 && JSON.stringify(now1) !== was; // מצב התחלה חדש פותח תוכנית מחדש מהיום
      const keep = o.edit ? S : { log: {}, results: [], pain: null };
      S = { ...(keep.cal ? { cal: keep.cal } : {}), ...(keep.chat ? { chat: keep.chat } : {}), ...(keep.custom ? { custom: keep.custom } : {}), ...(keep.sched ? { sched: keep.sched } : {}), runs: keep.runs || [], log: keep.log, pain: keep.pain, results: keep.results.slice(), profile: { dist: o.dist, sex: o.sex, cat: o.cat, goal: o.goal, testDate: o.testDate, days, minutes: +v('minutes') || 30, hills: v('hills') === 'yes', level: o.have === 'zero' ? 'zero' : 'normal', now: now1, start: o.edit && !moved && S.profile.testDate >= now() ? S.profile.start : now(), ...Object.fromEntries(['hour', 'remind', 'notify'].filter(k => keep.profile && keep.profile[k]).map(k => [k, keep.profile[k]])) } };
      if (o.have === 'yes') { const l = E.latest(S); if (!l || l.sec !== o.rsec || l.dist !== o.rdist || l.date !== o.rdate) { S.results.push({ date: o.rdate, dist: o.rdist, sec: o.rsec, kind: 'start' }); S.results.sort((a, b) => a.date < b.date ? -1 : 1); } }
      if (o.have === 'no') S.needTest = true;
      onb = null; view = 'today'; save(); render(); scrollTo(0, 0); if (E.current(S) && (!o.edit || moved)) open(`<h2>מכאן מתחילים</h2>${S.needTest ? '' : realBox(E.realism(S, now()))}<ul class="plain">${startNote()}</ul><button class="btn" data-a="close">הבנתי</button>`); return;
    }
    const path = steps(o); o.step = path[path.indexOf(o.step) + 1]; onboarding();
  }

  /* ---------- מסכים ---------- */
  const typeNote = s => s.done ? 'done' : '';
  const runLine = r => r.km ? `${T2(r.km)} ק"מ, ${T(r.sec)} דקות, ${pace(r.sec / r.km)}` : `${T(r.sec)} דקות, בלי מדידת מרחק`, T2 = k => `<span class="ltr num">${k.toFixed(2)}</span>`;
  function top(title, side, tone = '') { return `<header class="head wrap"><h1>${title}</h1>${side ? `<span class="chip ${tone}">${side}</span>` : ''}</header>`; }
  function realBox(r) {
    if (!r) return ''; const p = S.profile;
    if (r.zero) return r.state === 'ok' ? '' : `<div class="note gold"><b>${r.state === 'no' ? 'התאריך קרוב מדי ליעד הזה' : 'הזמן קצר, אבל אפשר להתקדם'}</b>מהתחלה מאפס צריך בערך ${r.needWeeks} שבועות כדי לרוץ ${p.dist} מטר ברצף, ורק אז עובדים על מהירות. יש לכם ${Math.floor(r.weeks)}. לדלג על שלבים זה להיפצע. היעד הנכון כרגע: לסיים את המרחק, גם עם הליכה.</div>`;
    if (r.met) return `<div class="pill">${I('ok', 20)}<span>אתם כבר ביעד. אפשר לקבוע יעד מהיר יותר בפרופיל.</span></div>`;
    if (r.state === 'ok') return `<div class="pill">${I('ok', 20)}<span>היעד ריאלי. צריך לשפר ${T(r.now - p.goal)} דקות.</span></div>`;
    // לא אומרים רק "לא": מראים מה כן ריאלי, ומתי היעד המקורי אפשרי
    const safe = realGoal(r), days = E.diff(now(), p.testDate), rows = [[4.3, 'בעוד חודש'], [8.7, 'בעוד חודשיים'], [13, 'בעוד 3 חודשים']];
    return `<section class="note gold real"><b>${r.state === 'push' ? 'היעד שאפתני' : 'היעד פחות ריאלי עד המבחן'}</b><p>${days > 0 ? `עד ${date(p.testDate)} ריאלי יותר לכוון ל-${T(safe)}. ` : ''}${r.needWeeks ? `ל-${T(p.goal)} צריך בערך ${span(r.needWeeks)} של אימונים.` : `${T(p.goal)} זה יעד לטווח ארוך מאוד.`}</p>
      <dl class="stats">${rows.map(([w, n]) => `<div><dt>${n}</dt><dd>${T(r.at(w))}</dd></div>`).join('')}</dl><p class="small">${r.personal ? 'מחושב לפי קצב השיפור שלכם.' : 'הערכה ראשונית. קצב השיפור אישי, והיא תתעדכן אחרי הטסט הראשון.'}</p>
      ${safe < r.now - 2 && safe > p.goal ? `<button class="btn" data-a="softgoal" data-g="${safe}"><span>לכוון קודם ל-${T(safe)}</span></button><p class="small">היעד המקורי נשמר, ונחזור אליו כשהוא יהיה ריאלי.</p>` : ''}</section>`;
  }
  const realGoal = r => Math.ceil(r.likely / 5) * 5;
  const span = w => { if (w <= 1) return 'שבוע'; if (w === 2) return 'שבועיים'; if (w < 7) return `${w} שבועות`; const m = Math.max(2, Math.ceil(w / 4.345 - 0.25)); return m === 2 ? 'חודשיים' : m < 12 ? `${m} חודשים` : m === 12 ? 'שנה' : 'יותר משנה'; };
  // היעד המקורי של מי שבחר יעד ביניים
  function dreamBox() {
    const p = S.profile; if (!p.dream || p.level === 'zero' || !E.latest(S)) return ''; const r = E.realism({ ...S, profile: { ...p, goal: p.dream } }, now());
    return r.met || r.state === 'ok' ? `<section class="note"><b>${T(p.dream)} כבר ריאלי</b><p>השתפרתם מספיק כדי לחזור ליעד המקורי.</p><button class="btn" data-a="dream"><span>חוזרים ליעד ${T(p.dream)}</span></button></section>` : `<p class="small soft">היעד הבא: ${T(p.dream)}${r.needWeeks ? `, בערך בעוד ${span(r.needWeeks)}` : ''}.</p>`;
  }
  const stepsList = s => {
    const g = []; s.steps.forEach(x => g.push(x));
    return `<ul class="steps">${g.map(x => `<li class="${x.kind}"><span>${x.label}${x.pace || x.feel ? `<small class="soft" style="display:block">${[x.pace && pace(x.pace), x.feel].filter(Boolean).join(', ')}</small>` : ''}</span><span class="ltr num">${E.fmt(x.sec)}</span></li>`).join('')}${s.isTest ? `<li class="work"><span>${S.profile.dist} מטר, על זמן</span><span></span></li>` : ''}</ul>`;
  };
  // פס אחד לכל חזרה מהירה באימון
  const fast = steps => steps.map((x, i) => x.kind === 'work' && !x.move && !x.watch ? i : -1).filter(i => i >= 0);
  const laps = (steps, at) => { const f = fast(steps); return f.length < 2 || f.length > 20 ? '' : `<div class="laps" aria-hidden="true">${f.map(i => `<i class="${at < 0 || i < at ? 'on' : i === at ? 'cur' : ''}"></i>`).join('')}</div>`; };
  // זמן התאוששות עד האימון המהיר הבא
  const HOUR = 36e5, hoursOf = s => s.recover != null ? s.recover : E.RULES.recover[s.type] || 0, clock = () => S.profile.hour || '18:00';
  const at = (d, h) => new Date(`${d}T${h || clock()}:00`).getTime();
  const when = t => { const d = new Date(t); return `יום ${DAYS[d.getDay()]} ${date(E.iso(d))}${d.getHours() < 6 ? ' בבוקר' : ''}` + (d.getHours() < 6 ? '' : ` ב-<span class="ltr num">${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</span>`); };
  function lastHard() {
    const L = Object.keys(S.log).map(d => ({ t: S.log[d].at || at(d), h: hoursOf(S.log[d]), title: S.log[d].snap ? S.log[d].snap.title : 'האימון' }));
    S.results.forEach(r => { if (!S.log[r.date] || !hoursOf(S.log[r.date])) L.push({ t: at(r.date), h: hoursOf({ type: 'test' }), title: 'המבחן' }); });
    return L.filter(x => x.h).map(x => ({ ...x, free: x.t + x.h * HOUR })).sort((a, b) => b.free - a.free)[0];
  }
  function tooSoon(s) {
    const l = hoursOf(s) && !s.done ? lastHard() : null; if (!l || l.free <= Date.now()) return '';
    return `<div class="note"><b>עוד מוקדם לאימון מהיר</b>אחרי ${l.title} צריך לפחות ${l.h} שעות. עדיף להתחיל מ${when(l.free)}, או לרוץ היום קל.</div>`;
  }
  function workout(s, isToday) {
    return `<section class="${isToday ? 'card' : ''}"><div class="top-row"><div>${isToday ? '<span class="eyebrow">האימון של היום</span>' : ''}<h2>${s.title}</h2></div>${s.minutes ? `<span class="chip">${s.minutes} דקות</span>` : ''}</div><p><b>${s.main}</b>${s.pace ? `<br>${s.isTest ? 'קצב יעד ' : 'קצב '}${pace(s.pace)}` : ''}</p><p class="soft">${s.why || ''}</p>${hoursOf(s) && s.type !== 'official' ? `<p class="small"><b>התאוששות:</b> לפחות ${hoursOf(s)} שעות עד האימון המהיר הבא. ריצה קלה באמצע מותרת.</p>` : ''}${isToday && !s.paused ? tooSoon(s) : ''}${laps(s.steps, -1)}
      ${s.done ? `<div class="pill">${I('ok', 20)}<span>בוצע. ${{ easy: 'היה קל', ok: 'היה בול', hard: 'היה קשה' }[s.done.feel] || ''}${s.done.run && s.done.run.km ? `<br>${runLine(s.done.run)}` : ''}</span></div>` : isToday && !s.paused ? `<button class="btn" data-a="play">${I('play', 22)}${s.isTest ? 'מתחילים חימום וטסט' : 'מתחילים אימון'}</button><button class="link" data-a="${s.isTest ? 'enter' : 'done'}">${s.isTest ? 'כבר רצתי, הזנת תוצאה' : 'סיימתי בלי הטיימר'}</button>` : ''}
      ${s.steps.length ? `<details ${s.steps.length < 4 ? 'open' : ''}><summary>שלבי האימון</summary>${stepsList(s)}</details>` : ''}</section>`;
  }
  function today() {
    const p = S.profile, t = now(), total = E.diff(p.start, p.testDate), left = E.diff(t, p.testDate), l = E.latest(S);
    if (S.needTest) return `${top('מבחן פתיחה')}<main class="wrap"><p>כדי לבנות תוכנית מדויקת צריך תוצאה עדכנית. מתחממים, רצים ${p.dist} מטר הכי מהר שאפשר בקצב אחיד, ולוחצים סיום.</p><div class="note"><b>איפה רצים</b>מסלול אצטדיון: ${p.dist / 400} הקפות במסלול הפנימי. בלי מסלול: מודדים ${p.dist / 1000} ק"מ במפה.</div><button class="btn" data-a="play">מתחילים</button><button class="btn alt" data-a="enter">הזנת תוצאה ידנית</button><button class="link" data-a="tozero">לא הצלחתי לרוץ ברצף</button></main>`;
    const s = plan.sessions.find(x => x.date === t), next = plan.sessions.find(x => x.date > t && !x.paused), real = E.realism(S, t), cur = l && p.level !== 'zero' ? E.convert(l.sec, l.dist, p.dist) : null;
    const wk = Math.min(plan.weeks, Math.floor(E.diff(p.start, t) / 7) + 1), over = left < 0;
    const official = S.results.find(r => r.kind === 'official' && r.date >= p.testDate);
    const phase = PHASE(plan.sessions.filter(x => x.week === wk));
    return `${top('היום', `שבוע ${wk} מתוך ${plan.weeks}`, 'black')}<main class="wrap">
      <section class="ink"><div class="top-row mid"><div><span class="dim">ספירה לאחור</span><p class="big"><b class="num">${Math.max(left, 0)}</b> <span class="dim">${left === 1 ? 'יום למבחן' : over ? 'המבחן עבר' : 'ימים למבחן'}</span></p></div>${oval(total ? 1 - Math.max(left, 0) / total : 1)}</div>
        <dl class="tri"><div><dt>תוצאה היום</dt><dd class="${cur ? '' : 'txt'}">${cur ? T(cur) : 'מתחילים'}</dd></div><div><dt>היעד</dt><dd class="sun ${p.level === 'zero' ? 'txt' : ''}">${p.level === 'zero' ? 'לרוץ ברצף' : T(p.goal)}</dd></div><div><dt>שלב בתוכנית</dt><dd class="txt">${phase || 'ריצה והליכה'}</dd></div></dl></section>
      ${over || !real || real.state !== 'ok' ? '' : realBox(real)}${over ? '' : dreamBox()}
      ${over ? `<section><h2>איך היה המבחן?</h2><p>${official ? 'התוצאה נשמרה. אפשר לקבוע מבחן ויעד חדשים.' : 'הזינו את התוצאה, ואז אפשר לקבוע יעד חדש.'}</p>${official ? '' : '<button class="btn" data-a="enter">הזנת תוצאה</button>'}<button class="btn alt" data-a="edit">יעד חדש</button></section>`
        : S.pain && plan.painPaused ? `<section><h2>מנוחה עד שהכאב עובר</h2><p>${S.pain.level === 'serious' ? 'לא רצים עד שרופא מאשר.' : `חוזרים ב-${date(plan.painBack)} עם שבוע קל. אם עדיין כואב, פונים לרופא.`}</p><button class="btn alt" data-a="resume">הכאב עבר, חוזרים</button></section>`
        : s ? workout(s, true) : `<section class="card"><h2>היום נחים</h2><p>ההתאוששות היא חלק מהתוכנית. הליכה קלה או מתיחות זה מספיק.</p></section>`}
      ${plan.cut < 1 && !over ? `<div class="note"><b>הורדנו עומס לשבוע הקרוב</b>עברו שבועיים בלי אימון, אז חוזרים בהדרגה.</div>` : plan.held && !over ? `<div class="note"><b>השבוע לא מעלים עומס</b>שבוע שלם התפספס. ממשיכים מאותה נקודה, בלי להשלים.</div>` : ''}
      <button class="askbar" data-a="go" data-v="chat">${CHAT_ICON}<span>שאלו את המאמן</span></button>
      ${next && !over ? `<button class="day next" data-a="open" data-d="${next.date}"><span><small class="when">הבא בתור, יום ${DAYS[E.parse(next.date).getDay()]}</small><b>${next.title}</b><small>${next.main}</small></span>${I('next')}</button>` : ''}
      ${over || (real && real.state === 'ok') ? '' : realBox(real)}
      ${over || plan.painPaused ? '' : `<button class="link mid" data-a="pain">${I('heal', 20)}כואב לי משהו</button>`}</main>`;
  }
  const PHASE = ss => !ss.length ? '' : ss.some(s => s.near) ? 'לקראת המבחן' : ss.some(s => s.deload) ? 'שבוע קל' : S.profile.level === 'zero' ? '' : { transition: 'מעבר', prep: 'הכנה', base: 'בסיס', build: 'בנייה', peak: 'הורדת עומס' }[ss[0].phase] || '';
  function dayRow(s) {
    const t = now(), today = s.date === t, chip = s.done ? `<i class="chip mint" style="font-style:normal">${I('check', 14)}בוצע</i>` : s.missed ? '<i class="chip dim" style="font-style:normal">פוספס</i>' : today ? '<i class="chip green" style="font-style:normal">היום</i>' : s.isTest ? `<i class="chip sun" style="font-style:normal">${I('flag', 14)}${s.type === 'official' ? 'המבחן' : 'טסט'}</i>` : '';
    return `<button class="day ${today ? 'now' : ''} ${s.isTest && !s.done && !s.missed ? 'test' : ''} ${s.missed && !s.done ? 'miss' : ''}" data-a="open" data-d="${s.date}"><span><span class="when num">${DAYS[E.parse(s.date).getDay()]} ${date(s.date)}${chip}</span><b>${s.title}</b><small>${s.main}${s.minutes ? `, ${s.minutes} דק'` : ''}</small></span>${I('next')}</button>`;
  }
  function planView() {
    if (S.needTest) return `${top('התוכנית')}<main class="wrap"><p>התוכנית תיבנה אחרי מבחן הפתיחה.</p><button class="btn" data-a="go" data-v="today">למבחן הפתיחה</button></main>`;
    const t = now(), wk = Math.floor(E.diff(S.profile.start, t) / 7) + 1, by = {}; plan.sessions.forEach(s => (by[s.week] = by[s.week] || []).push(s));
    const vol = {}; Object.keys(by).forEach(w => { vol[w] = { ...E.weekVolume(by[w], S), test: by[w].some(s => s.type === 'test') ? 'הטסט' : by[w].some(s => s.type === 'official') ? 'המבחן' : '' }; }); const n1 = x => Math.round(x * 10) / 10;
    const line = v => S.profile.level === 'zero' || !v.km ? '' : `<p class="line num">${Math.round(v.km)} ק"מ בשבוע, מהם ${n1(v.hard)} בעצימות${v.test ? `, כולל ${v.test}` : ''}</p>`;
    const board = (v, n) => { if (S.profile.level === 'zero' || !v.km) return ''; const h = Math.round(v.hard / v.km * 100); return `<div class="board"><dl class="tri"><div><dd class="num">${Math.round(v.km)}</dd><dt>ק"מ בשבוע</dt></div><div><dd class="sun num">${n1(v.hard)}</dd><dt>${v.test ? `בעצימות, עם ${v.test}` : 'בעצימות'}</dt></div><div><dd class="num">${n}</dd><dt>אימונים</dt></div></dl><div class="vol" aria-hidden="true"><i style="width:${h}%"></i><i style="width:${100 - h}%"></i></div><p class="key"><span>בעצימות (${h}%)</span><span>ריצה קלה (${100 - h}%)</span></p></div>`; };
    const W = Object.keys(by).map(Number), block = w => `<details class="week" ${w === Math.max(1, wk) ? 'open' : ''}><summary><div class="row"><h2>שבוע ${w}</h2>${PHASE(by[w]) ? `<span class="chip sun">${PHASE(by[w])}${by[w].some(s => s.type === 'test') ? ' וטסט' : ''}</span>` : ''}${I('more')}</div>${line(vol[w])}${board(vol[w], by[w].length)}</summary><div class="days">${by[w].map(dayRow).join('')}</div></details>`;
    const past = W.filter(w => w < wk), rest = W.filter(w => w >= wk);
    return `${top('התוכנית', `${plan.weeks} שבועות, ${S.profile.dist} מטר`)}<main class="wrap" style="gap:0">${past.length ? `<details><summary>שבועות קודמים</summary><div>${past.map(block).join('')}</div></details>` : ''}${rest.map(block).join('')}${calBox()}</main>`;
  }
  function chart(rows, goal) {
    const W = Math.min(innerWidth, 620) - 36, H = 230, l = 14, r = 14, all = [...rows.map(x => x.sec), goal], lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(15, (hi - lo) * .25);
    const y = v => 34 + (v - lo + pad * .3) / (hi - lo + pad) * (H - 78), a = rows[0].date, span = Math.max(1, E.diff(a, rows.at(-1).date)), x = d => l + 20 + E.diff(a, d) / span * (W - l - r - 40);
    const every = Math.ceil(rows.length / Math.max(2, Math.floor(W / 75)));
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" direction="ltr" role="img" aria-label="זמן לאורך זמן, למעלה מהיר יותר"><line x1="0" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5"/><text x="${W}" y="${y(goal) - 8}" text-anchor="end" style="fill:var(--ink)">${E.fmt(goal)} יעד</text>
      <polyline points="${rows.map(q => `${x(q.date)},${y(q.sec)}`).join(' ')}" fill="none" stroke="var(--easy)" stroke-width="3"/>${rows.map((q, i) => { const show = i === rows.length - 1 || (i % every === 0 && rows.length - 1 - i >= every); return `<circle cx="${x(q.date)}" cy="${y(q.sec)}" r="5" fill="var(--easy)"/>${show ? `<text x="${x(q.date)}" y="${y(q.sec) + 22}" text-anchor="middle">${E.fmt(q.sec)}</text><text x="${x(q.date)}" y="${H - 4}" text-anchor="middle" style="fill:var(--soft)">${date(q.date)}</text>` : ''}`; }).join('')}</svg>`;
  }
  function progress() {
    const p = S.profile, rows = S.results.map(r => ({ ...r, sec: E.convert(r.sec, r.dist, p.dist), conv: r.dist !== p.dist })), done = plan ? plan.sessions.filter(s => s.done).length : 0, due = plan ? plan.sessions.filter(s => s.date <= now() && (s.done || s.date < now()) && !s.paused).length : 0;
    const g = rows.length > 1 ? rows[0].sec - rows.at(-1).sec : 0, mn = Object.values(S.log).reduce((a, l) => a + ((l.snap && l.snap.minutes) || 0), 0);
    const nt = plan && plan.sessions.find(s => s.isTest && !s.done && s.date >= now());
    return `${top(rows.length > 1 ? (g > 0 ? `השתפרתם ב-${T(g)} דקות` : 'עוד אין שיפור בזמן') : 'ההתקדמות')}<main class="wrap">
      <section><h3>זמן ל-${p.dist} מטר</h3>${rows.length ? chart(rows, p.goal) + (rows.some(r => r.conv) ? '<p class="small soft">תוצאות ממרחק אחר הומרו בהערכה.</p>' : '') : '<p>הגרף יתחיל אחרי התוצאה הראשונה.</p>'}</section>
      <section class="bars"><div class="r"><div><b>אימונים שבוצעו</b><span class="num">${done} מתוך ${Math.max(due, done)}</span></div><div class="bar"><i style="width:${due ? Math.min(100, done / Math.max(due, done) * 100) : 0}%"></i></div></div><p><b class="num">${mn}</b> דקות אימון עד היום</p></section>${(S.runs || []).length ? `<section><h3>הריצות שלי</h3><ul class="steps">${S.runs.slice(-8).reverse().map(r => `<li><span><b>${r.title}</b><small class="soft" style="display:block">${runLine(r)}</small></span><span class="num">${date(r.date)}</span></li>`).join('')}</ul></section>` : ''}
      <section>${nt ? `<p>${nt.type === 'official' ? 'המבחן' : 'הטסט הבא'}: יום ${DAYS[E.parse(nt.date).getDay()]}, ${date(nt.date)}</p>` : ''}<button class="btn alt" data-a="enter">הוספת תוצאה</button>${S.results.length > 1 ? '<button class="link" data-a="undo">מחיקת התוצאה האחרונה</button>' : ''}</section></main>`;
  }
  function learn() {
    return `${top('טכניקה וידע')}<div class="wrap"><button class="link" data-a="go" data-v="profile">${I('back', 20)}חזרה לפרופיל</button></div><main class="wrap"><section class="moves">${Object.entries(D.MOVES).map(([id, m]) => `<article class="move">${FIG(id)}<div><h3>${m.name}</h3><p class="small soft">${m.when}</p><ul>${m.tips.map(x => `<li>${x}</li>`).join('')}</ul></div></article>`).join('')}</section>
      <section><h2>תזונה והתאוששות</h2><div>${D.NUTRITION.map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join('')}</div><p class="small soft">המלצות כלליות. עם מחלה, אלרגיה או הפרעת אכילה, מתייעצים עם דיאטנית או רופא.</p></section>
      <section><h2>שאלות נפוצות</h2><div>${D.FAQ.map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join('')}</div></section></main>`;
  }
  // מחשבון הקצבים: טור לפי התוצאה של היום, טור לפי היעד
  function calc(p) {
    const l = E.latest(S), a = E.paces(l.sec, l.dist, E.feedback(S).pace), b = E.paces(p.goal, p.dist), f = E.RULES.feel, goal = p.goal < E.convert(l.sec, l.dist, p.dist);
    const v = x => Array.isArray(x) ? `${E.fmt(x[0])}–${E.fmt(x[1])}` : E.fmt(x), tr = (n, note, x, y) => `<tr><th scope="row">${n}${note ? `<small>${note}</small>` : ''}</th><td><span class="ltr num">${v(x)}</span></td>${goal ? `<td><span class="ltr num">${v(y)}</span></td>` : ''}</tr>`;
    const table = (cap, rows) => `<table class="calc"><thead><tr><th scope="col">${cap}</th><th scope="col">היום</th>${goal ? '<th scope="col">ביעד</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>`, m = d => d >= 1000 && d % 1000 === 0 ? d === 1000 ? 'ק"מ אחד' : `${d / 1000} ק"מ` : `${d} מטר`;
    return `<section><h2>הקצבים שלי</h2><p class="soft">מחושבים מהתוצאה שלכם, ${T(l.sec)} ל-${l.dist} מטר${goal ? `, ומהיעד, ${T(p.goal)} ל-${p.dist}` : ''}. מתעדכנים לבד אחרי כל תוצאה.</p>
      <div class="two"><button class="btn alt" data-a="enter">תוצאה חדשה</button><button class="btn alt" data-a="newgoal">שינוי יעד</button></div>
      ${table('סוג ריצה, זמן לק"מ', tr('ריצת התאוששות', 'הכי לאט, יום אחרי אימון קשה', a.rec, b.rec) + tr('ריצה קלה', f.easy, a.easy, b.easy) + tr('ריצה ארוכה', 'נשימה קלה, קצת לאט יותר', a.long, b.long) + tr('ריצת קצב', f.tempo, a.tempo, b.tempo) + tr('אינטרוולים', f.race, a.race, b.race) + tr('מהירות קצרה', 'חזרות של 200', a.fast, b.fast))}
      ${table('אינטרוולים, זמן לחזרה', a.reps.map((x, i) => tr(m(x.dist), '', x.sec, b.reps[i].sec)).join(''))}
      <details><summary>כמה זה שווה במרחקים אחרים</summary>${table('מרחק', a.times.map((x, i) => tr(m(x.dist), '', x.sec, b.times[i].sec)).join(''))}<p class="small soft">הערכה. ככל שהמרחק רחוק יותר ממה שרצתם, היא פחות מדויקת.</p></details>
      <p class="small soft">${goal ? 'מתאמנים לפי הטור "היום". הטור "ביעד" מראה לאן מגיעים, ולא כדאי לרוץ בו לפני הזמן. ' : ''}בחום או אחרי לילה בלי שינה הולכים לפי הנשימה.</p></section>`;
  }
  function profile() {
    const p = S.profile, z = E.zones(S);
    return `${top('הפרופיל שלי')}<main class="wrap"><ul class="steps"><li><span>מבחן</span><b>${p.dist} מטר, ${date(p.testDate)}</b></li><li><span>מתכוננים ל</span><b>${cat(p.cat).name}</b></li><li><span>יעד</span><b>${T(p.goal)}</b></li><li><span>ימי אימון</span><b>${p.days.map(d => DAYS[d]).join(', ')}</b></li><li><span>זמן לאימון</span><b>${p.minutes} דקות</b></li></ul>
      <button class="day next" data-a="go" data-v="learn"><span><b>טכניקה וידע</b><small>תרגילים, תזונה ושאלות נפוצות</small></span>${I('next')}</button>
      <button class="day next" data-a="go" data-v="mine"><span><b>האימונים שלי</b><small>${(S.custom || []).length ? `${S.custom.length} אימונים שמורים. יצירה ועריכה` : 'בונים אימון לבד: חימום, חלק עיקרי ושחרור'}</small></span>${I('next')}</button>
      ${z ? calc(p) : p.level === 'zero' ? '<section><h2>הקצבים שלי</h2><p>הקצבים יחושבו אחרי הטסט הראשון. עד אז רצים לאט, בקצב שאפשר לדבר בו.</p></section>' : '<section><h2>הקצבים שלי</h2><p>הקצבים יחושבו אחרי מבחן הפתיחה.</p></section>'}
      ${E.current(S) ? `<section><h2>מאיפה התחלנו</h2><ul class="plain">${startNote()}</ul></section>` : p.level === 'zero' ? '' : '<div class="note"><b>יש שאלון חדש</b>ענו על כמה שאלות, והתוכנית תתחיל בדיוק ממה שאתם עושים היום.</div>'}
      <button class="btn" data-a="edit">שינוי תשובות, יעד או ימים</button><div class="note"><b>איפה הנתונים נשמרים</b>רק בטלפון הזה. מהריצות נשמרים מרחק, זמן וקצב, בלי המסלול עצמו. מחיקת נתוני הדפדפן תמחק הכול.</div><button class="link" data-a="reset">מחיקת הכול והתחלה מחדש</button></main>`;
  }
  const ICON = { today: 'today', plan: 'plan', progress: 'progress', learn: 'learn', profile: 'profile' }, OFF = { today: 'today0', plan: 'plan0', profile: 'profile0' }; // מלא כשהמסך פתוח
  function render() {
    if (onb) return onboarding();
    if (!S.profile) return welcome();
    plan = S.needTest ? null : E.build(S, now());
    schedule();
    app.innerHTML = { build: buildView, mine: mineView, today, plan: planView, progress, learn, profile, chat: chatView }[view]() + (['chat', 'build'].includes(view) ? '' : `<button class="fab" data-a="go" data-v="chat" aria-label="שאלו את המאמן">${CHAT_ICON}</button>`);
    if (view === 'chat') chatEnd(); remind();
    nav.hidden = false;
    nav.innerHTML = `<div>${[['today', 'היום'], ['plan', 'תוכנית'], 0, ['progress', 'התקדמות'], ['profile', 'פרופיל']].map(x => x || ['']).map(([v, n]) => !v ? `<button class="run" data-a="run"><i>${I('learn', 30)}</i>ריצה</button>` : `<button data-a="go" data-v="${v}" ${v === view ? 'aria-current="page"' : ''}>${I(v === view ? ICON[v] : OFF[v] || v)}${n}</button>`).join('')}</div>`;
  }

  /* ---------- חלונות ---------- */
  function open(html) { sheet.innerHTML = `<div>${html}</div>`; if (!sheet.open) sheet.showModal(); }
  const closeBtn = '<button class="btn alt" data-a="close">סגירה</button>';
  const feelBtns = `<h3>איך היה?</h3><button class="btn" data-a="feel" data-f="ok">בול</button><div class="two"><button class="btn alt" data-a="feel" data-f="easy">קל מדי</button><button class="btn alt" data-a="feel" data-f="hard">קשה מדי</button></div><button class="link" data-a="pain">כאב לי משהו</button>`;
  let lastRun = null; // הריצה שהסתיימה עכשיו, עד שעונים איך היה
  function askFeel() { lastRun = null; open(`<h2>האימון הסתיים</h2><p>התשובה משנה את האימונים הבאים.</p>${feelBtns}`); }
  function runSummary(r) {
    const s = plan && plan.sessions.find(x => x.date === r.date), can = s && !s.done && !s.isTest && !s.paused, a = r.hit && { hit: r.hit, pace: r.work, target: r.want };
    const say = !a ? '' : a.hit <= 0.97 ? 'הקטעים המהירים היו מהירים מהיעד. אם זה לא היה קשה מדי, נעלה קצת את הקצב.' : a.hit >= 1.04 ? 'הקטעים המהירים היו לאט מהיעד. אם זה לא היה קל, נוריד קצת את הקצב.' : 'הקטעים המהירים היו בול בקצב.';
    const pc = r.reps && E.pacing(r.reps, r.range);
    const slow = !a && !r.free && r.km > 1 && r.easy && r.sec / r.km < r.easy * 0.97 ? 'רצתם מהר מדי לריצה קלה. בפעם הבאה מאטים, כדי להגיע רעננים לאימון הבא.' : '';
    open(`<h2>${r.title}</h2>${r.km ? `<dl class="stats"><div><dt>ק"מ</dt><dd>${T2(r.km)}</dd></div><div><dt>זמן</dt><dd>${T(r.sec)}</dd></div><div><dt>לק"מ</dt><dd>${T(r.sec / r.km)}</dd></div></dl>` : `<p>${T(r.sec)} דקות. המרחק לא נמדד.</p>`}
      ${a ? `<ul class="steps"><li><span>קצב הקטעים המהירים</span><b>${T(a.pace)}</b></li><li><span>היעד</span><b>${T(a.target)}</b></li></ul>` : ''}${pc ? `<p class="small">לפי ה-GPS, בערך: <span class="ltr num">${r.reps.map(E.fmt).join(' · ')}</span></p><p>${esc(coachPace(pc))}</p>` : say || slow ? `<p>${say || slow}</p>` : ''}${pc ? `<button class="link" data-a="ask" data-q="איך היו האינטרוולים שלי?">לשאול את המאמן על האימון</button>` : ''}
      ${!can ? closeBtn : r.free || r.extra ? `<p>לספור את זה בתור האימון של היום, ${s.title}?</p><button class="btn" data-a="count">כן, לסמן כבוצע</button><button class="btn alt" data-a="close">לא, זו ריצה נוספת</button>` : feelBtns}`);
  }
  function runSheet() {
    const p = S.profile, s = S.needTest ? null : plan.sessions.find(x => x.date === now()), hurt = plan && plan.painPaused;
    if (hurt) return open(`<h2>עכשיו נחים</h2><p>דיווחתם על כאב, אז לא רצים כרגע. כשהכאב עובר, לוחצים על "הכאב עבר" במסך היום.</p>${closeBtn}`);
    open(`<h2>יוצאים לרוץ</h2>${S.needTest ? `<section class="card"><h3>מבחן פתיחה</h3><p>חימום ואז ${p.dist} מטר על זמן.</p><button class="btn" data-a="play">${I('play', 22)}מתחילים</button></section>` : s && !s.done ? workout(s, true) : `<p>${s ? 'האימון של היום כבר בוצע.' : 'היום יום מנוחה בתוכנית. אם בכל זאת יוצאים, רצים קל וקצר.'}</p>`}
      <button class="btn alt" data-a="free">${I('learn', 22)}ריצה חופשית</button>${hurt ? '' : (S.custom || []).slice(0, 3).map(w => `<button class="btn alt" data-a="playown" data-id="${w.id}">${w.name}</button>`).join('')}<button class="link" data-a="mine">האימונים שלי</button><p class="small soft">הטלפון מודד מרחק וקצב ב-GPS. ${N ? 'אפשר לנעול את המסך, והמדידה תמשיך.' : 'משאירים את המסך פתוח בזמן הריצה.'}</p>${closeBtn}`);
  }
  function askGoal() { const p = S.profile; open(`<h2>יעד ל-${p.dist} מטר</h2><form id="goalform" novalidate>${timeIn('ng', p.goal)}<p class="err" role="alert"></p><button class="btn">שמירה</button><button type="button" class="link" data-a="close">ביטול</button></form>`); }
  function saveGoal(form) { const g = readTime('ng', S.profile.dist); if (!g) { form.querySelector('.err').textContent = BAD_TIME; return; } S.profile.goal = g; delete S.profile.dream; save(); render(); const r = E.realism(S, now()); if (r && !r.zero) open(`<h2>היעד עודכן</h2>${realBox(r)}${closeBtn}`); else sheet.close(); }
  function askResult(sec) {
    const p = S.profile;
    open(`<h2>${sec ? 'סיימתם' : 'הזנת תוצאה'}</h2><form id="resform" novalidate><fieldset><legend>מרחק</legend><div class="opts">${opt('xdist', 2000, '2000 מטר', '', p.dist === 2000)}${opt('xdist', 3000, '3000 מטר', '', p.dist === 3000)}</div></fieldset><div><span class="lab">זמן</span>${timeIn('x', sec)}</div>${p.level === 'zero' ? '<label class="check"><input type="checkbox" id="xfull"><span>רצתי את כל המרחק בלי לעצור. עוברים לתוכנית מהירות.</span></label>' : ''}<p class="err" role="alert"></p><button class="btn">שמירה</button><button type="button" class="link" data-a="close">ביטול</button></form>`);
  }
  function snap(s) { const { type, title, main, why, pace, steps, minutes, isTest } = s; return { type, title, main, why, pace, steps, minutes, isTest }; }
  function saveResult(form) {
    const d = +form.querySelector('[name=xdist]:checked').value, t = readTime('x', d); if (!t) { form.querySelector('.err').textContent = BAD_TIME; return; }
    const day = now(), s = plan && plan.sessions.find(x => x.date === day), last = E.latest(S), before = last ? E.convert(last.sec, last.dist, S.profile.dist) : null, over = day >= S.profile.testDate;
    const full = $('#xfull') && $('#xfull').checked, zero = S.profile.level === 'zero' && !full;
    // מי שעדיין לא רץ ברצף: שומרים את האימון, אבל התוצאה לא קובעת קצבים
    S.results = S.results.filter(r => r.date !== day); S.results.push({ date: day, dist: d, sec: t, kind: over ? 'official' : 'test' });
    if (full) { S.profile.level = 'normal'; if (!over) S.profile.start = day; } // מתחילים תוכנית חדשה מתקופת הבסיס
    if (s && s.isTest && !s.done) S.log[day] = { type: s.type, ...(day === now() ? { at: Date.now() } : {}), feel: null, carried: s.carried || null, snap: snap(s) };
    if (S.needTest) { delete S.needTest; S.profile.start = day; const left = E.diff(day, S.profile.testDate); if (left > 0 && S.profile.days.includes(new Date().getDay())) S.log[day] = { type: 'test', at: Date.now(), feel: null, carried: null, snap: { type: 'test', title: 'מבחן פתיחה', main: `${d} מטר`, why: '', steps: [], minutes: Math.round(t / 60), isTest: true } }; }
    save(); view = 'today'; render(); const n = E.convert(t, d, S.profile.dist), df = before ? before - n : 0;
    open(`<h2>${E.fmt(t)}</h2><p>${zero ? 'נשמר. ממשיכים בריצה והליכה עד שרצים את המרחק ברצף.' : df > 1 ? `שיפור של ${T(df)} דקות. הקצבים בתוכנית עודכנו.` : before ? 'הקצבים בתוכנית עודכנו לפי התוצאה.' : 'התוכנית שלכם מוכנה.'}</p>${closeBtn}`);
  }
  function openDay(d) {
    const s = plan.sessions.find(x => x.date === d); if (!s) return; const fut = d > now() && !s.paused;
    const cal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent('barorun: ' + s.title)}&details=${encodeURIComponent(calText(s))}&dates=${stampOf(d)}/${stampOf(d, Math.max(15, s.minutes || 60))}&ctz=Asia/Jerusalem`;
    open(`<p class="soft">יום ${DAYS[E.parse(d).getDay()]}, ${date(d)}</p>${workout(s, d === now())}${s.type === 'custom' && !s.done && d >= now() ? `<button class="link" data-a="unsched" data-d="${d}">הסרה מהיום הזה</button>` : ''}${fut ? `<a class="link" href="${cal}" target="_blank" rel="noopener">הוספה ליומן Google</a>` : ''}${closeBtn}`);
  }
  const REMIND = { 60: 'שעה לפני', 180: '3 שעות לפני', eve: 'ערב לפני' };
  const upcoming = () => plan.sessions.filter(s => s.date >= now() && !s.done && !s.paused), sign = L => L.map(s => `${s.date} ${s.title} ${s.main}`).join('|');
  // היומן שהוצא קודם כבר לא תואם לתוכנית
  const calOld = () => { const c = S.cal; return !!c && (c.hour !== clock() || c.remind !== (S.profile.remind || '60') || sign(upcoming()) !== c.list.filter(x => x.date >= now() && !S.log[x.date]).map(x => x.sig).join('|')); };
  // תזכורות מהאפליקציה עצמה (אייפון)
  function remind() {
    if (!N || !S.profile) return; if (!S.profile.notify || !plan) return N.remind([]); const r = S.profile.remind || '60';
    N.remind(upcoming().map(s => ({ at: r === 'eve' ? at(E.add(s.date, -1), '20:00') : at(s.date) - r * 6e4, title: r === 'eve' ? `מחר: ${s.title}` : `היום: ${s.title}`, body: s.main })));
  }
  function calBox() {
    const r = S.profile.remind || '60';
    return `<section style="margin-top:26px" id="cal"><h2>יומן ותזכורות</h2><p>${N ? 'האפליקציה יכולה להזכיר לפני כל אימון. אפשר גם להכניס את האימונים ליומן.' : 'האימונים נכנסים ליומן של הטלפון, והיומן שולח הודעה לפני כל אימון.'}</p>
      <div class="two"><label>באיזו שעה מתאמנים?<input type="time" name="hour" value="${clock()}" required></label><label>מתי להזכיר?<select name="remind">${Object.keys(REMIND).map(k => `<option value="${k}" ${k === r ? 'selected' : ''}>${REMIND[k]}</option>`).join('')}</select></label></div>
      ${N ? `<button class="btn ${S.profile.notify ? 'alt' : ''}" data-a="notify">${S.profile.notify ? 'כיבוי התזכורות מהאפליקציה' : 'הפעלת תזכורות מהאפליקציה'}</button>` : ''}
      ${calOld() ? '<div class="note"><b>היומן לא מעודכן</b>התוכנית או השעה השתנו מאז ההוספה האחרונה.</div>' : ''}
      ${window.top === window || DL ? `<button class="btn alt" data-a="ics">${S.cal ? 'עדכון היומן' : 'הוספת כל האימונים ליומן'}</button><p class="small soft">נפתח קובץ, ומאשרים הוספה ליומן. מתאים ליומן של אייפון, Google ו-Outlook.</p>` : '<p class="soft">כאן בתצוגה המקדימה אפשר להוסיף כל אימון בנפרד: פותחים אימון עתידי ולוחצים על הוספה ליומן Google.</p>'}</section>`;
  }
  const calText = s => [s.main, s.pace ? `קצב: ${Array.isArray(s.pace) ? s.pace.map(E.fmt).join('–') : E.fmt(s.pace)} לק"מ` : '', hoursOf(s) && s.type !== 'official' ? `התאוששות: לפחות ${hoursOf(s)} שעות עד האימון המהיר הבא` : ''].filter(Boolean).join('\n');
  const stampOf = (d, min = 0) => { const x = new Date(at(d) + min * 6e4), p = n => String(n).padStart(2, '0'); return `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}T${p(x.getHours())}${p(x.getMinutes())}00`; };
  // שורה ביומן מוגבלת ל-75 בתים, ועברית תופסת שני בתים לאות
  const fold = l => { const enc = new TextEncoder(), out = []; let c = '', n = 0; for (const ch of l) { const b = enc.encode(ch).length; if (n + b > 73) { out.push(c); c = ' '; n = 1; } c += ch; n += b; } return [...out, c].join('\r\n'); };
  function icsText(list, gone, seq) {
    const esc = t => t.replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n'), stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const r = S.profile.remind || '60', before = d => r === 'eve' ? Math.max(1, Math.round((at(d) - at(E.add(d, -1), '20:00')) / 6e4)) : +r, L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//barorun//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:barorun'];
    // אותו מזהה לכל תאריך, כדי שהוספה חוזרת תעדכן את האימון ולא תכפיל אותו
    list.forEach(s => L.push('BEGIN:VEVENT', `UID:${s.date}@barorun`, `SEQUENCE:${seq}`, `DTSTAMP:${stamp}`, `DTSTART:${stampOf(s.date)}`, `DTEND:${stampOf(s.date, Math.max(15, s.minutes || 60))}`, `SUMMARY:${esc(`barorun: ${s.title}`)}`, `DESCRIPTION:${esc(calText(s))}`, 'BEGIN:VALARM', `TRIGGER:-PT${before(s.date)}M`, 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${s.title}: ${s.main}`)}`, 'END:VALARM', 'END:VEVENT'));
    gone.forEach(d => L.push('BEGIN:VEVENT', `UID:${d}@barorun`, `SEQUENCE:${seq}`, `DTSTAMP:${stamp}`, `DTSTART:${stampOf(d)}`, `DTEND:${stampOf(d, 15)}`, 'SUMMARY:barorun: בוטל', 'STATUS:CANCELLED', 'END:VEVENT'));
    return [...L, 'END:VCALENDAR', ''].map(l => l && fold(l)).join('\r\n');
  }
  function ics() {
    const list = upcoming(), old = S.cal, seq = Math.floor(Date.now() / 1000) - 1.7e9, gone = old ? old.list.map(x => x.date).filter(d => d >= now() && !S.log[d] && !list.some(s => s.date === d)) : [];
    const mark = () => { S.cal = { seq, hour: clock(), remind: S.profile.remind || '60', list: list.map(s => ({ date: s.date, sig: `${s.date} ${s.title} ${s.main}` })) }; save(); render(); }, text = icsText(list, gone, seq);
    if (N) { N.shareFile('barorun.ics', text).then(mark, () => {}); return; }
    if (DL) { DL.save({ filename: 'barorun.ics', data: new Blob([text], { type: 'text/calendar' }) }).then(mark, () => open(`<h2>הקובץ לא נשמר</h2><p>אפשר לנסות שוב, או להוסיף אימון בודד ליומן Google מתוך האימון.</p>${closeBtn}`)); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' })); a.download = 'barorun.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    mark();
  }

  /* ---------- אימונים שהרץ בונה ---------- */
  let draft = null;
  const ownOf = id => (S.custom || []).find(w => w.id === id);
  const part = like => ({ reps: 4, v: 400, unit: 'm', effort: 'race', pace: null, rest: 's90', after: 's180', ...(like || {}) });
  const P1 = (reps, v, unit, effort, rest, after) => ({ reps, v, unit, effort, pace: null, rest, after });
  const TEMPLATES = [
    { name: '800 ואז 400', parts: [P1(4, 800, 'm', 'race', 's120', 's180'), P1(5, 400, 'm', 'fast', 's90', 's180')] },
    { name: 'פירמידה', parts: [200, 400, 600, 800, 600, 400, 200].map(v => P1(1, v, 'm', v <= 400 ? 'fast' : 'race', 's90', v === 800 ? 's150' : 's90')) },
    { name: 'סולם יורד', parts: [1000, 800, 600, 400, 200].map(v => P1(1, v, 'm', v > 800 ? 'tempo' : v > 400 ? 'race' : 'fast', 's90', 's120')) },
    { name: 'פארטלק 1-2-3-2-1', rounds: 2, roundRest: 's180', parts: [1, 2, 3, 2, 1].map(v => P1(1, v, 'min', v === 3 ? 'tempo' : 'race', 's60', 'm200')) },
    { name: '30 על 30', rounds: 2, roundRest: 's180', parts: [P1(10, 30, 's', 'fast', 's30', 's180')] },
    { name: 'קצב סף ואז מהירות', parts: [P1(2, 8, 'min', 'tempo', 's90', 's180'), P1(6, 200, 'm', 'fast', 'm200', 's180')] }
  ];
  const RESTS = [['0', 'בלי מנוחה'], ...[15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(x => [`s${x}`, `${E.fmt(x)} הליכה`]), ...[100, 200, 400].map(x => [`m${x}`, `${x} מ' ריצה`])];
  const UNITS = [['m', 'מטר'], ['min', 'דקות'], ['s', 'שניות']];
  const sel = (k, L, v) => `<select data-k="${k}">${L.map(([a, b]) => `<option value="${a}" ${String(a) === String(v) ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
  const num = (k, v, mode = 'numeric') => `<input type="number" inputmode="${mode}" step="any" min="0" data-k="${k}" value="${v == null ? '' : v}">`;
  // מחליפים בתוכנית את האימון של היום שנבחר. מבחן וטסט לא מוחלפים
  function schedule() {
    if (!plan || !S.sched) return;
    Object.keys(S.sched).forEach(d => {
      const w = ownOf(S.sched[d]), i = plan.sessions.findIndex(s => s.date === d), old = plan.sessions[i]; if (!w || d < now() || S.log[d] || d >= S.profile.testDate || (old && (old.isTest || old.paused))) return;
      const week = Math.floor(E.diff(S.profile.start, d) / 7) + 1, like = old || plan.sessions.find(s => s.week === week) || {}, s = { ...E.custom(w, S), date: d, week, phase: like.phase, near: like.near, deload: like.deload };
      if (old) plan.sessions[i] = s; else { plan.sessions.push(s); plan.sessions.sort((a, b) => a.date < b.date ? -1 : 1); }
    });
  }
  const facts = s => `<dl class="stats"><div><dt>ק"מ בערך</dt><dd>${s.km.toFixed(1)}</dd></div><div><dt>בעצימות</dt><dd>${s.hard.toFixed(1)}</dd></div><div><dt>דקות</dt><dd>${s.minutes}</dd></div></dl>`;
  function mineView() {
    const L = S.custom || [];
    return `${top('האימונים שלי')}<main class="wrap"><p>בונים אימון לבד או לפי מה שהמאמן שלכם שלח, ורצים אותו עם הטיימר וה-GPS.</p><button class="btn" data-a="newown">יצירת אימון</button>
      ${L.length ? `<section><h2>שמורים</h2><div class="days">${L.map(w => { const s = E.custom(w, S); return `<button class="day" data-a="ownsheet" data-id="${w.id}"><span><b>${w.name}</b><small>${s.main}, ${s.minutes} דק'</small></span>${I('next')}</button>`; }).join('')}</div></section>` : ''}
      <section><h2>רעיונות להתחלה</h2><p class="soft">פותחים, משנים מה שרוצים ושומרים.</p><div class="days">${TEMPLATES.map((t, i) => `<button class="day" data-a="newown" data-t="${i}"><span><b>${t.name}</b><small>${E.custom(t, S).main}</small></span>${I('next')}</button>`).join('')}</div></section>
      <button class="link" data-a="go" data-v="profile">חזרה לפרופיל</button></main>`;
  }
  function buildView() {
    const d = draft; if (!d) { view = 'mine'; return mineView(); }
    const ends = (k, name) => `<fieldset class="part"><legend>${name}</legend><div class="two"><label>כמה${num(`${k}.v`, d[k].v, 'decimal')}</label><label>יחידה${sel(`${k}.unit`, [['km', 'ק"מ'], ['min', 'דקות']], d[k].unit)}</label></div></fieldset>`;
    const row = (b, i) => `<fieldset class="part"><legend>${d.parts.length > 1 ? `חלק ${i + 1}` : 'חזרות'}</legend>
      <div class="three"><label>חזרות${num(`parts.${i}.reps`, b.reps)}</label><label>אורך${num(`parts.${i}.v`, b.v, 'decimal')}</label><label>יחידה${sel(`parts.${i}.unit`, UNITS, b.unit)}</label></div>
      <div class="two"><label>מאמץ${sel(`parts.${i}.effort`, Object.entries(E.EFFORT), b.effort)}</label><label ${b.reps > 1 ? '' : 'hidden'} data-show="rest">מנוחה בין חזרות${sel(`parts.${i}.rest`, RESTS, b.rest)}</label></div>
      <label ${b.effort === 'own' ? '' : 'hidden'} data-show="own">הקצב לק"מ, למשל 3:45<input type="text" inputmode="text" dir="ltr" data-k="parts.${i}.pace" value="${b.pace ? E.fmt(b.pace) : ''}"></label>
      ${i < d.parts.length - 1 ? `<label>מנוחה לפני החלק הבא${sel(`parts.${i}.after`, RESTS, b.after)}</label>` : ''}
      ${d.parts.length > 1 ? `<div class="tools">${i ? `<button type="button" class="link" data-a="uppart" data-i="${i}">להעלות למעלה</button>` : ''}<button type="button" class="link" data-a="cutpart" data-i="${i}">מחיקת החלק</button></div>` : ''}</fieldset>`;
    return `${top(ownOf(d.id) ? 'עריכת אימון' : 'אימון חדש')}<main class="wrap"><form id="ownform" novalidate><label>שם האימון<input type="text" maxlength="40" data-k="name" value="${esc(d.name)}" placeholder="למשל: אימון שלישי"></label>
      ${ends('warm', 'חימום')}<section class="mainset"><h2>חלק עיקרי</h2>${d.parts.map(row).join('')}<button type="button" class="btn alt" data-a="addpart">הוספת חלק</button>
      <div class="two"><label>כמה סטים מהכול${sel('rounds', [1, 2, 3, 4, 5, 6].map(x => [x, x]), d.rounds)}</label><label ${d.rounds > 1 ? '' : 'hidden'} data-show="round">מנוחה בין סטים${sel('roundRest', RESTS, d.roundRest)}</label></div></section>
      ${ends('cool', 'שחרור')}<section id="ownsum">${ownSum()}</section><p class="err" id="ownerr" role="alert"></p><button class="btn">שמירת האימון</button><button type="button" class="link" data-a="mine">ביטול</button></form></main>`;
  }
  // בודקים לפני שמראים או שומרים. מחזיר טקסט אם משהו לא תקין
  function ownBad(d) {
    if (!d.parts.length) return 'צריך לפחות חלק אחד.';
    for (const k of ['warm', 'cool']) if (!(d[k].v >= 0 && d[k].v <= (d[k].unit === 'km' ? 20 : 120))) return `${k === 'warm' ? 'החימום' : 'השחרור'} צריך להיות עד 20 ק"מ או 120 דקות. בלי? כתבו 0.`;
    for (const [i, b] of d.parts.entries()) {
      const n = d.parts.length > 1 ? `בחלק ${i + 1}` : 'בחלק העיקרי', [lo, hi] = { m: [50, 30000], min: [0.25, 180], s: [5, 3600] }[b.unit];
      if (!(Number.isInteger(b.reps) && b.reps >= 1 && b.reps <= 50)) return `${n} צריך בין 1 ל-50 חזרות.`;
      if (!(b.v >= lo && b.v <= hi)) return `${n} האורך צריך להיות בין ${lo} ל-${hi} ${UNITS.find(u => u[0] === b.unit)[1]}.`;
      if (b.effort === 'own' && !(b.pace >= 140 && b.pace <= 900)) return `${n} חסר קצב, למשל 3:45.`;
    }
    const s = E.custom(d, S); return s.minutes > 300 || s.steps.length > 250 ? 'האימון ארוך מדי. מורידים חזרות או סטים.' : '';
  }
  function ownSum() { const bad = ownBad(draft); if (bad) return `<p class="soft">${bad}</p>`; const s = E.custom(draft, S); return `<h2>ככה זה ייראה</h2><p><b>${s.main}</b></p>${facts(s)}${s.recover ? `<p class="small">אחרי האימון הזה: לפחות ${s.recover} שעות עד האימון המהיר הבא.</p>` : ''}${draft.parts.some(b => b.unit === 'm') ? '<p class="small soft">חזרה של מרחק נמדדת לפי הזמן שלה בקצב הזה. סיימתם קודם? לוחצים על דילוג.</p>' : ''}<details><summary>כל השלבים</summary>${stepsList(s)}</details>`; }
  function editPart(el) {
    if (!draft) return; const k = el.dataset.k.split('.'), last = k.pop(), o = k.reduce((x, y) => x[y], draft), v = el.value.trim();
    if (last === 'pace') { const m = v.match(/^(\d{1,2})[:.](\d{2})$/); o.pace = m && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; }
    else o[last] = ['reps', 'v', 'rounds'].includes(last) ? (v === '' ? null : +v) : last === 'name' ? v.replace(/[<>&]/g, '') : v;
    const box = el.closest('fieldset, .mainset'), show = (n, on) => { const x = box && box.querySelector(`[data-show=${n}]`); if (x) x.hidden = !on; };
    if (last === 'effort') show('own', v === 'own'); if (last === 'reps') show('rest', +v > 1); if (last === 'rounds') show('round', +v > 1);
    if (last !== 'name') { const a = $('#ownsum'), was = a.querySelector('details'), op = was && was.open; a.innerHTML = ownSum(); if (op && a.querySelector('details')) a.querySelector('details').open = true; } $('#ownerr').textContent = '';
  }
  function rebuild() { const y = scrollY; render(); scrollTo(0, y); }
  function saveOwn() {
    const bad = ownBad(draft); if (bad) { $('#ownerr').textContent = bad; return; }
    draft.name = draft.name.trim() || E.custom(draft, S).main; const L = S.custom || [], i = L.findIndex(w => w.id === draft.id), w = draft;
    if (i >= 0) L[i] = w; else L.unshift(w); S.custom = L; save(); draft = null; view = 'mine'; render(); scrollTo(0, 0); ownSheet(w);
  }
  function ownSheet(w) {
    const s = E.custom(w, S), days = Object.keys(S.sched || {}).filter(d => S.sched[d] === w.id && d >= now() && !S.log[d]).sort(), max = S.profile.testDate;
    open(`<h2>${w.name}</h2><p><b>${s.main}</b></p>${facts(s)}${days.length ? `<p class="small">קבוע ל: ${days.map(d => `יום ${DAYS[E.parse(d).getDay()]} ${date(d)}`).join(', ')}</p>` : ''}
      <button class="btn" data-a="playown" data-id="${w.id}">${I('play', 22)}מתחילים עכשיו</button>
      ${plan && E.add(now(), 1) < max ? `<form id="schedform" data-id="${w.id}"><label>לקבוע ליום<input type="date" name="d" min="${now()}" max="${E.add(max, -1)}" value="${E.add(now(), 1)}" required></label><button class="btn alt">הוספה לתוכנית</button></form>` : ''}
      <details><summary>שלבי האימון</summary>${stepsList(s)}</details><div class="two"><button class="btn alt" data-a="editown" data-id="${w.id}">עריכה</button><button class="btn alt" data-a="delown" data-id="${w.id}">מחיקה</button></div>${closeBtn}`);
  }
  function setDay(form) {
    const d = form.elements.d.value, w = ownOf(form.dataset.id), old = plan.sessions.find(s => s.date === d); if (!d || d < now() || d >= S.profile.testDate) return;
    const say = (h, t) => open(`<h2>${h}</h2><p>${t}</p>${closeBtn}`);
    if (old && old.isTest) return say('ביום הזה יש טסט', 'הטסט לא זז. בחרו יום אחר לאימון.'); if (S.log[d]) return say('כבר התאמנתם ביום הזה', 'בחרו יום אחר לאימון.'); if (old && old.paused) return say('התוכנית במנוחה', 'קובעים אימונים אחרי שהכאב עובר.');
    S.sched = { ...(S.sched || {}), [d]: w.id }; save(); render(); const me = plan.sessions.find(s => s.date === d), hr = hoursOf(me);
    // בודקים שיש מספיק שעות התאוששות לפני ואחרי
    const near = hr ? plan.sessions.filter(s => s !== me && !s.missed && hoursOf(s)).map(s => ({ s, gap: E.diff(s.date, d) * 24 })).find(x => x.gap > 0 ? x.gap < hoursOf(x.s) : -x.gap < hr) : null;
    open(`<h2>נקבע ליום ${DAYS[E.parse(d).getDay()]}, ${date(d)}</h2><p>${old && old.type !== 'custom' ? `האימון החליף את ${old.title}.` : 'האימון נוסף לתוכנית.'}</p>${near ? `<div class="note"><b>קרוב מדי לאימון מהיר אחר</b>יום ${DAYS[E.parse(near.s.date).getDay()]} ${date(near.s.date)}: ${near.s.title}. צריך לפחות ${near.gap > 0 ? hoursOf(near.s) : hr} שעות ביניהם. עדיף לבחור יום אחר.</div>` : ''}${closeBtn}`);
  }

  /* ---------- מאמן בצ'אט ---------- */
  const CHAT_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>';
  const esc = t => String(t).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
  let DL = null, AI, busy = null, partial = '';
  const use = n => window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  use('downloads').then(x => { DL = x; if (x && view === 'plan' && !onb && !timer && !sheet.open && S.profile) render(); }); use('sample').then(x => { AI = x; });
  function coachPace(r) {
    const f = E.fmt, up = `בפעם הבאה מתחילים ב-${f(r.hi)} לק"מ, הצד האיטי של הטווח. אם מרגישים טוב, יורדים ל-${f(r.mid)} באמצע, ול-${f(r.lo)} רק בחזרות האחרונות.`;
    return { fade: `פתחתם מהר מדי. התחלתם בערך ב-${f(r.first)} וסיימתם ב-${f(r.last)}, כי העייפות הצטברה מוקדם. ${up}`,
      tired: `הקצב ירד לאורך האימון, מ-${f(r.first)} ל-${f(r.last)}. אם זה קורה שוב, מורידים חזרה או שתיים ומאריכים קצת את המנוחה. ${up}`,
      hot: `רצתם מהר מהטווח, בממוצע ${f(r.avg)}. זה עולה בהתאוששות של האימון הבא. ${up}`,
      slow: `רצתם לאט מהטווח, בממוצע ${f(r.avg)}. אם נתתם מאמץ מלא, סמנו "קשה מדי" והקצב יתעדכן. ${up}`,
      negative: `חלוקה מצוינת. התחלתם ב-${f(r.first)} וסיימתם מהר יותר, ב-${f(r.last)}. ככה בדיוק צריך לרוץ גם את המבחן.`,
      uneven: `הקצב קפץ בין החזרות. עדיף שינוי קטן והדרגתי. ${up}`,
      even: `חלוקה יפה, הקצב נשאר יציב סביב ${f(r.avg)}. ${up}` }[r.kind];
  }
  const lastIv = () => [...(S.runs || [])].reverse().find(r => r.reps && r.reps.length > 2);
  const ivNear = () => plan ? plan.sessions.filter(s => s.type === 'intervals').sort((a, b) => Math.abs(E.diff(now(), a.date)) - Math.abs(E.diff(now(), b.date)))[0] : null;
  const TM = '(\\d{1,2})[:.](\\d{2})';
  // זמנים שנכתבו בהודעה, כמו 3:40 או 3.40. טווח ("3:40 עד 3:50") הוא היעד ולא חזרה
  function readReps(q) {
    let range = null; const val = (m, s) => +m * 60 + +s, rest = q.replace(new RegExp(`${TM}\\s*(?:עד|-|–)\\s*${TM}`), (_, a, b, c, d) => { const x = [val(a, b), val(c, d)].sort((p, r) => p - r); range = x; return ' '; });
    let v = [...rest.matchAll(new RegExp(TM, 'g'))].filter(m => +m[2] < 60).map(m => val(m[1], m[2])); if (v.length < 3) return null;
    const s = ivNear(), z = E.zones(S); if (!range) range = s && Array.isArray(s.pace) ? s.pace : z ? [z.race - 5, z.race + 5] : null; if (!range) return null;
    const mid = (range[0] + range[1]) / 2, d = s ? s.dist : 400, near = x => Math.abs(Math.log(v.reduce((a, b) => a + b, 0) / v.length / x)); // זמן לחזרה או קצב לק"מ
    if (near(mid * d / 1000) < near(mid)) v = v.map(x => x * 1000 / d);
    return E.pacing(v, range);
  }
  const DANGER = /חזה|עילפון|התעלפ|מתעלפ|קוצר נשימה/, STOP = new Set(['איך', 'מה', 'למה', 'את', 'של', 'לי', 'אני', 'זה', 'כמה', 'על', 'לא', 'יש', 'אם', 'גם', 'או', 'עם', 'שלי', 'היו', 'היה']);
  const words = t => t.replace(/[^א-ת0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !STOP.has(w)).map(w => w.replace(/^[הולבמש](?=..)/, '').slice(0, 4));
  // תשובות בלי AI: ניתוח חזרות, האימון הקרוב והשאלות הנפוצות
  function local(q) {
    const r = readReps(q); if (r) return coachPace(r);
    const l = lastIv(); if (/אינטרוול|חזרות/.test(q) && /איך|היו|הלך/.test(q) && l) return coachPace(E.pacing(l.reps, l.range));
    if (/כואב|כאב|פציע|צליע/.test(q)) return 'שריר תפוס זה רגיל. כאב חד, כאב בעצם, כאב שמחמיר או צליעה: עוצרים ופונים לרופא. במסך היום יש כפתור "כואב לי משהו", והוא עוצר את התוכנית.';
    const next = plan && plan.sessions.find(s => s.date >= now() && !s.done && !s.paused);
    if (next && /הבא|היום|מחר/.test(q)) return `${next.date === now() ? 'היום' : `יום ${DAYS[E.parse(next.date).getDay()]}, ${date(next.date)}`}: ${next.title}. ${next.main}. ${next.why || ''}`;
    const w = words(q), best = D.FAQ.map(f => { const a = words(f[0]), b = words(f[1]); return { f, n: w.reduce((s, x) => s + (a.includes(x) ? 2 : b.includes(x) ? 1 : 0), 0) }; }).sort((a, b) => b.n - a.n)[0];
    return best && best.n > 1 ? best.f[1] : 'על זה אני עוד לא יודע לענות. אפשר לכתוב לי את הזמנים של החזרות, למשל 3:40, 3:50, 4:00, או לשאול על האימון הבא, על מנוחה ועל קצב.';
  }
  function brief() {
    const p = S.profile, l = E.latest(S), z = E.zones(S), f = x => Array.isArray(x) ? x.map(E.fmt).join('-') : E.fmt(x), wk = Math.floor(E.diff(p.start, now()) / 7) + 1, li = lastIv(), pc = li && E.pacing(li.reps, li.range);
    const row = s => `${s.date} (שבוע ${s.week}) ${s.title}: ${s.main}${s.pace ? `, קצב ${f(s.pace)} לק"מ` : ''}${s.done ? `, בוצע${s.done.feel ? `, הרגשה: ${{ easy: 'קל מדי', ok: 'בול', hard: 'קשה מדי' }[s.done.feel]}` : ''}` : s.missed ? ', פוספס' : ''}`;
    return `אתם מאמן ריצה באפליקציה barorun, שמכינה למבחן בר-אור בריצה. ענו בעברית פשוטה, ברבים, קצר: עד 5 משפטים. בלי Markdown, בלי כוכביות ובלי אימוג'י.
כללי האימון, חובה לפעול לפיהם:
- אינטרוולים: מתחילים בצד האיטי של טווח הקצב. כשמרגישים טוב מורידים למרכז הטווח, ורק בחזרות האחרונות לצד המהיר. מי שפתח מהר והאט בהמשך: להסביר שפתח מהר מדי, ולתת קצב התחלה, אמצע וסיום במספרים.
- עובדים לפי מאמץ וקצב, לא לפי דופק. רוב הריצות קלות, בקצב שאפשר לדבר בו.
- אימון שפוספס לא משלימים. שבוע שלם שפוספס: לא מעלים עומס.
- מינימום עד האימון המהיר הבא: 36 שעות אחרי טמפו, פארטלק או עליות, 48 אחרי אינטרוולים, 72 אחרי מהירות קצרה או טסט.
- מעלים דבר אחד בכל פעם. שבוע קל כל 3 או 4 שבועות. טסט רק בשבוע שאחרי שבוע קל. לפני המבחן שבוע עד שבועיים של הורדת עומס.
- מתחילים רצים רק קל ורצוף.
- כאב חד, בעצם, מחמיר או צליעה: עוצרים ופונים לרופא. כאב בחזה, עילפון או קוצר נשימה שלא עובר: להתקשר ל-101. לא מאבחנים.
- השיפור אישי. לא מבטיחים תוצאה. אין לכם יכולת לשנות את התוכנית, רק להסביר ולהציע. אם חסר מידע, שואלים שאלה אחת. לא ממציאים נתונים.
הנתונים של הרץ:
היום ${now()}, שבוע ${wk}. מבחן ${p.dist} מטר בתאריך ${p.testDate}. יעד: ${p.level === 'zero' ? 'לרוץ ברצף' : E.fmt(p.goal)}. ${l ? `תוצאה אחרונה: ${l.dist} מטר ב-${E.fmt(l.sec)}, ${l.date}.` : 'אין תוצאה.'}
${z ? `קצבים לק"מ: קל ${f(z.easy)}, טמפו ${f(z.tempo)}, אינטרוולים 400 ${f(z.race)}, מהיר ${f(z.fast)}.` : ''}${S.pain && plan && plan.painPaused ? ' דווח כאב והתוכנית עצורה.' : ''}
${li ? `אינטרוולים אחרונים (${li.date}), קצב לכל חזרה לפי GPS: ${li.reps.map(E.fmt).join(', ')}. הטווח היה ${f(li.range)}.${pc ? ` ניתוח: ${coachPace(pc)}` : ''}` : ''}
אימונים מהשבוע שעבר ועד שבועיים קדימה:
${plan ? plan.sessions.filter(s => s.week >= wk - 1 && s.week <= wk + 2).map(row).join('\n') : 'עוד אין תוכנית, צריך מבחן פתיחה.'}`;
  }
  const bubble = (m, i) => `<div class="msg ${m.me ? 'me' : ''}" ${i}>${esc(m.t)}</div>`;
  function chatView() {
    const L = S.chat || [], tips = ['איך לחלק את הקצב באינטרוולים?', ...(lastIv() ? ['איך היו האינטרוולים שלי?'] : []), 'מה האימון הבא שלי?', 'כמה לנוח בין אימונים מהירים?'];
    return `${top('המאמן')}<main class="wrap chat"><div class="msgs" aria-live="polite">${bubble({ t: 'אפשר לשאול אותי על האימונים, על הקצב ועל המנוחה. אחרי אינטרוולים כתבו לי את הזמן של כל חזרה, ואגיד איך חילקתם את הכוחות.' }, '')}${L.map(m => bubble(m, '')).join('')}${busy ? bubble({ t: partial || 'חושב...' }, 'id="typing"') : ''}</div>
      ${busy ? '' : `<div class="tips">${tips.map(t => `<button data-a="ask" data-q="${t}">${t}</button>`).join('')}</div>`}${L.length && !busy ? '<button class="link" data-a="forget">מחיקת השיחה</button>' : ''}</main>
      <form id="chatform"><div><label class="sr" for="say">הודעה למאמן</label><textarea id="say" rows="1" maxlength="600" placeholder="כתבו למאמן"></textarea>${busy ? '<button type="button" class="btn alt" data-a="halt">עצירה</button>' : '<button class="btn">שליחה</button>'}</div></form>`;
  }
  function chatEnd() { scrollTo(0, document.documentElement.scrollHeight); }
  async function say(q) {
    if (busy) return; const put = (t, me) => { S.chat = [...(S.chat || []), { t, me }].slice(-30); save(); };
    put(q, 1);
    if (DANGER.test(q)) { put('כאב בחזה, עילפון או קוצר נשימה שלא עובר במנוחה: עוצרים מיד ומתקשרים ל-101. לא ממשיכים להתאמן עד שרופא מאשר.'); return render(); }
    if (!AI) { put(local(q)); return render(); }
    const job = busy = new AbortController(); partial = ''; render(); let out;
    try {
      const H = S.chat.slice(-9); while (H.length && !H[0].me) H.shift();
      const msgs = []; H.forEach(m => { const role = m.me ? 'user' : 'assistant', l = msgs.at(-1); if (l && l.role === role) l.content += '\n' + m.t; else msgs.push({ role, content: m.t }); });
      msgs[0].content = `${brief()}\n\nההודעה של הרץ:\n${msgs[0].content}`;
      out = (await AI(msgs, { cache: false, signal: job.signal, onText: x => { partial = x.text; const el = $('#typing'); if (el) { el.textContent = partial; chatEnd(); } } })).text.trim();
    } catch (e) { out = job.signal.aborted ? partial : e && e.code === 'rate_limited' ? 'יש הרבה שאלות כרגע. נסו שוב בעוד כמה דקות.' : local(q); }
    busy = null; partial = ''; if (!S.profile) return; if (out) put(out); if (view === 'chat' && !timer && !onb) render();
  }

  /* ---------- טיימר ---------- */
  let audio = null, lock = null;
  function beep(f, n = 1) { try { for (let i = 0; i < n; i++) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .22; o.frequency.value = f; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .18); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .2); } } catch (e) { /* אין צליל */ } }
  async function wake() { if (N) { N.awake(true); return; } try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; } }
  /* ---------- GPS ---------- */
  const R = Math.PI / 180, metres = (a, b) => { const x = (b.lon - a.lon) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.hypot(x, y) * 6371000; };
  function gpsOn() {
    const g = timer.gps = { state: 'wait', km: 0, last: null, win: [] };
    if (N) { N.gpsStart(q => { if (!timer || timer.gps !== g) return; tick(); if (timer && timer.gps === g) fix(g, q); }, () => { if (timer && timer.gps === g) { g.state = 'denied'; live(); } }).then(id => { if (timer && timer.gps === g) g.nid = id; else N.gpsStop(id); }, () => { g.state = 'off'; live(); }); return; }
    if (!navigator.geolocation) { g.state = 'off'; return; }
    g.id = navigator.geolocation.watchPosition(q => { if (timer && timer.gps === g) fix(g, { lat: q.coords.latitude, lon: q.coords.longitude, acc: q.coords.accuracy, t: q.timestamp }); }, e => { if (timer && timer.gps === g && (e.code === 1 || g.state === 'wait')) { g.state = e.code === 1 ? 'denied' : 'wait'; live(); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function fix(g, q) {
    if (q.acc > 30) return; g.state = 'on'; if (!timer.on) { g.last = g.avg = null; g.win = []; return; }
    // החלקה: ממוצע נע של המיקום, כדי שרעד של ה-GPS לא ייספר כריצה
    const v = g.avg; if (v && q.t - v.t < 10000) { q.lat = v.lat + (q.lat - v.lat) * 0.35; q.lon = v.lon + (q.lon - v.lon) * 0.35; } g.avg = q;
    if (!g.last) { g.last = q; return live(); }
    const d = metres(g.last, q), dt = (q.t - g.last.t) / 1000; if (dt <= 0) return;
    if (d / dt > 8.5) { if (dt > 10) g.last = q; return; } // קפיצה של ה-GPS, לא ריצה
    if (d < Math.max(6, q.acc * 0.5)) { if (dt > 12) g.last = q; return; } // רעד בעמידה
    g.km += d / 1000; timer.km[timer.i] = (timer.km[timer.i] || 0) + d / 1000; g.last = q; g.win.push({ d, t: q.t, dt }); g.win = g.win.filter(x => q.t - x.t < 25000); live();
  }
  const nowPace = g => { const w = g.win, d = w.reduce((a, x) => a + x.d, 0), t = w.reduce((a, x) => a + x.dt, 0); return d > 25 && Date.now() - w.at(-1).t < 12000 ? t / d * 1000 : null; };
  function liveHtml() {
    const g = timer.gps; if (!g) return ''; if (g.state !== 'on') return `<p class="gps">${{ wait: 'מחפש GPS', off: 'אין GPS במכשיר. הטיימר עובד רגיל.', denied: 'אין אישור למיקום. הטיימר עובד, בלי מרחק.' }[g.state]}</p>`;
    const v = nowPace(g); return `<dl><div><dt>ק"מ</dt><dd>${T2(g.km)}</dd></div><div><dt>הקצב עכשיו</dt><dd class="ltr num">${v && v < 1200 ? E.fmt(v) : '-:--'}</dd></div></dl>`;
  }
  function live() { const el = player.querySelector('.live'); if (el) el.innerHTML = liveHtml(); }

  function play(free, own) {
    const p = S.profile, s = own || (free ? { title: 'ריצה חופשית', steps: [{ kind: 'easy', label: 'ריצה חופשית', watch: true, free: true }] } : S.needTest ? { title: 'מבחן פתיחה', isTest: true, steps: [{ kind: 'easy', label: 'ריצה קלה לחימום', sec: 480 }, { kind: 'drill', label: 'ברכיים גבוהות', sec: 30, move: 'knees' }, { kind: 'rest', label: 'הליכה ונשימה', sec: 90 }] } : plan.sessions.find(x => x.date === now()));
    if (!s) return;
    const steps = s.steps.slice(); if (s.isTest) steps.push({ kind: 'work', label: `${p.dist} מטר, צאו`, watch: true, pace: S.needTest || p.level === 'zero' ? null : p.goal / p.dist * 1000 });
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { audio = null; }
    if (N) N.allow(); wake(); timer = { steps, i: 0, t0: Date.now(), acc: 0, on: true, beep: 0, test: s.isTest, free: !!free, title: s.title, type: s.type, day: now(), km: [], secs: [], easy: ['easy', 'long'].includes(s.type) && Array.isArray(s.pace) ? s.pace[0] : null, range: s.type === 'intervals' ? s.pace : s.range || null, own: s.type === 'custom' ? s : null, extra: !!own };
    if (s.type !== 'strength') gpsOn(); player.hidden = false; document.body.style.overflow = 'hidden'; paint(); timer.id = setInterval(tick, 200);
  }
  // סיכום הריצה מהטיימר. נשמרים רק סכומים, לא המסלול
  function record() {
    const c = timer.steps[timer.i]; if (c) timer.secs[timer.i] = (timer.secs[timer.i] || 0) + (c.watch ? spent() : Math.min(spent(), c.sec));
    const sec = Math.round(timer.secs.reduce((a, x) => a + (x || 0), 0)), g = timer.gps, km = g && g.km >= 0.1 ? Math.round(g.km * 1000) / 1000 : null, a = km ? E.analyse(timer.steps, timer.km, timer.secs) : null;
    return { date: timer.day, title: timer.title, sec, km, free: timer.free, extra: timer.extra, own: timer.own, easy: timer.easy, ...(km && timer.range ? { reps: timer.steps.map((x, i) => x.kind === 'work' && x.sec >= 40 && timer.secs[i] >= x.sec * 0.9 && timer.km[i] > 0.1 ? Math.round(timer.secs[i] / timer.km[i]) : 0).filter(x => x > 120 && x < 900), range: timer.range } : {}), ...(a && !timer.own ? { hit: Math.round(a.hit * 1000) / 1000, work: a.pace, want: a.target } : {}) };
  }
  function keepRun(r) { if (r.sec < 60) return; S.runs = [...(S.runs || []), { date: r.date, title: r.title, sec: r.sec, km: r.km, ...(r.reps && r.reps.length ? { reps: r.reps, range: r.range } : {}) }].slice(-200); save(); }
  const spent = () => timer.acc + (timer.on ? (Date.now() - timer.t0) / 1000 : 0);
  function goTo(i, carry) { const was = timer.steps[timer.i]; timer.secs[timer.i] = (timer.secs[timer.i] || 0) + (was.watch ? spent() : Math.min(spent(), was.sec)); timer.i = Math.max(0, i); timer.acc = carry || 0; timer.t0 = Date.now(); timer.beep = 0; if (timer.i >= timer.steps.length) return finish(); paint(); }
  function tick() {
    if (!timer || !timer.on) return; let c = timer.steps[timer.i], moved = false;
    // הטלפון יכול להירדם: מדלגים על כל השלבים שעברו בינתיים
    while (!c.watch && spent() >= c.sec) { const extra = spent() - c.sec; timer.secs[timer.i] = (timer.secs[timer.i] || 0) + c.sec; timer.i++; timer.acc = extra; timer.t0 = Date.now(); timer.beep = 0; moved = true; c = timer.steps[timer.i]; if (!c) return finish(); if (c.watch) { timer.acc = 0; timer.on = false; break; } }
    if (moved) { beep(c.kind === 'work' ? 1200 : 600, c.kind === 'work' ? 2 : 1); if (N) N.buzz(c.kind === 'work'); else if (navigator.vibrate) navigator.vibrate(c.kind === 'work' ? [200, 100, 200] : 200); return paint(); }
    const left = c.watch ? null : Math.ceil(c.sec - spent()); if (left !== null && left <= 3 && left > 0 && timer.beep !== left) { timer.beep = left; beep(880); }
    const k = player.querySelector('.clock'); if (k) k.textContent = E.fmt(c.watch ? Math.floor(spent()) : left);
  }
  function paint() {
    const c = timer.steps[timer.i], n = timer.steps[timer.i + 1], ready = c.watch && !timer.on && !timer.acc && !c.free; player.className = c.kind === 'work' ? 'work' : '';
    const tag = c.free ? '' : c.watch ? (timer.test && c.pace ? 'טסט' : 'מבחן') : c.move ? 'תרגיל' : { work: c.pace || c.feel !== E.RULES.feel.easy ? 'קטע מהיר' : 'ריצה', rest: 'מנוחה', easy: 'ריצה קלה', drill: 'תרגיל' }[c.kind];
    player.innerHTML = `<div class="bar2"><button class="round" data-a="quit" aria-label="יציאה מהאימון">${I('close')}</button>${c.free ? '' : `<span class="chip num"><i class="dot"></i>${tag}</span>`}</div>${laps(timer.steps, timer.i)}
      <div class="mid">${c.move ? FIG(c.move) : ''}<div class="count"><h1 aria-live="polite">${c.label.split(/,? (?=\d+ מתוך)/)[0]}</h1><span class="num">${(c.label.match(/\d+ מתוך \d+/) || [c.free ? '' : `שלב ${timer.i + 1} מתוך ${timer.steps.length}`])[0]}</span></div><div class="frame"><div class="clock num">${E.fmt(c.watch ? Math.floor(spent()) : Math.ceil(c.sec - spent()))}</div>${c.watch ? 'הזמן שלכם' : 'זמן שנותר'}</div><div class="live">${liveHtml()}</div>${c.pace || c.feel ? `<div class="pair">${c.pace ? `<div class="pace ${Array.isArray(c.pace) ? 'range' : ''}"><small>קצב יעד</small><span>${pace(c.pace)}</span></div>` : ''}${c.feel ? `<div class="feel"><small>${I('air', 18)}מאמץ</small><b>${c.feel}</b></div>` : ''}</div>` : ''}</div>
      <div class="foot2">${n ? `<div class="then"><span>הבא: ${n.label}</span>${n.watch ? '' : `<span class="ltr num">${E.fmt(n.sec)}</span>`}</div>` : ''}<div class="go">${c.watch ? `<button class="btn white" data-a="${ready ? 'pause' : 'stop'}">${I(ready ? 'play' : 'stop', 26)}${ready ? 'זינוק' : 'סיום'}</button><button class="btn ghost" data-a="${ready ? 'quit' : 'pause'}">${ready ? 'ביטול' : timer.on ? 'עצירה' : 'המשך'}</button>` : `<button class="btn white" data-a="pause">${I(timer.on ? 'pause' : 'play', 26)}${timer.on ? 'עצירה' : 'המשך'}</button><button class="btn ghost" data-a="skip">${I('skip', 22)}דילוג</button>`}</div></div>`;
  }
  function stopTimer() { clearInterval(timer.id); if (N) { if (timer.gps && timer.gps.nid) N.gpsStop(timer.gps.nid); N.awake(false); N.cues([]); } if (timer.gps && timer.gps.id != null) navigator.geolocation.clearWatch(timer.gps.id); timer = null; player.hidden = true; document.body.style.overflow = ''; if (lock) lock.release().catch(() => {}); lock = null; }
  function finish() { const r = record(); stopTimer(); beep(1200, 3); keepRun(r); lastRun = r; render(); runSummary(r); }

  /* ---------- אירועים ---------- */
  const A = {
    start() { onb = { step: 1, days: [0, 2, 4], minutes: 30 }; onboarding(); },
    back() { if (onb.step === 1) { onb = null; render(); } else { const path = steps(onb); onb.step = path[path.indexOf(onb.step) - 1]; onboarding(); } },
    go(b) { view = b.dataset.v; render(); scrollTo(0, 0); }, open(b) { openDay(b.dataset.d); }, close() { sheet.close(); },
    play() { if (sheet.open) sheet.close(); play(); }, free() { sheet.close(); play(true); }, run: runSheet, done: askFeel, newgoal: askGoal,
    softgoal(b) { const p = S.profile; p.dream = Math.min(p.dream || p.goal, p.goal); p.goal = +b.dataset.g; save(); if (sheet.open) sheet.close(); render(); scrollTo(0, 0); },
    dream() { const p = S.profile; p.goal = p.dream; delete p.dream; save(); render(); scrollTo(0, 0); },
    count() { open(`<h2>איך היה האימון?</h2>${feelBtns}`); }, enter() { askResult(); }, ics,
    feel(b) { const d = lastRun ? lastRun.date : now(), s = plan.sessions.find(x => x.date === d); if (s && !s.done) S.log[d] = { type: s.type, at: Date.now(), feel: b.dataset.f, carried: s.carried || null, snap: snap(s), ...(lastRun && lastRun.own ? { type: 'custom', snap: snap(lastRun.own), recover: lastRun.own.recover } : s.type === 'custom' ? { recover: s.recover } : {}), ...(lastRun ? { run: { sec: lastRun.sec, km: lastRun.km, ...(lastRun.free || !lastRun.hit ? {} : { hit: lastRun.hit }) } } : {}) }; lastRun = null; save(); render(); open(`<h2>נשמר</h2><p>${{ ok: 'ממשיכים לפי התוכנית.', easy: 'האימונים הבאים יהיו קצת יותר עמוסים.', hard: 'הורדנו מעט עומס מהאימונים הבאים.' }[b.dataset.f]}</p>${closeBtn}`); },
    async notify() { const p = S.profile; if (p.notify) delete p.notify; else if (await N.allow()) p.notify = true; else return open(`<h2>אין אישור להתראות</h2><p>פותחים את ההגדרות של האייפון, בוחרים barorun, ומאשרים התראות.</p>${closeBtn}`); save(); rebuild(); },
    mine() { if (sheet.open) sheet.close(); view = 'mine'; render(); scrollTo(0, 0); },
    playown(b) { const w = ownOf(b.dataset.id); if (plan && plan.painPaused) return runSheet(); if (sheet.open) sheet.close(); play(false, E.custom(w, S)); },
    newown(b) { const t = TEMPLATES[b.dataset.t]; draft = { id: `w${Date.now()}`, name: '', warm: { v: 2, unit: 'km' }, cool: { v: 1, unit: 'km' }, rounds: 1, roundRest: 's180', parts: [part()], ...(t ? JSON.parse(JSON.stringify(t)) : {}) }; view = 'build'; render(); scrollTo(0, 0); },
    editown(b) { draft = JSON.parse(JSON.stringify(ownOf(b.dataset.id))); if (sheet.open) sheet.close(); view = 'build'; render(); scrollTo(0, 0); },
    addpart() { draft.parts.push(part(draft.parts.at(-1))); rebuild(); }, cutpart(b) { draft.parts.splice(+b.dataset.i, 1); rebuild(); },
    uppart(b) { const i = +b.dataset.i; [draft.parts[i - 1], draft.parts[i]] = [draft.parts[i], draft.parts[i - 1]]; rebuild(); },
    ownsheet(b) { ownSheet(ownOf(b.dataset.id)); },
    delown(b) { const w = ownOf(b.dataset.id); open(`<h2>למחוק את האימון?</h2><p>${w.name}</p><div class="two"><button class="btn" data-a="delown2" data-id="${w.id}">מחיקה</button><button class="btn alt" data-a="close">ביטול</button></div>`); },
    delown2(b) { const id = b.dataset.id; S.custom = S.custom.filter(w => w.id !== id); Object.keys(S.sched || {}).forEach(d => { if (S.sched[d] === id) delete S.sched[d]; }); save(); sheet.close(); render(); },
    unsched(b) { delete S.sched[b.dataset.d]; save(); sheet.close(); render(); },
    ask(b) { if (sheet.open) sheet.close(); view = 'chat'; render(); say(b.dataset.q); }, forget() { S.chat = []; save(); render(); }, halt() { if (busy) busy.abort(); },
    pain() { open(`<h2>מה מרגישים?</h2><div class="note"><b>כאב בחזה, עילפון, או קוצר נשימה שלא עובר במנוחה?</b>עוצרים מיד ומתקשרים ל-101.</div><button class="btn alt" data-a="hurt" data-l="light">שריר תפוס או כאב קל</button><button class="btn alt" data-a="hurt" data-l="serious">כאב חד, בעצם, מחמיר או צליעה</button><button class="link" data-a="close">ביטול</button>`); },
    hurt(b) { S.pain = { date: now(), level: b.dataset.l }; save(); view = 'today'; render(); open(b.dataset.l === 'light' ? `<h2>שלושה ימים בלי ריצה</h2><p>אחר כך שבוע קל, בלי אינטרוולים. אם הכאב נשאר או מחמיר, פונים לרופא.</p>${closeBtn}` : `<h2>עוצרים את התוכנית</h2><p>כאב כזה צריך בדיקה של רופא לפני שממשיכים לרוץ. התוכנית תחכה לכם.</p>${closeBtn}`); },
    resume() { S.pain = { ...S.pain, level: 'serious', resumed: now() }; save(); render(); },
    tozero() { S.profile.level = 'zero'; S.profile.start = now(); delete S.needTest; save(); render(); },
    edit() { const p = S.profile, l = E.latest(S), fresh = l && E.diff(l.date, now()) <= E.RULES.freshDays; onb = { step: 1, edit: true, now: { ...(p.now || {}) }, dist: p.dist, sex: p.sex, cat: p.cat, goal: p.goal, testDate: p.testDate > E.add(now(), 2) ? p.testDate : '', days: p.days.slice(), minutes: p.minutes, hills: p.hills, health: true, have: p.level === 'zero' ? 'zero' : fresh ? 'yes' : 'no', rdist: l ? l.dist : p.dist, rsec: l && l.sec, rdate: l && l.date }; onboarding(); },
    undo() { open(`<h2>למחוק את התוצאה האחרונה?</h2><p>הקצבים יחזרו לתוצאה שלפניה.</p><div class="two"><button class="btn" data-a="undo2">מחיקה</button><button class="btn alt" data-a="close">ביטול</button></div>`); }, undo2() { S.results.pop(); save(); sheet.close(); render(); },
    reset() { open(`<h2>למחוק הכול?</h2><p>התוכנית, האימונים והתוצאות יימחקו ואי אפשר לשחזר.</p><div class="two"><button class="btn" data-a="wipe">מחיקה</button><button class="btn alt" data-a="close">ביטול</button></div>`); }, wipe() { S = {}; save(); if (N) N.remind([]); sheet.close(); view = 'today'; render(); scrollTo(0, 0); },
    pause() { if (timer.on) { timer.acc = spent(); timer.on = false; } else { timer.t0 = Date.now(); timer.on = true; if (timer.steps[timer.i].watch) beep(1200, 2); } paint(); }, skip() { const n = timer.steps[timer.i + 1]; if (n && n.watch) { timer.on = false; } goTo(timer.i + 1); }, prev() { timer.on = true; goTo(timer.i - 1); },
    stop() { if (timer.free) return finish(); const s = Math.round(spent()), r = record(); stopTimer(); keepRun({ ...r, title: r.title || 'טסט' }); askResult(s); },
    quit() {
      const total = timer.secs.reduce((a, x) => a + (x || 0), 0) + spent(); if (total < 60) return stopTimer();
      if (timer.on) A.pause(); open(`<h2>לסיים את הריצה?</h2><button class="btn" data-a="unpause">להמשיך לרוץ</button><button class="btn alt" data-a="save">לסיים ולשמור</button><button class="link" data-a="drop">לצאת בלי לשמור</button>`);
    },
    unpause() { sheet.close(); if (timer && !timer.on) A.pause(); },
    save() { if (timer.test) { const r = record(); stopTimer(); keepRun(r); sheet.close(); render(); } else finish(); }, drop() { stopTimer(); sheet.close(); }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) A[b.dataset.a](b); });
  document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'onb') onbSubmit(e.target); if (e.target.id === 'ownform') saveOwn(); if (e.target.id === 'schedform') setDay(e.target); if (e.target.id === 'chatform') { const i = $('#say'), q = i.value.trim(); if (q) say(q); } if (e.target.id === 'goalform') saveGoal(e.target); if (e.target.id === 'resform') { saveResult(e.target); } });
  document.addEventListener('input', e => { sum6(); sum5(); if (e.target.dataset.k) editPart(e.target); });
  document.addEventListener('change', e => {
    const n = e.target.name, x = e.target.value;
    if (e.target.dataset.k) return editPart(e.target);
    if ((n === 'hour' && /^\d\d:\d\d$/.test(x)) || n === 'remind') { S.profile[n] = x; save(); const y = scrollY; render(); scrollTo(0, y); return; }
    if (n === 'runs') { $('#q-vol').hidden = x === '0'; $('#q-easy').hidden = +x < 2; }
    if (n === 'fast') $('#q-fast').hidden = x === '0';
    if (n === 'kind') { $('#q-reps').hidden = x !== 'reps'; $('#q-mins').hidden = x === 'reps'; }
    sum6(); sum5();
    if (e.target.name === 'have') $('#res').hidden = e.target.value !== 'yes'; if (e.target.name === 'tg') { const v = +e.target.value; $('#g-m').value = Math.floor(v / 60); $('#g-s').value = v % 60; } });
  let day = now(); // במסך נעול: התראה בכל מעבר שלב, כי הצליל של האפליקציה לא מתנגן ברקע
  function cueList() {
    if (!timer || !timer.on) return []; const L = []; let t = Date.now() - spent() * 1000;
    for (let i = timer.i; i < timer.steps.length; i++) { const c = timer.steps[i], n = timer.steps[i + 1]; if (c.watch) break; t += c.sec * 1000; L.push(n ? { at: t, title: n.label, body: n.watch ? 'פותחים את האפליקציה ולוחצים זינוק' : E.fmt(n.sec) } : { at: t, title: 'סיימתם', body: 'האימון הסתיים' }); }
    return L;
  }
  document.addEventListener('visibilitychange', () => { if (N && timer) N.cues(document.hidden ? cueList() : []); if (document.hidden) return; tick(); if (timer && !lock) wake(); if (day !== now() && !timer && !onb && !sheet.open) { day = now(); render(); } });
  render();
})();
