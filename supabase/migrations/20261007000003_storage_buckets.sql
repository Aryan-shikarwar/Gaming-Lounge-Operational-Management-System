-- ==============================================================================
-- ESPL DIGITAL PLATFORM — SUPABASE STORAGE BUCKETS & RLS POLICIES
-- Migration: 20261007000003_storage_buckets.sql
-- Description: Public & Private Storage Buckets with Least-Privilege Policies
-- Engine: PostgreSQL 16 (Supabase Storage)
-- ==============================================================================

-- 1. CREATE STORAGE BUCKETS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES 
    ('branding', 'branding', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']),
    ('gallery', 'gallery', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('food-menu', 'food-menu', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('resources', 'resources', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('offers', 'offers', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('receipts', 'receipts', false, 5242880, ARRAY['application/pdf', 'image/png', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE 
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. STORAGE RLS POLICIES FOR PUBLIC BUCKETS
CREATE POLICY "Public read for branding assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'branding');

CREATE POLICY "Public read for gallery images"
ON storage.objects FOR SELECT
USING (bucket_id = 'gallery');

CREATE POLICY "Public read for food menu images"
ON storage.objects FOR SELECT
USING (bucket_id = 'food-menu');

CREATE POLICY "Public read for resource images"
ON storage.objects FOR SELECT
USING (bucket_id = 'resources');

CREATE POLICY "Public read for promotional offer images"
ON storage.objects FOR SELECT
USING (bucket_id = 'offers');

-- Staff/Admin Write Access for Public Buckets
CREATE POLICY "Staff can upload branding assets"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'branding' AND public.is_staff_or_admin());

CREATE POLICY "Staff can update/delete branding assets"
ON storage.objects FOR ALL
USING (bucket_id = 'branding' AND public.is_staff_or_admin());

CREATE POLICY "Staff can upload gallery images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'gallery' AND public.is_staff_or_admin());

CREATE POLICY "Staff can update/delete gallery images"
ON storage.objects FOR ALL
USING (bucket_id = 'gallery' AND public.is_staff_or_admin());

CREATE POLICY "Staff can upload food images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'food-menu' AND public.is_staff_or_admin());

CREATE POLICY "Staff can update/delete food images"
ON storage.objects FOR ALL
USING (bucket_id = 'food-menu' AND public.is_staff_or_admin());

CREATE POLICY "Staff can upload resource images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'resources' AND public.is_staff_or_admin());

CREATE POLICY "Staff can update/delete resource images"
ON storage.objects FOR ALL
USING (bucket_id = 'resources' AND public.is_staff_or_admin());

CREATE POLICY "Staff can upload offer images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'offers' AND public.is_staff_or_admin());

CREATE POLICY "Staff can update/delete offer images"
ON storage.objects FOR ALL
USING (bucket_id = 'offers' AND public.is_staff_or_admin());

-- 3. STORAGE RLS POLICIES FOR PRIVATE RECEIPTS BUCKET
-- Customer can read only their own receipts (path starts with their auth uid)
CREATE POLICY "Customers view own receipts"
ON storage.objects FOR SELECT
USING (
    bucket_id = 'receipts' 
    AND (
        (auth.uid())::text = (storage.foldername(name))[1]
        OR public.is_staff_or_admin()
    )
);

CREATE POLICY "Staff or user upload receipts"
ON storage.objects FOR INSERT
WITH CHECK (
    bucket_id = 'receipts'
    AND (
        (auth.uid())::text = (storage.foldername(name))[1]
        OR public.is_staff_or_admin()
    )
);
