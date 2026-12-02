# MINA MAAMOUN LAWFIRM

برنامج حسابات مكتب الأستاذ مينا مأمون للمحاماة: الخزنة، عهد المحامين، مصاريف القضايا، الأتعاب، والتقارير.

- **الكمبيوتر:** نزّل `MINA-MAAMOUN-LAWFIRM-Setup-x.y.z.exe` من [Releases](../../releases/latest) وشغّله.
- **الموبايل (أندرويد):** نزّل `MINA-MAAMOUN-LAWFIRM-x.y.z.apk` من نفس الصفحة وسطّبه.

البيانات محفوظة على Firebase ومحمية بقواعد الأمان في `firestore.rules`.

## للمطوّر
- `npm run dev` تشغيل في المتصفح (`?demo` للتجربة من غير Firebase)
- `npm test` اختبارات الحسابات مقابل الشيت
- نسخة جديدة: غيّر `version` في `package.json` وادفع تاج `vX.Y.Z`، وGitHub Actions يبني الـEXE والـAPK وينشرهم.

## تطبيق الموكلين
تطبيق أندرويد منفصل (`com.minamaamoun.client`) يدخله الموكل بكود وكلمة سر من المكتب، ويشوف قضاياه وجلساته وحسابه.
- **المكتب:** من «الموكلين والملفات ← تطبيق الموكلين» تفتح الحساب وتعلّم القضايا الظاهرة وتنشر القرارات المحجوزة. الموكل يقرأ **نسخة** مخصوصة له (`portal/{موكل}`) تتكتب من برنامج المكتب فقط، ولا يوصل لأي بيانات تانية.
- **بناء التطبيق:** `npm run build:client` (يطلع في `dist-client`)، ونسخة جديدة بتغيير `clientVersion` في `package.json` وpush على main؛ `release-client.yml` ينشر الـAPK على رابط ثابت: `.../lawfirm-updates/releases/download/client-latest/MINA-MAAMOUN-CLIENT.apk` ولا يمس تحديثات برنامج المكتب.
- **القواعد:** بعد أي تغيير فى `firestore.rules` انسخ الملف كله فى Firebase ← Firestore ← Rules ← Publish.
