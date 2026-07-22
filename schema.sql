-- =============================================================================
-- BootCamp — complete database definition. THE single source of truth.
--
-- Safe to run on a fresh project AND against the live one: every statement is
-- idempotent (CREATE ... IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF
-- EXISTS). Re-running it re-asserts the schema and re-applies every policy.
--
-- It does NOT delete data. To wipe the project and start over, run reset.sql
-- first, then this file.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    username TEXT,
    avatar_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Bootcamps (Servers)
CREATE TABLE IF NOT EXISTS bootcamps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    icon_url TEXT,
    owner_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Bootcamp Members & Roles
CREATE TABLE IF NOT EXISTS bootcamp_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bootcamp_id UUID REFERENCES bootcamps(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('trainer', 'admin', 'group_leader', 'trainee')),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(bootcamp_id, user_id)
);

-- 4. Channels
CREATE TABLE IF NOT EXISTS channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bootcamp_id UUID REFERENCES bootcamps(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    is_private BOOLEAN DEFAULT false,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Channel Members (membership roster for private sub-chats)
CREATE TABLE IF NOT EXISTS channel_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID REFERENCES channels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    custom_role TEXT,
    can_pin_messages BOOLEAN DEFAULT false,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(channel_id, user_id)
);

-- 6. Messages
CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID REFERENCES channels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    content TEXT,
    file_url TEXT,
    file_type TEXT,
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 7. Reactions
CREATE TABLE IF NOT EXISTS reactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(message_id, user_id, emoji)
);

-- 8. Helpful Votes
CREATE TABLE IF NOT EXISTS helpful_votes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(message_id, user_id)
);

-- Helpful lookups
CREATE INDEX IF NOT EXISTS messages_channel_created_idx ON messages (channel_id, created_at);
CREATE INDEX IF NOT EXISTS bootcamp_members_user_idx    ON bootcamp_members (user_id);
CREATE INDEX IF NOT EXISTS channel_members_user_idx     ON channel_members (user_id);


-- ---------------------------------------------------------------------------
-- Auto-create a profile row on signup.
--
-- The app reads profiles(email, username) for every message and member but
-- never inserts into profiles. Without this, users render as "?" and member
-- lists come back empty. SECURITY DEFINER because the user isn't signed in yet.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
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

-- Backfill anyone who predates the trigger.
INSERT INTO public.profiles (id, email)
SELECT id, email FROM auth.users
ON CONFLICT (id) DO NOTHING;


-- ---------------------------------------------------------------------------
-- Access helpers.
--
-- All SECURITY DEFINER on purpose. A policy on bootcamp_members that
-- sub-selects bootcamp_members re-triggers RLS and Postgres aborts with
-- "infinite recursion detected in policy for relation bootcamp_members".
-- Reading inside a definer function bypasses RLS and breaks the loop.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_bootcamp_member(p_bootcamp_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bootcamp_members
        WHERE bootcamp_id = p_bootcamp_id AND user_id = auth.uid()
    ) OR EXISTS (
        SELECT 1 FROM bootcamps WHERE id = p_bootcamp_id AND owner_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_bootcamp_moderator(p_bootcamp_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bootcamp_members
        WHERE bootcamp_id = p_bootcamp_id
          AND user_id = auth.uid()
          AND role IN ('trainer', 'admin', 'group_leader')
    ) OR EXISTS (
        SELECT 1 FROM bootcamps WHERE id = p_bootcamp_id AND owner_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.channel_bootcamp(p_channel_id uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT bootcamp_id FROM channels WHERE id = p_channel_id;
$$;

-- Is the caller on a specific channel's roster?
CREATE OR REPLACE FUNCTION public.is_channel_member(p_channel_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM channel_members
        WHERE channel_id = p_channel_id AND user_id = auth.uid()
    );
$$;

-- Bootcamp-level oversight: owner, trainer or admin. Deliberately excludes
-- group_leader, who only reaches private channels they actually belong to.
CREATE OR REPLACE FUNCTION public.is_bootcamp_staff(p_bootcamp_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM bootcamp_members
        WHERE bootcamp_id = p_bootcamp_id
          AND user_id = auth.uid()
          AND role IN ('trainer', 'admin')
    ) OR EXISTS (
        SELECT 1 FROM bootcamps WHERE id = p_bootcamp_id AND owner_id = auth.uid()
    );
$$;

-- Can the caller see this channel at all?
--
-- A PUBLIC channel is open to every member of its bootcamp. A PRIVATE channel
-- is restricted to its channel_members roster, plus the bootcamp owner and any
-- trainer/admin — they keep oversight so they can moderate what they are
-- accountable for. Note group_leader is deliberately NOT blanket-granted: a
-- group leader sees only the private sub-chats they actually belong to.
--
-- Before this existed, is_private was decorative: every policy keyed off
-- bootcamp membership alone, so any member could read every "private" channel.
--
-- Used by the messages and channel_members policies, which read a DIFFERENT
-- table than the one they guard. The channels policy itself cannot use this —
-- see the note on channels_select below.
CREATE OR REPLACE FUNCTION public.can_access_channel(p_channel_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE
AS $$
    SELECT EXISTS (
        SELECT 1 FROM channels c
        WHERE c.id = p_channel_id
          AND (
                (COALESCE(c.is_private, false) = false AND public.is_bootcamp_member(c.bootcamp_id))
             OR public.is_channel_member(c.id)
             OR public.is_bootcamp_staff(c.bootcamp_id)
          )
    );
$$;


-- ---------------------------------------------------------------------------
-- Pin/unpin as a moderator action.
--
-- The messages UPDATE policy is deliberately author-only, so a trainer could
-- not pin someone else's message. This flips is_pinned and nothing else.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_pin_message(p_message_id uuid, p_pinned boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_channel_id uuid;
    v_bootcamp_id uuid;
BEGIN
    SELECT m.channel_id, c.bootcamp_id INTO v_channel_id, v_bootcamp_id
    FROM messages m JOIN channels c ON c.id = m.channel_id
    WHERE m.id = p_message_id;

    IF v_bootcamp_id IS NULL THEN
        RAISE EXCEPTION 'Message not found';
    END IF;

    IF NOT public.can_access_channel(v_channel_id) THEN
        RAISE EXCEPTION 'No access to this channel';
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
-- Retention: drop messages older than 7 days, keeping pinned and helpful ones.
--
-- NOT scheduled by default. To run it nightly, enable pg_cron under
-- Database -> Extensions, then:
--   SELECT cron.schedule('delete-old-messages', '0 0 * * *',
--                        $$ SELECT public.delete_old_messages(); $$);
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_old_messages()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    DELETE FROM messages
    WHERE created_at < NOW() - INTERVAL '7 days'
      AND is_pinned = false
      AND id NOT IN (
          SELECT message_id FROM helpful_votes
          GROUP BY message_id HAVING COUNT(*) >= 3
      );
END;
$$;

CREATE OR REPLACE VIEW helpful_messages_view AS
SELECT m.*, COUNT(hv.id) AS vote_count
FROM messages m
JOIN helpful_votes hv ON m.id = hv.message_id
GROUP BY m.id
HAVING COUNT(hv.id) >= 3;

-- Run the view as its caller so it cannot bypass the policies below.
ALTER VIEW helpful_messages_view SET (security_invoker = true);


-- ---------------------------------------------------------------------------
-- Realtime.
--
-- Tables are NOT in the supabase_realtime publication by default. Without this
-- the app's postgres_changes subscription never fires. REPLICA IDENTITY FULL is
-- required for DELETE payloads to carry the row id.
-- ---------------------------------------------------------------------------
ALTER TABLE messages      REPLICA IDENTITY FULL;
ALTER TABLE reactions     REPLICA IDENTITY FULL;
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
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
    END LOOP;
END $$;


-- ---------------------------------------------------------------------------
-- Row Level Security.
--
-- A Supabase policy with no TO clause applies to PUBLIC, which includes `anon`
-- — and the anon key ships in the client bundle. The original policies were
-- `USING (true)` with no TO clause, so anyone could read every profile,
-- bootcamp and message with no login at all. Everything below is scoped
-- TO authenticated and checks real membership.
-- ---------------------------------------------------------------------------
ALTER TABLE profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamps        ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamp_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels         ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_members  ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages         ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE helpful_votes    ENABLE ROW LEVEL SECURITY;

-- Drop every existing policy so this file is authoritative regardless of what
-- an earlier version of the schema left behind.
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
CREATE POLICY "profiles_update" ON profiles FOR UPDATE TO authenticated
    USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- bootcamps: visible to members and the owner. The owner clause matters —
-- createBootcamp does INSERT ... RETURNING, and at that instant the creator has
-- no membership row yet, so a members-only policy would break creation.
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

-- channels: public channels to bootcamp members, private ones to their roster.
--
-- This condition is spelled out instead of calling can_access_channel(id), and
-- that is load-bearing. can_access_channel() is STABLE and reads `channels`, so
-- it evaluates against the snapshot from the start of the statement. During
-- INSERT ... RETURNING the new row is not in that snapshot, the EXISTS finds
-- nothing, and creating a channel fails with "new row violates row-level
-- security policy" — a WITH CHECK message for what is really a SELECT-policy
-- failure. Reading is_private/bootcamp_id off the row directly avoids the
-- self-reference; the helpers below only touch other tables.
CREATE POLICY "channels_select" ON channels FOR SELECT TO authenticated
    USING (
        (COALESCE(is_private, false) = false AND public.is_bootcamp_member(bootcamp_id))
        OR public.is_channel_member(id)
        OR public.is_bootcamp_staff(bootcamp_id)
    );
CREATE POLICY "channels_insert" ON channels FOR INSERT TO authenticated
    WITH CHECK (public.is_bootcamp_moderator(bootcamp_id) AND created_by = auth.uid());
CREATE POLICY "channels_update" ON channels FOR UPDATE TO authenticated
    USING (public.is_bootcamp_moderator(bootcamp_id))
    WITH CHECK (public.is_bootcamp_moderator(bootcamp_id));
CREATE POLICY "channels_delete" ON channels FOR DELETE TO authenticated
    USING (public.is_bootcamp_moderator(bootcamp_id));

-- channel_members: the roster of a channel you can see. RLS was previously
-- enabled here with NO policy at all, which denies everything — so creating a
-- private channel silently failed to add its own creator.
CREATE POLICY "channel_members_select" ON channel_members FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.can_access_channel(channel_id));
CREATE POLICY "channel_members_insert" ON channel_members FOR INSERT TO authenticated
    WITH CHECK (
        public.is_bootcamp_moderator(public.channel_bootcamp(channel_id))
        OR user_id = auth.uid()
    );
CREATE POLICY "channel_members_update" ON channel_members FOR UPDATE TO authenticated
    USING (public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)));
CREATE POLICY "channel_members_delete" ON channel_members FOR DELETE TO authenticated
    USING (user_id = auth.uid() OR public.is_bootcamp_moderator(public.channel_bootcamp(channel_id)));

-- messages: gated on channel access, so private channels stay private. Update
-- is author-only so nobody can rewrite someone else's words; moderators remove
-- via DELETE and pin via toggle_pin_message().
CREATE POLICY "messages_select" ON messages FOR SELECT TO authenticated
    USING (public.can_access_channel(channel_id));
CREATE POLICY "messages_insert" ON messages FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id AND public.can_access_channel(channel_id));
CREATE POLICY "messages_update" ON messages FOR UPDATE TO authenticated
    USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "messages_delete" ON messages FOR DELETE TO authenticated
    USING (
        auth.uid() = user_id
        OR (
            public.can_access_channel(channel_id)
            AND public.is_bootcamp_moderator(public.channel_bootcamp(channel_id))
        )
    );

-- reactions / helpful votes: the EXISTS sub-select is itself filtered by the
-- messages policy above, so these are visible exactly when their message is.
CREATE POLICY "reactions_select" ON reactions FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM messages m WHERE m.id = reactions.message_id));
CREATE POLICY "reactions_insert" ON reactions FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id
                AND EXISTS (SELECT 1 FROM messages m WHERE m.id = reactions.message_id));
CREATE POLICY "reactions_delete" ON reactions FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "helpful_votes_select" ON helpful_votes FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM messages m WHERE m.id = helpful_votes.message_id));
CREATE POLICY "helpful_votes_insert" ON helpful_votes FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id
                AND EXISTS (SELECT 1 FROM messages m WHERE m.id = helpful_votes.message_id));
CREATE POLICY "helpful_votes_delete" ON helpful_votes FOR DELETE TO authenticated
    USING (auth.uid() = user_id);


-- ---------------------------------------------------------------------------
-- Storage: the `attachments` bucket used by the paperclip button.
--
-- Without this bucket every upload fails with "Bucket not found" and the app
-- shows "File upload failed."
--
-- The bucket is PUBLIC because the app stores a permanent public URL on the
-- message row and renders it directly. Paths are unguessable UUIDs, but note
-- that anyone holding a URL can fetch the file without signing in — including
-- for a file posted in a private channel. Making this fully private means
-- switching to createSignedUrl() at render time and storing the path instead
-- of the URL.
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('attachments', 'attachments', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "attachments_insert" ON storage.objects;
DROP POLICY IF EXISTS "attachments_select" ON storage.objects;
DROP POLICY IF EXISTS "attachments_delete" ON storage.objects;

-- Uploads land in a folder named after the uploader's uid (the app builds the
-- path as `${user.id}/${uuid}.ext`), so nobody can write into someone else's.
CREATE POLICY "attachments_insert" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'attachments'
        AND (storage.foldername(name))[1] = auth.uid()::text
    );
CREATE POLICY "attachments_select" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'attachments');
CREATE POLICY "attachments_delete" ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'attachments' AND owner = auth.uid());


-- ---------------------------------------------------------------------------
-- Verify. Expected results in comments.
-- ---------------------------------------------------------------------------
-- Must list channels, helpful_votes, messages, reactions:
--   SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
--
-- Every row must show {authenticated} — never {public}:
--   SELECT tablename, policyname, roles FROM pg_policies WHERE schemaname = 'public';
--
-- Must return one row:
--   SELECT id, public FROM storage.buckets WHERE id = 'attachments';
