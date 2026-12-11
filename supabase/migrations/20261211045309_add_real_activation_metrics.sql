-- Real activation metrics view that excludes bots and smoke-test users.
-- "Real activation" = non-bot anonymous users with ≥1 mood save.
-- Splits metrics by web vs iOS, tracks weekly new iOS users.

-- Bot detection: users created before lazy anonymous sign-in shipped (this PR)
-- are likely bots if they have zero mood saves. After this PR ships, bots won't
-- create sessions at all on marketing pages.

CREATE VIEW public.real_activation_metrics
WITH (security_invoker = true)
AS
WITH user_classification AS (
  SELECT
    u.id AS user_id,
    u.is_anonymous,
    u.created_at,
    (u.raw_user_meta_data->>'smoke_test')::boolean AS is_smoke_test,
    COALESCE(a.platform, 'unknown') AS platform,
    COUNT(m.id) AS mood_count,
    MIN(m.created_at) AS first_mood_at
  FROM auth.users u
  LEFT JOIN public.acquisition_attribution a ON a.user_id = u.id
  LEFT JOIN public.moods m ON m.user_id = u.id
  WHERE u.is_anonymous = true
    AND COALESCE((u.raw_user_meta_data->>'smoke_test')::boolean, false) = false
  GROUP BY u.id, u.is_anonymous, u.created_at, u.raw_user_meta_data->>'smoke_test', a.platform
),
bot_classification AS (
  SELECT
    user_id,
    platform,
    created_at,
    mood_count,
    first_mood_at,
    CASE
      WHEN mood_count = 0 AND created_at < '2026-12-11'::timestamptz THEN true
      ELSE false
    END AS is_likely_bot
  FROM user_classification
),
weekly_cohorts AS (
  SELECT
    DATE_TRUNC('week', created_at)::date AS cohort_week,
    platform,
    COUNT(*) FILTER (WHERE NOT is_likely_bot) AS new_users,
    COUNT(*) FILTER (WHERE NOT is_likely_bot AND mood_count > 0) AS activated_users,
    COUNT(*) FILTER (WHERE is_likely_bot) AS bot_users
  FROM bot_classification
  GROUP BY DATE_TRUNC('week', created_at)::date, platform
)
SELECT
  cohort_week,
  platform,
  new_users,
  activated_users,
  bot_users,
  CASE
    WHEN new_users > 0 THEN ROUND((activated_users::numeric / new_users::numeric) * 100, 2)
    ELSE 0
  END AS activation_rate_pct
FROM weekly_cohorts
ORDER BY cohort_week DESC, platform;

COMMENT ON VIEW public.real_activation_metrics IS
  'Weekly activation rates for non-bot anonymous users, split by platform. Excludes smoke-test users.';

REVOKE ALL ON TABLE public.real_activation_metrics FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.real_activation_metrics TO service_role;

-- Helper view for iOS-specific metrics
CREATE VIEW public.ios_weekly_metrics
WITH (security_invoker = true)
AS
WITH user_classification AS (
  SELECT
    u.id AS user_id,
    u.is_anonymous,
    u.created_at,
    (u.raw_user_meta_data->>'smoke_test')::boolean AS is_smoke_test,
    COUNT(m.id) AS mood_count
  FROM auth.users u
  LEFT JOIN public.moods m ON m.user_id = u.id
  LEFT JOIN public.acquisition_attribution a ON a.user_id = u.id
  WHERE u.is_anonymous = true
    AND COALESCE((u.raw_user_meta_data->>'smoke_test')::boolean, false) = false
    AND COALESCE(a.platform, 'unknown') = 'ios'
  GROUP BY u.id, u.is_anonymous, u.created_at, u.raw_user_meta_data->>'smoke_test'
),
bot_classification AS (
  SELECT
    user_id,
    created_at,
    mood_count,
    CASE
      WHEN mood_count = 0 AND created_at < '2026-12-11'::timestamptz THEN true
      ELSE false
    END AS is_likely_bot
  FROM user_classification
)
SELECT
  DATE_TRUNC('week', created_at)::date AS cohort_week,
  COUNT(*) FILTER (WHERE NOT is_likely_bot) AS new_ios_users,
  COUNT(*) FILTER (WHERE NOT is_likely_bot AND mood_count > 0) AS activated_ios_users,
  COUNT(*) FILTER (WHERE is_likely_bot) AS bot_ios_users
FROM bot_classification
GROUP BY DATE_TRUNC('week', created_at)::date
ORDER BY cohort_week DESC;

COMMENT ON VIEW public.ios_weekly_metrics IS
  'Weekly new iOS user counts, excluding bots and smoke-test users.';

REVOKE ALL ON TABLE public.ios_weekly_metrics FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ios_weekly_metrics TO service_role;

-- Documentation comment explaining smoke-test user tagging
COMMENT ON COLUMN auth.users.raw_user_meta_data IS
  'User metadata. Set { "smoke_test": true } to exclude a user from activation metrics.';
