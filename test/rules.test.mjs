// Runs the real migration in Postgres (PGlite) and checks who can do what.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const PERSON = '00000000-0000-0000-0000-000000000001';
const MAIL = '00000000-0000-0000-0000-00000000000a';
const SOCIAL = '00000000-0000-0000-0000-00000000000b';
const db = new PGlite();

before(async () => {
  // The parts of Supabase the migration relies on.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/0001_queue.sql', import.meta.url), 'utf8'));
  await db.exec(`
    insert into auth.users values ('${PERSON}'), ('${MAIL}'), ('${SOCIAL}');
    insert into members values ('${PERSON}', 'Ada', 'person'), ('${MAIL}', 'Mail agent', 'agent'), ('${SOCIAL}', 'Social agent', 'agent');
  `);
});

const as = (user, sql, params = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
  await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
  return (await tx.query(sql, params)).rows;
});
const submit = async (user = MAIL, extra = {}) => {
  const item = { kind: 'mail', title: 'Reply to Northwind', draft: 'Hi', reason: 'First mail to a new client', ...extra };
  const keys = Object.keys(item);
  const [row] = await as(user, `insert into items (${keys}) values (${keys.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(item));
  return row.id;
};
const decide = (user, id, outcome = 'approved', note = null, draft = null) =>
  as(user, 'insert into decisions (item_id, outcome, note, final_draft) values ($1, $2, $3, $4)', [id, outcome, note, draft]);

test('an agent submits, a person approves, the agent reads the answer', async () => {
  const id = await submit();
  await decide(PERSON, id, 'approved', null, 'Hello');
  const [row] = await as(MAIL, 'select outcome, final_draft from decisions where item_id = $1', [id]);
  assert.deepEqual(row, { outcome: 'approved', final_draft: 'Hello' });
});

test('an agent cannot approve its own work', async () => {
  await assert.rejects(decide(MAIL, await submit()), /row-level security/);
});

test('a person cannot submit as an agent', async () => {
  await assert.rejects(submit(PERSON), /row-level security/);
});

test('an agent cannot see another agent\'s items or decisions', async () => {
  const id = await submit();
  await decide(PERSON, id);
  assert.equal((await as(SOCIAL, 'select 1 from items where id = $1', [id])).length, 0);
  assert.equal((await as(SOCIAL, 'select 1 from decisions where item_id = $1', [id])).length, 0);
});

test('an agent cannot pretend to be someone else or change the time', async () => {
  await assert.rejects(submit(MAIL, { agent_id: SOCIAL }), /permission denied/);
  await assert.rejects(submit(MAIL, { created_at: '2020-01-01' }), /permission denied/);
});

test('nobody can change a draft after it was submitted', async () => {
  const id = await submit();
  for (const user of [MAIL, PERSON]) {
    await assert.rejects(as(user, `update items set draft = 'x' where id = $1`, [id]), /permission denied/);
  }
});

test('an item is decided once', async () => {
  const id = await submit();
  await decide(PERSON, id);
  await assert.rejects(decide(PERSON, id, 'declined', 'Changed my mind'), /duplicate key/);
});

test('a decline needs a reason', async () => {
  await assert.rejects(decide(PERSON, await submit(), 'declined', '  '), /decline_needs_note/);
  await assert.rejects(decide(PERSON, await submit(), 'declined'), /decline_needs_note/);
});

test('a deadline has to name what it holds up', async () => {
  await assert.rejects(submit(MAIL, { blocked_from: '2030-01-01' }), /check constraint/);
  await assert.rejects(submit(MAIL, { blocks: 'The launch' }), /check constraint/);
});

test('someone who is not signed in sees nothing', async () => {
  await assert.rejects(as(null, 'select * from items'), /permission denied/);
});
