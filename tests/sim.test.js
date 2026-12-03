/* Headless fuzz/regression test: plays thousands of random turns in every mode,
 * genre and difficulty and asserts the state stays valid. Run: node tests/sim.test.js */
'use strict';
const assert = require('assert');
const { load } = require('./load');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ✓', name); } catch (e) { failures++; console.error('  ✗', name, '\n   ', e && e.stack); }
}

const LOCATIONS = ['Tokyo', 'a small town in Texas', 'Ashford University campus', 'Bali beach resort', 'Regency London ballroom season',
  'the fantasy kingdom of Eldoria with dragons', 'a space station orbiting Mars', 'neon cyberpunk megacity', 'zombie apocalypse wasteland',
  'haunted village in Transylvania', 'wild west frontier town', 'pirate island in the Caribbean', 'Paris', '', 'Lagos, Nigeria'];
const FREE_TEXT = [
  'look around', 'explore', 'meet someone new', 'talk to her about music', 'ask him about himself', 'flirt', 'compliment them',
  'ask her out on a date', 'kiss him', 'hug', 'be my girlfriend?', 'will you marry me', 'go to the cafe', 'go home', 'go to the gym',
  'train strength', 'study', 'work', 'shop', 'buy roses', 'rest', 'sleep', 'attack', 'defend', 'flee', 'use fireball',
  'climb the clock tower', 'hack the terminal', 'sing on the bar', 'I smile at her', '"You look amazing tonight"', 'steal a wallet',
  'persuade the guard', 'intimidate the thug', 'pray', 'quests', 'search for clues', 'sneak past', 'invite her home', 'text my girlfriend',
  'spend the night together', 'give the chocolates to her', 'apologize', 'insult him', 'break up with her', 'help', 'stats', 'inventory',
  '/cheats on', '/max', '/money 500', '/heal', '/points 3', '/stat cha 18', 'I build a raft out of driftwood', 'dance with everyone',
  'gamble at the card table', 'talk to the bartender', 'go to the library', 'read minds', 'end the date', '', 'xyzzy plugh',
];

function validate(NS, s, where) {
  const p = s.player;
  for (const k of NS.D.STATS) {
    assert(Number.isFinite(p.stats[k]), `${where}: stat ${k} not finite`);
    assert(p.stats[k] >= 1 && p.stats[k] <= (s.settings.unlimited ? 99 : 20), `${where}: stat ${k} out of range (${p.stats[k]})`);
  }
  for (const k of ['hp', 'maxHp', 'energy', 'maxEnergy', 'money', 'xp', 'level', 'rep']) assert(Number.isFinite(p[k]), `${where}: ${k} not finite (${p[k]})`);
  assert(p.hp <= p.maxHp, `${where}: hp > maxHp`);
  assert(p.money >= 0, `${where}: negative money ${p.money}`);
  assert(s.places.some((x) => x.key === s.loc), `${where}: invalid location ${s.loc}`);
  for (const n of s.npcs) {
    assert(n.age >= 21, `${where}: NPC ${n.name} under 21`);
    assert(NS.D.STAGE_INDEX[n.stage] !== undefined, `${where}: bad stage ${n.stage}`);
    for (const k of ['aff', 'attr', 'trust']) assert(Number.isFinite(n[k]) && n[k] >= -100 && n[k] <= 100, `${where}: ${n.name}.${k}=${n[k]}`);
    assert(s.places.some((x) => x.key === n.loc), `${where}: NPC ${n.name} at invalid place ${n.loc}`);
  }
  assert(s.time.slot >= 0 && s.time.slot <= 3, `${where}: bad slot`);
  JSON.stringify(s); // must stay serializable (saves)
}

function noTemplateLeaks(entries, where) {
  for (const e of entries) {
    assert(!/\[[a-zA-Z_']+\]/.test(e.s), `${where}: unresolved [var] in "${e.s}"`);
    assert(!/\{[^}]*\|[^}]*\}/.test(e.s), `${where}: unresolved {a|b} in "${e.s}"`);
    assert(!/undefined|NaN|\[object Object\]/.test(e.s), `${where}: bad text "${e.s}"`);
  }
}

console.log('N-Sim engine tests');

test('genre detection', () => {
  const NS = load(1);
  const W = NS.W;
  assert.strictEqual(W.detectGenre('the fantasy kingdom of Eldoria with dragons', ''), 'fantasy');
  assert.strictEqual(W.detectGenre('a space station orbiting Mars', ''), 'scifi');
  assert.strictEqual(W.detectGenre('Tokyo', ''), 'modern');
  assert.strictEqual(W.detectGenre('neon cyberpunk megacity', ''), 'cyberpunk');
  assert.strictEqual(W.detectGenre('pirate island', ''), 'pirate');
  assert.strictEqual(W.detectGenre('Bali beach resort', ''), 'tropical');
  assert.strictEqual(W.detectGenre('wild west frontier town', ''), 'western');
  assert.strictEqual(W.detectGenre('', 'I am a knight hunting a dragon'), 'fantasy');
});

test('parser understands common intents', () => {
  const NS = load(2);
  const s = NS.E.newGame({ mode: 'sandbox', location: 'Paris', player: { name: 'Max' } });
  const n = s.npcs.find((x) => x.role !== 'family');
  n.loc = s.loc; n.met = true; s.focus = n.id;
  const P = NS.P;
  const cases = {
    'go to the café': 'travel', 'look around': 'look', [`talk to ${n.name} about music`]: 'talk', 'flirt with her': 'flirt',
    [`ask ${n.name} out on a date`]: 'askout', 'kiss him': 'kiss', 'train strength': 'train', 'work': 'work', 'sleep': 'sleep',
    'be my girlfriend': 'confess', 'will you marry me': 'propose', 'climb the wall': 'freeform', 'help': 'meta', '/max': 'meta',
    'meet someone new': 'mingle', 'explore': 'explore', 'sneak past the guards': 'sneak', 'spend the night with her': 'intimate',
  };
  for (const [text, type] of Object.entries(cases)) assert.strictEqual(P.parse(s, text).type, type, `"${text}"`);
  assert.strictEqual(P.parse(s, 'train strength').stat, 'str');
  assert.strictEqual(P.parse(s, `talk to ${n.name} about music`).topic, 'music');
});

test('new game in every mode/difficulty is valid', () => {
  const NS = load(3);
  for (const mode of Object.keys(NS.D.MODES)) {
    for (const difficulty of Object.keys(NS.D.DIFFICULTY)) {
      for (const location of LOCATIONS) {
        const s = NS.E.newGame({ mode, difficulty, location, scenario: 'I just arrived and I want to find love and adventure', goalType: 'none', player: { name: 'Robin', interestedIn: ['female'] } });
        validate(NS, s, `${mode}/${difficulty}/${location}`);
        noTemplateLeaks(s.log, `${mode}/${location} opening`);
        if (mode === 'dating') assert(!s.places.some((p) => p.tags.includes('danger')), 'dating mode has no danger zones');
      }
    }
  }
});

test('romance path: meet → date → partner → engaged → married', () => {
  const NS = load(4);
  const E = NS.E;
  const s = E.newGame({ mode: 'dating', difficulty: 'easy', location: 'Paris', goalType: 'marry', player: { name: 'Jo', interestedIn: ['male'], stats: { cha: 18, allure: 18, wis: 14, luck: 14 } } });
  const n = s.npcs.find((x) => x.romanceable && x.interested);
  assert(n, 'has a romanceable npc');
  s.settings.autoWin = true;
  n.loc = s.loc;
  E.turn(s, { type: 'talk', npcId: n.id });
  assert(n.met);
  for (let i = 0; i < 6; i++) { E.turn(s, { type: 'flirt', npcId: n.id }); s.player.energy = s.player.maxEnergy; n.loc = s.loc; }
  E.turn(s, { type: 'askout', npcId: n.id });
  assert.strictEqual(s.enc && s.enc.type, 'date', 'date started');
  for (let i = 0; i < 3; i++) E.turn(s, { type: 'dateopt', idx: 0 });
  assert(!s.enc, 'date ended');
  assert(NS.D.STAGE_INDEX[n.stage] >= NS.D.STAGE_INDEX.dating, 'dating after date: ' + n.stage);
  n.aff = 90; n.attr = 90; n.trust = 60; n.loc = s.loc; s.focus = n.id;
  E.turn(s, { type: 'confess', npcId: n.id });
  assert.strictEqual(n.stage, 'partner');
  const ring = NS.W.shopItems(s).find((i) => i.kind === 'ring');
  E.addItem(new E.Ctx(s), ring, 1, true);
  E.turn(s, { type: 'propose', npcId: n.id });
  assert.strictEqual(n.stage, 'engaged');
  E.turn(s, 'have our wedding');
  assert.strictEqual(n.stage, 'married');
  assert(s.goal.done, 'marry goal complete');
  validate(NS, s, 'romance');
});

test('combat path: fight, win or lose, never crash', () => {
  const NS = load(5);
  const E = NS.E;
  for (let g = 0; g < 20; g++) {
    const s = E.newGame({ mode: 'adventure', difficulty: ['easy', 'medium', 'hard'][g % 3], location: 'fantasy kingdom', player: { name: 'Kai', abilities: [{ name: 'Fireball' }, { name: 'Healing Light' }, { name: 'Time Stop' }] } });
    E.startCombat(new E.Ctx(s), NS.W.makeEnemy(s));
    let guard = 0;
    while (s.enc && guard++ < 60) {
      const r = NS.U.random();
      const choice = r < 0.6 ? 'attack' : r < 0.75 ? 'use fireball' : r < 0.85 ? 'defend' : r < 0.9 ? 'use time stop' : 'I throw sand in its eyes';
      const res = E.turn(s, choice);
      noTemplateLeaks(res.entries, 'combat');
      s.player.energy = s.player.maxEnergy;
    }
    assert(!s.enc, 'combat resolved');
    validate(NS, s, 'combat');
  }
});

test('boss fight unlocks and resolves', () => {
  const NS = load(6);
  const E = NS.E;
  const s = E.newGame({ mode: 'adventure', difficulty: 'easy', location: 'fantasy kingdom', goalType: 'villain', player: { name: 'Hero' } });
  E.turn(s, '/cheats on'); E.turn(s, '/max');
  E.villainProgress(new E.Ctx(s), 80);
  assert(s.world.lairUnlocked);
  const lair = s.places.find((p) => p.tags.includes('lair'));
  E.turn(s, { type: 'travel', placeKey: lair.key });
  assert(s.enc && s.enc.enemy.boss, 'boss fight started');
  s.settings.autoWin = true;
  let guard = 0;
  while (s.enc && guard++ < 80) { E.turn(s, 'attack'); s.player.hp = s.player.maxHp; }
  assert(s.flags.villainDefeated, 'villain defeated');
  assert(s.goal.done, 'villain goal complete');
});

test('training raises stats; level ups grant points', () => {
  const NS = load(7);
  const E = NS.E;
  const s = E.newGame({ mode: 'sandbox', difficulty: 'medium', location: 'New York', player: { name: 'Sam' } });
  const before = s.player.stats.str;
  E.turn(s, { type: 'travel', placeKey: 'gym' });
  for (let i = 0; i < 12; i++) { E.turn(s, 'train strength'); s.player.energy = s.player.maxEnergy; }
  assert(s.player.stats.str > before, 'strength increased');
  const lvl = s.player.level;
  E.gainXp(new E.Ctx(s), 1000);
  assert(s.player.level > lvl && s.player.statPoints > 0);
  assert(E.spendPoint(s, 'cha'));
});

test('max-out & unlimited stats', () => {
  const NS = load(8);
  const E = NS.E;
  const s = E.newGame({ mode: 'sandbox', unlimited: true, location: 'Tokyo', player: { name: 'God', stats: { str: 99, agi: 99, vit: 99, int: 99, wis: 99, cha: 99, allure: 99, luck: 99 } } });
  assert.strictEqual(s.player.stats.str, 99);
  validate(NS, s, 'unlimited');
  const s2 = E.newGame({ mode: 'sandbox', location: 'Tokyo', player: { name: 'Norm', stats: { str: 99 } } });
  assert.strictEqual(s2.player.stats.str, 20, 'capped at 20 without unlimited');
});

test('NSFW gating: tame text when off, private place required', () => {
  const NS = load(9);
  const E = NS.E;
  for (const nsfw of [false, true]) {
    const s = E.newGame({ mode: 'dating', nsfw, location: 'Miami', startPartner: true, player: { name: 'Lee', interestedIn: ['female'] } });
    const partner = s.npcs.find((n) => n.role === 'partner');
    partner.loc = 'home'; s.loc = 'home'; partner.aff = 80; partner.attr = 80;
    const res = E.turn(s, { type: 'intimate', npcId: partner.id });
    const text = res.entries.map((e) => e.s).join(' ');
    if (!nsfw) assert(/fades to black/i.test(text), 'tame text when NSFW off');
    else assert(!/fades to black/i.test(text), 'spicy text when NSFW on');
    E.turn(s, { type: 'travel', placeKey: s.places.find((p) => !p.tags.includes('private')).key });
    partner.loc = s.loc; s.enc = null;
    const res2 = E.turn(s, { type: 'intimate', npcId: partner.id });
    assert(/private|public/i.test(res2.entries.map((e) => e.s).join(' ')), 'public place blocked');
  }
});

test('fuzz: 40 games × 150 random turns', () => {
  const NS = load(10);
  const E = NS.E, U = NS.U;
  for (let g = 0; g < 40; g++) {
    const mode = U.pick(Object.keys(NS.D.MODES));
    const s = E.newGame({
      mode, difficulty: U.pick(['easy', 'medium', 'hard']), nsfw: U.chance(0.5), location: U.pick(LOCATIONS),
      scenario: U.pick(['', 'I am a broke bard looking for fame', 'I am a rich heiress escaping an arranged marriage', 'I just moved here for a new job']),
      goalType: U.pick(Object.keys(NS.EV.GOALS)), goalText: 'become the richest person in town', startPartner: U.chance(0.3),
      player: { name: 'Fuzz', interestedIn: U.pickN(['female', 'male', 'nonbinary'], U.int(1, 3)), abilities: [{ name: U.pick(['Fireball', 'Mind Reading', 'Invisibility', 'Super Speed', 'Charm Aura']) }] },
    });
    for (let t = 0; t < 150; t++) {
      let res;
      if (U.chance(0.55)) {
        const choices = E.choices(s);
        const c = U.pick(choices);
        res = E.turn(s, c ? c.intent : 'look');
      } else {
        res = E.turn(s, U.pick(FREE_TEXT));
      }
      noTemplateLeaks(res.entries, `game ${g} turn ${t} (${mode})`);
      for (const e of res.entries) assert(!/Something went wrong/.test(e.s), `engine error: ${e.s}`);
      validate(NS, s, `game ${g} turn ${t}`);
    }
  }
});

async function onlineTests() {
  const NS = load(21, { online: true });
  const { E, O, U } = NS;
  O.saveConfig({ apiKey: 'test-key' });
  let mode = 'ok';
  let calls = 0;
  // A deliberately unruly fake narrator: random, sometimes absurd values the engine must clamp.
  const fake = (prompt) => {
    const free = /you adjudicate/.test(prompt);
    const wild = () => U.pick([0, 3, -4, 50, -9999, 1e9, NaN, '7', null]);
    return {
      narration: free ? 'You try something bold. It goes somewhere interesting.' : 'Rich prose about what just happened.',
      check: free ? { stat: U.pick(NS.D.STATS.concat(['none', 'bogus'])), dc: U.pick([5, 12, 18, 999, -3]), success: U.chance(0.5) } : { stat: 'none', dc: 0, success: true },
      effects: {
        hp: wild(), energy: wild(), money: wild(), xp: wild(), rep: wild(),
        relationships: [{ name: U.pick(['Nobody', ...[]]), affection: wild(), attraction: wild(), trust: wild() }],
        new_characters: U.chance(0.3) ? [{ name: 'Nova ' + U.int(1, 999), gender: U.pick(['female', 'male', 'nonbinary', 'alien']), age: U.pick([12, 30, 'x']), occupation: 'stranger', appearance: 'mysterious', romanceable: U.chance(0.5) }] : [],
        items_gained: U.chance(0.3) ? [U.pick(['Rose Bouquet', 'Rusty Sword', 'Diamond Engagement Ring', 'Weird Rock'])] : [],
        items_lost: U.chance(0.2) ? ['Healing Potion'] : [],
        move_to: U.chance(0.25) ? U.pick(['Secret Garden', 'home', 'The Moon Bar', '']) : '',
        new_place_description: 'A hidden spot.', focus: U.chance(0.2) ? 'Nova' : '', time_passes: U.chance(0.3),
        goal_progress: U.pick([0, 5, 100]), combat_enemy: U.chance(0.15) ? 'Shadow Beast' : '', combat_tier: U.pick([0, 2, 9]),
      },
      choices: ['Do the next thing', 'Look around'],
    };
  };
  const create = async (p) => {
    calls++;
    if (mode === 'fail') throw new Error('network down');
    if (mode === 'refuse') return { stop_reason: 'refusal', content: [] };
    if (mode === 'garbage') return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{not json' }] };
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(fake(p.messages[0].content)) }] };
  };
  O.client = async () => ({ beta: { messages: { create } }, messages: { create } });

  const inputs = FREE_TEXT.concat(['I climb the tower and sing', 'I challenge the champion to arm wrestling', 'I bake a cake for my neighbor']);
  let fallbacks = 0, aiTurns = 0;
  for (const gm of ['dating', 'adventure', 'relationship', 'sandbox']) {
    const s = E.newGame({ mode: gm, difficulty: 'medium', online: true, location: U.pick(LOCATIONS), player: { name: 'Online' } });
    try { await O.opening(s); } catch (e) { /* the UI shows a toast and keeps the offline opening */ }
    validate(NS, s, `online ${gm} opening`);
    for (let t = 0; t < 120; t++) {
      mode = U.weighted([['ok', 8], ['fail', 1], ['refuse', 1], ['garbage', 1]]);
      const input = U.chance(0.5) ? U.pick(inputs) : ((U.pick(E.choices(s)) || {}).intent || 'look');
      const before = s.log.length;
      const res = await O.turn(s, input);
      assert(res.entries.length > 0, 'turn produced output');
      assert(Array.isArray(res.entries) && Array.isArray(res.choices), 'online turn shape');
      if (res.offlineReason) fallbacks++; else if (res.online) aiTurns++;
      assert(s.log.length >= Math.min(before, 490), 'log kept');
      noTemplateLeaks(res.entries, `online ${gm} turn ${t}`);
      validate(NS, s, `online ${gm} turn ${t}`);
      if ((gm === 'dating' || gm === 'relationship')) assert(!(s.enc && s.enc.type === 'combat'), 'no AI-started combat in romance modes');
      for (const n of s.npcs) assert(n.age >= 21, 'AI-created characters are adults');
    }
  }
  assert(aiTurns > 100, 'most turns used AI narration (' + aiTurns + ')');
  assert(fallbacks > 10, 'failures fell back offline (' + fallbacks + ')');
  assert(calls > 0);
  console.log(`  ✓ online mode: ${aiTurns} AI turns, ${fallbacks} offline fallbacks, state always valid`);
}

async function localTests() {
  // Fake local servers behind a stubbed fetch: Ollama (native API) and an OpenAI-compatible server.
  const calls = [];
  let openaiRejectsSchema = true;
  const turnJSON = (prompt) => JSON.stringify({
    narration: /you adjudicate/.test(prompt) ? 'You give it a go, and the street holds its breath.' : 'The scene shifts around you, warm and alive.',
    check: /you adjudicate/.test(prompt) ? { stat: 'cha', dc: 11, success: true } : { stat: 'none', dc: 0, success: true },
    effects: { hp: 0, energy: 0, money: 0, xp: 5, rep: 1, relationships: [], new_characters: [], items_gained: [], items_lost: [], move_to: '', new_place_description: '', focus: '', time_passes: false, goal_progress: 0, combat_enemy: '', combat_tier: 0 },
    choices: ['Wave at the crowd', 'Head home'],
  });
  const fakeFetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url, body, headers: init && init.headers });
    const reply = (status, obj) => ({ ok: status < 300, status, statusText: String(status), text: async () => JSON.stringify(obj) });
    if (url.startsWith('http://down')) throw new TypeError('Failed to fetch');
    if (url.endsWith('/api/tags')) return reply(200, { models: [{ name: 'llama3.2:latest', model: 'llama3.2:latest' }] });
    if (url.endsWith('/api/chat')) {
      assert.strictEqual(body.stream, false);
      assert(body.format && body.format.type === 'object', 'Ollama gets the JSON schema');
      assert(body.options && body.options.num_ctx >= 4096, 'Ollama context raised');
      return reply(200, { message: { role: 'assistant', content: turnJSON(body.messages[1].content) }, done: true });
    }
    if (url.endsWith('/v1/models')) return reply(200, { data: [{ id: 'local-model' }] });
    if (url.endsWith('/v1/chat/completions')) {
      if (body.response_format && openaiRejectsSchema) return reply(400, { error: { message: "'response_format' not supported" } });
      // Small-model style: chatter, code fence, trailing comma, curly quotes in prose
      const raw = 'Sure! Here is the turn:\n```json\n' + turnJSON(body.messages[1].content).replace(/}$/, ',}') + '\n```\nHope you enjoy!';
      return reply(200, { choices: [{ message: { role: 'assistant', content: raw }, finish_reason: 'stop' }] });
    }
    return reply(404, { error: 'not found' });
  };
  const NS = load(33, { online: true, globals: { fetch: fakeFetch, setTimeout, clearTimeout, AbortController } });
  const { E, O } = NS;

  // Parsing helpers
  const P = O.parseLoose;
  assert.strictEqual(P('{"narration":"hi there"}').narration, 'hi there');
  assert.strictEqual(P('<think>hmm {not this}</think>\n```json\n{"narration":"after think",}\n```').narration, 'after think');
  assert.strictEqual(P('{"narration":"cut off reply", "effects": {"hp": 0').narration, 'cut off reply');
  assert.strictEqual(P('{"narration":"broken \\"quote\\" json", effects: nope}').narration, 'broken "quote" json');
  assert(/rain/.test(P('The rain falls softly on the cobblestones as you step outside.').narration), 'prose fallback');
  assert.throws(() => P('ok'), /no JSON/);
  assert.throws(() => O.normalize({}), /no narration/);
  const n = O.normalize({ narration: 'x', check: { stat: 'CHA', dc: '12', success: 'true' }, effects: { money: '5', relationships: { name: 'Mei', affection: 3 } }, choices: [{ label: 'Go' }, '...', 'Stay'] });
  assert.deepStrictEqual([n.check.stat, n.check.dc, n.check.success, n.effects.money, n.effects.relationships.length, n.choices.join('|')], ['cha', 12, true, 5, 1, 'Go|Stay']);

  // Ollama end to end
  O.saveConfig({ provider: 'ollama', ollamaUrl: 'http://localhost:11434/', ollamaModel: '' });
  assert(!O.configured(), 'Ollama needs a model');
  assert.deepStrictEqual(Array.from(await O.listLocalModels()), ['llama3.2:latest']);
  O.saveConfig({ ollamaModel: 'llama3.2:latest' });
  assert(O.configured() && O.available(), 'Ollama ready');
  const s = E.newGame({ mode: 'sandbox', online: true, location: 'Paris', player: { name: 'Loc' } });
  for (const t of ['I juggle three apples for the crowd', 'look around', 'go to the cafe', 'meet someone new']) {
    const r = await O.turn(s, t);
    assert(r.online, 'Ollama turn used AI: ' + t + ' ' + (r.offlineReason || ''));
    validate(NS, s, 'ollama');
  }
  assert(calls.some((c) => c.url === 'http://localhost:11434/api/chat'), 'trailing slash trimmed');

  // OpenAI-compatible server without JSON-schema support: falls back to prompt-only JSON and parses messy output
  O.saveConfig({ provider: 'openai', openaiUrl: 'http://localhost:1234/v1', openaiModel: '', openaiKey: 'abc' });
  assert(O.configured());
  assert.deepStrictEqual(Array.from(await O.listLocalModels()), ['local-model']);
  const r2 = await O.turn(s, 'I write a poem on a napkin');
  assert(r2.online, 'OpenAI-compatible turn used AI ' + (r2.offlineReason || ''));
  const lastChat = calls.filter((c) => c.url.endsWith('/chat/completions')).pop();
  assert(!lastChat.body.response_format, 'retried without response_format');
  assert.strictEqual(lastChat.headers.Authorization, 'Bearer abc');
  assert(r2.entries.some((e) => /napkin|holds its breath/.test(e.s)), 'AI narration shown');

  // Unreachable server: clear message, offline fallback, and no "you appear to be offline" confusion
  O.saveConfig({ provider: 'ollama', ollamaUrl: 'http://down:11434' });
  const r3 = await O.turn(s, 'I dance in the rain');
  assert(r3.offlineReason && /couldn't reach Ollama/.test(r3.offlineReason), 'unreachable reason: ' + r3.offlineReason);
  validate(NS, s, 'local fallback');
  console.log('  ✓ local models: Ollama + OpenAI-compatible servers, messy replies, unreachable server');
}

async function cloudTests() {
  // Online OpenAI-compatible services (Gemini-style behaviour) behind a stubbed fetch.
  const calls = [];
  let mode = 'ok';
  const turnJSON = JSON.stringify({ narration: 'CLOUD: the café hums around you.', check: { stat: 'none', dc: 0, success: true }, effects: {}, choices: ['Order a coffee'] });
  const reply = (status, obj) => ({ ok: status < 300, status, statusText: String(status), text: async () => JSON.stringify(obj) });
  const fakeFetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    const auth = init && init.headers && init.headers.Authorization;
    calls.push({ url, body, auth });
    if (auth !== 'Bearer good-key') return reply(400, [{ error: { code: 400, message: 'Please pass a valid API key', status: 'INVALID_ARGUMENT' } }]);
    if (url.endsWith('/models')) return reply(200, { object: 'list', data: [{ id: 'models/text-embedding-004' }, { id: 'models/gemini-pro-lite' }, { id: 'models/gemini-flash' }, { id: 'models/imagen-3' }] });
    if (mode === 'rate') return reply(429, { error: { message: 'Resource has been exhausted (e.g. check quota).' } });
    if (body.response_format) return reply(400, { error: { message: 'Invalid JSON payload: additionalProperties is not supported' } });
    return reply(200, { choices: [{ message: { content: turnJSON }, finish_reason: 'stop' }] });
  };
  const NS = load(44, { online: true, globals: { fetch: fakeFetch, setTimeout, clearTimeout, AbortController } });
  const { E, O } = NS;
  O.saveConfig({ provider: 'cloud', cloudPreset: 'gemini', cloudKeys: { gemini: 'bad-key' } });
  assert(!O.configured(), 'needs a model too');
  // Wrong key: clear message, and it must NOT be mistaken for a schema problem
  await assert.rejects(O.listModels(), /rejected the API key/);
  O.saveConfig({ cloudModels: { gemini: 'gemini-flash' } });
  assert(O.configured() && O.available());
  const s = E.newGame({ mode: 'dating', online: true, location: 'Paris', player: { name: 'Cloud' } });
  const r0 = await O.turn(s, 'look around');
  assert(/rejected the API key/.test(r0.offlineReason || ''), 'bad key reason: ' + r0.offlineReason);
  assert(!O._noSchema['https://generativelanguage.googleapis.com/v1beta/openai'], 'bad key did not disable structured output');
  // Good key: models listed without "models/" prefix, non-chat models hidden, preferred ones first
  O.saveConfig({ cloudKeys: { gemini: 'good-key', groq: 'groq-key' } });
  const models = Array.from(await O.listModels());
  assert.deepStrictEqual(models, ['gemini-flash', 'gemini-pro-lite']);
  const r1 = await O.turn(s, 'I order a coffee and smile at the barista');
  assert(r1.online, 'cloud turn used AI: ' + r1.offlineReason);
  const chats = calls.filter((c) => c.url.endsWith('/chat/completions'));
  assert(chats[chats.length - 1].url === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert(!chats[chats.length - 1].body.response_format && chats[chats.length - 2].body.response_format, 'schema rejection fell back to prompt-only JSON');
  assert(chats[chats.length - 1].body.max_tokens >= 4000, 'cloud models get room for reasoning');
  // Rate limit: friendly reason, offline fallback, state valid
  mode = 'rate';
  const r2 = await O.turn(s, 'go to the park');
  assert(/rate limit/.test(r2.offlineReason || ''), 'rate reason: ' + r2.offlineReason);
  validate(NS, s, 'cloud rate limit');
  // Keys and models are remembered per service
  O.saveConfig({ cloudPreset: 'groq' });
  assert.strictEqual(O.config().localKey, 'groq-key');
  assert.strictEqual(O.config().localUrl, 'https://api.groq.com/openai/v1');
  assert(!O.configured(), 'groq still needs a model');
  O.saveConfig({ cloudPreset: 'gemini' });
  assert.strictEqual(O.config().localKey, 'good-key');
  assert(/Google Gemini · gemini-flash/.test(O.label()));
  console.log('  ✓ online services: presets, model lists, bad keys, schema fallback, rate limits');
}

async function claudeAiTests() {
  // Claude on claude.ai: the page asks Claude through window.claude.use('sample') — no key, the viewer's own plan.
  const calls = [];
  let mode = 'ok';
  const turn = { narration: 'CLAUDE.AI: rain beads on the café window as you look around.', check: { stat: 'none', dc: 0, success: true }, effects: { relationships: [] }, choices: ['Order a coffee', 'Sit by the window'] };
  const fakeSample = (input, opts) => {
    calls.push({ input, opts });
    if (mode === 'deny') return Promise.reject({ code: 'not_granted', message: 'declined' });
    if (mode === 'limit') return Promise.reject({ code: 'rate_limited', reason: 'usage_limit', message: 'limit' });
    if (mode === 'refused') return Promise.reject({ code: 'refused', message: 'no' });
    if (mode === 'slow') return new Promise((res, rej) => opts.signal.addEventListener('abort', () => rej({ code: 'cancelled', message: 'aborted' })));
    const text = mode === 'fenced' ? 'Here is the turn:\n```json\n' + JSON.stringify(turn) + '\n```' : JSON.stringify(turn);
    return Promise.resolve().then(() => { opts.onText({ text, delta: text }); return { text, truncated: false, modelTierApplied: opts.modelTier }; });
  };
  const fakeClaude = { use: async (name) => (name === 'sample' ? fakeSample : null) };
  const NS = load(45, { online: true, windowSelf: true, globals: { NSIM_ENV: 'artifact', claude: fakeClaude, AbortController, setTimeout, clearTimeout } });
  const { E, O } = NS;
  O.saveConfig({ provider: 'cloud' });
  assert.strictEqual(O.config().provider, 'claudeai', 'inside claude.ai only Claude-on-claude.ai is used');
  assert(!O.configured(), 'not ready before the viewer answers');
  const changes = [];
  O.initSample((st) => changes.push(st));
  assert.strictEqual(O.sampleState, 'checking');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepStrictEqual(changes, ['ready']);
  assert(O.configured() && O.available(), 'ready once sample resolves');
  assert.strictEqual(O.label(), 'Claude · Fast');
  // A normal turn: one self-contained input with rules, state, action and the JSON shape; never cached; stoppable
  const s = E.newGame({ mode: 'dating', online: true, location: 'Lisbon', player: { name: 'Ana' } });
  const statuses = [];
  O.statusHandler = (t) => statuses.push(t);
  const r1 = await O.turn(s, 'look around');
  O.statusHandler = null;
  assert(r1.online, 'claude.ai turn used AI: ' + r1.offlineReason);
  assert(r1.entries.some((e) => /CLAUDE\.AI/.test(e.s)), 'narration shown');
  const c1 = calls[calls.length - 1];
  assert(typeof c1.input === 'string' && /narrator and game master/.test(c1.input) && /PLAYER ACTION: look around/.test(c1.input) && /"narration":"\.\.\."/.test(c1.input), 'prompt carries rules, action and format');
  assert(!/schema describes/.test(c1.input), 'no reference to a schema the platform does not enforce');
  assert.strictEqual(c1.opts.cache, false);
  assert.strictEqual(c1.opts.modelTier, 'quick');
  assert(c1.opts.signal && typeof c1.opts.onText === 'function');
  assert(/allow it/.test(statuses[0]) && statuses.some((t) => /writing/.test(t)), 'first call mentions the consent prompt: ' + statuses.join(' | '));
  validate(NS, s, 'claude.ai turn');
  // Speed setting, and a reply wrapped in prose + a code fence
  O.saveConfig({ claudeaiTier: 'default' });
  assert.strictEqual(O.label(), 'Claude · Balanced');
  mode = 'fenced';
  const r2 = await O.turn(s, 'I climb onto the café roof to get a better view of the river');
  assert(r2.online, 'fenced reply parsed: ' + r2.offlineReason);
  assert.strictEqual(calls[calls.length - 1].opts.modelTier, 'default');
  assert(calls[calls.length - 1].opts.signal !== c1.opts.signal, 'a new AbortController per call');
  validate(NS, s, 'claude.ai freeform');
  // Stop button: the call is aborted and the turn uses offline narration
  mode = 'slow';
  const pending = O.turn(s, 'talk about music');
  await new Promise((r) => setTimeout(r, 5));
  O.stop();
  const r3 = await pending;
  assert(/stopped/.test(r3.offlineReason || ''), 'stop reason: ' + r3.offlineReason);
  validate(NS, s, 'claude.ai stopped');
  // Usage limit and refusals: offline this turn, Claude stays available
  mode = 'limit';
  const r4 = await O.turn(s, 'go to the park');
  assert(/usage limit/.test(r4.offlineReason || '') && O.configured(), 'usage limit: ' + r4.offlineReason);
  mode = 'refused';
  const r5 = await O.turn(s, 'look around');
  assert(/declined/.test(r5.offlineReason || '') && O.configured(), 'refused: ' + r5.offlineReason);
  // Declining the consent prompt switches Claude off for this visit, and stops further calls
  mode = 'deny';
  const r6 = await O.turn(s, 'look around');
  assert(/allowed/.test(r6.offlineReason || ''), 'deny reason: ' + r6.offlineReason);
  assert(!O.configured() && !O.available() && O.sampleState === 'off');
  const n = calls.length;
  await assert.rejects(O.call('anything'), /allowed/);
  assert.strictEqual(calls.length, n, 'no more calls after a decline');
  validate(NS, s, 'claude.ai declined');
  // Pages where the viewer offers no sample: hidden
  const NS2 = load(46, { online: true, windowSelf: true, globals: { NSIM_ENV: 'artifact', claude: { use: async () => null }, setTimeout } });
  NS2.O.initSample();
  await new Promise((r) => setTimeout(r, 5));
  assert.strictEqual(NS2.O.sampleState, 'unavailable');
  assert(!NS2.O.configured());
  // Outside claude.ai the option doesn't exist
  const NS3 = load(47, { online: true, windowSelf: true, globals: { setTimeout } });
  NS3.O.saveConfig({ provider: 'claudeai' });
  assert.strictEqual(NS3.O.config().provider, 'claude');
  NS3.O.initSample();
  assert.strictEqual(NS3.O.sampleState, 'unavailable');
  console.log('  ✓ Claude on claude.ai: prompt, speeds, stop, usage limits, refusals, declined consent');
}

onlineTests().then(localTests).then(cloudTests).then(claudeAiTests).catch((e) => { failures++; console.error('  ✗ online/local mode\n   ', e && e.stack); }).finally(() => {
  if (failures) { console.error(`\n${failures} test(s) failed`); process.exit(1); }
  console.log('\nAll tests passed.');
});
