# barorun לאייפון

עוטף את `../barorun` באפליקציית iOS (Capacitor). הבנייה והעלאה ל-TestFlight רצות ב-GitHub Actions: `barorun to TestFlight`.

- `build-web.js` מעתיק את האפליקציה ל-`www` עם גופן מקומי.
- `native.js` מחבר GPS ברקע, תזכורות, רטט, מסך דולק, שיתוף קובץ יומן וגיבוי נתונים.
- מזהה האפליקציה: `com.teamharel.barorun`. דורש iOS 17.5 ומעלה.
- סודות ב-GitHub: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`.
