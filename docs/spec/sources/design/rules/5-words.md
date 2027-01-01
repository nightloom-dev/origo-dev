# Слова

Интерфейс говорит по-английски, короткими предложениями с точкой в конце. По любой фразе понятно, кто говорит.

## Кто говорит

| Кто | Как начинается | Краска |
| --- | --- | --- |
| Сервер | The server says… | `olive` |
| Чек, файл, сайт, рынок, сервис имён | The receipt says… The file says… The site says… The market says… | `olive` |
| Устройство за работой | Your device is checking… | `ultramarine` |
| Устройство закончило | Your device checked… | `proven` |
| Устройство поймало ложь | Your device could verify only… Your device found no such payment. | `proven` |
| Уже доказано, сервер больше не нужен | This address holds… This much NOID was paid. | `proven` |

## Как писать

- Фраз над числом две, в каждой не больше двух строк. Строку разбивай там, где в речи пауза.
- Само число во фразе не повторяй, оно стоит ниже: «this much NOID», «in this many blocks». Исключение – ложь: там нужны оба значения.
- Простые слова и глагол: «The nodes threw its block away in September.»
- Говори, чего не знаешь: «One could still be hidden.»
- Ложь описывай фактом, без тревоги. Не пиши «fraud detected», «warning», «failed».
- Без восклицаний, капса, эмодзи и рекламы. Слов «secure», «trustless», «seamless» нет.
- Показывай только измеренное: время, размер доказательства, модель устройства.

## Словарь

| Слово | Что значит | Чего вместо него не пиши |
| --- | --- | --- |
| check, checked | Работа устройства: «Your device checked every slot.» | validate, sync, confirm |
| prove, proven | Можно ли это доказать и доказано ли: «Nobody can prove a price.» | guarantee, secure |
| the server says | Слово сервера, ещё не проверенное | according to, unverified |
| your device, my iPhone | Проверяет вещь в руках у человека | client, browser, app |
| an ordinary client | Программа, которая верит серверу на слово | Названия чужих продуктов |
| place | Адрес или контракт: всё, где лежат NOID пользователя | account |
| slot, state root, block | Слова сети Parano1d, они остаются как есть | UTXO, leaf, height |
| NOID | Валюта. Всегда после числа и без s | tokens: токены – другое, у них своя таблица |

## Числа и даты

| Что | Вид |
| --- | --- |
| Сумма | 126 750 NOID |
| Блок | block 486 325 |
| День | 15 January; с годом, если он важен: 3 September 2026 |
| Время | 15 January, 09:41 |
| Срок | 31 minutes, 3 days 7 hours |
| Размер и время работы | 412 KB, 1.9 s, 4 ms |
| Доля | 41.2%, для мелких 0.72% |
| Адрес | `o1zdnc9e…qhnp3t`, целиком только там, где его сверяют |
| Хеш | `b369d7…a7bf25` |

Тысячи, число и единицу соединяй неразрывным пробелом. Дробь отделяй точкой, как в английском.

## Кнопки, поля, ошибки

- Кнопка – глагол и предмет, от одного до пяти слов: «Show the proof», «Watch it», «Take it out of my portfolio». Слов «OK», «Submit» и «Learn more» нет.
- Поле говорит, что в него написать: «Paste an address, @name or receipt». На телефоне короче: «Address, @name, receipt».
- Ошибка говорит, как должно быть: «An address begins with o1 and has 56 letters.» Слов «Invalid» и «Error» нет.
- Заголовок таблицы – подпись или вопрос: «Places», «Who tells the truth right now?»
