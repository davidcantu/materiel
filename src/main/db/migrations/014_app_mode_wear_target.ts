/**
 * Simple vs Advanced mode + per-item wear grain (firearm self vs barrel).
 * Existing profiles that already finished onboarding stay Advanced so Builds remain visible.
 */
export const id = 14
export const name = '014_app_mode_wear_target'

export const sql = `
ALTER TABLE profile ADD COLUMN app_mode TEXT NOT NULL DEFAULT 'simple';

UPDATE profile
SET app_mode = 'advanced'
WHERE onboarding_complete = 1;

ALTER TABLE parts ADD COLUMN wear_target TEXT NOT NULL DEFAULT 'self';
ALTER TABLE parts ADD COLUMN linked_barrel_id TEXT REFERENCES parts(id) ON DELETE SET NULL;

-- Existing multi-part builds tracked wear on the barrel; keep that grain.
UPDATE parts
SET wear_target = 'barrel',
    linked_barrel_id = (
      SELECT s.barrel_id FROM systems s
      WHERE s.action_id = parts.id AND s.action_id != s.barrel_id
      LIMIT 1
    )
WHERE type IN ('Action', 'Lower')
  AND EXISTS (
    SELECT 1 FROM systems s
    WHERE s.action_id = parts.id AND s.action_id != s.barrel_id
  );
`
