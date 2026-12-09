-- Повторний запуск видаляє таблиці з даними й створює їх заново; дочірня видаляється першою.
DROP TABLE IF EXISTS substitutions;
DROP TABLE IF EXISTS lessons;

-- Урок у розкладі (варіант В01)
CREATE TABLE lessons (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,  -- номер запису; призначає база даних
  subject    TEXT    NOT NULL,                   -- предмет
  class_name TEXT    NOT NULL,                   -- клас, наприклад "7-А"
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 5),  -- день тижня: 1 понеділок … 5 п'ятниця
  period     INTEGER NOT NULL CHECK (period BETWEEN 1 AND 8),   -- номер уроку
  room       TEXT    NOT NULL,                   -- кабінет
  elective   INTEGER NOT NULL                    -- факультатив: 1 або 0
);

-- Заміна уроку
CREATE TABLE substitutions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id  INTEGER NOT NULL REFERENCES lessons(id),  -- зв'язок: урок, якого стосується заміна
  on_date    TEXT    NOT NULL,                         -- дата рядком РРРР-ММ-ДД
  substitute TEXT    NOT NULL,                         -- хто замінює
  reason     TEXT    NOT NULL                          -- причина
);

-- Індекс для запиту 1: умова class_name = ? AND weekday = ?, порядок period, id.
-- D1 читає лише рядки потрібного класу й дня в потрібному порядку, а не всю таблицю.
CREATE INDEX lessons_q1 ON lessons (class_name, weekday, period, id);
-- Індекс для запиту 3: заміни одного уроку за датою.
CREATE INDEX substitutions_lesson ON substitutions (lesson_id, on_date);
