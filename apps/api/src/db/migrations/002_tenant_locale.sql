ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'en';

ALTER TABLE tenants
  DROP CONSTRAINT IF EXISTS tenants_locale_check;

ALTER TABLE tenants
  ADD CONSTRAINT tenants_locale_check CHECK (locale IN ('en', 'es'));
