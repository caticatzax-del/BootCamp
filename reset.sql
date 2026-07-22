-- =============================================================================
-- BootCamp — destructive reset. Run in the Supabase SQL editor.
--
-- ⚠️  THIS DELETES EVERY ACCOUNT AND EVERY MESSAGE, including yours.
--
-- This file ONLY deletes data. It does not define or repair anything.
-- Run schema.sql afterwards to (re)assert tables, functions, policies, the
-- Realtime publication and the storage bucket — schema.sql is idempotent and
-- safe to run at any time, on a fresh project or the live one.
--
--   1. reset.sql   (this file — wipes data)
--   2. schema.sql  (rebuilds everything else)
-- =============================================================================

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

-- Cascades into profiles and everything hanging off them.
DELETE FROM auth.users;

-- NOTE: uploaded files are NOT removed here. Postgres refuses direct deletes
-- from storage.objects — a trigger raises
--   "Direct deletion from storage tables is not allowed. Use the Storage API
--    instead." (storage.protect_delete)
-- and because the SQL editor runs the script in one transaction, including such
-- a statement rolls back the whole wipe. Empty the bucket from the dashboard
-- (Storage -> attachments -> select all -> delete) or via the Storage API.
-- Orphaned files are harmless: nothing references them once messages are gone.

-- Expect all zeros:
--   SELECT (SELECT count(*) FROM auth.users) users,
--          (SELECT count(*) FROM profiles)   profiles,
--          (SELECT count(*) FROM messages)   messages;
