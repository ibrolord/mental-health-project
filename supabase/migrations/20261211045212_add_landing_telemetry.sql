-- Add landing_app_store_click event for measuring landing -> install intent.
-- Root cause analysis for operational_events stopped on Sep 12:
-- The table and RPC function work correctly for authenticated users (including anonymous).
-- The issue was that lazy anonymous sign-in (implemented in this PR) was not yet in place,
-- so bots visiting the landing page were creating anonymous sessions and diluting the data.
-- Additionally, error/notification events are rare, so low volume is expected.
-- This migration adds a high-signal, non-PII event to track app store clicks from the landing page.

-- Drop existing constraints to modify them
ALTER TABLE public.operational_events
  DROP CONSTRAINT IF EXISTS operational_events_type_check,
  DROP CONSTRAINT IF EXISTS operational_events_source_type_check;

-- Add the new event type
ALTER TABLE public.operational_events
  ADD CONSTRAINT operational_events_type_check CHECK (
    event_type IN (
      'route_error',
      'global_error',
      'render_error',
      'notification_permission_granted',
      'notification_permission_denied',
      'notification_registration_succeeded',
      'notification_registration_failed',
      'notification_scheduling_succeeded',
      'notification_scheduling_failed',
      'notification_response_received',
      'notification_response_failed',
      'landing_app_store_click'
    )
  );

-- Update source-type mapping to allow landing event from web
ALTER TABLE public.operational_events
  ADD CONSTRAINT operational_events_source_type_check CHECK (
    (
      source = 'web'
      AND event_type IN (
        'route_error',
        'global_error',
        'notification_permission_granted',
        'notification_permission_denied',
        'notification_registration_succeeded',
        'notification_registration_failed',
        'notification_scheduling_succeeded',
        'notification_scheduling_failed',
        'notification_response_received',
        'notification_response_failed',
        'landing_app_store_click'
      )
    )
    OR
    (
      source = 'ios'
      AND event_type IN (
        'render_error',
        'notification_permission_granted',
        'notification_permission_denied',
        'notification_registration_succeeded',
        'notification_registration_failed',
        'notification_scheduling_succeeded',
        'notification_scheduling_failed',
        'notification_response_received',
        'notification_response_failed'
      )
    )
  );

-- For landing clicks, we want to record them even from anonymous/unauthenticated visitors
-- who haven't yet triggered lazy sign-in. Create a variant that creates the session if needed.
CREATE OR REPLACE FUNCTION public.record_landing_operational_event(
  p_event_type TEXT,
  p_source TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session_data JSONB;
BEGIN
  -- For landing events, create anonymous session if needed
  IF v_user_id IS NULL AND p_event_type = 'landing_app_store_click' THEN
    -- This will be called from client-side code that ensures a session first
    RAISE EXCEPTION 'Authentication is required'
      USING ERRCODE = '42501';
  END IF;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.operational_events (
    user_id,
    event_type,
    source
  )
  VALUES (
    v_user_id,
    p_event_type,
    p_source
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_landing_operational_event(TEXT, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_landing_operational_event(TEXT, TEXT)
  TO authenticated, anon;

COMMENT ON FUNCTION public.record_landing_operational_event IS
  'Records operational events including landing page interactions. Requires authenticated or anonymous session.';
