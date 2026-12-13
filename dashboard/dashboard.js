import { getAllPosts, getThread, updatePost, updatePosts, deleteUnsaved } from '../src/db.js';
import { loadProfiles, saveProfiles, loadSettings, saveSettings, DEFAULT_PROFILES, blankProfile } from '../src/profiles.js';
import {
  compileProfile, classify, matchesProfile, sortPosts, isPaperDomain,
  compileGlossary, conceptsIn, highlight, haystack, isSubstantial,
} from '../src/match.js';

const $ = (sel) => document.querySelector(sel);

const state = {
  profiles: [],
  settings: null,
  status: {},
  posts: [],
  byId: new Map(),
  view: 'board', // board | saved | settings
  query: '',
  openId: null,
  threadLoading: null,
  limits: {},
  concept: null, // term of the concept the board is filtered to
  allConcepts: false,
  focusCol: null, // "profileId:columnId" when one column is opened wide
  savedFilter: { topic: 'all', tag: null },
};

// ---------- small helpers ----------

const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'title', 'type', 'min', 'max', 'placeholder', 'spellcheck']);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function relTime(iso) {
  const t = Date.parse(iso);
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fullTime(iso) {
  const t = Date.parse(iso);
  return t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

function dayLabel(iso) {
  const t = Date.parse(iso);
  if (!t) return 'Earlier';
  const start = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((start(Date.now()) - start(t)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(t).toLocaleDateString(undefined, { weekday: 'long' });
  return new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

function ago(ms) {
  if (!ms) return 'never';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hue(s) {
  let n = 0;
  for (const c of s || '') n = (n * 31 + c.charCodeAt(0)) % 360;
  return n;
}

const activeProfile = () => state.profiles.find((p) => p.id === state.settings.activeProfile) || state.profiles[0];

function filterQuery(posts) {
  const q = state.query.trim().toLowerCase();
  if (!q) return posts;
  return posts.filter((p) =>
    [p.text, p.author, p.name, p.quote?.text, p.note, (p.tags || []).join(' ')].join(' ').toLowerCase().includes(q),
  );
}

// Haystacks are rebuilt often; cache them per post object.
const hayCache = new WeakMap();
function hay(p) {
  let s = hayCache.get(p);
  if (s === undefined) {
    s = haystack(p);
    hayCache.set(p, s);
  }
  return s;
}

// Every topic's glossary together, for places that show posts from any topic.
function allGlossary() {
  const seen = new Set();
  return compileGlossary(state.profiles.flatMap((p) => p.glossary || [])).filter((g) => !seen.has(g.term) && seen.add(g.term));
}

// ---------- data ----------

async function reloadPosts() {
  state.posts = await getAllPosts();
  state.byId = new Map(state.posts.map((p) => [p.id, p]));
}

async function patch(p, changes) {
  Object.assign(p, changes);
  await updatePost(p.id, changes);
}

// ---------- render ----------

function render() {
  renderTopics();
  renderCollector();
  renderBanner();
  $('#board').hidden = state.view !== 'board';
  $('#savedView').hidden = state.view !== 'saved';
  $('#settingsView').hidden = state.view !== 'settings';
  $('#savedBtn').classList.toggle('active', state.view === 'saved');
  $('#settingsBtn').classList.toggle('active', state.view === 'settings');
  if (state.view === 'board') renderBoard();
  else $('#concepts').hidden = true;
  if (state.view === 'saved') renderSaved();
  if (state.view === 'settings') renderSettings();
}

function renderTopics() {
  const active = activeProfile()?.id;
  $('#topics').replaceChildren(
    ...state.profiles.map((p) =>
      h('button', {
        class: p.id === active && state.view === 'board' ? 'active' : '',
        onclick: async () => {
          if (state.settings.activeProfile !== p.id) {
            state.concept = null;
            state.focusCol = null;
            state.allConcepts = false;
          }
          state.settings.activeProfile = p.id;
          state.view = 'board';
          await saveSettings(state.settings);
          render();
        },
      }, p.name),
    ),
  );
}

function renderCollector() {
  const el = $('#collector');
  const { enabled, intervalMin } = state.settings.collector;
  const st = state.status;
  el.classList.toggle('on', enabled && !st.loggedOut);
  el.classList.toggle('err', !!st.loggedOut);
  el.querySelector('.label').textContent = st.loggedOut
    ? 'Logged out of X'
    : enabled
      ? `Collecting · every ${intervalMin}m`
      : 'Collector off';
}

function renderBanner() {
  const el = $('#banner');
  const st = state.status;
  if (st.loggedOut) {
    el.className = 'banner err';
    el.replaceChildren('The collector tab is logged out of X. Open the pinned X tab, log in, and collecting will resume on its own.');
    el.hidden = false;
  } else if (!state.settings.collector.enabled) {
    el.className = 'banner';
    el.replaceChildren(
      h('span', {}, 'The collector is off. Columns only fill from posts you scroll past on X yourself.'),
      h('button', { class: 'primary small', onclick: () => updateCollector({ enabled: true }) }, 'Start collecting'),
    );
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// ---------- board ----------

function topicView() {
  const profile = activeProfile();
  if (!profile) return null;
  const { hideShort, shortChars } = state.settings.display;
  const pool = hideShort ? state.posts.filter((p) => isSubstantial(p, shortChars)) : state.posts;
  const buckets = classify(pool, compileProfile(profile));
  const inTopic = new Map();
  for (const list of buckets.values()) for (const p of list) inTopic.set(p.id, p);
  return { profile, buckets, inTopic: [...inTopic.values()], glossary: compileGlossary(profile.glossary) };
}

function renderBoard() {
  const board = $('#board');
  const scrolls = {};
  board.querySelectorAll('.col-list').forEach((l) => (scrolls[l.dataset.col] = l.scrollTop));
  const left = board.scrollLeft;

  const view = topicView();
  if (!view) {
    $('#concepts').hidden = true;
    board.replaceChildren(h('div', { class: 'empty' }, 'No topics yet. Add one in Settings.'));
    return;
  }
  const { profile, buckets, glossary } = view;
  const concept = glossary.find((g) => g.term === state.concept) || null;
  if (!concept) state.concept = null;

  renderConcepts(view, concept);

  let columns = profile.columns;
  if (state.focusCol) {
    columns = columns.filter((c) => `${profile.id}:${c.id}` === state.focusCol);
    if (!columns.length) {
      state.focusCol = null;
      columns = profile.columns;
    }
  }
  board.classList.toggle('focused', !!state.focusCol);
  board.replaceChildren(
    ...columns.map((col) => {
      let posts = buckets.get(col.id) || [];
      if (concept) posts = posts.filter((p) => concept.test(hay(p)));
      return renderColumn(profile, col, posts, glossary, concept);
    }),
  );

  board.querySelectorAll('.col-list').forEach((l) => {
    if (scrolls[l.dataset.col]) l.scrollTop = scrolls[l.dataset.col];
  });
  board.scrollLeft = left;
}

function renderConcepts(view, concept) {
  const el = $('#concepts');
  const { glossary, inTopic } = view;
  if (!glossary.length) {
    el.hidden = true;
    return;
  }
  const counted = glossary
    .map((g) => ({ g, n: inTopic.filter((p) => g.test(hay(p))).length }))
    .sort((a, b) => b.n - a.n || a.g.term.localeCompare(b.g.term));
  const present = counted.filter((c) => c.n > 0);
  let shown = state.allConcepts ? counted : present.slice(0, 14);
  if (concept && !shown.some((c) => c.g === concept)) shown = [...shown, counted.find((c) => c.g === concept)];

  const pick = (g) => {
    state.concept = state.concept === g.term ? null : g.term;
    renderBoard();
  };

  const aliases = concept ? (concept.match || concept.aliases || []).map((a) => a.replace(/^=/, '')).filter((a) => a !== concept.term) : [];

  el.hidden = false;
  el.replaceChildren(...[
    h('div', { class: 'concepts-row' },
      h('span', { class: 'concepts-label' }, present.length ? 'Concepts in this topic' : 'Concepts'),
      shown.map(({ g, n }) =>
        h('button', { class: 'concept' + (g === concept ? ' active' : '') + (n ? '' : ' none'), title: g.def, onclick: () => pick(g) },
          g.term, n ? h('span', { class: 'n' }, n) : null),
      ),
      h('button', { class: 'ghost small', onclick: () => { state.allConcepts = !state.allConcepts; renderBoard(); } },
        state.allConcepts ? 'Show fewer' : `All ${glossary.length} concepts`),
    ),
    concept
      ? h('div', { class: 'definition' },
          h('div', { class: 'def-body' },
            h('div', { class: 'def-term' }, concept.term),
            h('p', {}, concept.def),
            aliases.length ? h('div', { class: 'def-aliases' }, 'Also written as: ' + aliases.join(', ')) : null,
          ),
          h('button', { class: 'ghost small', onclick: () => { state.concept = null; renderBoard(); } }, 'Show all posts ✕'),
        )
      : present.length
        ? null
        : h('p', { class: 'concepts-hint' }, 'No concepts spotted in this topic’s posts yet. Click “All concepts” to read the glossary while posts come in.'),
  ].filter(Boolean));
}

function renderColumn(profile, col, posts, glossary, concept) {
  const key = `${profile.id}:${col.id}`;
  const sort = state.settings.colSort[key] || col.sort || 'latest';
  const list = sortPosts(filterQuery(posts), sort);
  const unread = list.filter((p) => !p.read).length;
  const limit = state.limits[key] || 60;
  const focused = state.focusCol === key;

  const setSort = async (mode) => {
    state.settings.colSort[key] = mode;
    await saveSettings(state.settings);
    renderBoard();
  };
  const toggleFocus = () => {
    state.focusCol = focused ? null : key;
    renderBoard();
  };

  const items = [];
  let lastDay = null;
  for (const p of list.slice(0, limit)) {
    if (sort === 'latest') {
      const day = dayLabel(p.time);
      if (day !== lastDay) items.push(h('div', { class: 'day' }, day));
      lastDay = day;
    }
    items.push(card(p, glossary));
  }

  let emptyText = 'Nothing yet. Posts land here as the collector visits this topic’s sources.';
  if (state.query) emptyText = 'Nothing matches the filter.';
  else if (concept) emptyText = `No posts here mention “${concept.term}” yet.`;

  return h('section', { class: 'col' + (focused ? ' focus' : '') },
    h('header', { class: 'col-head' },
      h('div', { class: 'col-title' },
        focused ? h('button', { class: 'ghost small back', onclick: toggleFocus }, '← All columns') : null,
        h('h2', {}, h('button', { class: 'title-btn', title: focused ? '' : 'Open this column wide', onclick: focused ? null : toggleFocus }, col.name)),
        unread ? h('span', { class: 'count', title: 'Unread' }, `${unread} new`) : null,
      ),
      h('div', { class: 'col-tools' },
        h('div', { class: 'seg' },
          h('button', { class: sort === 'latest' ? 'active' : '', onclick: () => setSort('latest'), title: 'Newest first' }, 'Latest'),
          h('button', { class: sort === 'depth' ? 'active' : '', onclick: () => setSort('depth'), title: 'Long posts, threads, articles and papers first' }, 'Depth'),
        ),
        focused ? null : h('button', { class: 'ghost small', title: 'Open this column wide', onclick: toggleFocus }, '⤢'),
        h('button', { class: 'ghost small', title: 'Mark all as read', onclick: () => markAllRead(list) }, '✓'),
      ),
    ),
    col.description ? h('p', { class: 'col-desc' }, col.description) : null,
    h('div', { class: 'col-list', dataset: { col: key } },
      items,
      list.length > limit
        ? h('button', { class: 'more ghost', onclick: () => { state.limits[key] = limit + 60; renderBoard(); } }, `Show more (${list.length - limit})`)
        : null,
      list.length ? null : h('div', { class: 'col-empty' }, emptyText),
    ),
  );
}

function highlighted(text, glossary, { clickable = false, max = 4 } = {}) {
  let count = 0;
  return highlight(text, glossary.filter((g) => g.highlight !== false)).map((piece) => {
    if (typeof piece !== 'string' && ++count > max) return piece.text;
    if (typeof piece === 'string') return piece;
    return h('span', {
      class: 'term',
      title: `${piece.entry.term}: ${piece.entry.def}`,
      onclick: clickable
        ? (e) => {
            e.stopPropagation();
            state.concept = piece.entry.term;
            if (state.view !== 'board') state.view = 'board';
            render();
          }
        : null,
    }, piece.text);
  });
}

function card(p, glossary) {
  const badges = [];
  if (p.article) badges.push(h('span', { class: 'badge' }, 'Article'));
  if (p.isThread) badges.push(h('span', { class: 'badge' }, 'Thread'));
  if ((p.domains || []).some(isPaperDomain)) badges.push(h('span', { class: 'badge' }, 'Paper'));

  const initial = (p.name || p.author || '?').trim().charAt(0).toUpperCase();

  return h('article', {
    class: ['card', !p.read && 'unread', p.id === state.openId && 'active'].filter(Boolean).join(' '),
    onclick: (e) => {
      if (!e.target.closest('button, a, .term')) openReader(p.id);
    },
  },
    h('div', { class: 'meta' },
      h('span', { class: 'avatar', style: `background: hsl(${hue(p.author)} 32% 46%)` }, initial),
      h('div', { class: 'who' },
        h('div', { class: 'who-line' },
          h('span', { class: 'name' }, p.name),
          p.saved ? h('span', { class: 'star', title: 'Saved' }, '★') : null,
        ),
        h('div', { class: 'sub' }, '@' + p.author, ' · ', h('time', { datetime: p.time || '', title: fullTime(p.time) }, relTime(p.time))),
      ),
      badges.length ? h('div', { class: 'badges' }, badges) : null,
    ),
    h('div', { class: 'text' }, highlighted(p.text || p.article?.text || p.card?.text || '', glossary, { clickable: true })),
    p.quote?.text ? h('div', { class: 'quote' }, p.quote.author ? h('b', {}, `@${p.quote.author}  `) : null, p.quote.text) : null,
    p.domains?.length ? h('div', { class: 'chips' }, p.domains.slice(0, 3).map((d) => h('span', { class: 'chip' }, '↗ ' + d))) : null,
    h('div', { class: 'actions' },
      h('button', { class: 'icon' + (p.saved ? ' on' : ''), title: p.saved ? 'Unsave' : 'Save', onclick: () => toggleSave(p) }, p.saved ? '★' : '☆'),
      h('button', { class: 'icon', title: 'Hide this post', onclick: () => hidePost(p) }, '✕'),
      h('a', { class: 'icon', href: safeUrl(p.url), target: '_blank', rel: 'noopener', title: 'Open in X' }, '↗'),
    ),
  );
}

async function toggleSave(p) {
  await patch(p, { saved: !p.saved, savedAt: p.saved ? null : Date.now() });
  rerenderCurrent();
}

async function hidePost(p) {
  await patch(p, { hidden: true });
  if (state.openId === p.id) closeReader();
  rerenderCurrent();
}

async function markAllRead(list) {
  const ids = list.filter((p) => !p.read).map((p) => p.id);
  for (const id of ids) state.byId.get(id).read = true;
  await updatePosts(ids, { read: true });
  renderBoard();
}

function rerenderCurrent() {
  if (state.view === 'board') renderBoard();
  if (state.view === 'saved') renderSaved();
  if (state.openId) renderReader();
}

// ---------- reader ----------

async function openReader(id) {
  const p = state.byId.get(id);
  if (!p) return;
  state.openId = id;
  if (!p.read) await patch(p, { read: true });
  rerenderCurrent();
}

function closeReader() {
  state.openId = null;
  $('#reader').hidden = true;
  document.body.classList.remove('reading');
  rerenderCurrent();
}

async function renderReader() {
  const aside = $('#reader');
  const p = state.byId.get(state.openId);
  if (!p) {
    aside.hidden = true;
    document.body.classList.remove('reading');
    return;
  }
  document.body.classList.add('reading');
  const thread = (await getThread(p.id))
    .filter((t) => t.id !== p.id && !t.hidden)
    .sort((a, b) => (Date.parse(a.time) || 0) - (Date.parse(b.time) || 0));

  const glossary = allGlossary();
  const concepts = conceptsIn([hay(p), ...thread.map((t) => t.text)].join('\n'), glossary);
  const loading = state.threadLoading === p.id;
  const links = (p.links || []).filter((l) => safeUrl(l.href));

  aside.replaceChildren(
    h('div', { class: 'reader-head' },
      h('div', { class: 'meta' },
        h('span', { class: 'avatar', style: `background: hsl(${hue(p.author)} 32% 46%)` }, (p.name || '?').charAt(0).toUpperCase()),
        h('div', { class: 'who' },
          h('div', { class: 'name' }, p.name),
          h('div', { class: 'sub' }, `@${p.author} · ${fullTime(p.time)}`),
        ),
      ),
      h('button', { class: 'ghost', title: 'Close (Esc)', onclick: closeReader }, '✕'),
    ),
    h('div', { class: 'reader-body' },
      h('div', { class: 'reader-text' }, highlighted(p.text || '', glossary, { max: 12 })),
      p.truncated ? h('p', { class: 'hint' }, 'X cut this post off in the feed. Load the thread to fetch the full text.') : null,
      p.quote?.text ? h('div', { class: 'quote' }, p.quote.author ? h('b', {}, `@${p.quote.author}  `) : null, p.quote.text) : null,
      p.article && safeUrl(p.article.href)
        ? h('a', { class: 'ext-link', href: safeUrl(p.article.href), target: '_blank', rel: 'noopener' }, `📄 ${p.article.text || 'Read the X Article'} ↗`)
        : null,
      p.card && safeUrl(p.card.href)
        ? h('a', { class: 'ext-link', href: safeUrl(p.card.href), target: '_blank', rel: 'noopener' }, p.card.text || p.card.href)
        : null,
      links.length
        ? h('div', { class: 'links' }, links.map((l) => h('a', { href: safeUrl(l.href), target: '_blank', rel: 'noopener' }, `${l.text || l.href} ↗`)))
        : null,

      concepts.length
        ? [
            h('div', { class: 'section-title' }, 'Concepts in this post'),
            h('dl', { class: 'concept-list' },
              concepts.map((g) => [h('dt', {}, g.term), h('dd', {}, g.def)]),
            ),
          ]
        : null,

      h('div', { class: 'section-title' }, 'Thread'),
      thread.map((t) => h('div', { class: 'thread-post' }, h('time', {}, fullTime(t.time)), h('div', {}, highlighted(t.text, glossary)))),
      thread.length ? null : h('p', { class: 'hint' }, 'Only this post so far.'),
      h('button', { disabled: loading, onclick: () => loadThread(p) },
        loading ? 'Loading… the collector tab is opening this post' : thread.length ? 'Refresh thread' : 'Load full thread',
      ),

      h('div', { class: 'section-title' }, 'Your notes'),
      h('label', { class: 'field' }, 'Tags (comma separated)',
        h('input', {
          type: 'text',
          value: (p.tags || []).join(', '),
          placeholder: 'e.g. reward-hacking, revisit',
          onchange: (e) => setTags(p, e.target.value),
        }),
      ),
      h('textarea', {
        class: 'note',
        value: p.note || '',
        placeholder: 'What is the claim? Do you buy it? Say it back in your own words.',
        oninput: debounce((e) => patch(p, { note: e.target.value }), 400),
      }),
    ),
    h('div', { class: 'reader-foot' },
      h('button', { class: p.saved ? 'primary' : '', onclick: () => toggleSave(p) }, p.saved ? '★ Saved' : '☆ Save'),
      h('a', { class: 'button', href: safeUrl(p.url), target: '_blank', rel: 'noopener' }, 'Open in X ↗'),
    ),
  );
  aside.hidden = false;
}

async function setTags(p, raw) {
  const tags = [...new Set(raw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))];
  await patch(p, { tags });
  if (state.view === 'saved') renderSaved();
}

async function loadThread(p) {
  state.threadLoading = p.id;
  renderReader();
  await chrome.runtime.sendMessage({ type: 'loadThread', url: p.url, id: p.id, author: p.author });
  setTimeout(() => {
    if (state.threadLoading === p.id) {
      state.threadLoading = null;
      renderReader();
    }
  }, 60000);
}

// ---------- saved ----------

function renderSaved() {
  const view = $('#savedView');
  const saved = state.posts.filter((p) => p.saved).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const compiled = state.profiles.map(compileProfile);
  const topicOf = (p) => compiled.find((c) => matchesProfile(p, c))?.name || 'Other';
  const tags = [...new Set(saved.flatMap((p) => p.tags || []))].sort();
  const topics = [...new Set(saved.map(topicOf))];
  const f = state.savedFilter;
  const list = filterQuery(saved).filter((p) => (f.topic === 'all' || topicOf(p) === f.topic) && (!f.tag || (p.tags || []).includes(f.tag)));
  const glossary = allGlossary();

  const pick = (changes) => {
    Object.assign(state.savedFilter, changes);
    renderSaved();
  };

  view.replaceChildren(
    h('div', { class: 'view-head' },
      h('h1', {}, 'Saved'),
      h('span', { class: 'muted' }, `${saved.length} posts`),
      h('div', { class: 'spacer' }),
      h('button', { disabled: !saved.length, onclick: () => exportMarkdown(saved, topicOf) }, 'Export Markdown'),
    ),
    h('div', { class: 'filters' },
      h('button', { class: 'chip' + (f.topic === 'all' ? ' active' : ''), onclick: () => pick({ topic: 'all' }) }, 'All topics'),
      topics.map((t) => h('button', { class: 'chip' + (f.topic === t ? ' active' : ''), onclick: () => pick({ topic: t }) }, t)),
      tags.length ? h('span', { class: 'muted' }, ' · ') : null,
      tags.map((t) => h('button', { class: 'chip' + (f.tag === t ? ' active' : ''), onclick: () => pick({ tag: f.tag === t ? null : t }) }, '#' + t)),
    ),
    list.length
      ? h('div', { class: 'saved-list' },
          list.map((p) => {
            const el = card(p, glossary);
            if (p.tags?.length || p.note) {
              el.append(h('div', { class: 'saved-extra' },
                p.tags?.length ? h('div', {}, p.tags.map((t) => '#' + t).join('  ')) : null,
                p.note ? h('div', {}, h('strong', {}, 'Note: '), p.note) : null,
              ));
            }
            return el;
          }))
      : h('div', { class: 'empty' }, saved.length ? 'Nothing matches.' : 'Nothing saved yet. Hit ☆ on any post to keep it here.'),
  );
}

function exportMarkdown(saved, topicOf) {
  const groups = new Map();
  for (const p of saved) {
    const t = topicOf(p);
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t).push(p);
  }
  const glossary = allGlossary();
  const today = new Date().toISOString().slice(0, 10);
  let md = `# Lens: saved posts\n\nExported ${today}\n`;
  for (const [topic, posts] of groups) {
    md += `\n## ${topic}\n`;
    for (const p of posts) {
      md += `\n### ${p.name} (@${p.author}), ${(p.time || '').slice(0, 10)}\n\n`;
      md += (p.text || '').split('\n').map((l) => `> ${l}`).join('\n') + '\n\n';
      const concepts = conceptsIn(hay(p), glossary);
      if (concepts.length) md += `Concepts: ${concepts.map((g) => g.term).join(', ')}\n\n`;
      if (p.tags?.length) md += `Tags: ${p.tags.join(', ')}\n\n`;
      if (p.note) md += `Note: ${p.note}\n\n`;
      md += `${p.url}\n`;
    }
  }
  download(`lens-saved-${today}.md`, md, 'text/markdown');
}

// ---------- settings ----------

async function updateCollector(changes) {
  Object.assign(state.settings.collector, changes);
  await saveSettings(state.settings);
  await chrome.runtime.sendMessage({ type: 'settingsChanged' });
  renderCollector();
  renderBanner();
  if (state.view === 'settings') renderSettings();
}

async function updateDisplay(changes) {
  Object.assign(state.settings.display, changes);
  await saveSettings(state.settings);
}

function numberField(value, min, max, onChange) {
  return h('input', {
    type: 'number',
    value: String(value),
    min: String(min),
    max: String(max),
    onchange: (e) => {
      const n = Math.min(max, Math.max(min, Math.round(Number(e.target.value) || min)));
      e.target.value = String(n);
      onChange(n);
    },
  });
}

function statusText() {
  const st = state.status;
  if (st.loggedOut) return 'The collector tab is logged out of X. Log in there and it picks up again.';
  if (!st.job) return 'No visits yet.';
  const what = st.job.kind === 'thread' ? 'a thread' : `“${st.job.name}”`;
  const found = st.lastDone && st.lastDone >= st.job.startedAt ? `, saw ${st.lastFound ?? 0} posts` : ', in progress';
  return `Last visit: ${what}, ${ago(st.job.startedAt)}${found}.`;
}

function renderSettings() {
  const s = state.settings;
  const c = s.collector;
  const d = s.display;
  $('#settingsView').replaceChildren(
    h('div', { class: 'view-head' }, h('h1', {}, 'Settings')),

    h('section', { class: 'panel' },
      h('h2', {}, 'Collector'),
      h('p', { class: 'muted' },
        'Lens fills your columns by opening each topic’s sources, one at a time, in a pinned X tab logged in as you, and scrolling a few times. Keep the pace slow: it is your real account. Posts you scroll past on X yourself are captured too, and ads are hidden on X as well.',
      ),
      h('div', { class: 'row' },
        h('label', {}, 'Collecting'),
        h('input', { type: 'checkbox', class: 'toggle', checked: c.enabled, onchange: (e) => updateCollector({ enabled: e.target.checked }) }),
      ),
      h('div', { class: 'row' }, h('label', {}, 'Visit one source every'), numberField(c.intervalMin, 2, 60, (v) => updateCollector({ intervalMin: v })), h('span', { class: 'muted' }, 'minutes')),
      h('div', { class: 'row' }, h('label', {}, 'Scrolls per visit'), numberField(c.scrollsPerVisit, 1, 15, (v) => updateCollector({ scrollsPerVisit: v }))),
      h('div', { class: 'row' },
        h('label', {}, 'Which sources'),
        h('select', { onchange: (e) => updateCollector({ scope: e.target.value }) },
          h('option', { value: 'all', selected: c.scope === 'all' }, 'All topics, in turn'),
          h('option', { value: 'active', selected: c.scope === 'active' }, 'Only the topic that is open'),
        ),
      ),
      h('div', { class: 'row' },
        h('button', { onclick: () => chrome.runtime.sendMessage({ type: 'collectNow' }) }, 'Run one visit now'),
        h('span', { class: 'muted', id: 'statusText' }, statusText()),
      ),
    ),

    h('section', { class: 'panel' },
      h('h2', {}, 'Reading'),
      h('div', { class: 'row' },
        h('label', {}, 'Hide short posts'),
        h('input', { type: 'checkbox', class: 'toggle', checked: d.hideShort, onchange: (e) => updateDisplay({ hideShort: e.target.checked }) }),
        h('span', { class: 'muted' }, 'Posts under'),
        numberField(d.shortChars, 0, 400, (v) => updateDisplay({ shortChars: v })),
        h('span', { class: 'muted' }, 'characters with no link, quote or thread (“yes”, “lol”, “agreed”).'),
      ),
    ),

    h('section', { class: 'panel' },
      h('h2', {}, 'Storage'),
      h('div', { class: 'row' },
        h('label', {}, 'Keep unsaved posts for'),
        numberField(s.retentionDays, 3, 365, async (v) => {
          s.retentionDays = v;
          await saveSettings(s);
        }),
        h('span', { class: 'muted' }, 'days (saved posts are kept forever)'),
      ),
      h('div', { class: 'row' },
        h('button', { onclick: exportAll }, 'Export everything (JSON)'),
        h('button', { class: 'danger', onclick: clearUnsaved }, 'Delete all unsaved posts'),
      ),
    ),

    h('section', { class: 'panel' },
      h('h2', {}, 'Topics'),
      h('p', { class: 'muted' },
        'Each topic is plain JSON. ', h('code', {}, 'accounts'), ' are handles without @. ',
        h('code', {}, 'keywords'), ' match whole words; ALL-CAPS terms and terms starting with ', h('code', {}, '='),
        ' are case-sensitive. A post belongs to the topic if it came from one of its ', h('code', {}, 'sources'),
        ', or its author or words match; ', h('code', {}, 'exclude'), ' throws it out. ', h('code', {}, 'sources'),
        ' are the X pages the collector visits: searches, or your own Lists (', h('code', {}, 'https://x.com/i/lists/…'), '). ',
        h('code', {}, 'glossary'), ' entries (', h('code', {}, '{ "term", "aliases", "def" }'), ') become the topic’s concepts.',
      ),
      state.profiles.map(profileEditor),
      h('div', { class: 'row' }, h('button', { onclick: addProfile }, '+ Add topic')),
    ),
  );
}

function validateProfile(p, previousId) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('A topic must be a JSON object.');
  if (typeof p.id !== 'string' || !/^[a-z0-9-]+$/.test(p.id)) throw new Error('"id" must be lowercase letters, digits or dashes.');
  if (state.profiles.some((x) => x.id === p.id && x.id !== previousId)) throw new Error(`Another topic already uses the id "${p.id}".`);
  if (typeof p.name !== 'string' || !p.name.trim()) throw new Error('"name" is required.');
  if (!Array.isArray(p.columns) || !p.columns.length) throw new Error('"columns" needs at least one column.');
  const ids = new Set();
  for (const col of p.columns) {
    if (!col.id || !col.name) throw new Error('Every column needs an "id" and a "name".');
    if (ids.has(col.id)) throw new Error(`Two columns share the id "${col.id}".`);
    ids.add(col.id);
  }
  for (const src of p.sources || []) {
    if (!src.url || !/^https:\/\/(x|twitter)\.com\//.test(src.url)) throw new Error(`Source "${src.name || '?'}" must be an https://x.com/ URL.`);
  }
  if (p.glossary != null && !Array.isArray(p.glossary)) throw new Error('"glossary" must be a list of { "term", "def" } entries.');
  for (const g of p.glossary || []) {
    if (!g || !g.term || !g.def) throw new Error('Every glossary entry needs a "term" and a "def".');
  }
  compileProfile(p); // throws on a keyword that makes a bad pattern
  compileGlossary(p.glossary);
}

function profileEditor(p) {
  const ta = h('textarea', { class: 'json', spellcheck: false, value: JSON.stringify(p, null, 2) });
  const msg = h('span', { class: 'msg' });
  const isDefault = DEFAULT_PROFILES.some((d) => d.id === p.id);

  const save = async () => {
    try {
      const next = JSON.parse(ta.value);
      validateProfile(next, p.id);
      state.profiles[state.profiles.findIndex((x) => x.id === p.id)] = next;
      await saveProfiles(state.profiles);
      if (state.settings.activeProfile === p.id) {
        state.settings.activeProfile = next.id;
        await saveSettings(state.settings);
      }
      renderTopics();
      msg.className = 'msg ok';
      msg.textContent = 'Saved.';
    } catch (e) {
      msg.className = 'msg err';
      msg.textContent = e.message;
    }
  };

  const reset = async () => {
    if (!confirm(`Reset “${p.name}” to the built-in version? Your edits to it will be lost.`)) return;
    const def = structuredClone(DEFAULT_PROFILES.find((d) => d.id === p.id));
    state.profiles[state.profiles.findIndex((x) => x.id === p.id)] = def;
    await saveProfiles(state.profiles);
    render();
  };

  const remove = async () => {
    if (!confirm(`Delete the topic “${p.name}”? Captured and saved posts stay.`)) return;
    state.profiles = state.profiles.filter((x) => x.id !== p.id);
    await saveProfiles(state.profiles);
    render();
  };

  return h('details', { class: 'profile' },
    h('summary', {}, p.name, h('span', { class: 'muted' },
      `  ·  ${p.columns.length} columns · ${(p.sources || []).length} sources · ${(p.glossary || []).length} concepts`)),
    ta,
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: save }, 'Save'),
      isDefault ? h('button', { onclick: reset }, 'Reset to default') : null,
      h('button', { class: 'danger', onclick: remove }, 'Delete topic'),
      msg,
    ),
  );
}

async function addProfile() {
  let n = 1;
  while (state.profiles.some((p) => p.id === `topic-${n}`)) n++;
  state.profiles.push(blankProfile(`topic-${n}`));
  await saveProfiles(state.profiles);
  renderTopics();
  renderSettings();
  const all = document.querySelectorAll('details.profile');
  all[all.length - 1].open = true;
}

async function exportAll() {
  const data = { exportedAt: new Date().toISOString(), profiles: state.profiles, posts: await getAllPosts() };
  download(`lens-export-${data.exportedAt.slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
}

async function clearUnsaved() {
  if (!confirm('Delete every post you have not saved? Saved posts, notes and tags stay.')) return;
  await deleteUnsaved();
  await reloadPosts();
  state.openId = null;
  $('#reader').hidden = true;
  render();
}

// ---------- wiring ----------

const reloadAndRender = debounce(async () => {
  await reloadPosts();
  if (state.view !== 'settings') rerenderCurrentLists();
  const typing = document.activeElement && $('#reader').contains(document.activeElement);
  if (state.openId && !typing) renderReader();
}, 800);

function rerenderCurrentLists() {
  if (state.view === 'board') renderBoard();
  if (state.view === 'saved') renderSaved();
}

function bind() {
  const onSearch = debounce(() => rerenderCurrentLists(), 150);
  $('#search').addEventListener('input', (e) => {
    state.query = e.target.value;
    onSearch();
  });

  const toggleView = (v) => {
    state.view = state.view === v ? 'board' : v;
    render();
  };
  $('#savedBtn').addEventListener('click', () => toggleView('saved'));
  $('#settingsBtn').addEventListener('click', () => toggleView('settings'));
  $('#collector').addEventListener('click', () => {
    state.view = 'settings';
    render();
  });

  document.addEventListener('keydown', (e) => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if (e.key === '/' && !inField) {
      e.preventDefault();
      $('#search').focus();
    } else if (e.key === 'Escape') {
      if (inField) document.activeElement.blur();
      else if (state.openId) closeReader();
      else if (state.focusCol) {
        state.focusCol = null;
        renderBoard();
      } else if (state.concept) {
        state.concept = null;
        renderBoard();
      }
    } else if (e.key === 's' && !inField && state.openId) {
      toggleSave(state.byId.get(state.openId));
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'updated') reloadAndRender();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.status) return;
    state.status = changes.status.newValue || {};
    const st = state.status;
    if (state.threadLoading && st.job?.kind === 'thread' && st.lastDone >= st.job.startedAt) {
      state.threadLoading = null;
      reloadAndRender();
    }
    renderCollector();
    renderBanner();
    const el = document.getElementById('statusText');
    if (el) el.textContent = statusText();
  });
}

async function init() {
  [state.profiles, state.settings] = await Promise.all([loadProfiles(), loadSettings()]);
  state.status = (await chrome.storage.local.get('status')).status || {};
  await reloadPosts();
  bind();
  render();
}

init();
