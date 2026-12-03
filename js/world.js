/* N-Sim — world & character generation. */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D;
  const W = {};

  W.detectGenre = function (location, scenario, forced) {
    if (forced && D.GENRES[forced]) return forced;
    const loc = String(location || '').toLowerCase();
    const scen = String(scenario || '').toLowerCase();
    let best = 'modern', bestScore = 0;
    for (const [id, g] of Object.entries(D.GENRES)) {
      const re = new RegExp(g.keywords.source, 'g');
      const a = (loc.match(re) || []).length * 3;
      const b = (scen.match(re) || []).length;
      // "modern" keywords are too common to win ties against flavorful genres
      const score = (a + b) * (id === 'modern' ? 0.8 : 1);
      if (score > bestScore) { best = id; bestScore = score; }
    }
    return best;
  };

  W.detectCulture = function (location, scenario, genre) {
    const text = (String(location || '') + ' ' + String(scenario || '')).toLowerCase();
    for (const [id, c] of Object.entries(D.NAMES)) {
      if (c.re && c.re.test(text)) {
        if (genre === 'scifi' || genre === 'cyberpunk') return [id, 'future'];
        return [id];
      }
    }
    if (genre === 'fantasy') return ['fantasy'];
    if (genre === 'scifi' || genre === 'cyberpunk') return ['future', 'en', 'jp', 'es', 'kr', 'af', 'in'];
    if (genre === 'pirate') return ['en', 'es', 'fr'];
    if (genre === 'postapoc') return ['en', 'es', 'future'];
    if (genre === 'western') return ['en', 'es'];
    if (genre === 'historical') return ['en', 'fr'];
    return ['en'];
  };

  const DEFAULT_CITY = {
    modern: ['Port Avalon', 'New Haven City', 'Brightwater'], smalltown: ['Maple Hollow', 'Cedar Falls', 'Willowbrook'],
    campus: ['Ashford University', 'Brookhaven College', 'Westmoor University'], tropical: ['Isla Serena', 'Coral Bay Resort', 'Palm Haven'],
    historical: ['London', 'Bath', 'Mayfair'], fantasy: ['Eldermere', 'Highmoor', 'Silverkeep'],
    scifi: ['Helios Station', 'New Kepler Colony', 'Starbase Meridian'], cyberpunk: ['Neo-Kowloon', 'Night City Prime', 'Sector 9'],
    postapoc: ['New Hope Settlement', 'Rustwater', 'Haven-7'], horror: ['Ravenmoor', 'Blackwater Hollow', 'Grimsby-on-the-Moor'],
    western: ['Dry Gulch', 'Redemption Springs', 'Tombstone Ridge'], pirate: ['Port Corsair', 'Tortuga Bay', 'Isla del Sol'],
  };

  W.cityName = function (location, genre) {
    let s = String(location || '').trim();
    if (!s) return U.pick(DEFAULT_CITY[genre] || DEFAULT_CITY.modern);
    s = s.replace(/^(in|at|the city of|a|an)\s+/i, '');
    if (s.length > 48) s = s.slice(0, 48).replace(/\s+\S*$/, '');
    return s.charAt(0) === s.charAt(0).toLowerCase() ? U.titleCase(s) : s;
  };

  W.buildPlaces = function (genre, city) {
    const g = D.GENRES[genre] || D.GENRES.modern;
    return g.places.map(([key, name, type, tags, desc]) => ({
      key,
      name: name.replace(/\[city\]/g, city.length <= 22 ? city : 'City'),
      type,
      tags: tags.split(/\s+/).filter(Boolean),
      desc,
      hidden: tags.includes('hidden'),
    }));
  };

  W.placeHas = (place, tag) => !!place && place.tags.includes(tag);

  /* ---------- Names ---------- */
  W.nameFor = function (state, gender) {
    const cultures = state.world.cultures || ['en'];
    const used = new Set(state.npcs.map((n) => n.first));
    for (let tries = 0; tries < 30; tries++) {
      const pool = D.NAMES[U.pick(cultures)] || D.NAMES.en;
      const key = gender === 'female' ? 'f' : gender === 'male' ? 'm' : (U.chance(0.6) ? 'n' : U.pick(['f', 'm']));
      const first = U.pick(pool[key]);
      if (!used.has(first) && first !== state.player.name) {
        const last = U.pick(pool.last);
        return { first, last };
      }
    }
    return { first: 'Sam' + U.int(2, 99), last: 'Doe' };
  };

  W.genderPool = function (interested) {
    const all = ['female', 'male', 'nonbinary'];
    const want = (interested && interested.length) ? interested : all;
    return { want, other: all.filter((g) => !want.includes(g)) };
  };

  W.topicPool = function (genre) {
    return D.GENRE_TOPICS[genre] || D.DEFAULT_TOPICS;
  };

  /**
   * Create an NPC. opts: { gender, romance (bool: force romanceable gender), role, relation, occupation, name, stage, aff, place }
   */
  W.makeNpc = function (state, opts) {
    opts = opts || {};
    const g = D.GENRES[state.world.genre] || D.GENRES.modern;
    const pool = W.genderPool(state.player.interestedIn);
    let gender = opts.gender;
    if (!gender) {
      if (opts.romance) gender = U.pick(pool.want);
      else gender = U.chance(0.12) ? 'nonbinary' : U.pick(['female', 'male']);
    }
    const pronouns = gender === 'female' ? 'she/her' : gender === 'male' ? 'he/him' : 'they/them';
    let first, last;
    if (opts.name) {
      const parts = String(opts.name).trim().split(/\s+/);
      first = parts[0]; last = parts.slice(1).join(' ') || W.nameFor(state, gender).last;
    } else ({ first, last } = W.nameFor(state, gender));
    const topics = U.shuffle(W.topicPool(state.world.genre));
    const traitKeys = U.pickN(Object.keys(D.TRAITS), 2);
    const isFamily = opts.role === 'family';
    const romanceable = !isFamily && pool.want.includes(gender);
    const diff = state.settings.difficulty;
    const interestChance = diff === 'easy' ? 1 : diff === 'medium' ? 0.9 : 0.8;
    const minAge = 21;
    const age = opts.age ? Math.max(minAge, opts.age) : U.weighted([[U.int(21, 25), 3], [U.int(26, 32), 4], [U.int(33, 40), 2], [U.int(41, 55), 1]]);
    const occupation = opts.occupation || U.pick(g.occupations);
    const social = state.places.filter((p) => !p.hidden && !p.tags.includes('home') && !p.tags.includes('danger'));
    const haunts = U.pickN(social, 3).map((p) => p.key);
    const npc = {
      id: U.uid('npc'),
      name: first,
      first, last,
      gender, pronouns, age, occupation,
      look: `${U.pick(D.LOOKS.build)} with ${U.pick(D.LOOKS.hair)} hair and ${U.pick(D.LOOKS.eyes)} eyes, ${U.pick(D.LOOKS.style)}`,
      feature: U.pick(D.LOOKS.feature).replace(/\btheir\b/g, U.pronounSet(pronouns).their).replace(/\bone arm\b/, 'one arm'),
      traits: traitKeys,
      likes: topics.slice(0, 3),
      dislikes: topics.slice(3, 5),
      romanceable,
      interested: romanceable && (opts.romance ? U.chance(Math.max(interestChance, 0.9)) : U.chance(interestChance)),
      aff: opts.aff || 0, trust: opts.trust || 0, attr: opts.attr || 0,
      stage: opts.stage || 'stranger',
      met: !!opts.stage && opts.stage !== 'stranger',
      known: { likes: [], dislikes: [], traits: false },
      haunts,
      loc: opts.place || U.pick(haunts) || 'home',
      lastSeen: state.time ? state.time.day : 1,
      flags: { dates: 0, kissed: false, intimate: 0, gifts: 0, confessed: false, engagedDay: 0, talkedToday: 0, flirtedToday: 0 },
      role: opts.role || null,
      relation: opts.relation || null,
      memory: [],
    };
    if (opts.stage && D.STAGE_INDEX[opts.stage] >= 2) {
      npc.known.likes = npc.likes.slice(0, 1);
      npc.known.traits = true;
    }
    state.npcs.push(npc);
    return npc;
  };

  W.fullName = (npc) => (npc.last ? `${npc.first} ${npc.last}` : npc.first);

  /** Initial cast depends on mode. */
  W.populate = function (state, cfg) {
    const mode = state.settings.mode;
    const romanceCount = mode === 'dating' ? 6 : mode === 'adventure' ? 3 : mode === 'relationship' ? 3 : 4;
    const otherCount = mode === 'dating' ? 2 : mode === 'adventure' ? 3 : mode === 'relationship' ? 2 : 3;
    if (mode === 'relationship' || cfg.startPartner) {
      if (cfg.startPartner) {
        const startStage = cfg.partnerStage || 'partner';
        const aff = cfg.goalType === 'save_rel' ? 10 : 65;
        const p = W.makeNpc(state, { romance: true, name: cfg.partnerName || null, stage: startStage, aff, attr: 60, trust: 55, role: 'partner', place: 'home' });
        p.interested = true; p.romanceable = true;
        p.known.likes = p.likes.slice(0, 2); p.known.dislikes = p.dislikes.slice(0, 1); p.known.traits = true;
        p.flags.dates = 5; p.flags.kissed = true; p.flags.confessed = true;
        p.haunts = ['home'].concat(p.haunts.slice(0, 2));
        if (startStage === 'married') p.memory.push('Married to you.');
        state.companion = null;
      }
      if (mode === 'relationship') {
        W.makeNpc(state, { stage: 'close', aff: 55, trust: 50, role: 'friend', relation: 'best friend' });
        W.makeNpc(state, { stage: 'friend', aff: 40, trust: 40, role: 'family', relation: U.pick(['sister', 'brother', 'cousin', 'parent']) });
        W.makeNpc(state, { stage: 'acquaintance', aff: 10, role: 'coworker', relation: 'coworker' });
      }
    }
    for (let i = 0; i < romanceCount; i++) W.makeNpc(state, { romance: true });
    for (let i = 0; i < otherCount; i++) W.makeNpc(state, {});
    // Family members shouldn't be romanceable; fix relation-based gender words
    for (const n of state.npcs) {
      if (n.role === 'family') {
        n.romanceable = false; n.interested = false;
        if (n.relation === 'sister') { n.gender = 'female'; n.pronouns = 'she/her'; }
        if (n.relation === 'brother') { n.gender = 'male'; n.pronouns = 'he/him'; }
      }
    }
  };

  /* ---------- Enemies ---------- */
  const TIER = {
    1: { hp: 12, ac: 10, atk: 2, dmg: '1d4+1', xp: 20, money: 1 },
    2: { hp: 22, ac: 12, atk: 4, dmg: '1d6+2', xp: 40, money: 2 },
    3: { hp: 36, ac: 13, atk: 5, dmg: '1d8+3', xp: 70, money: 4 },
    4: { hp: 55, ac: 15, atk: 7, dmg: '2d6+4', xp: 110, money: 7 },
    5: { hp: 110, ac: 16, atk: 8, dmg: '2d8+4', xp: 400, money: 25 },
  };
  W.makeEnemy = function (state, opts) {
    opts = opts || {};
    const g = D.GENRES[state.world.genre] || D.GENRES.modern;
    const lvl = state.player.level;
    let tier = opts.tier;
    if (!tier) {
      const maxT = Math.min(4, 1 + Math.floor(lvl / 2));
      tier = U.int(Math.max(1, maxT - 1), maxT);
    }
    let name = opts.name;
    if (!name) {
      const options = g.enemies.filter((e) => e[1] === tier);
      name = (U.pick(options) || U.pick(g.enemies))[0];
    }
    const t = TIER[tier] || TIER[2];
    const diff = D.DIFFICULTY[state.settings.difficulty];
    const scale = (1 + 0.12 * (lvl - 1)) * diff.enemyMult;
    const hp = Math.max(5, Math.round(t.hp * scale));
    const base = g.startMoney / 20;
    return {
      name, tier, boss: !!opts.boss,
      hp, maxHp: hp,
      ac: t.ac + Math.floor((lvl - 1) / 3) + (state.settings.difficulty === 'hard' ? 1 : 0),
      atk: t.atk + Math.floor((lvl - 1) / 2),
      dmg: t.dmg,
      xp: Math.round(t.xp * (1 + 0.1 * (lvl - 1))),
      money: Math.max(1, Math.round(base * t.money * U.int(5, 15) / 10)),
      stunned: 0, exposed: 0,
    };
  };
  W.TIER = TIER;

  /* ---------- Shop ---------- */
  W.shopItems = function (state, place) {
    const era = D.ERA_OF(state.world.genre);
    const items = D.ITEMS[era] || D.ITEMS.modern;
    if (!place) return items;
    // Specialised shops
    if (/smith|forge/i.test(place.name)) return items.filter((i) => ['weapon', 'armor'].includes(i.kind));
    if (place.type === 'clinic') return items.filter((i) => ['heal', 'energy', 'armor'].includes(i.kind));
    return items;
  };
  W.priceOf = function (state, item) {
    // Item prices are tuned per era; "old" era genres use very different coin scales.
    const g = D.GENRES[state.world.genre] || D.GENRES.modern;
    if (D.ERA_OF(state.world.genre) === 'old') return Math.max(1, Math.round(item.price * g.startMoney / 50));
    return item.price;
  };

  NS.W = W;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
