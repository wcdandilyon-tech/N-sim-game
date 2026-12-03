/* N-Sim — Online mode: Claude acts as narrator / game master.
 * The offline engine still owns every mechanic (dice, stats, relationships, money),
 * so online and offline play by the same rules. Claude writes richer prose, adjudicates
 * free-form actions the parser can't classify, and can introduce new people & places.
 * If anything fails (no network, bad key, refusal), the turn falls back to offline. */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D, E = NS.E, W = NS.W, P = NS.P;
  const O = {};
  const KEY = 'nsim_online_v1';

  O.MODELS = [
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best writing)' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (faster, cheaper)' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (fastest, cheapest)' },
  ];
  O.SDK_URL = 'https://esm.sh/@anthropic-ai/sdk';

  O.config = function () {
    try { return Object.assign({ apiKey: '', model: 'claude-opus-5-5', effort: 'low' }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { apiKey: '', model: 'claude-opus-5-5', effort: 'low' }; }
  };
  O.saveConfig = function (cfg) { localStorage.setItem(KEY, JSON.stringify(Object.assign(O.config(), cfg))); };
  O.hasKey = () => !!O.config().apiKey;
  O.isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  O.available = () => O.hasKey() && O.isOnline();

  let Anthropic = null;
  O.loadSDK = async function () {
    if (Anthropic) return Anthropic;
    const mod = await import(O.SDK_URL);
    Anthropic = mod.default || mod.Anthropic;
    return Anthropic;
  };
  O.client = async function () {
    const Sdk = await O.loadSDK();
    return new Sdk({ apiKey: O.config().apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90000 });
  };

  /* ---------- Structured output schema ---------- */
  const STAT_ENUM = D.STATS.concat(['none']);
  const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
  O.SCHEMA = obj({
    narration: { type: 'string', description: 'Second-person, present-tense story prose for this turn.' },
    check: obj({
      stat: { type: 'string', enum: STAT_ENUM },
      dc: { type: 'integer' },
      success: { type: 'boolean' },
    }),
    effects: obj({
      hp: { type: 'integer' }, energy: { type: 'integer' }, money: { type: 'integer' }, xp: { type: 'integer' }, rep: { type: 'integer' },
      relationships: { type: 'array', items: obj({ name: { type: 'string' }, affection: { type: 'integer' }, attraction: { type: 'integer' }, trust: { type: 'integer' } }) },
      new_characters: { type: 'array', items: obj({ name: { type: 'string' }, gender: { type: 'string', enum: ['female', 'male', 'nonbinary'] }, age: { type: 'integer' }, occupation: { type: 'string' }, appearance: { type: 'string' }, romanceable: { type: 'boolean' } }) },
      items_gained: { type: 'array', items: { type: 'string' } },
      items_lost: { type: 'array', items: { type: 'string' } },
      move_to: { type: 'string' },
      new_place_description: { type: 'string' },
      focus: { type: 'string' },
      time_passes: { type: 'boolean' },
      goal_progress: { type: 'integer' },
      combat_enemy: { type: 'string' },
      combat_tier: { type: 'integer' },
    }),
    choices: { type: 'array', items: { type: 'string' } },
  });

  O.systemPrompt = function () {
    return [
      'You are the narrator and game master of N-Sim, an interactive text simulation that can be a romance/dating sim, a relationship/life sim, a D&D-style adventure, or a freeform sandbox, set anywhere the player chooses.',
      'A deterministic game engine tracks the rules: stats, dice, money, HP, energy, relationship meters, time, quests. You turn its results into vivid, specific prose and adjudicate actions the engine could not classify. Always reply with the JSON object the schema describes.',
      '',
      'Writing:',
      '- Second person, present tense ("You lean in..."). 60–170 words. Concrete sensory detail, natural dialogue in quotes, characters with distinct voices that match their traits.',
      '- Honor the setting, genre, and the player\'s scenario. Keep continuity with RECENT STORY and the named characters and places you are given. Use the given names; do not rename people.',
      '- Never decide the player\'s feelings or speak for them beyond the action they described. End on a beat that invites the next move.',
      '- If the engine result contains an event prompt (lines starting with ❗) or a date moment, describe that situation; the player will choose a response next turn.',
      '',
      'Rules you must keep:',
      '- When ENGINE RESULT is present, it already happened and its numbers are already applied. Narrate consistently with every success or failure in it. Set check.stat to "none", and keep effects to small flavor (usually all zeros/empty).',
      '- When ENGINE RESULT is absent, you adjudicate. If the action is trivial or impossible to fail, set check.stat "none". Otherwise pick the most fitting stat, set a DC (BASE DC is given; easy tasks about BASE-4, hard ones BASE+4, near-impossible BASE+8), look up the player\'s total for that stat in PRE-ROLLED TOTALS, and set success = total >= dc. Narrate the outcome accordingly.',
      '- Effects are deltas for this turn only and must be proportional: relationship changes usually -8..+8 (max ±15 for big moments); money small unless the story clearly justifies more; hp negative only for injuries. Use names exactly as given for relationships.',
      '- new_characters: only when your narration introduces a new named person. Everyone is 21 or older. Set romanceable true only if they could plausibly be a love interest for the player given the player\'s stated interests.',
      '- move_to: a place name when the action moves the player (existing names preferred; a new name creates a new place — then give new_place_description). Otherwise empty string. focus: name of the character the player is now engaging with, or empty string.',
      '- combat_enemy: only in Adventure or Sandbox mode, when a fight genuinely starts; otherwise empty string, and combat_tier 0. Tier 1 weak … 4 deadly.',
      '- goal_progress: 0–10, only when the action meaningfully advances the player\'s goal.',
      '- choices: 3–5 short, distinct, situation-specific next actions the player might take (under 9 words each), written as commands like "Ask Mei what she\'s really afraid of".',
      '',
      'Content:',
      '- Every character is an adult. Never sexualize anyone under 18 or anyone described as childlike; if asked, steer away firmly.',
      '- Romance always involves enthusiastic consent from characters, who have their own boundaries; a "no" is respected.',
      '- MATURE MODE OFF: keep it PG-13. Romance can be warm and flirtatious; intimacy fades to black.',
      '- MATURE MODE ON (player confirmed 18+): mature themes, strong language, sensuality and steamy romantic scenes are allowed; keep it tasteful and non-graphic, using suggestive language and a fade-out rather than explicit description.',
      '- Violence may be described in a way suited to the genre and mode.',
    ].join('\n');
  };

  /* ---------- State summary ---------- */
  O.describeNpc = function (state, n, full) {
    const tr = n.traits.map((t) => (D.TRAITS[t] ? D.TRAITS[t].label : t)).join(', ');
    const base = `${n.name}${n.last ? ' ' + n.last : ''} (${n.age}, ${n.pronouns}, ${n.occupation}) — ${E.stageLabel(n)}; affection ${Math.round(n.aff)}, attraction ${Math.round(n.attr)}, trust ${Math.round(n.trust)}`;
    if (!full) return base + `; at ${E.place(state, n.loc).name}`;
    return base + `\n    looks: ${n.look}, ${n.feature}\n    traits: ${tr}; likes: ${n.likes.join(', ')}; dislikes: ${n.dislikes.join(', ')}` +
      `\n    ${n.romanceable && n.interested ? 'could be romantically interested in the player' : 'not romantically available to the player'}${n.role ? '; role: ' + (n.relation || n.role) : ''}${n.met ? '' : '; has NOT met the player yet'}`;
  };

  O.stateSummary = function (state) {
    const p = state.player, pl = E.place(state), g = E.genre(state);
    const here = E.npcsHere(state);
    const others = state.npcs.filter((n) => n.met && n.loc !== state.loc).slice(0, 14);
    const gs = NS.EV.goalStatus(state);
    const lines = [
      `MODE: ${D.MODES[state.settings.mode].label} · DIFFICULTY: ${E.diff(state).label} · MATURE MODE: ${state.settings.nsfw ? 'ON' : 'OFF'}`,
      `SETTING: ${state.world.location} (${g.label}). Currency: ${g.currencyName}.${state.world.scenario ? ' Scenario: ' + state.world.scenario : ''}`,
      (state.settings.mode === 'adventure' || state.settings.mode === 'sandbox') ? `VILLAIN: ${state.world.villain}${state.flags.villainDefeated ? ' (defeated)' : ''}` : '',
      `TIME: ${E.timeLabel(state)}`,
      `PLAYER: ${p.name}, ${p.age}, ${p.gender}, ${p.pronouns}${p.role ? ', ' + p.role : ''}. Interested in: ${p.interestedIn.join(', ')}.${p.appearance ? ' Appearance: ' + p.appearance : ''}`,
      `  Level ${p.level}, HP ${Math.round(p.hp)}/${p.maxHp}, energy ${Math.round(p.energy)}/${p.maxEnergy}, ${E.money(state, p.money)}, reputation ${p.rep}`,
      `  Stats: ${D.STATS.map((s) => `${D.STAT_NAMES[s]} ${E.statVal(state, s)} (${U.sign(U.mod(E.statVal(state, s)))})`).join(', ')}`,
      p.abilities.length ? `  Abilities: ${p.abilities.map((a) => `${a.name} [${a.kind}, ${D.STAT_NAMES[a.stat]}, rank ${a.rank}]`).join('; ')}` : '',
      `  Inventory: ${p.inventory.map((i) => i.name + (i.qty > 1 ? ' ×' + i.qty : '')).join(', ') || 'nothing'}`,
      `GOAL: ${state.goal.text} — ${gs.text}`,
      `CURRENT PLACE: ${pl.name} — ${pl.desc}`,
      `OTHER PLACES: ${state.places.filter((x) => x.key !== state.loc && (!x.hidden || state.world.lairUnlocked)).map((x) => x.name).join(' · ')}`,
      here.length ? 'PEOPLE HERE:\n' + here.map((n) => '  - ' + O.describeNpc(state, n, true)).join('\n') : 'PEOPLE HERE: nobody notable',
      others.length ? 'OTHER PEOPLE THE PLAYER KNOWS:\n' + others.map((n) => '  - ' + O.describeNpc(state, n, false)).join('\n') : '',
      state.focus && E.focusNpc(state) ? `PLAYER IS ENGAGING WITH: ${E.focusNpc(state).name}` : '',
    ];
    return lines.filter(Boolean).join('\n');
  };

  O.recentStory = function (state, n) {
    const keep = state.log.filter((e) => ['narr', 'you', 'event', 'place', 'good', 'bad'].includes(e.t)).slice(-(n || 14));
    return keep.map((e) => (e.t === 'you' ? `> PLAYER: ${e.s}` : e.s)).join('\n');
  };

  /* ---------- API call ---------- */
  O.call = async function (userText) {
    const cfg = O.config();
    const client = await O.client();
    const supportsFallback = !/haiku/.test(cfg.model);
    const params = {
      model: cfg.model,
      max_tokens: 16000,
      system: [{ type: 'text', text: O.systemPrompt(), cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: userText }],
      output_config: { effort: cfg.effort || 'low', format: { type: 'json_schema', schema: O.SCHEMA } },
    };
    let msg;
    try {
      msg = supportsFallback
        ? await client.beta.messages.create(Object.assign({}, params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }))
        : await client.messages.create(params);
    } catch (err) {
      // Older SDK builds or accounts without the fallback beta: retry once as a plain request.
      if (supportsFallback && Anthropic && err instanceof Anthropic.BadRequestError) msg = await client.messages.create(params);
      else throw err;
    }
    if (msg.stop_reason === 'refusal') {
      const e = new Error('The model declined this turn' + (msg.stop_details && msg.stop_details.category ? ` (${msg.stop_details.category})` : '') + '.');
      e.refusal = true;
      throw e;
    }
    if (msg.stop_reason === 'max_tokens') throw new Error('Response was cut off.');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  };

  O.describeError = function (err) {
    if (!O.isOnline()) return 'you appear to be offline';
    if (Anthropic && err instanceof Anthropic.AuthenticationError) return 'API key was rejected — check it in Settings';
    if (Anthropic && err instanceof Anthropic.PermissionDeniedError) return 'this API key lacks permission for that model';
    if (Anthropic && err instanceof Anthropic.NotFoundError) return 'model not found — pick another in Settings';
    if (Anthropic && err instanceof Anthropic.RateLimitError) return 'rate limited — wait a moment';
    if (Anthropic && err instanceof Anthropic.BadRequestError) return 'request rejected: ' + (err.message || '').slice(0, 120);
    if (Anthropic && err instanceof Anthropic.APIConnectionError) return 'could not reach the API';
    if (Anthropic && err instanceof Anthropic.APIError) return `API error ${err.status || ''}`.trim();
    if (err && err.refusal) return err.message;
    if (err instanceof SyntaxError) return 'could not read the response';
    return (err && err.message) ? err.message.slice(0, 140) : 'unknown error';
  };

  /* ---------- Applying Claude's output through the engine ---------- */
  const clampI = (v, lo, hi) => U.clamp(Math.round(Number(v) || 0), lo, hi);

  O.findNpcByName = function (state, name) {
    if (!name) return null;
    const n = String(name).trim().toLowerCase();
    return state.npcs.find((x) => x.name.toLowerCase() === n || (x.name + ' ' + x.last).toLowerCase() === n) ||
      state.npcs.find((x) => n.split(/\s+/)[0] === x.name.toLowerCase());
  };

  O.inferItem = function (state, name) {
    const nm = String(name).trim().slice(0, 40);
    const shop = W.shopItems(state).find((i) => i.name.toLowerCase() === nm.toLowerCase());
    if (shop) return shop;
    const l = nm.toLowerCase();
    if (/\b(ring)\b/.test(l) && /\b(engagement|wedding|diamond|gold|bonding)\b/.test(l)) return { name: nm, kind: 'ring', price: 100 };
    if (/\b(potion|medkit|bandage|stim|salve|first aid|elixir|tonic)\b/.test(l)) return { name: nm, kind: 'heal', price: 20, value: 30 };
    if (/\b(sword|dagger|knife|gun|pistol|rifle|axe|bow|blade|club|bat|staff|spear)\b/.test(l)) return { name: nm, kind: 'weapon', price: 40, value: 2, dmg: '1d8' };
    if (/\b(armor|armour|vest|shield|mail|helmet)\b/.test(l)) return { name: nm, kind: 'armor', price: 40, value: 2 };
    const topic = P.findTopic(l);
    if (topic || /\b(flower|rose|chocolate|gift|necklace|bracelet|book|ticket|wine|perfume|scarf|plush|letter)\b/.test(l)) {
      const tags = [topic || 'romance'];
      if (/\b(flower|rose|necklace|locket|perfume)\b/.test(l)) tags.push('romance');
      return { name: nm, kind: 'gift', price: 20, tags };
    }
    return { name: nm, kind: 'misc', price: 10 };
  };

  O.applyEffects = function (ctx, data, deferredInfo) {
    const state = ctx.state, p = state.player, g = E.genre(state);
    const fx = data.effects || {};
    const big = !!deferredInfo; // freeform turns may carry larger consequences than engine-resolved ones
    const relCap = big ? 15 : 4;
    const combatOk = state.settings.mode === 'adventure' || state.settings.mode === 'sandbox';

    // New characters first so relationships / focus can reference them
    for (const c of (fx.new_characters || []).slice(0, 2)) {
      if (!c || !c.name || O.findNpcByName(state, c.name) || state.npcs.length >= 60) continue;
      const npc = W.makeNpc(state, { name: c.name, gender: ['female', 'male', 'nonbinary'].includes(c.gender) ? c.gender : undefined, age: Math.max(21, parseInt(c.age, 10) || 25), occupation: String(c.occupation || '').slice(0, 40) || undefined, place: state.loc });
      if (c.appearance) npc.look = String(c.appearance).slice(0, 160);
      if (!c.romanceable) { npc.romanceable = false; npc.interested = false; }
      npc.met = true; npc.stage = 'acquaintance';
      ctx.sys(`👤 New contact: ${npc.name} (${npc.age}, ${npc.occupation}).`);
    }
    for (const r of (fx.relationships || []).slice(0, 4)) {
      const npc = O.findNpcByName(state, r && r.name);
      if (!npc) continue;
      if (!npc.met) { npc.met = true; npc.stage = 'acquaintance'; }
      E.rel(ctx, npc, { aff: clampI(r.affection, -relCap, relCap), attr: clampI(r.attraction, -relCap, relCap), trust: clampI(r.trust, -relCap, relCap) });
    }
    if (fx.hp) E.heal(ctx, clampI(fx.hp, -Math.ceil(p.maxHp * (big ? 0.35 : 0.1)), Math.ceil(p.maxHp * 0.3)));
    if (fx.energy) E.addEnergy(ctx, clampI(fx.energy, -30, 30));
    if (fx.money) E.addMoney(ctx, clampI(fx.money, -Math.ceil(Math.max(p.money * 0.5, g.startMoney * 0.2)), Math.ceil(g.startMoney * (big ? 0.6 : 0.15))));
    if (fx.xp) E.gainXp(ctx, clampI(fx.xp, 0, big ? 40 : 10));
    if (fx.rep) E.addRep(ctx, clampI(fx.rep, -6, 6));
    for (const name of (fx.items_gained || []).slice(0, 2)) if (name) E.addItem(ctx, O.inferItem(state, name), 1);
    for (const name of (fx.items_lost || []).slice(0, 2)) {
      const it = P.findItem(state, String(name || ''));
      if (it && E.removeItem(state, it.name)) ctx.sys(`🎒 Lost: ${it.name}`);
    }
    if (fx.move_to && String(fx.move_to).trim()) {
      const name = String(fx.move_to).trim().slice(0, 48);
      let place = state.places.find((x) => x.name.toLowerCase() === name.toLowerCase()) || P.findPlace(state, name);
      if (!place && state.places.length < 30) {
        place = { key: 'x_' + U.uid('p').slice(-6), name, type: 'custom', tags: ['social'], desc: String(fx.new_place_description || '').slice(0, 200) || 'A place you discovered.', hidden: false };
        if (/\b(bar|club|tavern|cafe|restaurant|park|beach|garden|lake|rooftop)\b/i.test(name)) place.tags.push('date');
        state.places.push(place);
        ctx.sys(`🗺️ New place discovered: ${place.name}`);
      }
      if (place && place.key !== state.loc && (!place.hidden || state.world.lairUnlocked)) {
        state.loc = place.key;
        const comp = E.companion(state);
        if (comp) comp.loc = place.key;
        ctx.say(`📍 ${place.name}`, 'place');
      }
    }
    if (fx.focus) { const f = O.findNpcByName(state, fx.focus); if (f) { f.loc = state.loc; state.focus = f.id; if (!f.met) { f.met = true; f.stage = 'acquaintance'; } } }
    if (fx.goal_progress > 0) {
      const n = clampI(fx.goal_progress, 0, 10);
      if (state.goal.type === 'villain') E.villainProgress(ctx, n);
      else E.storyProgress(ctx, n);
    }
    if (fx.time_passes) E.advanceTime(ctx, 1);
    if (fx.combat_enemy && combatOk && !state.enc) E.startCombat(ctx, W.makeEnemy(state, { name: String(fx.combat_enemy).slice(0, 40), tier: U.clamp(parseInt(fx.combat_tier, 10) || 0, 1, 4) || undefined }));
  };

  /** Pre-roll a d20 so Claude can adjudicate free-form actions with real dice. */
  O.preRoll = function (state) {
    const roll = U.d(20);
    const prof = Math.floor(state.player.level / 3);
    const totals = {};
    for (const s of D.STATS) totals[s] = roll + U.mod(E.statVal(state, s)) + prof;
    return { roll, totals };
  };

  O.buildPrompt = function (state, input, res, pre) {
    const parts = [O.stateSummary(state), '', 'RECENT STORY:', O.recentStory(state) || '(the story is just beginning)', ''];
    parts.push(`PLAYER ACTION: ${typeof input === 'string' ? input : (input.label || input.type)}`);
    if (pre) {
      parts.push('', `ENGINE RESULT: none — you adjudicate this action.`, `BASE DC: ${E.diff(state).dc}`,
        `PRE-ROLLED d20: ${pre.roll}${pre.roll === 20 ? ' (natural 20: automatic success)' : pre.roll === 1 ? ' (natural 1: automatic failure)' : ''}`,
        `PRE-ROLLED TOTALS (d20 + modifier): ${D.STATS.map((s) => `${s} ${pre.totals[s]}`).join(', ')}`);
    } else {
      const mech = res.entries.filter((e) => e.t !== 'you').map((e) => `[${e.t}] ${e.s}`).join('\n');
      parts.push('', 'ENGINE RESULT (already applied — narrate it):', mech || '(nothing notable)');
    }
    if (state.enc && state.enc.type === 'combat') parts.push('', `IN COMBAT with ${state.enc.enemy.name} (${Math.max(0, state.enc.enemy.hp)}/${state.enc.enemy.maxHp} HP).`);
    if (state.enc && state.enc.type === 'date') parts.push('', `ON A DATE with ${(E.npc(state, state.enc.npcId) || {}).name}. Current moment: ${state.enc.sceneText || ''}`);
    return parts.join('\n');
  };

  /**
   * Online turn. Returns the same shape as E.turn. Never throws: falls back to offline.
   */
  O.turn = async function (state, input, onStatus) {
    const res = E.turn(state, input, { deferFreeform: true, noCommit: true });
    if (res.intent.type === 'meta') { E.commit(state, res.ctx); return res; }
    const pre = res.deferred ? O.preRoll(state) : null;
    const prompt = O.buildPrompt(state, input, res, pre);
    try {
      if (onStatus) onStatus('thinking');
      const data = await O.call(prompt);
      const ctx = res.ctx;
      const keep = ctx.out.filter((e) => e.t !== 'narr');
      if (pre && data.check && data.check.stat && data.check.stat !== 'none' && D.STATS.includes(data.check.stat)) {
        const stat = data.check.stat;
        const total = pre.totals[stat];
        let dc = clampI(data.check.dc, 2, 40);
        let success = pre.roll === 20 || (pre.roll !== 1 && total >= dc);
        if (state.settings.autoWin) success = true;
        else if (success !== !!data.check.success) {
          // The prose was written for Claude's verdict. Rarely it misreads the totals; keep the story
          // and the dice line consistent by treating its DC as the deciding judgement call.
          success = !!data.check.success;
          dc = success ? Math.max(2, Math.min(dc, total)) : Math.max(dc, total + 1);
        }
        keep.push({ t: 'roll', s: `🎲 ${D.STAT_NAMES[stat]}: d20 (${pre.roll}) ${U.sign(total - pre.roll)} = ${total} vs DC ${dc} → ${success ? (pre.roll === 20 ? 'CRITICAL SUCCESS' : 'Success') : (pre.roll === 1 ? 'CRITICAL FAIL' : 'Fail')}` });
        state.player.trainXp[stat] = (state.player.trainXp[stat] || 0) + (success ? 3 : 1);
      }
      const narration = String(data.narration || '').trim();
      // Place the AI narration right after the player's line, before mechanical notes.
      const youIdx = keep.findIndex((e) => e.t === 'you');
      const paras = narration.split(/\n{2,}/).filter(Boolean).map((s) => ({ t: 'narr', s, ai: true }));
      keep.splice(youIdx + 1, 0, ...paras);
      ctx.out = keep;
      if (pre) E.minorAction(ctx);
      O.applyEffects(ctx, data, pre);
      if (pre) E.postTurn(ctx, res.intent);
      E.commit(state, ctx);
      const aiChoices = (data.choices || []).filter((c) => typeof c === 'string' && c.trim()).slice(0, 5).map((c) => ({ label: c.trim().slice(0, 80), text: c.trim(), ai: true }));
      const engineChoices = E.choices(state);
      return { entries: ctx.out, choices: state.enc ? engineChoices : aiChoices.concat(engineChoices.slice(0, 4)), intent: res.intent, signals: ctx.signals, online: true };
    } catch (err) {
      const why = O.describeError(err);
      let out;
      if (res.deferred) out = E.finishDeferred(state, res);
      else { E.commit(state, res.ctx); out = res; }
      const note = { t: 'sys', s: `📴 Offline narration this turn (${why}).` };
      state.log.push(note);
      out.entries = out.entries.concat([note]);
      out.offlineReason = why;
      if (typeof console !== 'undefined') console.warn('[N-Sim online]', err);
      return out;
    }
  };

  /** Ask Claude to write a richer opening scene for a fresh game. */
  O.opening = async function (state) {
    const prompt = O.buildPrompt(state, '(Begin the story: write an opening scene that establishes the setting, the player\'s situation from their scenario, and a hook. Introduce at most one existing character from PEOPLE HERE if any.)', { entries: state.log }, null);
    const data = await O.call(prompt);
    const ctx = new E.Ctx(state);
    const narration = String(data.narration || '').trim();
    if (narration) {
      // keep title/system lines, replace generic opening prose
      state.log = state.log.filter((e) => e.t !== 'narr');
      const idx = Math.max(1, state.log.findIndex((e) => e.t === 'sys'));
      state.log.splice(idx, 0, ...narration.split(/\n{2,}/).filter(Boolean).map((s) => ({ t: 'narr', s, ai: true })));
    }
    O.applyEffects(ctx, Object.assign({}, data, { effects: Object.assign({}, data.effects, { hp: 0, money: 0, xp: 0, rep: 0, energy: 0, combat_enemy: '', items_lost: [], time_passes: false, goal_progress: 0 }) }), null);
    E.commit(state, ctx);
    return (data.choices || []).slice(0, 5).map((c) => ({ label: String(c).slice(0, 80), text: String(c), ai: true }));
  };

  NS.O = O;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
