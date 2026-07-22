-- =============================================================================
-- BootCamp — full reset + fix. Run ONCE in the Supabase SQL editor.
--
-- ⚠️  SECTION 1 DELETES EVERY ACCOUNT AND EVERY MESSAGE, including yours.
--     That is intentional — this is the "start again" script.
--
-- Everything after section 1 is idempotent and safe to re-run.
-- Do NOT run schema.sql again; the tables already exist and its CREATE TABLE
-- statements would abort the whole script.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- 1. Wipe all data.
--
-- Deleting auth.users cascades through profiles -> bootcamps -> channels ->
-- messages -> reactions/votes, but the public tables are truncated explicitly
-- so nothing survives on a broken cascade.
-- ---------------------------------------------------------------------------
TRUNCATE TABLE
    helpful_votes,
    reactions,
    messages,
    channel_members,
    channels,
    bootcamp_members,
    bootcamps,
    profiles
RESTART IDENTITY CASCADE;

DELETE FROM auth.users;


-- ---------------------------------------------------------------------------
-- 2. Auto-create a profile row on signup.
--
-- The app reads profiles(email, username) for every message and member but
-- never inserts into profiles. Without this, users render as "?" and member
-- lists come back empty. SECURITY DEFINER because the user isn't signed in yet.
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


-- ---------------------------------------------------------------------------
-- 3. Turn on Realtime for the chat tables.
--
-- THIS IS THE BUG THAT MADE TYPED MESSAGES VANISH. Tables created by running
-- schema.sql are NOT added to the `supabase_realtime` publication, so the app's
-- postgres_changes subscription never fired and sent messages were saved but
-- never rendered. REPLICA IDENTITY FULL is required for DELETE payloads to
-- carry the row id (the app reads payload.old.id).
-- ---------------------------------------------------------------------------
ALTER TABLE messages REPLICA IDENTITY FULL;
ALTER TABLE reactions REPLICA IDENTITY FULL;
ALTER TABLE helpful_votes REPLICA IDENTITY FULL;

DO $$
DECLARE
    t text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;

    FOREACH t IN ARRAY ARRAY['messages', 'reactions', 'helpful_votes', 'channels']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = t
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
END $$;


-- ---------------------------------------------------------------------------
-- 4. Membership helpers.
--
-- These are SECURITY DEFINER on purpose. A policy on bootcamp_members that
-- sub-selects bootcamp_members re-triggers RLS and Postgres aborts with
-- "infinite recursion detected in policy for relation bootcamp_members".
-- Reading the table inside a definer function bypasses RLS and breaks the loop.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_bootcamp_member(p_bootcamp_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bootcamp_members
        WHERE bootcamp_id = p_bootcamp_id AND user_id = auth.uid()
    ) OR EXISTS (
        SELECT 1 FROM bootcamps
        WHERE id = p_bootcamp_id AND owner_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_bootcamp_moderator(p_bootcamp_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bootcamp_members
        WHERE bootcamp_id = p_bootcamp_id
          AND user_id = auth.uid()
          AND role IN ('trainer', 'admin', 'group_leader')
    ) OR EXISTS (
        SELECT 1 FROM bootcamps
        WHERE id = p_bootcamp_id AND owner_id = auth.uid()
    );
$$;

-- Bootcamp that owns a given channel.
CREATE OR REPLACE FUNCTION public.channel_bootcamp(p_channel_id uuid)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT bootcamp_id FROM channels WHERE id = p_channel_id;
$$;


-- ---------------------------------------------------------------------------
-- 5. Pin/unpin as a moderator action.
--
-- The messages UPDATE policy is deliberately author-only, so a trainer could
-- not pin someone else's message. This flips is_pinned and nothing else.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_pin_message(p_message_id uuid, p_pinned boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_bootcamp_id uuid;
BEGIN
    SELECT c.bootcamp_id INTO v_bootcamp_id
    FROM messages m JOIN channels c ON c.id = m.channel_id
    WHERE m.id = p_message_id;

    IF v_bootcamp_id IS NULL THEN
        RAISE EXCEPTION 'Message not found';
    END IF;

    IF NOT public.is_bootcamp_moderator(v_bootcamp_id) THEN
        RAISE EXCEPTION 'Only a trainer, admin or group leader can pin messages';
    END IF;

    UPDATE messages
    SET is_pinned = p_pinned, updated_at = timezone('utc'::text, now())
    WHERE id = p_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_pin_message(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.toggle_pin_message(uuid, boolean) TO authenticated;


-- ---------------------------------------------------------------------------
-- 6. Rebuild every RLS policy.
--
-- Two problems with the originals. First, most were `USING (true)` with no role
-- restriction, and a Supabase policy with no TO clause applies to `anon` too —
-- so the anon key (which ships in the client bundle and is public by design)
-- could read every profile, bootcamp and message with no login at all. Every
-- policy below is scoped TO authenticated.
--
-- Second, membership was never actually checked. Reads are now limited to
-- bootcamps you belong to, and posting requires membership in the channel's
-- bootcamp rather than merely being signed in.
-- ---------------------------------------------------------------------------
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamps         ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamp_members  ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels          ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_members   ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages          ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE helpful_votes     ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies on these tables so this section is authoritative.
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT policyname, tablename FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('profiles','bootcamps','bootcamp_members','channels',
                            'channel_members','messages','reactions','helpful_votes')
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $$;

-- profiles: any signed-in user may read any profile (needed to render author
-- names and member lists); you may only edit your own.
CREATE POLICY "profiles_select" ON profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_insert" ON profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- bootcamps: visible to members and to the owner. The owner clause matters —
-- createBootcamp does INSERT ... RETURNING, and at that instant the creator is
-- the owner but has no membership row yet, so a members-only policy would make
-- creating a bootcamp fail.
CREATE POLICY "bootcamps_select" ON bootcamps FOR SELECT TO authenticated
    USING (owner_id = auth.uid() OR public.is_bootcamp_member(id));
CREATE POLICY "bootcamps_insert" ON bootcamps FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "bootcamps_update" ON bootcamps FOR UPDATE TO authenticated
    USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "bootcamps_delete" ON bootcamps FOR DELETE TO authenticated
    USING (auth.uid() = owner_id);

-- bootcamp_members: members of a bootcamp can see its roster.
CREATE POLICY "bootcamp_members_select" ON bootcamp_members FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_bootcamp_member(bootcamp_id));
CREATE POLICY "bootcamp_members_insert" ON bootcamp_members FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid() OR public.is_bootcamp_moderator(bootcamp_id));
CREATE POLICY "bootcamp_members_update" ON bootcamp_members FOR UPDATE TO authenticated
    USING (public.is_bootcamp_moderator(bootcamp_id));
CREATE POLICY "bootcamp_members_delete" ON bootcamp_members FOR DELETE TO authenticated
    USING (user_id = auth.uid() OR public.is_bootcamp_moderator(bootcamp_id));

-- channels: readable by members of the owning bootcamp; only moderators create
-- or rename them.
CREATE POLICY "channels_select" ON channels FOR SELECT TO authenticated
    USING (public.is_bootcamp_member(bootcamp_id));
CREATE POLICY "channels_insert" ON channels FOR INSERT TO authenticated
    WITH CHECK (public.is_bootcamp_moderator(bootcamp_id) AND created_by = auth.uid());
CREATE POLICY "channels_update" ON channels FOR UPDATE TO authenticated
    USING (public.is_bootcamp_moderator(bootcamp_id));
CREATE POLICY "channels_delete" ON channels FOR DELETE TO authenticated
    USING (public.is_bootcamp_moderator(bootcamp_id));

-- channel_members: schema.sql enabled RLS here but never wrote a policy, which
-- denies everything — so creating a private channel silently failed to add its
-- creator.
CREATE POLICY "channel_members_select" ON channel_members FOR SELECT TO authenticated
    USING (public.is_bootcamp_member(public.channel_bootcamp(channel_id)));
CREATE POLICY "channel_members_insert" ON channel_members FOR INSERT TO authenticated
    WITH CHECK (public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)) OR user_id = auth.uid());
CREATE POLICY "channel_members_update" ON channel_members FOR UPDATE TO authenticated
    USING (public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)));
CREATE POLICY "channel_members_delete" ON channel_members FOR DELETE TO authenticated
    USING (user_id = auth.uid() OR public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)));

-- messages: you must belong to the bootcamp to read or post, and you post as
-- yourself. Update stays author-only so nobody can rewrite someone else's
-- words; moderators remove via DELETE and pin via toggle_pin_message().
CREATE POLICY "messages_select" ON messages FOR SELECT TO authenticated
    USING (public.is_bootcamp_member(public.channel_bootcamp(channel_id)));
CREATE POLICY "messages_insert" ON messages FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id AND public.is_bootcamp_member(public.channel_bootcamp(channel_id)));
CREATE POLICY "messages_update" ON messages FOR UPDATE TO authenticated
    USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "messages_delete" ON messages FOR DELETE TO authenticated
    USING (auth.uid() = user_id OR public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)));

-- reactions and helpful votes: readable by anyone who can read the message,
-- writable only as yourself.
CREATE POLICY "reactions_select" ON reactions FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM messages m WHERE m.id = reactions.message_id));
CREATE POLICY "reactions_insert" ON reactions FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reactions_delete" ON reactions FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "helpful_votes_select" ON helpful_votes FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM messages m WHERE m.id = helpful_votes.message_id));
CREATE POLICY "helpful_votes_insert" ON helpful_votes FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);
CREATE POLICY "helpful_votes_delete" ON helpful_votes FOR DELETE TO authenticated
    USING (auth.uid() = user_id);


-- ---------------------------------------------------------------------------
-- 7. The helpful-messages view runs as its caller, not as its owner.
--    Without this a view silently bypasses the policies above.
-- ---------------------------------------------------------------------------
ALTER VIEW helpful_messages_view SET (security_invoker = true);


-- ---------------------------------------------------------------------------
-- 8. Verify. Expected results in comments.
-- ---------------------------------------------------------------------------
-- All zero:
--   SELECT (SELECT count(*) FROM auth.users) AS users,
--          (SELECT count(*) FROM profiles)   AS profiles,
--          (SELECT count(*) FROM messages)   AS messages;
--
-- Must list messages, reactions, helpful_votes, channels:
--   SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
--
-- Every row should show {authenticated} — never {public}:
--   SELECT tablename, policyname, roles FROM pg_policies WHERE schemaname = 'public';
