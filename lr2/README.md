# ЛР2. Ідентичність і доступ

Варіант **В01 — «Шкільний розклад»**. Cloudflare Workers + D1, JavaScript (Hono, zod). Модель доступу: **власник + модератор**.

- API: https://lr1-schedule.lr1.workers.dev
- Вхід: https://lr1-schedule.lr1.workers.dev/login

Кожен запит до `/api/*` несе `Authorization: Bearer <ID token>` (Firebase Authentication). `owner_uid` береться лише з перевіреного токена. Заміни належать власнику уроку. Модератор — uid у таблиці `roles`, яку змінює лише власник проєкту. Кожна відповідь API має `Cache-Control: no-store`.

## Маршрути та коди

| Маршрут | Без токена | Власник | Інший користувач | Модератор |
|---|---|---|---|---|
| GET `/api/lessons` (запит 1) | 401 | 200, свої | 200, без чужих | 200, усі |
| GET `/api/lessons/stats?weekday=` | 401 | 200, по своїх | 200, без чужих | 200, по всіх |
| GET `/api/lessons/stats?weekday=&lesson_id=` | 401 | 200 | 403 | 200 |
| GET `/api/lessons/:id` | 401 | 200 | 403 | 200 |
| GET `/api/lessons/:id/substitutions` | 401 | 200 | 403 | 200 |
| POST `/api/lessons` | 401 | 201 | 201 (свій запис) | 201 |
| POST `/api/lessons/:id/substitutions` | 401 | 201 | 403 | 201 |
| PATCH `/api/lessons/:id` | 401 | 200 | 403 | 200 |
| PUT, DELETE `/api/*` | 401 | 405 | 405 | 405 |

Неіснуючий запис — 404. `owner_uid` іншого користувача в тілі POST — 403. Записи з ЛР1 не мають власника, тому їх бачить лише модератор.

Запит 2 варіанта рахує уроки за днем тижня і не прив’язаний до запису, тому статистика обмежена уроками, доступними користувачу; необов’язковий `lesson_id` звужує її до одного уроку з тією самою перевіркою доступу.

## Запуск

```powershell
npm install
```

```powershell
npx wrangler d1 execute lr1-db --local --file=schema-lr2.sql
```

```powershell
npx wrangler dev
```

```powershell
node check2.mjs http://localhost:8787 <apiKey>
```
