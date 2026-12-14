# EssayUp — בודק חיבורים AI לשאלון G (5 יח"ל, 16582)

אפליקציית ווב לתלמידים ולמורים באנגלית 5 יח"ל: צילום חיבור בכתב יד מהטלפון (או הדבקת טקסט), פענוח נאמן למקור ללא תיקון שגיאות, ובדיקה מדויקת לפי מחוון משרד החינוך (חורף 2020, 40 נקודות).

## מבנה הפרויקט
- `public/index.html` — הממשק המלא של EssayUp (מצב תלמיד / מורה, דחיסת תמונות אוטומטית לפני שליחה, וחיבור ל-API).
- `api/ocr.js` — פונקציית שרת ב-Vercel לפענוח כתב יד מילה במילה באמצעות Gemini Vision.
- `api/grade.js` — פונקציית שרת ב-Vercel שמבצעת ספירת מילים וטבלת הורדות אורך דטרמיניסטית + בדיקת 4 קריטריוני המחוון מול Gemini API.
- `vercel.json` ו-`package.json` — הגדרות פריסה ל-Vercel (ללא תלויות חיצוניות).

## העלאה מהירה ל-GitHub ו-Vercel
1. הפק מפתח API חינמי ב-Google AI Studio: https://aistudio.google.com/apikey
2. העלה את כל הקבצים בתיקייה הזו לריפוזיטורי חדש ב-GitHub.
3. חבר את הריפוזיטורי ב-https://vercel.com (Add New Project → Import).
4. ב-Vercel כנס ל-**Settings → Environment Variables** והוסף:
   - Name: `GEMINI_API_KEY`
   - Value: המפתח שהפקת ב-AI Studio.
5. לחץ **Redeploy** (ב-Deployments) — והאתר באוויר!
