-- FLASHCARD APP DATA RESET
-- Run this once in Supabase Dashboard > SQL Editor.
-- DESTRUCTIVE: permanently deletes every existing auth account and all
-- vocabulary/project data used by this app. This cannot be undone.
-- The app tables referenced by the current source code are:
--   public.flashcards
--   public.flashcard_projects
--
-- Run as the project owner in the Supabase SQL Editor, not from the website.

begin;

delete from public.flashcards;
delete from public.flashcard_projects;
delete from auth.users;

commit;
