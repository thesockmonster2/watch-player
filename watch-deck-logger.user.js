// ==UserScript==
// @name         Watch deck logger
// @namespace    thesockmonster2.watch-deck
// @version      1.3
// @description  Remembers YouTube videos you watch in this browser, and what your YouTube history page shows, and hands the list to your Watch deck next time you open it.
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://claude.ai/*
// @match        https://*.claudeusercontent.com/*
// @downloadURL  https://thesockmonster2.github.io/watch-player/watch-deck-logger.user.js
// @updateURL    https://thesockmonster2.github.io/watch-player/watch-deck-logger.user.js
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  const KEY = 'pending';
  const MIN_SECS = 60;           // count a video once you've watched a minute of it
  const host = location.hostname;
  const load = () => { try { return JSON.parse(GM_getValue(KEY, '[]')) || []; } catch (e) { return []; } };
  const store = list => GM_setValue(KEY, JSON.stringify(list.slice(-3000)));

  // ---------- On YouTube: note what you watch ----------
  if (/(^|\.)youtube\.com$/.test(host)) {
    let current = null, watched = 0, lastT = null, logged = false;
    const vidId = () => {
      const u = new URL(location.href);
      if (u.pathname === '/watch') return u.searchParams.get('v');
      return null; // Shorts and everything else are ignored
    };
    const title = () => document.title.replace(/\s*-\s*YouTube\s*$/, '').replace(/^\(\d+\)\s*/, '').trim();
    // Your history page: read what's on screen (more loads as you scroll)
    const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const dayOf = label => {
      const l = (label || '').trim().toLowerCase(), d = new Date(); d.setHours(12, 0, 0, 0);
      if (!l || l === 'today') return d;
      if (l === 'yesterday') { d.setDate(d.getDate() - 1); return d; }
      const wd = DAYS.indexOf(l);
      if (wd >= 0) { const back = (d.getDay() - wd + 7) % 7 || 7; d.setDate(d.getDate() - back); return d; }
      const mi = MONTHS.findIndex(m => new RegExp('\\b' + m).test(l));
      const dm = l.match(/\b(\d{1,2})\b/), ym = l.match(/\b(\d{4})\b/);
      if (mi >= 0 && dm) {
        const x = new Date(ym ? +ym[1] : d.getFullYear(), mi, +dm[1], 12);
        if (!ym && x > d) x.setFullYear(x.getFullYear() - 1);
        return x;
      }
      return null;
    };
    const scanHistory = () => {
      if (!/^\/feed\/history\/?$/.test(location.pathname)) return;
      const list = load(), seen = new Set(list.map(x => x.id + '|' + x.at.slice(0, 10)));
      let added = 0;
      const isJunk = t => !t || /^\d+(:\d\d)+$/.test(t) || /\b(views?|watched|ago)\b/i.test(t) || /^[\d.,]+[kmb]?\s/i.test(t) || /^(live|new|now playing|shorts?)$/i.test(t);
      const groups = new Map();
      document.querySelectorAll('a[href*="/watch?v="]').forEach(a => {
        const m = a.getAttribute('href').match(/[?&]v=([\w-]{11})/);
        if (!m) return;
        if (!groups.has(m[1])) groups.set(m[1], []);
        groups.get(m[1]).push(a);
      });
      const common = els => {   // smallest element holding all of this video's links
        let c = els[0].parentElement;
        while (c && !els.every(e => c.contains(e))) c = c.parentElement;
        if (els.length === 1) for (let i = 0; i < 3 && c && c.parentElement && c.innerText.split('\n').filter(Boolean).length < 2; i++) c = c.parentElement;
        return c || els[0];
      };
      groups.forEach((links, id) => {
        const a = links[0];
        const section = a.closest('ytd-item-section-renderer, ytm-item-section-renderer, [class*="item-section"]');
        const head = section && section.querySelector('#title, h2, .item-section-header, [class*="section-header"], [class*="header"] h3');
        const day = dayOf(head && head.textContent);
        if (!day) return;
        const at = day.toISOString();
        if (seen.has(id + '|' + at.slice(0, 10))) return;
        const item = common(links);
        const lines = (item.innerText || '').split(/\n|\s[·•]\s/).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const cands = [
          ...links.map(l => l.getAttribute('title')),
          ...[...item.querySelectorAll('#video-title, h3, h4, [class*="headline"], [class*="title"]')].map(e => e.textContent),
          ...lines
        ].map(t => (t || '').replace(/\s+/g, ' ').trim());
        const title = cands.find(t => !isJunk(t) && t.length > 2) || '';
        const chEl = item.querySelector('a[href^="/@"], a[href^="/channel/"], ytd-channel-name, [class*="byline"] span, [class*="byline"]');
        const chTxt = chEl ? chEl.textContent.replace(/\s+/g, ' ').trim() : '';
        const creator = (!isJunk(chTxt) && chTxt !== title && chTxt.length < 80 ? chTxt : lines.find(t => t !== title && !isJunk(t) && t.length < 80)) || '';
        list.push({ id, at, title: title.slice(0, 200), creator: creator.slice(0, 100), src: 'history' });
        seen.add(id + '|' + at.slice(0, 10)); added++;
      });
      if (added) store(list);
    };
    setInterval(scanHistory, 3000);

    setInterval(() => {
      const id = vidId();
      if (id !== current) { current = id; watched = 0; lastT = null; logged = false; }
      if (!id || logged || !/^[\w-]{11}$/.test(id)) return;
      const v = document.querySelector('video');
      if (!v || v.paused) { lastT = v ? v.currentTime : null; return; }
      const t = v.currentTime;
      if (lastT !== null && t > lastT && t - lastT < 10) watched += t - lastT; // real playing time, not seeks
      lastT = t;
      const enough = watched >= MIN_SECS || (v.duration && v.duration < 2 * MIN_SECS && watched >= v.duration / 2);
      if (!enough) return;
      logged = true;
      const list = load();
      const recent = list.find(x => x.id === id && Date.now() - Date.parse(x.at) < 6 * 3600e3);
      if (!recent) { list.push({ id, at: new Date().toISOString(), title: title().slice(0, 200) }); store(list); }
    }, 2000);
    return;
  }

  // ---------- In the Watch deck: hand the list over ----------
  // Only ever on Anthropic's own addresses: claude.ai and the claudeusercontent.com frames artifacts run in.
  if (!(host === 'claude.ai' || /(^|\.)claudeusercontent\.com$/.test(host))) return;
  let tries = 0, sentAt = 0;
  const send = () => {
    if (Date.now() - sentAt < 5000) return;   // the deck says "ready" more than once
    sentAt = Date.now();
    const items = load();
    window.postMessage({ type: 'offdeck-hello', version: '1.0', pending: items.length }, '*');
    if (items.length) window.postMessage({ type: 'offdeck-log', items }, '*');
  };
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'offdeck-ready') { send(); return; }
    if (d.type !== 'offdeck-ack' || !Array.isArray(d.keys)) return;
    const done = new Set(d.keys);
    store(load().filter(x => !done.has(x.id + '|' + x.at)));
  });
  const ping = () => {   // only inside the Watch deck page
    if (!document.getElementById('offdeck-bridge')) { if (++tries < 30) setTimeout(ping, 1000); return; }
    window.postMessage({ type: 'offdeck-ping' }, '*');
  };
  ping();
})();
