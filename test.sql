CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Minimal schema for testing
CREATE TABLE auth_users (id UUID PRIMARY KEY);
CREATE TABLE profiles (id UUID PRIMARY KEY REFERENCES auth_users(id));
CREATE TABLE bootcamps (id UUID PRIMARY KEY, owner_id UUID REFERENCES profiles(id));
CREATE TABLE bootcamp_members (
    id UUID PRIMARY KEY,
    bootcamp_id UUID REFERENCES bootcamps(id),
    user_id UUID REFERENCES profiles(id),
    role TEXT
);

ALTER TABLE bootcamp_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Bootcamp members updatable." ON bootcamp_members FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM bootcamps
        WHERE bootcamps.id = bootcamp_members.bootcamp_id
        AND bootcamps.owner_id = (SELECT id FROM auth_users LIMIT 1) -- dummy for auth.uid()
    ) OR
    EXISTS (
        SELECT 1 FROM bootcamp_members bm
        WHERE bm.bootcamp_id = bootcamp_members.bootcamp_id
        AND bm.user_id = (SELECT id FROM auth_users LIMIT 1) -- dummy for auth.uid()
        AND bm.role IN ('admin', 'trainer')
    )
);
