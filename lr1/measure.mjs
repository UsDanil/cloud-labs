const base = process.argv[2] ?? "http://localhost:8787";
const q = `/api/lessons?class_name=${encodeURIComponent("7-А")}&weekday=1&limit=10`;
const get = async (path) => {
  const r = await fetch(base + path);
  return { reads: Number(r.headers.get("x-read-count")), body: await r.json() };
};
const offset = [], cursor = [];
for (let o = 0; o < 50; o += 10) offset.push((await get(`${q}&offset=${o}`)).reads);
let after = null;
for (let p = 0; p < 5; p++) {
  const r = await get(after ? `${q}&after=${after}` : q);
  cursor.push(r.reads);
  after = r.body.next_after;
  if (!after) { for (let k = p + 1; k < 5; k++) cursor.push("-"); break; }
}
console.log(`offset: ${offset.join(", ")}`);
console.log(`cursor: ${cursor.join(", ")}`);
