# פרומפטים ל-Google Stitch

מדביקים אחד אחרי השני, **באותו פרויקט**, במצב Mobile. מחכים שכל אחד יסיים.

## 1. הסגנון ו-5 המסכים הראשיים

```
Design a mobile app called "barorun": a personal running plan for young Israelis (16-25) training for the IDF Bar-Or fitness run, 2000 m or 3000 m. They use it on a phone outdoors, in sunlight, sometimes mid-run.

RULES FOR EVERY SCREEN
- All UI text is in Hebrew, exactly as I write it. Layout is fully right-to-left: text aligned right, back arrow on the right. Times and paces stay left-to-right (14:29).
- iPhone frame 390 x 844. Buttons at least 48 px high, body text at least 16 px, high contrast.
- Look: athletics track. Brick red #B8341C, grass green #1F6B45, yellow #FFD84A as small accent, white background, dark text #1F1310. Flat colors, no gradients, no stock photos.
- Fonts: Heebo for text, a heavy condensed Hebrew font for headlines, very large condensed numerals.
- Signature element: an oval running track with a yellow dot showing progress to test day.
- No heart rate anywhere. Only pace and breathing effort.

SCREENS
1. Welcome: logo "barorun", headline "תוכנית ריצה אישית עד יום המבחן", text "מזינים תוצאה, יעד ותאריך. מקבלים אימונים שמתאימים לרמה שלכם.", button "בונים לי תוכנית".
2. Questionnaire step with progress bar, title "כמה אתם רצים היום": "כמה ריצות בשבוע?" chips 0 1 2 3 4 5 6+ (3 selected); number field "הריצה הארוכה ביותר, בק"מ" = 6; number field "ריצה קלה רגילה, בק"מ" = 4; "כמה זמן אתם רצים ככה?" chips "פחות מחודש", "1–3 חודשים", "יותר מ-3". Buttons "המשך" and "חזרה".
3. Today: oval track with "70" and "ימים למבחן"; three stats: "היום 16:10", "היעד 14:29", "שבוע 1 מתוך 10"; workout card "אינטרוולים", "8 × 400 מטר, מנוחה 2 דקות", "45 דקות", big button "מתחילים אימון"; "הבא בתור": "ריצה ארוכה קלה, 7 ק"מ"; text link "כואב לי משהו".
4. Workout timer, full screen red: huge countdown "1:24", "400 מטר, 3 מתוך 8", "5:10 לק"מ", "נושמים כבד ומאומץ", "הבא: מנוחה בהליכה", large pause button, skip button, close button.
5. Plan: title "התוכנית", weeks as sections. Week header "שבוע 5", tag "בנייה", line "22 ק"מ בשבוע, מהם 5.4 בעצימות" with a two-color bar (red = hard, green = easy). Rows with day, date, workout name, details, minutes. Row states: "היום", "בוצע", "פוספס", and a highlighted "טסט התקדמות".

Bottom navigation on screens 3 and 5, right to left: היום, תוכנית, התקדמות, טכניקה, פרופיל.
```

## 2. שאר השאלון

```
Same app, same style, Hebrew, right-to-left. Design the other questionnaire steps. Each has a progress bar, buttons "המשך" and "חזרה", and room for a red error line.

1. "על המבחן": "איזה מרחק?" 2000 מטר / 3000 מטר; "לפי איזה סטנדרט?" גברים / נשים; "לאן מתכוננים?" grid of 9 options: לפני גיוס, לוחמים, יום סיירות וגיבוש, שייטת ומטכ"ל, תומכי לחימה ועורף, קורס קצינים, קורס מפקדים, מדריכי כושר, מילואים.
2. "איפה אתם היום": "יש תוצאת בר-אור מהחודשיים האחרונים?" with options "כן, יש לי תוצאה", "לא, או שהיא ישנה", "קשה לי לרוץ 2 ק"מ ברצף". Below: minutes and seconds inputs, and a date field "מתי".
3. "כמה מהר אתם מתאמנים": "כמה אימונים מהירים בשבוע?" אין / 1 / 2 ומעלה; "איזה אימון עשיתם לאחרונה?" אינטרוולים / פארטלק או עליות / ריצת קצב רצופה; "איזה מרחק כל חזרה?" 200 300 400 600 800 1000; "כמה חזרות?" 10; "כמה מנוחה בין חזרות?" דקה או פחות / דקה וחצי / 2 דקות / 3 דקות ומעלה. Live summary: "זה 3 ק"מ בעצימות. בערך כמו 200×15 או 300×10 או 400×8."
4. "הגוף והמבחן": "היו פציעות ריצה בחצי השנה האחרונה?" לא / אחת, והיא עברה / כמה, או אחת שחוזרת; "עושים עוד ספורט מאומץ בשבוע?" לא / 1–2 פעמים / 3 ומעלה; "מה הכי קשה לכם במבחן?" נגמר האוויר / פותחים מהר ונשברים / הרגליים כבדות / אין כוח לסיום מהיר.
5. "היעד": date field "תאריך המבחן"; "זמן היעד ל-3000 מטר" with quick options "מינימום 14:29" and "ציון 100 10:57", and minutes and seconds inputs.
6. "מתי מתאמנים": 7 day toggles א ב ג ד ה ו ש; "כמה זמן לאימון?" 20 / 30 / 45 דקות; "יש עלייה מתונה קרובה לרוץ בה?" כן / לא; health checkbox "אין לי מחלת לב, כאבים בחזה, עילפון במאמץ, פציעה פעילה או הגבלה רפואית. אם יש, קודם אישור מרופא."; button "לתוכנית שלי".
7. Result sheet "מכאן מתחילים": "היום אתם על בערך 16 ק"מ בשבוע, מהם 3 בעצימות." and "משם עולים.", button "הבנתי".
```

## 3. האימון

```
Same app, same style, Hebrew, right-to-left. Design the workout screens.

1. Workout details: "יום שלישי, 12.1", "אינטרוולים", "8 × 400 מטר, מנוחה 2 דקות", why line "כל החזרות באותו קצב, גם האחרונה.", then a step list with time and pace: "ריצה קלה לחימום 10:00", "ברכיים גבוהות 0:30", "עקב לישבן 0:30", "400 מטר, 1 מתוך 8, 5:10 לק"מ", "מנוחה בהליכה 2:00", "ריצה קלה לשחרור 6:00". Button "מתחילים אימון".
2. Timer in REST state: full screen green, clearly different from the red running state at a glance. "0:48", "מנוחה בהליכה", "הבא: 400 מטר, 4 מתוך 8".
3. Timer in DRILL state: "ברכיים גבוהות", "0:22", large area for a looping exercise illustration.
4. Test stopwatch: counting up "7:42", "3000 מטר", "קצב היעד 4:50 לק"מ", very large button "סיום".
5. Bottom sheet "איך היה האימון?": "בול" as main button, "קל מדי", "קשה מדי", link "כאב לי משהו".
6. Bottom sheet "מה כואב?": option "שריר תפוס או כאב קל", option "כאב חד, בעצם, או שמחמיר", note "כאב חזק או שלא עובר: פונים לרופא."
7. Today on a rest day: same as the Today screen, but "היום נחים", "ההתאוששות היא חלק מהתוכנית.", and the next workout.
8. Opening test: "מבחן פתיחה", "כדי לבנות תוכנית מדויקת צריך תוצאה עדכנית.", button "מתחילים".
```

## 4. התקדמות, ידע ופרופיל

```
Same app, same style, Hebrew, right-to-left, with the same bottom navigation.

1. Progress: headline "השתפרתם ב-1:20 דקות", line chart of 3000 m times (16:50, 16:05, 15:30) with a dashed goal line "יעד 14:29", "אימונים שבוצעו 18 מתוך 20" with a bar, "540 דקות אימון עד היום", button "הוספת תוצאה".
2. Progress, empty state for day one: "הגרף יתחיל אחרי התוצאה הראשונה."
3. Add result sheet: "הזנת תוצאה", distance 2000 / 3000, minutes and seconds, "שמירה", "ביטול".
4. Knowledge "טכניקה וידע": 8 exercise cards with illustration area: טכניקת ריצה, ברכיים גבוהות, עקב לישבן, סקוואט, מכרע, גשר ישבן, עליות תאומים, פלאנק. Then "תזונה והתאוששות" and "שאלות נפוצות" as expandable rows.
5. Profile "הפרופיל שלי": rows מבחן, מתכוננים ל, יעד, ימי אימון, זמן לאימון; section "הקצבים שלי" with ריצה קלה 6:43–7:30, ריצת קצב 5:38, אינטרוולים 5:10; section "מאיפה התחלנו"; button "שינוי תשובות, יעד או ימים"; link "מחיקת הכול והתחלה מחדש".
```

## 5. מסכים חדשים שעוד לא נבנו

```
Same app, same style, Hebrew, right-to-left.

1. Sign up: logo, "שומרים את התוכנית שלכם", buttons "המשך עם Google", "המשך עם Apple", "המשך עם טלפון", small links "תנאי שימוש" and "מדיניות פרטיות".
2. Phone code: "שלחנו לכם קוד", 6 digit boxes, "לא הגיע? שליחה מחדש", and an error state "הקוד שגוי".
3. AI coach chat "המאמן": chat bubbles, user asks "כואב לי השוק, לרוץ היום?", suggested questions "מה לאכול לפני ריצה?" and "פספסתי שבוע, מה עושים?", text field "כתבו שאלה", typing state, small note "זה מאמן AI. הוא לא מחליף רופא."
4. Premium: "שבוע ראשון חינם", list: תוכנית אישית שמתעדכנת, צ'אט עם המאמן, מעקב התקדמות; price placeholder "[מחיר] לחודש אחרי השבוע הראשון"; button "מתחילים שבוע חינם"; clear text "אפשר לבטל בכל רגע"; link "שחזור רכישה". No fake countdowns and no fake reviews.
5. Trial ended: "השבוע החינמי נגמר", what stays free and what is locked, button "ממשיכים עם פרימיום", link "לא עכשיו".
6. Reminders: "להזכיר לכם לפני כל אימון?", buttons "כן, תזכירו לי" and "לא עכשיו".
```

## 6. גרסה כהה

```
Create dark mode versions of two screens: Today and Plan. Background #17100E, text #FBF1EE, keep the red, green and yellow, and keep contrast high.
```

## אם משהו יוצא לא טוב

- העברית הפוכה או בצד שמאל: `Fix this screen: full right-to-left layout, all text aligned right, Hebrew exactly as written.`
- הסגנון השתנה: `Match the exact colors, fonts and components of the Today screen.`
