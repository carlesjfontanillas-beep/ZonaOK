CREATE TABLE IF NOT EXISTS public_trainings (
  id TEXT PRIMARY KEY NOT NULL,
  signature TEXT UNIQUE NOT NULL,
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS public_trainings_calendar ON public_trainings(day,time,id);
