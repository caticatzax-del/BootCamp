-- Run this ONCE in the Supabase SQL editor.
--
-- The tables from schema.sql already exist in this project, so do NOT re-run
-- schema.sql — its CREATE TABLE statements would error on "already exists",
-- and the SQL editor rolls the whole script back when any statement fails.
-- This file applies only what changed since the schema was first run.
--
-- Every statement is idempotent: safe to run twice.

-- ---------------------------------------------------------------------------
-- 1. Create a profile row automatically on signup.
--
-- The app reads profiles(email, username) for every message and member, but
-- nothing ever inserts into profiles. Without this, users sign up fine and
-- then render as "?" with no username, and member lists come back empty.
-- SECURITY DEFINER so the insert can bypass RLS (the user isn't signed in yet).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email)
    VALUES (NEW.id, NEW.email)
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill anyone who signed up before the trigger existed.
INSERT INTO public.profiles (id, email)
SELECT id, email FROM auth.users
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Close two wide-open RLS policies.
--
-- Both were USING (true): any signed-in user could rename a channel or rewrite
-- anyone's message, in any bootcamp, including ones they had never joined.
-- ---------------------------------------------------------------------------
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

-- Authors edit their own messages, and only their own. Deliberately narrower
-- than the DELETE policy: moderators may remove a message, but nobody may put
-- words in someone else's mouth.
DROP POLICY IF EXISTS "Messages updatable." ON messages;
CREATE POLICY "Messages updatable." ON messages FOR UPDATE USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 3. Verify. Run these after the above and check the output.
-- ---------------------------------------------------------------------------
-- Expect one row, tgenabled = 'O':
--   SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'on_auth_user_created';
--
-- Expect a real condition in `qual`, NOT the word `true`:
--   SELECT tablename, policyname, qual FROM pg_policies
--    WHERE policyname IN ('Channels updatable.', 'Messages updatable.');
