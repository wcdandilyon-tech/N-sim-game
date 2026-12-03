# N-Sim — Play Anyone, Anywhere

A text-based **dating sim, relationship sim, D&D-style adventure, and sandbox** in one. Pick any location, play as anyone with any abilities, start in any situation, and type whatever you want to do. It runs entirely in your browser: **no install, no server, no account**.

## How to start

- **Easiest:** open `index.html` in any modern browser, including on your phone. Everything works offline.
- **As an installable app:** host the folder on any static host, such as GitHub Pages. It then caches itself for offline play, and you can use "Add to Home Screen".
- **Locally with a server (optional):** `python3 -m http.server` in this folder, then open http://localhost:8000.

## What you can do

| | |
|---|---|
| **Any location** | Type anything: "Tokyo", "a haunted village", "a space station", "my hometown". The game detects the setting style (modern, small town, campus, tropical, historical, fantasy, sci-fi, cyberpunk, post-apocalyptic, horror, western, pirate) and builds a town with matching places, names, jobs, shops and currency. You can also pick the style by hand. |
| **Any character** | Name, age (18+), gender, pronouns, who you're into, any role ("exiled princess", "barista", "dragon in human form"), appearance, and **custom abilities** ("Fireball", "Read minds", "Irresistible charm"…). Your role and scenario give fitting bonuses and starting gear. |
| **Any situation** | Write your starting scenario in your own words. You can start single, dating, engaged or married. |
| **4 modes** | ⚔️ **Adventure RPG** (quests, combat, loot, a villain's lair) · 💘 **Dating Sim** (strictly romance) · 🏡 **Relationship Sim** (partners, friends, family, jobs, drama) · 🌀 **Sandbox** (everything on). |
| **Difficulty** | Easy / Medium / Hard. This changes dice targets, starting stat points, how fast relationships grow, combat danger, money, training speed, and whether neglected relationships fade. |
| **Goals (optional)** | Find love, get married, win back your partner, defeat the villain, get rich, get famous, max every stat, or type your own. You can add a time limit, or have no goal at all. |
| **Stats & power** | Strength, Agility, Vitality, Intellect, Wisdom, Charisma, Allure and Luck. You can: spend points at setup; **train** stats at gyms, libraries, studios and more; level up for extra points; turn on **Unlimited power** (stat cap 99); or use cheats (`/max`, `/autowin`, `/money 1000`…). |
| **🔞 Mature mode** | Optional and behind an 18+ confirmation. It adds adult themes and steamy romance between adult characters. Scenes stay non-graphic and fade out. Every character is an adult, and consent is always respected. |

### Playing

Type what you want in plain words, or tap a suggestion:

> go to the café · meet someone new · ask her about herself · talk about music · flirt · give him the roses · ask them out · kiss her · train agility · work · shop · explore · attack · use Fireball · climb the clock tower and sing her name

- **Dice:** risky actions roll a d20 plus your stat modifier against a difficulty number. A natural 20 is a critical success; a natural 1 is a critical failure.
- **Romance path:** stranger → acquaintance → friend → close friend → flirting → dating → partner → engaged (you need a ring) → married.
- **People:** everyone has their own personality traits, likes and dislikes, and boundaries. Some only want friendship. Learn about them, remember what they love, and pick gifts and date choices that fit.
- **Time:** each day has 4 parts, and big actions use time and energy. Sleep to start a new day.
- **Panels:** 🧬 You (stats, abilities, cheats) · 💞 People · 🎒 Bag · 🗺️ Map · 📖 Journal (goal and quests).
- **Saving:** the game autosaves. There are also 6 save slots, and you can export or import save files to move between devices.

## Offline vs online

**Offline mode** is the full game. It has a rule engine plus a large library of hand-written, randomized narration for every action, place type, relationship stage, date scene and event. It also understands free-form actions ("I build a raft") and resolves them with the most fitting stat.

**Online mode (optional)** uses Claude as the narrator and game master. Add your own Claude API key in **Settings** (get one at [console.anthropic.com](https://console.anthropic.com/)).

- **Same rules both ways:** the offline engine still handles every dice roll, stat, relationship meter, money change and time step. That keeps online and offline play the same.
- **What Claude adds:** it writes the prose, handles any creative action (using real pre-rolled dice), and can bring in new characters and places. The engine limits every change Claude suggests to reasonable sizes.
- **Automatic fallback:** if a request fails (no internet, bad key, the model declines), that turn quietly falls back to offline narration.
- **Your key stays with you:** it is stored only in this browser (localStorage) and sent only to Anthropic's API. Usage is billed to your Anthropic account. Don't enter your key on a shared computer.
- **Mature content online** also follows the AI provider's usage policies, so some requests may be toned down or declined. Declined turns fall back to offline narration.

## Development

The game is plain HTML, CSS and JavaScript, with no build step.

```
index.html          app shell
css/style.css       styles (mobile-first, dark/light)
js/util.js          RNG, dice, text templating
js/data.js          stats, difficulties, genres/places, names, items, traits, topics
js/text.js          offline narration banks
js/world.js         genre detection, town & character generation
js/events.js        random events, goals, quests
js/parser.js        natural-language → intent parser
js/engine.js        the rules: actions, checks, relationships, dates, combat, time
js/online.js        optional Claude narrator (structured output, falls back to offline)
js/ui.js, main.js   interface
sw.js               offline cache when hosted
tests/              headless tests
```

Run the tests with Node 18+:

```
node tests/sim.test.js
```

The tests play thousands of random turns in every mode, setting and difficulty, including online turns against a fake narrator that returns broken or extreme output, and check that the game state always stays valid.
