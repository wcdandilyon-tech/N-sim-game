/* N-Sim — shared helpers: randomness, dice, text templating. */
(function (NS) {
  'use strict';

  const U = {};

  // Swappable random source (tests can replace it with a seeded one).
  U.random = Math.random;

  U.seeded = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  U.int = (a, b) => a + Math.floor(U.random() * (b - a + 1));
  U.chance = (p) => U.random() < p;
  U.pick = (arr) => (arr && arr.length ? arr[Math.floor(U.random() * arr.length)] : undefined);
  U.shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(U.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  U.pickN = (arr, n) => U.shuffle(arr).slice(0, n);
  U.weighted = (pairs) => {
    // pairs: [[item, weight], ...]
    const total = pairs.reduce((s, p) => s + Math.max(0, p[1]), 0);
    if (total <= 0) return pairs.length ? pairs[0][0] : undefined;
    let r = U.random() * total;
    for (const [item, w] of pairs) {
      r -= Math.max(0, w);
      if (r <= 0) return item;
    }
    return pairs[pairs.length - 1][0];
  };
  U.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  U.d = (sides) => U.int(1, sides);
  U.dice = (n, sides) => {
    let t = 0;
    for (let i = 0; i < n; i++) t += U.d(sides);
    return t;
  };
  /** Parses "2d6+3" style strings. */
  U.roll = (expr) => {
    const m = String(expr).replace(/\s+/g, '').match(/^(\d*)d(\d+)([+-]\d+)?$/i);
    if (!m) return parseInt(expr, 10) || 0;
    return U.dice(parseInt(m[1] || '1', 10), parseInt(m[2], 10)) + parseInt(m[3] || '0', 10);
  };
  U.mod = (score) => Math.floor((score - 10) / 2);
  U.sign = (n) => (n >= 0 ? '+' + n : String(n));

  let uidCounter = 0;
  U.uid = (prefix) => (prefix || 'id') + '_' + Date.now().toString(36) + '_' + (uidCounter++).toString(36) + Math.floor(U.random() * 1e6).toString(36);

  U.cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  U.titleCase = (s) => String(s || '').replace(/\b([a-z])/g, (m) => m.toUpperCase());
  U.esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  U.list = (arr, word) => {
    const a = (arr || []).filter(Boolean);
    if (a.length <= 1) return a.join('');
    if (a.length === 2) return a[0] + ' ' + (word || 'and') + ' ' + a[1];
    return a.slice(0, -1).join(', ') + ', ' + (word || 'and') + ' ' + a[a.length - 1];
  };
  U.aOrAn = (word) => (/^[aeiou]/i.test(word || '') ? 'an ' : 'a ') + word;
  U.deepClone = (o) => JSON.parse(JSON.stringify(o));

  /** Pronoun sets. */
  U.PRONOUNS = {
    'she/her': { they: 'she', them: 'her', their: 'her', theirs: 'hers', themself: 'herself', plural: false },
    'he/him': { they: 'he', them: 'him', their: 'his', theirs: 'his', themself: 'himself', plural: false },
    'they/them': { they: 'they', them: 'them', their: 'their', theirs: 'theirs', themself: 'themself', plural: true },
  };
  U.pronounSet = (p) => {
    if (U.PRONOUNS[p]) return U.PRONOUNS[p];
    if (typeof p === 'string' && p.includes('/')) {
      const parts = p.split('/').map((x) => x.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return { they: parts[0], them: parts[1], their: parts[2] || parts[1], theirs: parts[3] || parts[2] || parts[1], themself: parts[4] || parts[1] + 'self', plural: parts[0].toLowerCase() === 'they' };
      }
    }
    return U.PRONOUNS['they/them'];
  };

  /**
   * Text templating:
   *   {a|b|c}  — pick one alternative at random (can nest).
   *   [key]    — substitute vars[key]; [Key] capitalizes the value.
   * Special keys use the subject pronouns in vars.p:
   *   [they] [them] [their] [theirs] [themself], [s] [es] [is] [was] [has] [does] [they're] [ies]
   */
  U.expand = function (tpl, vars) {
    if (tpl == null) return '';
    let s = String(tpl);
    // Resolve innermost {..|..} groups repeatedly so nesting works.
    let guard = 0;
    const altRe = /\{([^{}]*)\}/;
    while (altRe.test(s) && guard++ < 200) {
      s = s.replace(altRe, (m, inner) => U.pick(inner.split('|')));
    }
    const v = vars || {};
    const p = v.p || U.PRONOUNS['they/them'];
    const verb = {
      s: p.plural ? '' : 's', es: p.plural ? '' : 'es', ies: p.plural ? 'y' : 'ies',
      is: p.plural ? 'are' : 'is', was: p.plural ? 'were' : 'was', has: p.plural ? 'have' : 'has',
      does: p.plural ? 'do' : 'does', "they're": p.plural ? "they're" : p.they + "'s",
    };
    s = s.replace(/\[([A-Za-z'_]+)\]/g, (m, key) => {
      const lower = key.toLowerCase();
      const capital = key.charAt(0) !== key.charAt(0).toLowerCase();
      let val;
      if (Object.prototype.hasOwnProperty.call(v, key)) val = v[key];
      else if (Object.prototype.hasOwnProperty.call(v, lower)) val = v[lower];
      else if (Object.prototype.hasOwnProperty.call(verb, lower)) val = verb[lower];
      else if (Object.prototype.hasOwnProperty.call(p, lower)) val = p[lower];
      else return m;
      val = String(val);
      return capital ? U.cap(val) : val;
    });
    return s;
  };

  /** Turns "I punch the guard and grab my bag" into "you punch the guard and grab your bag". */
  U.toSecondPerson = function (text) {
    let t = ' ' + String(text || '').trim() + ' ';
    const swaps = [
      [/\bI am\b/gi, 'you are'], [/\bI'm\b/gi, "you're"], [/\bI've\b/gi, "you've"], [/\bI'll\b/gi, "you'll"],
      [/\bI'd\b/gi, "you'd"], [/\bI was\b/gi, 'you were'], [/\bmyself\b/gi, 'yourself'], [/\bmine\b/gi, 'yours'],
      [/\bmy\b/gi, 'your'], [/\bme\b/gi, 'you'], [/\bI\b/g, 'you'], [/\bwe\b/gi, 'you'], [/\bour\b/gi, 'your'], [/\bus\b/gi, 'you'],
    ];
    for (const [re, rep] of swaps) t = t.replace(re, rep);
    t = t.trim().replace(/^you\s+/i, '').replace(/[.!?]+$/, '');
    return t;
  };

  U.wordsIn = (text) => String(text || '').toLowerCase().match(/[a-z0-9']+/g) || [];
  U.has = (text, re) => re.test(String(text || '').toLowerCase());

  /** Browser storage that never throws: falls back to memory when storage is blocked or full. */
  const mem = {};
  U.store = {
    get(k) { try { const v = localStorage.getItem(k); return v != null ? v : (k in mem ? mem[k] : null); } catch (e) { return k in mem ? mem[k] : null; } },
    set(k, v) { mem[k] = String(v); try { localStorage.setItem(k, String(v)); return true; } catch (e) { return false; } },
    remove(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };

  NS.U = U;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
