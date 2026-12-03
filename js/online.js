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

  /** Narrator back-ends. Claude runs in the cloud with your API key; the others are free and run on your own hardware. */
  O.PROVIDERS = {
    claude: { label: 'Claude (cloud, your Anthropic API key)', short: 'Claude', local: false },
    cloud: { label: 'Other online AI — Google Gemini, Groq, OpenRouter… (some have free tiers)', short: 'Online AI', local: false },
    ollama: { label: 'Ollama (free, runs on your computer)', short: 'Ollama', local: true, defaultUrl: 'http://localhost:11434' },
    openai: { label: 'LM Studio / llama.cpp / Jan / KoboldCpp (free, OpenAI-compatible server)', short: 'Local server', local: true, defaultUrl: 'http://localhost:1234/v1' },
    webllm: { label: 'In-browser model (free, no install, needs WebGPU) — experimental', short: 'In-browser', local: true },
    // Only inside claude.ai, which offers pages a built-in way to ask Claude on the viewer's own plan.
    claudeai: { label: 'Claude on claude.ai (no key — uses your Claude plan)', short: 'Claude', local: false, artifactOnly: true },
  };
  /** Speed/quality choices for Claude on claude.ai (the platform picks the actual model for each tier). */
  O.CLAUDEAI_TIERS = [
    { id: 'quick', label: 'Fast — a few seconds a turn', short: 'Fast' },
    { id: 'default', label: 'Balanced — richer, 10–60 s', short: 'Balanced' },
    { id: 'complex', label: 'Best — richest, slowest', short: 'Best' },
  ];

  const DEFAULTS = {
    provider: 'claude', apiKey: '', model: 'claude-opus-5-5', effort: 'low',
    ollamaUrl: 'http://localhost:11434', ollamaModel: '',
    openaiUrl: 'http://localhost:1234/v1', openaiModel: '', openaiKey: '',
    localTimeout: 180, webllmModel: '',
    cloudPreset: 'gemini', cloudUrl: '', cloudModels: {}, cloudKeys: {},
    claudeaiTier: 'quick',
  };

  /** Online services with OpenAI-compatible APIs. Model lists come live from each service ("Find models"),
   *  so new models show up without updating the game. Free tiers are set by each service and can change. */
  O.CLOUD_PRESETS = [
    { id: 'gemini', label: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/apikey', free: true, browserOk: true, prefer: /flash/i, hint: 'e.g. gemini-2.5-flash', note: 'Free tier with a Google account. Works straight from the browser.' },
    { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys', free: true, prefer: /:free$/i, hint: 'e.g. a model ending in :free', note: 'One key for hundreds of models; models ending in ":free" cost nothing (daily limits apply).' },
    { id: 'groq', label: 'Groq', url: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', free: true, prefer: /llama|versatile|70b/i, hint: 'e.g. a Llama model', note: 'Very fast open models; free tier with rate limits.' },
    { id: 'cerebras', label: 'Cerebras', url: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai/', free: true, prefer: /llama|qwen|70b/i, hint: 'e.g. a Llama model', note: 'Very fast open models; free tier with rate limits.' },
    { id: 'mistral', label: 'Mistral', url: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', free: true, prefer: /small|medium/i, hint: 'e.g. mistral-small-latest', note: 'Free experiment plan available; paid plans for heavier use.' },
    { id: 'openai', label: 'OpenAI', url: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys', free: false, prefer: /mini/i, hint: 'e.g. a "mini" model', note: 'Paid, billed to your OpenAI account.' },
    { id: 'deepseek', label: 'DeepSeek', url: 'https://api.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys', free: false, prefer: /chat/i, hint: 'e.g. deepseek-chat', note: 'Paid but inexpensive.' },
    { id: 'custom', label: 'Other (any OpenAI-compatible service)', url: '', keyUrl: '', free: false, prefer: null, hint: 'model id', note: 'Enter the service\'s OpenAI-compatible base URL (usually ends in /v1).' },
  ];
  O.cloudPreset = (id) => O.CLOUD_PRESETS.find((p) => p.id === id) || O.CLOUD_PRESETS[0];
  O.config = function () {
    let saved = {};
    try { saved = JSON.parse(U.store.get(KEY) || '{}') || {}; } catch (e) { saved = {}; }
    const c = Object.assign({}, DEFAULTS, saved);
    if (!O.PROVIDERS[c.provider]) c.provider = 'claude';
    // Inside claude.ai only Claude-on-claude.ai can connect; everywhere else it doesn't exist.
    if (O.inArtifact()) c.provider = 'claudeai';
    else if (O.PROVIDERS[c.provider].artifactOnly) c.provider = 'claude';
    if (!O.CLAUDEAI_TIERS.some((t) => t.id === c.claudeaiTier)) c.claudeaiTier = 'quick';
    if (!c.webllmModel) c.webllmModel = O.WEBLLM_DEFAULT;
    c.localTimeout = U.clamp(parseInt(c.localTimeout, 10) || 180, 20, 900);
    c.cloudModels = c.cloudModels && typeof c.cloudModels === 'object' ? c.cloudModels : {};
    c.cloudKeys = c.cloudKeys && typeof c.cloudKeys === 'object' ? c.cloudKeys : {};
    if (!O.CLOUD_PRESETS.some((x) => x.id === c.cloudPreset)) c.cloudPreset = 'gemini';
    // Convenience view of the active OpenAI-style endpoint's settings
    if (c.provider === 'cloud') {
      const pr = O.cloudPreset(c.cloudPreset);
      c.localUrl = pr.id === 'custom' ? c.cloudUrl : pr.url;
      c.localModel = c.cloudModels[pr.id] || '';
      c.localKey = c.cloudKeys[pr.id] || '';
    } else {
      c.localUrl = c.provider === 'ollama' ? (c.ollamaUrl || DEFAULTS.ollamaUrl) : (c.openaiUrl || DEFAULTS.openaiUrl);
      c.localModel = c.provider === 'ollama' ? c.ollamaModel : c.openaiModel;
      c.localKey = c.provider === 'openai' ? c.openaiKey : '';
    }
    return c;
  };
  O.saveConfig = function (cfg) {
    let saved = {};
    try { saved = JSON.parse(U.store.get(KEY) || '{}') || {}; } catch (e) { saved = {}; }
    U.store.set(KEY, JSON.stringify(Object.assign(saved, cfg)));
  };
  O.isLocal = (cfg) => !!O.PROVIDERS[(cfg || O.config()).provider].local;
  /** Running inside the claude.ai page viewer? It blocks connections to outside services,
   *  but can let the page ask Claude on the viewer's own plan (the "sample" capability). */
  O.inArtifact = () => typeof window !== 'undefined' && window.NSIM_ENV === 'artifact';
  O.blocked = O.inArtifact; // outside AI services can't be reached
  /** Claude on claude.ai: 'checking' until the viewer answers, then 'ready', 'unavailable', or 'off' (declined / not allowed). */
  O.sampleFn = null;
  O.sampleState = 'unavailable';
  O.sampleOffReason = '';
  O.initSample = function (onChange) {
    if (!O.inArtifact()) return;
    const cl = typeof window !== 'undefined' ? window.claude : null;
    if (!cl || typeof cl.use !== 'function') { O.sampleState = 'unavailable'; return; }
    O.sampleState = 'checking';
    const done = (fn) => {
      O.sampleFn = typeof fn === 'function' ? fn : null;
      O.sampleState = O.sampleFn ? 'ready' : 'unavailable';
      if (onChange) try { onChange(O.sampleState); } catch (e) { console.warn(e); }
    };
    Promise.resolve().then(() => cl.use('sample')).then(done, () => done(null));
  };

  /** Is a narrator set up (key for Claude, server + model for local servers, a model for in-browser)? */
  O.configured = function () {
    if (O.inArtifact()) return O.sampleState === 'ready' && !!O.sampleFn;
    const c = O.config();
    if (c.provider === 'claude') return !!c.apiKey;
    if (c.provider === 'ollama') return !!(c.localUrl && c.localModel);
    if (c.provider === 'openai') return !!c.localUrl;
    if (c.provider === 'cloud') return !!(c.localUrl && c.localKey && c.localModel);
    if (c.provider === 'webllm') return !!c.webllmModel && O.hasWebGPU();
    return false;
  };
  O.hasKey = O.configured; // backwards-compatible name
  O.isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  O.hasWebGPU = () => typeof navigator !== 'undefined' && !!navigator.gpu;
  /** Local narrators work without internet (the in-browser model needs it only for its first download). */
  O.available = () => O.configured() && (O.isLocal() || O.isOnline());
  O.label = function () {
    const c = O.config(), pv = O.PROVIDERS[c.provider];
    if (c.provider === 'claude') return pv.short;
    if (c.provider === 'claudeai') return `Claude · ${(O.CLAUDEAI_TIERS.find((t) => t.id === c.claudeaiTier) || O.CLAUDEAI_TIERS[0]).short}`;
    if (c.provider === 'webllm') return `${pv.short} · ${(O.webllmInfo(c.webllmModel) || {}).label || c.webllmModel}`;
    if (c.provider === 'cloud') { const pr = O.cloudPreset(c.cloudPreset); return `${pr.id === 'custom' ? pv.short : pr.label}${c.localModel ? ' · ' + c.localModel : ''}`; }
    return `${pv.short}${c.localModel ? ' · ' + c.localModel : ''}`;
  };
  /** Optional hook the UI sets to show progress (model downloads, waiting time). */
  O.statusHandler = null;
  const status = (text) => { if (O.statusHandler) try { O.statusHandler(text); } catch (e) { /* ignore */ } };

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
    const others = state.npcs.filter((n) => n.met && n.loc !== state.loc).slice(0, O.isLocal() ? 6 : 14); // local models have smaller context windows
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

  /* ---------- API calls ---------- */
  /** Ask the configured narrator for one turn. Always resolves to a normalized turn object or throws. */
  O.call = async function (userText) {
    const cfg = O.config();
    let data;
    if (cfg.provider === 'claude') data = await O.callClaude(userText, cfg);
    else if (cfg.provider === 'claudeai') data = O.parseLoose(await O.callSample(userText, cfg));
    else {
      const sys = O.localSystemPrompt();
      let text;
      if (cfg.provider === 'ollama') text = await O.callOllama(sys, userText, cfg);
      else if (cfg.provider === 'openai' || cfg.provider === 'cloud') text = await O.callOpenAICompat(sys, userText, cfg);
      else text = await O.callWebLLM(sys, userText, cfg);
      data = O.parseLoose(text);
    }
    return O.normalize(data);
  };

  O.callClaude = async function (userText, cfg) {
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

  /* ---------- Claude on claude.ai (the page's built-in "sample" capability) ---------- */
  /** Calls have no system prompt and no memory, so the rules, the game state and the reply format all go in one input. */
  O.samplePrompt = function (userText) {
    return [
      O.systemPrompt().replace('Always reply with the JSON object the schema describes.', 'Always reply with the JSON object described at the end.'),
      '',
      '=== THIS TURN ===',
      userText,
      '',
      '=== REPLY FORMAT ===',
      'Reply with ONLY one JSON object: no code fences, no text before or after it. Use exactly these keys (relationships, new_characters, items_gained and items_lost may be empty lists):',
      O.JSON_TEMPLATE,
    ].join('\n');
  };
  O._sampleCtl = null;
  O._sampleCalls = 0;
  /** Stop the Claude call in progress (the turn then uses offline narration). */
  O.stop = function () { if (O._sampleCtl) O._sampleCtl.abort(); };
  O.canStop = () => O.config().provider === 'claudeai';
  O.callSample = async function (userText, cfg) {
    if (!O.sampleFn || O.sampleState === 'off') { const e = new Error(O.sampleOffReason || 'Claude isn\'t available on this page'); e.local = true; e.permanent = true; throw e; }
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; // a new controller for every call
    O._sampleCtl = ctl;
    const first = O._sampleCalls++ === 0;
    status(first ? '✨ Asking Claude — if claude.ai asks, allow it to use Claude' : cfg.claudeaiTier === 'quick' ? '✨ Claude is writing' : '🧠 Claude is thinking');
    let writing = false;
    const opts = {
      modelTier: cfg.claudeaiTier || 'quick',
      cache: false, // every turn must be a fresh answer
      onText: () => { if (!writing) { writing = true; status('✍️ Claude is writing'); } },
    };
    if (ctl) opts.signal = ctl.signal;
    try {
      const r = await O.sampleFn(O.samplePrompt(userText), opts);
      return (r && r.text) || '';
    } catch (err) {
      throw O.sampleError(err);
    } finally {
      if (O._sampleCtl === ctl) O._sampleCtl = null;
    }
  };
  /** Turn a sample rejection ({code, message, text?}) into a short reason; permanent ones switch Claude off for this visit. */
  O.sampleError = function (err) {
    const code = err && typeof err === 'object' && err.code ? String(err.code) : 'upstream_error';
    const off = (why) => { O.sampleState = 'off'; O.sampleOffReason = why; return why; };
    let msg;
    switch (code) {
      case 'not_granted': msg = off('Claude wasn\'t allowed for this page, so AI narration is off for this visit'); break;
      case 'sampling_disabled': msg = off('Claude isn\'t available for your account here'); break;
      case 'not_declared': case 'capability_disabled': case 'capability_removed': msg = off('Claude isn\'t available in this view'); break;
      case 'rate_limited': msg = err.reason === 'usage_limit' ? 'you\'ve reached your Claude usage limit — try again after it resets' : 'Claude is busy with other requests — wait a moment'; break;
      case 'session_expired': msg = 'your claude.ai sign-in expired — sign in again'; break;
      case 'refused': msg = 'Claude declined this turn — try wording it differently'; break;
      case 'empty_completion': msg = 'Claude sent an empty reply'; break;
      case 'cancelled': msg = 'you stopped Claude'; break;
      case 'prompt_too_large': msg = 'the story got too long to send'; break;
      case 'invalid_request': case 'transform_error': case 'queue_overflow': msg = `the request to Claude couldn't be sent (${code})`; break;
      default: msg = 'couldn\'t reach Claude just now — try again';
    }
    const e = new Error(msg);
    e.local = true; e.code = code; e.refusal = code === 'refused'; e.permanent = O.sampleState === 'off';
    return e;
  };

  /* ---------- Free local narrators ---------- */
  O.WEBLLM_MODELS = [
    { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B', size: '~0.9 GB', note: 'fastest; phones & weak GPUs; simpler writing' },
    { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B', size: '~2.3 GB', note: 'good balance (recommended)' },
    { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 3B', size: '~2.5 GB', note: 'reliable at following the game rules' },
    { id: 'gemma-2-2b-it-q4f16_1-MLC', label: 'Gemma 2 2B', size: '~1.9 GB', note: 'lively writing' },
    { id: 'Phi-3.5-mini-instruct-q4f16_1-MLC', label: 'Phi 3.5 mini', size: '~3.7 GB', note: 'smart, a bit dry' },
    { id: 'Hermes-3-Llama-3.1-8B-q4f16_1-MLC', label: 'Hermes 3 8B', size: '~4.9 GB', note: 'best storytelling; needs a strong GPU' },
  ];
  O.WEBLLM_DEFAULT = 'Llama-3.2-3B-Instruct-q4f16_1-MLC';
  O.WEBLLM_URL = 'https://esm.run/@mlc-ai/web-llm';
  O.webllmInfo = (id) => O.WEBLLM_MODELS.find((m) => m.id === id || m.id.replace('q4f16_1', 'q4f32_1') === id);

  /** Shorter instructions plus an explicit JSON template — small models need both. */
  O.localSystemPrompt = function () {
    return [
      'You are the narrator and game master of N-Sim, a text game (romance sim, relationship sim, D&D-style adventure or sandbox). A game engine tracks all rules and numbers; you write the story and small effects.',
      '',
      'WRITING: second person, present tense ("You lean in..."). 60-150 words. Vivid, specific, with dialogue in quotes. Use the exact names of people and places you are given. Never decide the player\'s feelings. End on a moment that invites the next move.',
      '',
      'RULES:',
      '- If ENGINE RESULT is given, it already happened: narrate it faithfully (same successes/failures), set check.stat to "none" and keep all effects 0 or empty.',
      '- If there is no ENGINE RESULT, you decide the outcome: choose the best stat (str, agi, vit, int, wis, cha, allure, luck) or "none" for trivial actions, set dc (BASE DC +/- 4), read that stat\'s number in PRE-ROLLED TOTALS, and success = total >= dc. Narrate that outcome.',
      '- Effects are small: relationship changes -8..8, money small, hp negative only for injuries.',
      '- new_characters only when you introduce a new named person; everyone is 21 or older.',
      '- move_to: a place name if the player goes somewhere, else "". focus: name of the person the player is engaging, else "".',
      '- combat_enemy only in Adventure/Sandbox mode when a real fight starts, else "".',
      '- choices: 3 to 5 short next actions for the player, under 9 words each.',
      '',
      'CONTENT: every character is an adult. Romance needs clear consent and "no" is respected. Mature mode OFF: PG-13, intimacy fades to black. Mature mode ON: steamy but tasteful and non-graphic, fading out instead of explicit detail.',
      '',
      'Reply with ONLY one JSON object, no other text, exactly in this shape:',
      O.JSON_TEMPLATE,
      '(relationships and new_characters may be empty lists [] when nothing changes.)',
    ].join('\n');
  };
  O.JSON_TEMPLATE = '{"narration":"...","check":{"stat":"none","dc":0,"success":true},"effects":{"hp":0,"energy":0,"money":0,"xp":0,"rep":0,"relationships":[{"name":"...","affection":0,"attraction":0,"trust":0}],"new_characters":[{"name":"...","gender":"female","age":25,"occupation":"...","appearance":"...","romanceable":true}],"items_gained":[],"items_lost":[],"move_to":"","new_place_description":"","focus":"","time_passes":false,"goal_progress":0,"combat_enemy":"","combat_tier":0},"choices":["...","...","..."]}';

  const trimSlash = (u) => String(u || '').trim().replace(/\/+$/, '');
  async function fetchJSON(url, init, timeoutSec, what) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl && timeoutSec ? setTimeout(() => ctl.abort(), timeoutSec * 1000) : null;
    let res;
    try {
      res = await fetch(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {}));
    } catch (err) {
      const e = new Error(err && err.name === 'AbortError' ? `${what} took longer than ${timeoutSec}s — try a smaller model or raise the time limit` : `couldn't reach ${what} at ${(() => { try { return new URL(url).origin; } catch (e) { return url; } })()}`);
      e.local = true; e.unreachable = !(err && err.name === 'AbortError');
      throw e;
    } finally { if (timer) clearTimeout(timer); }
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (e) { body = null; }
    if (!res.ok) {
      const b0 = Array.isArray(body) ? body[0] : body;
      const raw = (b0 && (b0.error && (b0.error.message || b0.error) || b0.message)) || text || res.statusText;
      const msg = typeof raw === 'string' ? raw : JSON.stringify(raw);
      let friendly = `${what} error ${res.status}: ${msg.slice(0, 160)}`;
      if (res.status === 401 || res.status === 403 || /api[ _-]?key|unauthori[sz]ed|authenticat|permission denied/i.test(msg)) friendly = `${what} rejected the API key — check it in Settings (${msg.slice(0, 80)})`;
      else if (res.status === 429) friendly = `${what} rate limit reached — free tiers allow only so many requests; wait a bit or pick another model`;
      else if (res.status === 404 || /model.*(not found|does not exist|not exist|unknown|invalid)/i.test(msg)) friendly = `${what} doesn't know that model — press Find models and pick one (${msg.slice(0, 80)})`;
      else if (res.status === 402) friendly = `${what} says the account needs credit for this model — pick a free model or add credit`;
      const e = new Error(friendly);
      e.local = true; e.status = res.status; e.detail = msg; e.authError = /rejected the API key/.test(friendly);
      throw e;
    }
    if (!body) { const e = new Error(`${what} sent something that isn't JSON`); e.local = true; throw e; }
    return body;
  }

  const LOCAL_MAX_TOKENS = 1200;

  O.callOllama = async function (sys, user, cfg) {
    const base = trimSlash(cfg.localUrl || O.PROVIDERS.ollama.defaultUrl);
    const body = {
      model: cfg.localModel,
      messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      stream: false,
      format: O._ollamaPlainJson ? 'json' : O.SCHEMA,
      options: { temperature: 0.8, num_ctx: 8192, num_predict: LOCAL_MAX_TOKENS },
      keep_alive: '30m',
    };
    let j;
    try {
      j = await fetchJSON(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, cfg.localTimeout, 'Ollama');
    } catch (err) {
      // Very old Ollama builds only understand format:"json".
      if (err.status === 400 && !O._ollamaPlainJson && /format|schema/i.test(err.message)) {
        O._ollamaPlainJson = true;
        return O.callOllama(sys, user, cfg);
      }
      throw err;
    }
    return (j.message && j.message.content) || '';
  };

  O.endpointName = (cfg) => (cfg.provider === 'cloud' ? (cfg.cloudPreset === 'custom' ? 'the AI service' : O.cloudPreset(cfg.cloudPreset).label) : 'the local AI server');
  O._noSchema = {}; // endpoints that rejected JSON-schema output this session
  O.callOpenAICompat = async function (sys, user, cfg) {
    const base = trimSlash(cfg.localUrl || O.PROVIDERS.openai.defaultUrl);
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.localKey) headers.Authorization = 'Bearer ' + cfg.localKey;
    const body = {
      messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      temperature: 0.8, stream: false,
      // Cloud models may spend part of the budget on hidden reasoning, so give them more room.
      max_tokens: cfg.provider === 'cloud' ? 8000 : LOCAL_MAX_TOKENS,
    };
    if (cfg.localModel) body.model = cfg.localModel;
    if (!O._noSchema[base]) body.response_format = { type: 'json_schema', json_schema: { name: 'nsim_turn', strict: true, schema: O.SCHEMA } };
    let j;
    try {
      j = await fetchJSON(base + '/chat/completions', { method: 'POST', headers, body: JSON.stringify(body) }, cfg.localTimeout, O.endpointName(cfg));
    } catch (err) {
      // Some servers/models don't support JSON-schema output: fall back to prompt-only JSON for the rest of the session.
      const schemaProblem = [400, 415, 422, 501].includes(err.status) && !err.authError && (/response_format|json_schema|schema|structured|additionalProperties|format|strict/i.test(err.detail || '') || cfg.provider === 'openai');
      if (schemaProblem && !O._noSchema[base]) {
        O._noSchema[base] = true;
        return O.callOpenAICompat(sys, user, cfg);
      }
      throw err;
    }
    const m = j.choices && j.choices[0] && j.choices[0].message;
    return (m && m.content) || (j.choices && j.choices[0] && j.choices[0].text) || '';
  };

  /** List models a local server has installed (for the Settings picker). */
  O.listModels = async function (cfg) {
    cfg = Object.assign(O.config(), cfg || {});
    if (cfg.provider === 'ollama') {
      const j = await fetchJSON(trimSlash(cfg.localUrl) + '/api/tags', { method: 'GET' }, 15, 'Ollama');
      return (j.models || []).map((m) => m.name || m.model).filter(Boolean);
    }
    if (cfg.provider === 'openai' || cfg.provider === 'cloud') {
      const headers = cfg.localKey ? { Authorization: 'Bearer ' + cfg.localKey } : {};
      const j = await fetchJSON(trimSlash(cfg.localUrl) + '/models', { method: 'GET', headers }, 20, O.endpointName(cfg));
      let ids = (j.data || j.models || []).map((m) => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
      if (cfg.provider === 'cloud') {
        // Hide models that can't chat (embeddings, images, speech…) and put the preset's suggested ones first.
        ids = ids.filter((id) => !/embed|tts|whisper|transcri|speech|audio|image|imagen|veo|dall-e|moderation|rerank|guard|aqa|ocr|-search/i.test(id));
        const pref = O.cloudPreset(cfg.cloudPreset).prefer;
        if (pref) ids.sort((a, b) => (pref.test(b) ? 1 : 0) - (pref.test(a) ? 1 : 0));
      }
      return Array.from(new Set(ids));
    }
    if (cfg.provider === 'webllm') return O.WEBLLM_MODELS.map((m) => m.id);
    return [];
  };

  O.listLocalModels = O.listModels; // older name

  /* In-browser model via WebLLM (WebGPU). Downloads once, then cached by the browser. */
  O.webllm = { lib: null, engine: null, modelId: null, loading: null };
  O.webllmResolveId = async function (id) {
    // Devices without 16-bit float shaders need the f32 build of the same model.
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('no WebGPU adapter');
      if (!adapter.features.has('shader-f16')) return id.replace('q4f16_1', 'q4f32_1');
    } catch (e) {
      const err = new Error('your browser or GPU can\'t run in-browser models (WebGPU unavailable)'); err.local = true; throw err;
    }
    return id;
  };
  O.loadWebLLM = async function (cfg) {
    cfg = cfg || O.config();
    if (!O.hasWebGPU()) { const e = new Error('this browser has no WebGPU — try desktop Chrome or Edge, or use Ollama / LM Studio'); e.local = true; throw e; }
    const want = await O.webllmResolveId(cfg.webllmModel || O.WEBLLM_DEFAULT);
    const w = O.webllm;
    if (w.engine && w.modelId === want) return w.engine;
    if (w.loading && w.loadingId === want) return w.loading;
    w.loadingId = want;
    w.loading = (async () => {
      if (!w.lib) {
        status('Loading the in-browser AI library');
        try { w.lib = await import(O.WEBLLM_URL); } catch (e) { const err = new Error('couldn\'t download the in-browser AI library (internet needed the first time)'); err.local = true; throw err; }
      }
      if (w.engine) { try { await w.engine.unload(); } catch (e) { /* ignore */ } w.engine = null; }
      const label = (O.webllmInfo(want) || {}).label || want;
      const engine = await w.lib.CreateMLCEngine(want, {
        initProgressCallback: (r) => status(`Preparing ${label}: ${Math.round((r.progress || 0) * 100)}% — ${String(r.text || '').replace(/\s+/g, ' ').slice(0, 90)}`),
      });
      w.engine = engine; w.modelId = want;
      return engine;
    })();
    try { return await w.loading; } finally { w.loading = null; }
  };
  O.webllmCached = async function (id) {
    try {
      if (!O.webllm.lib) return null;
      const fn = O.webllm.lib.hasModelInCache;
      return typeof fn === 'function' ? await fn(id) : null;
    } catch (e) { return null; }
  };
  O.callWebLLM = async function (sys, user, cfg) {
    const engine = await O.loadWebLLM(cfg);
    status('✨ The in-browser AI is writing');
    const reply = await engine.chat.completions.create({
      messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      temperature: 0.8, max_tokens: LOCAL_MAX_TOKENS,
      response_format: { type: 'json_object', schema: JSON.stringify(O.SCHEMA) },
    });
    const c = reply && reply.choices && reply.choices[0];
    if (c && c.finish_reason === 'length' && !(c.message && c.message.content)) throw new Error('Response was cut off.');
    return (c && c.message && c.message.content) || '';
  };

  /* ---------- Tolerant parsing for smaller models ---------- */
  /** Pull the JSON object out of a reply that may include reasoning, code fences or chatter. */
  O.parseLoose = function (text) {
    let t = String(text || '');
    t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*<\/think>/i, '');
    t = t.replace(/```(?:json)?/gi, '').trim();
    const start = t.indexOf('{');
    if (start >= 0) {
      // find the matching closing brace, respecting strings
      let depth = 0, inStr = false, esc = false, end = -1;
      for (let i = start; i < t.length; i++) {
        const ch = t[i];
        if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
      }
      const candidates = [];
      if (end > start) candidates.push(t.slice(start, end + 1));
      else candidates.push(t.slice(start) + '}'.repeat(Math.max(1, depth))); // cut-off reply: try closing it
      for (const c of candidates) {
        for (const fix of [(x) => x, (x) => x.replace(/,\s*([}\]])/g, '$1'), (x) => x.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1')]) {
          try { const v = JSON.parse(fix(c)); if (v && typeof v === 'object') return v; } catch (e) { /* try next */ }
        }
      }
      // Salvage just the narration string from broken JSON
      const m = /"narration"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t);
      if (m) { try { return { narration: JSON.parse('"' + m[1] + '"') }; } catch (e) { return { narration: m[1] }; } }
    }
    // No JSON at all: if it reads like prose, use it as narration.
    const prose = t.replace(/^\s*(narration|story)\s*:\s*/i, '').trim();
    if (prose.length > 30 && !/^[\[{]/.test(prose)) return { narration: prose };
    throw new SyntaxError('no JSON in reply');
  };

  /** Coerce any reply into the exact turn shape the engine expects. */
  O.normalize = function (data) {
    const d = data && typeof data === 'object' ? data : {};
    const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
    const fx = d.effects && typeof d.effects === 'object' ? d.effects : {};
    const ck = d.check && typeof d.check === 'object' ? d.check : {};
    const narration = str(d.narration || d.narrative || d.story || d.text || d.response).trim();
    if (!narration) throw new SyntaxError('reply had no narration');
    return {
      narration,
      check: { stat: D.STATS.includes(str(ck.stat).toLowerCase()) ? str(ck.stat).toLowerCase() : 'none', dc: num(ck.dc), success: ck.success === true || ck.success === 'true' },
      effects: {
        hp: num(fx.hp), energy: num(fx.energy), money: num(fx.money), xp: num(fx.xp), rep: num(fx.rep),
        relationships: arr(fx.relationships).filter((r) => r && typeof r === 'object' && r.name).map((r) => ({ name: str(r.name), affection: num(r.affection), attraction: num(r.attraction), trust: num(r.trust) })),
        new_characters: arr(fx.new_characters).filter((c) => c && typeof c === 'object' && c.name && c.name !== '...').map((c) => ({ name: str(c.name).slice(0, 40), gender: str(c.gender).toLowerCase(), age: num(c.age), occupation: str(c.occupation), appearance: str(c.appearance), romanceable: c.romanceable === true })),
        items_gained: arr(fx.items_gained).map(str).filter((x) => x && x !== '...'),
        items_lost: arr(fx.items_lost).map(str).filter(Boolean),
        move_to: str(fx.move_to).trim(), new_place_description: str(fx.new_place_description),
        focus: str(fx.focus).trim(), time_passes: fx.time_passes === true,
        goal_progress: num(fx.goal_progress), combat_enemy: str(fx.combat_enemy).trim(), combat_tier: num(fx.combat_tier),
      },
      choices: arr(d.choices).map((c) => (typeof c === 'string' ? c : c && (c.label || c.text || c.action)) || '').map(str).filter((c) => c.trim() && c !== '...'),
    };
  };

  O.describeError = function (err) {
    if (err && err.local) return err.message;
    if (!O.isLocal() && !O.isOnline()) return 'you appear to be offline';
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
    const parts = [O.stateSummary(state), '', 'RECENT STORY:', O.recentStory(state, O.isLocal() ? 8 : 14) || '(the story is just beginning)', ''];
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
