DROP TABLE IF EXISTS substitutions;
DROP TABLE IF EXISTS lessons;

CREATE TABLE lessons (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  subject    TEXT    NOT NULL,
  class_name TEXT    NOT NULL,
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 5),
  period     INTEGER NOT NULL CHECK (period BETWEEN 1 AND 8),
  room       TEXT    NOT NULL,
  elective   INTEGER NOT NULL
);

CREATE TABLE substitutions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id  INTEGER NOT NULL REFERENCES lessons(id),
  on_date    TEXT    NOT NULL,
  substitute TEXT    NOT NULL,
  reason     TEXT    NOT NULL
);

CREATE INDEX lessons_q1 ON lessons (class_name, weekday, period, id);
CREATE INDEX substitutions_lesson ON substitutions (lesson_id, on_date);
