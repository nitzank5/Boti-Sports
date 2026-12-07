# ספורט — אתר ספורט אישי

אתר ספורט אישי בעברית (RTL) למשתמש אחד, לדסקטופ ולנייד.
- **ליגות:** ליגת העל, פרמייר ליג, ליגת האלופות.
- **מסכים:** משחקי היום (כולל תוצאות חיות וערוץ שידור), לוח שידורים, טבלאות וחדשות.

- **Stack:** Cloudflare Pages + Pages Functions, Vite, React, TypeScript, Tailwind.
- **ללא:** מסד נתונים, התחברות, סודות או APIs בתשלום.
- **אזור זמן:** כל השעות מוצגות בשעון ישראל (`Asia/Jerusalem`).
- **פנייה לאתרים חיצוניים:** רק דרך ה-Functions, לעולם לא מהדפדפן (האתרים הישראליים חוסמים CORS).

## מקורות

| מידע | מקור | קובץ parser |
|---|---|---|
| משחקים, תוצאות חיות ודקה, טבלאות | ONE `https://www.one.co.il/api/league/{1,5,14}` | `functions/_lib/sources/one-league.ts` |
| לוח שידורים | ONE `https://www.one.co.il/api/tv-schedule/DD-MM-YYYY` | `functions/_lib/sources/one-tv.ts` |
| חדשות ONE | `https://api.one.co.il/JSON/v6/Articles/League/{1,5,14}` | `functions/_lib/sources/one-news.ts` |
| חדשות ספורט 1 | WordPress REST של `sport1.maariv.co.il` (קטגוריות 1190/1196/1200) | `functions/_lib/sources/sport1.ts` |
| חדשות וואלה | RSS `https://rss.walla.co.il/feed/{157,160,166}` | `functions/_lib/sources/walla.ts` |
| חדשות ynet | RSS `https://www.ynet.co.il/Integration/StoryRss3.xml` (מסווג לפי ליגה) | `functions/_lib/sources/ynet.ts` |

כל המקורות לא רשמיים. כל מקור נמצא בקובץ נפרד, כך שאתר שנשבר דורש תיקון בקובץ אחד בלבד.

**מוזרויות ידועות**
- שעות ב-ONE מגיעות בשעון ישראל ללא אזור זמן.
- ב-וואלה ה-`pubDate` מסומן GMT אבל הוא בפועל שעון ישראל.
- ONE מפרסם לוח שידורים לכ-5 ימים קדימה בלבד.
- ESPN הפסיק לכסות את ליגת העל במאי 2025, ולכן כל נתוני המשחקים מגיעים מ-ONE.

## API

| Endpoint | תוכן | Cache |
|---|---|---|
| `/api/today` | משחקי היום בשלוש הליגות, חיים קודם, עם ערוץ שידור | 30 שניות |
| `/api/broadcasts` | שידורי ספורט ל-7 ימים, עם דגל `football` | שעה |
| `/api/standings?league=isr\|epl\|ucl` | טבלה | 10 דקות |
| `/api/news?league=isr\|epl\|ucl\|all` | חדשות ממוזגות, החדשות ביותר קודם | 10 דקות |
| `/api/health` | מריץ כל parser בזמן אמת ומדווח כמה פריטים חזרו (ללא cache) | — |

- **סטטוס לכל מקור:** כל תשובה כוללת `sources[]`. אם מקור נכשל, מוחזר העותק התקין האחרון (נשמר עד יומיים) עם `stale: true`, והממשק מציג הודעה קטנה באותו אזור בלבד.
- **עקיפת ה-cache:** להוסיף `?nocache=1`.

**התאמת ערוץ למשחק**
- **התנאים:** שעת שידור בטווח ±15 דקות משעת המשחק, ושמות הקבוצות תואמים.
- **השוואת השמות:** אחרי נרמול (הסרת גרשיים, נקודות ומקפים), וגם מול הכינויים ב-`data/teams.json`.
- **אם אין התאמה:** מוצג "ערוץ לא ידוע".

## הרצה מקומית

```bash
npm install
```

```bash
npm run pages:dev
```

- **כתובת:** http://localhost:8788 (בונה את הממשק ומריץ `wrangler pages dev dist`, כולל ה-Functions).
- **פיתוח ממשק עם hot reload:** להשאיר את `pages:dev` רץ, ובטרמינל נוסף להריץ `npm run dev` (Vite מעביר את `/api` ל-8788).
- **מאחורי proxy ארגוני:** אם wrangler לא מצליח לצאת לרשת, להריץ עם `NODE_USE_ENV_PROXY=1`.

בדיקות:

```bash
npm test
```

```bash
npm run typecheck
```

## פריסה ל-Cloudflare Pages

1. להעלות את הריפו ל-GitHub.
2. ב-Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**, ולבחור את הריפו.
3. הגדרות בנייה:
   - Framework preset: **None**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - משתנה סביבה: `NODE_VERSION` = `22`
4. Save and Deploy. מעכשיו כל `git push` ל-`main` מפרסם גרסה חדשה. תיקיית `functions/` נפרסת אוטומטית.

אין צורך בסודות או ב-bindings.

## תיקון parser שנשבר

1. **לזהות את המקור השבור:** לפתוח `/api/health` באתר החי. מקור תקין מוצג כ-`ok (N)`. מקור שבור מוצג כ-`FAIL: …` או `EMPTY`.
2. **לראות את התשובה החיה:** לפתוח בדפדפן את כתובת המקור מהטבלה למעלה.
   - **ב-ONE:** אם הכתובת השתנתה, לחפש `fetch(` ב-JS של `one.co.il/broadcasts` או של `one.co.il/Soccer/League/1`.
3. **לשמור תשובה עדכנית** במקום הקובץ המתאים ב-`tests/fixtures/`, ולהריץ `npm test`. הבדיקה תראה מה נשבר.
4. **לתקן רק את קובץ ה-parser** של אותו מקור ב-`functions/_lib/sources/`, עד שהבדיקות עוברות.
5. **לפרסם:** commit ו-push.

**מקור שנעלם לגמרי:** אפשר להסיר את השורה שלו ב-`functions/api/news.ts` (או ב-`feeds.ts`). שאר האתר ממשיך לעבוד.

## מילון קבוצות (`data/teams.json`)

- **מבנה:** עברית בלבד. `id` הוא מזהה הקבוצה ב-ONE.
- **יצירה מחדש** (למשל בתחילת עונה, כשקבוצות עולות):

```bash
npm run teams
```

- **מה הסקריפט עושה:** שולף את הקבוצות משלוש הליגות ב-ONE, ולומד כינויים מלוח השידורים של 45 הימים האחרונים.
- **כינויים ידניים:** אפשר להוסיף ל-`aliases`, והם נשמרים בהרצה הבאה.
- **שימושים:** התאמת ערוצים, וסיווג כתבות ynet לפי ליגה.
