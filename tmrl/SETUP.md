# TMRL – הקמה

מדריך חד-פעמי להקמת האפליקציה, מההתחלה ועד שהמתאמנים מורידים אותה. בערך שעתיים עבודה, רובן המתנה לאישורים.

## מה יש בתיקייה

| תיקייה | מה זה |
|---|---|
| `app/` | האפליקציה (Expo / React Native). אותו קוד רץ באייפון, באנדרואיד ובדפדפן. המאמן יכול לעבוד מהמחשב. |
| `supabase/migrations/` | מבנה מסד הנתונים, ההרשאות וספריית התרגילים. |
| `supabase/functions/` | חמש פונקציות שרת: חיבור לסטראבה, סיום אימון (התראה + העלאה לסטראבה), אימונים שפוספסו, התראות, סרטוני MuscleWiki. |

## 1. פרויקט Supabase חדש

1. ב-[supabase.com](https://supabase.com) צור פרויקט **חדש** בשם `tmrl` (לא את הפרויקט של אתר המרוצים), באזור `eu-central-1` (פרנקפורט).
2. **SQL Editor**: הדבק והרץ את הקבצים ב-`supabase/migrations/` לפי הסדר: `0001_init.sql`, `0002_seed_exercises.sql`, `0003_musclewiki.sql`.
3. **Authentication → Providers → Email**: ודא ש-Email פעיל.
4. **Authentication → Email Templates**: בשתי התבניות **Magic Link** ו-**Confirm signup** החלף את גוף ההודעה כך שיופיע בו הקוד:
   ```
   <h2>הקוד שלך ל-TMRL</h2>
   <p style="font-size:32px;letter-spacing:6px"><b>{{ .Token }}</b></p>
   ```
   (האפליקציה מתחברת עם קוד בן 6 ספרות, בלי סיסמה.)
5. **Project Settings → API**: העתק את `Project URL` ואת המפתח הציבורי (anon / publishable) לקובץ `app/.env` (העתק מ-`app/.env.example`).

## 2. אתה המאמן

1. הפעל את האפליקציה (שלב 5) והתחבר עם המייל שלך.
2. ב-SQL Editor הרץ (עם המייל שלך):
   ```sql
   update public.profiles set role = 'coach', full_name = 'הראל'
   where id = (select id from auth.users where email = 'המייל-שלך@gmail.com');
   ```
3. סגור ופתח את האפליקציה. תגיע ללוח המאמן.

## 3. אפליקציה בסטראבה

1. היכנס ל-[strava.com/settings/api](https://www.strava.com/settings/api) וצור אפליקציה:
   - **Application Name**: TMRL
   - **Authorization Callback Domain**: `tmrl.app`
2. העתק את **Client ID** לקובץ `app/.env`.
3. **חשוב:** אפליקציה חדשה בסטראבה מוגבלת בהתחלה למשתמש אחד (אתה). כדי ש-10 מתאמנים יוכלו להתחבר, מלא את טופס הגדלת הקיבולת של סטראבה (Developer Program / athlete capacity). האישור לוקח בדרך כלל כמה ימים, אז כדאי להגיש מיד.
4. ה-**Client Secret** לא נכנס לאפליקציה. הוא נשמר רק ב-Supabase (שלב 4).

## 4. פונקציות השרת

התקן את [Supabase CLI](https://supabase.com/docs/guides/cli), ואז מתוך התיקייה `tmrl/`:

```bash
supabase login
```

```bash
supabase link --project-ref <ה-ref-של-הפרויקט>
```

```bash
supabase secrets set STRAVA_CLIENT_ID=12345 STRAVA_CLIENT_SECRET=<הסוד-מסטראבה> CRON_SECRET=<מחרוזת-אקראית-ארוכה>
```

```bash
supabase functions deploy strava-connect workout-complete notify
```

```bash
supabase functions deploy missed-workouts --no-verify-jwt
```

(`missed-workouts` לא מופעלת על ידי משתמש מחובר אלא על ידי השעון של מסד הנתונים, ולכן היא מוגנת ב-`CRON_SECRET` במקום בהתחברות.)

### התראה על אימון שפוספס

אימון נחשב "פוספס" כשהיום שלו נגמר (חצות, שעון ישראל) בלי שהמתאמן סיים אותו. בדיקה רצה כל 10 דקות, וההתראה נשלחת אליך מיד כשהיא מוצאת אימון כזה, כלומר עד 10 דקות אחרי חצות. אימונים בשבוע שעוד לא פרסמת לא נספרים.

ב-**Database → Extensions** הפעל את `pg_cron` ואת `pg_net`, ואז הרץ ב-SQL Editor:

```sql
select cron.schedule(
  'tmrl-missed-workouts',
  '*/10 * * * *',
  $$ select net.http_post(
       url := 'https://<ה-ref-של-הפרויקט>.supabase.co/functions/v1/missed-workouts',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<אותו CRON_SECRET>'),
       body := '{}'::jsonb
     ) $$
);
```

## 5. הרצה על הטלפון

```bash
cd app && npm install
```

```bash
npx expo start
```

האפליקציה משתמשת ב-GPS ברקע ובהתראות, ולכן לא תעבוד ב-Expo Go. צריך גרסת פיתוח (development build) או גרסת בדיקה, דרך EAS:

```bash
npm install -g eas-cli
```

```bash
eas init
```

(`eas init` ממלא את `extra.eas.projectId` ב-`app.json`. בלי זה אין התראות.)

```bash
eas build --profile development --platform ios
```

## 6. הפצה למתאמנים

- **אייפון:** `eas build --platform ios` ואז `eas submit --platform ios`. הגרסה עולה ל-TestFlight, ומשם אתה מזמין את המתאמנים במייל. אין צורך באישור מלא של App Store כדי להתחיל.
- **אנדרואיד:** `eas build --platform android`. אפשר לשלוח את קובץ ההתקנה ישירות, או להעלות ל-Google Play כ"בדיקה פנימית" (Internal testing). להתראות באנדרואיד צריך להעלות ל-EAS מפתח FCM. `eas credentials` מסביר איך.
- **המאמן מהמחשב:** `npx expo export --platform web` יוצר אתר סטטי שאפשר להעלות לכל אחסון (למשל Vercel).

## 7. הוספת מתאמן

1. בלוח המאמן: **+ הזמן מתאמן**. נוצר קוד חד-פעמי ונפתח שיתוף (וואטסאפ וכו').
2. המתאמן מוריד את האפליקציה, מתחבר עם המייל שלו ומקליד את הקוד.
3. אצלך הוא מופיע ברשימה. היכנס אליו, מלא **זונים** (אפשר רק קצב סף או 5 ק"מ ולחוץ "מלא"), בנה את השבוע ולחץ **פרסם**. הוא יקבל התראה.
4. המתאמן מחבר סטראבה במסך **אני**. מאותו רגע כל אימון עולה לסטראבה עם שם האימון שנתת.

## סרטוני תרגילים (MuscleWiki)

הסרטונים מגיעים מ-MuscleWiki: אותו סטודיו ואותו סגנון בכל התרגילים, מלפנים ומהצד.

1. הירשם ב-[api.musclewiki.com](https://api.musclewiki.com/pricing) ובחר את המסלול הזול (בסביבות 10$ לחודש). המסלולים בתשלום כוללים שימוש מסחרי.
2. שמור את המפתח (מתחיל ב-`mw_`) ב-Supabase בלבד, לא באפליקציה:
   ```bash
   supabase secrets set MUSCLEWIKI_API_KEY=mw_...
   ```
   ```bash
   supabase functions deploy musclewiki --no-verify-jwt
   ```
3. באפליקציה: **תרגילים → חבר סרטונים מ-MuscleWiki**. המערכת מחפשת לכל תרגיל את הסרטון המתאים לפי השם באנגלית.
4. עבור על התרגילים ובדוק שהסרטון נכון. אם לא, ב"עריכה" אפשר לתקן את מספר התרגיל ב-MuscleWiki.

תנאי השימוש של MuscleWiki: הסימן שלהם נשאר בסרטונים, ובמדיניות הפרטיות / תנאי השימוש של האפליקציה צריך להופיע: "Exercise data and videos provided by MuscleWiki.com". מתחת לכל סרטון באפליקציה כבר כתוב "סרטון: MuscleWiki.com".

אפשר גם לשים לתרגיל קישור משלך: קישור שמסתיים ב-`.mp4` מתנגן בתוך האפליקציה (ומקבל עדיפות על MuscleWiki), וכל קישור אחר (למשל יוטיוב) נפתח בדפדפן.

## בדיקות

```bash
cd app && npm test
```

```bash
cd app && npm run typecheck
```
