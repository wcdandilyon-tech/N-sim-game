/* N-Sim — offline narration banks.
 * Template syntax: {a|b|c} random choice, [var] substitution, [They]/[them]/[their] + [s]/[is]/[has] agreement
 * for the NPC currently in focus. See U.expand. */
(function (NS) {
  'use strict';

  const T = {};

  T.MEET = [
    '{You nearly collide with|You bump shoulders with|You almost spill your drink on} someone at [place]. [npc], [a_occ], steadies you with {a laugh|a crooked grin|a startled look}. [They] [is] [look], with [feature].',
    'A [occupation] named [npc] catches your eye across [place]. [They] {smile[s]|nod[s]|raise[s] an eyebrow} at you — [look], with [feature].',
    '[npc] drops {a stack of papers|a bag of oranges|a handful of coins} right at your feet. You help gather everything up. "{Thanks — I\'m [npc], by the way.|You\'re a lifesaver. I\'m [npc].|Smooth save. I\'m [npc].}" [They] [is] [a_occ]: [look], with [feature].',
    'Someone asks if the spot next to you is free. That\'s how you meet [npc], [a_occ] who [is] [look], with [feature].',
    '[npc] is arguing with {a vending machine|a stubborn door|a map} when you walk up. "{Don\'t judge me.|This thing hates me.|Okay, you look like you know what you\'re doing.}" [They] [is] [a_occ] — [look], with [feature].',
    'You notice [npc] {reading alone|sketching something|laughing at something on [their] phone|staring into the distance} at [place]. [They] glance[s] up and catch[es] you looking. [They] [is] [a_occ]: [look], with [feature].',
  ];

  T.GREET = {
    hostile: ['[npc] sees you and {turns away|crosses [their] arms|mutters something under [their] breath}.', '[npc] gives you a cold look. "{What do you want?|Oh. It\'s you.|Make it quick.}"'],
    stranger: ['[npc] looks up as you approach. "{Can I help you?|Hi?|Hey there.}"'],
    acquaintance: ['[npc] recognizes you with a small wave. "{Oh, hey! [name], right?|Hey, it\'s you again.|Fancy seeing you here.}"'],
    friend: ['[npc] grins as you walk up. "{Hey, you!|[name]! Perfect timing.|There you are.}"', '[npc] waves you over. "{Come sit, I was just thinking about you.|Save me from boredom, please.|Hey, friend!}"'],
    close: ['[npc] practically lights up. "{[name]! Get over here.|My favorite person in [city]!|Finally, someone I actually like.}"'],
    crush: ['[npc] spots you and does a terrible job of hiding [their] smile. "{Oh — hi. Hi. Hey.|Well, look who it is.|I was hoping I\'d run into you.}"'],
    dating: ['[npc] meets you with a quick kiss on the cheek. "{Hey, you.|Missed you.|There\'s my favorite distraction.}"'],
    partner: ['[npc] pulls you into a warm hug and doesn\'t let go right away. "{Hi, love.|Mm. Hi.|Best part of my day.}"'],
    engaged: ['[npc] shows off [their] ring to nobody in particular, then kisses you. "{Hi, fiancé(e).|Still can\'t believe you\'re mine.|Hi, future spouse.}"'],
    married: ['[npc] slips [their] hand into yours like it belongs there. "{Hey, spouse.|There you are, love.|Home is wherever you are, you know.}"'],
  };

  T.TALK = {
    crit: [
      'Something clicks. You and [npc] talk until you lose track of time — [they] even tell[s] you something [they] rarely share{ with anyone| about [their] past| about [their] dreams}.',
      'The conversation is effortless. [npc] laughs so hard [they] snort[s], then laughs even harder about that. You feel like you\'ve known [them] for years.',
    ],
    ok: [
      'You and [npc] fall into an easy conversation about {everything and nothing|life in [city]|[their] work as [a_occ]|the people around you}. [They] laugh[s] more than once.',
      '[npc] opens up a little, telling you about [their] {day|plans|weirdest coworker|favorite spot in [city]}. You find yourself genuinely interested.',
      'The conversation flows. By the end, [npc] is leaning in and smiling.',
      'You trade stories with [npc]. [They] [has] a dry sense of humor you didn\'t expect.',
    ],
    fail: [
      'You try to make conversation, but it keeps stalling. [npc] glances {at [their] phone|around the room|at the exit} twice.',
      'You say something that lands wrong. [npc] gives you a polite, tight smile.',
      'There\'s an awkward silence that lasts about three seconds too long.',
    ],
    critfail: [
      'You somehow bring up {your ex|a very weird dream|your theory that birds aren\'t real} and can\'t stop. [npc] is visibly looking for an escape route.',
      'You accidentally insult [their] {job|outfit|hometown}. [npc]\'s smile freezes. Oof.',
    ],
  };

  T.TOPIC = {
    like: [
      '[npc]\'s eyes light up the moment you mention [topic]. "{No way — you\'re into [topic] too?|I could talk about [topic] all day.|Okay, now you have my attention.}"',
      'Mentioning [topic] is like flipping a switch. [npc] talks animatedly for ten minutes and you love every second.',
    ],
    dislike: [
      '[npc]\'s expression flattens at the mention of [topic]. "{Not really my thing.|Ugh. Anyway...|Can we talk about literally anything else?}"',
      '[npc] winces. "[topic]? Hard pass." You quickly change the subject.',
    ],
    neutral: [
      'You chat about [topic]. [npc] listens politely and shares a thought or two.',
      '[npc] nods along as you talk about [topic]. Not [their] passion, but [they] [is] curious.',
    ],
  };

  T.ASK = {
    like: ['You ask [npc] what [they] love. "{Honestly? [topic].|I\'ve always been into [topic].|Promise not to laugh? [topic].|[topic], hands down.}"', '"What makes you happy?" you ask. [npc] thinks, then smiles: "{[topic]. Always [topic].|Anything to do with [topic].}"'],
    dislike: ['[They] also admit[s] [they] can\'t stand [topic].', '"And for the record," [npc] adds, "[topic] is the worst."'],
    trait: ['You get the sense [npc] is [trait] — [traitnote].'],
    nothing: ['[npc] deflects with a smile. "{Ask me again when I know you better.|Wouldn\'t you like to know.|That\'s classified.}"'],
  };

  T.FLIRT = {
    crit: [
      'The air between you practically crackles. [npc] steps closer, voice lower: "{You\'re trouble, you know that?|Keep talking like that and see what happens.|I was hoping you\'d say something like that.}"',
      'You land the perfect line at the perfect moment. [npc] stares at you, then bursts out laughing, cheeks flushed. "{Okay. Okay, you win.|Who taught you to talk like that?|I\'m going to be thinking about that all day.}"',
    ],
    ok: [
      'You {tell [npc] [their] smile should be illegal|hold [npc]\'s gaze a beat longer than necessary|lean in and murmur something that makes [them] laugh}. [npc] {blushes|bites [their] lip|looks away, grinning}.',
      '"{Are you always this charming, or is it just for me?|Careful, I might start liking you.|Smooth. Very smooth.}" [npc] says, clearly enjoying it.',
      'You compliment [npc]\'s [feature]. [They] touch[es] [their] face self-consciously, but [they] [is] smiling.',
    ],
    fail: [
      'Your line comes out {clumsy|way too rehearsed|half-mumbled}. [npc] raises an eyebrow. "{Did you practice that?|...Okay.|Wow. Bold.}"',
      '[npc] laughs — but not quite with you.',
      '[npc] gives you a look that says "nice try."',
    ],
    critfail: [
      'You go for a smooth move and {trip over a chair|knock over [their] drink|call [them] by the wrong name}. [npc] stares. You want to evaporate.',
      'You wink. It turns into a full-face spasm. [npc] asks if you\'re having a medical emergency.',
    ],
    spicy: [
      'You let your gaze drift, slow and deliberate, and tell [npc] exactly what you\'ve been thinking about. [Their] breath catches. "{You can\'t just say things like that in public.|Is that a promise?|Keep going.}"',
      'You brush a strand of hair from [npc]\'s face and let your fingers linger along [their] jaw. "{Careful,}" [they] whisper[s], "{I bite.|I might not let you leave.|I\'ve been wanting you to do that.}"',
      'You lean close enough that [npc] can feel your breath on [their] neck. [They] shiver[s]. "{Not here,}" [they] murmur[s], not moving away at all.',
    ],
    friendzone: ['[npc] laughs warmly and gives your shoulder a friendly pat. "You\'re sweet. I\'m just not into you like that — but I like having you around."'],
    taken: ['[npc] smiles but holds up a hand. "Flattered, really. But I\'m seeing someone."'],
  };

  T.COMPLIMENT = {
    ok: ['You tell [npc] that [their] {laugh is contagious|style is amazing|energy brightens the room|[feature] is unforgettable}. [They] look[s] genuinely touched.', '"{You really think so?|Stop it. No, keep going.|That\'s the nicest thing anyone\'s said to me all week.}" [npc] beams.'],
    fail: ['Your compliment comes out a little backhanded. [npc] blinks. "...Thanks? I think?"'],
  };

  T.ASKOUT = {
    yes: ['"{I\'d love to.|Took you long enough.|Yes. Absolutely yes.|Hmm... okay, yes.|I thought you\'d never ask.}" [npc] says, [they\'re] smiling now.', '[npc] tries to play it cool and fails completely. "{Yeah. Yes. I mean — sure, that sounds nice.|It\'s a date.}"'],
    no: ['"{I\'m flattered, but... maybe not right now.|Let\'s get to know each other a bit better first.|I don\'t think I\'m ready for that yet.}" [npc] says gently.', '[npc] hesitates. "Ask me again sometime, okay? Just... not yet."'],
    friend: ['"Oh — I think of you as a friend. A really good one, though!" [npc] says, a little awkwardly.'],
  };

  T.DATE_START = [
    'You and [npc] head to [place] together. [They] [has] clearly put effort into {[their] outfit|looking good|[their] hair}, and [they] [is] trying not to look nervous.',
    'The date begins at [place]. [npc] arrives {right on time|five minutes late and flustered|early, which [they] immediately try to hide}.',
  ];
  T.DATE_END = {
    great: ['The night ends with [npc] standing close, eyes bright. "{I had an amazing time.|We should do this again. Soon.|Best date I\'ve had in years. Don\'t let it go to your head.}"', 'At the end of the date, [npc] squeezes your hand. "{Text me when you get home?|Same time next week?|I really like you, you know.}"'],
    good: ['It was a nice date. [npc] gives you a warm hug goodbye. "{Thanks for tonight.|That was fun.|Let\'s do this again.}"'],
    bad: ['The date fizzles out. [npc] says goodnight with a polite smile that doesn\'t quite reach [their] eyes.', '"{Well... thanks for the evening.|It was... something.|I should get going.}" [npc] says, already half turned away.'],
  };

  // Date mini-scenes: options = [label, stat, goodText, badText]
  T.DATE_SCENES = [
    { text: 'The {waiter brings the wrong order|vendor messes up your order|bartender mixes up your drinks}.', options: [['Laugh it off and swap plates playfully', 'cha', 'You turn the mix-up into a running joke. [npc] is giggling.', 'Your joke falls flat. Awkward.'], ['Politely sort it out', 'wis', 'You handle it with grace. [npc] seems impressed by how kind you were.', 'It takes forever to fix and the mood dips.'], ['Eat it anyway and make a dramatic food review', 'luck', 'It turns out to be delicious. You both laugh about the "happy accident."', 'It is very much not delicious.']] },
    { text: 'There\'s a lull in the conversation. [npc] fiddles with [their] {glass|sleeve|napkin}.', options: [['Ask about [their] dreams', 'wis', '[npc] opens up about what [they] really want from life. It\'s a beautiful moment.', 'The question feels too heavy too soon.'], ['Tell a funny story', 'cha', 'Your story has [npc] crying with laughter.', 'You lose the punchline halfway through.'], ['Hold [their] gaze and smile', 'allure', 'The silence turns into something warmer. [npc] smiles back.', '[npc] looks away, flustered in the wrong way.']] },
    { text: 'Music starts playing nearby and a few couples start dancing.', options: [['Ask [npc] to dance', 'agi', 'You move together like you\'ve practiced. [npc] is beaming.', 'You step on [their] foot. Twice.'], ['Do an over-the-top silly dance', 'cha', '[npc] joins in, laughing, and the whole place cheers.', 'People stare. [npc] hides [their] face.'], ['Just watch and talk', 'wis', 'You people-watch together, inventing backstories for everyone. It\'s delightful.', 'It\'s a little boring.']] },
    { text: '[npc] mentions [they] {got some bad news today|had a rough week|is nervous about something coming up}.', options: [['Listen and comfort [them]', 'wis', 'You listen with your whole attention. [npc] squeezes your hand gratefully.', 'You try, but you keep making it about yourself.'], ['Offer practical advice', 'int', 'Your advice is actually useful. [npc] looks at you differently now.', 'Your advice sounds preachy.'], ['Distract [them] with fun', 'cha', 'Soon [npc] has forgotten all about it.', '[npc] feels like you didn\'t take it seriously.']] },
    { text: 'A {street performer|fortune teller|photographer} approaches and offers to {perform a song for the couple|read your fortunes|take your photo}.', options: [['Go for it', 'luck', 'It\'s perfect — [npc] says [they]\'ll keep the memory forever.', 'It\'s a bit of a disaster, but at least it\'s memorable.'], ['Charm them into a discount', 'cha', 'You get it for free and [npc] is impressed by your smooth talking.', 'They are not charmed. [npc] winces.'], ['Politely decline and focus on [npc]', 'allure', '"I\'d rather just look at you," you say. [npc] melts a little.', 'It comes off cheesy.']] },
    { text: 'Someone from [npc]\'s past {walks by|recognizes [them]|waves from across the room}. [npc] stiffens.', options: [['Stay calm and supportive', 'wis', 'You keep things easy. [npc] relaxes and thanks you later.', 'You pry with too many questions.'], ['Charm the newcomer', 'cha', 'You handle it so smoothly the encounter ends in a laugh.', 'You make it weirder.'], ['Whisk [npc] away somewhere else', 'agi', 'A quick escape and a shared secret giggle. Romance!', 'You knock over a chair on the way out.']] },
    { text: 'It starts to {rain|get cold|get late}.', options: [['Offer your jacket', 'allure', '[npc] snuggles into your jacket and stays close.', 'Your jacket smells... questionable.'], ['Make a run for shelter together', 'agi', 'You end up laughing and soaked under an awning, faces close.', 'You slip and splash [npc].'], ['Suggest a cozy new spot nearby', 'int', 'You know the perfect place. [npc] is impressed.', 'It\'s closed.']] },
    { text: '[npc] challenges you to a little game: {trivia|darts|a guessing game|arm wrestling}.', options: [['Play to win', 'int', 'You win, and [npc] demands a rematch — eyes sparkling.', 'You lose spectacularly. [npc] is a little smug.'], ['Let [them] win (subtly)', 'wis', '[npc] wins and is delighted. You\'re pretty sure [they] didn\'t notice.', '[npc] notices. "Did you just LET me win?"'], ['Make it flirty: winner gets a kiss', 'allure', 'Whoever wins, you both win.', '[npc] rolls [their] eyes, but smiles.']] },
  ];

  T.KISS = {
    first: ['The world narrows to just the two of you. [npc] leans in, and your first kiss is {soft and a little hesitant|electric|everything you hoped}. When you part, [they] [is] smiling.', 'You both lean in at the same moment and almost bump noses — then laugh — and then kiss. It\'s perfect in its imperfection.'],
    ok: ['You pull [npc] close and kiss [them]. [They] melt[s] into it.', '[npc] kisses you back, slow and sweet, [their] hand resting on your chest.', 'You steal a kiss. [npc] steals one back. This could go on for a while.'],
    spicy: ['The kiss starts gentle and turns hungry. [npc]\'s hands find your waist, pulling you closer until there\'s no space left between you. When you finally break apart, you\'re both breathless.', '[npc] pins you gently against the wall and kisses you like [they]\'ve been waiting all day to do it. "{Hi,}" [they] breathe[s] against your lips.'],
    no: ['[npc] turns [their] head slightly and you catch [their] cheek. "{Not yet,}" [they] say[s] softly. "{Let\'s not rush.|Maybe someday.}"', '[npc] steps back with an awkward laugh. "Whoa — I don\'t think we\'re there."'],
  };

  T.HUG = {
    ok: ['You hug [npc]. [They] hug[s] back tight and [does]n\'t let go right away.', '[npc] relaxes into your arms. "{I needed that.|You give good hugs.|Mm. Stay a second.}"'],
    no: ['[npc] pats your back awkwardly. Okay, maybe not a hugger. Yet.'],
  };

  T.CONFESS = {
    yes: ['Your heart is pounding as you tell [npc] how you feel. [They] stare[s] at you for a long moment — then kiss[es] you. "{I feel the same. I have for a while.|Yes. A thousand times yes.|I was scared you\'d never say it.}" You\'re officially together.', '[npc] covers [their] face, laughing and crying at once. "{Yes, idiot. Obviously yes.|You mean it? ...Okay. Yes. Let\'s do this.}"'],
    no: ['[npc] takes your hands gently. "{I care about you. I\'m just not ready for that yet.|I need a little more time to be sure.|This means a lot. But I can\'t say yes. Not yet.}"'],
  };

  T.PROPOSE = {
    yes: ['You drop to one knee. [npc]\'s hands fly to [their] mouth. "{Yes! Yes, yes, YES!|Are you serious? ...YES!|I— of course. Of course I will.}" [They] throw[s] [their] arms around you. You\'re engaged!'],
    no: ['[npc] looks at the ring, then at you, eyes glistening. "{I love you. But I\'m not ready for this. Not yet.|Can we... wait a little longer?}"'],
    noring: ['You\'d want a ring for this. Maybe find a shop that sells one.'],
  };

  T.WEDDING = ['The day arrives. [place] is filled with {flowers|candlelight|friends and music}. [npc] meets you at the altar looking {radiant|breathtaking|like a dream}. Vows are spoken, rings exchanged, and when you kiss, everyone cheers. You\'re married!'];

  T.INTIMATE = {
    spicy: [
      'The door clicks shut behind you. [npc] pulls you close, and for a long while there are no words — only slow kisses, wandering hands, and clothes that end up somewhere on the floor. Later, tangled in the sheets, [npc] traces lazy circles on your skin and laughs softly. "{We should have done that weeks ago.|Stay the night?|I don\'t want to move. Ever.}"',
      '[npc] takes your hand and leads you inside without a word. What follows is heated, tender, and unhurried — the kind of night that rewrites your whole week. Afterward, [they] rest[s] [their] head on your chest, heart still racing. "{Wow.|Again in five minutes?|I think I\'m in trouble with you.}"',
      'Candlelight, a slow song, and [npc]\'s lips on your neck. The evening dissolves into warmth, skin, and whispered names. When the sun comes up, you\'re still wrapped around each other.',
    ],
    tame: ['You and [npc] spend the night curled up together, talking until the early hours and falling asleep in each other\'s arms. *(Mature mode is off — the story fades to black.)*'],
    no: ['[npc] puts a gentle hand on your chest. "{Not tonight. I\'m not ready.|I want to take things slower.|Let\'s just stay like this, okay?}" You respect that — and [they] notice[s].'],
    public: ['You\'re in public! Maybe find somewhere more private first — like your place, or somewhere secluded.'],
  };

  T.GIFT = {
    love: ['[npc] unwraps the [item] and gasps. "{How did you know?!|This is perfect. YOU\'RE perfect.|I\'m going to cry. I\'m crying.}"', '[npc] clutches the [item] to [their] chest. "{Nobody\'s ever gotten me something this thoughtful.|I love it. I love it so much.}"'],
    like: ['[npc] smiles at the [item]. "{Aw, thank you!|That\'s really sweet of you.|I\'ll treasure this.}"'],
    meh: ['[npc] looks at the [item] with polite confusion. "{Oh! ...Thanks.|That\'s... nice.|Huh. Okay!}"'],
    hate: ['[npc] holds the [item] like it might bite. "{Is this a joke?|You really don\'t know me, do you?|...I\'ll regift this.}"'],
  };

  T.APOLOGY = {
    ok: ['You apologize sincerely. [npc] sighs, and some of the tension leaves [their] shoulders. "{Okay. Thank you for saying that.|Apology accepted. Don\'t do it again.|I appreciate that.}"'],
    fail: ['[npc] isn\'t ready to hear it. "{Sorry doesn\'t fix everything.|Just — give me some space.}"'],
  };

  T.INSULT = ['You say something cutting. [npc]\'s face hardens. "{Wow. Okay.|Noted.|You\'re going to regret that.}"', '[npc] stares at you, hurt. "I thought you were better than that."'];

  T.BREAKUP = ['You tell [npc] it\'s over. [They] [is] quiet for a long time. "{I saw this coming.|...Okay. Take care of yourself.|You\'ll regret this.}"'];

  T.TRAIN = {
    str: ['You {lift until your arms shake|grind through a brutal strength session|spar until you\'re dripping sweat}.', 'Rep after rep, you push past what you thought you could do.'],
    agi: ['You run {sprint drills|footwork drills|an obstacle course} until your reflexes feel razor sharp.', 'You practice {dodging|balance|quick-draw} drills for hours.'],
    vit: ['You {run until your lungs burn|swim lap after lap|do endless endurance circuits}.', 'You push your stamina to the limit and come back stronger.'],
    int: ['You bury yourself in {books|research|problem sets|old texts} and actually understand it.', 'Hours of focused study leave your brain buzzing.'],
    wis: ['You {meditate|journal|people-watch with careful attention|reflect quietly} and feel more grounded.', 'You practice reading the room — and yourself.'],
    cha: ['You practice {public speaking|telling stories|small talk with strangers|your best jokes} until it comes naturally.', 'You chat up everyone you can find. Confidence is a muscle.'],
    allure: ['You {work on your style|practice posture and presence|treat yourself to a full glow-up|perfect your smolder in a mirror}.', 'A new look, a new energy. People are starting to notice.'],
    luck: ['You {follow your hunches all day|play games of chance|take a few calculated risks} and feel fortune tilting your way.', 'You find a four-leaf clover. Probably a sign.'],
  };

  T.WORK = {
    ok: ['You put in a solid shift as [job]. {It\'s tiring but honest work.|Your boss actually compliments you.|Time flies.}', 'You work hard as [job] and get paid. {Not glamorous, but money is money.|A customer leaves you a tip.|You even enjoy parts of it.}'],
    great: ['You absolutely crush your [job] shift. {Your boss hands you a bonus.|Word gets around that you\'re excellent.|You earn twice what you expected.}'],
    bad: ['Your [job] shift is a disaster. {You break something expensive.|You get yelled at.|You\'re sent home early with half pay.}'],
  };

  T.REST = ['You rest and recover. {The world feels a little brighter.|Your aches fade.|You feel recharged.}'];
  T.SLEEP = ['You sleep {deeply|like a rock|surprisingly well|through the night}. A new day begins.', 'You crash into bed and wake up refreshed.'];
  T.SLEEP_TOGETHER = ['You fall asleep next to [npc], [their] breathing slow and steady beside you. You wake up to [them] smiling at you.'];

  T.TRAVEL = ['You make your way to [place]. [desc]', 'You head over to [place]. [desc]', 'A short trip later, you arrive at [place]. [desc]'];

  T.EXPLORE = {
    find_money: ['You poke around [place] and find [money] someone must have dropped.', 'Luck is on your side — you spot [money] tucked away at [place].'],
    find_item: ['Exploring [place], you discover {a|an unexpected} [item]!', 'Hidden in a corner of [place], you find [item_a].'],
    nothing: ['You explore [place] but find nothing special. [ambient]', 'You wander around [place] for a while. [ambient]'],
    ambient: ['You take in [place]. [ambient]'],
  };

  T.COMBAT = {
    start: ['[Enemy_a] {lunges out of the shadows|blocks your path|attacks without warning|appears, snarling}!', 'Trouble! [Enemy_a] {charges at you|draws a weapon|circles you, looking for an opening}.'],
    hit: ['You strike [enemy] for [dmg] damage!', 'Your attack lands hard — [dmg] damage to [enemy].', 'You find an opening and hit [enemy] for [dmg].'],
    crit: ['CRITICAL HIT! You hit [enemy] with devastating force for [dmg] damage!', 'A perfect strike! [enemy] reels from [dmg] damage!'],
    miss: ['Your attack misses [enemy].', '[enemy] dodges your strike.', 'You swing wide — [enemy] sidesteps.'],
    enemyHit: ['[enemy] hits you for [dmg] damage.', '[enemy] lands a blow — you take [dmg] damage.', 'Pain flares as [enemy] strikes you for [dmg].'],
    enemyMiss: ['[enemy] attacks, but you dodge.', '[enemy]\'s attack glances off harmlessly.', 'You block [enemy]\'s strike.'],
    win: ['[enemy] falls! You stand victorious.', 'With a final blow, [enemy] is defeated.', '[enemy] collapses. The fight is over.'],
    flee: ['You break away and escape!', 'You run for it — and make it out.'],
    fleeFail: ['You try to escape but [enemy] cuts you off!'],
    defend: ['You brace yourself and raise your guard.'],
    talkWin: ['Your words reach [enemy]. {They lower their weapon and back away.|They hesitate, then flee.|They decide you\'re not worth the trouble.}'],
    talkFail: ['[enemy] isn\'t interested in talking.'],
    lose: ['Everything goes dark...'],
  };

  T.FREEFORM = {
    crit: ['You [action] — and it goes better than you could have dreamed.', 'You [action] with stunning success. Even you are impressed.'],
    ok: ['You [action]. It works.', 'You [action], and things go your way.', 'You [action] successfully.'],
    fail: ['You try to [action], but it doesn\'t quite work out.', 'You attempt to [action]. No luck this time.'],
    critfail: ['You try to [action] and it goes spectacularly wrong.', 'You attempt to [action]. Disaster. Everyone saw.'],
    plain: ['You [action].'],
  };
  T.FREEFORM_STAT_FLAVOR = {
    str: { ok: 'Raw strength carries you through.', fail: 'You just aren\'t strong enough — yet.' },
    agi: { ok: 'Quick and nimble, you pull it off.', fail: 'Your timing is off by a hair.' },
    vit: { ok: 'You grit your teeth and endure.', fail: 'You run out of steam.' },
    int: { ok: 'A clever approach does the trick.', fail: 'You can\'t quite figure it out.' },
    wis: { ok: 'Your instincts were right.', fail: 'You misread the situation.' },
    cha: { ok: 'Your confidence wins people over.', fail: 'Nobody buys it.' },
    allure: { ok: 'People can\'t help but be drawn to you.', fail: 'Your charm misses the mark.' },
    luck: { ok: 'Fortune smiles on you.', fail: 'Luck isn\'t with you today.' },
  };

  T.SOCIAL = {
    persuade_ok: ['Your argument is airtight. [target] {agrees|comes around|nods slowly}.'],
    persuade_fail: ['[target] isn\'t convinced.'],
    intimidate_ok: ['You loom. [target] {swallows hard|backs down|gives you what you want}.'],
    intimidate_fail: ['[target] laughs in your face.'],
    lie_ok: ['Your lie is flawless. [target] buys every word.'],
    lie_fail: ['[target] narrows [their] eyes. "{I don\'t believe you.|Nice try.}"'],
  };

  T.SNEAK = { ok: ['You slip through the shadows unseen.'], fail: ['A loose {board creaks|can clatters|twig snaps}. Someone looks your way.'] };
  T.STEAL = { ok: ['Your fingers are quick. You pocket [money] without anyone noticing.'], fail: ['"HEY!" You\'re caught red-handed!'] };
  T.SEARCH = {
    ok: ['You search carefully and find {a clue|something useful|a hidden compartment}.', 'Your careful search pays off.'],
    fail: ['You search but come up empty-handed.'],
  };

  T.LEVELUP = ['✨ LEVEL UP! You are now level [level]. You gained [points] stat point[plural] — spend them in the Character panel.'];
  T.STATUP = ['📈 Your [stat] increased to [value]!'];

  T.GAMEOVER = ['You collapse. When you wake, you\'re back at [place], bruised and lighter in the pocket.'];

  T.NO_TARGET = ['There\'s nobody here to do that with. Try exploring or going somewhere social.'];

  T.OPENING = [
    'Welcome to [city]. [genre_intro]',
  ];
  T.GENRE_INTRO = {
    modern: 'The city hums around you — traffic, chatter, and a thousand stories in motion.',
    smalltown: 'Everybody knows everybody here, and by tomorrow, they\'ll know you too.',
    campus: 'A new semester, new faces, and the whole campus buzzing with possibility.',
    tropical: 'Warm wind, turquoise water, and the feeling that anything could happen.',
    historical: 'The Season has begun, and every drawing room whispers of fortunes and scandals.',
    fantasy: 'Banners flutter from stone towers, and adventure hangs in the air like woodsmoke.',
    scifi: 'Stars wheel past the viewports, and the station never truly sleeps.',
    cyberpunk: 'Neon bleeds through the rain. In this city, everything has a price.',
    postapoc: 'The old world is gone. What\'s left belongs to whoever is brave enough to take it.',
    horror: 'Fog curls through the streets, and the locals lock their doors before sundown.',
    western: 'Dust, sun, and the distant clink of spurs. The frontier makes its own rules.',
    pirate: 'Salt wind fills the sails, and somewhere out there, treasure waits.',
  };

  NS.T = T;
})(typeof window !== 'undefined' ? (window.NS = window.NS || {}) : (globalThis.NS = globalThis.NS || {}));
