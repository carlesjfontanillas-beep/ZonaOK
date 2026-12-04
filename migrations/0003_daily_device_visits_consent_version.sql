-- Exact daily unique device rows are included only after the updated daily-v3 consent.
-- Existing rows are marked legacy by the default and excluded from exact counts.
ALTER TABLE daily_device_visits
ADD COLUMN consent_version TEXT NOT NULL DEFAULT 'legacy';
