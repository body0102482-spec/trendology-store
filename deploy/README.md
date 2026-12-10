# نشر Trendology على سيرفر Hostinger (VPS) عبر Dokploy

حزمة نشر مستقلة تمامًا للمتجر ولوحة التحكم: نفس تطبيق Muse بالظبط
(نفس المنتجات والأسعار والتصميم)، لكن بيشتغل لوحده على السيرفر:

- **الريبو:** https://github.com/body0102482-spec/trendology-store
- **المتجر للعملاء:** https://trendology-store.duckdns.org
- **لوحة التحكم:** https://trendology-store.duckdns.org/admin
  (دخول بيوزر وباسورد، ومفيش أي رابط ليها من المتجر)
- **البيانات:** SQLite على Volume اسمه `trendology-data` — المنتجات
  والطلبات والإعدادات وحساب الأدمن بيضلوا موجودين بعد أي إعادة نشر

## قواعد مهمة قبل النشر

1. **مشروع جديد خالص في Dokploy** باسم Trendology — ممنوع تعديل أو
   استخدام أي حاجة من مشاريع **Synoza** أو **CloudWave** (تعليمات
   صاحب المشروع، 2026-12-10).
2. **`admin.synozaa.com` هو رابط لوحة Dokploy نفسها**، مش دومين
   المتجر. دومين المتجر هو `trendology-store.duckdns.org` ومتوجه
   بالفعل على الـ VPS.
3. أول مرة تفتح `/admin` على السيرفر هتعمل حساب الأدمن من جديد
   (يوزر وباسورد تختارهم بنفسك) — مفيش باسورد افتراضي، وحساب
   Muse مش بيتنقل تلقائيًا.
4. الكتالوج بيبدأ بنفس الـ 13 منتج والأسعار المؤكدة والشحن
   50 جنيه. أي تعديلات اتعملت بعد كده في نسخة Muse مش هتتزامن
   مع السيرفر — بعد النشر، السيرفر هو النسخة الأساسية.

## خطوات النشر في Dokploy

الكود موجود في ريبو GitHub:
https://github.com/body0102482-spec/trendology-store

### الطريقة الأولى: Compose (الأسهل)

1. افتح مشروع **Trendology** المنفصل في Dokploy.
2. جواه اعمل **Compose** جديد واربطه بالريبو اللي فوق، فرع `main`،
   وملف `docker-compose.yml` في الروت.
3. اعمل **Deploy** واستنى البناء يخلص.
4. من تبويب **Domains** ضيف `trendology-store.duckdns.org` على خدمة
   `trendology` بورت `3000` وفعّل HTTPS (Let's Encrypt).
5. DNS الدومين متوجه بالفعل على IP الـ VPS؛ اتأكد بس إنه لسه بيحل
   لنفس السيرفر قبل تفعيل الشهادة.

### الطريقة الثانية: Application + Dockerfile

1. مشروع `Trendology` ← **Application** جديد من نفس الريبو.
2. Build Type: **Dockerfile** (الملف `Dockerfile` في الروت،
   والـ context هو الروت).
3. ضيف **Volume**: mount path `/data`.
4. ضيف `trendology-store.duckdns.org` على بورت `3000` مع HTTPS،
   وبعدين Deploy.

## التحقق بعد النشر

- افتح دومين المتجر: لازم يظهر المتجر بالمنتجات والأسعار.
- افتح `الدومين/admin`: أول مرة هيطلب إنشاء حساب الأدمن.
- اعمل طلب تجريبي من المتجر واتأكد إنه ظهر في تبويب الطلبات.
- `الدومين/health` بيرجع `{"ok":true,"products":13}`.

## تشغيل محلي للتجربة

```bash
bun install            # من deploy/package.json (في Docker بيحصل تلقائيًا)
bun deploy/build-client.ts
bun deploy/server.ts   # http://localhost:3000 و /admin
```

## الملفات

| الملف | وظيفته |
| --- | --- |
| `Dockerfile` (الروت) | صورة التطبيق المستقلة |
| `docker-compose.yml` (الروت) | خدمة Dokploy + Volume البيانات |
| `deploy/server.ts` | السيرفر: المتجر + `/admin` + نفس أكشنز التطبيق + SQLite |
| `deploy/build-client.ts` | بيبني نفس واجهة Muse للسيرفر المستقل |
| `deploy/standalone/` | بدائل ملفات Muse SDK (api/main/index) |
| `deploy/seed.json` | الـ 13 منتج بالأسعار المؤكدة (نسخة من كتالوج التطبيق) |
| `deploy/package.json` | اعتماديات عامة فقط — من غير Muse SDK |
