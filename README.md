# MINA MAAMOUN LAWFIRM

برنامج حسابات مكتب الأستاذ مينا مأمون للمحاماة: الخزنة، عهد المحامين، مصاريف القضايا، الأتعاب، والتقارير.

- **الكمبيوتر:** نزّل `MINA-MAAMOUN-LAWFIRM-Setup-x.y.z.exe` من [Releases](../../releases/latest) وشغّله.
- **الموبايل (أندرويد):** نزّل `MINA-MAAMOUN-LAWFIRM-x.y.z.apk` من نفس الصفحة وسطّبه.

البيانات محفوظة على Firebase ومحمية بقواعد الأمان في `firestore.rules`.

## للمطوّر
- `npm run dev` تشغيل في المتصفح (`?demo` للتجربة من غير Firebase)
- `npm test` اختبارات الحسابات مقابل الشيت
- نسخة جديدة: غيّر `version` في `package.json` وادفع تاج `vX.Y.Z`، وGitHub Actions يبني الـEXE والـAPK وينشرهم.
