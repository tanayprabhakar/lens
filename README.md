# Lens

**A study desk for X.** Lens is a Chrome extension that turns X (Twitter) into a TweetDeck-style dashboard built for *learning* a subject rather than scrolling. Pick a topic (reinforcement learning, markets, Hegel) and Lens gives you a set of focused columns with the ads, the engagement bait and the algorithmic feed stripped out. Save what matters, tag it, and write down what you learned in your own words.

No X API, no server, no account to create. Everything runs in your browser on top of your own logged-in X session, and everything it stores stays on your machine.

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│ Lens   [RL & Frontier Labs] [Markets: US · UK · India] [Stoicism & Hegel]   ★   │
├────────────────┬────────────────┬────────────────┬────────────────┬─────────────┤
│ Macro · US     │ Macro · UK     │ Macro · India  │ Micro          │ Data &      │
│ Latest | Depth │ Latest | Depth │ Latest | Depth │ Latest | Depth │ Events      │
│                │                │                │                │             │
│ FOMC holds...  │ BoE MPC 5-4... │ RBI keeps repo │ Q3 earnings... │ CPI Wed...  │
│ 10y yield...   │ Gilts rally... │ Nifty at...    │ IPO priced...  │ RBI Fri...  │
│       ⋮        │       ⋮        │       ⋮        │       ⋮        │      ⋮      │
└────────────────┴────────────────┴────────────────┴────────────────┴─────────────┘
                                   click a post → reader with full thread + your notes
```

---

## Why

X is where a lot of frontier work gets discussed first: researchers explaining papers, labs announcing models, economists reacting to a CPI print within minutes. But the feed is built to keep you scrolling, not to help you understand anything. Lens keeps the signal and drops the rest:

- **Topic columns instead of one feed.** Each topic is split into columns that mirror how the subject is structured: *Lab Watch* vs *Envs & Evals*, *Macro · US* vs *Macro · India*, *Stoicism* vs *Hegel*.
- **Concepts, explained.** Each topic ships with a glossary of its key ideas (RLVR, reward hacking, gilts, repo rate, Aufhebung…). Lens shows which concepts the current posts are discussing and underlines them in the text. Hover for a plain-English definition, or click to filter every column to that concept.
- **Depth over engagement.** Any column can be ranked by depth, which puts long posts, threads, X Articles and linked papers first.
- **No ads, no bait.** Promoted posts are removed, and so are one-liners like "yes" and "lol". Each topic also has its own blocklist: tip-selling and Telegram-group spam for markets, "sigma grindset" pseudo-Stoicism for philosophy.
- **A place to think.** Every post can be saved, tagged and annotated. Your library exports to Markdown for Obsidian, Notion or plain files.
- **Switch subjects on a whim.** Topics are plain JSON you can edit in the dashboard. Add a new subject or a new region in a minute.

## Topics it ships with

| Topic | Columns | What it's for |
|---|---|---|
| **RL & Frontier Labs** | Signal · Lab Watch · Envs & Evals · Papers & Code | How RL environments, rewards, verifiers and evals work, and what OpenAI, Anthropic, DeepMind, Meta, xAI, DeepSeek, Qwen and Mistral are shipping |
| **Markets: US · UK · India** | Macro · US · Macro · UK · Macro · India · Micro · Companies · Data & Events | Central banks, rates, inflation and currencies per region, plus earnings, IPOs and deals |
| **Stoicism & Hegel** | Stoicism · Hegel & German Idealism · Where They Meet · Long Reads | Marcus, Epictetus and Seneca alongside Hegel, Kant, Fichte, Schelling and their modern readers |

*Where They Meet* is a "bridge" column. In the *Phenomenology of Spirit*, Hegel treats Stoicism as the first shape of free self-consciousness, a freedom of thought that withdraws from the world, which then passes into Skepticism and the Unhappy Consciousness. The column collects posts that touch both traditions at once.

## How it works

```mermaid
flowchart LR
    subgraph Chrome
        C["Collector tab<br/>(pinned x.com tab)"] -- posts --> B["Background<br/>service worker"]
        Y["Your own x.com tabs"] -- posts --> B
        B -- stores --> DB[("IndexedDB<br/>(local only)")]
        DB --> D["Dashboard<br/>columns · reader · saved"]
        B -- "next source every few min" --> C
    end
```

1. **Sources.** Each topic lists the X pages worth reading: searches like `from:NickTimiraos OR from:federalreserve`, keyword searches such as `"RL environment" min_faves:20`, or your own X Lists.
2. **The collector.** A single pinned X tab visits one source every few minutes, scrolls a handful of times at a reading pace, and reads the posts that load. With the default topics, a full round of sources takes a bit over an hour.
3. **Your browsing counts too.** Any x.com tab you scroll in also feeds Lens, and promoted posts are hidden there as well.
4. **Sorting.** Posts are stored locally and sorted into topics and columns when the dashboard renders. That means editing a topic instantly re-sorts everything you've already collected.

Lens reads the page the way you see it. It does not call X's API, send data anywhere, or need a key.

## Install

Lens isn't in the Chrome Web Store. You load it straight from this repo:

```bash
git clone https://github.com/tanayprabhakar/lens.git
```

1. Open `chrome://extensions` and switch on **Developer mode** (top right).
2. Click **Load unpacked** and select the `lens` folder.
3. Make sure you're logged in to [x.com](https://x.com) in the same Chrome profile.
4. Click the Lens toolbar icon, or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd>.
5. Click **Start collecting**. Columns begin to fill within a few minutes.

There's no build step: plain JavaScript, HTML and CSS. After you change the code, click the reload icon on Lens in `chrome://extensions` and refresh any open x.com tabs.

## Using it

| | |
|---|---|
| **Topic tabs** | Switch the whole set of columns |
| **Concepts bar** | The ideas the current posts discuss, most-mentioned first. Click one to read its definition and filter every column to it. **All concepts** opens the full glossary, which works as a primer before any posts arrive |
| **Underlined terms** | Hover for the definition; click to filter by that concept |
| **Column title or ⤢** | Focus mode: open one column wide, with bigger text, for a proper reading session. `Esc` goes back |
| **Latest / Depth** | Per-column sort. Depth favours long posts, threads, articles and papers, fading with age |
| **Click a post** | Opens the reader with full text, links, quoted post, **Concepts in this post** with definitions, and **Load full thread** |
| **☆ Save** | Keeps a post forever; add tags and a note in the reader |
| **★ Saved** | Your library, filterable by topic and tag, with **Export Markdown** |
| **✓** on a column | Mark everything in it as read |
| <kbd>/</kbd> · <kbd>Esc</kbd> · <kbd>s</kbd> | Filter posts · close the reader · save the open post |

Unsaved posts are cleared after 21 days (configurable). Saved posts, tags and notes are never deleted. Posts under 80 characters with no link, quote or thread are hidden; change this in **Settings → Reading**.

**A suggested routine:** open a topic and scan the concepts bar to see what's being discussed. Click any concept you can't explain yet. Then switch *Signal* or *Long Reads* to **Depth** and focus that column. Read the top few posts properly, then save the ones that taught you something. For each saved post, write one or two sentences in the note: what's the claim, and do you buy it? Once a week, export your saved posts and look back at them.

## Making it yours

Open **Settings → Topics**. Each topic is a JSON object:

```json
{
  "id": "markets",
  "name": "Markets: US · UK · India",
  "skipReplies": true,
  "keywords": ["=Fed", "FOMC", "inflation", "RBI", "gilts"],
  "exclude": ["100x", "telegram", "free signals"],
  "glossary": [
    { "term": "Gilts", "aliases": ["gilt", "gilt yields"], "def": "UK government bonds." }
  ],
  "columns": [
    {
      "id": "us",
      "name": "Macro · US",
      "description": "The Fed, Treasuries, inflation and jobs data.",
      "accounts": ["NickTimiraos", "federalreserve"],
      "keywords": ["FOMC", "CPI", "Treasuries", "yield curve"],
      "sort": "latest"
    }
  ],
  "sources": [
    { "name": "US macro voices", "url": "https://x.com/search?q=from%3ANickTimiraos%20OR%20from%3Afederalreserve&f=live" },
    { "name": "My macro list", "url": "https://x.com/i/lists/1234567890" }
  ]
}
```

**Which posts belong to a topic.** A post is in if it came from one of the topic's `sources`, if its author appears in any `accounts`, or if it matches the topic's `keywords`. Anything that matches `exclude` is dropped.

**Which column a post lands in.** A post goes into every column it matches, by `accounts`, `keywords` or link `domains` (e.g. `arxiv.org`). Columns also take these options:

| Option | Effect |
|---|---|
| `"all": true` | Take every post in the topic |
| `"minLength": 300` | Only posts at least this long (X Articles always pass) |
| `"requireColumns": ["a", "b"]` | Also take posts that matched both column `a` and column `b` |
| `"sort": "depth"` | Default sort for the column |

**Concepts.** Each `glossary` entry has a `term`, optional `aliases` and a `def`. It's matched with the same rules as keywords and becomes a chip in the concepts bar. Add `"highlight": false` for a concept that's too common to underline. Use `"match": [...]` instead of `aliases` when the term itself shouldn't be matched, e.g. `"=Fed"` so that "fed up" doesn't count.

**How keywords match.** Keywords match whole words only. ALL-CAPS terms like `RBI`, `CPI` and `RL` are case-sensitive. To force case-sensitivity on any other term, start it with `=`: `=Fed` matches the Fed but not "fed up".

**Writing sources.** A source can be any `https://x.com/` page. Use `f=live` for latest and `f=top` for top. The usual X search operators all work: `from:`, `OR`, `min_faves:`, `-filter:replies`, `url:arxiv.org`, `lang:en`. **Lists are the best sources.** Make a private X List per topic with the people you trust and add its URL.

### Example: add Japan to Markets

```json
{ "id": "japan", "name": "Macro · Japan", "keywords": ["BoJ", "Bank of Japan", "JGB", "JGBs", "yen", "JPY", "Nikkei"], "sort": "latest" }
```

```json
{ "name": "Japan macro", "url": "https://x.com/search?q=(BoJ%20OR%20JGB%20OR%20Nikkei%20OR%20yen)%20min_faves%3A50%20-filter%3Areplies&f=live" }
```

### Example: a brand new subject

Click **+ Add topic**, rename it, then add keywords, a few columns and two or three sources. Possible subjects: *Philosophy of mind*, *Geopolitics*, *Startups*.

## Privacy and your account

- **Local only.** Posts, notes and settings live in the extension's IndexedDB and `chrome.storage`. Nothing leaves your browser.
- **No credentials.** Lens never sees your password. It only reads pages that are already open in your logged-in session.
- **Gentle by default.** The collector loads one page every 4 minutes and scrolls 6 times with randomised pauses, about the pace of someone reading. You can slow it further in Settings, or restrict it to the open topic. Don't push it much faster: it's your real account.
- **Logged out?** If X shows the collector tab as logged out, Lens puts a red **!** on its icon and waits until you log back in.

## Troubleshooting

| Problem | Fix |
|---|---|
| Columns stay empty | Is the collector on (green dot, top right)? Is the pinned X tab logged in? Try **Settings → Run one visit now** |
| Posts arrive but in no column | The topic's keywords or accounts don't match them. Widen `keywords`, or add the source's authors to `accounts` |
| Everything stopped after an X update | X changed its page structure. All selectors live in the `SEL` block at the top of `src/content.js` |
| Collector visits are short | Chrome throttles timers in background tabs. Lower *Scrolls per visit* or leave it, since the next visit catches up |

## Project layout

```
manifest.json          Chrome MV3 manifest
src/background.js      collector scheduling, capture, messaging
src/content.js         reads posts on x.com, hides ads, scrolls in the collector tab
src/db.js              IndexedDB storage and merging of re-captured posts
src/match.js           topic/column matching and depth ranking
src/profiles.js        default topics and settings
src/glossary.js        built-in concept glossaries for the three topics
dashboard/             the dashboard: columns, reader, saved library, settings
```

## Roadmap

- **Side panel:** a compact companion next to x.com for saving and tagging while you browse.
- **Explain this:** optional plain-language explanations of dense posts and jargon, with your own API key.
- **Concept map:** show how the concepts you've met connect, across posts and over time.
- **Spaced recall:** short review questions drawn from your saved posts and notes.
- **More sources:** arXiv, blogs and newsletters alongside X, for the substance that tweets only link to.
