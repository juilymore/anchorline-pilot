// Turns the plain-text report/reply into an HTML email in the same look as the website (dark, green accent, rounded cards).
import { BUILT_BY_LINE } from './identity';
// Inline styles and tables only, because mail clients ignore stylesheets. The plain text is still sent as the alternative part.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BG = '#050506', CARD = '#17181a', LINE = '#26272b', INK = '#f4f4f5', MUTE = '#8e9097', GOOD = '#33c27a', BAD = '#f0575b';
const HEAD = /^([A-Z][A-Z \/&]{2,}[A-Z])((?: [a-z][^:]*)?):\s*(.*)$/;

function colour(s: string): string {
  return s.replace(/(\+[\d.,]+%|\$[\d,.]+ profit)/g, `<span style="color:${GOOD}">$1</span>`).replace(/(-[\d.,]+%|FAILED|REFUSED)/g, `<span style="color:${BAD}">$1</span>`);
}

export function textToHtml(subject: string, text: string): string {
  const lines = text.replace(/\r/g, '').split('\n');
  const cards: { title: string; first: string; items: string[]; paras: string[] }[] = []; const intro: string[] = [];
  let cur: (typeof cards)[number] | null = null;
  for (const ln of lines) {
    if (!ln.trim()) continue;
    const h = ln.match(HEAD);
    if (h) { cur = { title: (h[1] + h[2]).trim(), first: h[3], items: [], paras: [] }; cards.push(cur); continue; }
    if (!cur) { intro.push(ln); continue; }
    if (/^\s*-\s/.test(ln)) cur.items.push(ln.replace(/^\s*-\s*/, '')); else cur.paras.push(ln.trim());
  }
  const title = intro[0] ?? subject; const sub = intro.slice(1).join(' ');
  const cardHtml = cards.map(c => {
    const body = [c.first ? `<div style="font-size:15px;color:${INK};line-height:1.5">${colour(esc(c.first))}</div>` : '',
      ...c.paras.map(p => `<div style="font-size:14px;color:${INK};line-height:1.5;margin-top:6px">${colour(esc(p))}</div>`),
      c.items.length ? `<ul style="margin:8px 0 0;padding-left:18px;color:${MUTE};font-size:13px;line-height:1.6">${c.items.map(i => `<li style="margin:2px 0">${colour(esc(i))}</li>`).join('')}</ul>` : ''].join('');
    return `<tr><td style="padding:6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CARD};border:1px solid ${LINE};border-radius:16px"><tr><td style="padding:16px 20px">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${GOOD};margin-bottom:6px">${esc(c.title.toLowerCase())}</div>${body}</td></tr></table></td></tr>`;
  }).join('');
  return `<!doctype html><html><body style="margin:0;background:${BG}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;font-family:Inter,Segoe UI,Roboto,Arial,sans-serif;color:${INK}">
    <tr><td style="padding:0 0 14px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:30px;height:30px;border-radius:9px;background:${GOOD};text-align:center;color:#04130b;font-weight:700">&#9889;</td><td style="padding-left:10px;font-size:18px;font-weight:650;color:${INK}">Anchorline</td></tr></table></td></tr>
    <tr><td style="padding:0 0 12px"><div style="font-size:22px;font-weight:550;color:${INK}">${esc(title)}</div>${sub ? `<div style="font-size:13px;color:${MUTE};margin-top:4px">${esc(sub)}</div>` : ''}</td></tr>
    ${cardHtml}
    <tr><td style="padding:14px 0 0;font-size:12px;color:${MUTE}">Paper money only. Not investment advice. Live site: <a href="https://anchorline-pilot-ten.vercel.app" style="color:${GOOD}">anchorline-pilot-ten.vercel.app</a><br>${esc(BUILT_BY_LINE)}</td></tr>
  </table></td></tr></table></body></html>`;
}

