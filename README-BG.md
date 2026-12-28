# Gemini Conversation Exporter

<!-- PUBLIC-RELEASE-LINK -->

## Source and downloads

This repository contains the curated, browsable source. Versioned packages and release notes are available on the [GitHub Releases page](https://github.com/BlKB1/Gemini-Conversation-Exporter-Public/releases).

Независимо браузърно разширение с AI-assisted разработка за експортиране на разговори от Gemini и визуализирани генерирани фигури в HTML, PDF и DOCX.

> Неофициален community проект. Не е свързан с Google и не е одобрен или спонсориран от Google.

## Версии

| Браузър | Версия | Канал |
|---|---:|---|
| Firefox | 0.3.15 | Mozilla Add-ons (AMO) |
| Chromium-базирани браузъри | 0.3.16 | Chrome Web Store (CWS) |

Това са различни платформени пакети. Firefox 0.3.15 не трябва да се означава като Chromium версия, нито Chromium 0.3.16 като Firefox версия.

## Възможности

- Експорт в HTML, PDF и редактиируем DOCX.
- Български и английски интерфейс.
- Запазване на поддържан текст, таблици, код, изображения и генерирани фигури.
- Редактиируеми OMML формули, когато има валиден MathML.
- Връзки към оригиналния разговор и навигация до поддържани HTML Preview съобщения.
- Локална обработка в браузъра.

## Как се извличат изображенията

Gemini използва визуализирания DOM на разговора и достъпния open Shadow DOM, както и поддържани image елементи, data/blob адреси, CSS background изображения и достъпно canvas съдържание. Това е различен подход от вложените MCP iframe-и при Claude.

## Разработка с AI (vibe coding)

ChatGPT е генерирал значителна част от имплементацията, тестовите и документационните чернови. Човешкият поддържащ е определял целите, преглеждал е промените, докладвал е регресии, провеждал е реалните браузърни тестове и е приемал версиите.

## Благодарности и произход на кода

Проверените пакети не съдържат външни JavaScript библиотеки или копиран външен exporter модул. DOCX math функционалността използва вътрешно повторно използване на собствения MathML-to-OMML engine и DOCX writer от ChatGPT Conversation Exporter. Това е описано в [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Поверителност и лиценз

Извличането и генерирането на документи се извършват локално в браузъра. Не качвайте лични разговори, cookies или токени в Issues. Проектът запазва MIT лиценза, който вече присъства в пакетите Firefox 0.3.15 и Chromium 0.3.16; предишно предоставените права не могат да бъдат отнети със задна дата.
