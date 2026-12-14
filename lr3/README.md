# ЛР3. Від функції до контейнера

Варіант **В01 — «Шкільний розклад»**. API з ЛР2 (Hono, zod, SQLite) як контейнер на Render. Модель доступу: **власник + модератор**.

Сервіс: https://lr3-schedule.onrender.com (перевірка стану: `/readyz`).

Значення картки (порт, шлях перевірки стану, параметр Remote Config) — у `config.env`. Секрет `GCP_SA_KEY` — лише в `.dev.vars` і змінних середовища Render.

Кожен запит до `/api/*` несе `Authorization: Bearer <ID token>` (Firebase Authentication). `owner_uid` береться лише з перевіреного токена. Модератор — uid зі змінної `MODERATOR_UIDS`.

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

## Запуск без Docker

```powershell
npm install
```

```powershell
node --env-file=config.env --env-file=.dev.vars server.mjs
```

```powershell
node check2.mjs http://127.0.0.1:8081 <apiKey>
```
