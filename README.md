# Trendology Store

متجر Trendology ولوحة التحكم في تطبيق واحد مستقل، جاهز للنشر على
Hostinger VPS من خلال Dokploy.

- **Repository:** https://github.com/body0102482-spec/trendology-store
- **Store domain:** https://trendology-store.duckdns.org
- **Storefront:** `/`
- **Admin:** `/admin` (لا يوجد أي رابط لها من واجهة المتجر)
- **Health check:** `/health`
- **Database:** SQLite على Docker volume باسم `trendology-data`
  في المسار `/data/trendology.db`

## النشر في Dokploy

1. استخدم مشروع **Trendology** المنفصل في Dokploy.
2. أنشئ خدمة **Compose** من هذا الـ repository، فرع `main`،
   وملف `docker-compose.yml` في جذر المشروع.
3. اربط الدومين `trendology-store.duckdns.org` بخدمة `trendology`
   على المنفذ `3000` وفعّل HTTPS باستخدام Let's Encrypt.
4. نفّذ **Deploy**، ثم تحقق من `/health` ومن واجهة المتجر.
5. افتح `/admin` لأول مرة لإنشاء حساب الأدمن؛ لا توجد بيانات دخول
   افتراضية في الكود.

> مشروع Trendology منفصل تمامًا. لا تعدّل مشاريع أو تطبيقات أو
> دومينات أو قواعد بيانات **Synoza** أو **CloudWave**.

التفاصيل الكاملة وخطوات التحقق موجودة في
[`deploy/README.md`](deploy/README.md).
