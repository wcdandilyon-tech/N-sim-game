/* N-Sim — core game engine. Identical mechanics in offline and online modes;
 * online mode only swaps the prose (see online.js). */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D, T = NS.T, W = NS.W, EV = NS.EV, P = NS.P;
  const E = {};
  E.VERSION = 1;
  const SI = (stage) => D.STAGE_INDEX[stage] || 0;

  /* =========================================================
   * Output context
   * ========================================================= */
  function Ctx(state, opts) {
    this.state = state;
    this.out = [];
    this.opts = opts || {};
    this.signals = {};
  }
  Ctx.prototype.say = function (s, t) { if (s) this.out.push({ t: t || 'narr', s: String(s) }); };
  Ctx.prototype.sys = function (s) { this.say(s, 'sys'); };
  Ctx.prototype.good = function (s) { this.say(s, 'good'); };
  Ctx.prototype.bad = function (s) { this.say(s, 'bad'); };
  Ctx.prototype.roll = function (s) { this.say(s, 'roll'); };
  E.Ctx = Ctx;

  /* =========================================================
   * Helpers
   * ========================================================= */
  E.diff = (state) => D.DIFFICULTY[state.settings.difficulty] || D.DIFFICULTY.medium;
  E.genre = (state) => D.GENRES[state.world.genre] || D.GENRES.modern;
  E.cap = (state) => (state.settings.unlimited ? 99 : 20);
  E.place = (state, key) => state.places.find((p) => p.key === (key || state.loc)) || state.places[0];
  E.npc = (state, id) => state.npcs.find((n) => n.id === id);
  E.npcsHere = (state) => state.npcs.filter((n) => n.loc === state.loc && !n.gone);
  E.companion = (state) => (state.companion ? E.npc(state, state.companion) : null);
  E.focusNpc = (state) => {
    const n = state.focus ? E.npc(state, state.focus) : null;
    return n && n.loc === state.loc ? n : null;
  };
  E.money = (state, n) => {
    const g = E.genre(state);
    const v = Math.round(n);
    return g.currency === '$' || g.currency === '£' ? `${g.currency}${v}` : `${v} ${g.currency}`;
  };
  E.timeLabel = (state) => `Day ${state.time.day} · ${D.TIME_SLOTS[state.time.slot]}`;
  E.partners = (state) => state.npcs.filter((n) => SI(n.stage) >= SI('dating'));
  E.stageLabel = (npc) => (npc.hostile ? 'Rival' : (D.STAGES[SI(npc.stage)] || D.STAGES[0]).label);

  E.vars = function (state, npc, extra) {
    const pl = E.place(state);
    const v = {
      name: state.player.name, city: state.world.location, place: pl ? pl.name : 'here',
      desc: pl ? pl.desc : '', ambient: U.pick(E.genre(state).ambient),
    };
    if (npc) {
      Object.assign(v, {
        npc: npc.name, p: U.pronounSet(npc.pronouns), occupation: npc.occupation,
        a_occ: U.aOrAn(npc.occupation), look: npc.look, feature: npc.feature,
      });
    }
    return Object.assign(v, extra || {});
  };
  E.tx = function (ctx, bank, npc, extra, type) {
    const tpl = Array.isArray(bank) ? U.pick(bank) : bank;
    ctx.say(U.expand(tpl, E.vars(ctx.state, npc, extra)), type);
  };

  /* =========================================================
   * Stats & derived values
   * ========================================================= */
  E.itemBonus = function (state, stat) {
    let b = 0;
    const p = state.player;
    for (const it of p.inventory) if (it.bonus && it.bonus[stat] && it.qty > 0) b += it.bonus[stat];
    for (const slot of ['weapon', 'armor']) {
      const it = p.equipped[slot];
      if (it && it.bonus && it.bonus[stat]) b += it.bonus[stat];
    }
    return Math.min(4, b);
  };
  E.statVal = function (state, stat) {
    const p = state.player;
    let v = (p.stats[stat] || 0) + E.itemBonus(state, stat);
    for (const b of p.buffs) if (b.stat === stat) v += b.value;
    return v;
  };
  E.recalc = function (state) {
    const p = state.player;
    p.maxHp = 20 + E.statVal(state, 'vit') * 3 + p.level * 5;
    p.maxEnergy = 60 + E.statVal(state, 'vit') * 3 + p.level * 2;
    p.hp = Math.min(p.hp, p.maxHp);
    p.energy = Math.min(p.energy, p.maxEnergy);
  };
  E.xpNeeded = (level) => 60 + 40 * level;
  E.ac = function (state) {
    const p = state.player;
    let ac = 10 + U.mod(E.statVal(state, 'agi'));
    if (p.equipped.armor) ac += p.equipped.armor.value || 0;
    for (const b of p.buffs) if (b.stat === 'ac') ac += b.value;
    return ac;
  };

  /* =========================================================
   * Dice checks
   * ========================================================= */
  E.check = function (ctx, stat, dcOff, opts) {
    opts = opts || {};
    const state = ctx.state;
    const diff = E.diff(state);
    const dc = U.clamp(Math.round(diff.dc + (dcOff || 0)), 2, 40);
    const mod = U.mod(E.statVal(state, stat));
    const prof = Math.floor(state.player.level / 3);
    const bonus = (opts.bonus || 0) + prof;
    let roll = U.d(20);
    let total = roll + mod + bonus;
    let success = roll === 20 || (roll !== 1 && total >= dc);
    let lucky = false;
    if (!success && !opts.noLuck) {
      const luckMod = U.mod(E.statVal(state, 'luck'));
      if (luckMod > 0 && U.chance(luckMod * 0.05)) {
        lucky = true;
        roll = U.d(20);
        total = roll + mod + bonus;
        success = roll === 20 || (roll !== 1 && total >= dc);
      }
    }
    if (state.settings.autoWin && !success) { success = true; }
    const margin = total - dc;
    const crit = roll === 20 || (success && margin >= 10);
    const fumble = !success && (roll === 1 || margin <= -10);
    const tier = crit ? 'crit' : success ? 'ok' : fumble ? 'critfail' : 'fail';
    if (!opts.silent) {
      const label = opts.label || D.STAT_NAMES[stat] || stat;
      const res = crit ? 'CRITICAL SUCCESS' : success ? 'Success' : fumble ? 'CRITICAL FAIL' : 'Fail';
      ctx.roll(`🎲 ${label}: d20 (${roll}) ${U.sign(mod + bonus)} = ${total} vs DC ${dc} → ${res}${lucky ? ' 🍀 (lucky reroll)' : ''}`);
    }
    state.lastCheck = { stat, roll, total, dc, success, tier };
    return { roll, total, dc, mod, bonus, success, crit, fumble, tier, margin };
  };

  E.spend = function (ctx, amount) {
    const p = ctx.state.player;
    if (ctx.state.settings.infiniteEnergy) return true;
    if (p.energy < amount) {
      ctx.bad(`😮‍💨 You're too exhausted (energy ${Math.round(p.energy)}/${amount} needed). Rest, sleep, or drink something energizing.`);
      return false;
    }
    p.energy -= amount;
    return true;
  };

  E.gainXp = function (ctx, n) {
    const state = ctx.state, p = state.player;
    if (!n) return;
    n = Math.max(1, Math.round(n * E.diff(state).xpMult));
    p.xp += n;
    while (p.xp >= E.xpNeeded(p.level)) {
      p.xp -= E.xpNeeded(p.level);
      p.level++;
      const pts = E.diff(state).levelPoints;
      p.statPoints += pts;
      E.recalc(state);
      p.hp = p.maxHp; p.energy = p.maxEnergy;
      ctx.good(U.expand(T.LEVELUP[0], { level: p.level, points: pts, plural: pts === 1 ? '' : 's' }));
    }
  };

  E.raiseStat = function (ctx, stat, n) {
    const state = ctx.state, p = state.player, cap = E.cap(state);
    n = n || 1;
    if (p.stats[stat] >= cap) { ctx.sys(`${D.STAT_NAMES[stat]} is already maxed at ${cap}.`); return false; }
    p.stats[stat] = Math.min(cap, p.stats[stat] + n);
    E.recalc(state);
    ctx.good(U.expand(T.STATUP[0], { stat: D.STAT_NAMES[stat], value: p.stats[stat] }));
    return true;
  };

  E.addMoney = function (ctx, n, quiet) {
    const p = ctx.state.player;
    n = Math.round(n);
    if (!n) return 0;
    if (n < 0) n = -Math.min(p.money, -n);
    p.money += n;
    if (!quiet && n) ctx.sys(`💰 ${n > 0 ? '+' : '−'}${E.money(ctx.state, Math.abs(n))} (now ${E.money(ctx.state, p.money)})`);
    return n;
  };
  E.addRep = function (ctx, n) {
    if (!n) return;
    ctx.state.player.rep = U.clamp(ctx.state.player.rep + n, -100, 999);
    ctx.sys(`⭐ Reputation ${n > 0 ? '+' : ''}${n}`);
  };
  E.heal = function (ctx, n, quiet) {
    const p = ctx.state.player;
    const before = p.hp;
    p.hp = U.clamp(p.hp + Math.round(n), 0, p.maxHp);
    if (!quiet && p.hp !== before) ctx.sys(p.hp > before ? `💚 +${p.hp - before} HP (${Math.round(p.hp)}/${p.maxHp})` : `💔 ${p.hp - before} HP (${Math.round(p.hp)}/${p.maxHp})`);
  };
  E.addEnergy = function (ctx, n, quiet) {
    const p = ctx.state.player;
    const before = p.energy;
    p.energy = U.clamp(p.energy + Math.round(n), 0, p.maxEnergy);
    if (!quiet && Math.round(p.energy - before)) ctx.sys(`⚡ Energy ${p.energy > before ? '+' : ''}${Math.round(p.energy - before)} (${Math.round(p.energy)}/${p.maxEnergy})`);
  };

  /* =========================================================
   * Inventory
   * ========================================================= */
  E.addItem = function (ctx, item, qty, quiet) {
    const inv = ctx.state.player.inventory;
    qty = qty || 1;
    const ex = inv.find((i) => i.name === item.name);
    if (ex) ex.qty += qty;
    else inv.push(Object.assign({}, item, { qty }));
    if (!quiet) ctx.good(`🎒 Got: ${item.name}${qty > 1 ? ' ×' + qty : ''}`);
  };
  E.removeItem = function (state, name, qty) {
    const inv = state.player.inventory;
    const it = inv.find((i) => i.name === name);
    if (!it) return false;
    it.qty -= qty || 1;
    if (it.qty <= 0) inv.splice(inv.indexOf(it), 1);
    return true;
  };
  E.randomLoot = function (state, kinds) {
    const items = W.shopItems(state).filter((i) => i.kind !== 'ring' && (!kinds || kinds.includes(i.kind)));
    return U.pick(items);
  };

  /* =========================================================
   * Relationships
   * ========================================================= */
  E.rel = function (ctx, npc, ch, quiet) {
    if (!npc) return;
    const state = ctx.state;
    const mult = E.diff(state).relMult;
    const parts = [];
    const apply = (key, label, v) => {
      if (!v) return;
      if (key === 'attr' && !(npc.romanceable && npc.interested) && v > 0) v = Math.min(v, 1);
      if (npc.traits.includes('loyal') && key === 'trust' && v > 0) v *= 1.5;
      if (npc.traits.includes('romantic') && key === 'attr' && v > 0) v *= 1.3;
      if (npc.traits.includes('prickly') && key === 'aff' && v > 0) v *= npc.aff < 40 ? 0.7 : 1.4;
      if (npc.traits.includes('gentle') && v < 0) v *= 1.2;
      if (npc.traits.includes('laid-back') && v < 0) v *= 0.7;
      v = v > 0 ? v * mult : v * (2 - mult);
      v = Math.round(v);
      if (!v) return;
      npc[key] = U.clamp(npc[key] + v, -100, 100);
      parts.push(`${label} ${v > 0 ? '+' : ''}${v}`);
    };
    apply('aff', 'Affection', ch.aff);
    apply('attr', 'Attraction', ch.attr);
    apply('trust', 'Trust', ch.trust);
    if (parts.length && !quiet) ctx.say(`${parts.some((x) => x.includes('-')) && !parts.some((x) => x.includes('+')) ? '💢' : '❤️'} ${npc.name}: ${parts.join(', ')}`, 'rel');
    npc.lastSeen = state.time.day;
    E.updateStage(ctx, npc);
  };

  E.setStage = function (ctx, npc, stage, msg) {
    npc.stage = stage;
    if (SI(stage) >= SI('dating') && !npc.role) npc.role = 'partner';
    if (msg) ctx.good(msg);
  };

  E.updateStage = function (ctx, npc) {
    if (!npc.met) return;
    const si = SI(npc.stage);
    if (npc.aff <= -40 && !npc.hostile) { npc.hostile = true; ctx.bad(`⚔️ ${npc.name} now considers you a rival.`); }
    if (npc.hostile && npc.aff > -10) { npc.hostile = false; ctx.good(`🕊️ ${npc.name} no longer holds a grudge.`); }
    if (si >= SI('dating') && (npc.aff <= -15 || npc.trust <= -40)) {
      const wasMarried = npc.stage === 'married';
      npc.stage = npc.aff > 10 ? 'friend' : 'acquaintance';
      if (npc.role === 'partner') npc.role = 'ex';
      ctx.bad(`💔 ${npc.name} ${wasMarried ? 'files for divorce' : 'breaks up with you'}. "${U.pick(['I can\'t do this anymore.', 'We want different things.', 'I deserve better than this.'])}"`);
      if (ctx.state.companion === npc.id) ctx.state.companion = null;
      return;
    }
    if (si < SI('acquaintance')) npc.stage = 'acquaintance';
    if (si < SI('friend') && npc.aff >= 20) E.setStage(ctx, npc, 'friend', `🤝 You and ${npc.name} are now Friends.`);
    if (SI(npc.stage) < SI('close') && npc.aff >= 45) E.setStage(ctx, npc, 'close', `💛 ${npc.name} is now a Close Friend.`);
    if (SI(npc.stage) < SI('crush') && npc.romanceable && npc.interested && npc.attr >= 35 && npc.aff >= 20) E.setStage(ctx, npc, 'crush', `💓 There's real chemistry between you and ${npc.name}. (Flirting)`);
    if (SI(npc.stage) >= SI('friend') && SI(npc.stage) <= SI('crush') && npc.aff < 0) npc.stage = 'acquaintance';
  };

  E.meet = function (ctx, npc, quiet) {
    const state = ctx.state;
    if (!npc.met) {
      npc.met = true;
      npc.stage = SI(npc.stage) < 1 ? 'acquaintance' : npc.stage;
      if (!quiet) E.tx(ctx, T.MEET, npc);
      ctx.sys(`👤 New contact: ${npc.name} (${npc.age}, ${npc.occupation}${npc.romanceable ? '' : ''}).`);
    }
    npc.loc = state.loc;
    state.focus = npc.id;
    npc.lastSeen = state.time.day;
  };

  /** Flirting with someone else while you have a partner. */
  E.cheatCheck = function (ctx, target, severity) {
    const state = ctx.state;
    if (state.settings.poly) return;
    const partners = E.partners(state).filter((n) => n.id !== target.id);
    for (const pt of partners) {
      if (pt.loc === state.loc) {
        ctx.bad(`😠 ${pt.name} saw that.`);
        E.rel(ctx, pt, { aff: -8 * severity, trust: -10 * severity });
      } else {
        const p = (pt.traits.includes('jealous') ? 0.45 : 0.2) * severity;
        if (U.chance(p)) state.pending.push({ kind: 'jealous', npcId: pt.id, otherId: target.id });
      }
    }
  };

  /* =========================================================
   * Time
   * ========================================================= */
  E.minorAction = function (ctx, n) {
    const t = ctx.state.time;
    t.actions += n || 1;
    if (t.actions >= 5) E.advanceTime(ctx, 1);
  };

  E.advanceTime = function (ctx, slots, quiet) {
    const state = ctx.state;
    for (let i = 0; i < (slots || 1); i++) {
      state.time.slot++;
      state.time.actions = 0;
      if (state.time.slot > 3) {
        state.time.slot = 0;
        state.time.day++;
        E.newDay(ctx);
      }
      E.moveNpcs(state);
      state.player.buffs = state.player.buffs.filter((b) => !b.slots || --b.slots > 0);
    }
    if (!quiet) ctx.say(`🕒 ${E.timeLabel(state)}`, 'time');
  };

  E.newDay = function (ctx) {
    const state = ctx.state, p = state.player;
    if (!state.flags.slept) {
      ctx.bad('🥱 You stayed up all night. Your energy suffers.');
      p.energy = Math.max(0, p.energy - 25);
    }
    state.flags.slept = false;
    const decay = E.diff(state).decay;
    for (const n of state.npcs) {
      n.flags.talkedToday = 0; n.flags.flirtedToday = 0; n.flags.giftsToday = 0;
      if (!n.met || !decay) continue;
      const away = state.time.day - n.lastSeen;
      if (SI(n.stage) >= SI('dating') && away >= 2) {
        const drop = decay * (state.settings.mode === 'relationship' ? 2 : 1);
        n.aff = U.clamp(n.aff - drop, -100, 100);
        if (away === 2 || away % 3 === 0) ctx.bad(`💭 ${n.name} feels neglected — you haven't seen each other in ${away} days.`);
        E.updateStage(ctx, n);
      } else if (SI(n.stage) >= SI('friend') && away >= 4 && state.settings.difficulty === 'hard') {
        n.aff = U.clamp(n.aff - 1, -100, 100);
      }
    }
    if (state.goal.deadline && state.time.day > state.goal.deadline && !state.goal.done && !state.goal.failed) {
      state.goal.failed = true;
      ctx.bad(`⌛ Time's up! You didn't complete your goal ("${state.goal.text}") within ${state.goal.deadline} days. You can keep playing in free mode.`);
    }
    // anniversaries for partners
    for (const n of state.npcs) {
      if (n.stage === 'married' && n.flags.marriedDay && (state.time.day - n.flags.marriedDay) % 7 === 0 && state.time.day !== n.flags.marriedDay) {
        ctx.sys(`💍 It's your weekly anniversary with ${n.name}. Doing something sweet today would mean a lot.`);
      }
    }
  };

  E.moveNpcs = function (state) {
    const slot = state.time.slot;
    for (const n of state.npcs) {
      if (n.gone || n.id === state.companion) continue;
      // Someone you're mid-conversation with usually sticks around (until a new day)
      if (n.id === state.focus && n.loc === state.loc && slot !== 0 && U.chance(0.8)) continue;
      if (n.stage === 'married' || (n.role === 'partner' && n.flags.livesWithYou)) {
        n.loc = slot === 3 || slot === 0 ? 'home' : U.pick(n.haunts);
        continue;
      }
      if (U.chance(0.7)) n.loc = U.pick(n.haunts) || n.loc;
      else {
        const social = state.places.filter((p) => !p.hidden && !p.tags.includes('home') && !p.tags.includes('danger'));
        n.loc = (U.pick(social) || state.places[0]).key;
      }
      if (slot === 3 && U.chance(0.4)) {
        const night = state.places.filter((p) => p.tags.includes('nightlife'));
        if (night.length) n.loc = U.pick(night).key;
      }
    }
  };

  /* =========================================================
   * New game
   * ========================================================= */
  E.inferAbility = function (ab) {
    const name = String(ab.name || 'Power').trim().slice(0, 40) || 'Power';
    let kind = ab.kind, stat = ab.stat;
    if (!kind || kind === 'auto') {
      kind = 'utility'; stat = stat || 'int';
      for (const [re, k, s] of D.ABILITY_KEYWORDS) if (re.test(name.toLowerCase())) { kind = k; stat = ab.stat && ab.stat !== 'auto' ? ab.stat : s; break; }
    }
    if (!stat || stat === 'auto') stat = { attack: 'str', heal: 'wis', defense: 'vit', charm: 'allure', insight: 'wis', stealth: 'agi', mobility: 'agi', control: 'int', utility: 'int' }[kind] || 'int';
    return { id: U.uid('ab'), name, kind, stat, rank: U.clamp(parseInt(ab.rank, 10) || 1, 1, 10), desc: ab.desc || '' };
  };

  E.secondPerson = function (text) {
    let s = String(text || '').trim();
    if (!s) return '';
    s = ' ' + s + ' ';
    const swaps = [
      [/\bI am\b/g, 'you are'], [/\bI'm\b/gi, "you're"], [/\bI've\b/gi, "you've"], [/\bI'll\b/gi, "you'll"], [/\bI'd\b/gi, "you'd"],
      [/\bI was\b/g, 'you were'], [/\bmyself\b/gi, 'yourself'], [/\bmine\b/gi, 'yours'], [/\bmy\b/gi, 'your'], [/\bme\b/gi, 'you'], [/\bI\b/g, 'you'],
    ];
    for (const [re, rep] of swaps) s = s.replace(re, rep);
    s = s.trim();
    s = U.cap(s);
    if (!/[.!?]$/.test(s)) s += '.';
    return s;
  };

  E.newGame = function (cfg) {
    cfg = cfg || {};
    const mode = D.MODES[cfg.mode] ? cfg.mode : 'sandbox';
    const difficulty = D.DIFFICULTY[cfg.difficulty] ? cfg.difficulty : 'medium';
    const genre = W.detectGenre(cfg.location, cfg.scenario, cfg.genre);
    const g = D.GENRES[genre];
    const city = W.cityName(cfg.location, genre);
    const pc = cfg.player || {};
    const state = {
      v: E.VERSION,
      id: U.uid('game'),
      createdAt: Date.now(),
      settings: {
        mode, difficulty,
        nsfw: !!cfg.nsfw, online: !!cfg.online,
        unlimited: !!cfg.unlimited, cheats: cfg.cheats !== false,
        autoWin: false, infiniteEnergy: false,
        poly: !!cfg.poly,
      },
      world: {
        location: city, genre, cultures: W.detectCulture(cfg.location, cfg.scenario, genre),
        scenario: String(cfg.scenario || '').trim(), villain: U.pick(g.villains), lairUnlocked: false,
      },
      places: W.buildPlaces(genre, city),
      player: null,
      npcs: [],
      loc: 'home',
      focus: null, companion: null,
      time: { day: 1, slot: 0, actions: 0 },
      goal: null,
      quests: [],
      enc: null,
      pending: [],
      flags: { slept: true },
      stats: { dates: 0, kisses: 0, wins: 0, losses: 0, turns: 0 },
      log: [],
      over: false,
    };
    // No combat or danger zones in pure romance/life sims
    if (mode === 'dating' || mode === 'relationship') state.places = state.places.filter((p) => !p.tags.includes('danger'));

    const cap = state.settings.unlimited ? 99 : 20;
    const stats = {};
    for (const s of D.STATS) stats[s] = U.clamp(parseInt((pc.stats || {})[s], 10) || 8, 1, cap);
    const role = String(pc.role || '').trim();
    let moneyMult = E.diff(state).money;
    const startKinds = ['heal'];
    if (cfg.roleBonus !== false) {
      const hintText = (role + ' ' + state.world.scenario).toLowerCase();
      for (const h of D.ROLE_HINTS) {
        if (h.re.test(hintText)) {
          for (const [s, v] of Object.entries(h.stats || {})) stats[s] = Math.min(cap, stats[s] + Math.ceil(v / 2));
          if (h.items) startKinds.push(...h.items);
          if (h.money) moneyMult *= h.money;
        }
      }
    }
    const interested = Array.isArray(pc.interestedIn) && pc.interestedIn.length ? pc.interestedIn : ['female', 'male', 'nonbinary'];
    state.player = {
      name: String(pc.name || 'Alex').trim().slice(0, 40) || 'Alex',
      age: Math.max(18, parseInt(pc.age, 10) || 25),
      gender: pc.gender || 'unspecified',
      pronouns: pc.pronouns || 'they/them',
      interestedIn: interested,
      role, appearance: String(pc.appearance || '').trim(),
      stats,
      trainXp: Object.fromEntries(D.STATS.map((s) => [s, 0])),
      level: 1, xp: 0, statPoints: parseInt(pc.statPoints, 10) || 0,
      hp: 1, maxHp: 1, energy: 1, maxEnergy: 1,
      money: Math.round(g.startMoney * moneyMult),
      rep: 0,
      inventory: [],
      equipped: { weapon: null, armor: null },
      abilities: (pc.abilities || []).filter((a) => a && a.name).slice(0, 12).map(E.inferAbility),
      buffs: [],
    };
    E.recalc(state);
    state.player.hp = state.player.maxHp;
    state.player.energy = state.player.maxEnergy;

    const ctx = new Ctx(state);
    for (const kind of new Set(startKinds)) {
      const choices = W.shopItems(state).filter((i) => i.kind === kind).sort((a, b) => a.price - b.price);
      if (choices[0]) {
        E.addItem(ctx, choices[0], kind === 'heal' ? 2 : 1, true);
        if (kind === 'weapon' || kind === 'armor') state.player.equipped[kind] = state.player.inventory.find((i) => i.name === choices[0].name);
      }
    }

    // Goal
    let gtype = cfg.goalType && EV.GOALS[cfg.goalType] ? cfg.goalType : 'none';
    let gtext = gtype === 'custom' ? String(cfg.goalText || '').trim() : EV.GOALS[gtype].label;
    if (gtype === 'custom') { gtype = EV.classifyCustomGoal(gtext); if (!gtext) { gtype = 'none'; gtext = EV.GOALS.none.label; } }
    if (gtype === 'villain' && cfg.goalType !== 'custom') gtext = `Defeat ${state.world.villain}`;
    if ((mode === 'dating' || mode === 'relationship') && (gtype === 'villain' || gtype === 'legend' || gtype === 'power')) gtype = 'story';
    state.goal = { type: gtype, text: gtext, progress: 0, target: 0, done: false, failed: false, deadline: parseInt(cfg.timeLimit, 10) || 0 };
    state.goal.target = EV.goalTarget(state, gtype);
    const wantsPartner = !!cfg.startPartner || gtype === 'save_rel';
    W.populate(state, Object.assign({}, cfg, { startPartner: wantsPartner, goalType: gtype }));
    const partner = state.npcs.find((n) => n.role === 'partner');
    if (partner) { partner.loc = 'home'; partner.flags.livesWithYou = cfg.partnerStage === 'married' || mode === 'relationship'; }
    E.moveNpcs(state);
    if (partner && state.time.slot === 0) partner.loc = 'home';

    // Ensure at least one person to meet in a social spot near the start
    E.opening(ctx);
    state.log = ctx.out.slice();
    return state;
  };

  E.opening = function (ctx) {
    const state = ctx.state, p = state.player;
    ctx.say(`${state.world.location}`, 'title');
    ctx.say(`Welcome to ${state.world.location}. ${T.GENRE_INTRO[state.world.genre] || ''}`);
    if (state.world.scenario) ctx.say(E.secondPerson(state.world.scenario));
    const who = p.role ? `You are ${p.name}, ${U.aOrAn(p.role.replace(/^(a|an)\s+/i, ''))}.` : `You are ${p.name}.`;
    ctx.say(who + (p.appearance ? ' ' + E.secondPerson(p.appearance) : ''));
    if (p.abilities.length) ctx.say(`Your abilities: ${U.list(p.abilities.map((a) => `${a.name} (rank ${a.rank})`))}.`);
    const partner = state.npcs.find((n) => n.role === 'partner');
    if (partner) {
      const label = partner.stage === 'married' ? 'spouse' : 'partner';
      if (state.goal.type === 'save_rel') ctx.say(`Things with your ${label}, ${partner.name}, have been rocky lately. The silence at breakfast is getting louder.`);
      else ctx.say(`Your ${label}, ${partner.name}, is still here with you this morning, ${partner.feature.replace(/^a /, 'a ')} and all.`);
      state.focus = partner.id;
    }
    if (state.goal.type !== 'none') ctx.say(`🎯 Goal: ${state.goal.text}${state.goal.deadline ? ` (within ${state.goal.deadline} days)` : ''}`, 'sys');
    ctx.say(`📍 ${E.place(state).name} — ${E.place(state).desc}`, 'place');
    ctx.sys('Type anything you want to do in your own words, or tap a suggestion. Type "help" for ideas.');
  };

  /* =========================================================
   * Main turn
   * ========================================================= */
  E.turn = function (state, input, opts) {
    const ctx = new Ctx(state, opts);
    let intent;
    if (input && typeof input === 'object') {
      intent = Object.assign({}, input);
      ctx.say(intent.label || intent.raw || intent.type, 'you');
    } else {
      const raw = String(input || '').trim();
      ctx.say(raw || '…', 'you');
      intent = P.parse(state, raw);
    }
    E.resolveRefs(state, intent);
    state.stats.turns++;
    let deferred = false;
    try {
      if (state.enc && intent.type !== 'meta') E.handleEncounter(ctx, intent);
      else if (opts && opts.deferFreeform && E.isDeferrable(intent)) deferred = true;
      else E.dispatch(ctx, intent);
      if (!deferred) E.postTurn(ctx, intent);
    } catch (err) {
      ctx.bad('⚠️ Something went wrong handling that. (' + (err && err.message) + ')');
      if (typeof console !== 'undefined') console.error(err);
    }
    if (!deferred && !(opts && opts.noCommit)) E.commit(state, ctx);
    return { entries: ctx.out, choices: E.choices(state), intent, deferred, ctx, signals: ctx.signals };
  };

  /** Finish a turn that was deferred for online adjudication (used as the offline fallback). */
  E.finishDeferred = function (state, res) {
    const ctx = res.ctx;
    try { E.dispatch(ctx, res.intent); E.postTurn(ctx, res.intent); } catch (err) { ctx.bad('⚠️ ' + (err && err.message)); }
    E.commit(state, ctx);
    return { entries: ctx.out, choices: E.choices(state), intent: res.intent, ctx, signals: ctx.signals };
  };

  E.commit = function (state, ctx) {
    state.log.push(...ctx.out);
    if (state.log.length > 500) state.log.splice(0, state.log.length - 500);
  };

  E.isDeferrable = (intent) => ['freeform', 'say', 'trivial', 'persuade', 'lie', 'intimidate', 'perform', 'pray', 'search', 'sneak', 'steal'].includes(intent.type);

  E.resolveRefs = function (state, intent) {
    if (intent.npcId && !intent.npc) intent.npc = E.npc(state, intent.npcId);
    if (intent.placeKey && !intent.place) intent.place = E.place(state, intent.placeKey);
    if (intent.itemName && !intent.item) intent.item = state.player.inventory.find((i) => i.name === intent.itemName);
    if (intent.abilityId && !intent.ability) intent.ability = state.player.abilities.find((a) => a.id === intent.abilityId);
  };

  E.dispatch = function (ctx, intent) {
    const fn = E.actions[intent.type] || E.actions.freeform;
    fn(ctx, intent);
  };

  /** Find who the player is addressing. */
  E.target = function (ctx, intent, required) {
    const state = ctx.state;
    let npc = intent.npc;
    if (npc && npc.loc !== state.loc && npc.id !== state.companion) {
      if (required) {
        const where = npc.met ? E.place(state, npc.loc) : null;
        ctx.sys(`${npc.name} isn't here.${where && npc.met ? ` Last seen around ${where.name}.` : ''}${E.genre(state).canText && npc.met ? ` You could text ${npc.pronouns === 'she/her' ? 'her' : npc.pronouns === 'he/him' ? 'him' : 'them'}.` : ''}`);
      }
      return null;
    }
    if (!npc) npc = E.focusNpc(state) || E.companion(state);
    if (!npc) {
      const here = E.npcsHere(state);
      npc = here.find((n) => n.met) || here[0] || null;
    }
    if (!npc && required) {
      const here = E.place(state);
      ctx.sys(here.tags.includes('social') || here.tags.includes('date') ? 'There\'s nobody you know nearby. Try "meet someone new" or "look around".' : U.pick(T.NO_TARGET));
    }
    return npc;
  };

  /* =========================================================
   * Actions
   * ========================================================= */
  const A = {};
  E.actions = A;

  A.meta = function (ctx, it) {
    const state = ctx.state, p = state.player;
    const cmd = (it.cmd || '').toLowerCase();
    const arg = (it.arg || '').trim();
    const cheat = () => {
      if (!state.settings.cheats) { ctx.sys('Cheats are off for this game. Type /cheats on to enable them.'); return false; }
      state.flags.usedCheats = true;
      return true;
    };
    switch (cmd) {
      case 'help':
        ctx.sys([
          'Type anything in your own words. Examples:',
          '• "go to the café" · "look around" · "explore" · "meet someone new"',
          '• "talk to Ava about music" · "ask her about herself" · "flirt" · "compliment him"',
          '• "ask Jordan on a date" · "kiss her" · "give the roses to Ava" · "be my girlfriend?"',
          '• "train strength" · "study" · "work" · "shop" · "rest" · "sleep"',
          '• "attack" · "use Fireball" · "defend" · "flee" · "talk them down"',
          '• Or anything else: "climb the clock tower", "hack the terminal", "sing on the bar"',
          'Commands: stats · inventory · map · journal · people · /cheats on · /max · /money 1000 · /heal · /points 5 · /stat str 20 · /autowin · /energy · /complete',
        ].join('\n'));
        break;
      case 'stats': case 'status': ctx.signals.open = 'char'; ctx.sys(`${p.name} — Level ${p.level} · HP ${Math.round(p.hp)}/${p.maxHp} · Energy ${Math.round(p.energy)}/${p.maxEnergy} · ${E.money(state, p.money)} · Rep ${p.rep}\n` + D.STATS.map((s) => `${D.STAT_NAMES[s]} ${E.statVal(state, s)}`).join(' · ')); break;
      case 'inventory': case 'inv': ctx.signals.open = 'inv'; ctx.sys(p.inventory.length ? 'You carry: ' + p.inventory.map((i) => i.name + (i.qty > 1 ? ' ×' + i.qty : '')).join(', ') : 'Your bag is empty.'); break;
      case 'map': ctx.signals.open = 'map'; ctx.sys('Places: ' + state.places.filter((x) => !x.hidden || state.world.lairUnlocked).map((x) => x.name).join(' · ')); break;
      case 'journal': case 'goal': case 'quests': { ctx.signals.open = 'journal'; const gs = EV.goalStatus(state); ctx.sys(`🎯 ${state.goal.text} — ${gs.text}` + (state.quests.filter((q) => !q.done).length ? '\nQuests: ' + state.quests.filter((q) => !q.done).map((q) => `${q.title} (${q.have}/${q.need})`).join('; ') : '')); break; }
      case 'people': ctx.signals.open = 'people'; ctx.sys(state.npcs.filter((n) => n.met).map((n) => `${n.name} — ${E.stageLabel(n)}`).join(' · ') || 'You don\'t know anyone yet.'); break;
      case 'cheats': state.settings.cheats = !/off|false|0/.test(arg); ctx.sys(`Cheats ${state.settings.cheats ? 'ON' : 'OFF'}.`); break;
      case 'max': case 'maxstats': case 'god': if (!cheat()) break; for (const s of D.STATS) p.stats[s] = E.cap(state); E.recalc(state); p.hp = p.maxHp; p.energy = p.maxEnergy; ctx.good(`⚡ All stats maxed to ${E.cap(state)}. You feel unstoppable.`); break;
      case 'unlimited': if (!cheat()) break; state.settings.unlimited = !state.settings.unlimited; ctx.sys(`Stat cap is now ${E.cap(state)}.`); break;
      case 'money': if (!cheat()) break; E.addMoney(ctx, parseInt(arg, 10) || 1000); break;
      case 'heal': if (!cheat()) break; E.recalc(state); p.hp = p.maxHp; p.energy = p.maxEnergy; ctx.good('Fully healed and rested.'); break;
      case 'points': if (!cheat()) break; p.statPoints += parseInt(arg, 10) || 5; ctx.good(`+${parseInt(arg, 10) || 5} stat points. Spend them in the Character panel.`); break;
      case 'xp': if (!cheat()) break; E.gainXp(ctx, parseInt(arg, 10) || 100); break;
      case 'stat': {
        if (!cheat()) break;
        const [sName, sVal] = arg.split(/\s+/);
        const stat = P.findStat(sName || '') || (D.STATS.includes(sName) ? sName : null);
        if (!stat) { ctx.sys('Usage: /stat str 20'); break; }
        p.stats[stat] = U.clamp(parseInt(sVal, 10) || E.cap(state), 1, E.cap(state)); E.recalc(state);
        ctx.good(`${D.STAT_NAMES[stat]} set to ${p.stats[stat]}.`); break;
      }
      case 'autowin': if (!cheat()) break; state.settings.autoWin = !state.settings.autoWin; ctx.sys(`Auto-success ${state.settings.autoWin ? 'ON — every roll succeeds' : 'OFF'}.`); break;
      case 'energy': if (!cheat()) break; state.settings.infiniteEnergy = !state.settings.infiniteEnergy; ctx.sys(`Infinite energy ${state.settings.infiniteEnergy ? 'ON' : 'OFF'}.`); break;
      case 'love': {
        if (!cheat()) break;
        const n = E.target(ctx, it, true); if (!n) break;
        n.aff = 100; n.attr = n.romanceable ? 100 : n.attr; n.trust = 100; n.interested = n.romanceable || n.interested; E.updateStage(ctx, n); ctx.good(`${n.name} adores you now.`); break;
      }
      case 'complete': if (state.goal.type === 'none') { ctx.sys('You have no goal to complete.'); break; } state.goal.done = true; state.goal.progress = 100; break;
      case 'time': E.advanceTime(ctx, 1); break;
      case 'nsfw': state.settings.nsfw = !/off|false|0/.test(arg); ctx.sys(`Mature content ${state.settings.nsfw ? 'ON (18+)' : 'OFF'}.`); break;
      case 'difficulty': if (D.DIFFICULTY[arg]) { state.settings.difficulty = arg; ctx.sys(`Difficulty set to ${D.DIFFICULTY[arg].label}.`); } else ctx.sys('Usage: /difficulty easy|medium|hard'); break;
      default: ctx.sys(`Unknown command "/${cmd}". Type "help".`);
    }
  };

  A.dateopt = A.evopt = A.enddate = A.defend = A.flee = A.talkdown = function (ctx) { ctx.sys('That moment has passed.'); };

  A.look = function (ctx) {
    const state = ctx.state, pl = E.place(state);
    ctx.say(`📍 ${pl.name} — ${pl.desc}`, 'place');
    ctx.say(U.pick(E.genre(state).ambient));
    const here = E.npcsHere(state);
    const known = here.filter((n) => n.met), unknown = here.filter((n) => !n.met);
    if (known.length) ctx.say(`You see ${U.list(known.map((n) => `${n.name} (${E.stageLabel(n).toLowerCase()})`))} here.`);
    if (unknown.length) ctx.say(`There ${unknown.length === 1 ? 'is someone' : 'are a few people'} here you haven't met — ${U.list(unknown.map((n) => U.aOrAn(n.occupation)))}.`);
    if (!here.length) ctx.say('Nobody you know is around right now.');
    E.minorAction(ctx);
  };

  A.travel = function (ctx, it) {
    const state = ctx.state;
    const dest = it.place;
    if (!dest) { ctx.sys('Where to? Try "go to" + a place name, or open the Map.'); ctx.signals.open = 'map'; return; }
    if (dest.hidden && !state.world.lairUnlocked) { ctx.sys('You don\'t know how to find that place yet.'); return; }
    if (dest.key === state.loc) { ctx.sys(`You're already at ${dest.name}.`); return; }
    const fast = state.player.abilities.some((a) => a.kind === 'mobility');
    if (!E.spend(ctx, fast ? 1 : 4)) return;
    const comp = E.companion(state);
    state.loc = dest.key;
    if (comp) comp.loc = dest.key;
    state.focus = comp ? comp.id : null;
    E.tx(ctx, T.TRAVEL, null, { place: dest.name, desc: dest.desc });
    if (comp) ctx.say(`${comp.name} is with you.`);
    const here = E.npcsHere(state).filter((n) => n.id !== state.companion);
    const known = here.filter((n) => n.met);
    if (known.length) ctx.say(`${U.list(known.map((n) => n.name))} ${known.length === 1 ? 'is' : 'are'} here.`);
    const strangers = here.filter((n) => !n.met).length;
    if (strangers) ctx.say(`${strangers === 1 ? 'Someone new catches your eye.' : `${strangers} people you haven't met are around.`}`);
    E.minorAction(ctx, fast ? 1 : 2);
    if (dest.tags.includes('lair') && !state.flags.villainDefeated && (state.settings.mode === 'adventure' || state.settings.mode === 'sandbox')) {
      ctx.say(`The air turns cold. This is the domain of ${state.world.villain}.`);
      const vname = U.cap(state.world.villain.replace(/^(the |a )/i, ''));
      E.startCombat(ctx, W.makeEnemy(state, { tier: 5, boss: true, name: vname }));
      return;
    }
    E.maybeEvent(ctx, dest.tags.includes('danger') ? 0.4 : 0.2);
  };

  A.talk = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!E.spend(ctx, 1)) return;
    if (!npc.met) {
      E.meet(ctx, npc);
      E.rel(ctx, npc, { aff: 3 });
      E.minorAction(ctx);
      return;
    }
    if (state.focus !== npc.id) {
      const key = npc.hostile ? 'hostile' : npc.stage;
      E.tx(ctx, T.GREET[key] || T.GREET.acquaintance, npc);
      state.focus = npc.id;
    }
    npc.flags.talkedToday = (npc.flags.talkedToday || 0) + 1;
    const tired = npc.flags.talkedToday > 4;
    const dim = npc.flags.talkedToday > 2 ? 0.5 : 1;
    if (tired) {
      ctx.say(`${npc.name} ${U.pick(['stifles a yawn', 'checks the time', 'smiles, but seems talked out'])}. "{Let's catch up later?|I need to get going soon.|My social battery is dying.}"`.replace(/\{([^}]*)\}/, (m, a) => U.pick(a.split('|'))));
      E.minorAction(ctx);
      return;
    }
    const topic = it.topic;
    const trait = D.TRAITS[npc.traits[0]];
    if (topic) {
      const r = E.check(ctx, 'cha', -2, { label: 'Charisma (conversation)' });
      const tp = D.TOPICS[topic] ? D.TOPICS[topic].label : topic;
      if (npc.likes.includes(topic)) {
        E.tx(ctx, T.TOPIC.like, npc, { topic: tp });
        if (!npc.known.likes.includes(topic)) { npc.known.likes.push(topic); ctx.sys(`📝 ${npc.name} loves ${tp}.`); }
        E.rel(ctx, npc, { aff: (r.success ? 9 : 5) * dim, attr: r.crit ? 3 : 1, trust: 2 });
      } else if (npc.dislikes.includes(topic)) {
        E.tx(ctx, T.TOPIC.dislike, npc, { topic: tp });
        if (!npc.known.dislikes.includes(topic)) { npc.known.dislikes.push(topic); ctx.sys(`📝 ${npc.name} dislikes ${tp}.`); }
        E.rel(ctx, npc, { aff: r.success ? -2 : -5 });
      } else {
        E.tx(ctx, T.TOPIC.neutral, npc, { topic: tp });
        E.rel(ctx, npc, { aff: (r.success ? 3 : 1) * dim });
      }
    } else {
      const stat = U.chance(0.5) ? 'cha' : (trait ? trait.approach : 'cha');
      const r = E.check(ctx, stat, (npc.traits.includes('shy') || npc.traits.includes('mysterious') ? 2 : 0) - (SI(npc.stage) >= SI('friend') ? 2 : 0), { label: `${D.STAT_NAMES[stat]} (conversation)` });
      E.tx(ctx, T.TALK[r.tier], npc);
      const fx = { crit: { aff: 9, trust: 4 }, ok: { aff: 5, trust: 2 }, fail: { aff: 0 }, critfail: { aff: -4, trust: -1 } }[r.tier];
      E.rel(ctx, npc, { aff: fx.aff * (fx.aff > 0 ? dim : 1), trust: fx.trust });
      if (r.success && U.chance(r.crit ? 0.8 : 0.3)) E.revealLike(ctx, npc);
    }
    E.gainXp(ctx, 2);
    E.minorAction(ctx);
  };

  E.revealLike = function (ctx, npc, forceDislike) {
    const unknownLikes = npc.likes.filter((l) => !npc.known.likes.includes(l));
    const unknownDis = npc.dislikes.filter((l) => !npc.known.dislikes.includes(l));
    if (unknownLikes.length && !forceDislike) {
      const l = U.pick(unknownLikes);
      npc.known.likes.push(l);
      E.tx(ctx, T.ASK.like, npc, { topic: D.TOPICS[l] ? D.TOPICS[l].label : l });
      ctx.sys(`📝 ${npc.name} loves ${D.TOPICS[l] ? D.TOPICS[l].label : l}.`);
      return true;
    }
    if (unknownDis.length) {
      const l = U.pick(unknownDis);
      npc.known.dislikes.push(l);
      E.tx(ctx, T.ASK.dislike, npc, { topic: D.TOPICS[l] ? D.TOPICS[l].label : l });
      ctx.sys(`📝 ${npc.name} dislikes ${D.TOPICS[l] ? D.TOPICS[l].label : l}.`);
      return true;
    }
    return false;
  };

  A.askabout = function (ctx, it) {
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) { E.meet(ctx, npc); return; }
    if (!E.spend(ctx, 1)) return;
    ctx.state.focus = npc.id;
    const r = E.check(ctx, 'wis', SI(npc.stage) >= SI('friend') ? -4 : 0, { label: 'Wisdom (getting to know them)' });
    if (r.success) {
      const any = E.revealLike(ctx, npc);
      if (U.chance(0.5) || !any) E.revealLike(ctx, npc, true);
      if (!npc.known.traits) {
        npc.known.traits = true;
        const tr = D.TRAITS[npc.traits[0]], tr2 = D.TRAITS[npc.traits[1]];
        ctx.say(`You get the sense ${npc.name} is ${tr.label} and ${tr2.label} — ${tr.note}.`);
      }
      E.rel(ctx, npc, { aff: 3, trust: 3 });
    } else {
      E.tx(ctx, T.ASK.nothing, npc);
    }
    E.gainXp(ctx, 2);
    E.minorAction(ctx);
  };

  A.flirt = function (ctx, it, bonus) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    if (!E.spend(ctx, 2)) return;
    state.focus = npc.id;
    if (npc.role === 'family') { ctx.sys('That\'s family. Let\'s not.'); return; }
    if (!npc.romanceable || !npc.interested) {
      E.tx(ctx, T.FLIRT.friendzone, npc);
      npc.known.notInterested = true;
      E.rel(ctx, npc, { aff: 1 });
      E.minorAction(ctx);
      return;
    }
    E.cheatCheck(ctx, npc, 1);
    npc.flags.flirtedToday = (npc.flags.flirtedToday || 0) + 1;
    const dim = npc.flags.flirtedToday > 3 ? 0.4 : npc.flags.flirtedToday > 2 ? 0.7 : 1;
    const traitDC = npc.traits.reduce((s, k) => s + (D.TRAITS[k] ? D.TRAITS[k].flirtDC : 0), 0);
    const dc = traitDC + (SI(npc.stage) <= SI('acquaintance') ? 1 : 0) - Math.floor(Math.max(0, npc.attr) / 25) - (SI(npc.stage) >= SI('dating') ? 3 : 0);
    const r = E.check(ctx, 'allure', dc, { bonus: bonus || 0, label: 'Allure (flirting)' });
    const spicy = state.settings.nsfw && r.success && SI(npc.stage) >= SI('crush') && U.chance(0.6);
    E.tx(ctx, spicy ? T.FLIRT.spicy : T.FLIRT[r.tier], npc);
    const fx = { crit: { attr: 11, aff: 4 }, ok: { attr: 6, aff: 2 }, fail: { attr: -1 }, critfail: { attr: -4, aff: -3 } }[r.tier];
    E.rel(ctx, npc, { attr: fx.attr > 0 ? fx.attr * dim : fx.attr, aff: fx.aff });
    E.gainXp(ctx, 2);
    if (state.goal.type === 'story' && r.success) E.storyProgress(ctx, 2);
    E.minorAction(ctx);
  };

  A.compliment = function (ctx, it) {
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    if (!E.spend(ctx, 1)) return;
    ctx.state.focus = npc.id;
    const r = E.check(ctx, 'cha', -2, { label: 'Charisma (compliment)' });
    E.tx(ctx, r.success ? T.COMPLIMENT.ok : T.COMPLIMENT.fail, npc);
    E.rel(ctx, npc, r.success ? { aff: 4, attr: npc.romanceable ? 2 : 0 } : { aff: 0 });
    E.minorAction(ctx);
  };

  A.askout = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    state.focus = npc.id;
    if (npc.role === 'family') { ctx.sys('That\'s family. Maybe a nice dinner as relatives?'); return; }
    if (state.enc) { ctx.sys('Finish what you\'re doing first.'); return; }
    if (SI(npc.stage) >= SI('dating')) {
      ctx.say(`"${U.pick(['Obviously yes, silly.', 'Date night? I\'m in.', 'Thought you\'d never ask. Again.'])}" ${npc.name} grins.`);
      E.startDate(ctx, npc, it.place);
      return;
    }
    if (!npc.romanceable || !npc.interested) {
      E.tx(ctx, T.ASKOUT.friend, npc);
      npc.known.notInterested = true;
      ctx.say(`${npc.name} would still love to hang out as friends, though.`);
      E.rel(ctx, npc, { aff: 1 });
      return;
    }
    E.cheatCheck(ctx, npc, 1.5);
    const traitDC = npc.traits.reduce((s, k) => s + (D.TRAITS[k] ? D.TRAITS[k].flirtDC : 0), 0);
    const warmth = Math.floor((Math.max(0, npc.aff) + Math.max(0, npc.attr)) / 12);
    const tooSoon = npc.aff < 8 && npc.attr < 18;
    const r = E.check(ctx, 'cha', 4 + traitDC - warmth + (tooSoon ? 4 : 0), { bonus: Math.floor(U.mod(E.statVal(state, 'allure')) / 2), label: 'Charisma (asking out)' });
    if (r.success) {
      E.tx(ctx, T.ASKOUT.yes, npc);
      E.rel(ctx, npc, { attr: 4 });
      E.startDate(ctx, npc, it.place);
    } else {
      E.tx(ctx, T.ASKOUT.no, npc);
      E.rel(ctx, npc, { aff: r.fumble ? -4 : 0, attr: r.fumble ? -3 : 0 });
      ctx.sys('Tip: build affection and attraction first (talk about things they like, flirt, gifts).');
    }
    E.minorAction(ctx);
  };

  A.kiss = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    state.focus = npc.id;
    if (npc.role === 'family') { ctx.sys('A peck on the cheek, family-style. Aww.'); E.rel(ctx, npc, { aff: 2 }); return; }
    if (!npc.romanceable || !npc.interested) { E.tx(ctx, T.KISS.no, npc); E.rel(ctx, npc, { aff: -3, trust: -3 }); return; }
    E.cheatCheck(ctx, npc, 2);
    const si = SI(npc.stage);
    const moment = state.flags.kissMoment === npc.id;
    let dc = si >= SI('dating') ? -6 : si >= SI('crush') ? 0 : 7;
    if (moment) dc -= 5;
    if (npc.attr >= 60) dc -= 2;
    const r = E.check(ctx, 'allure', dc, { label: 'Allure (kiss)' });
    if (r.success && (si >= SI('crush') || r.crit || moment)) {
      const first = !npc.flags.kissed;
      E.tx(ctx, first ? T.KISS.first : (state.settings.nsfw && si >= SI('dating') && U.chance(0.5) ? T.KISS.spicy : T.KISS.ok), npc);
      npc.flags.kissed = true;
      state.stats.kisses++;
      E.rel(ctx, npc, { attr: first ? 10 : 4, aff: first ? 6 : 2, trust: 1 });
      if (first) E.gainXp(ctx, 15);
    } else {
      E.tx(ctx, T.KISS.no, npc);
      E.rel(ctx, npc, { aff: si >= SI('dating') ? -1 : -4, trust: si >= SI('dating') ? 0 : -3 });
    }
    state.flags.kissMoment = null;
    E.minorAction(ctx);
  };

  A.hug = function (ctx, it) {
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    ctx.state.focus = npc.id;
    const ok = SI(npc.stage) >= SI('friend') || E.check(ctx, 'cha', 2, { label: 'Charisma (hug)' }).success;
    E.tx(ctx, ok ? T.HUG.ok : T.HUG.no, npc);
    E.rel(ctx, npc, ok ? { aff: 3, trust: 2, attr: SI(npc.stage) >= SI('crush') ? 1 : 0 } : { aff: -1 });
    E.minorAction(ctx);
  };

  A.confess = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    state.focus = npc.id;
    if (SI(npc.stage) >= SI('partner')) { ctx.say(`${npc.name} laughs softly. "I know. I love you too."`); E.rel(ctx, npc, { aff: 2, trust: 1 }); return; }
    if (!npc.romanceable || !npc.interested) { E.tx(ctx, T.FLIRT.friendzone, npc); E.rel(ctx, npc, { aff: -2 }); return; }
    E.cheatCheck(ctx, npc, 2);
    const ready = npc.aff >= 35 && npc.attr >= 35;
    const dc = 6 - Math.floor((npc.aff - 40) / 8) - Math.min(4, npc.flags.dates) - (SI(npc.stage) >= SI('dating') ? 2 : 0);
    const r = E.check(ctx, 'cha', dc, { bonus: Math.max(0, U.mod(E.statVal(state, 'allure'))), label: 'Charisma (confession)' });
    if (r.success && (ready || r.crit)) {
      E.tx(ctx, T.CONFESS.yes, npc);
      E.setStage(ctx, npc, 'partner', `💞 You and ${npc.name} are now partners!`);
      npc.flags.confessed = true;
      E.rel(ctx, npc, { aff: 10, trust: 10, attr: 5 });
      E.gainXp(ctx, 40);
    } else {
      E.tx(ctx, T.CONFESS.no, npc);
      if (!ready) ctx.sys(`Tip: ${npc.name} needs more time — get affection and attraction above ~35, go on dates.`);
      E.rel(ctx, npc, { aff: r.fumble ? -5 : 0 });
    }
    E.minorAction(ctx);
  };

  A.propose = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    state.focus = npc.id;
    if (npc.stage === 'engaged' || npc.stage === 'married') { ctx.say(`${npc.name} holds up [their] ring finger and laughs. "Already said yes!"`.replace('[their]', U.pronounSet(npc.pronouns).their)); return; }
    if (SI(npc.stage) < SI('partner')) { ctx.say(`${npc.name} blinks. "${U.pick(['Whoa — we\'re not even official yet!', 'Isn\'t that a bit fast?', 'Ask me on a few more dates first, maybe?'])}"`); E.rel(ctx, npc, { trust: -2 }); return; }
    const ring = state.player.inventory.find((i) => i.kind === 'ring');
    if (!ring && !state.settings.autoWin) { E.tx(ctx, T.PROPOSE.noring, npc); return; }
    const dc = 4 - Math.floor((npc.aff - 70) / 6) - Math.floor(npc.trust / 25);
    const r = E.check(ctx, 'cha', dc, { label: 'Charisma (proposal)' });
    if (r.success && (npc.aff >= 60 || r.crit)) {
      if (ring) E.removeItem(state, ring.name);
      E.tx(ctx, T.PROPOSE.yes, npc);
      E.setStage(ctx, npc, 'engaged', `💍 You and ${npc.name} are engaged! Plan the wedding whenever you're ready ("have our wedding").`);
      npc.flags.engagedDay = state.time.day;
      E.rel(ctx, npc, { aff: 10, trust: 10 });
      E.gainXp(ctx, 60);
    } else {
      E.tx(ctx, T.PROPOSE.no, npc);
      E.rel(ctx, npc, { trust: -2 });
    }
    E.minorAction(ctx);
  };

  A.wedding = function (ctx, it) {
    const state = ctx.state;
    const npc = (it.npc && it.npc.stage === 'engaged') ? it.npc : state.npcs.find((n) => n.stage === 'engaged');
    if (!npc) { const m = state.npcs.find((n) => n.stage === 'married'); ctx.sys(m ? `You're already married to ${m.name}.` : 'You need to be engaged first (ask your partner to marry you with a ring).'); return; }
    const venue = E.place(state);
    const nice = venue.tags.includes('date') || ['temple', 'beach', 'park', 'ballroom', 'castle'].includes(venue.type);
    const where = nice ? venue : state.places.find((p) => p.type === 'temple') || state.places.find((p) => p.tags.includes('romantic')) || venue;
    state.loc = where.key;
    npc.loc = where.key;
    const cost = Math.round(E.genre(state).startMoney * 0.8);
    if (state.player.money >= cost) E.addMoney(ctx, -cost);
    else ctx.say('It\'s a small, simple ceremony — but that makes it more intimate.');
    for (const n of state.npcs) if (n.met && SI(n.stage) >= SI('friend') && n.id !== npc.id) n.loc = where.key;
    E.tx(ctx, T.WEDDING, npc, { place: where.name });
    E.setStage(ctx, npc, 'married', `💒 You married ${npc.name}!`);
    npc.flags.marriedDay = state.time.day;
    npc.flags.livesWithYou = true;
    E.rel(ctx, npc, { aff: 15, trust: 15 });
    E.addRep(ctx, 10);
    E.gainXp(ctx, 120);
    state.focus = npc.id;
    E.advanceTime(ctx, 1);
  };

  A.intimate = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    state.focus = npc.id;
    if (npc.role === 'family' || !npc.romanceable || !npc.interested) { E.tx(ctx, T.INTIMATE.no, npc); E.rel(ctx, npc, { aff: -4, trust: -4 }); return; }
    if (SI(npc.stage) < SI('dating') && !(state.settings.mode === 'sandbox' && npc.attr >= 70 && npc.aff >= 30)) {
      E.tx(ctx, T.INTIMATE.no, npc);
      ctx.sys('Tip: you\'ll need to be dating (and somewhere private) first.');
      E.rel(ctx, npc, { trust: -2 });
      return;
    }
    const pl = E.place(state);
    if (!pl.tags.includes('private')) {
      ctx.sys(U.pick(T.INTIMATE.public) + (state.loc !== 'home' ? ' (Try "invite ' + npc.name + ' home".)' : ''));
      return;
    }
    E.cheatCheck(ctx, npc, 3);
    const willing = npc.aff >= 35 && npc.attr >= 45;
    const r = willing ? { success: true } : E.check(ctx, 'allure', 3, { label: 'Allure (mood)' });
    if (r.success) {
      E.tx(ctx, state.settings.nsfw ? T.INTIMATE.spicy : T.INTIMATE.tame, npc);
      npc.flags.intimate++;
      E.rel(ctx, npc, { aff: 5, attr: 4, trust: 5 });
      E.addEnergy(ctx, -10, true);
      if (state.time.slot >= 2) { state.flags.sleepover = npc.id; }
      E.advanceTime(ctx, 1);
    } else {
      E.tx(ctx, T.INTIMATE.no, npc);
      E.rel(ctx, npc, { trust: 1 });
    }
  };

  A.gift = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    const item = it.item || state.player.inventory.find((i) => i.kind === 'gift');
    if (!item) { ctx.sys('You don\'t have anything to give. Buy gifts at a shop.'); return; }
    if (!npc.met) E.meet(ctx, npc);
    state.focus = npc.id;
    if (item.kind === 'ring') return A.propose(ctx, Object.assign({}, it, { npc }));
    E.removeItem(state, item.name);
    npc.flags.gifts++;
    npc.flags.giftsToday = (npc.flags.giftsToday || 0) + 1;
    const dim = npc.flags.giftsToday > 2 ? 0.5 : 1;
    const tags = item.tags || [];
    let reaction = 'meh';
    if (tags.some((t) => npc.likes.includes(t))) reaction = 'love';
    else if (tags.some((t) => npc.dislikes.includes(t))) reaction = 'hate';
    else if (item.kind === 'gift' && (tags.includes('romance') ? SI(npc.stage) >= SI('crush') : U.chance(0.6))) reaction = 'like';
    else if (item.kind === 'heal' || item.kind === 'energy') reaction = 'like';
    E.tx(ctx, T.GIFT[reaction], npc, { item: item.name });
    const fx = { love: { aff: 14, attr: 4, trust: 3 }, like: { aff: 6, attr: tags.includes('romance') ? 4 : 1 }, meh: { aff: 1 }, hate: { aff: -8 } }[reaction];
    E.rel(ctx, npc, { aff: fx.aff > 0 ? fx.aff * dim : fx.aff, attr: fx.attr, trust: fx.trust });
    if (reaction === 'love') { const t = tags.find((x) => npc.likes.includes(x)); if (t && !npc.known.likes.includes(t)) { npc.known.likes.push(t); ctx.sys(`📝 ${npc.name} loves ${D.TOPICS[t] ? D.TOPICS[t].label : t}.`); } }
    if (reaction === 'hate') { const t = tags.find((x) => npc.dislikes.includes(x)); if (t && !npc.known.dislikes.includes(t)) npc.known.dislikes.push(t); }
    if (npc.role === 'partner' || SI(npc.stage) >= SI('crush')) E.cheatCheck(ctx, npc, 0.5);
    E.minorAction(ctx);
  };

  A.apologize = function (ctx, it) {
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (npc.aff < 25 || npc.hostile || npc.trust < 0) {
      const r = E.check(ctx, 'wis', npc.hostile ? 3 : 0, { label: 'Wisdom (sincerity)' });
      E.tx(ctx, r.success ? T.APOLOGY.ok : T.APOLOGY.fail, npc);
      E.rel(ctx, npc, r.success ? { aff: 9, trust: 5 } : { aff: 0 });
    } else {
      ctx.say(`${npc.name} tilts [their] head. "For what? We're good."`.replace('[their]', U.pronounSet(npc.pronouns).their));
      E.rel(ctx, npc, { trust: 1 });
    }
    E.minorAction(ctx);
  };

  A.insult = function (ctx, it) {
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc, true);
    if ((npc.traits.includes('sarcastic') || npc.traits.includes('competitive') || npc.traits.includes('prickly')) && E.check(ctx, 'int', 2, { label: 'Intellect (banter)' }).success) {
      ctx.say(`${npc.name} snorts and fires right back. Apparently this is how [they] bond${U.pronounSet(npc.pronouns).plural ? '' : 's'}.`.replace('[they]', U.pronounSet(npc.pronouns).they));
      E.rel(ctx, npc, { aff: 3, attr: 1 });
    } else {
      E.tx(ctx, T.INSULT, npc);
      E.rel(ctx, npc, { aff: -10, trust: -6 });
    }
    E.minorAction(ctx);
  };

  A.breakup = function (ctx, it) {
    const state = ctx.state;
    const npc = (it.npc && SI(it.npc.stage) >= SI('dating')) ? it.npc : E.partners(state)[0];
    if (!npc) { ctx.sys('You\'re not in a relationship.'); return; }
    E.tx(ctx, T.BREAKUP, npc);
    npc.stage = npc.aff > 30 ? 'friend' : 'acquaintance';
    npc.role = 'ex';
    npc.flags.livesWithYou = false;
    E.rel(ctx, npc, { aff: -25, trust: -15, attr: -20 });
    if (state.companion === npc.id) state.companion = null;
    ctx.bad(`💔 You and ${npc.name} broke up.`);
    E.minorAction(ctx);
  };

  A.text = function (ctx, it) {
    const state = ctx.state, npc = it.npc;
    if (!npc || !npc.met) { ctx.sys('You don\'t have their contact info yet.'); return; }
    const medium = E.genre(state).canText ? 'text' : 'send a message to';
    if (npc.loc === state.loc) { ctx.say(`${npc.name} is right here — you can just talk.`); state.focus = npc.id; return; }
    const willing = npc.aff >= 15 || SI(npc.stage) >= SI('friend');
    ctx.say(`You ${medium} ${npc.name}${E.genre(state).canText ? '' : ''}, asking to meet up at ${E.place(state).name}.`);
    if (willing && !npc.hostile) {
      ctx.say(`"${U.pick(['On my way!', 'Give me twenty minutes.', 'Ooh, yes. Coming.', 'Save me a seat.'])}" A little later, ${npc.name} arrives.`);
      npc.loc = state.loc;
      state.focus = npc.id;
      E.rel(ctx, npc, { aff: 2 }, true);
    } else {
      ctx.say(`${npc.name} replies: "${U.pick(['Can\'t right now, sorry!', 'Maybe another time.', 'Busy today!'])}"`);
    }
    E.minorAction(ctx);
  };

  A.invite = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, true);
    if (!npc) return;
    if (!npc.met) E.meet(ctx, npc);
    const willing = (npc.aff >= 20 || SI(npc.stage) >= SI('friend')) && !npc.hostile;
    const dest = it.place && it.place.key !== state.loc ? it.place : (/\bhome\b|\bmy place\b|\bmy room\b/.test((it.raw || '').toLowerCase()) ? E.place(state, 'home') : null);
    if (!willing) {
      const r = E.check(ctx, 'cha', 3, { label: 'Charisma (invitation)' });
      if (!r.success) { ctx.say(`${npc.name} shakes [their] head with a polite smile. "Maybe another time."`.replace('[their]', U.pronounSet(npc.pronouns).their)); return; }
    }
    if (dest && dest.key === 'home' && SI(npc.stage) < SI('dating') && !(npc.attr >= 40 && npc.aff >= 25)) {
      ctx.say(`${npc.name} laughs. "Your place? Nice try. Somewhere else, maybe."`);
      return;
    }
    state.companion = npc.id;
    state.focus = npc.id;
    ctx.say(`${npc.name} ${U.pick(['grins and falls into step beside you', 'grabs [their] things and comes along', 'links arms with you'])}.`.replace('[their]', U.pronounSet(npc.pronouns).their));
    E.rel(ctx, npc, { aff: 2 }, true);
    if (dest) A.travel(ctx, { place: dest });
  };

  A.goodbye = function (ctx, it) {
    const state = ctx.state;
    const npc = it.npc || E.focusNpc(state) || E.companion(state);
    if (npc) ctx.say(`You say goodbye to ${npc.name}. ${U.pick(['"See you around!"', '"Don\'t be a stranger."', '"Later!"', '"Miss you already."'])}`);
    else ctx.say('You take a breath and look around.');
    if (npc && state.companion === npc.id) state.companion = null;
    state.focus = null;
  };

  A.mingle = function (ctx) {
    const state = ctx.state, pl = E.place(state);
    if (!E.spend(ctx, 2)) return;
    if (pl.tags.includes('danger')) { ctx.say('This isn\'t exactly a social spot. Something shifts in the shadows...'); return E.actions.explore(ctx, {}); }
    let npc = E.npcsHere(state).find((n) => !n.met);
    if (!npc && (state.npcs.length < 45) && (pl.tags.includes('social') || pl.tags.includes('date') || U.chance(0.4))) {
      const romanceBias = state.settings.mode === 'dating' ? 0.75 : 0.5;
      npc = W.makeNpc(state, { romance: U.chance(romanceBias), place: state.loc });
    }
    if (npc) {
      E.meet(ctx, npc);
      E.rel(ctx, npc, { aff: 2 }, true);
    } else {
      ctx.say(`You look around ${pl.name}, but nobody new catches your eye. ${U.pick(E.genre(state).ambient)}`);
    }
    E.minorAction(ctx);
  };

  A.explore = function (ctx, it) {
    const state = ctx.state, pl = E.place(state);
    if (!E.spend(ctx, 6)) return;
    const combatOk = state.settings.mode === 'adventure' || state.settings.mode === 'sandbox';
    // Quest search progress
    const q = state.quests.find((x) => !x.done && x.place === state.loc && x.type !== 'hunt');
    if (q) {
      const r = E.check(ctx, 'wis', 0, { label: 'Wisdom (searching)' });
      if (r.success) { E.questProgress(ctx, q, 1, q.type === 'fetch' ? `You find the ${q.title.replace(/^Recover the /, '')}!` : 'You find the missing one, scared but alive!'); E.minorAction(ctx, 2); return; }
      ctx.say('You search for clues but come up short this time.');
    }
    if (pl.tags.includes('danger') && combatOk) {
      const roll = U.random();
      if (roll < 0.5) E.startCombat(ctx, W.makeEnemy(state));
      else if (roll < 0.7) E.startEvent(ctx, EV.LIST.find((e) => e.id === 'treasure'));
      else if (roll < 0.85) E.findStuff(ctx);
      else E.tx(ctx, T.EXPLORE.nothing, null);
    } else {
      const roll = U.random();
      if (roll < 0.35 && E.maybeEvent(ctx, 1)) { /* event started */ } else if (roll < 0.6 && state.npcs.length < 45) {
        const npc = W.makeNpc(state, { romance: U.chance(state.settings.mode === 'dating' ? 0.75 : 0.5), place: state.loc });
        E.meet(ctx, npc);
      } else if (roll < 0.8) E.findStuff(ctx);
      else { E.tx(ctx, T.EXPLORE.ambient, null); E.gainXp(ctx, 2); }
    }
    E.minorAction(ctx, 2);
  };

  E.findStuff = function (ctx) {
    const state = ctx.state;
    if (U.chance(0.5)) {
      const amt = Math.max(1, Math.round(E.genre(state).startMoney * U.int(5, 20) / 100));
      E.tx(ctx, T.EXPLORE.find_money, null, { money: E.money(state, amt) });
      E.addMoney(ctx, amt);
    } else {
      const item = E.randomLoot(state, ['heal', 'energy', 'gift', 'trinket']);
      if (item) { E.tx(ctx, T.EXPLORE.find_item, null, { item: item.name, item_a: U.aOrAn(item.name) }); E.addItem(ctx, item); }
    }
    E.gainXp(ctx, 4);
  };

  A.search = function (ctx, it) {
    const state = ctx.state;
    const q = state.quests.find((x) => !x.done && x.place === state.loc && x.type !== 'hunt');
    if (q) return A.explore(ctx, it);
    if (!E.spend(ctx, 3)) return;
    const r = E.check(ctx, U.chance(0.5) ? 'wis' : 'int', 0, { label: 'Perception (search)' });
    E.tx(ctx, r.success ? T.SEARCH.ok : T.SEARCH.fail, null);
    if (r.success) { if (U.chance(0.6)) E.findStuff(ctx); else E.gainXp(ctx, 6); if (state.goal.type === 'story') E.storyProgress(ctx, 3); if (state.goal.type === 'villain') E.villainProgress(ctx, 5); }
    E.minorAction(ctx);
  };

  A.train = function (ctx, it) {
    const state = ctx.state, p = state.player, pl = E.place(state);
    let stat = it.stat;
    const placeStats = pl.tags.filter((t) => t.startsWith('train-')).map((t) => t.slice(6));
    if (!stat) stat = placeStats[0] || P.guessStat(it.raw || '') || 'vit';
    if (!E.spend(ctx, 18)) return;
    const bonus = placeStats.includes(stat) ? 1.6 : 1;
    E.tx(ctx, T.TRAIN[stat] || T.TRAIN.vit, null);
    if (bonus > 1) ctx.say(`${pl.name} is a great place for this.`);
    else if (placeStats.length) ctx.sys(`(Tip: ${pl.name} is better for ${U.list(placeStats.map((s) => D.STAT_NAMES[s]), 'or')}.)`);
    else ctx.sys('(Tip: training at a specialized place — gym, library, etc. — is faster.)');
    const gain = Math.round((8 + U.d(8)) * E.diff(state).trainSpeed * bonus);
    p.trainXp[stat] = (p.trainXp[stat] || 0) + gain;
    const need = () => 10 + p.stats[stat] * 3;
    let raised = false;
    while (p.trainXp[stat] >= need() && p.stats[stat] < E.cap(state)) {
      p.trainXp[stat] -= need();
      E.raiseStat(ctx, stat, 1);
      raised = true;
    }
    if (!raised) ctx.sys(`📈 ${D.STAT_NAMES[stat]} training ${Math.round(p.trainXp[stat])}/${need()}`);
    E.gainXp(ctx, 4);
    // training partners
    const here = E.npcsHere(state).filter((n) => n.met);
    if (here.length && U.chance(0.4)) {
      const n = U.pick(here);
      ctx.say(`${n.name} ${U.pick(['notices your effort and nods approvingly', 'joins you for part of it', 'cheers you on'])}.`);
      E.rel(ctx, n, { aff: 2, attr: n.traits.includes('competitive') || n.traits.includes('adventurous') ? 3 : 1 }, true);
    }
    E.advanceTime(ctx, 1);
  };

  A.work = function (ctx) {
    const state = ctx.state, pl = E.place(state), g = E.genre(state);
    if (!pl.tags.includes('work')) {
      const spots = state.places.filter((p) => p.tags.includes('work'));
      ctx.sys(`There's no work here.${spots.length ? ' Try ' + U.list(spots.map((s) => s.name), 'or') + '.' : ''}`);
      return;
    }
    if (!E.spend(ctx, 22)) return;
    const jobs = g.jobs.slice().sort((a, b) => E.statVal(state, b[1]) - E.statVal(state, a[1]));
    const [job, stat, pay] = jobs[0];
    const r = E.check(ctx, stat, -2, { label: `${D.STAT_NAMES[stat]} (${job})` });
    E.tx(ctx, r.crit ? T.WORK.great : r.success ? T.WORK.ok : T.WORK.bad, null, { job: job.toLowerCase() });
    const mult = { crit: 1.7, ok: 1, fail: 0.5, critfail: 0.2 }[r.tier] * (state.flags.promoted ? 1.5 : 1) * (1 + state.player.level * 0.05) * E.diff(state).money;
    E.addMoney(ctx, Math.max(1, Math.round(pay * mult)));
    E.gainXp(ctx, 6);
    if (r.success) E.addRep(ctx, 1);
    if (r.success && U.chance(0.3)) { state.player.trainXp[stat] += 6; }
    E.advanceTime(ctx, 1);
    if (U.chance(0.15)) E.maybeEvent(ctx, 1, 'work');
  };

  A.shop = function (ctx, it) {
    const state = ctx.state, pl = E.place(state);
    if (!pl.tags.includes('shop')) {
      const spots = state.places.filter((p) => p.tags.includes('shop'));
      ctx.sys(`There's nothing for sale here.${spots.length ? ' Try ' + U.list(spots.map((s) => s.name), 'or') + '.' : ''}`);
      return;
    }
    const want = (it.want || '').trim();
    if (want && want.length > 2) {
      const items = W.shopItems(state, pl);
      const words = U.wordsIn(want).filter((w) => w.length > 2);
      const match = items.find((i) => i.name.toLowerCase() === want) || items.find((i) => words.some((w) => i.name.toLowerCase().includes(w)));
      if (match) return E.buy(ctx, match.name);
    }
    ctx.signals.open = 'shop';
    ctx.sys(`🛍️ You browse ${pl.name}. (The shop window is open.)`);
  };

  E.buy = function (ctx, name, qty) {
    const state = ctx.state;
    const items = W.shopItems(state, E.place(state));
    const item = items.find((i) => i.name === name);
    if (!item) { ctx.sys('That isn\'t sold here.'); return false; }
    const price = W.priceOf(state, item) * (qty || 1);
    if (state.player.money < price) { ctx.bad(`You can't afford the ${item.name} (${E.money(state, price)}).`); return false; }
    E.addMoney(ctx, -price, true);
    E.addItem(ctx, item, qty || 1, true);
    ctx.good(`🛍️ Bought ${item.name} for ${E.money(state, price)}. (${E.money(state, state.player.money)} left)`);
    if (item.kind === 'weapon' && (!state.player.equipped.weapon || (item.value > (state.player.equipped.weapon.value || 0)))) E.equip(ctx, state.player.inventory.find((i) => i.name === item.name));
    if (item.kind === 'armor' && (!state.player.equipped.armor || (item.value > (state.player.equipped.armor.value || 0)))) E.equip(ctx, state.player.inventory.find((i) => i.name === item.name));
    E.recalc(state);
    return true;
  };

  A.sell = function (ctx, it) {
    const state = ctx.state;
    if (!E.place(state).tags.includes('shop')) { ctx.sys('Find a shop to sell things.'); return; }
    const item = it.item;
    if (!item) { ctx.sys('Sell what? (e.g. "sell dagger")'); return; }
    const price = Math.max(1, Math.round(W.priceOf(state, item) * 0.4));
    if (state.player.equipped.weapon === item) state.player.equipped.weapon = null;
    if (state.player.equipped.armor === item) state.player.equipped.armor = null;
    E.removeItem(state, item.name);
    E.addMoney(ctx, price);
    ctx.say(`You sell the ${item.name}.`);
  };

  E.equip = function (ctx, item) {
    if (!item) return;
    const p = ctx.state.player;
    p.equipped[item.kind] = item;
    ctx.sys(`🗡️ Equipped ${item.name}.`);
    E.recalc(ctx.state);
  };

  A.use = function (ctx, it) {
    const state = ctx.state, item = it.item;
    if (!item) { ctx.sys('Use what?'); return; }
    switch (item.kind) {
      case 'heal': E.removeItem(state, item.name); ctx.say(`You use the ${item.name}.`); E.heal(ctx, item.value || 30); break;
      case 'energy': E.removeItem(state, item.name); ctx.say(`You down the ${item.name}.`); E.addEnergy(ctx, item.value || 30); break;
      case 'weapon': case 'armor': E.equip(ctx, item); break;
      case 'trinket': ctx.say(`You use your ${item.name}. Its bonus (${Object.entries(item.bonus || {}).map(([k, v]) => `${D.STAT_NAMES[k]} +${v}`).join(', ')}) is active while you carry it.`); break;
      case 'gift': { const npc = E.target(ctx, it, false); if (npc) return A.gift(ctx, Object.assign({}, it, { npc })); ctx.sys('Gifts are for giving — find someone and "give" it to them.'); break; }
      case 'ring': ctx.sys('Save it for the right moment ("propose").'); break;
      default: ctx.say(`You fiddle with the ${item.name}. Nothing happens.`);
    }
    if (state.enc && state.enc.type === 'combat') return;
    E.minorAction(ctx);
  };

  A.rest = function (ctx) {
    const state = ctx.state, p = state.player;
    E.tx(ctx, T.REST, null);
    E.heal(ctx, p.maxHp * 0.25);
    E.addEnergy(ctx, 25);
    E.advanceTime(ctx, 1);
  };

  A.sleep = function (ctx) {
    const state = ctx.state, p = state.player, pl = E.place(state);
    const canSleep = pl.tags.includes('home') || pl.tags.includes('rest') || pl.tags.includes('private') || state.settings.mode === 'sandbox';
    if (!canSleep) { ctx.sys(`You can't really sleep at ${pl.name}. Head home first.`); return; }
    if (state.time.slot < 2 && p.energy > p.maxEnergy * 0.5) { ctx.sys('You\'re not tired enough to sleep yet. Try resting, or come back in the evening.'); return; }
    const partner = state.flags.sleepover ? E.npc(state, state.flags.sleepover) : E.npcsHere(state).find((n) => SI(n.stage) >= SI('dating'));
    if (partner && partner.loc === state.loc) {
      E.tx(ctx, T.SLEEP_TOGETHER, partner);
      E.rel(ctx, partner, { aff: 3, trust: 2 });
    } else E.tx(ctx, T.SLEEP, null);
    state.flags.slept = true;
    state.flags.sleepover = null;
    const slots = 4 - state.time.slot;
    E.advanceTime(ctx, slots, true);
    E.recalc(state);
    p.hp = p.maxHp;
    p.energy = p.maxEnergy;
    ctx.say(`🌅 ${E.timeLabel(state)} — you wake refreshed. (HP and energy restored.)`, 'time');
    if (partner && partner.loc !== state.loc && (partner.stage === 'married' || partner.flags.livesWithYou)) partner.loc = state.loc;
    if (partner) partner.loc = state.loc;
  };

  A.attack = function (ctx, it) {
    const state = ctx.state, pl = E.place(state);
    const combatOk = state.settings.mode === 'adventure' || state.settings.mode === 'sandbox';
    if (it.npc && it.npc.loc === state.loc) {
      if (!combatOk) { ctx.sys('Combat is off in this mode — this story is about people, not punches. (That would hurt your relationship, though.)'); return A.insult(ctx, it); }
      const npc = it.npc;
      ctx.bad(`You turn on ${npc.name}!`);
      npc.met = true;
      E.rel(ctx, npc, { aff: -45, trust: -40 });
      const en = W.makeEnemy(state, { tier: Math.min(4, 1 + Math.floor(state.player.level / 2)), name: npc.name });
      en.npcId = npc.id;
      E.startCombat(ctx, en);
      return;
    }
    if (!combatOk) { ctx.sys('Combat is off in this mode.'); return; }
    if (pl.tags.includes('danger')) return E.startCombat(ctx, W.makeEnemy(state));
    if (state.settings.mode === 'sandbox' || pl.tags.includes('nightlife')) {
      ctx.say('You pick a fight with the roughest-looking person in sight.');
      E.addRep(ctx, -2);
      return E.startCombat(ctx, W.makeEnemy(state, { tier: 1, name: U.pick(['Bar Brawler', 'Loudmouth Thug', 'Drunk Bruiser']) }));
    }
    const dangers = state.places.filter((p) => p.tags.includes('danger') && !p.hidden);
    ctx.sys(`There's nothing to fight here.${dangers.length ? ' Danger lurks at ' + U.list(dangers.map((d) => d.name), 'or') + '.' : ''}`);
  };

  A.ability = function (ctx, it) {
    const state = ctx.state, ab = it.ability || state.player.abilities[0];
    if (!ab) { ctx.sys('You don\'t have any special abilities.'); return; }
    if (state.enc && state.enc.type === 'combat') return E.combatTurn(ctx, Object.assign({}, it, { type: 'ability', ability: ab }));
    const cost = 6 + ab.rank * 2;
    if (!E.spend(ctx, cost)) return;
    const npc = E.target(ctx, it, false);
    switch (ab.kind) {
      case 'heal': ctx.say(`You channel ${ab.name}. Warmth floods through you.`); E.heal(ctx, U.dice(ab.rank, 8) + U.mod(E.statVal(state, ab.stat))); break;
      case 'charm':
        if (npc) { ctx.say(`You let ${ab.name} radiate from you...`); return A.flirt(ctx, Object.assign({}, it, { npc }), ab.rank * 2); }
        ctx.say(`You turn on ${ab.name}. Heads turn all around you.`); E.addRep(ctx, 1); break;
      case 'insight':
        if (npc) {
          ctx.say(`You use ${ab.name} on ${npc.name}. Their heart is an open book.`);
          npc.known.likes = npc.likes.slice(); npc.known.dislikes = npc.dislikes.slice(); npc.known.traits = true;
          ctx.sys(`📝 ${npc.name}: likes ${U.list(npc.likes.map((l) => D.TOPICS[l] ? D.TOPICS[l].label : l))}; dislikes ${U.list(npc.dislikes.map((l) => D.TOPICS[l] ? D.TOPICS[l].label : l))}; ${U.list(npc.traits)}.${npc.romanceable && npc.interested ? ' They could be into you.' : ' Romance isn\'t on the cards with them.'}`);
        } else { ctx.say(`You open your senses with ${ab.name}.`); return A.search(ctx, it); }
        break;
      case 'stealth': ctx.say(`You activate ${ab.name} and fade from notice.`); state.player.buffs.push({ stat: 'agi', value: ab.rank * 2, slots: 1 }); break;
      case 'mobility': ctx.say(`${ab.name}! You move faster than the eye can follow.`); state.player.buffs.push({ stat: 'agi', value: ab.rank, slots: 1 }); break;
      case 'defense': ctx.say(`${ab.name} shimmers around you.`); state.player.buffs.push({ stat: 'ac', value: ab.rank, slots: 1 }); break;
      default:
        ctx.say(`You unleash ${ab.name} in a dazzling display.`);
        if (npc) {
          ctx.say(`${npc.name} ${U.pick(['stares, wide-eyed', 'claps slowly', 'takes a nervous step back', 'looks very impressed'])}.`);
          E.rel(ctx, npc, { attr: npc.traits.some((t) => ['adventurous', 'competitive', 'rebellious'].includes(t)) ? 4 : 1 });
        }
        E.addRep(ctx, 1);
    }
    E.gainXp(ctx, 3);
    E.minorAction(ctx);
  };

  A.social = function (ctx, it, kind, stat, dcOff) {
    const state = ctx.state;
    if (!E.spend(ctx, 2)) return;
    const npc = E.target(ctx, it, false);
    const target = npc ? npc.name : 'They';
    const r = E.check(ctx, stat, dcOff || 0, { label: `${D.STAT_NAMES[stat]} (${kind})` });
    ctx.say(U.expand(U.pick(T.SOCIAL[`${kind}_${r.success ? 'ok' : 'fail'}`]), E.vars(state, npc, { target })));
    if (npc) E.rel(ctx, npc, r.success ? (kind === 'intimidate' ? { aff: -3, trust: -2 } : { trust: kind === 'lie' ? 0 : 2, aff: 1 }) : (kind === 'lie' ? { trust: -8 } : { aff: -1 }));
    if (r.success) { E.gainXp(ctx, 5); if (state.goal.type === 'story') E.storyProgress(ctx, 3); }
    E.minorAction(ctx);
  };
  A.persuade = (ctx, it) => A.social(ctx, it, 'persuade', 'cha', 0);
  A.intimidate = (ctx, it) => A.social(ctx, it, 'intimidate', 'str', 1);
  A.lie = (ctx, it) => A.social(ctx, it, 'lie', 'cha', 2);

  A.sneak = function (ctx) {
    if (!E.spend(ctx, 3)) return;
    const r = E.check(ctx, 'agi', 0, { label: 'Agility (stealth)' });
    E.tx(ctx, r.success ? T.SNEAK.ok : T.SNEAK.fail, null);
    E.gainXp(ctx, r.success ? 4 : 1);
    E.minorAction(ctx);
  };

  A.steal = function (ctx, it) {
    const state = ctx.state;
    if (!E.spend(ctx, 3)) return;
    const r = E.check(ctx, 'agi', 3, { label: 'Agility (theft)' });
    if (r.success) {
      const amt = Math.max(1, Math.round(E.genre(state).startMoney * U.int(5, 25) / 100));
      E.tx(ctx, T.STEAL.ok, null, { money: E.money(state, amt) });
      E.addMoney(ctx, amt);
      E.gainXp(ctx, 4);
    } else {
      E.tx(ctx, T.STEAL.fail, null);
      E.addRep(ctx, -4);
      const npc = E.target(ctx, it, false);
      if (npc) E.rel(ctx, npc, { aff: -10, trust: -15 });
      if ((state.settings.mode === 'adventure' || state.settings.mode === 'sandbox') && U.chance(0.5)) E.startCombat(ctx, W.makeEnemy(state, { tier: 2, name: U.pick(['Guard', 'Angry Shopkeeper', 'Watchman']) }));
      else E.addMoney(ctx, -Math.round(E.genre(state).startMoney * 0.1));
    }
    E.minorAction(ctx);
  };

  A.perform = function (ctx, it) {
    const state = ctx.state, pl = E.place(state);
    if (!E.spend(ctx, 8)) return;
    const dance = /\bdanc/.test((it.raw || '').toLowerCase());
    const r = E.check(ctx, dance ? 'agi' : 'cha', pl.tags.includes('nightlife') || pl.tags.includes('social') ? -1 : 1, { label: dance ? 'Agility (dance)' : 'Charisma (performance)' });
    if (r.success) {
      ctx.say(r.crit ? 'The crowd goes absolutely wild. People will be talking about this for days.' : 'People stop to watch — and they like what they see. A few toss you tips.');
      E.addMoney(ctx, Math.round(E.genre(state).startMoney * (r.crit ? 0.15 : 0.05)));
      E.addRep(ctx, r.crit ? 5 : 2);
      for (const n of E.npcsHere(state).filter((x) => x.met)) E.rel(ctx, n, { attr: n.romanceable ? 2 : 0, aff: 1 }, true);
    } else {
      ctx.say(r.fumble ? 'It\'s a disaster. Somebody films it. You will be a meme by morning.' : 'A few polite claps. You\'ve had better nights.');
      if (r.fumble) E.addRep(ctx, -2);
    }
    E.gainXp(ctx, 5);
    if (state.goal.type === 'fame' || state.goal.type === 'story') E.storyProgress(ctx, r.success ? 3 : 0);
    E.minorAction(ctx, 2);
  };

  A.pray = function (ctx) {
    const state = ctx.state;
    const r = E.check(ctx, 'wis', -2, { label: 'Wisdom (faith)' });
    if (r.success) {
      ctx.say('A deep calm settles over you. You feel watched over.');
      E.heal(ctx, state.player.maxHp * 0.15);
      state.player.buffs.push({ stat: 'luck', value: 2, slots: 2 });
      ctx.sys('🍀 Blessed: +2 Luck for a while.');
    } else ctx.say('You pray, but the silence is just silence today.');
    E.minorAction(ctx);
  };

  A.quests = function (ctx) {
    const state = ctx.state;
    const active = state.quests.filter((q) => !q.done);
    if (state.settings.mode === 'dating' || state.settings.mode === 'relationship') { ctx.sys('There are no combat quests in this mode — your quest is the people around you.'); return; }
    if (active.length) ctx.sys('Active quests:\n' + active.map((q) => `• ${q.title} — ${q.desc} (${q.have}/${q.need})`).join('\n'));
    const npc = E.npcsHere(state)[0];
    if (active.length < 3 && npc) {
      if (!npc.met) E.meet(ctx, npc, true);
      E.startEvent(ctx, EV.LIST.find((e) => e.id === 'quest_offer'), npc);
    } else if (!active.length) ctx.sys('Nobody here has work for you. Try a tavern, bar, or busy place.');
  };

  A.say = function (ctx, it) {
    const state = ctx.state;
    const npc = E.target(ctx, it, false);
    const text = it.raw.replace(/^(i\s+)?(say|says|tell (her|him|them))\s*/i, '');
    const low = text.toLowerCase();
    if (npc) {
      if (/\b(beautiful|cute|handsome|gorgeous|pretty|sexy|hot|stunning|kiss|date|love your|crush)\b/.test(low)) return A.flirt(ctx, Object.assign({}, it, { npc }));
      if (/\b(sorry|apologi)/.test(low)) return A.apologize(ctx, Object.assign({}, it, { npc }));
      if (/\b(amazing|awesome|great|smart|talented|funny|kind)\b/.test(low)) return A.compliment(ctx, Object.assign({}, it, { npc }));
      const topic = P.findTopic(low);
      return A.talk(ctx, Object.assign({}, it, { npc, topic }));
    }
    ctx.say(`You say: ${text}`);
    ctx.say('Nobody in particular answers. ' + U.pick(E.genre(state).ambient));
  };

  A.trivial = function (ctx, it) {
    const state = ctx.state;
    ctx.say(E.secondPerson(U.toSecondPerson(it.raw)).replace(/^./, (c) => 'You ' + c.toLowerCase()).replace(/^You you\b/i, 'You'));
    const npc = E.focusNpc(state);
    if (npc && /\b(smile|grin|laugh|wave|wink|giggle|blush)\b/i.test(it.raw)) {
      ctx.say(`${npc.name} ${U.pick(['smiles back', 'laughs softly', 'catches your eye and grins', 'shakes [their] head, amused'])}.`.replace('[their]', U.pronounSet(npc.pronouns).their));
      E.rel(ctx, npc, { aff: 1 }, true);
    }
    E.minorAction(ctx);
  };

  A.freeform = function (ctx, it) {
    const state = ctx.state;
    const raw = it.raw || '';
    const action = U.toSecondPerson(raw).replace(/^(try to|attempt to|want to|wanna|gonna|will)\s+/i, '');
    if (!action) return A.look(ctx);
    const npc = E.focusNpc(state);
    let stat = it.stat || P.guessStat(raw) || (npc ? 'cha' : 'wis');
    // Use a matching utility ability for a bonus
    const ab = state.player.abilities.find((a) => a.stat === stat && (a.kind === 'utility' || a.kind === 'insight' || a.kind === 'stealth' || a.kind === 'mobility'));
    if (!E.spend(ctx, 3)) return;
    const r = E.check(ctx, stat, 0, { bonus: ab ? ab.rank : 0, label: `${D.STAT_NAMES[stat]}${ab ? ' + ' + ab.name : ''}` });
    const flavor = T.FREEFORM_STAT_FLAVOR[stat];
    ctx.say(U.expand(U.pick(T.FREEFORM[r.tier]), { action }) + ' ' + (r.success ? flavor.ok : flavor.fail));
    switch (r.tier) {
      case 'crit': E.gainXp(ctx, 12); E.addRep(ctx, 2); if (U.chance(0.3)) E.findStuff(ctx); break;
      case 'ok': E.gainXp(ctx, 6); break;
      case 'fail': E.gainXp(ctx, 2); break;
      default: if (['str', 'agi', 'vit'].includes(stat)) E.heal(ctx, -U.int(2, 5)); else E.addRep(ctx, -1);
    }
    if (npc && r.success && ['cha', 'allure', 'wis', 'int'].includes(stat)) {
      ctx.say(`${npc.name} ${U.pick(['seems impressed', 'watches with interest', 'laughs', 'gives you an approving look'])}.`);
      E.rel(ctx, npc, { aff: 2, attr: stat === 'allure' ? 3 : 0 }, true);
    }
    // training through doing
    state.player.trainXp[stat] = (state.player.trainXp[stat] || 0) + (r.success ? 3 : 1);
    if (state.goal.type === 'story' && r.success) E.storyProgress(ctx, r.crit ? 8 : 4);
    if (state.goal.type === 'villain' && r.success && E.place(state).tags.includes('danger')) E.villainProgress(ctx, 4);
    E.minorAction(ctx);
  };

  /* =========================================================
   * Dates
   * ========================================================= */
  E.startDate = function (ctx, npc, venue) {
    const state = ctx.state;
    let place = venue && venue.tags.includes('date') ? venue : null;
    if (!place) place = E.place(state).tags.includes('date') ? E.place(state) : null;
    if (!place) {
      const spots = state.places.filter((p) => p.tags.includes('date') && !p.hidden);
      const liked = spots.filter((p) => p.tags.includes('romantic'));
      place = U.pick(SI(npc.stage) >= SI('crush') && liked.length ? liked : spots) || E.place(state);
    }
    if (!E.spend(ctx, 10)) return;
    state.loc = place.key;
    npc.loc = place.key;
    state.focus = npc.id;
    const cost = ['restaurant', 'bar', 'club', 'cafe', 'theater'].includes(place.type) ? Math.max(1, Math.round(E.genre(state).startMoney * 0.08)) : 0;
    E.tx(ctx, T.DATE_START, npc, { place: place.name });
    if (cost) {
      if (state.player.money >= cost) E.addMoney(ctx, -cost);
      else { ctx.say(`You can't quite cover the bill — ${npc.name} pays, a little awkwardly.`); E.rel(ctx, npc, { attr: -2 }, true); }
    }
    const scenes = U.pickN(T.DATE_SCENES.map((_, i) => i), 3);
    state.enc = { type: 'date', npcId: npc.id, place: place.key, round: 0, rounds: 3, score: 0, scenes };
    E.presentDateScene(ctx);
  };

  E.presentDateScene = function (ctx) {
    const state = ctx.state, enc = state.enc;
    const npc = E.npc(state, enc.npcId);
    const scene = T.DATE_SCENES[enc.scenes[enc.round]];
    ctx.say(`💕 Date — moment ${enc.round + 1}/${enc.rounds}`, 'title');
    enc.sceneText = U.expand(scene.text, E.vars(state, npc));
    ctx.say(enc.sceneText);
    enc.options = scene.options.map((o) => ({ label: U.expand(o[0], E.vars(state, npc)), stat: o[1], good: o[2], bad: o[3] }));
  };

  E.handleDate = function (ctx, intent) {
    const state = ctx.state, enc = state.enc;
    const npc = E.npc(state, enc.npcId);
    if (!npc) { state.enc = null; return; }
    if (intent.type === 'enddate') { ctx.say(`You wrap up the date early.`); enc.score -= 1; return E.endDate(ctx); }
    let delta = 0;
    if (intent.type === 'dateopt') {
      const opt = enc.options[intent.idx] || enc.options[0];
      const traitStat = npc.traits.map((k) => D.TRAITS[k] && D.TRAITS[k].approach);
      const dc = (traitStat.includes(opt.stat) ? -3 : 0) - (SI(npc.stage) >= SI('dating') ? 1 : 0);
      const r = E.check(ctx, opt.stat, dc, { label: `${D.STAT_NAMES[opt.stat]} (date)` });
      ctx.say(U.expand(r.success ? opt.good : opt.bad, E.vars(state, npc)));
      delta = r.crit ? 3 : r.success ? 2 : r.fumble ? -2 : -1;
    } else if (['flirt', 'kiss', 'compliment', 'hug', 'talk', 'askabout', 'gift', 'say'].includes(intent.type)) {
      const before = npc.aff + npc.attr;
      intent.npc = npc;
      E.dispatch(ctx, intent);
      delta = npc.aff + npc.attr > before ? 2 : -1;
      if (!state.enc) return; // something ended it
    } else if (intent.type === 'freeform' || intent.type === 'trivial' || intent.type === 'perform') {
      const stat = intent.stat || P.guessStat(intent.raw || '') || 'cha';
      const r = E.check(ctx, stat, -1, { label: `${D.STAT_NAMES[stat]} (date)` });
      const action = U.toSecondPerson(intent.raw || 'do something unexpected');
      ctx.say(`You ${action}. ` + (r.success ? `${npc.name} ${U.pick(['loves it', 'laughs, delighted', 'looks at you like you\'re something special', 'is charmed'])}.` : `${npc.name} ${U.pick(['looks unsure', 'gives you a puzzled smile', 'glances away'])}.`));
      delta = r.crit ? 3 : r.success ? 2 : -1;
    } else if (intent.type === 'travel' || intent.type === 'goodbye' || intent.type === 'sleep') {
      ctx.say('You end the date and head off.');
      enc.score -= 1;
      E.endDate(ctx);
      if (intent.type !== 'goodbye') E.dispatch(ctx, intent);
      return;
    } else if (intent.type === 'intimate') {
      E.endDate(ctx);
      return E.dispatch(ctx, intent);
    } else {
      ctx.sys('You\'re on a date! Pick a moment option, flirt, talk, or try something — or "end the date".');
      return;
    }
    enc.score += delta;
    enc.round++;
    if (enc.round >= enc.rounds) E.endDate(ctx);
    else E.presentDateScene(ctx);
  };

  E.endDate = function (ctx) {
    const state = ctx.state, enc = state.enc;
    const npc = E.npc(state, enc.npcId);
    state.enc = null;
    if (!npc) return;
    const s = enc.score;
    const tier = s >= 5 ? 'great' : s >= 2 ? 'good' : 'bad';
    E.tx(ctx, T.DATE_END[tier], npc);
    npc.flags.dates++;
    state.stats.dates++;
    E.rel(ctx, npc, { aff: Math.max(-6, s * 3), attr: Math.max(-4, s * 2), trust: s > 0 ? 3 : -2 });
    if (tier !== 'bad' && SI(npc.stage) < SI('dating') && npc.romanceable && npc.interested) {
      E.setStage(ctx, npc, 'dating', `💘 You and ${npc.name} are now dating!`);
    }
    if (tier === 'great') { state.flags.kissMoment = npc.id; ctx.sys(`✨ The moment feels right... (a kiss would probably land now)`); }
    state.companion = npc.id;
    E.gainXp(ctx, tier === 'great' ? 25 : 12);
    if (state.goal.type === 'story') E.storyProgress(ctx, tier === 'bad' ? 2 : 8);
    E.advanceTime(ctx, 1);
  };

  /* =========================================================
   * Combat
   * ========================================================= */
  E.startCombat = function (ctx, enemy) {
    const state = ctx.state;
    if (state.settings.mode === 'dating' || state.settings.mode === 'relationship') { ctx.say('Trouble brews for a moment, but it passes.'); return; }
    state.enc = { type: 'combat', enemy, round: 1, defending: 0 };
    ctx.say(`⚔️ ${enemy.boss ? 'BOSS: ' : ''}${enemy.name}`, 'title');
    E.tx(ctx, T.COMBAT.start, null, { enemy_a: U.cap(U.aOrAn(enemy.name)), Enemy_a: U.cap(U.aOrAn(enemy.name)) });
    if (enemy.boss) ctx.say(`${enemy.name} regards you with contempt. "${U.pick(['So. The fool who\'s been meddling in my affairs.', 'You came all this way just to die?', 'I\'ve been expecting you.'])}"`);
    ctx.sys(`${enemy.name}: HP ${enemy.hp} · AC ${enemy.ac}`);
  };

  E.handleEncounter = function (ctx, intent) {
    const enc = ctx.state.enc;
    if (enc.type === 'combat') return E.combatTurn(ctx, intent);
    if (enc.type === 'date') return E.handleDate(ctx, intent);
    if (enc.type === 'event') return E.handleEvent(ctx, intent);
    ctx.state.enc = null;
    E.dispatch(ctx, intent);
  };

  E.weapon = function (state) {
    const w = state.player.equipped.weapon;
    return w ? { name: w.name, bonus: w.value || 0, dmg: w.dmg || '1d6' } : { name: 'fists', bonus: 0, dmg: '1d4' };
  };

  E.combatTurn = function (ctx, intent) {
    const state = ctx.state, enc = state.enc, en = enc.enemy, p = state.player;
    let enemyActs = true;
    let type = intent.type;
    if (type === 'freeform' || type === 'say' || type === 'trivial') {
      const stat = intent.stat || P.guessStat(intent.raw || '');
      if (stat && ['cha', 'allure'].includes(stat)) type = 'talkdown';
      else if (/\b(hide|dodge|duck|block)\b/i.test(intent.raw || '')) type = 'defend';
      else type = 'improvise';
    }
    switch (type) {
      case 'attack': case 'improvise': {
        const w = E.weapon(state);
        const improvStat = type === 'improvise' ? (intent.stat || P.guessStat(intent.raw || '') || 'str') : null;
        const stat = improvStat || (E.statVal(state, 'agi') > E.statVal(state, 'str') ? 'agi' : 'str');
        const mod = U.mod(E.statVal(state, stat));
        const exposed = en.exposed ? 2 : 0;
        const r = E.check(ctx, stat, en.ac - E.diff(state).dc, { bonus: w.bonus + exposed, label: `${type === 'improvise' ? 'Improvised attack' : 'Attack'} (${D.STAT_NAMES[stat]})` });
        if (type === 'improvise') ctx.say(`You ${U.toSecondPerson(intent.raw || 'attack')}!`);
        if (r.success) {
          let dmg = U.roll(w.dmg) + Math.max(0, mod) + Math.floor(p.level / 2);
          if (r.crit) dmg += U.roll(w.dmg) + 2;
          dmg = Math.max(1, dmg);
          en.hp -= dmg;
          E.tx(ctx, r.crit ? T.COMBAT.crit : T.COMBAT.hit, null, { enemy: en.name, dmg });
        } else E.tx(ctx, T.COMBAT.miss, null, { enemy: en.name });
        break;
      }
      case 'ability': {
        const ab = intent.ability || p.abilities[0];
        if (!ab) { ctx.sys('You have no special abilities.'); enemyActs = false; break; }
        const cost = 6 + ab.rank * 2;
        if (!E.spend(ctx, cost)) { enemyActs = false; break; }
        const mod = U.mod(E.statVal(state, ab.stat));
        ctx.say(`✨ You use ${ab.name}!`);
        if (ab.kind === 'attack') {
          const r = E.check(ctx, ab.stat, en.ac - E.diff(state).dc, { bonus: ab.rank + (en.exposed ? 2 : 0), label: `${ab.name} (${D.STAT_NAMES[ab.stat]})` });
          if (r.success) {
            let dmg = U.dice(ab.rank + 1, 6) + Math.max(0, mod) + Math.floor(p.level / 2);
            if (r.crit) dmg = Math.round(dmg * 1.6);
            en.hp -= dmg;
            E.tx(ctx, r.crit ? T.COMBAT.crit : T.COMBAT.hit, null, { enemy: en.name, dmg });
          } else E.tx(ctx, T.COMBAT.miss, null, { enemy: en.name });
        } else if (ab.kind === 'heal') {
          E.heal(ctx, U.dice(ab.rank + 1, 8) + Math.max(0, mod));
        } else if (ab.kind === 'control') {
          const r = E.check(ctx, ab.stat, en.tier * 2 - 2 + (en.boss ? 4 : 0), { bonus: ab.rank, label: `${ab.name} (${D.STAT_NAMES[ab.stat]})` });
          if (r.success) { en.stunned = r.crit ? 2 : 1; ctx.good(`${en.name} is frozen in place!`); } else ctx.say(`${en.name} shrugs it off.`);
        } else if (ab.kind === 'defense') {
          enc.defending = 2; p.buffs.push({ stat: 'ac', value: 2 + ab.rank, slots: 2 });
          ctx.good('A barrier surrounds you. (+AC)');
        } else if (ab.kind === 'insight') {
          en.exposed = 1; ctx.good(`You see ${en.name}'s weakness. (+2 to hit for the rest of the fight)`);
        } else if (ab.kind === 'stealth' || ab.kind === 'mobility') {
          const r = E.check(ctx, ab.stat, -2, { bonus: ab.rank * 2, label: ab.name });
          if (r.success) { ctx.good('You vanish from the fight!'); E.endCombat(ctx, 'fled'); return; }
          ctx.say('You can\'t quite shake them.');
        } else if (ab.kind === 'charm') {
          return E.combatTurn(ctx, Object.assign({}, intent, { type: 'talkdown', charmBonus: ab.rank * 2 }));
        } else {
          const r = E.check(ctx, ab.stat, en.ac - E.diff(state).dc - 2, { bonus: ab.rank, label: ab.name });
          if (r.success) { const dmg = U.dice(ab.rank, 6) + Math.max(0, mod); en.hp -= dmg; E.tx(ctx, T.COMBAT.hit, null, { enemy: en.name, dmg }); }
          else ctx.say('It doesn\'t have the effect you hoped.');
        }
        break;
      }
      case 'defend':
        enc.defending = 1;
        E.tx(ctx, T.COMBAT.defend, null);
        E.addEnergy(ctx, 5, true);
        break;
      case 'flee': {
        if (en.boss) { ctx.sys('There\'s no running from this fight!'); enemyActs = false; break; }
        const mob = p.abilities.find((a) => a.kind === 'mobility' || a.kind === 'stealth');
        const r = E.check(ctx, 'agi', en.tier * 2 - 2, { bonus: mob ? mob.rank : 0, label: 'Agility (escape)' });
        if (r.success) { E.tx(ctx, T.COMBAT.flee, null, { enemy: en.name }); E.endCombat(ctx, 'fled'); return; }
        E.tx(ctx, T.COMBAT.fleeFail, null, { enemy: en.name });
        break;
      }
      case 'talkdown': {
        const stat = E.statVal(state, 'cha') >= E.statVal(state, 'allure') ? 'cha' : 'allure';
        const r = E.check(ctx, stat, en.tier * 2 + (en.boss ? 10 : 0), { bonus: intent.charmBonus || 0, label: `${D.STAT_NAMES[stat]} (talk down)` });
        if (r.success) { E.tx(ctx, T.COMBAT.talkWin, null, { enemy: en.name }); E.gainXp(ctx, Math.round(en.xp * 0.6)); E.endCombat(ctx, 'talked'); return; }
        E.tx(ctx, T.COMBAT.talkFail, null, { enemy: en.name });
        break;
      }
      case 'use': {
        if (!intent.item) { ctx.sys('Use what?'); enemyActs = false; break; }
        E.actions.use(ctx, intent);
        break;
      }
      default:
        ctx.sys('You\'re in a fight! Attack, use an ability, defend, use an item, talk them down, or flee.');
        enemyActs = false;
    }
    if (en.hp <= 0) { E.endCombat(ctx, 'won'); return; }
    if (enemyActs) E.enemyTurn(ctx);
    if (state.enc) {
      enc.round++;
      ctx.sys(`${en.name}: ${Math.max(0, en.hp)}/${en.maxHp} HP · You: ${Math.round(p.hp)}/${p.maxHp} HP`);
    }
  };

  E.enemyTurn = function (ctx) {
    const state = ctx.state, enc = state.enc, en = enc.enemy, p = state.player;
    if (en.stunned > 0) { en.stunned--; ctx.say(`${en.name} is stunned and can't act!`); enc.defending = Math.max(0, enc.defending - 1); return; }
    const ac = E.ac(state) + (enc.defending ? 4 : 0);
    const roll = U.d(20);
    const total = roll + en.atk;
    if (roll !== 1 && (roll === 20 || total >= ac)) {
      let dmg = U.roll(en.dmg) * (roll === 20 ? 2 : 1);
      dmg = Math.max(1, Math.round(dmg * E.diff(state).dmgTaken * (enc.defending ? 0.5 : 1)));
      p.hp -= dmg;
      E.tx(ctx, T.COMBAT.enemyHit, null, { enemy: en.name, dmg });
    } else E.tx(ctx, T.COMBAT.enemyMiss, null, { enemy: en.name });
    enc.defending = Math.max(0, enc.defending - 1);
    if (p.hp <= 0) E.endCombat(ctx, 'lost');
  };

  E.endCombat = function (ctx, result) {
    const state = ctx.state, enc = state.enc, en = enc.enemy, p = state.player;
    state.enc = null;
    if (result === 'won') {
      E.tx(ctx, T.COMBAT.win, null, { enemy: en.name });
      state.stats.wins++;
      E.gainXp(ctx, en.xp);
      E.addMoney(ctx, en.money);
      if (U.chance(en.boss ? 1 : 0.3)) { const loot = E.randomLoot(state, ['heal', 'weapon', 'armor', 'trinket', 'gift']); if (loot) E.addItem(ctx, loot); }
      const q = state.quests.find((x) => !x.done && x.type === 'hunt' && x.place === state.loc);
      if (q) E.questProgress(ctx, q, 1);
      if (en.boss) {
        state.flags.villainDefeated = true;
        E.addRep(ctx, 40);
        ctx.good(`🏆 You have defeated ${state.world.villain}! ${state.world.location} is free.`);
      } else if (state.goal.type === 'villain') E.villainProgress(ctx, 8);
      if (state.goal.type === 'story') E.storyProgress(ctx, en.boss ? 40 : 4);
      E.addRep(ctx, en.boss ? 0 : 1);
      if (en.npcId) { const n = E.npc(state, en.npcId); if (n) { n.loc = U.pick(n.haunts) || n.loc; ctx.say(`${n.name} staggers off, nursing [their] wounds and [their] grudge.`.replace(/\[their\]/g, U.pronounSet(n.pronouns).their)); } }
    } else if (result === 'lost') {
      E.tx(ctx, T.COMBAT.lose, null);
      state.stats.losses++;
      const lossPct = { easy: 0.1, medium: 0.25, hard: 0.4 }[state.settings.difficulty] || 0.25;
      const clinic = state.places.find((x) => x.type === 'clinic' || x.tags.includes('heal'));
      state.loc = clinic && clinic.type === 'clinic' ? clinic.key : 'home';
      state.companion = null; state.focus = null;
      E.recalc(state);
      p.hp = Math.round(p.maxHp * 0.5);
      p.energy = Math.round(p.maxEnergy * 0.5);
      ctx.bad(U.expand(T.GAMEOVER[0], { place: E.place(state).name }));
      E.addMoney(ctx, -Math.round(p.money * lossPct));
      const slots = 4 - state.time.slot;
      E.advanceTime(ctx, slots, true);
      state.flags.slept = true;
      ctx.say(`🕒 ${E.timeLabel(state)}`, 'time');
    } else if (result === 'fled') {
      const safe = state.places.find((x) => !x.tags.includes('danger') && x.key !== state.loc && !x.hidden && x.tags.includes('social')) || E.place(state, 'home');
      if (E.place(state).tags.includes('danger')) { state.loc = safe.key; ctx.say(`You catch your breath at ${safe.name}.`); }
    }
    p.buffs = p.buffs.filter((b) => b.stat !== 'ac');
  };

  /* =========================================================
   * Quests & goals
   * ========================================================= */
  E.questProgress = function (ctx, q, n, text) {
    const state = ctx.state;
    q.have = Math.min(q.need, q.have + n);
    if (text) ctx.say(text);
    ctx.sys(`📜 ${q.title}: ${q.have}/${q.need}`);
    if (q.have >= q.need && !q.done) {
      q.done = true;
      ctx.good(`✅ Quest complete: ${q.title}!`);
      E.addMoney(ctx, q.reward.money);
      E.gainXp(ctx, q.reward.xp);
      E.addRep(ctx, 5);
      const giver = q.giver ? E.npc(state, q.giver) : null;
      if (giver) { ctx.say(`Word reaches ${giver.name}, who is overjoyed.`); E.rel(ctx, giver, { aff: 10, trust: 10 }); }
      if (state.goal.type === 'villain') E.villainProgress(ctx, 30);
      if (state.goal.type === 'story') E.storyProgress(ctx, 15);
    }
  };

  E.villainProgress = function (ctx, n) {
    const state = ctx.state;
    state.goal.progress = Math.min(100, (state.goal.progress || 0) + n);
    if (!state.world.lairUnlocked && (state.goal.progress >= 75 || state.player.level >= 6)) {
      state.world.lairUnlocked = true;
      const lair = state.places.find((p) => p.tags.includes('lair'));
      if (lair) { lair.hidden = false; ctx.good(`🗺️ You've uncovered where ${state.world.villain} hides: ${lair.name}. Prepare yourself before you go.`); }
    }
  };

  E.storyProgress = function (ctx, n) {
    const state = ctx.state;
    if (!n || state.goal.done) return;
    const before = state.goal.progress || 0;
    state.goal.progress = Math.min(100, before + n);
    if (Math.floor(state.goal.progress / 25) > Math.floor(before / 25) && state.goal.progress < 100) ctx.sys(`🎯 Progress toward "${state.goal.text}": ${state.goal.progress}%`);
  };

  /* =========================================================
   * Events
   * ========================================================= */
  E.eventNpc = function (state, kind) {
    const here = E.npcsHere(state);
    switch (kind) {
      case 'new': return W.makeNpc(state, { place: state.loc });
      case 'new_romance': return W.makeNpc(state, { romance: true, place: state.loc });
      case 'known': return U.pick(here.filter((n) => n.met && !n.hostile)) || U.pick(here) || null;
      case 'known_close': return U.pick(state.npcs.filter((n) => SI(n.stage) >= SI('close')));
      case 'partner': return U.pick(E.partners(state));
      case 'crush': return U.pick(here.filter((n) => SI(n.stage) >= SI('crush'))) || null;
      default: return null;
    }
  };

  E.eligibleEvents = function (state, where) {
    const pl = E.place(state);
    const mode = state.settings.mode;
    return EV.LIST.filter((ev) => {
      if (!ev.weight) return false;
      if (!(ev.modes.includes('all') || ev.modes.includes(mode))) return false;
      if (where && ev.where !== where && ev.where !== 'any') return false;
      if (!where) {
        if (ev.where === 'social' && !(pl.tags.includes('social') || pl.tags.includes('date') || pl.tags.includes('shop'))) return false;
        if (ev.where === 'danger' && !pl.tags.includes('danger')) return false;
        if (ev.where === 'date' && !pl.tags.includes('date')) return false;
        if (ev.where === 'work' && !pl.tags.includes('work')) return false;
      }
      if (ev.npc === 'partner' && !E.partners(state).length) return false;
      if (ev.npc === 'known_close' && !state.npcs.some((n) => SI(n.stage) >= SI('close'))) return false;
      if (ev.npc === 'crush' && !E.npcsHere(state).some((n) => SI(n.stage) >= SI('crush'))) return false;
      if (ev.npc === 'known' && !E.npcsHere(state).length) return false;
      if ((ev.npc === 'new' || ev.npc === 'new_romance') && state.npcs.length >= 45) return false;
      if (ev.cond && !ev.cond(state, null)) return false;
      return true;
    });
  };

  E.maybeEvent = function (ctx, chance, where) {
    const state = ctx.state;
    if (state.enc || !U.chance(chance)) return false;
    const list = E.eligibleEvents(state, where);
    if (!list.length) return false;
    const ev = U.weighted(list.map((e) => [e, e.weight]));
    return E.startEvent(ctx, ev);
  };

  E.startEvent = function (ctx, ev, forcedNpc, extraVars) {
    const state = ctx.state;
    if (!ev) return false;
    const npc = forcedNpc || (ev.npc ? E.eventNpc(state, ev.npc) : null);
    if (ev.npc && !npc) return false;
    if (ev.cond && !ev.cond(state, npc)) return false;
    const g = E.genre(state);
    const vars = Object.assign({}, extraVars || {});
    const enemyName = W.makeEnemy(state).name;
    vars.enemy_a = U.aOrAn(enemyName);
    const moneyAmt = Math.max(1, Math.round(g.startMoney * U.int(10, 30) / 100));
    vars.money = E.money(state, moneyAmt);
    const qplace = state.places.filter((p) => p.tags.includes('danger') && !p.tags.includes('lair'));
    vars.qplace = (U.pick(qplace) || E.place(state)).name;
    const dp = U.pick(state.places.filter((p) => p.tags.includes('romantic') || p.tags.includes('date')));
    vars.date_place = dp ? dp.name : E.place(state).name;
    const v = E.vars(state, npc, vars);
    state.enc = {
      type: 'event', id: ev.id, npcId: npc ? npc.id : null,
      vars, enemyName, moneyAmt, datePlace: dp ? dp.key : null,
      options: ev.options.map((o) => ({ label: U.expand(o.label, v), stat: o.stat, dc: o.dc || 0, ok: o.ok, bad: o.bad || o.ok })),
    };
    ctx.say('❗ ' + U.expand(ev.text, v), 'event');
    return true;
  };

  E.handleEvent = function (ctx, intent) {
    const state = ctx.state, enc = state.enc;
    const npc = enc.npcId ? E.npc(state, enc.npcId) : null;
    let opt;
    if (intent.type === 'evopt') opt = enc.options[intent.idx];
    else if (intent.type === 'travel' || intent.type === 'goodbye') {
      opt = enc.options.find((o) => !o.stat && /walk|ignore|leave|decline|walk away/i.test(o.label)) || enc.options[enc.options.length - 1];
    } else {
      // Match typed text to an option, else improvise using the most fitting option's outcomes
      const words = U.wordsIn(intent.raw || '');
      let best = null, bestScore = 0;
      for (const o of enc.options) {
        const score = U.wordsIn(o.label).filter((w) => w.length > 3 && words.includes(w)).length;
        if (score > bestScore) { best = o; bestScore = score; }
      }
      if (best) opt = best;
      else {
        const stat = intent.stat || P.guessStat(intent.raw || '') || (enc.options.find((o) => o.stat) || {}).stat || 'cha';
        const base = enc.options.find((o) => o.stat === stat) || enc.options.find((o) => o.stat) || enc.options[0];
        opt = Object.assign({}, base, { stat: base.stat ? stat : null, improvised: true });
        ctx.say(`You decide to ${U.toSecondPerson(intent.raw || 'act')}.`);
      }
    }
    if (!opt) opt = enc.options[0];
    let res = opt.ok;
    if (opt.stat) {
      const r = E.check(ctx, opt.stat, opt.dc || 0, { label: D.STAT_NAMES[opt.stat] });
      res = r.success ? opt.ok : opt.bad;
    }
    state.enc = null;
    const v = E.vars(state, npc, enc.vars);
    if (res.text) ctx.say(U.expand(res.text, v));
    E.applyFx(ctx, res.fx || {}, npc, enc);
  };

  E.applyFx = function (ctx, fx, npc, enc) {
    const state = ctx.state, g = E.genre(state);
    if (fx.meet && npc) { const wasMet = npc.met; E.meet(ctx, npc, true); if (!wasMet) ctx.say(`${npc.name} is ${U.aOrAn(npc.occupation)} — ${npc.look}, with ${npc.feature}.`); }
    if (npc && (fx.aff || fx.attr || fx.trust)) E.rel(ctx, npc, { aff: fx.aff, attr: fx.attr, trust: fx.trust });
    if (fx.money) {
      const base = enc && enc.moneyAmt && Math.abs(fx.money) <= 1.01 ? enc.moneyAmt : g.startMoney;
      E.addMoney(ctx, Math.round(base * fx.money * (Math.abs(fx.money) <= 1.01 && enc && enc.moneyAmt ? 1 : 1)));
    }
    if (fx.hp) E.heal(ctx, fx.hp);
    if (fx.energy) E.addEnergy(ctx, fx.energy);
    if (fx.xp) E.gainXp(ctx, fx.xp);
    if (fx.rep) E.addRep(ctx, fx.rep);
    if (fx.item) { const it = fx.item === 'random' ? E.randomLoot(state) : W.shopItems(state).find((i) => i.name === fx.item); if (it) E.addItem(ctx, it); }
    if (fx.train) { state.player.trainXp[fx.train] = (state.player.trainXp[fx.train] || 0) + 12; ctx.sys(`📈 ${D.STAT_NAMES[fx.train]} training +12`); }
    if (fx.flag) { if (npc && fx.flag === 'metParents') npc.flags.metParents = true; else state.flags[fx.flag] = true; }
    if (fx.companion && npc) { npc.loc = state.loc; state.companion = npc.id; state.focus = npc.id; }
    if (fx.travel === 'date_place' && enc && enc.datePlace) { state.loc = enc.datePlace; if (npc) { npc.loc = enc.datePlace; state.focus = npc.id; } ctx.say(`📍 ${E.place(state).name}`, 'place'); }
    if (fx.quest) { const q = EV.makeQuest(state, npc, typeof fx.quest === 'number' ? fx.quest : 1); ctx.good(`📜 New quest: ${q.title} — ${q.desc} Reward: ${E.money(state, q.reward.money)}.`); }
    if (fx.time) E.advanceTime(ctx, fx.time);
    if (fx.combat) E.startCombat(ctx, W.makeEnemy(state, { name: enc && enc.enemyName }));
  };

  /* =========================================================
   * Post-turn bookkeeping
   * ========================================================= */
  E.postTurn = function (ctx, intent) {
    const state = ctx.state;
    // Jealousy and other deferred consequences
    if (!state.enc && state.pending.length && U.chance(0.35)) {
      const pd = state.pending.shift();
      if (pd.kind === 'jealous') {
        const pt = E.npc(state, pd.npcId), other = E.npc(state, pd.otherId);
        if (pt && other && SI(pt.stage) >= SI('dating')) {
          pt.loc = state.loc;
          E.startEvent(ctx, EV.LIST.find((e) => e.id === 'jealous_partner'), pt, { other: other.name });
        }
      }
    }
    // Ambient chance of a random event after ordinary actions
    if (!state.enc && intent && ['look', 'talk', 'mingle', 'rest', 'trivial', 'freeform'].includes(intent.type)) E.maybeEvent(ctx, 0.06);
    // Goal
    const gs = EV.goalStatus(state);
    if (gs.done && !state.goal.done) state.goal.done = true;
    if (state.goal.done && !state.goal.celebrated) {
      state.goal.celebrated = true;
      ctx.say('🏆 GOAL COMPLETE!', 'title');
      ctx.good(`You achieved your goal: "${state.goal.text}" on day ${state.time.day}. Your story can continue as long as you like — or start a new one from the menu.`);
      E.gainXp(ctx, 150);
    }
    if (state.player.hp <= 0 && !state.enc) { E.recalc(state); state.player.hp = 1; }
  };

  /* =========================================================
   * Suggested choices
   * ========================================================= */
  E.choices = function (state) {
    const out = [];
    const add = (label, intent) => out.push({ label, intent: Object.assign({ label }, intent) });
    const enc = state.enc;
    if (enc && enc.type === 'combat') {
      add('⚔️ Attack', { type: 'attack' });
      for (const ab of state.player.abilities.slice(0, 4)) add(`✨ ${ab.name}`, { type: 'ability', abilityId: ab.id });
      add('🛡️ Defend', { type: 'defend' });
      const heal = state.player.inventory.find((i) => i.kind === 'heal');
      if (heal) add(`🧪 Use ${heal.name}`, { type: 'use', itemName: heal.name });
      add('🗣️ Talk them down', { type: 'talkdown' });
      if (!enc.enemy.boss) add('🏃 Flee', { type: 'flee' });
      return out;
    }
    if (enc && enc.type === 'date') {
      (enc.options || []).forEach((o, i) => add(`${o.label} (${D.STAT_NAMES[o.stat]})`, { type: 'dateopt', idx: i }));
      const npc = E.npc(state, enc.npcId);
      if (npc) { add(`😘 Flirt with ${npc.name}`, { type: 'flirt', npcId: npc.id }); if (SI(npc.stage) >= SI('crush') || state.flags.kissMoment === npc.id) add(`💋 Kiss ${npc.name}`, { type: 'kiss', npcId: npc.id }); }
      add('🚪 End the date', { type: 'enddate' });
      return out;
    }
    if (enc && enc.type === 'event') {
      enc.options.forEach((o, i) => add(o.label + (o.stat ? ` (${D.STAT_NAMES[o.stat]})` : ''), { type: 'evopt', idx: i }));
      return out;
    }
    const pl = E.place(state);
    const focus = E.focusNpc(state) || E.companion(state);
    const here = E.npcsHere(state);
    if (focus) {
      const n = focus;
      const si = SI(n.stage);
      const known = n.known.likes.filter((l) => D.TOPICS[l]);
      if (!n.met) add(`👋 Introduce yourself to the ${n.occupation}`, { type: 'talk', npcId: n.id });
      else {
        add(`💬 Chat with ${n.name}`, { type: 'talk', npcId: n.id });
        if (known.length) { const t = U.pick(known); add(`🎵 Talk about ${D.TOPICS[t].label}`, { type: 'talk', npcId: n.id, topic: t }); }
        else add(`❓ Ask ${n.name} about [themself]`.replace('[themself]', U.pronounSet(n.pronouns).themself), { type: 'askabout', npcId: n.id });
        if (n.romanceable && n.interested !== false && !n.known.notInterested && n.role !== 'family') {
          add(`😘 Flirt`, { type: 'flirt', npcId: n.id });
          if (si < SI('dating') && (n.aff >= 8 || n.attr >= 15)) add(`🌹 Ask ${n.name} on a date`, { type: 'askout', npcId: n.id });
          if (si >= SI('dating')) add(`🌹 Go on a date`, { type: 'askout', npcId: n.id });
          if (si >= SI('crush')) add(`💋 Kiss`, { type: 'kiss', npcId: n.id });
          if (si === SI('dating') && n.flags.dates >= 2) add(`💞 Ask to make it official`, { type: 'confess', npcId: n.id });
          if (si === SI('partner') && state.player.inventory.some((i) => i.kind === 'ring')) add(`💍 Propose`, { type: 'propose', npcId: n.id });
          if (n.stage === 'engaged') add(`💒 Have the wedding`, { type: 'wedding', npcId: n.id });
          if (si >= SI('dating') && pl.tags.includes('private')) add(state.settings.nsfw ? '🔥 Get intimate' : '🛋️ Spend the night together', { type: 'intimate', npcId: n.id });
          if (si >= SI('dating') && !pl.tags.includes('private') && state.companion !== n.id) add(`🏠 Invite ${n.name} back to your place`, { type: 'invite', npcId: n.id, placeKey: 'home', raw: 'home' });
        } else add('🙂 Compliment', { type: 'compliment', npcId: n.id });
        const gift = state.player.inventory.find((i) => i.kind === 'gift');
        if (gift) add(`🎁 Give ${gift.name}`, { type: 'gift', npcId: n.id, itemName: gift.name });
        if (state.companion !== n.id && (n.aff >= 20 || si >= SI('friend'))) add(`🚶 Invite ${n.name} along`, { type: 'invite', npcId: n.id });
        add(`👋 Say goodbye`, { type: 'goodbye', npcId: n.id });
      }
    } else {
      for (const n of here.filter((x) => x.met).slice(0, 3)) add(`💬 Talk to ${n.name}`, { type: 'talk', npcId: n.id });
      const strangers = here.filter((x) => !x.met);
      if (strangers.length) add(`👋 Introduce yourself to the ${strangers[0].occupation}`, { type: 'talk', npcId: strangers[0].id });
      else if (pl.tags.includes('social') || pl.tags.includes('date')) add('🫂 Meet someone new', { type: 'mingle' });
    }
    if (!focus || out.length < 6) {
      if (pl.tags.includes('danger')) add('🗡️ Explore (danger!)', { type: 'explore' });
      else add('🔎 Explore', { type: 'explore' });
      const tr = pl.tags.filter((t) => t.startsWith('train-')).map((t) => t.slice(6));
      if (tr.length) add(`🏋️ Train ${D.STAT_NAMES[tr[0]]}`, { type: 'train', stat: tr[0] });
      if (pl.tags.includes('work')) add('💼 Work a shift', { type: 'work' });
      if (pl.tags.includes('shop')) add('🛍️ Shop', { type: 'shop' });
      if (pl.tags.includes('home')) add(state.time.slot >= 2 || state.player.energy < state.player.maxEnergy * 0.4 ? '😴 Sleep' : '🛋️ Rest', { type: state.time.slot >= 2 || state.player.energy < state.player.maxEnergy * 0.4 ? 'sleep' : 'rest' });
      const active = state.quests.find((q) => !q.done && q.place !== state.loc);
      if (active) { const qp = E.place(state, active.place); add(`📜 Go to ${qp.name} (quest)`, { type: 'travel', placeKey: qp.key }); }
      if (state.world.lairUnlocked && !state.flags.villainDefeated && state.loc !== 'lair') { const lair = state.places.find((p) => p.tags.includes('lair')); if (lair) add(`☠️ Confront the villain at ${lair.name}`, { type: 'travel', placeKey: lair.key }); }
      if (state.loc !== 'home') add('🏠 Go home', { type: 'travel', placeKey: 'home' });
      else {
        const social = state.places.filter((p) => p.tags.includes('date') && !p.hidden);
        const dest = U.pick(social);
        if (dest) add(`🚶 Go to ${dest.name}`, { type: 'travel', placeKey: dest.key });
      }
    }
    return out.slice(0, 10);
  };

  /* =========================================================
   * Character panel helpers
   * ========================================================= */
  E.spendPoint = function (state, stat) {
    const p = state.player;
    if (p.statPoints <= 0 || p.stats[stat] >= E.cap(state)) return false;
    p.statPoints--;
    p.stats[stat]++;
    E.recalc(state);
    return true;
  };

  NS.E = E;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
