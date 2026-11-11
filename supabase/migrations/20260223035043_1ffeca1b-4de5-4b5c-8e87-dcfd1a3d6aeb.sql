
-- Fix notifications INSERT to only allow service_role (edge functions)
-- by restricting to authenticated users for their own notifications
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
CREATE POLICY "Users receive notifications" ON public.notifications
  FOR INSERT WITH CHECK (auth.uid() = user_id);
