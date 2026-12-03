/* N-Sim — free-text intent parser (offline "understanding" of whatever you type). */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D;
  const P = {};

  const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'at', 'in', 'on', 'your', 'my', 'and', 'with', 'for', 'room', 'place', 'street', 's']);

  /** Find an NPC mentioned by name, or by pronoun (resolves to focus/companion). */
  P.findNpc = function (state, text) {
    const t = ' ' + text.toLowerCase() + ' ';
    let best = null, bestLen = 0;
    for (const n of state.npcs) {
      const names = [n.first, n.last, n.first + ' ' + n.last].filter(Boolean);
      for (const nm of names) {
        const lower = nm.toLowerCase();
        if (lower.length < 2 || STOP.has(lower)) continue;
        const re = new RegExp('[^a-zÀ-ɏ]' + lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\'s)?[^a-zÀ-ɏ]', 'i');
        if (re.test(t) && lower.length > bestLen) {
          // Prefer NPCs who are present or known
          best = n; bestLen = lower.length + (n.loc === state.loc ? 0.5 : 0);
        }
      }
    }
    if (best) return { npc: best, explicit: true };
    // Relationship words ("my girlfriend", "my wife")
    if (/\b(my )?(girlfriend|boyfriend|partner|wife|husband|fianc[eé]e?|spouse|lover|date|babe|baby|honey|darling)\b/.test(t)) {
      const order = ['married', 'engaged', 'partner', 'dating'];
      for (const st of order) {
        const n = state.npcs.find((x) => x.stage === st);
        if (n) return { npc: n, explicit: true };
      }
    }
    if (/\b(best friend|bestie|bff)\b/.test(t)) {
      const n = state.npcs.find((x) => x.relation === 'best friend');
      if (n) return { npc: n, explicit: true };
    }
    const rel = t.match(/\b(sister|brother|cousin|parent|mom|dad|mother|father|coworker|boss)\b/);
    if (rel) {
      const n = state.npcs.find((x) => x.relation && (x.relation === rel[1] || (/mom|dad|mother|father/.test(rel[1]) && x.relation === 'parent')));
      if (n) return { npc: n, explicit: true };
    }
    if (/\b(her|him|them|she|he|they|hers|his|their)\b/.test(t)) {
      const id = state.focus || state.companion;
      const n = state.npcs.find((x) => x.id === id);
      if (n) return { npc: n, explicit: false };
    }
    return null;
  };

  P.placeAliases = function (place) {
    const words = U.wordsIn(place.name).filter((w) => !STOP.has(w) && w.length > 2);
    const extra = {
      home: ['home', 'house', 'apartment', 'room', 'bed', 'quarters', 'dorm', 'shelter', 'cabin', 'suite', 'flat', 'place'],
      cafe: ['cafe', 'café', 'coffee', 'coffeeshop', 'diner', 'tearoom', 'noodle'],
      bar: ['bar', 'pub', 'tavern', 'saloon', 'cantina', 'inn', 'lounge'],
      club: ['club', 'nightclub', 'party', 'disco'],
      park: ['park', 'garden', 'gardens', 'outside', 'outdoors', 'lake', 'quad'],
      gym: ['gym', 'training', 'workout', 'dojo', 'grounds', 'studio'],
      library: ['library', 'books', 'archives', 'study', 'lab'],
      shop: ['shop', 'store', 'market', 'mall', 'shopping', 'shops'],
      work: ['work', 'job', 'office'],
      restaurant: ['restaurant', 'dinner', 'bistro', 'dining'],
      wild: ['wilderness', 'woods', 'forest', 'alley', 'alleys', 'jungle', 'badlands', 'outskirts'],
      dungeon: ['dungeon', 'ruins', 'mine', 'cave', 'reef', 'wreck'],
      lair: ['lair', 'hideout', 'fortress', 'citadel', 'base', 'manor', 'vault'],
      temple: ['temple', 'church', 'chapel', 'shrine'],
      beach: ['beach', 'shore', 'cove', 'sea', 'ocean'],
      clinic: ['clinic', 'hospital', 'medbay', 'doctor', 'ripperdoc'],
      castle: ['castle', 'palace', 'mansion', 'court'],
    }[place.type] || [];
    return Array.from(new Set(words.concat(extra, [place.key])));
  };

  P.findPlace = function (state, text) {
    const t = text.toLowerCase();
    const words = new Set(U.wordsIn(t));
    let best = null, bestScore = 0;
    for (const pl of state.places) {
      if (pl.hidden && !state.world.lairUnlocked) continue;
      if (t.includes(pl.name.toLowerCase())) return pl;
      let score = 0;
      for (const a of P.placeAliases(pl)) if (words.has(a)) score += a === pl.key ? 1.5 : 1;
      if (score > bestScore) { best = pl; bestScore = score; }
    }
    return best;
  };

  P.findTopic = function (text) {
    const t = text.toLowerCase();
    for (const [id, tp] of Object.entries(D.TOPICS)) if (tp.words.test(t)) return id;
    return null;
  };

  P.findStat = function (text) {
    const t = text.toLowerCase();
    for (const s of D.STATS) if (D.STAT_ALIASES[s].test(t)) return s;
    return null;
  };

  P.findItem = function (state, text) {
    const t = text.toLowerCase();
    let best = null, bestScore = 0;
    for (const it of state.player.inventory) {
      const nm = it.name.toLowerCase();
      if (t.includes(nm)) return it;
      const score = U.wordsIn(nm).filter((w) => w.length > 2 && !STOP.has(w) && t.includes(w)).length;
      if (score > bestScore) { best = it; bestScore = score; }
    }
    return best;
  };

  P.findAbility = function (state, text) {
    const t = text.toLowerCase();
    for (const ab of state.player.abilities) {
      const nm = ab.name.toLowerCase();
      if (t.includes(nm)) return ab;
    }
    for (const ab of state.player.abilities) {
      const words = U.wordsIn(ab.name).filter((w) => w.length > 3 && !STOP.has(w));
      if (words.some((w) => new RegExp('\\b' + w + '\\b').test(t))) return ab;
    }
    return null;
  };

  /** Guess which stat a free-form action leans on. */
  P.guessStat = function (text) {
    const t = text.toLowerCase();
    const table = [
      ['luck', /\b(gamble|bet|lottery|coin flip|flip a coin|dice|roll the dice|guess|lucky|pray for luck|scratch ticket|slot)\b/],
      ['allure', /\b(seduc\w*|pose|model|smolder|wink|dress up|show off my (body|looks)|strut|catwalk|attract\w*)\b/],
      ['int', /\b(hack\w*|solve|decode|decipher|repair|fix|build|craft|invent|calculat\w*|analy[sz]e|research|study|program|code|cook|brew|mix|engineer|translate|read)\b/],
      ['str', /\b(lift|push|pull|break|smash|bash|climb|carry|punch|wrestle|force|throw|kick|tackle|bend|rip|tear|chop|dig|arm wrestle)\b/],
      ['agi', /\b(jump|leap|dodge|sneak|run|sprint|dance|balance|catch|flip|parkour|ride|drive|steal|pickpocket|tumble|vault|race|juggle|shoot)\b/],
      ['vit', /\b(endure|hold (my|your) breath|survive|resist|withstand|march|chug|stay awake|swim|hike|eat (the|a) (spicy|whole))\b/],
      ['wis', /\b(notice|sense|listen|track|meditate|perceive|watch|calm|pray|forage|investigate|search|inspect|examine|heal|treat|read (the|his|her|their) (mind|face|body language))\b/],
      ['cha', /\b(convince|persuade|joke|perform|sing|lead|inspire|negotiate|bargain|haggle|speech|lie|bluff|befriend|charm|rally|entertain|tell a story|ask|beg|bribe)\b/],
    ];
    for (const [stat, re] of table) if (re.test(t)) return stat;
    return null;
  };

  const TRIVIAL = /^(i\s+)?(smile|grin|laugh|wave|nod|shrug|sigh|sit( down)?|stand( up)?|stretch|yawn|look around|wait|think|ponder|relax|blush|giggle|hum|whistle|order (a|some) \w+|eat( a| some)? \w+|drink( a| some)? \w+|lean back|cross my arms|take a deep breath|check my phone)\b/i;

  /**
   * Main parse. Returns { type, raw, npc, place, stat, topic, item, ability, ... }.
   */
  P.parse = function (state, input) {
    const raw = String(input || '').trim();
    const t = raw.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    const intent = { type: 'freeform', raw };
    if (!t) return { type: 'look', raw };

    // Slash / meta commands
    const slash = t.match(/^\/(\w+)\s*(.*)$/);
    if (slash) return { type: 'meta', cmd: slash[1], arg: slash[2], raw };
    if (/^(help|\?|commands|what can i do)\b/.test(t)) return { type: 'meta', cmd: 'help', raw };
    if (/^(stats|status|character|sheet|my stats)\b/.test(t)) return { type: 'meta', cmd: 'stats', raw };
    if (/^(inventory|inv|bag|items|my items)\b/.test(t)) return { type: 'meta', cmd: 'inventory', raw };
    if (/^(map|places|where can i go|locations)\b/.test(t)) return { type: 'meta', cmd: 'map', raw };
    if (/^(quests|journal|goal|goals|objective)\b/.test(t)) return { type: 'meta', cmd: 'journal', raw };
    if (/^(relationships|people|contacts|who do i know)\b/.test(t)) return { type: 'meta', cmd: 'people', raw };

    const npcRef = P.findNpc(state, t);
    if (npcRef) { intent.npc = npcRef.npc; intent.npcExplicit = npcRef.explicit; }
    intent.topic = P.findTopic(t);
    intent.item = P.findItem(state, t);
    intent.ability = P.findAbility(state, t);

    const is = (re) => re.test(t);
    const set = (type, extra) => Object.assign(intent, { type }, extra || {});

    // Combat-first verbs when a fight is active
    if (state.enc && state.enc.type === 'combat') {
      if (intent.ability && is(/\b(use|cast|activate|unleash|channel|summon|fire|trigger)\b|^[a-z ]+$/)) return set('ability');
      if (is(/\b(flee|run away|run|escape|retreat|get away|bail)\b/)) return set('flee');
      if (is(/\b(defend|block|parry|guard|brace|shield|dodge)\b/)) return set('defend');
      if (is(/\b(talk|reason|negotiate|persuade|convince|calm|surrender|mercy|spare|intimidate|threaten)\b/)) return set('talkdown');
      if (intent.item && is(/\b(use|drink|eat|apply|inject|quaff|consume|take)\b/)) return set('use');
      if (is(/\b(attack|hit|strike|punch|kick|stab|slash|shoot|fire|swing|smash|bash|bite|kill|fight|tackle|charge|cut|blast|thrust)\b/)) return set('attack');
    }

    if (intent.ability && is(/\b(use|cast|activate|unleash|channel|summon|trigger|power)\b/)) return set('ability');
    if (is(/\b(propose|marry me|will you marry|be my (wife|husband|spouse)|get engaged)\b/)) return set('propose');
    if (is(/\b(wedding|get married|tie the knot|elope)\b/)) return set('wedding');
    if (is(/\b(break up|breakup|dump|end (it|things|our relationship)|leave (her|him|them) for good)\b/)) return set('breakup');
    if (is(/\b(confess|i love you|love you|be my (girlfriend|boyfriend|partner|lover|significant other)|go steady|make (it|this|us) official|be exclusive|be together|be mine)\b/)) return set('confess');
    if (is(/\b(sleep with|make love|have sex|hook up|hookup|spend the night|take \w+ to bed|go to bed with|get intimate|get naked|undress|netflix and chill|go all the way|fool around|get frisky|bang|smash with|seduce)\b/)) return set('intimate');
    if (is(/\b(ask \w+ out|ask (her|him|them|\w+) on a date|go on a date|date with|take \w+ out|go out with|invite \w+ (to|for) (dinner|lunch|coffee|drinks|a drink|a movie|the movies)|wanna go out|want to go out|grab (dinner|coffee|drinks) with)\b/)) return set('askout');
    if (is(/\b(kiss|make out|smooch|peck|snog|lip lock)\b/)) return set('kiss');
    if (is(/\b(hug|cuddle|hold hands|hold (her|his|their) hand|embrace|snuggle|hold (her|him|them))\b/)) return set('hug');
    if (is(/\b(give|gift|present|offer|hand)\b/) && intent.item) return set('gift');
    if (is(/\b(apologi[sz]e|i'm sorry|im sorry|say sorry|make up with|make amends)\b/)) return set('apologize');
    if (is(/\b(insult|mock|roast|yell at|argue|tease (her|him|them) meanly|call (her|him|them) (stupid|ugly|an idiot)|be rude)\b/)) return set('insult');
    if (is(/\b(flirt|wink|pick ?up line|smolder|check (her|him|them) out|bedroom eyes|tease|seductive|sweet talk)\b/)) return set('flirt');
    if (is(/\b(compliment|praise|tell \w+ (she|he|they)('s| is| are) (beautiful|cute|handsome|pretty|gorgeous|hot|amazing|stunning)|you('re| are) (beautiful|cute|handsome|pretty|gorgeous|hot|amazing|stunning))\b/)) return set('compliment');
    if (is(/\b(ask (about )?(her|him|them)(self|selves)?\b|ask about (herself|himself|themself|themselves|yourself)|ask (her|him|them|\w+) about (her|him|them|herself|himself|themself|themselves|hobbies|interests|likes|life|past)|what (does|do) (she|he|they|\w+) like|get to know|hobbies|interests|what do you like|tell me about yourself)\b/)) return set('askabout');
    if (is(/\b(text|call|message|phone|dm|write (a )?letter to|send a (note|letter|message) to)\b/) && intent.npc) return set('text');
    if (is(/\b(invite|bring|take)\b.*\b(along|with me|home|to my|over)\b|\b(come with me|follow me|join me)\b|\bask \w+ to (come|go|join)\b/)) return set('invite', { place: P.findPlace(state, t.replace(/.*\b(to|at)\b/, '')) });
    if (is(/^(bye|goodbye|see you|later|farewell)\b|\b(say goodbye|leave the conversation|walk away from)\b/)) return set('goodbye');

    // Movement & world
    if (is(/\b(sleep|go to bed|go to sleep|crash for the night|turn in|call it a night)\b/)) return set('sleep');
    if (is(/\b(go|travel|walk|head|run|drive|fly|ride|teleport|return|visit|move|take me|swing by|stop by|hop over)\b/) || /^to\s/.test(t)) {
      const place = P.findPlace(state, t);
      if (place) return set('travel', { place });
    }
    if (is(/\b(rest|nap|relax|chill|lie down|take a break|meditate quietly)\b/) && !is(/\b(train|practice)\b/)) return set('rest');
    if (is(/\b(train|workout|work out|exercise|lift weights|study|practice|meditate|spar|jog|go for a run|do (push-?ups|sit-?ups|cardio|yoga)|hit the gym|level up my|improve my|grind)\b/)) return set('train', { stat: P.findStat(t) });
    if (is(/\b(work|shift|job|earn money|make money|get paid|clock in)\b/)) return set('work');
    if (is(/\b(sell)\b/)) return set('sell');
    if (is(/\b(shop|buy|purchase|browse|store|merchant|what'?s for sale)\b/)) return set('shop', { want: t.replace(/.*\b(buy|purchase)\b\s*(a|an|some|the)?\s*/, '') });
    if (intent.item && is(/\b(use|drink|eat|equip|wear|put on|wield|consume|apply|read|open|inject|quaff)\b/)) return set('use');
    if (is(/\b(attack|fight|hit|punch|kick|stab|slash|shoot|strike|smack|tackle|kill|murder|assault|brawl|start a fight|pick a fight|look for (a )?fight|hunt)\b/)) return set('attack');
    if (intent.ability && !intent.npc) return set('ability');
    if (is(/\b(meet (someone|people|new people)|mingle|socialize|make friends|find someone|look for (someone|people|love|a date)|people watch|scan the room|talk to (someone|strangers|a stranger)|chat up (someone|a stranger))\b/)) return set('mingle');
    if (is(/\b(explore|wander|look for trouble|adventure|scout|patrol|roam|venture|delve|dungeon|look around the area)\b/)) return set('explore');
    if (is(/\b(search|investigate|inspect|look for clues|examine|dig through|rummage|check the)\b/)) return set('search');
    if (is(/\b(sneak|hide|stealth|tiptoe|creep|slip past|lurk)\b/)) return set('sneak');
    if (is(/\b(steal|pickpocket|rob|shoplift|swipe|pilfer|loot)\b/)) return set('steal');
    if (is(/\b(intimidate|threaten|scare|menace|glare at)\b/)) return set('intimidate');
    if (is(/\b(lie|bluff|deceive|trick|con|fool|pretend)\b/)) return set('lie');
    if (is(/\b(persuade|convince|negotiate|haggle|bargain|talk (him|her|them|\w+) into|reason with)\b/)) return set('persuade');
    if (is(/\b(sing|sings|singing|dance|dances|dancing|perform|performing|play (music|guitar|piano|a song|the)|karaoke|busk|busking|show off|tell jokes|stand-?up)\b/) && !is(/\b(talk|chat|about)\b/)) return set('perform');
    if (is(/\b(pray|worship|give thanks)\b/)) return set('pray');
    if (is(/\b(quest|quests|bounty|bounties|job board|any work|need help|missions?)\b/)) return set('quests');
    if (is(/^(look|look around|where am i|examine area|describe|observe)\b/)) return set('look');
    if (is(/\b(talk|chat|speak|converse|greet|say hi|say hello|hello|hi\b|hey\b|ask|tell|catch up|hang out|spend time)\b/) || (intent.npc && intent.npcExplicit && t.split(/\s+/).length <= 3)) return set('talk');
    const focusHere = state.npcs.some((n) => n.id === state.focus && n.loc === state.loc);
    if (intent.topic && (intent.npc || focusHere) && (is(/\babout\b/) || t.split(/\s+/).length <= 5)) return set('talk');
    if (TRIVIAL.test(t)) return set('trivial');
    if (/^["'].*["']?$/.test(raw) || is(/^(say|says|i say|tell (her|him|them))\b/)) return set('say');
    intent.stat = P.guessStat(t);
    return intent;
  };

  NS.P = P;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
