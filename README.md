# Approval queue

AI agents prepare work, and a person decides what goes out. Agents hand over their drafts through MCP, the person answers on one page, and everything is stored in Supabase.

![The queue on the left, one mail with its reason and draft on the right](docs/queue.png)

**[Try it in the browser](https://simay-design.github.io/approval-queue/web/)**, on sample data.

To run it yourself, use `npm run demo` and open http://localhost:4321. It needs only Node 20.11 or newer, not even `npm install`.

## Why it exists

At Astro Studio we work with a lot of AI agents. Their drafts and questions used to be spread over chats, so we found the urgent ones too late. We designed an internal tool called Houston for this, and we use it every day. This repo is a small public version of its main idea, written from scratch with invented data.

## Design decisions

**The queue is sorted by what stops, not by what is new.** An agent can say what is blocked and from when. It has to send both or neither, so it can't set a deadline without naming what it holds up.

**Every item answers two questions before the draft.** What happens if I don't answer, and why did the agent not just do it? You can decide without asking anyone for the background.

**Declining needs a reason.** The agent reads it before it tries again. A plain "no" would bring back the same draft.

**You can see what the agent is told.** Open a decided item and you get the exact words the agent receives. The page and the MCP server use the same file for this, [`web/reply.js`](web/reply.js), so they can't drift apart.

**Undo comes before saving.** A decision is held for six seconds. If the page closes in that time, the item is still waiting, which is the safe way to fail.

**An agent can't approve its own work.** There is no approve tool, and the database refuses it as well. The rules are in [`0001_queue.sql`](supabase/migrations/0001_queue.sql), so they hold even if the interface has a bug.

## What the agent sees

| Tool | What it does |
|---|---|
| `submit_for_approval` | Hands over a finished draft with the reason a person has to look at it |
| `check_decision` | Says whether it is waiting, approved or declined. Without an id it lists the agent's last 20 items, for an agent that starts again and lost its place |

If the person changed the draft, the answer says so and gives the new text:

```
Approved. You can go ahead with "New delivery date for Northwind".
The person changed the draft. Use exactly this text, not yours:
Hi Emma, ...
```

## Use it with your own Supabase project

1. Run [`0001_queue.sql`](supabase/migrations/0001_queue.sql) in the SQL editor of a new project.
2. Under Authentication, add one user for yourself and one for the agent.
3. Tell the database who is who:

   ```sql
   insert into members (id, name, kind)
   select id, 'Ada', 'person' from auth.users where email = 'you@example.com'
   union all
   select id, 'Mail agent', 'agent' from auth.users where email = 'agent@example.com';
   ```

4. Put the project URL and the anon key in [`web/config.js`](web/config.js), then run `npm run demo` and sign in as yourself.
5. Run `npm install` and connect the agent. In Claude Code:

   ```sh
   claude mcp add approval-queue \
     -e SUPABASE_URL=... -e SUPABASE_ANON_KEY=... \
     -e AGENT_EMAIL=agent@example.com -e AGENT_PASSWORD=... \
     -- node /full/path/to/approval-queue/mcp/server.mjs
   ```

The agent signs in as a normal user and never gets the service role key.

## How it was built

This was designed at Astro Studio and the code was written with Claude Code. `npm test` runs the real migration in Postgres and checks ten rules about who can do what. The whole path, from an agent through the page and back, was tried with Postgres and PostgREST on one computer and a stand-in for Supabase Auth. It has not run on a hosted Supabase project yet.

What is missing: images for design items, more than one team, and a message when something urgent arrives.

The font is Manrope, under the [SIL Open Font License](web/font/OFL.txt).
