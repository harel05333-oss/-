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
      if (!s.isTest) assert.ok(s.minutes <= minutes * 1.35 + 6, `${s.type} ${s.minutes}/${minutes}`);
    }
    assert.ok(!p.sessions.some(s => s.date === E.add(st.profile.testDate, -1)));
  }
});
test('deload every 4 weeks with a test, 3 and 6 for slower runners', () => {
  const wk = (p, f) => [...new Set(p.sessions.filter(f).map(s => s.week))];
  let p = E.build(mk(), T);
  assert.deepEqual(wk(p, s => s.deload), [4, 8]); assert.deepEqual(wk(p, s => s.type === 'test'), [4, 8]);
  p = E.build(mk({}, 1200), T);
  assert.deepEqual(wk(p, s => s.deload), [3, 6, 9]); assert.deepEqual(wk(p, s => s.type === 'test'), [6]);
});
test('hard feedback lowers load, easy raises it', () => {
  const run = f => { const st = mk(); for (const s of E.build(st, T).sessions.slice(0, 4)) log(st, s, f); return E.build(st, E.add(T, 8)).sessions.find(s => s.week === 3).load; };
  assert.ok(run('hard') < run('ok') && run('ok') < run('easy'));
});
test('a missed quality workout moves to today once', () => {
  const st = mk(), day2 = E.add(T, 1), s = E.build(st, day2).sessions.find(x => x.date === day2);
  assert.equal(s.carried, T);
  const day3 = E.add(T, 2), q = E.build(st, day3).sessions.find(x => x.date === day3);
  assert.equal(q.type, 'intervals'); assert.equal(q.carried, T);
  log(st, q); assert.equal(E.build(st, E.add(T, 3)).missed, 0);
});
test('long gap cuts load; pain pauses and returns easy', () => {
  assert.equal(E.build(mk(), E.add(T, 15)).cut, 0.6);
  const st = mk(); st.pain = { date: T, level: 'light' };
  const p = E.build(st, T);
  assert.ok(p.sessions[0].paused && p.sessions[1].paused);
  assert.equal(p.sessions[2].type, 'easy');
  st.pain = { date: T, level: 'serious' };
  assert.ok(E.build(st, T).sessions.every(s => s.paused));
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
