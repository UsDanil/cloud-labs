import { Hono } from "hono";                 // маршрути
import { validator } from "hono/validator"; // перевірка параметрів і тіла
import { z } from "zod";                    // опис схем
import { userFromRequest } from "./auth.js"; // uid з ID token або відповідь 401

const PAGE_SIZE = 10;  // «На сторінці» з таблиці варіантів (В01)

const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "дата РРРР-ММ-ДД");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "місяць РРРР-ММ");
const text = z.string().trim().min(1);

// Схеми тіла POST: поля, типи й межі з предметної області.
const Lesson = z.object({
  subject: text,
  class_name: text,
  weekday: z.number().int().min(1).max(5),
  period: z.number().int().min(1).max(8),
  room: text,
  elective: z.boolean(),
  owner_uid: z.string().optional(),   // значення бере сервер з токена
});
const Substitution = z.object({ on_date: date, substitute: text, reason: text });

// Схеми параметрів адреси; coerce перетворює рядок з адреси на число, default підставляє значення без параметра.
const ListQuery = z.object({
  class_name: text,
  weekday: z.coerce.number().int().min(1).max(5),
  limit: z.coerce.number().int().min(1).max(100).default(PAGE_SIZE),
  offset: z.coerce.number().int().min(0).default(0),
  // Другий спосіб поділу на сторінки (курсор): "<period>.<id>" останнього запису попередньої сторінки.
  after: z.string().regex(/^\d+\.\d+$/, "курсор <period>.<id>").optional(),
});
const StatsQuery = z.object({
  weekday: z.coerce.number().int().min(1).max(5),
  lesson_id: z.coerce.number().int().optional(),   // статистика одного уроку; доступ перевіряється як до уроку
});
const SubstitutionsQuery = z.object({ month: month.optional() });

// Перевірка за схемою; на помилку відповідь 400 з назвою першого неправильного поля.
const valid = (target, schema) => validator(target, (value, c) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    return c.json({ error: `${issue.path.join(".") || "тіло"}: ${issue.message}` }, 400);
  }
  return result.data;
});

const app = new Hono();  // c.env: прив'язка DB і змінна FIREBASE_API_KEY

// Відповідь залежить від того, хто питає, тому кеш її не зберігає.
app.use("*", async (c, next) => {
  await next();
  c.res.headers.set("cache-control", "no-store");
});

// Автентифікація: кожен маршрут API лише з дійсним ID token.
app.use("/api/*", async (c, next) => {
  const user = await userFromRequest(c.req.raw, c.env);
  if (!user.uid) return c.json({ error: user.error }, user.status);
  c.set("uid", user.uid);
  await next();
});

// Модератор: uid є в таблиці roles з роллю moderator.
app.use("/api/*", async (c, next) => {
  const role = await c.env.DB.prepare("SELECT role FROM roles WHERE uid = ?").bind(c.get("uid")).first();
  c.set("moderator", role?.role === "moderator");
  await next();
});

// Авторизація («власник + модератор»): 404 — уроку немає, 403 — чужий, null — доступ є.
const deny = (c, lesson) => (!lesson ? c.json({ error: "уроку немає" }, 404)
  : lesson.owner_uid === c.get("uid") || c.get("moderator") ? null
  : c.json({ error: "чужий урок" }, 403));
const getLesson = (c, id = c.req.param("id")) => c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first();

// Запит 1: уроки заданого класу в заданий день, сортування за period за зростанням.
// Сторінки зі зсувом (offset) або курсором (after); id додано до порядку, щоб він був однозначним.
app.get("/api/lessons", valid("query", ListQuery), async (c) => {
  const q = c.req.valid("query");
  // лише свої уроки; модератор (OR 1) бачить усі
  let sql = "SELECT * FROM lessons WHERE class_name = ? AND weekday = ? AND (owner_uid = ? OR ?)";
  const args = [q.class_name, q.weekday, c.get("uid"), c.get("moderator") ? 1 : 0];
  if (q.after) {
    const [period, id] = q.after.split(".").map(Number);
    sql += " AND (period, id) > (?, ?) ORDER BY period, id LIMIT ?";
    args.push(period, id, q.limit);
  } else {
    sql += " ORDER BY period, id LIMIT ? OFFSET ?";
    args.push(q.limit, q.offset);
  }
  const r = await c.env.DB.prepare(sql).bind(...args).all();   // значення заміщують знаки ? по порядку
  c.header("x-read-count", String(r.meta.rows_read));
  const full = r.results.length === q.limit;                   // повна сторінка: далі можуть бути ще записи
  const last = r.results.at(-1);
  return c.json({
    items: r.results,
    next_offset: full && !q.after ? q.offset + q.limit : null,
    next_after: full ? `${last.period}.${last.id}` : null,
  });
});

// Запит 2: кількість факультативів у заданий день тижня серед доступних уроків (модератор — усіх).
app.get("/api/lessons/stats", valid("query", StatsQuery), async (c) => {
  const { weekday, lesson_id } = c.req.valid("query");
  if (lesson_id !== undefined) {
    const denied = deny(c, await getLesson(c, lesson_id));
    if (denied) return denied;
  }
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS lessons, COALESCE(SUM(elective), 0) AS electives
     FROM lessons WHERE weekday = ? AND (owner_uid = ? OR ?) AND (? IS NULL OR id = ?)`
  ).bind(weekday, c.get("uid"), c.get("moderator") ? 1 : 0, lesson_id ?? null, lesson_id ?? null).first();
  return c.json({ weekday, electives: row.electives, lessons: row.lessons });
});

app.get("/api/lessons/:id", async (c) => {
  const lesson = await getLesson(c);
  return deny(c, lesson) ?? c.json(lesson);
});

// Запит 3: заміни уроку за заданий місяць (без параметра всі), від найранішої.
// Межі місяця: від "2026-10" включно до date('2026-10-01', '+1 month') = "2026-11-01" невключно.
app.get("/api/lessons/:id/substitutions", valid("query", SubstitutionsQuery), async (c) => {
  const denied = deny(c, await getLesson(c));
  if (denied) return denied;
  const { month } = c.req.valid("query");
  const r = month
    ? await c.env.DB.prepare(
        `SELECT * FROM substitutions WHERE lesson_id = ? AND on_date >= ? AND on_date < date(? || '-01', '+1 month')
         ORDER BY on_date, id`
      ).bind(c.req.param("id"), month, month).all()
    : await c.env.DB.prepare("SELECT * FROM substitutions WHERE lesson_id = ? ORDER BY on_date, id")
        .bind(c.req.param("id")).all();
  return c.json({ items: r.results });
});

// RETURNING * повертає створений рядок разом з id, який призначила база даних.
app.post("/api/lessons", valid("json", Lesson), async (c) => {
  const b = c.req.valid("json");
  // owner_uid лише з токена; інший у тілі — спроба створити запис від чужого імені
  if (b.owner_uid !== undefined && b.owner_uid !== c.get("uid")) return c.json({ error: "owner_uid не ваш" }, 403);
  const row = await c.env.DB.prepare(
    `INSERT INTO lessons (subject, class_name, weekday, period, room, elective, owner_uid)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(b.subject, b.class_name, b.weekday, b.period, b.room, b.elective ? 1 : 0, c.get("uid")).first();
  return c.json(row, 201);
});

app.post("/api/lessons/:id/substitutions", valid("json", Substitution), async (c) => {
  const denied = deny(c, await getLesson(c));
  if (denied) return denied;
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    "INSERT INTO substitutions (lesson_id, on_date, substitute, reason) VALUES (?, ?, ?, ?) RETURNING *"
  ).bind(c.req.param("id"), b.on_date, b.substitute, b.reason).first();
  return c.json(row, 201);
});

// Зміна уроку: той самий deny, що й для читання; власник не змінюється.
app.patch("/api/lessons/:id", valid("json", Lesson.partial()), async (c) => {
  const denied = deny(c, await getLesson(c));
  if (denied) return denied;
  const { owner_uid, ...b } = c.req.valid("json");
  const cols = Object.keys(b);                       // лише поля схеми Lesson
  if (!cols.length) return c.json({ error: "немає полів для зміни" }, 400);
  const values = Object.values(b).map((v) => (typeof v === "boolean" ? Number(v) : v));
  const row = await c.env.DB.prepare(`UPDATE lessons SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE id = ? RETURNING *`)
    .bind(...values, c.req.param("id")).first();
  return c.json(row);
});

// Методи, яких в API немає: 405. Невідома адреса: 404.
app.on(["PUT", "DELETE"], "/api/*", (c) => c.json({ error: "метод не підтримується" }, 405));
app.notFound((c) => c.json({ error: "адреси немає" }, 404));

export default app;  // Hono сам є обробником fetch для Cloudflare
