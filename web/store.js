// Two sources with the same four methods: sample data in memory, or Supabase.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { sample } from './sample.js';

const COLUMNS = 'id, kind, title, draft, reason, blocks, blocked_from, created_at, members (name), decisions (outcome, note, final_draft, decided_at)';

function sampleStore() {
  const items = sample().map((item) => ({ ...item, decision: null }));
  return {
    signedIn: async () => true,
    load: async () => items.map((item) => ({ ...item })),
    decide: async (id, decision) => {
      items.find((item) => item.id === id).decision = { ...decision, decided_at: new Date().toISOString() };
    },
  };
}

async function supabaseStore() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.121.0');
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const check = ({ data, error }) => { if (error) throw error; return data; };
  return {
    signedIn: async () => Boolean(check(await db.auth.getSession()).session),
    signIn: async (email, password) => check(await db.auth.signInWithPassword({ email, password })),
    load: async () => check(await db.from('items').select(COLUMNS).order('created_at', { ascending: false }).limit(200))
      .map(({ members, decisions, ...item }) => ({ ...item, agent: members.name, decision: decisions })),
    decide: async (id, { outcome, note, final_draft }) =>
      check(await db.from('decisions').insert({ item_id: id, outcome, note, final_draft })),
  };
}

export const openStore = () => (SUPABASE_URL ? supabaseStore() : sampleStore());
