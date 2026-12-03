/* N-Sim — user interface: title, setup wizard, game screen, panels, saves, settings. */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D, E = NS.E, W = NS.W, EV = NS.EV, O = NS.O;
  const UI = {};
  /** 'artifact' when running inside the claude.ai page viewer, which blocks outside connections, downloads and history. */
  UI.limited = typeof window !== 'undefined' && window.NSIM_ENV === 'artifact';
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));
  const esc = U.esc;

  const PREFS_KEY = 'nsim_prefs_v1';
  const SAVES_KEY = 'nsim_saves_v1';
  const DRAFT_KEY = 'nsim_setup_draft_v1';

  /* =========================================================
   * Preferences
   * ========================================================= */
  UI.prefs = Object.assign({ theme: 'dark', textSize: 17, typewriter: true, wrapChoices: false }, safeJSON(U.store.get(PREFS_KEY)) || {});
  function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  UI.savePrefs = function () { U.store.set(PREFS_KEY, JSON.stringify(UI.prefs)); UI.applyPrefs(); };
  UI.applyPrefs = function () {
    document.documentElement.classList.toggle('light', UI.prefs.theme === 'light');
    document.documentElement.style.setProperty('--text-size', UI.prefs.textSize + 'px');
    const ch = $('#choices');
    if (ch) ch.classList.toggle('wrap', !!UI.prefs.wrapChoices);
  };

  UI.toast = function (msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(UI._toastT);
    UI._toastT = setTimeout(() => t.classList.remove('show'), ms || 2200);
  };

  UI.show = function (name) {
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
    UI.screen = name;
  };

  /* =========================================================
   * Modal
   * ========================================================= */
  UI.modal = function (title, html, opts) {
    opts = opts || {};
    const m = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = html;
    $('#modal-extra').innerHTML = opts.extra || '';
    m.classList.remove('hidden');
    UI.modalName = opts.name || null;
    // Phone back button closes the panel instead of leaving the game
    if (!UI.limited && !(history.state && history.state.nsimModal)) { try { history.pushState({ nsimModal: 1 }, ''); } catch (e) { /* ignore */ } }
    if (opts.onMount) opts.onMount($('#modal-body'));
    $('#modal-body').scrollTop = 0;
  };
  UI.closeModal = function () {
    $('#modal').classList.add('hidden'); UI.modalName = null;
    if (!UI.limited && history.state && history.state.nsimModal) { UI._expectPop = true; history.back(); }
  };
  UI.onPopState = function () {
    const open = !$('#modal').classList.contains('hidden');
    if (UI._expectPop) { // our own history.back(); a panel may have reopened meanwhile
      UI._expectPop = false;
      if (open) { try { history.pushState({ nsimModal: 1 }, ''); } catch (e) { /* ignore */ } }
      return;
    }
    if (open) { $('#modal').classList.add('hidden'); UI.modalName = null; if (UI.screen === 'title') UI.renderTitle(); }
  };
  UI.confirm = function (title, text, okLabel) {
    return new Promise((resolve) => {
      UI.modal(title, `<p style="line-height:1.5">${text}</p><div class="row" style="margin-top:1em"><button class="btn grow" data-c="no">Cancel</button><button class="btn primary grow" data-c="yes">${esc(okLabel || 'OK')}</button></div>`, {
        onMount: (b) => {
          b.querySelector('[data-c=yes]').onclick = () => { UI.closeModal(); resolve(true); };
          b.querySelector('[data-c=no]').onclick = () => { UI.closeModal(); resolve(false); };
        },
      });
    });
  };
  UI.ageGate = async function () {
    return UI.confirm('Mature content (18+)', 'Mature mode allows adult themes, strong language and steamy (non-graphic) romance between adult characters. <b>Please confirm you are 18 or older.</b>', 'I am 18+');
  };

  /* =========================================================
   * Saves
   * ========================================================= */
  UI.Saves = {
    all() { return safeJSON(U.store.get(SAVES_KEY)) || {}; },
    write(all) {
      if (U.store.set(SAVES_KEY, JSON.stringify(all))) return true;
      // storage full (or blocked): trim old story text and retry
      for (const k of Object.keys(all)) if (all[k].data && all[k].data.log) all[k].data.log = all[k].data.log.slice(-120);
      if (U.store.set(SAVES_KEY, JSON.stringify(all))) return true;
      if (!UI._warnedStorage) { UI._warnedStorage = true; UI.toast('⚠️ This browser isn\'t keeping saves — use Menu → Copy save code to keep your game.', 4500); }
      return false;
    },
    summary(s) { return `${s.player.name} · ${D.MODES[s.settings.mode].label} · ${s.world.location} · Day ${s.time.day} · Lv ${s.player.level}`; },
    save(slot, state, name) {
      const all = this.all();
      all[slot] = { name: name || (slot === 'auto' ? 'Autosave' : 'Save ' + slot), savedAt: Date.now(), summary: this.summary(state), data: state };
      return this.write(all);
    },
    load(slot) { const a = this.all()[slot]; return a ? a.data : null; },
    remove(slot) { const all = this.all(); delete all[slot]; this.write(all); },
  };
  UI.autosave = function () { if (UI.state) UI.Saves.save('auto', UI.state); };

  UI.validateSave = function (s) {
    return s && s.player && s.world && Array.isArray(s.npcs) && Array.isArray(s.places) && s.time && s.settings;
  };
  UI.loadState = function (s) {
    if (!UI.validateSave(s)) { UI.toast('That save looks broken.'); return; }
    // forward-compat defaults
    s.pending = s.pending || []; s.flags = s.flags || {}; s.stats = s.stats || { dates: 0, kisses: 0, wins: 0, losses: 0, turns: 0 };
    s.player.buffs = s.player.buffs || []; s.player.equipped = s.player.equipped || { weapon: null, armor: null };
    // re-link equipped items to inventory objects
    for (const slot of ['weapon', 'armor']) { const eq = s.player.equipped[slot]; if (eq) s.player.equipped[slot] = s.player.inventory.find((i) => i.name === eq.name) || null; }
    UI.state = s;
    UI.enterGame();
  };

  /* =========================================================
   * Title screen
   * ========================================================= */
  UI.renderTitle = function () {
    const auto = UI.Saves.all().auto;
    $('#title-continue').classList.toggle('hidden', !auto);
    if (auto) $('#title-continue').innerHTML = `Continue<br><small style="opacity:.75">${esc(auto.summary)}</small>`;
    UI.renderTitleOnline();
    UI.show('title');
  };
  UI.renderTitleOnline = function () {
    let html;
    if (UI.limited) {
      const st = O.sampleState;
      html = st === 'ready' ? '<span class="online-dot on"></span>✨ Claude can narrate here — no key needed. Switch on AI narration when you start a story or in Settings.'
        : st === 'checking' ? '<span class="online-dot"></span>Offline storyteller · checking whether Claude can narrate here…'
        : st === 'off' ? `<span class="online-dot"></span>Offline storyteller · ${esc(O.sampleOffReason)}`
        : '<span class="online-dot"></span>Offline storyteller · AI narration isn\'t available in this view (see How to play)';
    } else html = O.configured() ? `<span class="online-dot on"></span>AI narration ready: ${esc(O.label())}` : '<span class="online-dot"></span>Offline mode · optional AI narration (online or free local models) in Settings';
    $('#title-online').innerHTML = html;
  };
  /** Claude-on-claude.ai availability is only known a moment after the page loads (or changes after a decline): refresh what shows it. */
  UI.onAiAvailability = function () {
    UI.renderTitleOnline();
    if (UI.state) UI.renderHUD();
    if (UI.screen === 'setup' && UI.step === 3) { const body = $('#setup-body'), y = body ? body.scrollTop : 0; UI.renderSetup(); if (body) body.scrollTop = y; }
    if (UI.modalName === 'settings' || UI.modalName === 'menu') UI.openPanel(UI.modalName);
  };

  /* =========================================================
   * Setup wizard
   * ========================================================= */
  const LOCATION_PRESETS = ['Tokyo', 'Paris', 'New York City', 'A cozy small town', 'College campus', 'Tropical beach resort', 'Regency London', 'Fantasy kingdom', 'Space station', 'Cyberpunk megacity', 'Zombie wasteland', 'Haunted village', 'Wild West town', 'Pirate islands', 'Seoul', 'Rio de Janeiro'];
  const SCENARIOS = {
    dating: ['I just moved here after a bad breakup and I\'m ready to put myself out there.', 'I\'m a barista who has a crush on a regular customer.', 'My best friend bet me I can\'t find a date to their wedding in two weeks.', 'I\'m shy, but this summer I promised myself I\'d finally fall in love.'],
    relationship: ['I\'ve been married for three years and the spark is fading.', 'I just moved in with my partner and we\'re figuring out how to live together.', 'My best friend and I had a huge fight and I want to fix it.', 'I\'m starting over in a new city where I don\'t know anyone.'],
    adventure: ['I\'m a disgraced knight seeking redemption.', 'I\'m a thief who stole the wrong thing from the wrong person.', 'I woke up with no memory and a strange glowing mark on my hand.', 'I\'m a mercenary hired to stop a growing evil.'],
    sandbox: ['I\'m an ordinary person who just discovered I have superpowers.', 'I inherited a mysterious mansion from a relative I never met.', 'I\'m a famous celebrity hiding from the paparazzi.', 'I\'m a vampire trying to live a normal life.'],
  };
  const ROLES = {
    modern: ['Barista', 'Software engineer', 'Nurse', 'Struggling artist', 'Detective', 'CEO', 'Musician', 'Model'],
    smalltown: ['Farmer', 'New vet in town', 'Bakery owner', 'Returning hometown kid', 'Deputy', 'Writer'],
    campus: ['Freshman', 'Grad student', 'Star athlete', 'Theater kid', 'Transfer student', 'TA'],
    tropical: ['Tourist', 'Resort employee', 'Surf instructor', 'Travel influencer', 'Runaway heir'],
    historical: ['Debutante', 'Duke', 'Governess', 'Charming rake', 'Wallflower heiress', 'Naval captain'],
    fantasy: ['Knight', 'Mage', 'Rogue', 'Bard', 'Cleric', 'Ranger', 'Exiled prince', 'Peasant farmer'],
    scifi: ['Starship pilot', 'Engineer', 'Smuggler', 'Diplomat', 'Xenobiologist', 'Security officer'],
    cyberpunk: ['Netrunner', 'Street samurai', 'Fixer', 'Ripperdoc', 'Corpo defector', 'Rockerboy'],
    postapoc: ['Scavenger', 'Medic', 'Ex-soldier', 'Trader', 'Mechanic', 'Wanderer'],
    horror: ['Monster hunter', 'Occult scholar', 'Journalist', 'Priest', 'Heir to the manor', 'Medium'],
    western: ['Gunslinger', 'Sheriff', 'Saloon singer', 'Bounty hunter', 'Rancher', 'Gambler'],
    pirate: ['Pirate captain', 'Navy officer', 'Stowaway', 'Navigator', 'Governor\'s heir', 'Smuggler'],
  };

  UI.defaultCfg = function () {
    return {
      mode: 'dating', location: '', genre: 'auto', scenario: '',
      player: { name: '', age: 25, gender: 'woman', genderCustom: '', pronouns: 'she/her', pronounsCustom: '', interestedIn: ['male'], role: '', appearance: '', abilities: [], stats: Object.fromEntries(D.STATS.map((s) => [s, 8])) },
      startPartner: false, partnerName: '', partnerStage: 'partner',
      difficulty: 'medium', freeAlloc: false, unlimited: false,
      goalType: 'love', goalText: '', timeLimit: 0, nsfw: false, poly: false, cheats: true, online: UI.limited, roleBonus: true,
    };
  };

  UI.aiToggleHint = function () {
    if (UI.limited) {
      if (O.configured()) return `Claude (${esc(O.label().replace(/^Claude · /, ''))} — change it in Settings) writes the story and handles anything you type, with the same rules and dice. No API key: it uses your own Claude plan's usage, and claude.ai asks you to allow it the first time. Falls back to offline narration automatically.`;
      if (O.sampleState === 'checking') return 'Checking whether Claude can narrate here…';
      return `${O.sampleState === 'off' ? esc(O.sampleOffReason) : 'AI narration isn\'t available in this view'}. The offline storyteller is the full game.`;
    }
    return O.configured() ? `${esc(O.label())} writes the story and handles anything you type, with the same rules and dice. Falls back to offline narration automatically.` : 'Set up an AI narrator in Settings (title screen) to enable — online services like Google Gemini have free tiers, or run a free model on your own device. Offline mode is fully playable without it.';
  };

  UI.startSetup = function (fresh) {
    const draft = !fresh && safeJSON(U.store.get(DRAFT_KEY));
    UI.cfg = draft && draft.player ? Object.assign(UI.defaultCfg(), draft) : UI.defaultCfg();
    UI.step = 0;
    UI.renderSetup();
    UI.show('setup');
  };
  UI.saveDraft = function () { U.store.set(DRAFT_KEY, JSON.stringify(UI.cfg)); };

  UI.genreOfCfg = function () {
    const c = UI.cfg;
    return c.genre !== 'auto' && D.GENRES[c.genre] ? c.genre : W.detectGenre(c.location, c.scenario);
  };

  UI.statPool = function () { return D.DIFFICULTY[UI.cfg.difficulty].statPool; };
  UI.statSpent = function () { return D.STATS.reduce((s, k) => s + (UI.cfg.player.stats[k] - 8), 0); };
  UI.statCap = function () { return UI.cfg.unlimited ? 99 : 20; };

  UI.renderSetup = function () {
    const steps = ['Your story', 'Your character', 'Stats & difficulty', 'Rules & start'];
    $('#setup-title').textContent = steps[UI.step];
    $('#setup-steps').innerHTML = steps.map((_, i) => `<span class="${i <= UI.step ? 'on' : ''}"></span>`).join('');
    $('#setup-back').textContent = UI.step === 0 ? 'Cancel' : '← Back';
    $('#setup-next').textContent = UI.step === steps.length - 1 ? '✨ Begin story' : 'Next →';
    const body = $('#setup-body');
    body.innerHTML = [UI.stepStory, UI.stepChar, UI.stepStats, UI.stepRules][UI.step]();
    body.scrollTop = 0;
    UI.bindSetup(body);
  };

  UI.stepStory = function () {
    const c = UI.cfg;
    const g = UI.genreOfCfg();
    return `
      <label class="field">What kind of game?</label>
      <div class="cards">${Object.entries(D.MODES).map(([id, m]) => `<button class="card-opt ${c.mode === id ? 'on' : ''}" data-mode="${id}"><span class="ico">${m.icon}</span><b>${m.label}</b><span>${m.desc}</span></button>`).join('')}</div>
      <label class="field" for="f-loc">Where does it take place?</label>
      <input id="f-loc" class="input" data-bind="location" placeholder="Anywhere — e.g. Tokyo, a haunted village, a space station, Middle-earth…" value="${esc(c.location)}" maxlength="80">
      <div class="chips">${LOCATION_PRESETS.map((l) => `<button class="chip" data-loc="${esc(l)}">${esc(l)}</button>`).join('')}<button class="chip" data-loc="__random">🎲 Surprise me</button></div>
      <div class="detected" id="detected">Setting style: <b>${esc(D.GENRES[g].label)}</b> ${c.genre === 'auto' ? '(auto-detected)' : '(chosen)'}</div>
      <select class="input" data-bind="genre" style="margin-top:.4em">
        <option value="auto">Auto-detect setting style from location & scenario</option>
        ${Object.entries(D.GENRES).map(([id, gg]) => `<option value="${id}" ${c.genre === id ? 'selected' : ''}>${esc(gg.label)}</option>`).join('')}
      </select>
      <label class="field" for="f-scen">Your situation / scenario <span class="badge">optional</span></label>
      <textarea id="f-scen" class="input" data-bind="scenario" maxlength="600" placeholder="Describe the situation you start in. Anything goes.">${esc(c.scenario)}</textarea>
      <div class="chips"><button class="chip" data-scen="1">🎲 Random idea</button></div>
      <p class="hint">Tip: write it in first person ("I'm a broke bard who just arrived in town"). The game weaves it into the story — and online mode uses it to drive everything.</p>`;
  };

  UI.stepChar = function () {
    const c = UI.cfg, p = c.player;
    const g = UI.genreOfCfg();
    const diff = D.DIFFICULTY[c.difficulty];
    const maxAb = c.unlimited || c.freeAlloc ? 12 : diff.abilities;
    const maxRank = c.unlimited || c.freeAlloc ? 10 : diff.abilityRank;
    return `
      <div class="row">
        <div class="grow"><label class="field" for="f-name">Name</label><input id="f-name" class="input" data-bind="player.name" value="${esc(p.name)}" placeholder="Who are you?" maxlength="40"></div>
        <div style="width:90px"><label class="field" for="f-age">Age</label><input id="f-age" class="input" type="number" min="18" max="999" data-bind="player.age" value="${esc(p.age)}"></div>
      </div>
      <p class="hint">Play as anybody you want — an original character, a hero from your imagination, a version of yourself.</p>
      <div class="row">
        <div class="grow"><label class="field">Gender</label>
          <select class="input" data-bind="player.gender">${['woman', 'man', 'non-binary', 'custom'].map((x) => `<option ${p.gender === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
          ${p.gender === 'custom' ? `<input class="input" style="margin-top:.4em" data-bind="player.genderCustom" value="${esc(p.genderCustom)}" placeholder="Your gender">` : ''}
        </div>
        <div class="grow"><label class="field">Pronouns</label>
          <select class="input" data-bind="player.pronouns">${['she/her', 'he/him', 'they/them', 'custom'].map((x) => `<option ${p.pronouns === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
          ${p.pronouns === 'custom' ? `<input class="input" style="margin-top:.4em" data-bind="player.pronounsCustom" value="${esc(p.pronounsCustom)}" placeholder="e.g. xe/xem">` : ''}
        </div>
      </div>
      <label class="field">Romantically interested in</label>
      <div class="chips">${[['female', 'Women'], ['male', 'Men'], ['nonbinary', 'Non-binary people']].map(([v, l]) => `<button class="chip ${p.interestedIn.includes(v) ? 'on' : ''}" data-interest="${v}">${l}</button>`).join('')}</div>
      <label class="field" for="f-role">Role / background</label>
      <input id="f-role" class="input" data-bind="player.role" value="${esc(p.role)}" placeholder="e.g. exiled princess, pop idol, ex-cop, dragon in human form" maxlength="80">
      <div class="chips">${(ROLES[g] || ROLES.modern).map((r) => `<button class="chip" data-role="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <div class="toggle"><input type="checkbox" id="f-rb" data-bind="roleBonus" ${c.roleBonus ? 'checked' : ''}><label for="f-rb"><b>Role bonuses</b><span class="hint">Your role & scenario give small fitting stat bonuses and starting gear (e.g. knight → Strength + sword).</span></label></div>
      <label class="field" for="f-look">Appearance <span class="badge">optional</span></label>
      <input id="f-look" class="input" data-bind="player.appearance" value="${esc(p.appearance)}" placeholder="e.g. I have silver hair and a scar across my cheek" maxlength="160">

      <label class="field">Special abilities (${p.abilities.length}/${maxAb})</label>
      <div class="ability-list">${p.abilities.map((a, i) => `<div class="ability-item"><div class="grow"><b>${esc(a.name)}</b><small>${a.kind === 'auto' ? 'auto-detect type' : esc(D.ABILITY_KINDS[a.kind] || a.kind)} · ${a.stat === 'auto' ? 'auto stat' : D.STAT_NAMES[a.stat]} · rank ${a.rank}</small></div><button class="btn small danger" data-delab="${i}">✕</button></div>`).join('') || '<p class="hint">None yet. Abilities can be anything: "Fireball", "Read minds", "Irresistible charm", "Super speed"…</p>'}</div>
      ${p.abilities.length < maxAb ? `
      <div class="ability-form">
        <input class="input" id="ab-name" placeholder="Ability name (anything!)" maxlength="40">
        <select class="input" id="ab-kind"><option value="auto">Type: auto</option>${Object.entries(D.ABILITY_KINDS).map(([k, v]) => `<option value="${k}">${esc(v.split(' — ')[0])}</option>`).join('')}</select>
        <select class="input" id="ab-stat"><option value="auto">Stat: auto</option>${D.STATS.map((s) => `<option value="${s}">${D.STAT_NAMES[s]}</option>`).join('')}</select>
        <select class="input" id="ab-rank">${Array.from({ length: maxRank }, (_, i) => `<option value="${i + 1}" ${i + 1 === Math.min(2, maxRank) ? 'selected' : ''}>Rank ${i + 1}</option>`).join('')}</select>
        <button class="btn" id="ab-add">Add</button>
      </div>
      <div class="chips">${D.ABILITY_PRESETS.map((a, i) => `<button class="chip" data-abp="${i}">+ ${esc(a.name)}</button>`).join('')}</div>
      <p class="hint">${esc(D.DIFFICULTY[c.difficulty].label)} difficulty allows ${maxAb} abilities up to rank ${maxRank}. Turn on "Unlimited power" in the Stats step to lift the limits.</p>` : '<p class="hint">Ability limit reached for this difficulty.</p>'}

      <label class="field">Starting relationships</label>
      <div class="toggle"><input type="checkbox" id="f-sp" data-bind="startPartner" ${c.startPartner ? 'checked' : ''}><label for="f-sp"><b>Start already in a relationship</b><span class="hint">Great for relationship sims. Your partner will be generated to match who you're into.</span></label></div>
      ${c.startPartner ? `<div class="row" style="margin-top:.5em"><input class="input grow" data-bind="partnerName" value="${esc(c.partnerName)}" placeholder="Partner's name (optional)" maxlength="30"><select class="input grow" data-bind="partnerStage"><option value="dating" ${c.partnerStage === 'dating' ? 'selected' : ''}>Dating</option><option value="partner" ${c.partnerStage === 'partner' ? 'selected' : ''}>Committed partners</option><option value="engaged" ${c.partnerStage === 'engaged' ? 'selected' : ''}>Engaged</option><option value="married" ${c.partnerStage === 'married' ? 'selected' : ''}>Married</option></select></div>` : ''}`;
  };

  UI.stepStats = function () {
    const c = UI.cfg, st = c.player.stats;
    const pool = UI.statPool(), spent = UI.statSpent(), left = pool - spent, cap = UI.statCap();
    return `
      <label class="field">Difficulty</label>
      <div class="cards">${Object.entries(D.DIFFICULTY).map(([id, d]) => `<button class="card-opt ${c.difficulty === id ? 'on' : ''}" data-diff="${id}"><b>${d.label}</b><span>${id === 'easy' ? 'Generous rolls, fast relationships, forgiving fights. ' : id === 'medium' ? 'Balanced. Choices matter. ' : 'Tough checks, slow progress, neglect has consequences. '}${d.statPool} stat points, DC ${d.dc}.</span></button>`).join('')}</div>
      <div class="pool">
        <span class="left">${c.freeAlloc ? '🔓 Free allocation' : `Points left: <span style="color:${left < 0 ? 'var(--bad)' : 'var(--good)'}">${left}</span> / ${pool}`}</span>
        <button class="btn small" data-statact="random">🎲 Random</button>
        <button class="btn small" data-statact="reset">Reset</button>
        <button class="btn small primary" data-statact="max">⚡ Max out</button>
      </div>
      <div class="stat-grid">${D.STATS.map((s) => `
        <div class="stat-row"><div class="nm"><b>${D.STAT_NAMES[s]}</b><small>${D.STAT_DESC[s]}</small></div>
          <div class="stepper"><button data-dec="${s}" ${st[s] <= 3 ? 'disabled' : ''}>−</button><span class="val">${st[s]}</span><button data-inc="${s}" ${st[s] >= cap || (!c.freeAlloc && left <= 0) ? 'disabled' : ''}>+</button><span class="mod">${U.sign(U.mod(st[s]))}</span></div>
        </div>`).join('')}</div>
      <div class="toggle"><input type="checkbox" id="f-free" data-bind="freeAlloc" ${c.freeAlloc ? 'checked' : ''}><label for="f-free"><b>Free allocation</b><span class="hint">Ignore the point pool — set stats however you like.</span></label></div>
      <div class="toggle"><input type="checkbox" id="f-unl" data-bind="unlimited" ${c.unlimited ? 'checked' : ''}><label for="f-unl"><b>Unlimited power</b><span class="hint">Raise the stat cap from 20 to 99 and remove ability limits. Become a god if you want.</span></label></div>
      <p class="hint">Stats run 3–${cap}; 10 is average. Modifiers (${U.sign(U.mod(14))} at 14, ${U.sign(U.mod(18))} at 18) add to every d20 roll. You can train stats in-game (gym, library, studio…) and level up for more points.</p>`;
  };

  UI.stepRules = function () {
    const c = UI.cfg;
    const goals = EV.goalsForMode(c.mode);
    if (!goals.some((g) => g.id === c.goalType)) c.goalType = goals.find((g) => g.id !== 'none').id;
    const g = UI.genreOfCfg();
    const p = c.player;
    return `
      <label class="field">Goal</label>
      <select class="input" data-bind="goalType">${goals.map((x) => `<option value="${x.id}" ${c.goalType === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
      ${c.goalType === 'custom' ? `<input class="input" style="margin-top:.4em" data-bind="goalText" value="${esc(c.goalText)}" placeholder="e.g. Become queen of the realm · Win back my ex · Open my own bakery" maxlength="120"><p class="hint">Custom goals are tracked automatically when they match something measurable (marriage, money, defeating a villain, fame…); otherwise your story progress is tracked as you succeed.</p>` : ''}
      <label class="field">Time limit</label>
      <select class="input" data-bind="timeLimit">${[[0, 'No time limit'], [14, '14 days'], [30, '30 days'], [60, '60 days'], [100, '100 days']].map(([v, l]) => `<option value="${v}" ${+c.timeLimit === v ? 'selected' : ''}>${l}</option>`).join('')}</select>

      <label class="field">Options</label>
      <div class="toggle"><input type="checkbox" id="f-nsfw" data-bind="nsfw" ${c.nsfw ? 'checked' : ''}><label for="f-nsfw"><b>🔞 Mature mode (18+)</b><span class="hint">Adult themes, strong language and steamy romance between adults (scenes stay non-graphic and fade out). All characters are adults.</span></label></div>
      <div class="toggle"><input type="checkbox" id="f-poly" data-bind="poly" ${c.poly ? 'checked' : ''}><label for="f-poly"><b>Open relationships</b><span class="hint">Date more than one person without jealousy drama.</span></label></div>
      <div class="toggle"><input type="checkbox" id="f-cheat" data-bind="cheats" ${c.cheats ? 'checked' : ''}><label for="f-cheat"><b>Allow cheats</b><span class="hint">Max stats, money, auto-success and more from the Character panel or commands like /max.</span></label></div>
      <div class="toggle"><input type="checkbox" id="f-online" data-bind="online" ${c.online && O.configured() ? 'checked' : ''} ${O.configured() ? '' : 'disabled'}><label for="f-online"><b>✨ AI narration${UI.limited ? ' by Claude' : ''}</b><span class="hint">${UI.aiToggleHint()}</span></label></div>

      <div class="summary">
        <b>${esc(p.name || 'Alex')}</b>${p.role ? `, ${esc(p.role)}` : ''} · ${esc(D.MODES[c.mode].label)}<br>
        📍 ${esc(c.location || '(random)')} — ${esc(D.GENRES[g].label)}<br>
        ⚙️ ${D.DIFFICULTY[c.difficulty].label}${c.unlimited ? ' · Unlimited power' : ''}${c.nsfw ? ' · 18+' : ''}${c.online && O.configured() ? ' · AI: ' + esc(O.label()) : ' · Offline engine'}<br>
        🧬 ${D.STATS.map((s) => `${D.STAT_NAMES[s].slice(0, 3)} ${c.player.stats[s]}`).join(' · ')}
        ${p.abilities.length ? `<br>✨ ${p.abilities.map((a) => esc(a.name)).join(', ')}` : ''}
      </div>`;
  };

  UI.setPath = function (obj, path, val) {
    const parts = path.split('.');
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = val;
  };

  UI.bindSetup = function (body) {
    const c = UI.cfg;
    const rerender = () => { UI.saveDraft(); const y = body.scrollTop; UI.renderSetup(); body.scrollTop = y; };
    $$('[data-bind]', body).forEach((el) => {
      const path = el.dataset.bind;
      const handler = async () => {
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'number') v = parseInt(v, 10) || 0;
        if (path === 'nsfw' && v && !(await UI.ageGate())) { el.checked = false; return; }
        if (path === 'player.age' && v < 18) { v = 18; el.value = 18; UI.toast('Characters must be 18 or older.'); }
        UI.setPath(c, path, v);
        UI.saveDraft();
        if (path === 'location' || path === 'scenario') {
          const d = $('#detected', body);
          if (d) d.innerHTML = `Setting style: <b>${esc(D.GENRES[UI.genreOfCfg()].label)}</b> ${c.genre === 'auto' ? '(auto-detected)' : '(chosen)'}`;
        }
        if (['genre', 'player.gender', 'player.pronouns', 'startPartner', 'freeAlloc', 'unlimited', 'goalType', 'nsfw'].includes(path)) {
          if (path === 'player.gender') c.player.pronouns = { woman: 'she/her', man: 'he/him', 'non-binary': 'they/them' }[v] || c.player.pronouns;
          if (path === 'unlimited' && !v) for (const s of D.STATS) c.player.stats[s] = Math.min(20, c.player.stats[s]);
          if (path === 'freeAlloc' && !v) UI.fitPool();
          rerender();
        }
      };
      el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', handler);
    });
    $$('[data-mode]', body).forEach((b) => b.onclick = () => {
      c.mode = b.dataset.mode;
      if (c.mode === 'relationship') c.startPartner = true;
      const goals = EV.goalsForMode(c.mode);
      c.goalType = (goals.find((g) => g.id !== 'none' && g.id !== 'custom') || goals[0]).id;
      rerender();
    });
    $$('[data-loc]', body).forEach((b) => b.onclick = () => {
      c.location = b.dataset.loc === '__random' ? U.pick(LOCATION_PRESETS) : b.dataset.loc;
      rerender();
    });
    $$('[data-scen]', body).forEach((b) => b.onclick = () => { c.scenario = U.pick(SCENARIOS[c.mode] || SCENARIOS.sandbox); rerender(); });
    $$('[data-interest]', body).forEach((b) => b.onclick = () => {
      const v = b.dataset.interest, arr = c.player.interestedIn;
      if (arr.includes(v)) { if (arr.length > 1) arr.splice(arr.indexOf(v), 1); else UI.toast('Pick at least one (you can still be friends with everyone).'); } else arr.push(v);
      rerender();
    });
    $$('[data-role]', body).forEach((b) => b.onclick = () => { c.player.role = b.dataset.role; rerender(); });
    $$('[data-delab]', body).forEach((b) => b.onclick = () => { c.player.abilities.splice(+b.dataset.delab, 1); rerender(); });
    $$('[data-abp]', body).forEach((b) => b.onclick = () => {
      const a = D.ABILITY_PRESETS[+b.dataset.abp];
      const maxRank = c.unlimited || c.freeAlloc ? 10 : D.DIFFICULTY[c.difficulty].abilityRank;
      c.player.abilities.push({ name: a.name, kind: a.kind, stat: a.stat, rank: Math.min(2, maxRank) });
      rerender();
    });
    const add = $('#ab-add', body);
    if (add) {
      const doAdd = () => {
        const name = $('#ab-name', body).value.trim();
        if (!name) { UI.toast('Name your ability first.'); return; }
        c.player.abilities.push({ name, kind: $('#ab-kind', body).value, stat: $('#ab-stat', body).value, rank: +$('#ab-rank', body).value });
        rerender();
      };
      add.onclick = doAdd;
      $('#ab-name', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
    }
    $$('[data-diff]', body).forEach((b) => b.onclick = () => { c.difficulty = b.dataset.diff; if (!c.freeAlloc) UI.fitPool(); UI.fitAbilities(); rerender(); });
    $$('[data-inc]', body).forEach((b) => b.onclick = () => { c.player.stats[b.dataset.inc]++; rerender(); });
    $$('[data-dec]', body).forEach((b) => b.onclick = () => { c.player.stats[b.dataset.dec]--; rerender(); });
    $$('[data-statact]', body).forEach((b) => b.onclick = () => {
      const act = b.dataset.statact, st = c.player.stats;
      if (act === 'reset') { for (const s of D.STATS) st[s] = 8; }
      if (act === 'max') { c.freeAlloc = true; for (const s of D.STATS) st[s] = UI.statCap(); UI.toast(`All stats set to ${UI.statCap()}. Unstoppable!`); }
      if (act === 'random') {
        for (const s of D.STATS) st[s] = 8;
        let pts = c.freeAlloc ? U.int(10, 50) : UI.statPool();
        let guard = 0;
        while (pts > 0 && guard++ < 500) { const s = U.pick(D.STATS); if (st[s] < Math.min(UI.statCap(), 18)) { st[s]++; pts--; } }
      }
      rerender();
    });
  };

  UI.fitPool = function () {
    const st = UI.cfg.player.stats;
    let guard = 0;
    while (UI.statSpent() > UI.statPool() && guard++ < 1000) {
      const s = D.STATS.reduce((a, b) => (st[a] >= st[b] ? a : b));
      st[s]--;
    }
  };
  UI.fitAbilities = function () {
    const c = UI.cfg;
    if (c.unlimited || c.freeAlloc) return;
    const d = D.DIFFICULTY[c.difficulty];
    c.player.abilities = c.player.abilities.slice(0, d.abilities).map((a) => Object.assign(a, { rank: Math.min(a.rank, d.abilityRank) }));
  };

  UI.setupNext = async function () {
    const c = UI.cfg;
    if (UI.step === 1 && !c.player.name.trim()) { UI.toast('Give your character a name.'); $('#f-name') && $('#f-name').focus(); return; }
    if (UI.step === 2 && !c.freeAlloc && UI.statSpent() > UI.statPool()) { UI.toast('Too many points spent — lower a stat or turn on Free allocation.'); return; }
    if (UI.step === 2 && !c.freeAlloc && UI.statSpent() < UI.statPool()) UI.toast(`${UI.statPool() - UI.statSpent()} unspent points will be saved — spend them anytime in the "You" tab.`, 3000);
    if (UI.step < 3) { UI.step++; UI.renderSetup(); return; }
    UI.beginGame();
  };
  UI.setupBack = function () {
    if (UI.step === 0) { UI.renderTitle(); return; }
    UI.step--; UI.renderSetup();
  };

  UI.beginGame = async function () {
    const c = UI.cfg, p = c.player;
    const gender = p.gender === 'custom' ? (p.genderCustom || 'person') : p.gender;
    const pronouns = p.pronouns === 'custom' ? (p.pronounsCustom || 'they/them') : p.pronouns;
    const cfg = {
      mode: c.mode, difficulty: c.difficulty, nsfw: c.nsfw, online: c.online && O.configured(), unlimited: c.unlimited, cheats: c.cheats, poly: c.poly,
      location: c.location, scenario: c.scenario, genre: c.genre === 'auto' ? null : c.genre,
      goalType: c.goalType, goalText: c.goalText, timeLimit: +c.timeLimit,
      startPartner: c.startPartner, partnerName: c.partnerName, partnerStage: c.partnerStage, roleBonus: c.roleBonus,
      player: { name: p.name.trim() || 'Alex', age: Math.max(18, +p.age || 25), gender, pronouns, interestedIn: p.interestedIn, role: p.role, appearance: p.appearance, abilities: p.abilities, stats: p.stats, statPoints: c.freeAlloc ? 0 : Math.max(0, UI.statPool() - UI.statSpent()) },
    };
    UI.state = E.newGame(cfg);
    UI.Saves.save('auto', UI.state);
    UI.enterGame();
    if (UI.state.settings.online && O.available()) {
      const stop = UI.trackProgress('✨ Writing your opening scene');
      try {
        const choices = await O.opening(UI.state);
        UI.renderStory();
        UI.renderChoices(choices.concat(E.choices(UI.state).slice(0, 4)));
        UI.autosave();
      } catch (err) {
        UI.toast('AI opening unavailable (' + O.describeError(err) + ') — using offline narration.', 4000);
      }
      stop();
      UI.setBusy(false);
    }
  };

  /* =========================================================
   * Game screen
   * ========================================================= */
  UI.enterGame = function () {
    UI.show('game');
    UI.closeModal();
    UI.renderHUD();
    UI.renderStory();
    UI.renderChoices(E.choices(UI.state));
    UI.applyPrefs();
    setTimeout(() => { const s = $('#story'); s.scrollTop = s.scrollHeight; }, 30);
  };

  UI.renderHUD = function () {
    const s = UI.state; if (!s) return;
    const p = s.player, pl = E.place(s);
    $('#hud-place').textContent = pl.name;
    $('#hud-time').innerHTML = `${esc(E.timeLabel(s))} <span class="online-dot ${s.settings.online && O.available() ? 'on' : ''}" title="${s.settings.online && O.configured() ? 'AI narration: ' + esc(O.label()) : 'Offline engine'}"></span>`;
    $('#hud-hp').style.width = Math.max(0, 100 * p.hp / p.maxHp) + '%';
    $('#hud-hp-t').textContent = `HP ${Math.round(p.hp)}/${p.maxHp}`;
    $('#hud-en').style.width = Math.max(0, 100 * p.energy / p.maxEnergy) + '%';
    $('#hud-en-t').textContent = `EN ${Math.round(p.energy)}/${p.maxEnergy}`;
    $('#hud-xp').style.width = Math.min(100, 100 * p.xp / E.xpNeeded(p.level)) + '%';
    $('#hud-xp-t').textContent = `Lv ${p.level}`;
    $('#hud-money').innerHTML = `${esc(E.money(s, p.money))}<small>⭐ ${p.rep}</small>`;
    $('#tab-char').classList.toggle('alert', p.statPoints > 0);
  };

  UI.fmt = function (text) {
    let h = esc(text);
    h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
    return h;
  };

  UI.entryEl = function (e) {
    const el = document.createElement('p');
    el.className = 'e-' + (e.t || 'narr') + (e.ai ? ' e-ai' : '');
    if (e.t === 'you') el.innerHTML = `<span>${esc(e.s)}</span>`;
    else el.innerHTML = UI.fmt(e.s);
    return el;
  };

  UI.renderStory = function () {
    const box = $('#story');
    box.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const e of UI.state.log.slice(-200)) frag.appendChild(UI.entryEl(e));
    box.appendChild(frag);
    box.scrollTop = box.scrollHeight;
  };

  UI.appendEntries = async function (entries) {
    const box = $('#story');
    const hr = document.createElement('hr'); hr.className = 'divider'; box.appendChild(hr);
    UI.skipTyping = false;
    for (const e of entries) {
      const el = UI.entryEl(e);
      box.appendChild(el);
      if (UI.prefs.typewriter && !UI.skipTyping && (e.t === 'narr' || e.t === 'event') && e.s.length > 0) {
        const full = el.innerHTML;
        el.textContent = '';
        el.classList.add('typing');
        const text = e.s;
        const speed = Math.max(1, Math.round(text.length / 90));
        for (let i = 0; i < text.length && !UI.skipTyping; i += speed) {
          el.textContent = text.slice(0, i + speed);
          if (i % (speed * 6) === 0) box.scrollTop = box.scrollHeight;
          await new Promise((r) => setTimeout(r, 12));
        }
        el.classList.remove('typing');
        el.innerHTML = full;
      }
      box.scrollTop = box.scrollHeight;
    }
    // keep DOM light
    while (box.children.length > 320) box.removeChild(box.firstChild);
  };

  UI.renderChoices = function (choices) {
    const box = $('#choices');
    UI.currentChoices = choices || [];
    box.innerHTML = UI.currentChoices.map((c, i) => `<button class="choice ${c.ai ? 'ai' : ''}" data-choice="${i}">${esc(c.label)}</button>`).join('');
    box.classList.toggle('hidden', !UI.currentChoices.length);
    box.scrollLeft = 0;
  };

  UI.setBusy = function (busy, label) {
    UI.busy = busy;
    $('#cmd').disabled = busy;
    $('#send').disabled = busy;
    $$('#choices .choice').forEach((b) => (b.disabled = busy));
    let t = $('#thinking');
    if (busy && label) {
      if (!t) {
        t = document.createElement('p'); t.id = 'thinking'; t.className = 'thinking';
        const span = document.createElement('span'); span.className = 'tlabel'; t.appendChild(span);
        // Claude on claude.ai can take a while on the slower settings: let the player stop it (the turn then uses offline narration).
        if (UI.stoppable) {
          const stopBtn = document.createElement('button');
          stopBtn.type = 'button'; stopBtn.className = 'btn small ghost'; stopBtn.id = 'ai-stop'; stopBtn.textContent = 'Stop';
          stopBtn.onclick = (e) => { e.stopPropagation(); stopBtn.disabled = true; stopBtn.textContent = 'Stopping…'; O.stop(); };
          t.appendChild(stopBtn);
        }
        $('#story').appendChild(t);
      }
      t.querySelector('.tlabel').textContent = label;
      $('#story').scrollTop = $('#story').scrollHeight;
    } else if (t) t.remove();
  };

  /** Busy indicator with elapsed seconds and live status from the narrator (e.g. model download progress). */
  UI.trackProgress = function (label) {
    const t0 = Date.now();
    let text = label;
    UI.stoppable = O.canStop();
    const old = $('#thinking'); if (old) old.remove();
    const draw = () => {
      const secs = Math.round((Date.now() - t0) / 1000);
      UI.setBusy(true, text + (secs >= 4 ? ` (${secs}s)` : ''));
    };
    O.statusHandler = (t) => { text = t; draw(); };
    draw();
    const timer = setInterval(draw, 1000);
    return () => { clearInterval(timer); O.statusHandler = null; UI.stoppable = false; };
  };

  UI.act = async function (input) {
    const s = UI.state;
    if (!s || UI.busy) return;
    if (typeof input === 'string') {
      const t = input.trim().toLowerCase();
      if (/^(save|\/save)$/.test(t)) { UI.openPanel('saves'); return; }
      if (/^(menu|\/menu|settings|\/settings)$/.test(t)) { UI.openPanel('menu'); return; }
      if (/^\/nsfw on$/.test(t) && !s.settings.nsfw && !(await UI.ageGate())) return;
    }
    const ai = s.settings.online && O.available();
    const stop = ai ? UI.trackProgress('✨ The story unfolds') : (UI.setBusy(true, null), () => {});
    let res;
    try {
      if (ai) res = await O.turn(s, input, () => {});
      else res = E.turn(s, input);
    } catch (err) {
      console.error(err);
      res = { entries: [{ t: 'bad', s: '⚠️ ' + (err && err.message) }], choices: E.choices(s), signals: {} };
    }
    stop();
    UI.setBusy(true, null);
    $('#thinking') && $('#thinking').remove();
    UI.renderHUD();
    await UI.appendEntries(res.entries || []);
    UI.renderChoices(res.choices || E.choices(s));
    UI.setBusy(false);
    UI.renderHUD();
    UI.autosave();
    if (res.signals && res.signals.open) UI.openPanel(res.signals.open);
    else if (UI.modalName && UI.modalName !== 'menu') UI.openPanel(UI.modalName);
    if (window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) $('#cmd').focus();
  };

  /* =========================================================
   * Panels
   * ========================================================= */
  UI.openPanel = function (name) {
    const s = UI.state;
    const builders = { char: UI.panelChar, people: UI.panelPeople, inv: UI.panelInv, map: UI.panelMap, journal: UI.panelJournal, shop: UI.panelShop, menu: UI.panelMenu, saves: UI.panelSaves, settings: UI.panelSettings, help: UI.panelHelp };
    const b = builders[name];
    if (!b || (!s && !['settings', 'saves', 'help', 'menu'].includes(name))) return;
    const [title, html, mount] = b();
    UI.modal(title, html, { name, onMount: mount });
  };

  UI.meter = function (label, v, color, center) {
    const val = Math.round(v);
    if (center) {
      const w = Math.abs(val) / 2;
      const left = val >= 0 ? 50 : 50 - w;
      return `<div class="meter"><span>${label}</span><div class="track"><div class="mid"></div><i style="left:${left}%;width:${w}%;background:${val >= 0 ? color : 'var(--bad)'}"></i></div><span>${val}</span></div>`;
    }
    return `<div class="meter"><span>${label}</span><div class="track"><i style="left:0;width:${U.clamp(val, 0, 100)}%;background:${color}"></i></div><span>${val}</span></div>`;
  };

  UI.panelChar = function () {
    const s = UI.state, p = s.player, cap = E.cap(s);
    const html = `
      <div class="item"><div class="top"><b>${esc(p.name)}</b><span class="badge">Lv ${p.level}</span><span class="badge pink">${esc(D.MODES[s.settings.mode].label)}</span><span class="badge">${esc(E.diff(s).label)}</span></div>
        <div class="meta">${esc([p.age, p.gender, p.pronouns, p.role].filter(Boolean).join(' · '))}${p.appearance ? '<br>' + esc(p.appearance) : ''}</div>
        ${UI.meter('XP', 100 * p.xp / E.xpNeeded(p.level), 'var(--accent2)')}
        <div class="meta">HP ${Math.round(p.hp)}/${p.maxHp} · Energy ${Math.round(p.energy)}/${p.maxEnergy} · AC ${E.ac(s)} · ${esc(E.money(s, p.money))} · Rep ${p.rep}</div>
      </div>
      <div class="section"><h4>Stats ${p.statPoints > 0 ? `<span class="badge pink">${p.statPoints} point${p.statPoints > 1 ? 's' : ''} to spend</span>` : ''}</h4>
        <div class="char-stats">${D.STATS.map((st) => {
          const need = 10 + p.stats[st] * 3;
          const bonus = E.statVal(s, st) - p.stats[st];
          return `<div class="char-stat"><div class="top"><span>${D.STAT_NAMES[st]}</span>${p.statPoints > 0 && p.stats[st] < cap ? `<button class="btn small" data-spend="${st}">+1</button>` : ''}</div>
            <div class="v">${p.stats[st]}${bonus ? `<small style="color:var(--good);font-size:.55em"> ${U.sign(bonus)}</small>` : ''} <small style="color:var(--muted);font-size:.55em">${U.sign(U.mod(E.statVal(s, st)))}</small></div>
            <div class="train" title="Training progress"><i style="width:${Math.min(100, 100 * (p.trainXp[st] || 0) / need)}%"></i></div></div>`;
        }).join('')}</div>
        <p class="hint">Train at gyms, libraries, studios and other places (the Map shows where). Purple bars show training progress. Stat cap: ${cap}.</p>
      </div>
      <div class="section"><h4>Abilities</h4><div class="list">${p.abilities.map((a) => `<div class="item"><div class="top"><b>✨ ${esc(a.name)}</b><span class="badge">${esc(a.kind)}</span><span class="badge">${D.STAT_NAMES[a.stat]}</span><span class="badge">rank ${a.rank}</span></div><div class="acts"><button class="btn small" data-useab="${a.id}">Use</button>${s.settings.cheats ? `<button class="btn small" data-rankab="${a.id}">Rank +1</button>` : ''}</div></div>`).join('') || '<p class="hint">No abilities.</p>'}</div>
        ${s.settings.cheats || s.settings.mode === 'sandbox' ? `<div class="row" style="margin-top:.5em"><input class="input grow" id="new-ab" placeholder="Learn a new ability…" maxlength="40"><button class="btn" id="new-ab-btn">Learn</button></div>` : ''}
      </div>
      <div class="section"><h4>Equipment</h4><div class="meta">🗡️ ${esc(p.equipped.weapon ? p.equipped.weapon.name : 'Bare hands')} · 🛡️ ${esc(p.equipped.armor ? p.equipped.armor.name : 'No armor')}</div></div>
      ${s.settings.cheats ? `<div class="section"><h4>Cheats</h4><div class="row">
        <button class="btn small" data-cheat="/max">⚡ Max all stats</button>
        <button class="btn small" data-cheat="/points 5">+5 stat points</button>
        <button class="btn small" data-cheat="/money ${E.genre(s).startMoney * 10}">💰 Money</button>
        <button class="btn small" data-cheat="/heal">💚 Full heal</button>
        <button class="btn small" data-cheat="/xp 200">+200 XP</button>
        <button class="btn small" data-cheat="/autowin">${s.settings.autoWin ? '✅' : '⬜'} Always succeed</button>
        <button class="btn small" data-cheat="/energy">${s.settings.infiniteEnergy ? '✅' : '⬜'} Infinite energy</button>
        <button class="btn small" data-cheat="/unlimited">${s.settings.unlimited ? '✅' : '⬜'} Stat cap 99</button>
      </div></div>` : ''}`;
    return ['Character', html, (b) => {
      $$('[data-spend]', b).forEach((x) => x.onclick = () => { E.spendPoint(s, x.dataset.spend); UI.renderHUD(); UI.autosave(); UI.openPanel('char'); });
      $$('[data-useab]', b).forEach((x) => x.onclick = () => { const a = p.abilities.find((y) => y.id === x.dataset.useab); UI.closeModal(); UI.act({ type: 'ability', abilityId: a.id, label: `Use ${a.name}` }); });
      $$('[data-rankab]', b).forEach((x) => x.onclick = () => { const a = p.abilities.find((y) => y.id === x.dataset.rankab); a.rank = Math.min(10, a.rank + 1); UI.autosave(); UI.openPanel('char'); });
      $$('[data-cheat]', b).forEach((x) => x.onclick = () => { E.turn(s, x.dataset.cheat); UI.renderStory(); UI.renderHUD(); UI.renderChoices(E.choices(s)); UI.autosave(); UI.openPanel('char'); });
      const nb = $('#new-ab-btn', b);
      if (nb) nb.onclick = () => { const v = $('#new-ab', b).value.trim(); if (!v) return; p.abilities.push(E.inferAbility({ name: v, rank: 1 })); UI.autosave(); UI.toast(`Learned ${v}!`); UI.openPanel('char'); };
    }];
  };

  UI.panelPeople = function () {
    const s = UI.state;
    const met = s.npcs.filter((n) => n.met).sort((a, b) => (D.STAGE_INDEX[b.stage] - D.STAGE_INDEX[a.stage]) || (b.aff - a.aff));
    const here = E.npcsHere(s).filter((n) => !n.met);
    const topicLabel = (t) => (D.TOPICS[t] ? D.TOPICS[t].label : t);
    const html = (met.length ? `<div class="list">${met.map((n) => {
      const isHere = n.loc === s.loc;
      const stage = E.stageLabel(n);
      const cls = n.hostile ? 'red' : D.STAGE_INDEX[n.stage] >= D.STAGE_INDEX.crush ? 'pink' : D.STAGE_INDEX[n.stage] >= D.STAGE_INDEX.friend ? 'green' : '';
      return `<div class="item"><div class="top"><b>${esc(n.name)} ${esc(n.last || '')}</b><span class="badge ${cls}">${esc(stage)}</span>${isHere ? '<span class="badge green">here</span>' : ''}</div>
        <div class="meta">${n.age} · ${esc(n.pronouns)} · ${esc(n.occupation)}${n.relation ? ' · your ' + esc(n.relation) : ''}<br>${esc(n.look)}, ${esc(n.feature)}.<br>📍 ${esc(E.place(s, n.loc).name)}</div>
        ${UI.meter('Affection', n.aff, 'var(--good)', true)}
        ${n.romanceable && n.role !== 'family' && !n.known.notInterested ? UI.meter('Attraction', n.attr, 'var(--accent)', true) : ''}
        ${UI.meter('Trust', n.trust, 'var(--roll)', true)}
        <div class="meta">${n.known.traits ? `🧠 ${esc(n.traits.map((t) => D.TRAITS[t].label).join(', '))} — ${esc(D.TRAITS[n.traits[0]].note)}<br>` : ''}
          ${n.known.likes.length ? `💚 Likes: ${esc(n.known.likes.map(topicLabel).join(', '))}<br>` : ''}${n.known.dislikes.length ? `💔 Dislikes: ${esc(n.known.dislikes.map(topicLabel).join(', '))}<br>` : ''}
          ${n.known.notInterested ? '🚫 Not romantically interested in you<br>' : ''}${n.flags.dates ? `🌹 Dates: ${n.flags.dates}` : ''}</div>
        <div class="acts">${isHere ? `<button class="btn small" data-talk="${n.id}">💬 Talk</button>` : `<button class="btn small" data-goto="${n.loc}">🚶 Go to ${esc(E.place(s, n.loc).name)}</button><button class="btn small" data-text="${n.id}">📱 ${E.genre(s).canText ? 'Text' : 'Send word'}</button>`}</div>
      </div>`;
    }).join('')}</div>` : '<p class="hint">You haven\'t met anyone yet. Go somewhere social and "meet someone new".</p>') +
      (here.length ? `<div class="section"><h4>Strangers here</h4><div class="list">${here.map((n) => `<div class="item"><div class="top"><b>${esc(U.cap(U.aOrAn(n.occupation)))}</b></div><div class="meta">${esc(n.look)}</div><div class="acts"><button class="btn small" data-talk="${n.id}">👋 Introduce yourself</button></div></div>`).join('')}</div></div>` : '');
    return ['People', html, (b) => {
      $$('[data-talk]', b).forEach((x) => x.onclick = () => { const n = E.npc(s, x.dataset.talk); UI.closeModal(); UI.act({ type: 'talk', npcId: n.id, label: n.met ? `Talk to ${n.name}` : `Introduce yourself` }); });
      $$('[data-goto]', b).forEach((x) => x.onclick = () => { const pl = E.place(s, x.dataset.goto); UI.closeModal(); UI.act({ type: 'travel', placeKey: pl.key, label: `Go to ${pl.name}` }); });
      $$('[data-text]', b).forEach((x) => x.onclick = () => { const n = E.npc(s, x.dataset.text); UI.closeModal(); UI.act({ type: 'text', npcId: n.id, label: `Message ${n.name}` }); });
    }];
  };

  UI.itemDesc = function (s, it) {
    switch (it.kind) {
      case 'heal': return `Restores ${it.value || 30} HP`;
      case 'energy': return `Restores ${it.value || 30} energy`;
      case 'weapon': return `Weapon: +${it.value || 0} to hit, ${it.dmg || '1d6'} damage`;
      case 'armor': return `Armor: +${it.value || 0} AC${it.bonus ? ', ' + Object.entries(it.bonus).map(([k, v]) => `${D.STAT_NAMES[k]} +${v}`).join(', ') : ''}`;
      case 'trinket': return 'Passive: ' + Object.entries(it.bonus || {}).map(([k, v]) => `${D.STAT_NAMES[k]} +${v}`).join(', ');
      case 'gift': return 'Gift' + (it.tags ? ' · ' + it.tags.map((t) => (D.TOPICS[t] ? D.TOPICS[t].label : t)).join(', ') : '');
      case 'ring': return 'For proposing 💍';
      default: return 'Item';
    }
  };

  UI.panelInv = function () {
    const s = UI.state, p = s.player;
    const npc = E.focusNpc(s) || E.npcsHere(s).find((n) => n.met);
    const html = `<div class="meta" style="margin-bottom:.6em">💰 ${esc(E.money(s, p.money))}</div>` + (p.inventory.length ? `<div class="list">${p.inventory.map((it, i) => `
      <div class="item"><div class="top"><b>${esc(it.name)}${it.qty > 1 ? ' ×' + it.qty : ''}</b>${p.equipped.weapon === it || p.equipped.armor === it ? '<span class="badge green">equipped</span>' : ''}</div>
        <div class="meta">${esc(UI.itemDesc(s, it))}</div>
        <div class="acts">
          ${['heal', 'energy'].includes(it.kind) ? `<button class="btn small" data-use="${i}">Use</button>` : ''}
          ${['weapon', 'armor'].includes(it.kind) && p.equipped[it.kind] !== it ? `<button class="btn small" data-use="${i}">Equip</button>` : ''}
          ${npc && ['gift', 'ring', 'heal', 'energy', 'trinket'].includes(it.kind) ? `<button class="btn small" data-give="${i}">🎁 Give to ${esc(npc.name)}</button>` : ''}
          ${E.place(s).tags.includes('shop') ? `<button class="btn small" data-sell="${i}">Sell</button>` : ''}
        </div></div>`).join('')}</div>` : '<p class="hint">Your bag is empty. Shops sell gifts, gear and potions.</p>');
    return ['Inventory', html, (b) => {
      $$('[data-use]', b).forEach((x) => x.onclick = () => { const it = p.inventory[+x.dataset.use]; UI.closeModal(); UI.act({ type: 'use', itemName: it.name, label: `${it.kind === 'weapon' || it.kind === 'armor' ? 'Equip' : 'Use'} ${it.name}` }); });
      $$('[data-give]', b).forEach((x) => x.onclick = () => { const it = p.inventory[+x.dataset.give]; UI.closeModal(); UI.act({ type: 'gift', itemName: it.name, npcId: npc.id, label: `Give ${it.name} to ${npc.name}` }); });
      $$('[data-sell]', b).forEach((x) => x.onclick = () => { const it = p.inventory[+x.dataset.sell]; UI.closeModal(); UI.act({ type: 'sell', itemName: it.name, label: `Sell ${it.name}` }); });
    }];
  };

  UI.placeIcons = function (pl) {
    const icons = [];
    if (pl.tags.includes('home')) icons.push('🏠');
    if (pl.tags.includes('date')) icons.push('💘');
    if (pl.tags.includes('social')) icons.push('🗣️');
    if (pl.tags.includes('shop')) icons.push('🛍️');
    if (pl.tags.includes('work')) icons.push('💼');
    if (pl.tags.includes('heal')) icons.push('💚');
    if (pl.tags.includes('danger')) icons.push('⚠️');
    if (pl.tags.includes('lair')) icons.push('☠️');
    return icons.join(' ');
  };

  UI.panelMap = function () {
    const s = UI.state;
    const places = s.places.filter((p) => !p.hidden || s.world.lairUnlocked);
    const html = `<p class="hint">💘 date spot · 🗣️ social · 🛍️ shop · 💼 work · 💚 healing · ⚠️ danger · 🏋️ training</p><div class="list">${places.map((pl) => {
      const people = s.npcs.filter((n) => n.met && n.loc === pl.key);
      const train = pl.tags.filter((t) => t.startsWith('train-')).map((t) => D.STAT_NAMES[t.slice(6)]);
      const quest = s.quests.some((q) => !q.done && q.place === pl.key);
      return `<div class="item"><div class="top"><b>${esc(pl.name)}</b><span>${UI.placeIcons(pl)}</span>${pl.key === s.loc ? '<span class="badge green">you are here</span>' : ''}${quest ? '<span class="badge pink">quest</span>' : ''}</div>
        <div class="meta">${esc(pl.desc)}${train.length ? `<br>🏋️ Train: ${esc(train.join(', '))}` : ''}${people.length ? `<br>👥 ${esc(people.map((n) => n.name).join(', '))}` : ''}</div>
        ${pl.key !== s.loc ? `<div class="acts"><button class="btn small" data-go="${pl.key}">Go</button></div>` : ''}</div>`;
    }).join('')}</div>`;
    return [`Map — ${s.world.location}`, html, (b) => {
      $$('[data-go]', b).forEach((x) => x.onclick = () => { const pl = E.place(s, x.dataset.go); UI.closeModal(); UI.act({ type: 'travel', placeKey: pl.key, label: `Go to ${pl.name}` }); });
    }];
  };

  UI.panelJournal = function () {
    const s = UI.state, gs = EV.goalStatus(s);
    const active = s.quests.filter((q) => !q.done), done = s.quests.filter((q) => q.done);
    const html = `
      <div class="item"><div class="top"><b>🎯 ${esc(s.goal.text)}</b>${s.goal.done ? '<span class="badge green">complete</span>' : s.goal.failed ? '<span class="badge red">time\'s up</span>' : ''}</div>
        ${s.goal.type !== 'none' ? UI.meter('Progress', gs.pct * 100, 'var(--accent)') : ''}
        <div class="meta">${esc(gs.text)}${s.goal.deadline ? `<br>⌛ Deadline: day ${s.goal.deadline} (today is day ${s.time.day})` : ''}</div>
        <div class="acts"><button class="btn small" id="change-goal">Change goal</button></div></div>
      ${active.length ? `<div class="section"><h4>Active quests</h4><div class="list">${active.map((q) => `<div class="item"><div class="top"><b>📜 ${esc(q.title)}</b><span class="badge">${q.have}/${q.need}</span></div><div class="meta">${esc(q.desc)}<br>Reward: ${esc(E.money(s, q.reward.money))}, ${q.reward.xp} XP</div></div>`).join('')}</div></div>` : ''}
      ${done.length ? `<div class="section"><h4>Completed</h4><div class="meta">${done.map((q) => '✅ ' + esc(q.title)).join('<br>')}</div></div>` : ''}
      <div class="section"><h4>Your story so far</h4><div class="meta">
        📍 ${esc(s.world.location)} (${esc(E.genre(s).label)}) · ${esc(D.MODES[s.settings.mode].label)} · ${esc(E.diff(s).label)}${s.settings.nsfw ? ' · 18+' : ''}<br>
        📅 ${esc(E.timeLabel(s))} · 🌹 ${s.stats.dates} dates · 💋 ${s.stats.kisses} kisses · ⚔️ ${s.stats.wins} victories · 👥 ${s.npcs.filter((n) => n.met).length} people met
        ${s.world.scenario ? `<br>📝 ${esc(s.world.scenario)}` : ''}</div></div>`;
    return ['Journal', html, (b) => {
      $('#change-goal', b).onclick = () => {
        const goals = EV.goalsForMode(s.settings.mode);
        UI.modal('Change goal', `<select class="input" id="ng">${goals.map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join('')}</select><input class="input" id="ngt" style="margin-top:.5em" placeholder="Custom goal text (if custom)"><div class="row" style="margin-top:1em"><button class="btn primary grow" id="ngo">Set goal</button></div>`, {
          onMount: (bb) => {
            $('#ngo', bb).onclick = () => {
              let type = $('#ng', bb).value, text = type === 'custom' ? $('#ngt', bb).value.trim() : EV.GOALS[type].label;
              if (type === 'custom') type = text ? EV.classifyCustomGoal(text) : 'none';
              if (type === 'villain' && $('#ng', bb).value !== 'custom') text = `Defeat ${s.world.villain}`;
              s.goal = { type, text: text || EV.GOALS.none.label, progress: 0, target: EV.goalTarget(s, type), done: false, failed: false, deadline: 0 };
              UI.autosave(); UI.openPanel('journal');
            };
          },
        });
      };
    }];
  };

  UI.panelShop = function () {
    const s = UI.state, pl = E.place(s);
    if (!pl.tags.includes('shop')) return ['Shop', '<p class="hint">There\'s no shop here. Check the Map for 🛍️ places.</p>', null];
    const items = W.shopItems(s, pl);
    const groups = [['Gifts', 'gift'], ['Healing & energy', 'heal energy'], ['Gear', 'weapon armor'], ['Style & charms', 'trinket'], ['Special', 'ring']];
    const html = `<div class="meta">💰 You have ${esc(E.money(s, s.player.money))}</div>` + groups.map(([label, kinds]) => {
      const list = items.filter((i) => kinds.split(' ').includes(i.kind));
      if (!list.length) return '';
      return `<div class="section"><h4>${label}</h4><div class="list">${list.map((it) => { const price = W.priceOf(s, it); return `<div class="item"><div class="top"><b>${esc(it.name)}</b><span class="badge">${esc(E.money(s, price))}</span></div><div class="meta">${esc(UI.itemDesc(s, it))}</div><div class="acts"><button class="btn small" data-buy="${esc(it.name)}" ${s.player.money < price ? 'disabled' : ''}>Buy</button></div></div>`; }).join('')}</div></div>`;
    }).join('');
    return [`🛍️ ${pl.name}`, html, (b) => {
      $$('[data-buy]', b).forEach((x) => x.onclick = () => {
        const ctx = new E.Ctx(s);
        E.buy(ctx, x.dataset.buy);
        E.commit(s, ctx);
        UI.appendEntries(ctx.out);
        UI.renderHUD(); UI.autosave(); UI.openPanel('shop');
      });
    }];
  };

  UI.panelMenu = function () {
    const s = UI.state;
    const html = `<div class="list">
      <button class="btn" data-m="saves">💾 Save / Load</button>
      ${s && (!UI.limited || O.configured()) ? `<button class="btn" data-m="ai">${s.settings.online && O.configured() ? `✨ AI narration: ON · ${esc(O.label())}` : `📴 AI narration: OFF${O.configured() ? ` (tap to use ${esc(O.label())})` : ' (tap to set up)'}`}</button>` : ''}
      <button class="btn" data-m="settings">⚙️ Settings${UI.limited && !O.configured() ? '' : ' &amp; AI narrator'}</button>
      <button class="btn" data-m="help">❓ How to play</button>
      ${s ? `<button class="btn" data-m="copycode">📋 Copy save code (move to another device)</button>` : ''}
      <button class="btn" data-m="pastecode">📥 Paste a save code</button>
      ${s && !UI.limited ? `<button class="btn" data-m="export">⬇️ Export this game (file)</button>` : ''}
      <button class="btn" data-m="import">⬆️ Import a saved game (file)</button>
      ${s ? `<button class="btn" data-m="title">🏠 Back to title</button>` : ''}
      <button class="btn danger" data-m="new">✨ New story</button>
    </div><input type="file" id="import-file" accept=".json,application/json" class="hidden">`;
    return ['Menu', html, (b) => {
      $$('[data-m]', b).forEach((x) => x.onclick = async () => {
        const m = x.dataset.m;
        if (m === 'saves' || m === 'settings' || m === 'help') return UI.openPanel(m);
        if (m === 'ai') {
          if (!O.configured()) return UI.openPanel('settings');
          s.settings.online = !s.settings.online;
          UI.autosave(); UI.renderHUD();
          UI.toast(s.settings.online ? `AI narration on: ${O.label()}` : 'AI narration off — using the offline storyteller.');
          return UI.openPanel('menu');
        }
        if (m === 'export') return UI.exportState();
        if (m === 'copycode') return UI.copySaveCode();
        if (m === 'pastecode') return UI.pasteSaveCodePanel();
        if (m === 'import') return $('#import-file', b).click();
        if (m === 'title') { UI.autosave(); UI.closeModal(); return UI.renderTitle(); }
        if (m === 'new') { if (!s || await UI.confirm('Start a new story?', 'Your current game is autosaved and can be continued later from Save / Load (until another game overwrites the autosave — save it to a slot to keep it).', 'New story')) { if (s) UI.Saves.save('prev', s, 'Previous game'); UI.closeModal(); UI.startSetup(true); } }
      });
      $('#import-file', b).onchange = (e) => UI.importFile(e.target.files[0]);
    }];
  };

  /* ----- Save codes: plain text you can copy/paste between phone and computer (no files needed) ----- */
  const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  UI.makeSaveCode = async function (state) {
    const json = JSON.stringify({ nsim: 1, state });
    const bytes = new TextEncoder().encode(json);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        return 'NSIM1.' + toB64(new Uint8Array(buf));
      } catch (e) { /* fall through */ }
    }
    return 'NSIM0.' + toB64(bytes);
  };
  UI.readSaveCode = async function (code) {
    const t = String(code || '').trim().replace(/\s+/g, '');
    let json;
    if (/^[{\[]/.test(String(code).trim())) json = String(code).trim();
    else if (t.startsWith('NSIM1.')) {
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser can\'t open compressed save codes — update it, or use a file.');
      json = await new Response(new Blob([fromB64(t.slice(6))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } else if (t.startsWith('NSIM0.')) json = new TextDecoder().decode(fromB64(t.slice(6)));
    else throw new Error('That doesn\'t look like an N-Sim save code.');
    const data = JSON.parse(json);
    return data.state || data;
  };
  UI.copySaveCode = async function () {
    const code = await UI.makeSaveCode(UI.state);
    let copied = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(code); copied = true; } } catch (e) { copied = false; }
    UI.modal('Save code', `<p class="hint">${copied ? '✅ Copied! ' : ''}Paste this code into N-Sim on any device (Menu → Paste a save code) to continue there. Keep it somewhere safe — a note or a message to yourself — as a backup.</p>
      <textarea class="input code-box" id="code-out" readonly>${esc(code)}</textarea>
      <div class="row" style="margin-top:.6em"><button class="btn primary grow" id="code-copy">📋 Copy</button></div>
      <p class="hint">${Math.round(code.length / 1024)} KB of text.</p>`, {
      onMount: (b) => {
        const ta = $('#code-out', b);
        $('#code-copy', b).onclick = async () => {
          ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
          let ok = false;
          try { if (navigator.clipboard) { await navigator.clipboard.writeText(ta.value); ok = true; } } catch (e) { ok = false; }
          if (!ok) { try { ok = document.execCommand('copy'); } catch (e) { ok = false; } }
          UI.toast(ok ? 'Copied.' : 'Select all the text and copy it.');
        };
      },
    });
  };
  UI.pasteSaveCodePanel = function () {
    UI.modal('Paste a save code', `<p class="hint">Paste a save code from Menu → Copy save code (on this or another device).</p>
      <textarea class="input code-box" id="code-in" placeholder="NSIM1.…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
      <div class="row" style="margin-top:.6em"><button class="btn primary grow" id="code-load">Load game</button></div>
      <p class="hint" id="code-status"></p>`, {
      onMount: (b) => {
        $('#code-load', b).onclick = async () => {
          const st = $('#code-status', b);
          try {
            const state = await UI.readSaveCode($('#code-in', b).value);
            if (!UI.validateSave(state)) throw new Error('That code didn\'t contain a valid game.');
            if (UI.state) UI.Saves.save('prev', UI.state, 'Previous game');
            UI.loadState(state);
            UI.autosave();
            UI.toast('Game loaded.');
          } catch (err) { st.textContent = '❌ ' + (err.message || 'Could not read that code.'); }
        };
      },
    });
  };

  UI.exportState = function () {
    const s = UI.state;
    const blob = new Blob([JSON.stringify({ nsim: 1, savedAt: Date.now(), state: s })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nsim-${(s.player.name || 'game').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-day${s.time.day}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    UI.toast('Saved to your downloads.');
  };
  UI.importFile = function (file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      const data = safeJSON(r.result);
      const st = data && (data.state || data);
      if (!UI.validateSave(st)) { UI.toast('That file isn\'t an N-Sim save.'); return; }
      UI.loadState(st);
      UI.toast('Game loaded.');
    };
    r.readAsText(file);
  };

  UI.panelSaves = function () {
    const s = UI.state;
    const all = UI.Saves.all();
    const slots = ['auto', 'prev', '1', '2', '3', '4', '5', '6'];
    const html = `<div class="list">${slots.map((k) => {
      const sv = all[k];
      if ((k === 'auto' || k === 'prev') && !sv) return '';
      return `<div class="item"><div class="top"><b>${esc(sv ? sv.name : 'Empty slot ' + k)}</b>${sv ? `<span class="badge">${new Date(sv.savedAt).toLocaleString()}</span>` : ''}</div>
        ${sv ? `<div class="meta">${esc(sv.summary)}</div>` : ''}
        <div class="acts">${s && k !== 'auto' ? `<button class="btn small" data-save="${k}">Save here</button>` : ''}${sv ? `<button class="btn small" data-load="${k}">Load</button>` : ''}${sv && k !== 'auto' ? `<button class="btn small danger" data-del="${k}">Delete</button>` : ''}</div></div>`;
    }).join('')}</div><p class="hint">Saves live in this browser${UI.limited ? ' — and in this claude.ai preview they may not last' : ''}. To back up or move a game to another device, use Menu → <b>Copy save code</b>${UI.limited ? '' : ' or Export'}.</p>`;
    return ['Save / Load', html, (b) => {
      $$('[data-save]', b).forEach((x) => x.onclick = () => { if (UI.Saves.save(x.dataset.save, s, `${s.player.name} — Day ${s.time.day}`)) UI.toast('Saved.'); UI.openPanel('saves'); });
      $$('[data-load]', b).forEach((x) => x.onclick = () => { const st = UI.Saves.load(x.dataset.load); UI.loadState(U.deepClone(st)); UI.toast('Loaded.'); });
      $$('[data-del]', b).forEach((x) => x.onclick = async () => { if (await UI.confirm('Delete save?', 'This can\'t be undone.', 'Delete')) { UI.Saves.remove(x.dataset.del); } UI.openPanel('saves'); });
    }];
  };

  UI.panelSettings = function () {
    const s = UI.state, cfg = O.config();
    const html = `
      <div class="section"><h4>Display</h4>
        <div class="row"><label class="grow">Theme</label><select class="input" style="width:auto" id="pf-theme"><option value="dark" ${UI.prefs.theme === 'dark' ? 'selected' : ''}>Dark</option><option value="light" ${UI.prefs.theme === 'light' ? 'selected' : ''}>Light</option></select></div>
        <div class="row" style="margin-top:.5em"><label class="grow">Text size</label><input type="range" min="14" max="24" value="${UI.prefs.textSize}" id="pf-size"></div>
        <div class="toggle"><input type="checkbox" id="pf-type" ${UI.prefs.typewriter ? 'checked' : ''}><label for="pf-type"><b>Typewriter effect</b><span class="hint">Tap the story to skip.</span></label></div>
        <div class="toggle"><input type="checkbox" id="pf-wrap" ${UI.prefs.wrapChoices ? 'checked' : ''}><label for="pf-wrap"><b>Show all choices at once</b><span class="hint">Wrap suggestion buttons instead of scrolling sideways.</span></label></div>
      </div>
      ${s ? `<div class="section"><h4>This game</h4>
        <div class="row"><label class="grow">Difficulty</label><select class="input" style="width:auto" id="gs-diff">${Object.entries(D.DIFFICULTY).map(([id, d]) => `<option value="${id}" ${s.settings.difficulty === id ? 'selected' : ''}>${d.label}</option>`).join('')}</select></div>
        <div class="toggle"><input type="checkbox" id="gs-nsfw" ${s.settings.nsfw ? 'checked' : ''}><label for="gs-nsfw"><b>🔞 Mature mode (18+)</b></label></div>
        <div class="toggle"><input type="checkbox" id="gs-poly" ${s.settings.poly ? 'checked' : ''}><label for="gs-poly"><b>Open relationships</b></label></div>
        <div class="toggle"><input type="checkbox" id="gs-cheats" ${s.settings.cheats ? 'checked' : ''}><label for="gs-cheats"><b>Cheats allowed</b></label></div>
        <div class="toggle"><input type="checkbox" id="gs-online" ${s.settings.online ? 'checked' : ''} ${O.configured() ? '' : 'disabled'}><label for="gs-online"><b>✨ Use AI narration</b><span class="hint">${O.configured() ? `Using ${esc(O.label())}. Falls back to offline narration automatically if anything fails.` : UI.limited ? 'Not available in this view — see below.' : 'Set up a narrator below first.'}</span></label></div>
      </div>` : ''}
      ${UI.limited ? UI.claudeAiSection(cfg) : `<div class="section"><h4>AI narration (optional)</h4>
        <p class="hint">The game is fully playable offline. An AI narrator writes richer scenes and understands anything you type — the rules, dice and numbers stay exactly the same. Pick a paid cloud model or a <b>free model that runs on your own device</b>.</p>
        <label class="field" for="ai-provider">Narrator</label>
        <select class="input" id="ai-provider">${Object.entries(O.PROVIDERS).filter(([, pv]) => !pv.artifactOnly).map(([id, pv]) => `<option value="${id}" ${cfg.provider === id ? 'selected' : ''}>${esc(pv.label)}</option>`).join('')}</select>
        <div id="ai-fields">${UI.aiFields(cfg)}</div>
        <div class="row" style="margin-top:.7em"><button class="btn primary grow" id="api-save">Save</button><button class="btn grow" id="api-test">Test narrator</button>${cfg.provider === 'claude' && cfg.apiKey ? '<button class="btn danger" id="api-clear">Remove key</button>' : ''}</div>
        <p class="hint" id="api-status"></p>
      </div>`}`;
    return ['Settings', html, (b) => {
      $('#pf-theme', b).onchange = (e) => { UI.prefs.theme = e.target.value; UI.savePrefs(); };
      $('#pf-size', b).oninput = (e) => { UI.prefs.textSize = +e.target.value; UI.savePrefs(); };
      $('#pf-type', b).onchange = (e) => { UI.prefs.typewriter = e.target.checked; UI.savePrefs(); };
      $('#pf-wrap', b).onchange = (e) => { UI.prefs.wrapChoices = e.target.checked; UI.savePrefs(); };
      if (s) {
        $('#gs-diff', b).onchange = (e) => { s.settings.difficulty = e.target.value; UI.autosave(); UI.toast('Difficulty: ' + D.DIFFICULTY[e.target.value].label); };
        $('#gs-nsfw', b).onchange = async (e) => { if (e.target.checked && !(await UI.ageGate())) { UI.openPanel('settings'); return; } s.settings.nsfw = e.target.checked; UI.autosave(); UI.openPanel('settings'); };
        $('#gs-poly', b).onchange = (e) => { s.settings.poly = e.target.checked; UI.autosave(); };
        $('#gs-cheats', b).onchange = (e) => { s.settings.cheats = e.target.checked; UI.autosave(); };
        $('#gs-online', b).onchange = (e) => { s.settings.online = e.target.checked; UI.autosave(); UI.renderHUD(); };
      }
      if (!UI.limited) UI.bindAiFields(b);
      else if (O.configured()) UI.bindClaudeAiFields(b);
      const clr = $('#api-clear', b);
      if (clr) clr.onclick = () => { O.saveConfig({ apiKey: '' }); if (s) s.settings.online = false; UI.toast('Key removed.'); UI.openPanel('settings'); UI.renderHUD(); };
    }];
  };

  /** Settings inside claude.ai: Claude is the only narrator that can connect there. */
  UI.claudeAiSection = function (cfg) {
    const st = O.sampleState;
    const fullVersion = 'Other narrators (Google Gemini, free local models, your own API key) and saves that always last need the full version — see <b>How to play</b>.';
    if (st === 'ready') return `<div class="section"><h4>AI narration — Claude</h4>
        <p class="hint">Claude can narrate this game right here: it writes the scenes and understands anything you type, while the rules, dice and numbers stay exactly the same. <b>No API key needed</b> — it uses your own Claude plan's usage, like chatting with Claude. The first time, claude.ai asks you to allow it.</p>
        <label class="field" for="ai-tier">Speed</label>
        <select class="input" id="ai-tier">${O.CLAUDEAI_TIERS.map((t) => `<option value="${t.id}" ${cfg.claudeaiTier === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
        <p class="hint">Balanced and Best think before they write, so turns take longer and can use more of your plan's usage. A Stop button appears while Claude works.</p>
        <div class="row" style="margin-top:.7em"><button class="btn grow" id="api-test">Test Claude</button></div>
        <p class="hint" id="api-status"></p>
        <p class="hint">If a turn fails or you press Stop, that turn uses offline narration. ${fullVersion}</p>
      </div>`;
    const why = st === 'checking' ? 'Checking whether Claude can narrate here…'
      : st === 'off' ? `${esc(O.sampleOffReason)}. The game uses the built-in offline storyteller (the full game).`
      : 'This copy runs inside claude.ai. Claude narration isn\'t available in this view, and pages here can\'t connect to outside AI services, so it uses the built-in offline storyteller (the full game).';
    return `<div class="section"><h4>AI narration</h4><div class="warnbox">${why}</div><p class="hint">${fullVersion}</p></div>`;
  };
  UI.bindClaudeAiFields = function (b) {
    const tier = $('#ai-tier', b);
    if (tier) tier.onchange = () => { O.saveConfig({ claudeaiTier: tier.value }); UI.renderHUD(); UI.toast(`Claude speed: ${O.label().replace(/^Claude · /, '')}`); };
    const test = $('#api-test', b);
    if (test) test.onclick = () => UI.testNarrator($('#api-status', b), test);
  };

  /** Ask the narrator for a short sample scene and show how it went. */
  UI.testNarrator = async function (st, btn) {
    const s = UI.state;
    if (!O.configured()) { st.textContent = '⚠️ Finish setting up this narrator first.'; return; }
    const t0 = Date.now();
    let text = 'Asking the narrator for a sample scene';
    const draw = () => { st.textContent = `${text}… ${Math.round((Date.now() - t0) / 1000)}s`; };
    O.statusHandler = (t) => { text = t; draw(); };
    draw();
    const tick = setInterval(draw, 1000);
    if (btn) btn.disabled = true;
    try {
      const probe = E.newGame({ mode: 'sandbox', location: 'Paris', player: { name: 'Test' } });
      const data = await O.call(O.buildPrompt(probe, 'look around', { entries: [] }, null));
      clearInterval(tick);
      st.innerHTML = `✅ Works! (${((Date.now() - t0) / 1000).toFixed(1)}s) Sample: <i>${esc(String(data.narration || '').slice(0, 160))}…</i>`;
      if (s && !s.settings.online) { s.settings.online = true; UI.autosave(); UI.renderHUD(); UI.toast('AI narration turned on for this game.'); }
    } catch (err) {
      clearInterval(tick);
      st.textContent = '❌ ' + O.describeError(err) + UI.unreachableHint(err);
      if (err && err.permanent) { UI.renderHUD(); UI.renderTitleOnline(); }
    }
    O.statusHandler = null;
    if (btn) btn.disabled = false;
  };

  /** Settings fields for the chosen narrator. */
  UI.aiFields = function (cfg) {
    const timeField = `<label class="field" for="ai-timeout">Max wait per turn (seconds)</label><input class="input" id="ai-timeout" type="number" min="20" max="900" value="${cfg.localTimeout}"><p class="hint">${cfg.provider === 'cloud' ? 'Busy free tiers can be slow at times.' : 'Local models on a laptop CPU can take a while.'} Turns that run out of time use offline narration.</p>`;
    const modelPicker = (placeholder) => `
      <label class="field" for="ai-lmodel">Model</label>
      <div class="row"><input class="input grow" id="ai-lmodel" list="ai-models" placeholder="${esc(placeholder)}" value="${esc(cfg.localModel)}"><button class="btn" id="ai-find">Find models</button></div>
      <datalist id="ai-models"></datalist>`;
    if (cfg.provider === 'claude') {
      return `
        <p class="hint">Best writing. Add a Claude API key from <a href="https://console.anthropic.com/" target="_blank" rel="noopener">console.anthropic.com</a>. The key is stored only in this browser and sent only to Anthropic's API; usage is billed to your Anthropic account.</p>
        <label class="field" for="api-key">API key</label>
        <input class="input" id="api-key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(cfg.apiKey)}">
        <label class="field" for="api-model">Model</label>
        <select class="input" id="api-model">${O.MODELS.map((m) => `<option value="${m.id}" ${cfg.model === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
        <label class="field" for="api-effort">Response depth</label>
        <select class="input" id="api-effort">${[['low', 'Quick (recommended)'], ['medium', 'Balanced'], ['high', 'Thoughtful (slower)']].map(([v, l]) => `<option value="${v}" ${cfg.effort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    }
    if (cfg.provider === 'cloud') {
      const pr = O.cloudPreset(cfg.cloudPreset);
      return `
        <label class="field" for="ai-preset">Service</label>
        <select class="input" id="ai-preset">${O.CLOUD_PRESETS.map((x) => `<option value="${x.id}" ${x.id === pr.id ? 'selected' : ''}>${esc(x.label)}${x.free ? ' — free tier' : ''}</option>`).join('')}</select>
        <p class="hint">${esc(pr.note)}${pr.keyUrl ? ` Get a key: <a href="${esc(pr.keyUrl)}" target="_blank" rel="noopener">${esc(pr.keyUrl.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a>` : ''}</p>
        ${pr.id === 'custom' ? `<label class="field" for="ai-curl">Base URL</label><input class="input" id="ai-curl" placeholder="https://…/v1" value="${esc(cfg.cloudUrl)}">` : ''}
        <label class="field" for="ai-ckey">API key</label>
        <input class="input" id="ai-ckey" type="password" autocomplete="off" placeholder="Paste your ${esc(pr.label)} key" value="${esc(cfg.localKey)}">
        ${modelPicker(pr.hint)}
        <p class="hint">Press <b>Find models</b> after pasting your key to see what your account can use. Free tiers have daily/minute limits; when you hit one, that turn simply uses offline narration. Your key is stored only in this browser and sent only to ${esc(pr.id === 'custom' ? 'that service' : pr.label)}.</p>
        ${timeField}`;
    }
    if (cfg.provider === 'ollama') {
      return `
        <div class="warnbox"><b>Free, private, works without internet.</b> Runs on your Windows, Mac or Linux computer.
          <ol class="steps-list">
            <li>Install Ollama from <a href="https://ollama.com/download" target="_blank" rel="noopener">ollama.com</a>.</li>
            <li>Get a model — in a terminal run <code>ollama pull llama3.2</code> (small &amp; quick) or <code>ollama pull qwen2.5:7b</code> / <code>ollama pull gemma3</code> (better stories, need ~8 GB RAM).</li>
            <li>Let the game connect: quit Ollama, then start it with <code>OLLAMA_ORIGINS="*" ollama serve</code><br><small>Windows PowerShell: <code>$env:OLLAMA_ORIGINS="*"; ollama serve</code></small></li>
            <li>Press <b>Find models</b>, pick one, then <b>Save</b> and <b>Test narrator</b>.</li>
          </ol>
          <small><b>Playing on your phone?</b> Phones can't run Ollama, but can use the one on your computer (same Wi-Fi): start it with <code>OLLAMA_HOST=0.0.0.0 OLLAMA_ORIGINS="*" ollama serve</code>, then in the game's folder on the computer run <code>python3 -m http.server 8000</code> and open <code>http://&lt;computer's IP&gt;:8000</code> on your phone. Put <code>http://&lt;computer's IP&gt;:11434</code> below. (Opened from an https address instead, browsers block the connection — for the easiest phone setup, use an online service like Google Gemini.)</small>
        </div>
        <label class="field" for="ai-url">Ollama address</label>
        <input class="input" id="ai-url" placeholder="http://localhost:11434" value="${esc(cfg.ollamaUrl)}">
        ${modelPicker('e.g. llama3.2')}
        ${timeField}`;
    }
    if (cfg.provider === 'openai') {
      return `
        <div class="warnbox"><b>Free, private, works without internet.</b> Works with any app that offers an OpenAI-compatible local server.
          <ol class="steps-list">
            <li><b>LM Studio</b> (<a href="https://lmstudio.ai" target="_blank" rel="noopener">lmstudio.ai</a>): download a model (e.g. Llama 3.2 3B, Qwen 2.5 7B, Gemma 3), open the Developer / server tab, start the server and turn on <b>CORS</b> in its server settings. Address: <code>http://localhost:1234/v1</code>.</li>
            <li><b>llama.cpp</b>: run <code>llama-server -m your-model.gguf</code> and use the address it prints, plus <code>/v1</code>.</li>
            <li><b>Jan, KoboldCpp, LocalAI, vLLM…</b>: use their OpenAI-compatible address (ends in <code>/v1</code>) and allow browser (CORS) access if they ask.</li>
          </ol>
        </div>
        <label class="field" for="ai-url">Server address</label>
        <input class="input" id="ai-url" placeholder="http://localhost:1234/v1" value="${esc(cfg.openaiUrl)}">
        ${modelPicker('optional — the server\'s loaded model is used if empty')}
        <label class="field" for="ai-lkey">API key <span class="badge">optional</span></label>
        <input class="input" id="ai-lkey" type="password" autocomplete="off" placeholder="Only if your server requires one" value="${esc(cfg.openaiKey)}">
        ${timeField}`;
    }
    // webllm
    const gpu = O.hasWebGPU();
    return `
      <div class="warnbox"><b>Free, no install.</b> The model downloads once into this browser (size below) and then runs on your device's graphics chip — even offline. Needs WebGPU: recent Chrome or Edge on a computer, or a recent phone browser with WebGPU. Smaller models write simpler stories; for the best free writing use Ollama or LM Studio on a computer.</div>
      <p class="hint">${gpu ? '✅ WebGPU is available in this browser.' : '❌ This browser doesn\'t support WebGPU, so in-browser models won\'t run here. Try desktop Chrome/Edge, or use Ollama / LM Studio.'}</p>
      <label class="field" for="ai-wmodel">Model</label>
      <select class="input" id="ai-wmodel">${O.WEBLLM_MODELS.map((m) => `<option value="${m.id}" ${cfg.webllmModel === m.id ? 'selected' : ''}>${esc(m.label)} — ${esc(m.size)} · ${esc(m.note)}</option>`).join('')}</select>
      <div class="row" style="margin-top:.6em"><button class="btn" id="ai-wload" ${gpu ? '' : 'disabled'}>⬇️ Download &amp; load model now</button></div>`;
  };

  UI.unreachableHint = function (err) {
    if (!err || !err.unreachable) return '';
    if (O.config().provider === 'cloud') return navigator.onLine === false ? ' — you appear to be offline.' : ' — check your internet connection. Some services don\'t allow games running in a web page to call them directly; Google Gemini does, so try it if this one keeps failing.';
    return ' — is it running? If it is, it may be blocking this page: follow the "let the game connect" step above.';
  };

  UI.bindAiFields = function (b) {
    const s = UI.state;
    const st = $('#api-status', b);
    const read = () => {
      const provider = $('#ai-provider', b).value;
      const patch = { provider };
      const v = (id) => { const el = $(id, b); return el ? el.value.trim() : undefined; };
      if (provider === 'claude') Object.assign(patch, { apiKey: v('#api-key'), model: v('#api-model'), effort: v('#api-effort') });
      if (provider === 'ollama') Object.assign(patch, { ollamaUrl: v('#ai-url'), ollamaModel: v('#ai-lmodel') });
      if (provider === 'openai') Object.assign(patch, { openaiUrl: v('#ai-url'), openaiModel: v('#ai-lmodel'), openaiKey: v('#ai-lkey') });
      if (provider === 'webllm') patch.webllmModel = v('#ai-wmodel');
      if (provider === 'cloud') {
        const c = O.config();
        const preset = v('#ai-preset') || c.cloudPreset;
        patch.cloudPreset = preset;
        if ($('#ai-curl', b)) patch.cloudUrl = v('#ai-curl');
        if ($('#ai-ckey', b)) patch.cloudKeys = Object.assign({}, c.cloudKeys, { [preset]: v('#ai-ckey') });
        if ($('#ai-lmodel', b)) patch.cloudModels = Object.assign({}, c.cloudModels, { [preset]: v('#ai-lmodel') });
      }
      if ($('#ai-timeout', b)) patch.localTimeout = U.clamp(parseInt(v('#ai-timeout'), 10) || 180, 20, 900);
      for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k];
      return patch;
    };
    const save = () => { O.saveConfig(read()); UI.renderHUD(); };
    $('#ai-provider', b).onchange = () => { O.saveConfig({ provider: $('#ai-provider', b).value }); UI.openPanel('settings'); UI.renderHUD(); };
    const presetSel = $('#ai-preset', b);
    if (presetSel) presetSel.onchange = () => { O.saveConfig({ cloudPreset: presetSel.value }); UI.openPanel('settings'); };
    $('#api-save', b).onclick = () => {
      save();
      const c = O.config();
      if (c.provider === 'ollama' && !c.ollamaModel) { st.textContent = 'Saved. Pick a model (press Find models) to finish setting up Ollama.'; return; }
      if (c.provider === 'cloud' && !c.localKey) { st.textContent = 'Saved. Paste your API key to finish setting up.'; return; }
      if (c.provider === 'cloud' && !c.localModel) { st.textContent = 'Saved. Press Find models and pick a model to finish setting up.'; return; }
      UI.toast(O.configured() ? `Saved — narrator: ${O.label()}` : 'Saved.');
      UI.openPanel('settings');
    };
    const find = $('#ai-find', b);
    if (find) find.onclick = async () => {
      save();
      st.textContent = 'Looking for models…';
      try {
        const models = await O.listModels();
        $('#ai-models', b).innerHTML = models.map((m) => `<option value="${esc(m)}">`).join('');
        const inp = $('#ai-lmodel', b);
        if (models.length && !inp.value) inp.value = models[0];
        save();
        st.innerHTML = models.length ? `✅ Found ${models.length} model${models.length > 1 ? 's' : ''}: ${models.slice(0, 8).map((m) => `<code>${esc(m)}</code>`).join(', ')}${models.length > 8 ? '…' : ''}. Tap the Model box to choose.` : '⚠️ Connected, but no models are installed yet. Download one first (see the steps above).';
      } catch (err) {
        st.textContent = '❌ ' + O.describeError(err) + UI.unreachableHint(err);
      }
    };
    const wload = $('#ai-wload', b);
    if (wload) wload.onclick = async () => {
      save();
      wload.disabled = true;
      O.statusHandler = (t) => { st.textContent = t; };
      try {
        await O.loadWebLLM();
        st.textContent = '✅ Model ready. It stays saved in this browser for next time.';
      } catch (err) { st.textContent = '❌ ' + O.describeError(err); }
      O.statusHandler = null;
      wload.disabled = false;
    };
    $('#api-test', b).onclick = () => { save(); UI.testNarrator(st, $('#api-test', b)); };
  };

  UI.panelHelp = function () {
    const html = `<div class="meta" style="font-size:.95em;color:var(--text);line-height:1.6">
      <p><b>Type anything.</b> Write what you want to do in plain words — "go to the bar", "ask Mei about her dreams", "kiss him", "train agility", "climb the cathedral and shout her name". Or tap a suggestion.</p>
      <p><b>Dice & stats.</b> Risky actions roll a d20 + your stat modifier against a difficulty (DC). Natural 20 = critical success; natural 1 = critical fail. Luck can grant rerolls.</p>
      <p><b>Romance.</b> Meet people, learn what they like (ask about them, talk about topics), flirt, give gifts they love, go on dates, then make it official, propose with a ring, and marry. Each person has traits, likes and boundaries — some are only interested in friendship.</p>
      <p><b>Relationships need care.</b> Partners notice neglect (on Medium/Hard), jealousy, and broken trust. Apologize, spend time together, remember birthdays.</p>
      <p><b>Adventure.</b> In Adventure/Sandbox modes, explore dangerous places, fight with weapons and abilities, take quests, and uncover the villain's lair.</p>
      <p><b>Growing stronger.</b> Train at gyms, libraries, studios (see Map), earn XP to level up, and spend stat points in the Character panel. With cheats on you can max out instantly (/max).</p>
      <p><b>Time & energy.</b> Days have 4 parts. Big actions take time and energy. Rest or sleep at home to recover.</p>
      <p><b>Commands:</b> help · stats · inventory · map · journal · people · /max · /money 1000 · /heal · /points 5 · /stat cha 20 · /autowin · /energy · /unlimited · /love (target max affection) · /complete · /nsfw on|off · /difficulty easy|medium|hard</p>
      <p><b>On your phone.</b> Open the game's web address in your phone's browser, then use <i>Add to Home Screen</i> (Safari: Share button → Add to Home Screen; Chrome: ⋮ menu → Add to Home screen / Install) so it opens like an app and keeps working offline. Move a game between devices with Menu → <b>Copy save code</b> / <b>Paste a save code</b>.${UI.limited ? ' <i>This copy is a preview running inside claude.ai: it uses the offline storyteller, or Claude if you switch on AI narration (no key needed — it uses your Claude plan). Its saves may not last, so copy a save code now and then.</i>' : ''}</p>
      <p><b>Offline vs AI narration.</b> Everything works offline. In Settings you can add an AI narrator: <b>online</b> — Claude, or other services like Google Gemini, Groq and OpenRouter (several have free tiers) — or a <b>free local model</b> (Ollama, LM Studio, or one that runs right in your browser). Turn it on or off anytime from the ☰ menu. The same rules and dice apply; the AI writes the scenes, handles any creative action, and can invent new characters and places.</p>
    </div>`;
    return ['How to play', html, null];
  };

  /* =========================================================
   * Wiring
   * ========================================================= */
  UI.init = function () {
    UI.applyPrefs();
    O.initSample(() => UI.onAiAvailability());
    $('#title-new').onclick = () => UI.startSetup(false);
    $('#title-continue').onclick = () => { const st = UI.Saves.load('auto'); if (st) UI.loadState(st); };
    $('#title-load').onclick = () => UI.openPanel('saves');
    $('#title-settings').onclick = () => UI.openPanel('settings');
    $('#title-help').onclick = () => UI.openPanel('help');
    $('#setup-next').onclick = () => UI.setupNext();
    $('#setup-back').onclick = () => UI.setupBack();
    $('#modal-close').onclick = () => { UI.closeModal(); if (UI.screen === 'title') UI.renderTitle(); };
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') { UI.closeModal(); if (UI.screen === 'title') UI.renderTitle(); } });
    $('#btn-menu').onclick = () => UI.openPanel('menu');
    $('#input-row').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#cmd').value.trim();
      if (!v) return;
      $('#cmd').value = '';
      UI.act(v);
    });
    $('#choices').addEventListener('click', (e) => {
      const b = e.target.closest('[data-choice]');
      if (!b) return;
      const c = UI.currentChoices[+b.dataset.choice];
      if (c) UI.act(c.intent || c.text || c.label);
    });
    $('#story').addEventListener('click', () => { UI.skipTyping = true; });
    $$('.tabs [data-panel]').forEach((b) => b.onclick = () => UI.openPanel(b.dataset.panel));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) UI.closeModal();
      if (UI.screen === 'game' && document.activeElement !== $('#cmd') && /^[1-9]$/.test(e.key) && $('#modal').classList.contains('hidden')) {
        const c = UI.currentChoices[+e.key - 1];
        if (c) UI.act(c.intent || c.text || c.label);
      }
    });
    window.addEventListener('popstate', UI.onPopState);
    // Keep the typing box above the on-screen keyboard on phones
    if (window.visualViewport) {
      const vv = window.visualViewport;
      const fit = () => {
        document.documentElement.style.setProperty('--app-h', Math.round(vv.height) + 'px');
        if (document.activeElement && document.activeElement.id === 'cmd') {
          window.scrollTo(0, 0);
          const st = $('#story'); st.scrollTop = st.scrollHeight;
        }
      };
      vv.addEventListener('resize', fit);
      fit();
    }
    window.addEventListener('online', () => UI.renderHUD());
    window.addEventListener('offline', () => UI.renderHUD());
    UI.renderTitle();
  };

  NS.UI = UI;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
