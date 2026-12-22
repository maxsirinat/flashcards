-- FLASHCARDS: FULL AUTH + DATA RESET
-- WARNING: Running this script permanently deletes ALL Supabase Auth users,
-- all vocabulary projects, and all flashcards in this project.
-- Run only in the Supabase SQL Editor for the intended project.

begin;

-- Remove app data tables first. CASCADE also removes their old policies/indexes.
drop table if exists public.flashcards cascade;
drop table if exists public.flashcard_projects cascade;

-- Permanently remove every registered member account in this Supabase project.
delete from auth.users;

-- Rebuild the app data schema from a clean state.
create table public.flashcard_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  created_at timestamptz not null default now()
);

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.flashcard_projects(id) on delete cascade,
  word text not null check (char_length(trim(word)) > 0),
  translation text not null default '',
  created_at timestamptz not null default now()
);

create index flashcard_projects_user_created_idx
  on public.flashcard_projects (user_id, created_at desc);

create index flashcards_project_created_idx
  on public.flashcards (project_id, created_at desc);

create index flashcards_user_idx
  on public.flashcards (user_id);

alter table public.flashcard_projects enable row level security;
alter table public.flashcards enable row level security;

-- A signed-in member can access only their own projects.
create policy "Members can read their own projects"
  on public.flashcard_projects for select to authenticated
  using (auth.uid() = user_id);

create policy "Members can create their own projects"
  on public.flashcard_projects for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Members can update their own projects"
  on public.flashcard_projects for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Members can delete their own projects"
  on public.flashcard_projects for delete to authenticated
  using (auth.uid() = user_id);

-- A signed-in member can access only their own flashcards.
create policy "Members can read their own flashcards"
  on public.flashcards for select to authenticated
  using (auth.uid() = user_id);

create policy "Members can create their own flashcards"
  on public.flashcards for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.flashcard_projects p
      where p.id = project_id and p.user_id = auth.uid()
    )
  );

create policy "Members can update their own flashcards"
  on public.flashcards for update to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.flashcard_projects p
      where p.id = project_id and p.user_id = auth.uid()
    )
  );

create policy "Members can delete their own flashcards"
  on public.flashcards for delete to authenticated
  using (auth.uid() = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.flashcard_projects to authenticated;
grant select, insert, update, delete on public.flashcards to authenticated;

commit;

-- After running successfully, create a new account through the app.
