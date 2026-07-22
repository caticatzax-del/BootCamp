-- Run this in the Supabase SQL editor.
--
-- `schema.sql` describes the schema as it SHOULD be, but it only runs on a
-- fresh database — editing it does not change the live project. These two
-- policies were `USING (true)`, meaning any signed-in user could edit any
-- channel and rewrite any message in any bootcamp, including ones they had
-- never joined. This applies the fix to the existing database.
--
-- Safe to run more than once.

DROP POLICY IF EXISTS "Channels updatable." ON channels;
CREATE POLICY "Channels updatable." ON channels FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM bootcamps b
        WHERE b.id = channels.bootcamp_id
        AND b.owner_id = auth.uid()
    ) OR
    EXISTS (
        SELECT 1 FROM bootcamp_members bm
        WHERE bm.bootcamp_id = channels.bootcamp_id
        AND bm.user_id = auth.uid()
        AND bm.role IN ('admin', 'trainer')
    )
);

DROP POLICY IF EXISTS "Messages updatable." ON messages;
CREATE POLICY "Messages updatable." ON messages FOR UPDATE USING (auth.uid() = user_id);

-- Verify: both should show a qualifier, not `true`.
-- SELECT tablename, policyname, qual FROM pg_policies
--  WHERE policyname IN ('Channels updatable.', 'Messages updatable.');
