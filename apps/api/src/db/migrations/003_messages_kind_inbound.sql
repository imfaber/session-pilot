-- Inbound WhatsApp messages carry Meta's message type as `kind` (button,
-- interactive, reaction, image, ...). Keep the outbound vocabulary constrained
-- while allowing any inbound kind.
ALTER TABLE messages
  DROP CONSTRAINT IF EXISTS messages_kind_check;

ALTER TABLE messages
  ADD CONSTRAINT messages_kind_check CHECK (
    direction = 'inbound' OR kind IN ('text', 'buttons', 'template', 'system')
  );
