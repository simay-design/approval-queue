// What the agent is told. The MCP server sends this text and the web page shows it,
// so a person can check how their decision reads on the other side.
export function reply(item, decision) {
  if (!decision) {
    return `Waiting. "${item.title}" has no decision yet. Do not act on it. You can carry on with other work and check again later.`;
  }
  if (decision.outcome === 'declined') {
    return `Declined. Do not act on "${item.title}".\nReason: ${decision.note}\nIf you revise it, submit it as a new item.`;
  }
  const edited = decision.final_draft != null;
  return [
    `Approved. You can go ahead with "${item.title}".`,
    edited
      ? 'The person changed the draft. Use exactly this text, not yours:'
      : 'Use exactly this text:',
    decision.final_draft ?? item.draft,
    ...(decision.note ? [`Note: ${decision.note}`] : []),
  ].join('\n');
}
