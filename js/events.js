/* N-Sim — random events, goals and quests. */
(function (NS) {
  'use strict';
  const U = NS.U, D = NS.D;
  const EV = {};

  /*
   * Event: { id, modes, where, npc, weight, cond(state, npc), text, options:[{label, stat, dc, ok:{text,fx}, bad:{text,fx}}] }
   *  where: 'social' | 'danger' | 'any' | 'date' | 'home' | 'work'
   *  npc:   'new' (spawns a stranger) | 'known' | 'partner' | 'crush' | null
   *  fx:    { aff, attr, trust, money, hp, energy, xp, rep, item, meet, combat, quest, train, goal, companion }
   */
  EV.LIST = [
    {
      id: 'help_stranger', modes: ['all'], where: 'social', npc: 'new', weight: 4,
      text: 'You spot someone struggling with {a heavy box|a stuck door|a broken umbrella|a dropped armful of shopping}. [They] look[s] {flustered|frustrated|about to give up}.',
      options: [
        { label: 'Lend a hand', stat: 'str', dc: -3, ok: { text: 'You make it look easy. "My hero," [npc] laughs. "I\'m [npc]."', fx: { meet: true, aff: 10, attr: 4 } }, bad: { text: 'You both end up in a heap on the ground. At least [npc] is laughing. "I\'m [npc], by the way."', fx: { meet: true, aff: 5 } } },
        { label: 'Crack a joke to lighten the mood', stat: 'cha', dc: 0, ok: { text: '[npc] snorts with laughter. "Okay, you\'re funny. I\'m [npc]."', fx: { meet: true, aff: 8, attr: 3 } }, bad: { text: '[npc] is not in the mood for jokes.', fx: { meet: true, aff: -2 } } },
        { label: 'Walk on by', stat: null, ok: { text: 'You keep walking. Somewhere behind you, something crashes.', fx: {} } },
      ],
    },
    {
      id: 'lost_wallet', modes: ['all'], where: 'social', npc: null, weight: 2,
      text: 'You find a {wallet|coin purse|credit chit} on the ground. There\'s [money] inside and an ID card.',
      options: [
        { label: 'Track down the owner', stat: 'wis', dc: -2, ok: { text: 'You find the owner, who is so grateful they insist on a reward. Good karma.', fx: { money: 0.6, rep: 4, xp: 10 } }, bad: { text: 'You can\'t find the owner, so you hand it in. Still, you feel good.', fx: { rep: 2, xp: 5 } } },
        { label: 'Keep the cash', stat: null, ok: { text: 'You pocket it. Nobody saw. Probably.', fx: { money: 1, rep: -3 } } },
      ],
    },
    {
      id: 'performer', modes: ['all'], where: 'social', npc: null, weight: 2,
      text: 'A crowd has gathered around {a street performer|an open-mic stage|a dance circle}. Someone shouts for a volunteer and points at you.',
      options: [
        { label: 'Show off your moves', stat: 'agi', dc: 0, ok: { text: 'The crowd goes wild! People toss you tips.', fx: { money: 0.3, rep: 5, xp: 10 } }, bad: { text: 'You slip. The crowd laughs. Not with you.', fx: { rep: -2 } } },
        { label: 'Sing your heart out', stat: 'cha', dc: 0, ok: { text: 'Your voice silences the crowd — then they roar. Someone films it.', fx: { money: 0.3, rep: 6, xp: 10 } }, bad: { text: 'Your voice cracks on the high note. Brutal.', fx: { rep: -2 } } },
        { label: 'Politely decline', stat: null, ok: { text: 'You wave it off and watch instead.', fx: {} } },
      ],
    },
    {
      id: 'rival', modes: ['dating', 'relationship', 'sandbox', 'adventure'], where: 'social', npc: 'crush', weight: 3,
      text: 'Someone is laying it on thick with [npc] — {leaning way too close|buying [them] drinks|laughing way too loudly at [their] jokes}. [npc] glances at you.',
      options: [
        { label: 'Confidently step in', stat: 'cha', dc: 0, ok: { text: 'You slide in smoothly and the rival slinks away. [npc] looks relieved — and impressed.', fx: { aff: 6, attr: 8 } }, bad: { text: 'The rival makes you look foolish. [npc] winces on your behalf.', fx: { attr: -3 } } },
        { label: 'Out-flirt them', stat: 'allure', dc: 1, ok: { text: 'It\'s not even close. [npc] only has eyes for you now.', fx: { attr: 10 } }, bad: { text: 'You come on too strong. [npc] is uncomfortable with both of you.', fx: { aff: -4 } } },
        { label: 'Trust [npc] and stay cool', stat: 'wis', dc: -2, ok: { text: '[npc] excuses [themself] and comes straight to you. "Thanks for not making a scene."', fx: { trust: 8, aff: 4 } }, bad: { text: 'They leave together, chatting. Ouch... but nothing happens. Probably.', fx: { aff: -2 } } },
      ],
    },
    {
      id: 'spill', modes: ['all'], where: 'social', npc: 'new', weight: 2,
      text: '[npc] turns around too fast and spills {coffee|a drink|soup} all over you. [They] freeze[s], horrified.',
      options: [
        { label: 'Laugh it off', stat: 'cha', dc: -3, ok: { text: '"Guess I needed a new shirt anyway." [npc] laughs in relief and insists on buying you another. "I\'m [npc]."', fx: { meet: true, aff: 12, attr: 4 } }, bad: { text: 'Your laugh comes out a bit strangled. [npc] apologizes profusely. "I\'m [npc] — I\'m so sorry."', fx: { meet: true, aff: 4 } } },
        { label: 'Get angry', stat: null, ok: { text: '[npc] mumbles an apology and flees.', fx: { meet: true, aff: -10 } } },
      ],
    },
    {
      id: 'ambush', modes: ['adventure', 'sandbox'], where: 'danger', npc: null, weight: 6,
      text: 'You hear movement — [enemy_a] {steps out of hiding|blocks the path ahead|has been following you}!',
      options: [
        { label: 'Fight!', stat: null, ok: { text: 'You ready yourself for battle.', fx: { combat: 'random' } } },
        { label: 'Talk your way out', stat: 'cha', dc: 2, ok: { text: 'Somehow your words work. They back off.', fx: { xp: 10 } }, bad: { text: 'They aren\'t listening. Fight!', fx: { combat: 'random' } } },
        { label: 'Slip away', stat: 'agi', dc: 1, ok: { text: 'You vanish before they get close.', fx: { xp: 5 } }, bad: { text: 'They spot you. Fight!', fx: { combat: 'random' } } },
      ],
    },
    {
      id: 'quest_offer', modes: ['adventure', 'sandbox'], where: 'social', npc: 'known', weight: 3,
      cond: (s) => s.quests.filter((q) => !q.done).length < 3,
      text: '[npc] pulls you aside, looking worried. "I need help. {Something has been attacking people near|There\'s a reward for clearing out|Someone has to deal with what\'s lurking in} [qplace]."',
      options: [
        { label: 'Accept the quest', stat: null, ok: { text: '"Thank you. Truly." [npc] tells you everything [they] know[s].', fx: { quest: true, aff: 5 } } },
        { label: 'Haggle for a bigger reward', stat: 'cha', dc: 0, ok: { text: '[npc] grudgingly agrees to pay more.', fx: { quest: 1.5 } }, bad: { text: '[npc] frowns. "Fine, forget it."', fx: { aff: -4 } } },
        { label: 'Decline', stat: null, ok: { text: '"I understand," [npc] says, disappointed.', fx: { aff: -2 } } },
      ],
    },
    {
      id: 'gamble', modes: ['all'], where: 'social', npc: null, weight: 2,
      text: 'A {card game|dice game|shell game|betting pool} catches your eye. The stakes look juicy.',
      options: [
        { label: 'Bet big', stat: 'luck', dc: 2, ok: { text: 'JACKPOT! The table erupts.', fx: { money: 0.6, xp: 5 } }, bad: { text: 'You lose. Badly.', fx: { money: -0.4 } } },
        { label: 'Count cards / read the table', stat: 'int', dc: 1, ok: { text: 'You quietly clean up.', fx: { money: 0.35, xp: 8 } }, bad: { text: 'Someone notices and you\'re asked to leave.', fx: { rep: -2 } } },
        { label: 'Walk away', stat: null, ok: { text: 'The house always wins. Not today, though.', fx: {} } },
      ],
    },
    {
      id: 'fortune', modes: ['all'], where: 'social', npc: null, weight: 1,
      text: 'An old {fortune teller|mystic|street prophet} grabs your wrist. "I see your future..."',
      options: [
        { label: 'Listen closely', stat: 'wis', dc: 0, ok: { text: '"Love waits where you least expect it. And danger, where you most do." The words stay with you. (+Luck training)', fx: { train: 'luck', xp: 5 } }, bad: { text: 'It\'s gibberish. They also want money.', fx: { money: -0.05 } } },
        { label: 'Pull away', stat: null, ok: { text: 'You leave. They cackle behind you.', fx: {} } },
      ],
    },
    {
      id: 'partner_time', modes: ['relationship', 'dating', 'sandbox'], where: 'any', npc: 'partner', weight: 3,
      text: '{Your phone buzzes|A message arrives|Someone delivers a note}: it\'s [npc]. "{I miss you. Can we spend some time together?|Feeling kind of low today. Come see me?|I made plans for us. Don\'t say no!}"',
      options: [
        { label: 'Drop everything and go', stat: null, ok: { text: 'You find [npc] and spend real time together. [They] [is] glowing.', fx: { aff: 8, trust: 5, companion: true, time: 1 } } },
        { label: 'Send something sweet instead', stat: 'cha', dc: -2, ok: { text: 'Your reply makes [npc] smile at [their] screen like an idiot.', fx: { aff: 4 } }, bad: { text: 'Your reply reads as dismissive.', fx: { aff: -4, trust: -2 } } },
        { label: 'Say you\'re busy', stat: null, ok: { text: '"...Okay." That one stings.', fx: { aff: -6, trust: -3 } } },
      ],
    },
    {
      id: 'argument', modes: ['relationship', 'sandbox'], where: 'any', npc: 'partner', weight: 2,
      text: '[npc] is upset. "{You never make time for me anymore.|Do you even listen when I talk?|I feel like I\'m always the one trying.}"',
      options: [
        { label: 'Listen and apologize sincerely', stat: 'wis', dc: 0, ok: { text: 'You really listen. [npc]\'s shoulders drop. "Thank you. I needed to hear that."', fx: { aff: 6, trust: 10 } }, bad: { text: 'You say the right words, but [npc] can tell you\'re just trying to end the fight.', fx: { aff: -5, trust: -3 } } },
        { label: 'Defend yourself', stat: 'cha', dc: 2, ok: { text: 'You explain your side calmly. [npc] concedes some points. You both do better.', fx: { trust: 4 } }, bad: { text: 'It turns into a real fight. Doors are slammed.', fx: { aff: -12, trust: -6 } } },
        { label: 'Grand romantic gesture', stat: 'allure', dc: 0, ok: { text: 'You sweep [npc] off [their] feet. The argument is forgotten — for now.', fx: { aff: 8, attr: 6, money: -0.15 } }, bad: { text: '"You can\'t just fix everything with flowers."', fx: { aff: -4 } } },
      ],
    },
    {
      id: 'jealous_partner', modes: ['dating', 'relationship', 'sandbox'], where: 'any', npc: 'partner', weight: 0,
      text: '[npc] confronts you, eyes stormy. "{I heard you were flirting with [other].|Who is [other]? People are talking.|I saw you with [other].}"',
      options: [
        { label: 'Come clean and apologize', stat: 'wis', dc: 1, ok: { text: '[npc] is hurt, but your honesty matters. "Don\'t make me regret trusting you."', fx: { aff: -6, trust: -4 } }, bad: { text: '"I can\'t even look at you right now."', fx: { aff: -15, trust: -10 } } },
        { label: 'Deny everything', stat: 'cha', dc: 4, ok: { text: '[npc] searches your face... and believes you. For now.', fx: { trust: -2 } }, bad: { text: '"You\'re lying. I can tell."', fx: { aff: -20, trust: -15 } } },
      ],
    },
    {
      id: 'birthday', modes: ['relationship', 'dating', 'sandbox'], where: 'any', npc: 'known_close', weight: 1,
      text: 'You realize — it\'s [npc]\'s birthday today!',
      options: [
        { label: 'Throw a surprise party', stat: 'cha', dc: 0, ok: { text: '[npc] walks in to cheers and confetti — and bursts into happy tears.', fx: { aff: 15, trust: 5, money: -0.1 } }, bad: { text: '[npc] finds out early. Still sweet, though.', fx: { aff: 6, money: -0.1 } } },
        { label: 'Plan a quiet, thoughtful evening', stat: 'wis', dc: -2, ok: { text: 'Just the two of you, [their] favorite things. Perfect.', fx: { aff: 12, attr: 4 } }, bad: { text: 'It\'s nice, but a bit low-key.', fx: { aff: 4 } } },
        { label: 'Forget about it', stat: null, ok: { text: '[npc] doesn\'t say anything. That\'s worse.', fx: { aff: -10 } } },
      ],
    },
    {
      id: 'promotion', modes: ['relationship', 'sandbox', 'dating'], where: 'work', npc: null, weight: 3,
      text: 'Your boss calls you in. "There\'s a promotion opening. Convince me you\'re the one."',
      options: [
        { label: 'Show your expertise', stat: 'int', dc: 1, ok: { text: 'You nail it. Promotion secured! Pay is going up.', fx: { rep: 10, xp: 25, flag: 'promoted', money: 0.3 } }, bad: { text: '"We\'ll keep you in mind." Ouch.', fx: { xp: 5 } } },
        { label: 'Charm your way in', stat: 'cha', dc: 1, ok: { text: 'Your boss is smiling by the end. Promotion!', fx: { rep: 10, xp: 25, flag: 'promoted', money: 0.3 } }, bad: { text: 'Your boss sees right through the flattery.', fx: { rep: -2 } } },
      ],
    },
    {
      id: 'rain', modes: ['all'], where: 'social', npc: 'new', weight: 2,
      text: 'The sky opens up — sudden {rain|downpour|storm}. You and a stranger, [npc], end up huddled under the same {awning|tree|doorway}.',
      options: [
        { label: 'Share your umbrella/coat', stat: 'allure', dc: -2, ok: { text: 'You stand close, laughing as the rain pours down. [npc] doesn\'t seem in a hurry to leave.', fx: { meet: true, aff: 8, attr: 8 } }, bad: { text: 'It\'s a little awkward, but you exchange names.', fx: { meet: true, aff: 3 } } },
        { label: 'Make small talk', stat: 'cha', dc: -2, ok: { text: 'By the time the rain stops, you\'re talking like old friends.', fx: { meet: true, aff: 10 } }, bad: { text: 'The silence is louder than the rain.', fx: { meet: true } } },
      ],
    },
    {
      id: 'lost_pet', modes: ['all'], where: 'social', npc: 'new', weight: 2,
      text: '[npc] is frantically calling for a lost {dog|cat|parrot|ferret}. "Have you seen [their] pet? Please!"',
      options: [
        { label: 'Help search', stat: 'wis', dc: 0, ok: { text: 'You spot it hiding nearby. [npc] hugs you in tears. "I owe you everything!"', fx: { meet: true, aff: 15, trust: 8, xp: 15 } }, bad: { text: 'You search for an hour. It turns up on its own, but [npc] is grateful you tried.', fx: { meet: true, aff: 6, energy: -10 } } },
        { label: 'Chase it down', stat: 'agi', dc: 1, ok: { text: 'A heroic dive — got it! [npc] cheers.', fx: { meet: true, aff: 12, attr: 4, xp: 15 } }, bad: { text: 'You eat dirt. The pet escapes. Eventually someone else catches it.', fx: { meet: true, aff: 3, hp: -3 } } },
      ],
    },
    {
      id: 'treasure', modes: ['adventure', 'sandbox'], where: 'danger', npc: null, weight: 3,
      text: 'You discover a {locked chest|hidden cache|strange sealed box} half-buried in the debris.',
      options: [
        { label: 'Pick the lock carefully', stat: 'agi', dc: 1, ok: { text: 'Click. Treasure!', fx: { money: 0.8, item: 'random', xp: 15 } }, bad: { text: 'A trap! Something sharp springs out.', fx: { hp: -6 } } },
        { label: 'Smash it open', stat: 'str', dc: 0, ok: { text: 'CRACK! The contents spill out.', fx: { money: 0.6, xp: 10 } }, bad: { text: 'Your hands hurt. The box doesn\'t.', fx: { hp: -3 } } },
        { label: 'Leave it', stat: null, ok: { text: 'Some things are better left alone.', fx: {} } },
      ],
    },
    {
      id: 'injured', modes: ['all'], where: 'any', npc: 'new', weight: 1,
      text: 'You find [npc] sitting on the ground, hurt and pale. "{I\'m fine. I\'m fine. I\'m... not fine.|Could you — help me up?}"',
      options: [
        { label: 'Patch [them] up', stat: 'wis', dc: 0, ok: { text: 'You stop the bleeding and get [them] on [their] feet. [npc] looks at you like you hung the moon.', fx: { meet: true, aff: 15, trust: 10, xp: 15, rep: 3 } }, bad: { text: 'You do your best and get [them] to help. [npc] thanks you weakly.', fx: { meet: true, aff: 6 } } },
        { label: 'Fetch help', stat: null, ok: { text: 'You run for help. [npc] squeezes your hand as [they]\'re carried off.', fx: { meet: true, aff: 6, rep: 2 } } },
      ],
    },
    {
      id: 'ex', modes: ['dating', 'relationship', 'sandbox'], where: 'social', npc: null, weight: 1,
      text: 'Of all the places — your ex just walked in. They see you. They\'re coming over.',
      options: [
        { label: 'Be gracious and unbothered', stat: 'wis', dc: 0, ok: { text: 'You handle it like a pro. Personal growth!', fx: { xp: 15, train: 'wis' } }, bad: { text: 'They push all your buttons. You leave rattled.', fx: { energy: -15 } } },
        { label: 'Make them see what they lost', stat: 'allure', dc: 1, ok: { text: 'You\'re radiant and unbothered. They leave looking wistful.', fx: { xp: 10, rep: 2 } }, bad: { text: 'They see right through it.', fx: { energy: -10 } } },
        { label: 'Hide', stat: 'agi', dc: -1, ok: { text: 'Ninja mode. They never saw you.', fx: {} }, bad: { text: '"...Are you hiding behind a plant?"', fx: { rep: -2 } } },
      ],
    },
    {
      id: 'parents', modes: ['relationship', 'sandbox', 'dating'], where: 'any', npc: 'partner', weight: 1,
      cond: (s, n) => n && D.STAGE_INDEX[n.stage] >= D.STAGE_INDEX.partner && !n.flags.metParents,
      text: '[npc] takes a deep breath. "So... my family wants to meet you. Dinner. Tonight."',
      options: [
        { label: 'Win them over with charm', stat: 'cha', dc: 1, ok: { text: 'By dessert, [npc]\'s family is asking when the wedding is. [npc] is mortified and delighted.', fx: { aff: 10, trust: 10, flag: 'metParents' } }, bad: { text: 'You call [their] parent the wrong name. Twice. The silence is deafening.', fx: { aff: -3, flag: 'metParents' } } },
        { label: 'Impress them with intelligence', stat: 'int', dc: 1, ok: { text: 'You and [npc]\'s parent bond over an obscure topic for an hour. Approved!', fx: { aff: 8, trust: 12, flag: 'metParents' } }, bad: { text: 'You come off as a know-it-all.', fx: { aff: -2, flag: 'metParents' } } },
      ],
    },
    {
      id: 'secret_admirer', modes: ['dating', 'sandbox', 'relationship'], where: 'any', npc: 'new_romance', weight: 1,
      text: 'You find a note tucked {under your door|in your pocket|beside your drink}: "{I can\'t stop thinking about you.|Meet me at [date_place]. — A secret admirer}"',
      options: [
        { label: 'Go meet them', stat: null, ok: { text: 'At [date_place], [npc] is waiting, nervous and hopeful. "I hoped you\'d come."', fx: { meet: true, aff: 10, attr: 15, travel: 'date_place' } } },
        { label: 'Ignore it', stat: null, ok: { text: 'You toss the note. Probably a prank. Probably.', fx: {} } },
      ],
    },
    {
      id: 'spar', modes: ['adventure', 'sandbox'], where: 'social', npc: 'known', weight: 1,
      text: '[npc] grins and tosses you a {practice sword|pair of gloves|training staff}. "Spar with me. Let\'s see what you\'ve got."',
      options: [
        { label: 'Go all out', stat: 'str', dc: 1, ok: { text: 'You win! [npc] laughs from the ground. "Okay. Okay. Rematch soon."', fx: { aff: 6, attr: 5, xp: 15, train: 'str' } }, bad: { text: '[npc] flattens you, then helps you up. "Not bad."', fx: { aff: 4, xp: 10, hp: -3 } } },
        { label: 'Fight smart', stat: 'agi', dc: 0, ok: { text: 'You dance around [npc] and tag [them] three times. Respect earned.', fx: { aff: 6, xp: 15, train: 'agi' } }, bad: { text: 'Too clever by half — you trip over your own feet.', fx: { aff: 3, xp: 8 } } },
      ],
    },
    {
      id: 'dance_invite', modes: ['dating', 'sandbox', 'relationship'], where: 'date', npc: 'new_romance', weight: 2,
      text: 'Music swells. [npc], [a_occ] you\'ve never met, holds out a hand. "Dance with me?"',
      options: [
        { label: 'Take [their] hand', stat: 'agi', dc: -1, ok: { text: 'You move together like it was rehearsed. By the end, [npc] is breathless and smiling.', fx: { meet: true, aff: 8, attr: 12 } }, bad: { text: 'You step on [their] toes, but [npc] laughs it off.', fx: { meet: true, aff: 4, attr: 3 } } },
        { label: 'Politely decline', stat: null, ok: { text: '[npc] shrugs and finds another partner.', fx: {} } },
      ],
    },
  ];

  /* ---------- Goals ---------- */
  EV.GOALS = {
    none: { label: 'No goal — free play', modes: ['all'] },
    love: { label: 'Find true love (become someone\'s partner)', modes: ['dating', 'adventure', 'sandbox', 'relationship'] },
    marry: { label: 'Get married', modes: ['dating', 'relationship', 'sandbox', 'adventure'] },
    casanova: { label: 'Go on dates with 3 different people', modes: ['dating', 'sandbox'] },
    popular: { label: 'Make 5 close friends', modes: ['dating', 'relationship', 'sandbox'] },
    save_rel: { label: 'Save your struggling relationship', modes: ['relationship'] },
    family: { label: 'Build a happy life (married + 3 close friends)', modes: ['relationship', 'sandbox'] },
    villain: { label: 'Defeat the great villain', modes: ['adventure', 'sandbox'] },
    legend: { label: 'Become a legend (reach level 10)', modes: ['adventure', 'sandbox'] },
    rich: { label: 'Make a fortune', modes: ['adventure', 'relationship', 'sandbox', 'dating'] },
    fame: { label: 'Become famous & respected (100 reputation)', modes: ['adventure', 'relationship', 'sandbox', 'dating'] },
    power: { label: 'Become all-powerful (max out every stat)', modes: ['adventure', 'sandbox'] },
    custom: { label: 'Custom goal (type your own)', modes: ['all'] },
  };

  EV.goalsForMode = function (mode) {
    return Object.entries(EV.GOALS).filter(([, g]) => g.modes.includes('all') || g.modes.includes(mode)).map(([id, g]) => ({ id, label: g.label }));
  };

  /** Map free-text custom goals to a trackable type where possible. */
  EV.classifyCustomGoal = function (text) {
    const t = String(text || '').toLowerCase();
    if (/\b(marry|married|wedding|wife|husband|spouse)\b/.test(t)) return 'marry';
    if (/\b(kill|defeat|destroy|slay|stop|overthrow|beat|vanquish)\b/.test(t)) return 'villain';
    if (/\b(rich|money|wealth|fortune|millionaire|billionaire|gold)\b/.test(t)) return 'rich';
    if (/\b(famous|fame|king|queen|ruler|emperor|empress|president|mayor|leader|respected|celebrity|star|idol)\b/.test(t)) return 'fame';
    if (/\b(strongest|powerful|all-powerful|god|max|unstoppable)\b/.test(t)) return 'power';
    if (/\b(level|legend|legendary|hero)\b/.test(t)) return 'legend';
    if (/\b(friends|popular|squad|crew)\b/.test(t)) return 'popular';
    if (/\b(love|girlfriend|boyfriend|partner|soulmate|relationship|date|crush|romance)\b/.test(t)) return 'love';
    return 'story';
  };

  EV.goalTarget = function (state, type) {
    const g = D.GENRES[state.world.genre] || D.GENRES.modern;
    switch (type) {
      case 'rich': return g.startMoney * 25;
      case 'fame': return 100;
      case 'legend': return 10;
      case 'popular': return 5;
      case 'casanova': return 3;
      case 'save_rel': return 80;
      case 'story': return 100;
      default: return 1;
    }
  };

  /** Returns {pct, text, done}. */
  EV.goalStatus = function (state) {
    const goal = state.goal;
    if (!goal || goal.type === 'none') return { pct: 0, text: 'Free play — no goal.', done: false };
    const p = state.player;
    const npcs = state.npcs;
    const si = (n) => D.STAGE_INDEX[n.stage] || 0;
    const maxStage = npcs.reduce((m, n) => Math.max(m, si(n)), 0);
    let pct = 0, text = '';
    switch (goal.type) {
      case 'love': pct = Math.min(1, maxStage / D.STAGE_INDEX.partner); text = maxStage >= D.STAGE_INDEX.partner ? 'You found love!' : `Closest relationship: ${D.STAGES[maxStage].label}`; break;
      case 'marry': pct = Math.min(1, maxStage / D.STAGE_INDEX.married); text = `Closest relationship: ${D.STAGES[maxStage].label}`; break;
      case 'casanova': { const n = npcs.filter((x) => x.flags.dates > 0).length; pct = n / goal.target; text = `${n}/${goal.target} people dated`; break; }
      case 'popular': { const n = npcs.filter((x) => si(x) >= D.STAGE_INDEX.close).length; pct = n / goal.target; text = `${n}/${goal.target} close friends (or more)`; break; }
      case 'save_rel': { const partner = npcs.find((x) => x.role === 'partner'); const a = partner ? partner.aff : 0; pct = partner ? Math.max(0, a) / goal.target : 0; text = partner ? `${partner.name}'s affection: ${Math.round(a)}/${goal.target}` : 'Relationship lost'; break; }
      case 'family': { const married = npcs.some((x) => x.stage === 'married'); const n = npcs.filter((x) => si(x) >= D.STAGE_INDEX.close && x.stage !== 'married').length; pct = ((married ? 1 : maxStage / D.STAGE_INDEX.married) + Math.min(3, n) / 3) / 2; text = `${married ? 'Married ✔' : 'Not married yet'} · ${Math.min(3, n)}/3 close friends`; break; }
      case 'villain': pct = state.flags.villainDefeated ? 1 : Math.min(0.95, (goal.progress || 0) / 100); text = state.flags.villainDefeated ? `${state.world.villain} is defeated!` : (state.world.lairUnlocked ? `You know where ${state.world.villain} hides. Go to ${EV.lairName(state)}.` : `Gather leads on ${state.world.villain}: complete quests and win fights.`); break;
      case 'legend': pct = p.level / goal.target; text = `Level ${p.level}/${goal.target}`; break;
      case 'rich': pct = p.money / goal.target; text = `${Math.round(p.money)}/${goal.target} ${D.GENRES[state.world.genre].currencyName}`; break;
      case 'fame': pct = Math.max(0, p.rep) / goal.target; text = `Reputation ${Math.round(p.rep)}/${goal.target}`; break;
      case 'power': { const cap = state.settings.unlimited ? 99 : 20; const n = D.STATS.filter((s) => p.stats[s] >= cap).length; pct = n / D.STATS.length; text = `${n}/${D.STATS.length} stats at max (${cap})`; break; }
      case 'story': pct = (goal.progress || 0) / 100; text = `Story progress: ${Math.round(goal.progress || 0)}%`; break;
      default: pct = 0; text = '';
    }
    pct = U.clamp(pct, 0, 1);
    const done = goal.done || pct >= 1;
    return { pct, text, done };
  };

  EV.lairName = function (state) {
    const l = state.places.find((p) => p.tags.includes('lair'));
    return l ? l.name : 'the lair';
  };

  /* ---------- Quests ---------- */
  EV.QUEST_TYPES = [
    { type: 'hunt', title: 'Clear out [qplace]', desc: 'Defeat [need] enemies at [qplace].' },
    { type: 'fetch', title: 'Recover the [relic]', desc: 'Search [qplace] for the [relic] and bring it back.' },
    { type: 'rescue', title: 'Rescue the missing [victim]', desc: 'Find the missing [victim] somewhere in [qplace].' },
  ];
  EV.RELICS = ['Silver Amulet', 'Lost Ledger', 'Family Heirloom', 'Stolen Cargo', 'Ancient Map', 'Encrypted Drive', 'Moonstone', 'Sealed Letter'];
  EV.VICTIMS = ['merchant', 'child\'s pet', 'scout', 'apprentice', 'courier', 'traveler'];

  EV.makeQuest = function (state, giver, rewardMult) {
    const dangers = state.places.filter((p) => p.tags.includes('danger') && !p.tags.includes('lair'));
    const place = U.pick(dangers) || state.places[0];
    const qt = U.pick(EV.QUEST_TYPES);
    const g = D.GENRES[state.world.genre] || D.GENRES.modern;
    const need = qt.type === 'hunt' ? U.int(2, 3) : 1;
    const vars = { qplace: place.name, need, relic: U.pick(EV.RELICS), victim: U.pick(EV.VICTIMS) };
    const q = {
      id: U.uid('q'),
      type: qt.type,
      title: U.expand(qt.title, vars),
      desc: U.expand(qt.desc, vars),
      place: place.key,
      need, have: 0,
      reward: { money: Math.round(g.startMoney * 0.6 * (rewardMult || 1) * (1 + state.player.level * 0.2)), xp: 60 + state.player.level * 15 },
      giver: giver ? giver.id : null,
      done: false,
    };
    state.quests.push(q);
    return q;
  };

  NS.EV = EV;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
