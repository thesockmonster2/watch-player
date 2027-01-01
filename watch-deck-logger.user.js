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
