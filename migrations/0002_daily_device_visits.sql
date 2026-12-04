CREATE TABLE IF NOT EXISTS daily_device_visits (
  day TEXT NOT NULL,
  id_hash TEXT NOT NULL,
  device TEXT NOT NULL,
  client TEXT NOT NULL,
  PRIMARY KEY (day, id_hash)
);
CREATE INDEX IF NOT EXISTS idx_daily_device_visits_day ON daily_device_visits(day);
