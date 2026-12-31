-- Run after the baseline on a NEW dedicated installation. Review before use.
-- Explicit Data API permissions; existing RLS policies enforce row ownership.
revoke all on public.profiles, public.studio_projects from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.studio_projects to authenticated;
grant all on public.profiles, public.studio_projects to service_role;
-- A trigger function does not need to be callable by API roles.
revoke execute on function public.handle_new_studio_user() from public, anon, authenticated;
-- The existing public media bucket has compatibility constraints.
-- Do not claim media privacy until private bucket support is implemented.
