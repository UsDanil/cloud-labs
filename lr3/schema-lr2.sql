-- власник уроку (uid з ID token); заміни належать власнику уроку. Записи ЛР1 лишаються з NULL.
ALTER TABLE lessons ADD COLUMN owner_uid TEXT;

-- ролі користувачів: API їх лише читає, модератора додає власник проєкту через wrangler d1 execute
CREATE TABLE IF NOT EXISTS roles (
  uid  TEXT PRIMARY KEY,
  role TEXT NOT NULL
);
