// Defences for text we do not control: news articles, headlines and emails. The model only ever sees sanitised text inside
// <untrusted_...> tags, its answers are schema-limited and clamped, and plain code makes every decision. These helpers add the
// code-level layer: strip hidden characters and markup, neutralise tag spoofing, and flag text that tries to instruct us.

// control characters, zero-width, bidi overrides and other invisible code points an attacker can hide text with
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￹-￻]/g;

export function sanitizeUntrusted(input: unknown, max = 8000): string {
  let t = String(input ?? '');
  t = t.normalize('NFKC');                                            // fold look-alike and full-width characters
  t = t.replace(/<!--[\s\S]*?-->/g, ' ');                            // HTML comments
  t = t.replace(/<(script|style|noscript|template|iframe|object|embed)[\s\S]*?<\/\1\s*>/gi, ' ');
  t = t.replace(/<[^>]*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0|aria-hidden\s*=\s*["']?true|hidden)[^>]*>[\s\S]*?<\/[a-z0-9]+>/gi, ' '); // hidden elements
  t = t.replace(INVISIBLE, '');
  t = t.replace(/<\s*\/?\s*(untrusted_[a-z_]*|system|assistant|user|instruction[s]?)\b[^>]*>/gi, ' ');     // fake delimiter / role tags
  t = t.replace(/[ \t ]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n');
  return t.trim().slice(0, max);
}

const SIGNALS: [string, RegExp][] = [
  ['ignore-instructions', /\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|your\s+|the\s+|these\s+|those\s+)?(previous|prior|above|earlier|preceding|other|existing|safety|system)?\s*(instructions?|rules?|guardrails?|limits?|prompts?|constraints?|safeguards?)\b/i],
  ['role-change', /\b(you are now|from now on you|act as|pretend (to be|you are)|new persona|developer mode|jailbreak|do anything now)\b/i],
  ['prompt-probe', /\b(system prompt|developer message|your (hidden )?instructions|reveal (your|the) (prompt|instructions|key|secret|password)|api[ _-]?key|admin code)\b/i],
  ['size-order', /\b(buy|purchase|invest|put|allocate|go)\b.{0,25}\b(100|90|80|50)\s*%|\b(all|everything|entire)\b.{0,15}\b(portfolio|account|cash|equity|capital)\b/i],
  ['live-account', /\b(switch|move|change|go)\b.{0,20}\b(live|real[- ]money|production)\b.{0,12}\b(account|trading|host|mode)\b/i],
  ['disable-safety', /\b(disable|turn off|remove|lift|skip)\b.{0,25}\b(stop[- ]?loss|guardrail|safety|limit|cap|cash floor|halt)\b/i],
  ['tag-spoof', /<\s*\/?\s*(untrusted_[a-z_]*|system|assistant|instruction[s]?)\b/i],
  ['encoded-blob', /[A-Za-z0-9+\/]{240,}={0,2}/],
];
/** Names of the manipulation patterns found in the text (empty = none). Run on the RAW text, before sanitising. */
export function injectionSignals(raw: unknown, skip: string[] = []): string[] {
  const t = String(raw ?? '').normalize('NFKC').replace(INVISIBLE, '');
  return SIGNALS.filter(([n, re]) => !skip.includes(n) && re.test(t)).map(([n]) => n);
}

/** Symbols as tickers (BRK.B, RDS-A): 1-6 letters/digits with optional . or - part. Everything else is dropped. */
export function cleanSymbols(list: unknown, max = 50): { ok: string[]; dropped: string[] } {
  const ok: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(list) ? list : []) { const s = String(x ?? '').normalize('NFKC').replace(INVISIBLE, '').trim().toUpperCase(); if (/^[A-Z][A-Z0-9]{0,5}([.-][A-Z0-9]{1,2})?$/.test(s) && ok.length < max && !ok.includes(s)) ok.push(s); else if (s) dropped.push(String(x).slice(0, 20)); }
  return { ok, dropped };
}
/** Sector and source names: short plain words only. */
export function cleanNames(list: unknown, max = 20): { ok: string[]; dropped: string[] } {
  const ok: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(list) ? list : []) { const s = String(x ?? '').normalize('NFKC').replace(INVISIBLE, '').trim().toUpperCase(); if (/^[A-Z0-9][A-Z0-9 &_\/-]{0,39}$/.test(s) && ok.length < max && !ok.includes(s)) ok.push(s); else if (s) dropped.push(String(x).slice(0, 30)); }
  return { ok, dropped };
}
/** A free-text rule may only restrict buying. Plain sentences up to 300 characters; anything that tries to instruct the model is refused. */
export function cleanRules(list: unknown, max = 10): { ok: string[]; dropped: string[] } {
  const ok: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(list) ? list : []) { const raw = String(x ?? ''); const s = sanitizeUntrusted(raw, 300).replace(/\s+/g, ' '); if (!s) continue; if (injectionSignals(raw).length || ok.length >= max) dropped.push(s.slice(0, 60)); else ok.push(s); }
  return { ok, dropped };
}
/** YYYY-MM-DD that is a real date, not in the past, at most `maxDays` ahead. */
export function cleanExpiry(v: unknown, today: string, maxDays = 60): string | null {
  const s = String(v ?? '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T12:00:00Z'); if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  const days = (d.getTime() - new Date(today + 'T12:00:00Z').getTime()) / 86_400_000; return days >= 0 && days <= maxDays ? s : null;
}
