// הגשר בין האפליקציה ל-iOS. באתר הקובץ הזה לא נטען, ו-app.js עובד בלעדיו
(function () {
  const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const P = C.Plugins, KEY = 'barorun_v1', quiet = p => Promise.resolve(p).catch(() => null);
  const REM = 1000, CUE = 2000, MAX_REM = 28, MAX_CUE = 34; // iOS שומר עד 64 התראות ממתינות
  // iOS עלול לנקות את אחסון הדפדפן. שומרים עותק באחסון של האפליקציה
  let kept = null; try { kept = localStorage.getItem(KEY); } catch (e) { /* אין */ }
  if (!kept) quiet(P.Preferences.get({ key: KEY })).then(r => { if (r && r.value && r.value !== '{}' && !localStorage.getItem(KEY)) { localStorage.setItem(KEY, r.value); location.reload(); } });
  const clear = async (from, n) => quiet(P.LocalNotifications.cancel({ notifications: Array.from({ length: n }, (_, i) => ({ id: from + i })) }));
  let chain = Promise.resolve(), lastKey = ''; const next = f => (chain = chain.then(f, f));
  window.BR_NATIVE = {
    save(json) { quiet(P.Preferences.set({ key: KEY, value: json })); },
    awake(on) { quiet(on ? P.KeepAwake.keepAwake() : P.KeepAwake.allowSleep()); },
    buzz(strong) { quiet(P.Haptics.vibrate({ duration: strong ? 500 : 200 })); },
    gpsStart(ok, denied) {
      return P.BackgroundGeolocation.addWatcher({ backgroundMessage: 'מודדים את הריצה', backgroundTitle: 'barorun', requestPermissions: true, stale: false, distanceFilter: 0 }, (l, e) => {
        if (e) return denied(e); if (l) ok({ lat: l.latitude, lon: l.longitude, acc: l.accuracy, t: l.time });
      });
    },
    gpsStop(id) { quiet(P.BackgroundGeolocation.removeWatcher({ id })); },
    async allow() { const r = await quiet(P.LocalNotifications.requestPermissions()); return !!r && r.display === 'granted'; },
    // תזכורות לאימונים: תמיד מחליפים את הרשימה הקודמת
    remind(list) {
      const key = JSON.stringify(list); if (key === lastKey) return; lastKey = key;
      next(async () => { await clear(REM, MAX_REM); const L = list.filter(x => x.at > Date.now() + 5000).slice(0, MAX_REM); if (L.length) await quiet(P.LocalNotifications.schedule({ notifications: L.map((x, i) => ({ id: REM + i, title: x.title, body: x.body, schedule: { at: new Date(x.at), allowWhileIdle: true } })) })); });
    },
    // מעבר בין שלבים כשהמסך נעול
    cues(list) { next(async () => { await clear(CUE, MAX_CUE); const L = list.filter(x => x.at > Date.now() + 500).slice(0, MAX_CUE); if (L.length) await quiet(P.LocalNotifications.schedule({ notifications: L.map((x, i) => ({ id: CUE + i, title: x.title, body: x.body, schedule: { at: new Date(x.at), allowWhileIdle: true } })) })); }); },
    async shareFile(name, text) { const f = await P.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' }); return P.Share.share({ title: 'barorun', files: [f.uri] }); }
  };
})();
