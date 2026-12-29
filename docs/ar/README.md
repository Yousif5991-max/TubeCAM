<div dir="rtl">

<p align="center">
  <img src="../assets/banner.svg" alt="TubeCAM — برنامج CAM لقطع المواسير بالليزر خماسي المحاور" width="100%" />
</p>

<p align="center">
  <img src="../assets/app-icon.svg" alt="أيقونة تطبيق TubeCAM" width="76" height="76" />
</p>

<p align="center">
  <strong>اللغة:</strong> <a href="../../README.md">English</a> | <strong>العربية</strong>
</p>

<p align="center">
  <a href="https://github.com/Yousif5991-max/tubecam/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Yousif5991-max/tubecam/ci.yml?branch=main&amp;style=flat-square&amp;logo=githubactions&amp;logoColor=white&amp;label=CI%20%26%20APK" alt="CI &amp; APK" /></a>
  <a href="https://github.com/Yousif5991-max/tubecam/releases/latest"><img src="https://img.shields.io/github/v/release/Yousif5991-max/tubecam?style=flat-square&amp;color=e03110&amp;label=Release" alt="Latest Release" /></a>
  <a href="../../tests/"><img src="https://img.shields.io/badge/Tests-105%20%2F%20105%20Passing-10b981?style=flat-square" alt="105/105 Tests" /></a>
  <a href="https://github.com/Yousif5991-max/tubecam/releases/latest"><img src="https://img.shields.io/badge/Android_APK-3.80_MiB-e03110?style=flat-square&amp;logo=android&amp;logoColor=white" alt="Android APK 3.80 MiB" /></a>
  <a href="https://github.com/Yousif5991-max/tubecam/releases/latest"><img src="https://img.shields.io/badge/Offline_PC-3.40_MiB-2563eb?style=flat-square&amp;logo=windows&amp;logoColor=white" alt="Offline PC 3.40 MiB" /></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-0f172a?style=flat-square" alt="MIT License" /></a>
</p>

> [!IMPORTANT]
> **المستودع المستقل الرسمي وتنبيه السلامة الصناعية**
>
> - **الموطن الرسمي الجديد:** تم عزل تطبيق **TubeCAM** بالكامل في مستودعه المستقل [`Yousif5991-max/tubecam`](https://github.com/Yousif5991-max/tubecam) مع بناء تلقائي مستقل لملفات `APK` وحزمة الكمبيوتر بدون إنترنت.
> - **يعمل 100% بدون إنترنت (Offline):** يضم نواة الهندسة الصلبة **OpenCascade (`occt-import-js`)** لقراءة ملفات `STEP` و`IGES` و`BREP` محلياً داخل حزمة أندرويد بحجم **`3.80 MiB`** فقط وحزمة كمبيوتر بحجم **`3.40 MiB`**.
> - **مجاني بالكامل وبدون اشتراكات:** رخصة `MIT` مفتوحة للورش والمصانع والمهندسين.
> - **شرط التشغيل الآمن الإلزامي:** يجب دائماً تنفيذ **تشغيل جاف والليزر مطفأ (`Laser-OFF Dry Run`) بسرعة `25%` بنمط `Single-Block`** على الماكينة قبل أي قطع فعلي ([قائمة فحص الورشة](../STARFIRE_SHOP_FLOOR_CHECKLIST.md)).

<table align="center">
  <tr>
    <td width="33%" align="center">
      <a href="https://github.com/Yousif5991-max/tubecam/releases/latest">
        <img src="../assets/mark-apk.svg" alt="Android APK" width="28" height="28" /><br />
        <strong>تطبيق أندرويد APK (3.80 MiB)</strong><br />
        <sub>استيراد STEP بدون إنترنت + محاكاة 5 محاور</sub>
      </a>
    </td>
    <td width="33%" align="center">
      <a href="https://github.com/Yousif5991-max/tubecam/releases/latest">
        <img src="../assets/mark-pc.svg" alt="Offline PC" width="28" height="28" /><br />
        <strong>حزمة الكمبيوتر Offline (3.40 MiB)</strong><br />
        <sub>تشغيل بضغطة واحدة على Windows وLinux وmacOS</sub>
      </a>
    </td>
    <td width="33%" align="center">
      <a href="../../samples/">
        <img src="../assets/mark-samples.svg" alt="Samples" width="28" height="28" /><br />
        <strong>عينات G-Code المعتمدة</strong><br />
        <sub>ملفات .cnc و.nc جاهزة + ظرف ثلاثي الفكوك .stl</sub>
      </a>
    </td>
  </tr>
</table>

---

# TubeCAM — برنامج CAD/CAM لقطع المواسير والعلب بالليزر (5 محاور)

**تطبيق هندسي مستقل وعالي الدقة لتوليد ومحاكاة وفحص أكواد `G-code` لماكينات فايبر ليزر المواسير خماسية المحاور على أندرويد والكمبيوتر — مصمم خصيصاً لمتحكمات **Starfire (`.cnc`)** و**FSCUT / CypCut (`.nc`)** وإعدادات ورش التشغيل القياسية بطول `6 متر`.**

## أبرز المميزات الهندسية (ملخص نقطي سريع)

- **استيراد ملفات SolidWorks وCAD بدون إنترنت:**
  - يقرأ ملفات `STEP AP214/AP242` و`IGES` و`BREP` مباشرة على الهاتف أو الكمبيوتر عبر نواة **OpenCascade WASM** في نحو `407 مللي ثانية` دون رفع أي ملفات للسحابة.
  - يدعم كذلك الإنشاء البارامتري الفوري للمواسير الدائرية، والعلب المربعة والمستطيلة، والمقاطع البيضاوية حتى طول **`6000 مم`** وأكثر.
- **دعم مزدوج لأشهر متحكمات الليزر في مصر والشرق الأوسط:**
  - **Starfire (`SF-2100C/S`, `SF-2200S`, `SF-2300S`):** إخراج ملفات `.cnc` بأوامر `M07` / `M08` وتنسيق السرعة العكسية `G93` أو `G94`.
  - **FSCUT / CypCut (`TubePro`):** إخراج ملفات `.nc` بأوامر `M03` / `M05` مع فرض زمن ثقب صريح `G04` وملف توصيف مفتوح `tubecam.fscut.job/v1` بصيغة JSON.
- **بوابة أمان حتمية من 11 قاعدة قبل التصدير (`emitSafeGcode`):**
  - تمنع التصدير فوراً عند وجود خطر اصطدام بظرف الماكينة (`Chuck Keep-Out`)، أو تجاوز زاوية الميل `B ±45°`، أو حركة سريعة `G00` والشعاع نشط، أو غياب كود إطفاء الليزر قبل نهاية البرنامج.
- **محاكاة ثلاثية الأبعاد مغلقة الحلقة + توأم رقمي `STL`:**
  - يعيد التطبيق قراءة وتشغيل **نص الـ G-code الفعلي المُصدَّر سطراً بسطر** داخل مشهد `Three.js` مع إمكانية تحميل مجسمات `.stl` الحقيقية للظرف الأمامي والخلفي ورأس القطع (`frontChuck`, `rearChuck`, `head`, `steadyRest`, `enclosure`).
- **تعشيش قضبان `6 متر` وتسعير بالجنيه المصري (`EGP`):**
  - حساب عدد القضبان المطلوبة ونسبة الهدر بخوارزمية `First-Fit-Decreasing`، وتصدير جدول قطع Excel `.csv` وورقة تشغيل ثنائية اللغة (عربي / إنجليزي) مختومة ببصمة `CRC32-FNV`.

<p align="center">
  <img src="../assets/ui-showcase.svg" alt="واجهة تطبيق TubeCAM الصناعية" width="100%" />
</p>

---

## البدء السريع (اختر طريقة واحدة)

### 1. على هاتف أو تابلت أندرويد (مباشرة داخل الورشة)

- حمّل ملف `tubecam-v0.2.0-*-debug.apk` (`3.80 MiB`) من صفحة [**الإصدارات Releases**](https://github.com/Yousif5991-max/tubecam/releases/latest).
- ثبّت التطبيق وافتحه (يعمل بالكامل في وضع الطيران بدون إنترنت).
- اختر أحد قوالب **ورش مصر `6 متر`** (`2 kW` أو `3 kW` أو `6 kW`) أو استورد ملف `.step`، راجع المحاكاة في تبويب **Simulate**، ثم احفظ ملف `.cnc` أو `.nc` مباشرة في مجلد `Downloads` لنقله بفلاشة USB إلى الماكينة.

### 2. على كمبيوتر Windows أو Linux أو macOS بدون إنترنت

- حمّل ملف `tubecam-pc-offline.zip` (`3.40 MiB`) من [**Releases**](https://github.com/Yousif5991-max/tubecam/releases/latest) وفك الضغط عنه.
- على **Windows:** اضغط مرتين على `START-WINDOWS.bat`.
- على **Linux / macOS:** شغّل `./START-LINUX-MAC.sh`.

### 3. البناء والاختبار من الكود المصدري (للمطورين)

```bash
git clone https://github.com/Yousif5991-max/tubecam.git
cd tubecam
npm ci --include=optional --ignore-scripts
npm test
npm run build:occt
```

---

## الحدود الهندسية الصادقة وقائمة فحص الورشة

- **ما يدعمه التطبيق بدقة:** استيراد `STEP` / `IGES` / `BREP` بدون إنترنت، حساب مسارات القطع خماسية المحاور وتعويض عرض الشعاع (`Kerf`)، إخراج `.cnc` و`.nc` مفحوصين بـ `105` اختبارات آلية، ومحاكاة التصادم مع مجسمات `.stl`.
- **ما لا يدّعيه التطبيق:**
  - لا يقرأ ملفات SolidWorks المغلقة `.sldprt` مباشرة (احفظ الملف من SolidWorks بصيغة `STEP AP214` أولاً).
  - لا يولّد ملفات Friendess الثنائية المغلقة `.zx` أو `.lxds` (يستخدم `.nc` القياسي + ملف JSON مفتوح).
  - تقديرات الحرارة والخبث (`analytical-v1`) هي مؤشرات هندسية سريعة وليست محاكاة عناصر محدودة `CFD/FEA`.
- **قبل أي قطع فعلي بالليزر:** طبّق جميع خطوات [**قائمة فحص السلامة الميدانية (`25% Feed Laser-OFF Dry Run`)**](../STARFIRE_SHOP_FLOOR_CHECKLIST.md).

---

## الرخصة والوثائق الإضافية

- **المعمارية البرمجية:** [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md)
- **المعادلات الهندسية والرياضية:** [`docs/MATH_REFERENCE.md`](../MATH_REFERENCE.md)
- **صحيفة البيانات التفاعلية:** [`docs/datasheet.html`](../datasheet.html)
- **العينات الجاهزة:** [`samples/`](../../samples/)
- **الرخصة:** مفتوح المصدر بموجب رخصة [**MIT**](../../LICENSE).

</div>
