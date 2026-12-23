#!/usr/bin/env node
// Two tools for agents: hand work over, and find out what the person decided.
// There is no approve tool. The database would refuse it anyway.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { reply } from '../web/reply.js';

const { SUPABASE_URL, SUPABASE_ANON_KEY, AGENT_EMAIL, AGENT_PASSWORD } = process.env;
const missing = Object.entries({ SUPABASE_URL, SUPABASE_ANON_KEY, AGENT_EMAIL, AGENT_PASSWORD })
  .filter(([, value]) => !value).map(([name]) => name);
if (missing.length) {
  console.error(`Missing: ${missing.join(', ')}. See .env.example.`);
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { error: signInError } = await db.auth.signInWithPassword({ email: AGENT_EMAIL, password: AGENT_PASSWORD });
if (signInError) {
  console.error(`Could not sign in as ${AGENT_EMAIL}: ${signInError.message}`);
  process.exit(1);
}

const text = (value) => ({ content: [{ type: 'text', text: value }] });
const failed = (value) => ({ ...text(value), isError: true });
const COLUMNS = 'id, title, draft, created_at, decisions (outcome, note, final_draft)';

const server = new McpServer({ name: 'approval-queue', version: '0.1.0' });

server.registerTool('submit_for_approval', {
  title: 'Submit for approval',
  description:
    'Hand a finished draft to a person before anything leaves the team: a mail, a post, a design or a release. ' +
    'Submit the full text that would go out, not a summary. Do not act until check_decision says it is approved.',
  inputSchema: {
    kind: z.enum(['mail', 'post', 'design', 'release']),
    title: z.string().min(3).max(120).describe('What this is, in words the person would use. Not "Approval needed".'),
    draft: z.string().min(1).describe('The full text that goes out if the person says yes.'),
    reason: z.string().min(1).describe('Why a person has to look at this: what you were unsure about or what cannot be undone.'),
    blocks: z.string().optional().describe('What stops if nobody answers. Leave out if nothing does. Needs blocked_from.'),
    blocked_from: z.string().datetime({ offset: true }).optional()
      .describe('When it stops, ISO 8601 with time zone. This decides the place in the queue. Needs blocks.'),
  },
}, async (input) => {
  if (!input.blocks !== !input.blocked_from) {
    return failed('Send blocks and blocked_from together. A deadline has to name what it holds up.');
  }
  const { data, error } = await db.from('items').insert(input).select('id').single();
  if (error) return failed(`Not submitted: ${error.message}`);
  return text(`Submitted with id ${data.id}. It is waiting for a person. Do not act on it yet.`);
});

server.registerTool('check_decision', {
  title: 'Check a decision',
  description: 'See what the person decided. Without an id, lists your last 20 items, so you can pick up where an earlier session stopped.',
  inputSchema: { id: z.string().uuid().optional() },
  annotations: { readOnlyHint: true },
}, async ({ id }) => {
  if (!id) {
    const { data, error } = await db.from('items').select(COLUMNS).order('created_at', { ascending: false }).limit(20);
    if (error) return failed(error.message);
    if (!data.length) return text('You have not submitted anything yet.');
    return text(data.map((item) => `${item.id}  ${item.decisions?.outcome ?? 'waiting'}  ${item.title}`).join('\n'));
  }
  const { data, error } = await db.from('items').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) return failed(error.message);
  if (!data) return failed(`No item of yours has the id ${id}.`);
  return text(reply(data, data.decisions));
});

await server.connect(new StdioServerTransport());
