-- Migration: Allow public / anonymous verification of corporate hardware assets via QR scan
-- Enables unauthenticated users to verify authentic OSBIC property tag, model, and custody status

DO $$ BEGIN
    -- 1. Allow public read on assets (so public verification card can resolve tag, model, serial)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'assets' AND policyname = 'Allow public read access to assets for verification') THEN
        CREATE POLICY "Allow public read access to assets for verification" ON public.assets FOR SELECT TO anon USING (true);
    END IF;

    -- 2. Allow public read on active asset assignments (so custody status and assignment date can be verified)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'asset_assignments' AND policyname = 'Allow public read access to asset_assignments for verification') THEN
        CREATE POLICY "Allow public read access to asset_assignments for verification" ON public.asset_assignments FOR SELECT TO anon USING (true);
    END IF;

    -- 3. Allow public read on branches (so branch location like Ghala / Salalah can be shown)
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'branches' AND policyname = 'Allow public read access to branches') THEN
        CREATE POLICY "Allow public read access to branches" ON public.branches FOR SELECT TO anon USING (true);
    END IF;

    -- 4. Allow public read on profiles for assigned staff name & department
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'profiles' AND policyname = 'Allow public read access to staff profile summary') THEN
        CREATE POLICY "Allow public read access to staff profile summary" ON public.profiles FOR SELECT TO anon USING (true);
    END IF;
END $$;
