GEMINI CONVERSATION EXPORTER v0.3.16 — CHROMIUM BUILD

Предназначение
Този пакет е за Chromium-базирани настолни браузъри, включително Brave и Vivaldi. Използва Manifest V3 и потвърдената Chromium v0.3.11 база с добавена автоматична BG/EN локализация във v0.3.12, с Chromium manifest и подобрено откриване на HTML Preview. Връзките са обикновени Gemini HTTPS адреси; браузърът по подразбиране на операционната система определя в кой браузър се отварят.

ИНСТАЛИРАНЕ В BRAVE
1. Разархивирай целия ZIP в постоянна папка.
2. Отвори brave://extensions.
3. Включи Developer mode.
4. Натисни Load unpacked.
5. Посочи папката Gemini-Conversation-Exporter-v0.3.16-Chromium, в която непосредствено се намира manifest.json.
6. Закрепи иконата на Gemini Exporter към лентата, ако е необходимо.

ИНСТАЛИРАНЕ В VIVALDI
1. Разархивирай целия ZIP в постоянна папка.
2. Отвори vivaldi://extensions.
3. Включи Developer mode.
4. Натисни Load unpacked.
5. Посочи папката Gemini-Conversation-Exporter-v0.3.16-Chromium, в която непосредствено се намира manifest.json.
6. Закрепи иконата на Gemini Exporter към лентата, ако е необходимо.

ВАЖНО
- Не избирай самия ZIP файл в Load unpacked; първо го разархивирай.
- Не премествай или изтривай папката след зареждане, защото браузърът зарежда добавката от тази папка.
- Това е непубликуван developer/unpacked build, подписан/публикуван в Chrome Web Store не е.
- Ако Brave или Vivaldi показва предупреждение за Developer mode / unpacked extension, това е очаквано за тестова инсталация.

УПОТРЕБА
1. Отвори Gemini разговор и изчакай съобщенията, които искаш да експортираш, да се визуализират.
2. Натисни иконата на Gemini Exporter.
3. Натисни „Заснеми текущия разговор“.
4. Избери HTML, PDF или Word (DOCX).
5. HTML/DOCX се записват чрез временната помощна страница и Chromium Downloads API. PDF се отваря в отделна временна print страница; използвай диалога на браузъра за Save as PDF.

ФУНКЦИИ И ОГРАНИЧЕНИЯ
- Един самостоятелен HTML файл, без ZIP export.
- PDF с MathML подготовка за математическите формули.
- DOCX с редактируеми OMML формули.
- Връзка към оригиналния Gemini разговор и навигационна връзка към открит HTML Preview.
- Няма file picker за локален оригинален HTML.
- Няма коментарни блокове или коментарни контроли.
- Пълният диагностичен JSON е в popup секцията „Техническа диагностика (само при проблем)“.
- Заснемат се само съобщенията, които вече присъстват във визуализирания DOM.
- Данните се обработват локално; няма telemetry.

ТЕСТОВЕ
Първо провери зареждането и иконата. След това тествай отделно HTML, PDF и DOCX в Brave и Vivaldi. Потвърди запазването на формулите, таблиците, изображенията, галериите, връзките и диагностичния JSON. Реалният Chromium браузърен тест е задължителен — Firefox PASS не доказва автоматично Chromium PASS.

СЪВМЕСТИМОСТ
- Manifest V3.
- Минимална версия Chromium: 99 (за Promise API, използвани от разширението).
- Няма background service worker: не е необходим за текущата popup/content-script/extension-page архитектура.
- Firefox-specific browser_specific_settings не присъства в този пакет.
- Permissions: activeTab, downloads, tabs, storage, unlimitedStorage; host permission за https://gemini.google.com/*.


АВТОМАТИЧЕН BG/EN ИНТЕРФЕЙС (v0.3.16)
- Firefox запазва browser.i18n.getUILanguage() като основен източник на езика. Chromium (Vivaldi/Brave/Chrome/Edge) използва navigator.language, а след това navigator.languages[0], защото диагностиката във Vivaldi доказа, че chrome.i18n.getUILanguage() може да връща `bg`, докато Navigator и видимият интерфейс са `en`. Chromium използва chrome.i18n.getUILanguage() само като резервен източник, следван от getAcceptLanguages()[0].
- Български (`bg`, `bg-*`, включително `bg_BG`) → български интерфейс.
- Английски (`en`, `en-*`) → английски интерфейс.
- Всички останали езици → английски като fallback.
- Popup, PDF helper и download helper изчакват езиковото определяне, за да няма кратко показване или смесване на различни езици.
- Пълният JSON лог записва платформата, избрания източник и до осем езикови кода от предпочитания списък; не записва лични данни.
- Локализирани са popup менюто, статусите, съобщенията, помощните страници, accessibility етикетите, диагностиката и fallback текстовете в DOCX.
- Няма ръчен превключвател и не се записва постоянна езикова настройка. Gemini няма comment blocks или controls.
