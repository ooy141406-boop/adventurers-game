# ماجراجویان (Adventurers)

بازی سه‌بعدی موبایلی: ورود با اسم ← انتخاب شخصیت ← راه رفتن، نگاه کردن به اطراف، پرش و استفاده از آیتم.

## اجرا
فایل `index.html` را مستقیم باز نکن (مدل‌ها نیاز به سرور دارند). یکی از این دو راه:
- GitHub Pages (پایین)
- محلی: `python3 -m http.server 8000` و باز کردن `http://localhost:8000`

## گذاشتن روی GitHub با GitHub Desktop
1. GitHub Desktop ← File ← Add local repository ← همین پوشه را انتخاب کن (اگر پرسید، Create a repository).
2. پایین چپ بنویس `first commit` و Commit to main بزن.
3. Publish repository (اگر پوشه‌ی بازی public باشد Pages رایگان کار می‌کند).
4. در github.com: Settings ← Pages ← Source: **GitHub Actions**.
5. تب Actions ← «Deploy to GitHub Pages» (با هر push روی main خودکار اجرا می‌شود). بعد از یکی دو دقیقه لینک `https://USERNAME.github.io/REPO/` فعال می‌شود.

## ساخت APK با GitHub Actions
تب Actions ← «Build Android APK» ← Run workflow. بعد از چند دقیقه فایل `adventurers-apk` (app-debug.apk) را از پایین صفحه‌ی اجرا (Artifacts) دانلود کن و روی گوشی نصب کن (باید «نصب از منبع ناشناس» را اجازه بدهی).
اگر یک تگ مثل `v1.0` بسازی و push کنی، APK به بخش Releases هم اضافه می‌شود.
این APK با کلید debug امضا شده؛ برای گوگل‌پلی باید نسخه‌ی release با کلید خودت ساخته شود.

## برنامه (PWA)
لینک را روی گوشی باز کن و «Add to Home Screen / افزودن به صفحه اصلی» بزن؛ مثل برنامه تمام‌صفحه و افقی باز می‌شود و بعد از اولین اجرا آفلاین هم کار می‌کند.

## ساختار
- `models/characters` شخصیت‌ها (Ranger, Rogue_Hooded, Mage, Rogue + Knight, Barbarian برای بعد)
- `models/animations` انیمیشن‌ها، `models/items` سلاح‌ها و آیتم‌ها
- `thumbs`, `ui` تصویر کارت‌ها و دکمه‌ها
- `characters.json` فهرست شخصیت‌ها

## لایسنس
مدل‌ها: KayKit Adventurers 2.0 (CC0, Kay Lousberg). دکمه‌ها: Kenney Mobile Controls (CC0). Engineer و Druid در پک رایگان نیستند.
