// Invented studio, invented clients. Times are relative to now, so the queue always looks alive.
const HOUR = 36e5;
const at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();

export const sample = () => [
  {
    id: 's1', agent: 'Mail agent', kind: 'mail', created_at: at(-5), blocked_from: at(-2),
    title: 'New delivery date for Northwind',
    blocks: 'Northwind cannot book their testers',
    reason: 'It moves a date you promised on the call, so I did not want to send it myself.',
    draft: 'Hi Emma,\n\nThe prototype needs two more days. We found that the export step loses the last row, and we want to fix it before your testers see it.\n\nYou will have it on Thursday at 10:00. Everything else stays as planned.\n\nBest,\nAda',
  },
  {
    id: 's2', agent: 'Release agent', kind: 'release', created_at: at(-1), blocked_from: at(4),
    title: 'Release 2.4 of the booking app',
    blocks: 'The release window closes and the next one is Monday',
    reason: 'One migration drops a column. All checks pass, but it cannot be undone after release.',
    draft: 'What changes\n- People can move a booking without cancelling it.\n- The calendar opens on the next free day.\n\nWhat cannot be undone\n- The column bookings.old_slot is dropped. It has been empty since version 2.2.\n\nIf something goes wrong\n- Version 2.3 can be restored, but moved bookings would show their first date.',
  },
  {
    id: 's3', agent: 'Design agent', kind: 'design', created_at: at(-20), blocked_from: at(27),
    title: 'Shorter sign-up form for Fern',
    blocks: 'Development of the sign-up page starts',
    reason: 'I removed a field the client asked for in March. You may know why it was there.',
    draft: 'The form goes from seven fields to four: name, email, company, password.\n\nRemoved: phone number, team size, and "How did you hear about us?". Phone number was the field where most test users stopped.\n\nTeam size moves to the first screen after sign-up, where it changes what people see.',
  },
  {
    id: 's4', agent: 'Social agent', kind: 'post', created_at: at(-7), blocked_from: null, blocks: null,
    title: 'Post about the export bug we fixed',
    reason: 'It says in public that we shipped a bug. The tone is yours to judge.',
    draft: 'Our export lost the last row of every table. Nobody told us for three weeks, because the file looked complete.\n\nNow the export says how many rows it wrote. If the number is wrong, you see it before your boss does.',
  },
  {
    id: 's5', agent: 'Mail agent', kind: 'mail', created_at: at(-30), blocked_from: null, blocks: null,
    title: 'Thank-you note to the test group',
    reason: 'Twelve people get this mail and it is the first time we write to them.',
    draft: 'Hello,\n\nThank you for testing the new calendar last week. Three things you pointed out are already changed, and the list is below.\n\nIf you would like to join the next round, you only have to reply with "yes".\n\nAda',
  },
];
