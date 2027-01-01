-- =============================================================================
-- CargoGrid OS — push notifications for admins
-- =============================================================================
-- Run once in Supabase Dashboard > SQL Editor. Safe to re-run (idempotent).
-- Requires, in this order: supabase_migration.sql, supabase_admin_access.sql,
-- supabase_tool_leads_migration.sql, supabase_email_marketing_migration.sql.
--
-- HOW IT FITS TOGETHER
--   1. An admin turns notifications on in the portal. The browser hands back a
--      push subscription, stored in admin_push_subscriptions, one row per device.
--   2. A trigger writes one row to admin_push_events when a lead arrives. Being
--      a trigger, it also catches the questionnaire, which the browser submits
--      straight to Supabase without passing through our server.
--   3. The server drains admin_push_events and sends to every device whose owner
--      is still an admin (src/lib/push/server.ts).
--
--   The sender proves itself with the same worker secret as the email
--   dispatcher (email_worker_ok), so no secret key and no second credential.
-- =============================================================================


-- Function bodies are not checked until they run, so a missing prerequisite
-- would otherwise only show up as notifications that never arrive.
DO $$
BEGIN
  IF to_regprocedure('public.is_admin()') IS NULL
     OR to_regprocedure('public.email_worker_ok(text)') IS NULL
     OR to_regclass('public.tool_leads') IS NULL THEN
    RAISE EXCEPTION 'Run supabase_admin_access.sql, supabase_tool_leads_migration.sql and supabase_email_marketing_migration.sql first';
  END IF;
END $$;


-- 1. Devices ------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_push_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The push service's address for this one browser install. Unique because a
  -- shared device belongs to whoever enabled notifications on it last.
  endpoint     TEXT        NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 2000),
  p256dh       TEXT        NOT NULL,
  auth         TEXT        NOT NULL,
  device_label VARCHAR(80) NOT NULL DEFAULT 'Perangkat',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS admin_push_subscriptions_user_idx ON public.admin_push_subscriptions (user_id);

ALTER TABLE public.admin_push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Each admin sees and removes only their own devices. There is no INSERT or
-- UPDATE policy: writes go through the function below.
DROP POLICY IF EXISTS "Admin: read own push devices" ON public.admin_push_subscriptions;
CREATE POLICY "Admin: read own push devices" ON public.admin_push_subscriptions
  FOR SELECT TO authenticated USING (public.is_admin() AND user_id = auth.uid());

DROP POLICY IF EXISTS "Admin: remove own push devices" ON public.admin_push_subscriptions;
CREATE POLICY "Admin: remove own push devices" ON public.admin_push_subscriptions
  FOR DELETE TO authenticated USING (public.is_admin() AND user_id = auth.uid());

-- SECURITY DEFINER so that re-enabling on a device last used by another admin
-- can take the row over. RLS alone would reject that as someone else's row.
CREATE OR REPLACE FUNCTION public.save_admin_push_subscription(
  p_endpoint TEXT, p_p256dh TEXT, p_auth TEXT, p_device_label TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not an administrator' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.admin_push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, COALESCE(NULLIF(LEFT(TRIM(p_device_label), 80), ''), 'Perangkat'))
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
    device_label = EXCLUDED.device_label, updated_at = NOW()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_admin_push_subscription(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_admin_push_subscription(TEXT, TEXT, TEXT, TEXT) TO authenticated;


-- 2. Events waiting to be sent ------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_push_events (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       TEXT        NOT NULL CHECK (kind IN ('inquiry_new', 'questionnaire_done', 'tool_lead_new')),
  data       JSONB       NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at TIMESTAMPTZ,
  attempts   INTEGER     NOT NULL DEFAULT 0,
  sent_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS admin_push_events_pending_idx
  ON public.admin_push_events (created_at) WHERE sent_at IS NULL;

-- No policies at all: only the functions in this file touch it.
ALTER TABLE public.admin_push_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.queue_admin_push_event()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_kind TEXT;
  v_data JSONB;
BEGIN
  -- With no device enabled there is nobody to tell. Skipping here also means
  -- the first admin to enable notifications is not greeted by a backlog.
  IF NOT EXISTS (SELECT 1 FROM public.admin_push_subscriptions) THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'inquiries' THEN
    v_kind := 'inquiry_new';
    v_data := jsonb_build_object('id', NEW.id, 'name', NEW.name, 'company', NEW.company, 'role', NEW.role);

  ELSIF TG_TABLE_NAME = 'tool_leads' THEN
    v_kind := 'tool_lead_new';
    v_data := jsonb_build_object('id', NEW.id, 'name', NEW.name, 'company', NEW.company,
                                 'phone', NEW.phone, 'tool', NEW.first_tool_slug);

  ELSIF TG_TABLE_NAME = 'questionnaires' THEN
    -- Autosaves are drafts, and editing a finished form is not finishing it again.
    IF NEW.is_draft IS DISTINCT FROM FALSE THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.is_draft IS NOT DISTINCT FROM FALSE THEN RETURN NEW; END IF;
    END IF;
    v_kind := 'questionnaire_done';
    SELECT jsonb_build_object('id', i.id, 'name', i.name, 'company', i.company)
      INTO v_data FROM public.inquiries i WHERE i.id = NEW.inquiry_id;
  END IF;

  INSERT INTO public.admin_push_events (kind, data) VALUES (v_kind, COALESCE(v_data, '{}'));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A notification is never worth losing the lead over.
  RAISE WARNING 'queue_admin_push_event failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_admin_push_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS admin_push_on_inquiry ON public.inquiries;
CREATE TRIGGER admin_push_on_inquiry AFTER INSERT ON public.inquiries
  FOR EACH ROW EXECUTE FUNCTION public.queue_admin_push_event();

-- INSERT only: a known contact opening another calculator updates their row.
DROP TRIGGER IF EXISTS admin_push_on_tool_lead ON public.tool_leads;
CREATE TRIGGER admin_push_on_tool_lead AFTER INSERT ON public.tool_leads
  FOR EACH ROW EXECUTE FUNCTION public.queue_admin_push_event();

DROP TRIGGER IF EXISTS admin_push_on_questionnaire ON public.questionnaires;
CREATE TRIGGER admin_push_on_questionnaire AFTER INSERT OR UPDATE OF is_draft ON public.questionnaires
  FOR EACH ROW EXECUTE FUNCTION public.queue_admin_push_event();


-- 3. The sender's three calls -------------------------------------------------

-- Takes the waiting events. SKIP LOCKED plus claimed_at keeps two overlapping
-- runs from sending the same one; a claim that never reports back is released
-- after a minute and given up on after three tries or a day.
CREATE OR REPLACE FUNCTION public.claim_admin_push_events(p_secret TEXT, p_limit INTEGER DEFAULT 50)
RETURNS TABLE (id UUID, kind TEXT, data JSONB, created_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.email_worker_ok(p_secret) THEN
    RAISE EXCEPTION 'unauthorised worker' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.admin_push_events e WHERE e.created_at < NOW() - INTERVAL '7 days';

  RETURN QUERY
  WITH due AS (
    SELECT e.id FROM public.admin_push_events e
     WHERE e.sent_at IS NULL AND e.attempts < 3
       AND e.created_at > NOW() - INTERVAL '1 day'
       AND (e.claimed_at IS NULL OR e.claimed_at < NOW() - INTERVAL '1 minute')
     ORDER BY e.created_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.admin_push_events e
     SET claimed_at = NOW(), attempts = e.attempts + 1
    FROM due WHERE e.id = due.id
  RETURNING e.id, e.kind, e.data, e.created_at;
END;
$$;

-- Joins admin_users, so removing someone from the allowlist silences their
-- devices at once without anyone having to remember to delete them.
CREATE OR REPLACE FUNCTION public.get_admin_push_targets(p_secret TEXT)
RETURNS TABLE (id UUID, endpoint TEXT, p256dh TEXT, auth TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.email_worker_ok(p_secret) THEN
    RAISE EXCEPTION 'unauthorised worker' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.id, s.endpoint, s.p256dh, s.auth
    FROM public.admin_push_subscriptions s
    JOIN public.admin_users a ON a.user_id = s.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.report_admin_push(
  p_secret TEXT, p_sent_events UUID[], p_ok_devices UUID[], p_gone_devices UUID[]
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.email_worker_ok(p_secret) THEN
    RAISE EXCEPTION 'unauthorised worker' USING ERRCODE = '42501';
  END IF;
  UPDATE public.admin_push_events        SET sent_at = NOW()      WHERE id = ANY(p_sent_events);
  UPDATE public.admin_push_subscriptions SET last_sent_at = NOW() WHERE id = ANY(p_ok_devices);
  DELETE FROM public.admin_push_subscriptions WHERE id = ANY(p_gone_devices);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_admin_push_events(TEXT, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_admin_push_targets(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.report_admin_push(TEXT, UUID[], UUID[], UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_admin_push_events(TEXT, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_push_targets(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_admin_push(TEXT, UUID[], UUID[], UUID[]) TO anon, authenticated;


-- 4. Verify -------------------------------------------------------------------
-- Expect three rows: inquiries, questionnaires, tool_leads.
SELECT event_object_table, trigger_name FROM information_schema.triggers
 WHERE trigger_name LIKE 'admin_push_on_%' GROUP BY 1, 2 ORDER BY 1;
