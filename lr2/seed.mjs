// Заповнює базу даних через API: node seed.mjs <адреса API> <кількість записів>
const base = process.argv[2];
const count = Number(process.argv[3] ?? 30);       // «Записів» з таблиці варіантів (В01) — 30
const SUBJECTS = ["Математика", "Українська мова", "Історія", "Фізика", "Англійська мова", "Інформатика", "Біологія"];
const CLASSES = ["7-А", "8-Б"];
const TEACHERS = ["Коваленко О. П.", "Шевчук І. М.", "Бондар Н. В.", "Ткаченко Р. С."];
const REASONS = ["хвороба", "відрядження", "курси підвищення кваліфікації", "олімпіада"];
const two = (n) => String(n).padStart(2, "0");

// POST з ID token зі змінної ID_TOKEN; будь-яка відповідь, крім 201, зупиняє скрипт з текстом помилки.
async function post(path, body) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.ID_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status !== 201) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

// Значення обчислюються з номера запису i, тож дані щоразу однакові.
// Класи й дні по колу дають 4 групи (7-А і 8-Б у понеділок і середу), у кожній чверть записів.
for (let i = 1; i <= count; i++) {
  const lesson = await post("/api/lessons", {
    subject: SUBJECTS[i % SUBJECTS.length],
    class_name: CLASSES[i % 2],
    weekday: Math.floor(i / 2) % 2 === 0 ? 1 : 3,
    period: 1 + (Math.floor(i / 4) % 8),          // 1…8
    room: String(100 + ((i * 13) % 60)),          // кабінети 100…159
    elective: i % 5 === 0,                        // кожен п'ятий урок факультативний
  });
  for (let k = 0; k < 2; k++) {                   // дві заміни на урок
    await post(`/api/lessons/${lesson.id}/substitutions`, {
      on_date: `2026-${two(9 + ((i + k) % 4))}-${two(1 + ((i * 3 + k * 11) % 28))}`,  // вересень…грудень
      substitute: TEACHERS[(i + k) % TEACHERS.length],
      reason: REASONS[(i * 2 + k) % REASONS.length],
    });
  }
}
console.log(`створено ${count} уроків і ${count * 2} замін`);
