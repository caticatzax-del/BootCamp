-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Profiles (extends auth.users)
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    username TEXT,
    avatar_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Create a profile row automatically whenever someone signs up.
-- The app never inserts into `profiles` itself, but it reads
-- `profiles(email, username)` for every message and member — without this
-- trigger every display name renders as "?" and member lists come back empty.
-- SECURITY DEFINER so the insert bypasses RLS (the new user isn't signed in yet).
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

-- 2. Bootcamps (Servers)
CREATE TABLE bootcamps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    icon_url TEXT,
    owner_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Bootcamp Members & Roles
-- Roles: 'trainer', 'admin', 'group_leader', 'trainee'
CREATE TABLE bootcamp_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bootcamp_id UUID REFERENCES bootcamps(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('trainer', 'admin', 'group_leader', 'trainee')),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(bootcamp_id, user_id)
);

-- 4. Channels
CREATE TABLE channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bootcamp_id UUID REFERENCES bootcamps(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    is_private BOOLEAN DEFAULT false,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Channel Members (For Private Sub-chats created by Group Leaders)
-- custom_role allows group leaders to assign roles within their sub-chat
CREATE TABLE channel_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID REFERENCES channels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    custom_role TEXT, -- e.g., 'Sub-Leader', 'Helper'
    can_pin_messages BOOLEAN DEFAULT false,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(channel_id, user_id)
);

-- 6. Messages
CREATE TABLE messages (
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

-- 7. Reactions (Standard Emotes)
CREATE TABLE reactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(message_id, user_id, emoji)
);

-- 8. Helpful Votes (Special voting system)
CREATE TABLE helpful_votes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(message_id, user_id)
);

-- Create a view for helpful messages (messages with 3 or more votes)
CREATE OR REPLACE VIEW helpful_messages_view AS
SELECT
    m.*,
    COUNT(hv.id) as vote_count
FROM
    messages m
JOIN
    helpful_votes hv ON m.id = hv.message_id
GROUP BY
    m.id
HAVING
    COUNT(hv.id) >= 3;

-- Function to handle auto-deletion of old messages (keep pinned and helpful ones)
CREATE OR REPLACE FUNCTION delete_old_messages()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM messages
    WHERE created_at < NOW() - INTERVAL '7 days'
      AND is_pinned = false
      AND id NOT IN (
          SELECT message_id
          FROM helpful_votes
          GROUP BY message_id
          HAVING COUNT(*) >= 3
      );
END;
$$;

-- Note: Setting up pg_cron requires superuser privileges in Supabase.
-- It's usually done via the Supabase Dashboard SQL Editor.
-- SELECT cron.schedule(
--   'delete-old-messages-job',
--   '0 0 * * *', -- Run every day at midnight
--   $$ SELECT delete_old_messages(); $$
-- );

-- Row Level Security (RLS) setup placeholder (would normally be extensive here, keeping it brief/disabled for the initial prototype or handled via API routes securely if needed, but in standard Supabase we enable it)

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamps ENABLE ROW LEVEL SECURITY;
ALTER TABLE bootcamp_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE helpful_votes ENABLE ROW LEVEL SECURITY;

-- Basic Policies (Very permissive for development prototype, normally strict)
CREATE POLICY "Public profiles are viewable by everyone." ON profiles FOR SELECT USING (true);
CREATE POLICY "Users can insert their own profile." ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own profile." ON profiles FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Bootcamps viewable by members." ON bootcamps FOR SELECT USING (true);
CREATE POLICY "Bootcamps insertable by authenticated users." ON bootcamps FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Bootcamps updatable by owners." ON bootcamps FOR UPDATE USING (auth.uid() = owner_id);

CREATE POLICY "Bootcamp members viewable." ON bootcamp_members FOR SELECT USING (true);
CREATE POLICY "Bootcamp members insertable." ON bootcamp_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Bootcamp members updatable." ON bootcamp_members FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM bootcamp_members bm
        WHERE bm.bootcamp_id = bootcamp_members.bootcamp_id
        AND bm.user_id = auth.uid()
        AND bm.role IN ('admin', 'trainer')
    ) OR
    EXISTS (
        SELECT 1 FROM bootcamps b
        WHERE b.id = bootcamp_members.bootcamp_id
        AND b.owner_id = auth.uid()
    )
);
CREATE POLICY "Bootcamp members deletable." ON bootcamp_members FOR DELETE USING (
    auth.uid() = user_id OR
    EXISTS (
        SELECT 1 FROM bootcamp_members bm
        WHERE bm.bootcamp_id = bootcamp_members.bootcamp_id
        AND bm.user_id = auth.uid()
        AND bm.role IN ('admin', 'trainer')
    ) OR
    EXISTS (
        SELECT 1 FROM bootcamps b
        WHERE b.id = bootcamp_members.bootcamp_id
        AND b.owner_id = auth.uid()
    )
);

CREATE POLICY "Channels viewable." ON channels FOR SELECT USING (true);
CREATE POLICY "Channels insertable." ON channels FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
-- Only the bootcamp owner, or an admin/trainer of that bootcamp, may edit a
-- channel. This was USING (true), which let any signed-in user rename or
-- reconfigure a channel in a bootcamp they had never joined.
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

CREATE POLICY "Messages viewable." ON messages FOR SELECT USING (true);
CREATE POLICY "Messages insertable." ON messages FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
-- Authors edit their own messages, and only their own. This was USING (true),
-- which let any signed-in user rewrite anyone's message in any bootcamp.
-- Deliberately narrower than the DELETE policy below: moderators can remove a
-- message, but nobody may put words in someone else's mouth.
CREATE POLICY "Messages updatable." ON messages FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Messages deletable." ON messages FOR DELETE USING (
    auth.uid() = user_id OR
    EXISTS (
        SELECT 1 FROM channels c
        JOIN bootcamp_members bm ON c.bootcamp_id = bm.bootcamp_id
        WHERE c.id = messages.channel_id
          AND bm.user_id = auth.uid()
          AND bm.role IN ('trainer', 'admin', 'group_leader')
    )
);

CREATE POLICY "Reactions viewable." ON reactions FOR SELECT USING (true);
CREATE POLICY "Reactions insertable." ON reactions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Reactions deletable." ON reactions FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "Helpful votes viewable." ON helpful_votes FOR SELECT USING (true);
CREATE POLICY "Helpful votes insertable." ON helpful_votes FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Helpful votes deletable." ON helpful_votes FOR DELETE USING (auth.uid() = user_id);

-- Storage bucket (Assuming it's done via Dashboard, but here is the policy if SQL is used)
-- insert policy for bucket 'attachments'
