# Boti Sports על AWS

`template.yaml` מקים את כל התשתית ב-stack אחד. הקוד של ה-Lambdas הוא placeholder; הקוד האמיתי נפרס מ-CI.

## מה נוצר

| רכיב | שירות | למה |
|---|---|---|
| אתר | S3 (פרטי) + CloudFront עם OAC | הממשק. דומיין אחד לאתר ול-API, בלי CORS |
| API | API Gateway (HTTP API) + Lambda `…-api` | כל `/api/*`. מחליף את ה-Pages Functions |
| נתונים | DynamoDB (טבלה אחת, on-demand, PITR) | העדפות משתמש, מנויי Push, cache של מקורות |
| Push | Secrets Manager (מפתחות VAPID) + Lambda `…-notifier` + EventBridge Scheduler | הודעות לנייד. **כבוי כברירת מחדל** |
| CI/CD | IAM OIDC role ל-GitHub Actions | פריסה בלי מפתחות שמורים ב-GitHub |
| שמירה על התקציב | AWS Budgets + CloudWatch alarm + SNS | מייל ב-80% מהתקציב ובשגיאות API (אם נתת `AlertEmail`) |

**מבנה הטבלה** (PK / SK):
- `USER#<id>` / `PREFS`: קבוצות מועדפות, מצב כהה, הגדרות התראות.
- `USER#<id>` / `PUSH#<hash>`: מנוי Push לכל מכשיר. `GSI1PK = TEAM#<teamId>` כדי למצוא את כל מי שעוקב אחרי קבוצה.
- `CACHE#<key>` / `DATA`: העותק התקין האחרון של מקור, עם TTL (מחליף את ה-Cache API של Cloudflare).
- `SENT#<matchId>` / `<event>#<userId>`: מניעת התראה כפולה, עם TTL.

## לפני ההתקנה

- **אזור:** מומלץ `il-central-1` (תל אביב): הכי קרוב, וכתובת IP ישראלית מול האתרים הישראליים.
  - זה אזור opt-in: צריך להפעיל אותו ב-Account → AWS Regions.
  - לא בדקתי שכל השירותים בתבנית זמינים שם (בעיקר EventBridge Scheduler). אם הפריסה נכשלת על שירות חסר, `eu-central-1` היא החלופה.
- **ספק OIDC של GitHub:** אם כבר קיים בחשבון, להעביר `CreateGitHubOidcProvider=false`.

## התקנה

```bash
aws cloudformation deploy \
  --region il-central-1 \
  --stack-name boti-sports-dev \
  --template-file infra/template.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Stage=dev AlertEmail=you@example.com MonthlyBudgetUsd=5
```

```bash
aws cloudformation describe-stacks --region il-central-1 --stack-name boti-sports-dev \
  --query "Stacks[0].Outputs" --output table
```

אחרי ההתקנה:
1. **לאשר את המייל** ש-SNS שולח (אחרת לא יגיעו התראות תקציב ושגיאות).
2. **בדיקה:** `https://<SiteUrl>/api/test` צריך להחזיר `{"ok":true,"placeholder":true}`.

## העלאת האתר (ידנית, עד שיהיה CI)

```bash
npm run build:only
```

```bash
aws s3 sync dist/assets s3://<SiteBucketName>/assets --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist/fonts  s3://<SiteBucketName>/fonts  --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist s3://<SiteBucketName> --exclude "assets/*" --exclude "fonts/*" --cache-control "no-cache" --delete
aws cloudfront create-invalidation --distribution-id <DistributionId> --paths "/index.html" "/sw.js" "/manifest.webmanifest"
```

> **שימו לב:** הממשק יעלה, אבל הנתונים לא, עד שה-API יועבר ל-Lambda (שלב 1 למטה). עד אז האתר החי נשאר ב-Cloudflare.

## מפתחות VAPID (רק כשמגיעים ל-Push)

```bash
npx web-push generate-vapid-keys --json
```

```bash
aws secretsmanager put-secret-value --region il-central-1 \
  --secret-id boti-sports/dev/vapid \
  --secret-string '{"publicKey":"…","privateKey":"…","subject":"mailto:you@example.com"}'
```

את המפתח הפרטי לא שמים בקוד, ב-Git או בפרמטרים של התבנית.

הפעלת ה-notifier (רק אחרי שיש לו קוד):

```bash
aws cloudformation deploy --region il-central-1 --stack-name boti-sports-dev \
  --template-file infra/template.yaml --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides NotifierState=ENABLED
```

## מה התבנית לא עושה (עבודת קוד)

1. **העברת ה-API ל-Lambda:** עטיפה של `functions/api/*` ל-handler של Lambda, והחלפת `caches.default` ב-DynamoDB/זיכרון. ה-parsers ב-`functions/_lib/sources/` עוברים כמו שהם.
2. **זהות משתמש:** בשלב ראשון מזהה אנונימי (UUID ב-localStorage, נשלח ב-`X-User-Id`). מספיק להעדפות ול-Push למכשיר אחד. סנכרון בין מכשירים דורש התחברות (Cognito) בשלב מאוחר יותר.
3. **Push בצד הלקוח:** בקשת הרשאה (בלחיצת משתמש), `pushManager.subscribe` עם המפתח הציבורי, וטיפול ב-`push` ב-`sw.js`. באייפון זה עובד רק כשהאתר מותקן למסך הבית (iOS 16.4 ומעלה).
4. **ה-notifier:** זיהוי שער/פתיחה/סיום מהשוואת מצב קודם, ושליחה עם ספריית `web-push`.
5. **GitHub Actions:** build, בדיקות, `s3 sync`, `lambda update-function-code`, invalidation.

## עלות משוערת

לשימוש אישי וחברים, בערך **$0.5–1 לחודש**: בעיקר Secrets Manager ($0.40). השאר בתוך ה-free tier או סנטים. זו הערכה, לא מדידה; התקציב והמייל ב-80% הם רשת הביטחון.

## מחיקה

```bash
aws cloudformation delete-stack --region il-central-1 --stack-name boti-sports-dev
```

הטבלה וה-bucket מוגדרים `Retain`, כדי שנתונים לא יימחקו בטעות; מוחקים אותם ידנית.
