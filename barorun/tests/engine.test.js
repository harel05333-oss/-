const test = require('node:test'), assert = require('node:assert');
const { BR_ENGINE: E } = require('../engine.js'), { BR_DATA: D } = require('../data.js');
const T = '2027-01-03';
const mk = (o = {}, sec = 900) => ({ profile: { sex: 'm', dist: 3000, goal: 840, cat: 'combat', level: 'normal', start: T, testDate: E.add(T, 84), days: [0, 2, 4], minutes: 30, ...o }, results: sec ? [{ date: T, dist: 3000, sec }] : [], log: {}, pain: null });
const log = (st, s, feel = 'ok') => { st.log[s.date] = { type: s.type, feel, carried: s.carried, snap: { type: s.type, title: s.title, steps: s.steps, main: s.main, minutes: s.minutes } }; };

test('every profile combination builds a valid plan', () => {
  for (const len of [3, 7, 10, 14, 40, 84, 182]) for (const minutes of [20, 30, 45]) for (const days of [[0, 3], [0, 2, 4], [0, 1, 3, 5], [0, 1, 2, 4, 6]]) for (const level of ['normal', 'zero']) for (let sd = 0; sd < 7; sd++) {
    const start = E.add(T, sd), st = mk({ start, testDate: E.add(start, len), minutes, days, level }, level === 'zero' ? null : 900);
    const p = E.build(st, start);
    assert.equal(p.sessions.at(-1).type, 'official');
    assert.equal(new Set(p.sessions.map(s => s.date)).size, p.sessions.length);
    for (const s of p.sessions) {
      assert.ok(s.title && s.main && s.steps.length, s.type);
      assert.ok(s.steps.every(x => x.sec > 0 && Number.isFinite(x.sec)));
      if (!s.isTest && s.type !== 'long' && !(s.type === 'zero' && minutes === 20)) assert.ok(s.minutes <= minutes * 1.25 + 4, `${s.type} ${s.minutes}/${minutes}`);
    }
    assert.ok(p.sessions.filter(s => s.date === E.add(st.profile.testDate, -1)).every(s => s.type === 'sharpen'));
  }
});
test('tests come the week after a light week, never inside it', () => {
  const wk = (p, f) => [...new Set(p.sessions.filter(f).map(s => s.week))];
  let p = E.build(mk(), T);
  assert.deepEqual(wk(p, s => s.deload), [4, 7]); assert.deepEqual(wk(p, s => s.type === 'test'), [5]);
  p = E.build(mk({}, 1200), T);
  assert.deepEqual(wk(p, s => s.deload), [3, 6, 9]); assert.deepEqual(wk(p, s => s.type === 'test'), [7]);
});
test('hard feedback lowers load, easy raises it', () => {
  const run = f => { const st = mk(); for (const s of E.build(st, T).sessions.slice(0, 4)) log(st, s, f); return E.build(st, E.add(T, 8)).sessions.find(s => s.week === 3).load; };
  assert.ok(run('hard') < run('ok') && run('ok') < run('easy'));
});
test('one missed workout: nothing moves and load is unchanged', () => {
  const a = mk(), day = E.add(T, 9), full = E.build(a, T).sessions;
  full.filter(s => s.date < day).slice(1).forEach(s => log(a, s));
  const p = E.build(a, day), b = mk(); full.filter(s => s.date < day).forEach(s => log(b, s));
  const q = E.build(b, day);
  assert.equal(p.held, false); assert.equal(p.cut, 1);
  assert.deepEqual(p.sessions.filter(s => s.date >= day).map(s => [s.date, s.type, s.load]), q.sessions.filter(s => s.date >= day).map(s => [s.date, s.type, s.load]));
});
test('a whole missed week freezes the load, two weeks cut it', () => {
  const st = mk(); E.build(st, T).sessions.filter(s => s.week === 1).forEach(s => log(st, s));
  const load = (day, wk) => E.build(st, day).sessions.find(s => s.week === wk && !s.missed && s.date >= day).load, planned2 = load(E.add(T, 7), 2);
  assert.ok(Math.abs(load(E.add(T, 14), 3) - planned2) < 1e-9); assert.ok(E.build(st, E.add(T, 14)).held);
  assert.equal(E.build(st, E.add(T, 25)).cut, 0.75);
});
test('base then build then peak, scaled to the time available', () => {
  const P = (...a) => { const { prep, base, build, peak } = E.periods(...a); return [prep, base, build, peak]; };
  assert.deepEqual(P(70, 4, 'ready'), [0, 0, 8, 2]); assert.deepEqual(P(70), [0, 3, 5, 2]); assert.deepEqual(P(28), [0, 1, 2, 1]); assert.deepEqual(P(126), [4, 4, 8, 2]);
  for (let d = 28; d <= 182; d++) for (const k of ['ready', 'normal', 'slow']) { const x = E.periods(d, k === 'slow' ? 3 : 4, k), t = d - 7 * (x.prep + x.base + x.build); assert.ok(t >= 7 && t <= 14, `${d} ${t}`); assert.ok(x.build <= 8 && x.build >= Math.min(x.base, 8)); }
  for (const len of [28, 56, 84, 154]) for (const hills of [true, false]) {
    const p = E.build(mk({ testDate: E.add(T, len), hills }), T).sessions, base = p.filter(s => s.phase === 'base');
    assert.ok(base.length && !p.some(s => ['prep', 'base'].includes(s.phase) && ['intervals', 'tempo'].includes(s.type))); assert.equal(base.some(s => s.type === 'hills'), hills);
    assert.ok(!p.some(s => s.phase !== 'base' && ['hills', 'fartlek'].includes(s.type)));
    assert.ok(p.some(s => s.type === 'intervals'));
  }
});
test('hard days never touch', () => {
  for (let a = 1; a < 128; a++) { const days = [0, 1, 2, 3, 4, 5, 6].filter(i => a >> i & 1); if (days.length < 2 || days.length > 5) continue;
    for (let sd = 0; sd < 7; sd++) { const start = E.add(T, sd), p = E.build(mk({ days, start, testDate: E.add(start, 84) }), start).sessions.filter(s => ['intervals', 'tempo', 'hills', 'fartlek', 'progress', 'test', 'official'].includes(s.type));
      p.forEach((s, i) => { if (i) assert.ok(E.diff(p[i - 1].date, s.date) > 1, `${days} ${p[i - 1].type} ${s.type} ${s.date}`); }); } }
});
test('day before the test: sharpening for frequent runners, rest for others', () => {
  const at = o => { const st = mk(o); return [1, 2].map(n => (E.build(st, T).sessions.find(s => s.date === E.add(st.profile.testDate, -n)) || {}).type); };
  assert.deepEqual(at({ days: [0, 1, 3, 5, 6] }), ['sharpen', undefined]); assert.equal(at({ days: [0, 2, 6] })[0], undefined);
});
test('pain pauses and returns easy', () => {
  const st = mk(); st.pain = { date: T, level: 'light' };
  const p = E.build(st, T);
  assert.ok(p.sessions[0].paused && p.sessions[1].paused); assert.equal(p.sessions[2].type, 'easy');
  st.pain = { date: T, level: 'serious' };
  assert.ok(E.build(st, T).sessions.every(s => s.paused));
});
test('improvement rate becomes personal after a second result', () => {
  const st = mk(); assert.equal(E.realism(st, T).personal, false);
  st.results = [{ date: E.add(T, -28), dist: 3000, sec: 930 }, { date: T, dist: 3000, sec: 900 }];
  assert.ok(Math.abs(E.personalRate(st) - 30 / 930 * 100 / 4) < 1e-9); assert.equal(E.realism(st, T).personal, true);
});
test('realism', () => {
  assert.equal(E.realism(mk(), T).state, 'ok');
  assert.equal(E.realism(mk({ goal: 660, testDate: E.add(T, 14) }), T).state, 'no');
  assert.equal(E.realism(mk({ level: 'zero', testDate: E.add(T, 28) }, null), T).state, 'no');
});
test('converted targets in data match the engine', () => {
  const c = D.CATEGORIES.find(x => x.id === 'combat').targets;
  for (const s of ['m', 'f']) assert.ok(Math.abs(E.convert(c[s][3000][0].sec, 3000, 2000) - c[s][2000][0].sec) < 5);
  const e = D.CATEGORIES.find(x => x.id === 'elite').targets.m;
  assert.ok(Math.abs(E.convert(e[2000][0].sec, 2000, 3000) - e[3000][0].sec) < 5);
});

test('beginner path: easy only, spaced runs, two up one light, test when ready', () => {
  for (const [dist, wk] of [[2000, 13], [3000, 16]]) {
    const st = mk({ level: 'zero', dist, days: [0, 1, 2, 4, 5], testDate: E.add(T, 140) }, null), p = E.build(st, T).sessions, runs = p.filter(s => s.type === 'zero');
    runs.forEach((s, i) => { if (i) assert.ok(E.diff(runs[i - 1].date, s.date) > 1); assert.ok(s.steps.every(x => !x.pace)); });
    const st1 = n => runs.find(s => s.week === n).zeroStage;
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(st1), [0, 1, 0, 2, 3, 2]);
    assert.equal(p.find(s => s.type === 'test').week, wk); assert.equal(E.RULES.zeroWeeks[dist], wk);
  }
  const hard = mk({ level: 'zero', testDate: E.add(T, 140) }, null); E.build(hard, T).sessions.filter(s => s.week === 1).forEach(s => log(hard, s, 'hard'));
  assert.equal(E.build(hard, E.add(T, 7)).sessions.find(s => s.week === 2).zeroStage, 0);
  const good = mk({ level: 'zero', testDate: E.add(T, 140) }, null); E.build(good, T).sessions.filter(s => s.week === 1).slice(1).forEach(s => log(good, s));
  assert.equal(E.build(good, E.add(T, 7)).sessions.find(s => s.week === 2).zeroStage, 1);
});

test('intervals: one more rep each load week, across blocks, light week drops four', () => {
  const st = mk({ minutes: 45, testDate: E.add(T, 126) }, 720), iv = E.build(st, T).sessions.filter(s => s.type === 'intervals' && s.phase === 'build');
  assert.equal(iv.map(s => s.reps).slice(0, 5).join(), '8,9,5,10,11'); assert.ok(iv.slice(0, 4).every(s => s.rest === 2));
  for (const minutes of [20, 30, 45]) for (const sec of [660, 810, 1000]) { const up = E.build(mk({ minutes, testDate: E.add(T, 126) }, sec), T).sessions.filter(s => s.type === 'intervals' && s.phase === 'build' && !s.deload);
    up.forEach((s, i) => { if (!i) return; const p = up[i - 1], a = s.reps - p.reps, b = p.rest - s.rest; assert.ok((a === 1 && b === 0) || (a === 0 && b === 0.5) || (a === 0 && b === 0), `${minutes}/${sec} ${p.main} > ${s.main}`); }); }
});
test('weekly hard km: example week and share limit', () => {
  const st = mk({}, 720), z = E.zones(st), e = (z.easy[0] + z.easy[1]) / 2, run = km => ({ kind: 'easy', sec: km * e }), reps = Array.from({ length: 10 }, () => ({ kind: 'work', pace: z.race, sec: z.race * 0.4 }));
  const v = E.weekVolume([{ steps: [run(8)] }, { steps: [run(2), ...reps, run(2)] }, { steps: [run(12)] }], st);
  assert.ok(Math.abs(v.km - 28) < 1e-6 && Math.abs(v.hard - 4) < 1e-6);
  for (const days of [[0, 2, 4], [0, 2, 4, 5], [0, 1, 3, 5, 6]]) for (const minutes of [30, 45]) { const s2 = mk({ days, minutes, testDate: E.add(T, 112) }, 810), by = {};
    E.build(s2, T).sessions.forEach(s => (by[s.week] = by[s.week] || []).push(s));
    Object.values(by).filter(w => !w.some(s => s.isTest)).forEach(w => { const x = E.weekVolume(w, s2); assert.ok(x.hard / x.km < 0.36, `${days}/${minutes} w${w[0].week} ${(x.hard / x.km).toFixed(2)}`); }); }
});
test('monthly block: three weeks up, light week back to where the block started', () => {
  const L = E.build(mk({ minutes: 45, testDate: E.add(T, 126) }), T).sessions.filter(s => s.type === 'long' && s.week <= 8), km = L.map(s => s.km), d = km.slice(1).map((x, i) => x - km[i]);
  assert.deepEqual([d[0], d[1], d[2]], [1, 1, -3]); assert.equal(km[4], km[2] + 1); assert.equal(km[3], km[0] - 1);
  for (const m of [20, 30, 45]) E.build(mk({ minutes: m, testDate: E.add(T, 182) }), T).sessions.filter(s => s.type === 'long').forEach((s, i, a) => { if (i) assert.ok(s.km - Math.max(...a.slice(0, i).map(x => x.km)) <= 1); if (s.deload) assert.ok(s.km < a[i - 1].km && s.load < a[i - 1].load, `light week ${s.week}`); assert.ok(s.minutes <= m * 1.5 + 1); });
});
test('periods: prep has one small quality run, transition is easy only', () => {
  const at = (st, ph) => [...new Set(E.build(st, T).sessions.filter(s => s.phase === ph).map(s => s.type))].sort();
  assert.deepEqual(at(mk({ testDate: E.add(T, 126) }), 'prep').filter(x => x !== 'test'), ['easy', 'long', 'progress']);
  const st = mk(); st.results = [{ date: E.add(T, -3), dist: 3000, sec: 900, kind: 'official' }];
  assert.deepEqual(at(st, 'transition').filter(x => x !== 'long'), ['easy']);
});

test('hills start short and grow inside the base period', () => {
  const h = E.build(mk({ hills: true, testDate: E.add(T, 112) }), T).sessions.filter(s => s.type === 'hills').map(s => s.steps.find(x => x.kind === 'work').sec);
  assert.deepEqual(h, [30, 45, 45, 60, 60, 45]);
});

const NOW = { runs: 3, long: 7, easy: 5, since: 'long', fast: 1, kind: 'reps', reps: 10, dist: 300, rest: 1.5, injury: 'none', other: 'none', weak: 'air' };
test('current state: 300x10 is 3 km hard, same as 200x15 and about 400x8', () => {
  const c = E.current(mk({ now: NOW })); assert.equal(c.sess, 3); assert.equal(c.hard, 3); assert.equal(c.km, 18);
  assert.deepEqual(E.equal(3).map(x => `${x.dist}x${x.reps}`), ['200x15', '300x10', '400x8']);
});
test('plan starts from the current state', () => {
  const get = (now, o = {}) => E.build(mk({ now: { ...NOW, ...now }, minutes: 45, testDate: E.add(T, 28), ...o }, 780), T).sessions, iv = s => s.filter(x => x.type === 'intervals')[0];
  assert.match(iv(get({ fast: 0, kind: null })).main, /^5 × 200/); assert.match(iv(get({})).main, /^10 × 300/);
  assert.match(iv(get({ dist: 200, reps: 15, rest: 1 })).main, /^15 × 200/); assert.match(iv(get({ dist: 400, reps: 8, rest: 2 })).main, /^8 × 400/);
  assert.equal(get({}).find(s => s.type === 'long').km, 7);
});
test('questionnaire answers: any mix builds a safe plan', () => {
  for (const runs of [0, 1, 3, 6]) for (const fast of [0, 1, 2]) for (const k of [{ kind: 'reps', dist: 200, reps: 5 }, { kind: 'reps', dist: 1000, reps: 6 }, { kind: 'tempo', mins: 20 }]) for (const injury of ['none', 'often']) for (const other of ['none', 'lots']) for (const weak of ['legs', 'finish']) for (const minutes of [20, 45]) for (const len of [14, 56, 112]) {
    if (fast > runs) continue;
    const now = { ...NOW, runs, long: runs ? 5 : 0, easy: runs > 1 ? 4 : 0, fast, ...k, injury, other, weak }, st = mk({ now, minutes, hills: true, days: [0, 2, 4, 5], testDate: E.add(T, len) }, 850), p = E.build(st, T).sessions, tag = JSON.stringify([runs, fast, k, injury, other, weak, minutes, len]);
    p.forEach(s => assert.ok(s.main && s.steps.length && s.steps.every(x => x.sec > 0 && Number.isFinite(x.sec)), tag));
    p.forEach(s => { if (!s.isTest && s.type !== 'long') assert.ok(s.minutes <= minutes * 1.35 + 3, `${tag} ${s.main} ${s.minutes}`); });
    const w1 = E.weekVolume(p.filter(s => s.week === 1), st); assert.ok(w1.hard <= Math.max(1, E.current(st).hard) + 1.3, `${tag} week 1 hard ${w1.hard}`);
    if (other === 'lots') assert.ok(!p.some(s => ['tempo', 'short'].includes(s.type)), tag);
    if (injury === 'often' && len > 40) assert.ok(p.some(s => s.week === 3 && s.deload), tag);
  }
});
test('200 then 300 then 400, one change a week', () => {
  const iv = E.build(mk({ now: { ...NOW, fast: 0 }, testDate: E.add(T, 112) }, 850), T).sessions.filter(s => s.type === 'intervals' && s.phase === 'build' && !s.deload);
  iv.forEach((s, i) => { if (!i) return; const p = iv[i - 1]; assert.ok(s.dist >= p.dist); assert.ok(s.reps * s.dist - p.reps * p.dist <= 401, `${p.main} > ${s.main}`); });
  assert.ok(iv[0].dist <= 300 && iv.at(-1).dist > iv[0].dist);
});
test('long run always has room to grow from the current one', () => {
  const km = E.build(mk({ now: { ...NOW, long: 6 }, testDate: E.add(T, 56) }), T).sessions.filter(s => s.type === 'long').map(s => s.km);
  assert.deepEqual(km.slice(0, 5), [6, 6.5, 5.5, 7, 7.5]);
});

test('זמן ריאלי ליעד: יעד קרוב מהיר יותר מיעד רחוק, ויעד גדול מתפרס על כמה מחזורים', () => {
  const w = g => E.realism(mk({ goal: g, testDate: E.add(T, 28) }, 970), T).needWeeks;
  assert.ok(w(940) < w(900) && w(900) < w(869)); assert.ok(w(869) >= 18 && w(869) <= 26, String(w(869)));
  const r = E.realism(mk({ goal: 869, testDate: E.add(T, 28) }, 970), T); assert.equal(r.state, 'no'); assert.ok(r.likely > 869 && r.likely < 970); assert.ok(r.at(4) > r.at(8) && r.at(8) > r.at(12));
});
test('מחשבון קצבים', () => {
  const a = E.paces(970, 3000), b = E.paces(869, 3000);
  assert.ok(Math.abs(a.reps.find(x => x.dist === 400).sec - 970 / 3000 * 400) < 0.01); assert.ok(Math.abs(a.times.find(x => x.dist === 3000).sec - 970) < 0.01);
  assert.ok(a.fast < a.race && a.race < a.tempo && a.tempo < a.easy[0] && a.easy[0] < a.long[0] && a.long[0] < a.rec[0]);
  assert.ok(b.race < a.race); assert.deepEqual(E.zones(mk({}, 970)).easy, a.easy);
});
test('ניתוח ריצת GPS ועדכון הקצבים', () => {
  const steps = [{ kind: 'easy', sec: 300 }, ...Array.from({ length: 4 }, () => ({ kind: 'work', pace: 300, sec: 120 }))], secs = [300, 120, 120, 120, 120];
  assert.ok(Math.abs(E.analyse(steps, [1, .4, .4, .4, .4], secs).hit - 1) < 1e-9); assert.ok(E.analyse(steps, [1, .43, .43, .43, .43], secs).hit < 0.97);
  assert.equal(E.analyse(steps, [1, .1, 0, 0, 0], secs), null);
  const run = (feel, hit) => { const s = mk({}, 970); s.results[0].date = E.add(T, -10); s.log[E.add(T, -1)] = { type: 'intervals', feel, run: { hit } }; return E.feedback(s).pace; };
  assert.ok(run('ok', 0.95) < 1); assert.equal(run('hard', 0.95), 1); assert.ok(run('ok', 1.08) > 1); assert.equal(run('ok', 1), 1);
});

test('חזרה מהפסקה ובניית בסיס מעלות עומס לאט', () => {
  const n = { runs: 3, long: 6, easy: 4, since: 'long', fast: 0, injury: 'none', other: 'none', weak: 'air' }, c = status => E.careful(mk({ now: { ...n, status } }));
  assert.equal(c('back'), true); assert.equal(c('base'), true); assert.equal(c('baror'), false); assert.equal(c('kashag'), false); assert.equal(c(undefined), false);
});

test('intensity: build above base, load weeks never drop, light weeks and taper do', () => {
  let n = 0;
  for (const [runs, long, easy, fast, reps, dist] of [[2, 4, 3, 0, 0, 0], [3, 6, 4, 0, 0, 0], [3, 6, 4, 1, 10, 300], [4, 9, 6, 1, 8, 400], [4, 10, 7, 2, 8, 400]]) for (const minutes of [20, 30, 45]) for (const len of [42, 56, 70, 75, 84, 112, 154]) for (const status of ['baror', 'back']) for (const weak of ['finish', 'legs', 'air']) for (const hills of [true, false]) for (const days of [[0, 2, 4], [0, 1, 3, 5]]) {
    const now = { ...NOW, runs, long, easy, fast, kind: fast ? 'reps' : null, reps, dist, status, weak }, st = mk({ now, minutes, hills, days, testDate: E.add(T, len) }, 960), by = {}, tag = JSON.stringify({ runs, fast, minutes, len, status, weak, hills, days });
    E.build(st, T).sessions.forEach(s => (by[s.week] = by[s.week] || []).push(s)); let base = 0, build = 0, prevLoad = 0; n++;
    Object.values(by).forEach(w => {
      const h = E.weekVolume(w, st).hard, test = w.some(s => s.type === 'test'), light = w.some(s => s.deload), ph = w[0].phase;
      assert.ok(!(test && light), tag); if (test) { assert.ok(by[w[0].week - 1].some(s => s.deload), tag); return; }
      if (light) { assert.ok(h < prevLoad || (ph === 'prep' && h <= prevLoad + 0.01), `${tag} light w${w[0].week} ${h} ${prevLoad}`); return; }
      if (ph === 'prep') prevLoad = Math.max(prevLoad, h);
      if (ph === 'base') { base = Math.max(base, h); prevLoad = h; }
      if (ph === 'build') { assert.ok(h > base - 0.01, `${tag} build w${w[0].week} ${h.toFixed(2)} base ${base.toFixed(2)}`); assert.ok(h >= build - 0.15, `${tag} w${w[0].week} ${h.toFixed(2)} < ${build.toFixed(2)}`); build = Math.max(build, h); prevLoad = h; }
      if (ph === 'peak' && !w.some(s => s.type === 'official')) assert.ok(h < build, `${tag} taper ${h} ${build}`);
    });
  }
  assert.ok(n > 2000);
});

test('recovery: enough hours between fast sessions on any training days', () => {
  for (let mask = 1; mask < 128; mask++) { const days = [0, 1, 2, 3, 4, 5, 6].filter(d => mask >> d & 1); if (days.length < 2 || days.length > 5) continue;
    for (const weak of ['finish', 'legs', 'air']) for (const len of [42, 70, 112]) for (const hills of [true, false]) for (const sd of [0, 3]) {
      const start = E.add(T, sd), hard = E.build(mk({ now: { ...NOW, runs: 4, weak }, days, hills, start, testDate: E.add(start, len) }, 850), start).sessions.filter(s => E.RULES.recover[s.type]);
      hard.forEach((s, i) => { if (i) assert.ok(E.diff(hard[i - 1].date, s.date) * 24 >= E.RULES.recover[hard[i - 1].type], `${days} ${weak} ${len} ${hard[i - 1].type}>${s.type} ${s.date}`); });
    } }
});

test('interval pacing: slow end first, fading reps are called out', () => {
  const s = E.build(mk({ now: NOW, testDate: E.add(T, 70) }, 850), T).sessions.find(x => x.type === 'intervals'), w = s.steps.filter(x => x.kind === 'work').map(x => x.pace);
  assert.ok(Math.abs(w[0] - s.pace[1]) < 1e-9 && Math.abs(w.at(-1) - s.pace[0]) < 1e-9); w.forEach((x, i) => { if (i) assert.ok(x <= w[i - 1]); });
  const k = (...a) => E.pacing(a, [220, 230]).kind;
  assert.deepEqual([k(220, 230, 240), k(230, 225, 220), k(225, 226, 224), k(205, 206, 207), k(250, 251, 250), k(222, 240, 224)], ['fade', 'negative', 'even', 'hot', 'slow', 'uneven']);
  assert.equal(E.pacing([220, 230], [220, 230]), null);
});

test('custom workout: 4x800 + 5x400 with warm-up, rests and cool-down', () => {
  const P = (reps, v, unit, effort, rest, after, pace = null) => ({ reps, v, unit, effort, rest, after, pace }), st = mk({}, 675), ends = { warm: { v: 2, unit: 'km' }, cool: { v: 10, unit: 'min' } };
  const s = E.custom({ id: 'a', name: 'x', ...ends, rounds: 1, parts: [P(4, 800, 'm', 'own', 's120', 's180', 225), P(5, 400, 'm', 'own', 'm200', 's180', 210)] }, st), w = s.steps.filter(x => x.kind === 'work');
  assert.equal(s.main, '4 × 800 מטר + 5 × 400 מטר'); assert.deepEqual([w.length, w[0].sec, w[4].sec], [9, 180, 84]); assert.ok(Math.abs(s.hard - 5.2) < 1e-6);
  assert.deepEqual(s.steps.filter(x => x.kind === 'rest').map(x => x.sec), [120, 120, 120, 180]); assert.equal(s.steps.filter(x => /200 מטר ריצה קלה/.test(x.label)).length, 4);
  assert.equal(s.steps[0].kind, 'easy'); assert.equal(s.steps.at(-1).sec, 600); assert.ok(s.recover >= 48);
  const r = E.custom({ ...ends, rounds: 3, roundRest: 's240', parts: [P(2, 30, 's', 'fast', 's30', '0')] }, mk({ level: 'zero' }, null)); assert.equal(r.steps.filter(x => x.kind === 'work').length, 6); assert.equal(r.steps.filter(x => x.sec === 240).length, 2); assert.ok(r.steps.every(x => x.sec > 0));
  assert.equal(E.custom({ ...ends, parts: [P(1, 5000, 'm', 'easy', '0', '0')] }, st).recover, 0);
});
