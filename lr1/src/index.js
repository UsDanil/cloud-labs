import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

const PAGE_SIZE = 10;
const MAX_AGE = 120;

const date = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "дата РРРР-ММ-ДД");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "місяць РРРР-ММ");
const text = z.string().trim().min(1);

const Lesson = z.object({
  subject: text,
  class_name: text,
  weekday: z.number().int().min(1).max(5),
  period: z.number().int().min(1).max(8),
  room: text,
  elective: z.boolean(),
});
const Substitution = z.object({ on_date: date, substitute: text, reason: text });

const ListQuery = z.object({
  class_name: text,
  weekday: z.coerce.number().int().min(1).max(5),
  limit: z.coerce.number().int().min(1).max(100).default(PAGE_SIZE),
  offset: z.coerce.number().int().min(0).default(0),
  after: z.string().regex(/^\d+\.\d+$/, "курсор <period>.<id>").optional(),
});
const StatsQuery = z.object({ weekday: z.coerce.number().int().min(1).max(5) });
const SubstitutionsQuery = z.object({ month: month.optional() });

const valid = (target, schema) => validator(target, (value, c) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    return c.json({ error: `${issue.path.join(".") || "тіло"}: ${issue.message}` }, 400);
  }
  return result.data;
});

async function sameToken(given, secret) {
  const enc = new TextEncoder();
  const a = enc.encode(given), b = enc.encode(secret);
  if (a.byteLength !== b.byteLength) return !crypto.subtle.timingSafeEqual(b, b);
  return crypto.subtle.timingSafeEqual(a, b);
}

const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  if (c.req.method === "GET" && c.res.status === 200) c.res.headers.set("cache-control", `max-age=${MAX_AGE}`);
});

app.post("/api/*", async (c, next) => {
  const m = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "");
  if (!c.env.ADMIN_TOKEN || !m || !(await sameToken(m[1], c.env.ADMIN_TOKEN))) {
    return c.json({ error: "потрібен токен" }, 401);
  }
  await next();
});

app.get("/api/lessons", valid("query", ListQuery), async (c) => {
  const q = c.req.valid("query");
  let sql = "SELECT * FROM lessons WHERE class_name = ? AND weekday = ?";
  const args = [q.class_name, q.weekday];
  if (q.after) {
    const [period, id] = q.after.split(".").map(Number);
    sql += " AND (period, id) > (?, ?) ORDER BY period, id LIMIT ?";
    args.push(period, id, q.limit);
  } else {
    sql += " ORDER BY period, id LIMIT ? OFFSET ?";
    args.push(q.limit, q.offset);
  }
  const r = await c.env.DB.prepare(sql).bind(...args).all();
  c.header("x-read-count", String(r.meta.rows_read));
  const full = r.results.length === q.limit;
  const last = r.results.at(-1);
  return c.json({
    items: r.results,
    next_offset: full && !q.after ? q.offset + q.limit : null,
    next_after: full ? `${last.period}.${last.id}` : null,
  });
});

app.get("/api/lessons/stats", valid("query", StatsQuery), async (c) => {
  const { weekday } = c.req.valid("query");
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS lessons, COALESCE(SUM(elective), 0) AS electives
     FROM lessons WHERE weekday = ?`
  ).bind(weekday).first();
  return c.json({ weekday, electives: row.electives, lessons: row.lessons });
});

const getLesson = (c) => c.env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(c.req.param("id")).first();

app.get("/api/lessons/:id", async (c) => {
  const lesson = await getLesson(c);
  return lesson ? c.json(lesson) : c.json({ error: "уроку немає" }, 404);
});

app.get("/api/lessons/:id/substitutions", valid("query", SubstitutionsQuery), async (c) => {
  if (!(await getLesson(c))) return c.json({ error: "уроку немає" }, 404);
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

app.post("/api/lessons", valid("json", Lesson), async (c) => {
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    `INSERT INTO lessons (subject, class_name, weekday, period, room, elective)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(b.subject, b.class_name, b.weekday, b.period, b.room, b.elective ? 1 : 0).first();
  return c.json(row, 201);
});

app.post("/api/lessons/:id/substitutions", valid("json", Substitution), async (c) => {
  if (!(await getLesson(c))) return c.json({ error: "уроку немає" }, 404);
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    "INSERT INTO substitutions (lesson_id, on_date, substitute, reason) VALUES (?, ?, ?, ?) RETURNING *"
  ).bind(c.req.param("id"), b.on_date, b.substitute, b.reason).first();
  return c.json(row, 201);
});

app.on(["PUT", "PATCH", "DELETE"], "/api/*", (c) => c.json({ error: "метод не підтримується" }, 405));
app.notFound((c) => c.json({ error: "адреси немає" }, 404));

export default app;
