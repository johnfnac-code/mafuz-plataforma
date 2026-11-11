-- Enable realtime for agency_leads so brokers get instant notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.agency_leads;
