// Runs on x.com. Reads posts out of the page as X renders them, hides promoted posts,
// and, in the collector tab only, scrolls a little to load more.
//
// X changes its markup from time to time. Every selector that depends on it lives in SEL.

(() => {
  const SEL = {
    post: 'article[data-testid="tweet"]',
    text: '[data-testid="tweetText"]',
    userName: '[data-testid="User-Name"]',
    showMore: '[data-testid="tweet-text-show-more-link"]',
    card: '[data-testid="card.wrapper"]',
    media: '[data-testid="tweetPhoto"], [data-testid="videoPlayer"]',
    socialContext: '[data-testid="socialContext"]',
    cell: '[data-testid="cellInnerDiv"]',
    loginButton: '[data-testid="loginButton"], a[href="/login"], a[href="/i/flow/login"]',
  };

  const seen = new Map(); // id -> text length already sent
  let pending = [];
  let flushTimer = null;
  let scanTimer = null;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function send(msg) {
    try {
      return chrome.runtime.sendMessage(msg).catch(() => null);
    } catch {
      // The extension was reloaded; this page's script is orphaned until X is refreshed.
      observer.disconnect();
      return Promise.resolve(null);
    }
  }

  // ---------- reading a post ----------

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

  function hostOf(s) {
    const m = String(s || '').trim().match(/^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
    return m ? m[1].toLowerCase() : null;
  }

  function isPromoted(article) {
    for (const span of article.querySelectorAll('span')) {
      if (span.childElementCount) continue;
      const t = span.textContent.trim();
      if ((t === 'Ad' || t === 'Promoted') && !span.closest(SEL.text)) return true;
    }
    return false;
  }

  function hide(article) {
    const cell = article.closest(SEL.cell) || article;
    cell.style.setProperty('display', 'none', 'important');
  }

  function parse(article) {
    let handle;
    let id;
    const timeEl = article.querySelector('time');
    const link = timeEl?.closest('a[href*="/status/"]');
    const m = link?.getAttribute('href')?.match(/^\/([^/]+)\/status\/(\d+)/);
    if (m) {
      [, handle, id] = m;
    } else {
      // On a post's own page the main post's timestamp may not be a link.
      const here = location.pathname.match(/^\/([^/]+)\/status\/(\d+)/);
      if (!here || article !== document.querySelector(SEL.post)) return null;
      [, handle, id] = here;
    }

    const texts = [...article.querySelectorAll(SEL.text)];
    const quoteTextEl = texts.find((el) => el.closest('div[role="link"]'));
    const mainTextEl = texts.find((el) => el !== quoteTextEl);
    const text = textOf(mainTextEl);

    const names = article.querySelectorAll(SEL.userName);
    const name = names[0]?.querySelector('span')?.textContent?.trim() || handle;

    let quote;
    if (quoteTextEl) {
      const box = quoteTextEl.closest('div[role="link"]');
      const qHandle = box?.querySelector(SEL.userName)?.textContent?.match(/@(\w{1,15})/)?.[1];
      quote = { text: textOf(quoteTextEl), author: qHandle || null };
    }

    const links = [];
    const domains = new Set();
    for (const a of mainTextEl?.querySelectorAll('a[href^="http"]') || []) {
      const display = a.textContent.replace(/…$/, '').trim();
      links.push({ href: a.href, text: display });
      const host = hostOf(display);
      if (host) domains.add(host);
    }

    let card;
    const cardEl = article.querySelector(SEL.card);
    if (cardEl) {
      const cardLink = cardEl.querySelector('a[href]');
      const cardText = (cardEl.innerText || '').trim();
      card = { href: cardLink?.href || null, text: cardText.slice(0, 300) };
      for (const line of cardText.split('\n')) {
        const host = hostOf(line.replace(/^From\s+/i, ''));
        if (host && /^(?:From\s+)?[a-z0-9.-]+\.[a-z]{2,}$/i.test(line.trim())) domains.add(host);
      }
    }

    let xArticle;
    const articleLink = article.querySelector('a[href*="/article/"]');
    if (articleLink) {
      xArticle = { href: articleLink.href, text: (articleLink.innerText || '').trim().slice(0, 200) };
    }

    const social = article.querySelector(SEL.socialContext)?.textContent || '';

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
      hasMedia: !!article.querySelector(SEL.media),
      truncated: !!article.querySelector(SEL.showMore),
      repostedBy: /repost/i.test(social) ? social.replace(/\s*reposted\s*$/i, '').trim() : null,
      isReply: /Replying to/.test(article.textContent || ''),
      isThread: /🧵/u.test(text) || /(^|\n)\s*1\s*\/\s*\d*\s/.test(text) || /\bthread\b/i.test(text),
      time: timeEl?.getAttribute('datetime') || null,
      url: `https://x.com/${handle}/status/${id}`,
    };
  }

  // ---------- scanning ----------

  function scan() {
    for (const article of document.querySelectorAll(SEL.post)) {
      if (isPromoted(article)) {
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
    flushTimer = null;
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    send({ type: 'posts', posts: batch, page: location.href });
  }

  const observer = new MutationObserver(() => {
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
      (!document.querySelector(SEL.post) && !!document.querySelector(SEL.loginButton));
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
