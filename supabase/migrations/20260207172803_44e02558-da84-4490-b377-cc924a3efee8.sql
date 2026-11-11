-- Create storage bucket for property images
INSERT INTO storage.buckets (id, name, public) VALUES ('property-images', 'property-images', true);

-- Create policy for public access to view images
CREATE POLICY "Public Access for property images" 
ON storage.objects 
FOR SELECT 
USING (bucket_id = 'property-images');

-- Create policy for anyone to upload images (since we don't have auth yet)
CREATE POLICY "Anyone can upload property images" 
ON storage.objects 
FOR INSERT 
WITH CHECK (bucket_id = 'property-images');