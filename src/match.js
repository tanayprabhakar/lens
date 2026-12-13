// Decides which topic and which columns a post belongs to. Runs at render time,
// so editing a topic re-sorts everything already captured.

const PAPER_DOMAINS = [
  'arxiv.org', 'alphaxiv.org', 'openreview.net', 'huggingface.co', 'semanticscholar.org',
  'ssrn.com', 'nber.org', 'philpapers.org', 'jstor.org', 'plato.stanford.edu',
];

export const isPaperDomain = (d) => PAPER_DOMAINS.some((x) => d === x || d.endsWith('.' + x));

function pattern(term) {
  const body = term.trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
  const pre = /^[\p{L}\p{N}_]/u.test(term) ? '(?<![\\p{L}\\p{N}_])' : '';
  const post = /[\p{L}\p{N}_]$/u.test(term) ? '(?![\\p{L}\\p{N}_])' : '';
  return pre + body + post;
}

// Whole-word matching. ALL-CAPS terms (RBI, CPI, RL) and terms starting with "=" are
// case-sensitive, so "=Fed" matches the Fed but not "fed up".
function buildRegexes(terms = [], flags = '') {
  const sensitive = [];
  const insensitive = [];
  for (let t of terms) {
    if (typeof t !== 'string') continue;
    let cs = false;
    if (t.startsWith('=')) {
      cs = true;
      t = t.slice(1);
    } else if (/^[A-Z0-9&$.-]{2,}$/.test(t) && /[A-Z]/.test(t)) {
      cs = true;
    }
    if (!t.trim()) continue;
    (cs ? sensitive : insensitive).push(pattern(t));
  }
  // Longest first, so "RL environment" wins over "RL" at the same position.
  const join = (list) => list.sort((a, b) => b.length - a.length).join('|');
  return [
    sensitive.length ? new RegExp(join(sensitive), 'u' + flags) : null,
    insensitive.length ? new RegExp(join(insensitive), 'iu' + flags) : null,
  ].filter(Boolean);
}

export function keywordMatcher(terms = []) {
  const res = buildRegexes(terms);
  if (!res.length) return null;
  return (text) => res.some((re) => re.test(text));
}

// ---------- glossary ----------

const glossaryTerms = (g) => g.match || [g.term, ...(g.aliases || [])];

export function compileGlossary(glossary = []) {
  return (glossary || [])
    .filter((g) => g && g.term && g.def)
    .map((g) => ({ ...g, test: keywordMatcher(glossaryTerms(g)), res: buildRegexes(glossaryTerms(g), 'g') }))
    .filter((g) => g.test);
}

export const conceptsIn = (text, glossary) => glossary.filter((g) => g.test(text));

// Splits text into plain strings and { text, entry } pieces for the first mention of
// each glossary concept, so the dashboard can underline them.
export function highlight(text, glossary) {
  if (!text || !glossary.length) return [text || ''];
  const hits = [];
  for (const entry of glossary) {
    let first = null;
    for (const re of entry.res) {
      re.lastIndex = 0;
      const m = re.exec(text);
      if (m && (!first || m.index < first.index)) first = { index: m.index, end: m.index + m[0].length, entry };
    }
    if (first) hits.push(first);
  }
  hits.sort((a, b) => a.index - b.index || b.end - a.end);
  const out = [];
  let pos = 0;
  for (const h of hits) {
    if (h.index < pos) continue; // overlaps an earlier highlight
    if (h.index > pos) out.push(text.slice(pos, h.index));
    out.push({ text: text.slice(h.index, h.end), entry: h.entry });
    pos = h.end;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

// Short posts with nothing attached ("yes", "lol", "agreed") are noise for learning.
export function isSubstantial(p, minChars = 80) {
  return (p.text || '').length >= minChars || !!p.article || !!p.quote?.text || !!p.isThread || (p.domains || []).length > 0;
}

const handleSet = (list) => new Set((list || []).map((h) => String(h).replace(/^@/, '').toLowerCase()));

export function compileProfile(profile) {
  const columns = (profile.columns || []).map((c) => ({
    ...c,
    accountSet: handleSet(c.accounts),
    match: keywordMatcher(c.keywords),
    domainList: (c.domains || []).map((d) => d.toLowerCase()),
  }));
  return {
    id: profile.id,
    name: profile.name,
    profile,
    columns,
    memberAccounts: handleSet([...(profile.accounts || []), ...columns.flatMap((c) => c.accounts || [])]),
    memberMatch: keywordMatcher(profile.keywords),
    exclude: keywordMatcher(profile.exclude),
  };
}

export function haystack(p) {
  return [p.text, p.quote?.text, p.card?.text, p.article?.text, ...(p.links || []).map((l) => l.text)]
    .filter(Boolean)
    .join('\n');
}

function hasDomain(p, list) {
  return list.length > 0 && (p.domains || []).some((d) => list.some((x) => d === x || d.endsWith('.' + x)));
}

export function matchesProfile(p, c, hay = haystack(p)) {
  if (c.exclude && c.exclude(hay)) return false;
  if (c.profile.skipReplies && p.isReply) return false;
  return (
    (p.sourceProfiles || []).includes(c.id) ||
    c.memberAccounts.has((p.author || '').toLowerCase()) ||
    !!(c.memberMatch && c.memberMatch(hay))
  );
}

function columnMatch(p, col, hay) {
  if (col.minLength && (p.text || '').length < col.minLength && !p.article) return false;
  if (col.all) return true;
  return col.accountSet.has((p.author || '').toLowerCase()) || !!(col.match && col.match(hay)) || hasDomain(p, col.domainList);
}

export function classify(posts, c) {
  const buckets = new Map(c.columns.map((col) => [col.id, []]));
  for (const p of posts) {
    if (p.hidden) continue;
    const hay = haystack(p);
    if (!matchesProfile(p, c, hay)) continue;
    const hit = {};
    for (const col of c.columns) if (!col.requireColumns) hit[col.id] = columnMatch(p, col, hay);
    // "Bridge" columns: also catch posts that land in all of the listed columns at once.
    for (const col of c.columns) {
      if (col.requireColumns) hit[col.id] = columnMatch(p, col, hay) || col.requireColumns.every((id) => hit[id]);
    }
    for (const col of c.columns) if (hit[col.id]) buckets.get(col.id).push(p);
  }
  return buckets;
}

export function depthScore(p) {
  let s = Math.min((p.text || '').length, 2500) / 280;
  if (p.article) s += 3;
  if (p.isThread) s += 1.5;
  if (p.truncated) s += 1;
  if ((p.domains || []).some(isPaperDomain)) s += 1;
  if (p.quote?.text) s += 0.3;
  return s;
}

const postTime = (p) => Date.parse(p.time) || p.firstSeen || 0;

// "depth" favours long posts, threads, articles and papers, fading with age so it doesn't
// pin last month's best thread to the top forever.
export function sortPosts(list, mode) {
  if (mode === 'depth') {
    const now = Date.now();
    const score = new Map(list.map((p) => [p, depthScore(p) / (1 + Math.max(0, now - postTime(p)) / 86400000 / 3)]));
    return [...list].sort((a, b) => score.get(b) - score.get(a));
  }
  return [...list].sort((a, b) => postTime(b) - postTime(a));
}
