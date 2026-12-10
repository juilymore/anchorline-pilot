// One-off: record mail the system already sent (before sent mail was logged in full) by reading the Sent folder for our X-Anchorline header.
(async () => {
  const { ImapFlow } = await import('imapflow'); const { simpleParser } = await import('mailparser'); const { env } = await import('../lib/env'); const { q, migrate } = await import('../lib/db');
  await migrate(); const e = env();
  const c = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: e.gmailAddress, pass: e.gmailPassword }, logger: false }); await c.connect();
  let added = 0, updated = 0;
  try {
    const lock = await c.getMailboxLock('[Gmail]/Sent Mail', { readOnly: true });
    try {
      const uids = (await c.search({ header: { 'X-Anchorline': '1' }, since: new Date(Date.now() - 30 * 86400_000) })) as number[];
      for (const uid of uids) {
        const msg = await c.fetchOne(String(uid), { source: true }, { uid: true }); if (!msg || !msg.source) continue; const p = await simpleParser(msg.source);
        if (!p.headers.get('x-anchorline')) continue; /* Gmail header search can over-match: keep only our own mail */ const id = p.messageId ?? `sent:${uid}`; const to = (Array.isArray(p.to) ? p.to[0] : p.to)?.value?.[0]?.address ?? ''; const when = (p.date ?? new Date()).toISOString(); const body = (p.text ?? '').slice(0, 6000); const subj = p.subject ?? '';
        const near = await q(`SELECT id FROM emails WHERE direction='out' AND (message_id=$1 OR (subject=$2 AND abs(extract(epoch from received_at - $3::timestamptz)) < 240)) LIMIT 1`, [id, subj, when]);
        if (near.length) { await q(`UPDATE emails SET to_addr=COALESCE(to_addr,$2), body=COALESCE(body,$3), result=COALESCE(result,'sent'), received_at=$4 WHERE id=$1`, [near[0].id, to, body, when]); updated++; }
        else { await q(`INSERT INTO emails(message_id,direction,from_addr,subject,authorised,to_addr,body,result,received_at) VALUES($1,'out',$2,$3,false,$4,$5,'sent',$6) ON CONFLICT (message_id) DO NOTHING`, [id, e.gmailAddress, subj, to, body, when]); added++; }
      }
    } finally { lock.release(); }
  } finally { await c.logout().catch(() => {}); }
  console.log('backfill: added', added, 'updated', updated);
})().catch(err => { console.error('FAILED', err.message); process.exit(1); });
