const base = (process.argv[2] ?? "http://localhost:8787").replace(/\/$/, "");
const TOKEN = process.env.ADMIN_TOKEN;
const MAX_AGE = 120, PAGE_SIZE = 10;
const CLASS = "7-А", DAY = 1;

let passed = 0, failed = 0;
const ok = (name, cond, info = "") => {
  if (cond) passed++; else failed++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`);
};
async function req(method, path, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { }
  return { status: r.status, cc: r.headers.get("cache-control"), reads: r.headers.get("x-read-count"), json };
}
const list = (q) => `/api/lessons?class_name=${encodeURIComponent(CLASS)}&weekday=${DAY}${q}`;

console.log(`Перевірка ${base}\n`);

const all = await req("GET", list("&limit=100"));
const full = await req("GET", list(""));
ok("запит 1 без limit: 200 і розмір сторінки за замовчуванням", full.status === 200 && full.json.items.length === Math.min(PAGE_SIZE, all.json.items.length), `items=${full.json?.items?.length}`);
ok(`запит 1: Cache-Control max-age=${MAX_AGE}`, full.cc === `max-age=${MAX_AGE}`, full.cc);
ok("запит 1: заголовок x-read-count", full.reads !== null && Number(full.reads) >= 0, `x-read-count=${full.reads}`);
const items = all.json.items;
ok("запит 1: лише заданий клас і день", items.every((x) => x.class_name === CLASS && x.weekday === DAY), `записів=${items.length}`);
ok("запит 1: порядок за period за зростанням", items.every((x, i) => i === 0 || items[i - 1].period <= x.period));
const p1 = await req("GET", list("&limit=2"));
const p2 = await req("GET", list(`&limit=2&offset=${p1.json.next_offset}`));
const ids = [...p1.json.items, ...p2.json.items].map((x) => x.id);
ok("запит 1: дві сторінки поспіль без повторів і пропусків", p1.json.next_offset === 2 && JSON.stringify(ids) === JSON.stringify(items.slice(0, 4).map((x) => x.id)), `ids=${ids.join(",")}`);
const c2 = await req("GET", list(`&limit=2&after=${p1.json.next_after}`));
ok("запит 1: курсор after дає ту саму другу сторінку", JSON.stringify(c2.json.items.map((x) => x.id)) === JSON.stringify(p2.json.items.map((x) => x.id)), `after=${p1.json.next_after}`);
const last = await req("GET", list(`&limit=100&offset=${items.length}`));
ok("запит 1: остання сторінка має next_offset null", last.status === 200 && last.json.items.length === 0 && last.json.next_offset === null);
const none = await req("GET", "/api/lessons?class_name=" + encodeURIComponent("11-Я") + "&weekday=5");
ok("запит 1: параметр без записів — 200 і порожній список", none.status === 200 && none.json.items.length === 0);
ok("запит 1 без обов'язкових параметрів: 400", (await req("GET", "/api/lessons?limit=2")).status === 400);
ok("запит 1 з weekday=9: 400", (await req("GET", list("").replace(`weekday=${DAY}`, "weekday=9"))).status === 400);

const s = await req("GET", `/api/lessons/stats?weekday=${DAY}`);
const expected = (await req("GET", `/api/lessons?class_name=${encodeURIComponent(CLASS)}&weekday=${DAY}&limit=100`)).json.items;
ok("запит 2: 200 з кількістю факультативів", s.status === 200 && typeof s.json.electives === "number" && s.json.electives >= expected.filter((x) => x.elective).length, JSON.stringify(s.json));
const s0 = await req("GET", "/api/lessons/stats?weekday=5");
ok("запит 2 для дня без уроків: кількість 0", s0.status === 200 && s0.json.electives === 0 && s0.json.lessons === 0, JSON.stringify(s0.json));
ok("запит 2 без параметра: 400", (await req("GET", "/api/lessons/stats")).status === 400);

const id = items[0].id;
const one = await req("GET", `/api/lessons/${id}`);
ok("GET /api/lessons/:id: 200", one.status === 200 && one.json.id === id && one.cc === `max-age=${MAX_AGE}`);
ok("GET відсутнього запису: 404", (await req("GET", "/api/lessons/999999")).status === 404);
const subs = await req("GET", `/api/lessons/${id}/substitutions`);
ok("запит 3 без параметра: усі заміни уроку", subs.status === 200 && subs.json.items.every((x) => x.lesson_id === id), `замін=${subs.json?.items?.length}`);
const m = subs.json.items[0]?.on_date.slice(0, 7) ?? "2026-09";
const subsM = await req("GET", `/api/lessons/${id}/substitutions?month=${m}`);
ok(`запит 3 за місяць ${m}: лише цей місяць`, subsM.status === 200 && subsM.json.items.length > 0 && subsM.json.items.every((x) => x.on_date.startsWith(m)), `замін=${subsM.json?.items?.length}`);
ok("запит 3 з місяцем без замін: порожній список", (await req("GET", `/api/lessons/${id}/substitutions?month=2020-01`)).json.items.length === 0);
ok("запит 3 з неправильним місяцем: 400", (await req("GET", `/api/lessons/${id}/substitutions?month=жовтень`)).status === 400);
ok("запит 3 для відсутнього уроку: 404", (await req("GET", "/api/lessons/999999/substitutions")).status === 404);

const lesson = { subject: "Хімія", class_name: "9-В", weekday: 2, period: 3, room: "204", elective: false };
ok("POST без токена: 401", (await req("POST", "/api/lessons", { body: lesson })).status === 401);
ok("POST з неправильним токеном: 401", (await req("POST", "/api/lessons", { body: lesson, token: "x".repeat(43) })).status === 401);
if (TOKEN) {
  ok("POST з полем не того типу (weekday рядком): 400", (await req("POST", "/api/lessons", { body: { ...lesson, weekday: "2" }, token: TOKEN })).status === 400);
  ok("POST без поля (room): 400", (await req("POST", "/api/lessons", { body: { ...lesson, room: undefined }, token: TOKEN })).status === 400);
  ok("POST з weekday поза межами 1…5: 400", (await req("POST", "/api/lessons", { body: { ...lesson, weekday: 7 }, token: TOKEN })).status === 400);
  ok("POST заміни з датою не того формату: 400", (await req("POST", `/api/lessons/${id}/substitutions`, { body: { on_date: "01.10.2026", substitute: "А", reason: "Б" }, token: TOKEN })).status === 400);
  ok("POST заміни для відсутнього уроку: 404", (await req("POST", "/api/lessons/999999/substitutions", { body: { on_date: "2026-10-01", substitute: "А", reason: "Б" }, token: TOKEN })).status === 404);
} else {
  console.log("SKIP  перевірки POST з токеном (немає ADMIN_TOKEN)");
}

ok("DELETE: 405", (await req("DELETE", `/api/lessons/${id}`)).status === 405);
ok("PUT: 405", (await req("PUT", `/api/lessons/${id}`)).status === 405);

console.log(`\nРазом: ${passed} пройдено, ${failed} не пройдено`);
process.exitCode = failed ? 1 : 0;
