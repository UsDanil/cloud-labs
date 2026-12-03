# ЛР1. Безсерверний HTTP API з керованою базою даних

Варіант **В01 — «Шкільний розклад»**. Платформа: Cloudflare Workers + Cloudflare D1. Мова: JavaScript (Hono, zod).

Параметри ЛР1: записів 30, на сторінці 10, `Cache-Control: max-age=120`.

**Адреса API:** https://lr1-schedule.lr1.workers.dev

## Сутності

`lessons` — урок у розкладі: `subject` (рядок), `class_name` (рядок), `weekday` (ціле 1…5, 1 — понеділок),
`period` (ціле 1…8), `room` (рядок), `elective` (логічне, факультатив).

`substitutions` — заміна уроку, `lesson_id → lessons.id`: `on_date` (дата `РРРР-ММ-ДД`), `substitute` (рядок),
`reason` (рядок).

Таблиці й індекси — у [schema.sql](schema.sql). У відповідях логічне поле `elective` має значення `1` або `0` (так його зберігає D1).

## Маршрути

| Метод | Адреса | Параметри | Коди |
|---|---|---|---|
| GET | `/api/lessons` | запит 1: `class_name`, `weekday` (обов'язкові), `limit` (за замовчуванням 10, до 100), `offset` або `after` | 200, 400 |
| GET | `/api/lessons/stats` | запит 2: `weekday` (обов'язковий) | 200, 400 |
| GET | `/api/lessons/:id` | — | 200, 404 |
| GET | `/api/lessons/:id/substitutions` | запит 3: `month` (`РРРР-ММ`, необов'язковий) | 200, 400, 404 |
| POST | `/api/lessons` | тіло JSON з усіма полями уроку; `Authorization: Bearer <ADMIN_TOKEN>` | 201, 400, 401 |
| POST | `/api/lessons/:id/substitutions` | тіло JSON з усіма полями заміни; токен | 201, 400, 401, 404 |
| PUT, PATCH, DELETE | `/api/*` | — | 405 |

Відповіді GET з кодом 200 мають `Cache-Control: max-age=120`; відповідь запиту 1 має `x-read-count` (рядки, які прочитала D1, `meta.rows_read`).

### Запит 1. Уроки заданого класу в заданий день, за `period` за зростанням

```
GET /api/lessons?class_name=7-А&weekday=1&limit=2
{"items":[{"id":4,"subject":"Історія","class_name":"7-А","weekday":1,"period":2,"room":"152","elective":0}, …],
 "next_offset":2,"next_after":"3.8"}
```

Два способи поділу на сторінки:
- **зсув** — наступна сторінка `&offset=<next_offset>`; `next_offset: null` означає кінець;
- **курсор** — наступна сторінка `&after=<next_after>` (`<period>.<id>` останнього запису); `next_after: null` означає кінець.

Порядок `period, id`: при однаковому номері уроку записи впорядковуються за `id`, щоб сторінки не перекривалися.

### Запит 2. Кількість факультативів у заданий день тижня

```
GET /api/lessons/stats?weekday=1
{"weekday":1,"electives":3,"lessons":15}
```

`electives` — кількість уроків з `elective = true` у цей день у всіх класах (кожен урок розкладу рахується окремо,
навіть якщо предмет повторюється); `lessons` — усього уроків у цей день. Для дня без уроків обидва числа 0.

### Запит 3. Заміни уроку за заданий місяць

```
GET /api/lessons/4/substitutions?month=2026-09
{"items":[{"id":7,"lesson_id":4,"on_date":"2026-09-13","substitute":"Ткаченко Р. С.","reason":"хвороба"}]}
```

Місяць — від першого дня включно до першого дня наступного місяця невключно. Без `month` повертаються всі заміни уроку.
Порядок — за `on_date` за зростанням.

## Запуск

```
npm install
npx wrangler d1 execute lr1-db --local --file=schema.sql
npx wrangler dev
node --env-file=.dev.vars seed.mjs http://localhost:8787 30
node --env-file=.dev.vars check.mjs http://localhost:8787
```

`.dev.vars` із секретом `ADMIN_TOKEN` (43 випадкові символи) лежить лише локально й у `.gitignore`;
розгорнутий Worker отримує його командою `npx wrangler secret bulk .dev.vars`.

Файли: `src/index.js` — API; `schema.sql` — таблиці; `seed.mjs` — початкові дані; `req.mjs` — один запит;
`check.mjs` — автоматичні перевірки; `measure.mjs` — `x-read-count` п'яти сторінок двома способами поділу.
