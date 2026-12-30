-- Only non-content job type and truthful progress counters.
ALTER TABLE solar_async_jobs ADD COLUMN kind TEXT NOT NULL DEFAULT 'model';
ALTER TABLE solar_async_jobs ADD COLUMN total_steps INTEGER NOT NULL DEFAULT 1;
ALTER TABLE solar_async_jobs ADD COLUMN admitted_steps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE solar_async_jobs ADD COLUMN settled_steps INTEGER NOT NULL DEFAULT 0;
