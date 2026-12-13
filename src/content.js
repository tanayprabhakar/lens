// Runs on x.com. Reads posts out of the page as X renders them, hides promoted posts,
// and, in the collector tab only, scrolls a little to load more.
//
// X changes its markup from time to time. Everything that depends on it lives in SEL and
// in part() below.
//
// Current markup (Dec 2026): each post is a div[role="article"] whose aria-labelledby lists
// the ids of its parts, e.g. "_r_8p_-author _r_8p_-time _r_8p_-text _r_8p_-attachments".
// The "-time" part is the post's permalink (/handle/status/id) and carries no date.

(() => {
  const SEL = {
    post: 'div[role="article"][aria-labelledby]',
    cell: 'li',
    quote: 'div[role="link"]',
    langText: '[lang]',
    media: 'img, video',
    login: 'a[href="/login"], a[href="/i/flow/login"], [data-testid="loginButton"]',
  };

  // Ids of X posts encode their creation time (ms since this epoch, shifted left 22 bits).
  const X_EPOCH = 1288834974657n;

  const seen = new Map(); // id -> text length already sent
  let pending = [];
  let flushTimer = null;
  let scanTimer = null;
  let observer = null;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function send(msg) {
    try {
      return chrome.runtime.sendMessage(msg).catch(() => null);
    } catch {
      // The extension was reloaded; this page's script is orphaned until X is refreshed.
      observer?.disconnect();
      return Promise.resolve(null);
    }
  }

  // ---------- reading a post ----------

  function part(article, name) {
    const ids = (article.getAttribute('aria-labelledby') || '').split(/\s+/);
    const id = ids.find((i) => i.endsWith('-' + name));
    return id ? document.getElementById(id) : null;
  }

  function textOf(el) {
    if (!el) return '';
    let out = '';
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) out += c.nodeValue;
        else if (c.nodeName === 'IMG') out += c.alt || '';
        else if (c.nodeName === 'BR') out += '\n';
        else walk(c);
      }
    };
    walk(el);
    return out.trim();
  }

  const leaves = (el) =>
    el ? [...el.querySelectorAll('*')].filter((k) => !k.childElementCount).map((k) => k.textContent.trim()).filter(Boolean) : [];

  function hostOf(s) {
    const m = String(s || '').trim().match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
    return m ? m[1].toLowerCase() : null;
  }

  function timeFromId(id) {
    try {
      return new Date(Number((BigInt(id) >> 22n) + X_EPOCH)).toISOString();
    } catch {
      return null;
    }
  }

  function isAd(article) {
    if (part(article, 'promoted')) return true;
    // Ads have no permalink; deleted or withheld posts show a tombstone instead.
    if (!part(article, 'time') && !part(article, 'tombstone')) return true;
    return leaves(article).some((t) => t === 'Ad' || t === 'Promoted');
  }

  function hide(article) {
    const cell = article.closest(SEL.cell) || article;
    cell.style.setProperty('display', 'none', 'important');
  }

  function parse(article) {
    const permalink = part(article, 'time');
    let m = permalink?.getAttribute('href')?.match(/^\/([^/]+)\/status\/(\d+)/);
    if (!m) {
      // On a post's own page the main post may not link to itself.
      const here = location.pathname.match(/^\/([^/]+)\/status\/(\d+)/);
      if (!here || article !== document.querySelector(SEL.post)) return null;
      m = here;
    }
    const [, handle, id] = m;

    const textEl = part(article, 'text');
    const text = textOf(textEl);

    const who = leaves(part(article, 'author'));
    const name = who.find((t) => !t.startsWith('@')) || handle;

    const attachments = part(article, 'attachments');

    let quote;
    const quoteBox = attachments?.querySelector(SEL.quote);
    if (quoteBox) {
      const qLeaves = leaves(quoteBox);
      quote = {
        text: textOf(quoteBox.querySelector(SEL.langText)),
        author: qLeaves.find((t) => /^@\w{1,15}$/.test(t))?.slice(1) || null,
      };
      if (!quote.text) quote = undefined;
    }

    const links = [];
    const domains = new Set();
    for (const a of textEl?.querySelectorAll('a[href^="http"]') || []) {
      const display = a.textContent.replace(/…$/, '').trim();
      links.push({ href: a.href, text: display });
      const host = hostOf(display);
      if (host) domains.add(host);
    }

    // Link preview cards sit in the attachments and point straight at the outside site.
    let card;
    const cardLink = [...(attachments?.querySelectorAll('a[href^="http"]') || [])].find((a) => !quoteBox?.contains(a));
    if (cardLink) {
      const host = hostOf(cardLink.href);
      if (host && !/(^|\.)(x|twitter)\.com$/.test(host) && host !== 't.co') domains.add(host);
      card = { href: cardLink.href, text: (cardLink.closest('div')?.innerText || cardLink.innerText || '').trim().slice(0, 300) };
    }

    let xArticle;
    const articleLink = article.querySelector('a[href*="/article/"]');
    if (articleLink) xArticle = { href: articleLink.href, text: (articleLink.innerText || '').trim().slice(0, 200) };

    const social = (part(article, 'social')?.textContent || '').trim();
    const reply = (part(article, 'reply')?.textContent || '').trim();
    const truncated = [...article.querySelectorAll('*')].some(
      (e) => !e.childElementCount && /^Show more$/i.test(e.textContent.trim()) && !quoteBox?.contains(e),
    );

    return {
      id,
      author: handle,
      name,
      text,
      quote,
      links,
      domains: [...domains],
      card,
      article: xArticle,
      hasMedia: !!attachments?.querySelector(SEL.media),
      truncated,
      repostedBy: /repost/i.test(social) ? social.replace(/\s*reposted\s*$/i, '').trim() : null,
      isReply: /^Replying to/i.test(reply),
      isThread: /🧵/u.test(text) || /(^|\n)\s*1\s*\/\s*\d*\s/.test(text) || /\bthread\b/i.test(text),
      time: timeFromId(id),
      url: `https://x.com/${handle}/status/${id}`,
    };
  }

  // ---------- scanning ----------

  function scan() {
    for (const article of document.querySelectorAll(SEL.post)) {
      if (article.dataset.lensAd) continue;
      if (isAd(article)) {
        article.dataset.lensAd = '1';
        hide(article);
        continue;
      }
      let post;
      try {
        post = parse(article);
      } catch {
        continue;
      }
      if (!post) continue;
      const before = seen.get(post.id);
      if (before !== undefined && before >= post.text.length) continue;
      seen.set(post.id, post.text.length);
      pending.push(post);
    }
    if (pending.length && !flushTimer) flushTimer = setTimeout(flush, 800);
  }

  function flush() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    send({ type: 'posts', posts: batch, page: location.href });
  }

  observer = new MutationObserver(() => {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 500);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  // ---------- collector mode ----------

  function looksLoggedOut() {
    return /^\/(login|i\/flow\/login)/.test(location.pathname) ||
      (!document.querySelector(SEL.post) && !!document.querySelector(SEL.login));
  }

  async function runCollector(job) {
    await wait(4000 + Math.random() * 2000);
    if (looksLoggedOut()) {
      send({ type: 'loggedOut' });
      return;
    }
    scan();
    const scrolls = Math.min(Math.max(Number(job?.scrolls) || 6, 1), 20);
    for (let i = 0; i < scrolls; i++) {
      window.scrollBy({ top: window.innerHeight * (0.7 + Math.random() * 0.4), behavior: 'smooth' });
      await wait(2500 + Math.random() * 3000);
      scan();
    }
    flush();
    send({ type: 'jobDone', count: seen.size });
  }

  send({ type: 'hello' }).then((res) => {
    if (res?.collector) runCollector(res.job);
  });
})();
