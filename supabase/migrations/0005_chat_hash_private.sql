-- Birds in HK · visitors can read shared chat lines, but not the anonymous sender code beside them.
-- Run once in the Supabase SQL editor, after 0002. It changes who may read, not any stored row.
revoke select on public.memorial_chat from anon, authenticated;
grant select (id, created_at, name, body, x, z, hidden, speaker) on public.memorial_chat to anon, authenticated;
