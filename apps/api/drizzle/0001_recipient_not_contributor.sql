-- Kernregel in der Datenbank: Wer an einem Eintrag mitgewirkt hat
-- (angelegt, geändert, kommentiert, Veto, Kaufvermerk), kann nie dessen
-- Empfänger sein, und umgekehrt.
CREATE FUNCTION psst_check_recipient_not_contributor() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'idea_recipients' THEN
    IF EXISTS (SELECT 1 FROM idea_contributors c
               WHERE c.idea_id = NEW.idea_id AND c.member_id = NEW.member_id) THEN
      RAISE EXCEPTION 'recipient_is_contributor' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM idea_recipients r
               WHERE r.idea_id = NEW.idea_id AND r.member_id = NEW.member_id) THEN
      RAISE EXCEPTION 'contributor_is_recipient' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER idea_recipients_not_contributor
  BEFORE INSERT OR UPDATE ON idea_recipients
  FOR EACH ROW EXECUTE FUNCTION psst_check_recipient_not_contributor();
--> statement-breakpoint
CREATE TRIGGER idea_contributors_not_recipient
  BEFORE INSERT OR UPDATE ON idea_contributors
  FOR EACH ROW EXECUTE FUNCTION psst_check_recipient_not_contributor();
