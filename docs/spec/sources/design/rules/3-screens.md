# Экраны

Каждый экран отвечает на один вопрос, и все они устроены одинаково. Готовая часть для любого – `Screen`.

## Из чего состоит экран

1. Две фразы (`Words`). Слева то, что сказал сервер, справа то, что сделало устройство.
2. Число (`BigNumber`). Это ответ на вопрос экрана.
3. Пять фактов (`Facts`). Они нужны, чтобы поверить числу или принять решение. Последний обычно говорит, на каком блоке это увидели.
4. Доказательство (`Proof`). Закрыто, пока не попросят.
5. Таблица (`Rows`). Показывает, из чего сложилось число. Над ней строка: слева заголовок, справа действия.
6. Под таблицей поле «добавить ещё», ниже «Take it with you»: то, что можно унести с собой.

## Какие экраны есть

| Экран | Вопрос | Большое число | Пять фактов |
| --- | --- | --- | --- |
| Check, `#check` | Is this the real chain, and is this its last block? | Последний блок | State root, Tip header, Proof of work, History proof, Genesis |
| Portfolio, `#portfolio` | How much do I have? | Сумма всех адресов и контрактов | Worth now, Show in, Check, Slots, Seen at |
| Receipts, `#receipts` | Was it paid? | Сумма чека | Paid to, Paid on, Block, Do nodes still have it?, Checked in |
| Vaults, Funds, `#vaults` | How much do the funds keep locked, and until when? | Сумма двух замков | Opens at, That is about, Still to go, Moved since the lock, Seen at |
| Vaults, Exchange, `#vaults-exchange` | How much lies on the exchange? | Всё, что держит биржа | Hot wallet, On deposit addresses, Addresses checked, Whose they are, Seen at |
| Vaults, Pools, `#vaults-pools` | Who finds the blocks? | Пять чисел в ряд, каждое шириной в свою долю | Доля каждого пула, под его числом |
| Vaults, Votes, `#vaults-votes` | Are the votes real? | Голоса со страницы хакатона | The site says, Your device proved, Locks looked up, The vote ends, Seen at |
| Lie lab, `#lab` | What happens when a server lies? | Ложное число, которое падает | Вместо фактов пять способов солгать |
| Developers, `#developers` | How do I put it into my program? | Числа нет, на его месте строка кода | Works with, It adds, One answer takes, Licence, Keys it asks for |
| Address, `#address-…` | Whose address is it, what lies there, and is there a trap? | Сумма на адресе | Worth now, First seen, Last moved, Slots, Check |
| Name, `#name-…` | Who is it? | Два числа рядом, если сервисы не согласны | Кому имя даёт каждый сервис |
| Contract, `#contract-…` | When does it open, who gets it, and can anybody else take it? | Сколько блоков осталось | Inside, Opens, Belongs to, Can anyone else take it?, Address |
| Frozen proof, `#proof` | What did these places hold at an old block? | Сумма из файла | Taken on, Block, Slots, State root, Asked |

В меню стоят пять: Portfolio, Receipts, Vaults, Lie lab, Developers. Check открывает логотип, остальное находит поиск.

## Адреса

- У каждого экрана свой адрес, и выбранный ряд тоже в нём: `#receipts-ada`, `#vaults-votes`. Такую ссылку можно отправить другому.
- Всё, что вставили на чужой странице, приходит как `#find-` и текст. Если открыть это нельзя, появляется первый экран, и поиск говорит почему.
- Другой экран закрывает старый слева направо. Вкладки внутри Vaults экран не меняют: то же число переходит в другое.

## Новый экран

1. Запиши вопрос, на который он отвечает, одним предложением. Вопросов два – экранов тоже два.
2. Найди число, которое и есть ответ. Если числа нет, ставь на его место одну строку крупным `code-line`, как на Developers.
3. Напиши обе фразы для каждого состояния: сервер сказал, идёт проверка, доказано, не сошлось, пусто.
4. Выбери пять фактов и про каждый реши, кто это сказал. От этого зависит краска.
5. Разложи число на ряды так, чтобы их сумма была равна ему.
6. Собери доказательство: слева что прислал сервер, справа что проверило устройство.
7. Проверь на телефоне и без сети.

Образец с готовым кодом – часть `Screen`. В дашборде экраны лежат в `app/screens/`, общий лист – в `app/sheet.js`.

## Что уходит из приложения

| Что | Вид | Часть |
| --- | --- | --- |
| Карточка для X | Картинка 1200×675 | `ShareCard` |
| Сертификат | Страница A4, PDF | `Certificate` |
| Чек или баланс | Одна страница HTML, открывается без сети | `SavedPage` |
| Кнопка для чужого сайта | Строка с буквой «o» | `Badge` |
| Замороженное доказательство, таблица для налогов, файл хранилища | `.json`, `.csv`, `.noidvault` | Вида не имеют |
