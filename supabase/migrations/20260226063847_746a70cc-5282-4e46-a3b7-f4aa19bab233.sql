-- Secure the assign_user_role function: revoke public access, grant only to service_role
REVOKE EXECUTE ON FUNCTION public.assign_user_role FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.assign_user_role FROM anon;
REVOKE EXECUTE ON FUNCTION public.assign_user_role FROM authenticated;
GRANT EXECUTE ON FUNCTION public.assign_user_role TO service_role;