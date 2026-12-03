# N-Sim — Play Anyone, Anywhere

A text-based **dating sim, relationship sim, D&D-style adventure, and sandbox** in one. Pick any location, play as anyone with any abilities, start in any situation, and type whatever you want to do. It runs entirely in your browser: **no install, no server, no account**.

## How to start

- **Easiest:** open `index.html` in any modern browser on a computer. Everything works offline. For phones, see "Playing on your phone" below.
- **As an installable app:** host the folder on any static host, such as GitHub Pages. It then caches itself for offline play, and you can use "Add to Home Screen".
- **Locally with a server (optional):** `python3 -m http.server` in this folder, then open http://localhost:8000.

## Playing on your phone

1. **Put the game online (free, once):** on GitHub open this repository → **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, pick the branch with the game and the **/ (root)** folder, and press **Save**. About a minute later the game is live at `https://<your-username>.github.io/<repository-name>/`.
2. **Open that address on your phone** and add it to your home screen:
   - **iPhone (Safari):** Share button → **Add to Home Screen**.
   - **Android (Chrome):** ⋮ menu → **Add to Home screen** / **Install app**.
   It then opens full-screen like an app and keeps working offline.
3. **AI narration on a phone:** the easiest choice is an online service. **Google Gemini** has a free tier and is confirmed to work from the browser. Local models run on a computer. To use one from your phone, see the phone tip in Settings → Ollama.
4. **Move a game between devices:** Menu → **Copy save code** on one device, then Menu → **Paste a save code** on the other. Send the code to yourself in a note or message. No files needed.

The interface is built for phones: large touch targets, a typing box that stays above the keyboard, the back button closes panels, and the layout fits small screens such as the iPhone SE.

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
- **Saving:** the game autosaves. There are also 6 save slots, save codes you can copy and paste, and save files you can export or import.

## Offline vs AI narration

**Offline mode** is the full game. It has a rule engine plus a large library of hand-written, randomized narration for every action, place type, relationship stage, date scene and event. It also understands free-form actions ("I build a raft") and resolves them with the most fitting stat.

**AI narration (optional)** lets an AI model act as narrator and game master. Choose one in **Settings → AI narration**:

| Narrator | Cost | Setup |
|---|---|---|
| **Claude** | Paid (your Anthropic API key) | Paste a key from [console.anthropic.com](https://console.anthropic.com/). Best writing. |
| **Other online AI** | Several have free tiers | Pick a service: **Google Gemini** (free tier, key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey)), **OpenRouter** (free models end in `:free`), **Groq**, **Cerebras** or **Mistral** (free tiers), **OpenAI** or **DeepSeek** (paid), or any other OpenAI-compatible service. Paste your key, press **Find models**, pick one, then **Save**. Free tiers have rate limits; a turn that hits one uses offline narration. |
| **Ollama** | Free, runs on your computer | Install [Ollama](https://ollama.com/download), run `ollama pull llama3.2` (or `qwen2.5:7b` / `gemma3` for better stories), then start it with `OLLAMA_ORIGINS="*" ollama serve` so the game is allowed to connect (PowerShell: `$env:OLLAMA_ORIGINS="*"; ollama serve`). In Settings press **Find models**, then **Save**. |
| **LM Studio / llama.cpp / Jan / KoboldCpp** | Free, runs on your computer | Start the app's OpenAI-compatible local server (LM Studio: `http://localhost:1234/v1`) and allow browser (CORS) access in its server settings. Enter the address in Settings. |
| **In-browser model** (experimental) | Free, no install | Pick a model (about 0.9–5 GB) and press **Download & load**. It downloads once and then runs on your device's graphics chip, even offline. Needs a browser with WebGPU (recent desktop Chrome or Edge, some phones). |

**Inside claude.ai:** a copy of the game published as a claude.ai page can't reach outside services, but it can ask **Claude** directly. That needs no API key: it uses the viewer's own Claude plan, and claude.ai asks for permission the first time. Pick Fast, Balanced or Best in Settings. A Stop button appears while Claude is working.

To play on your phone with a computer's local model, start Ollama with `OLLAMA_HOST=0.0.0.0` as well, then enter `http://<computer's IP>:11434` in Settings (both devices on the same Wi-Fi).

Gemini is confirmed to accept calls straight from a web page. If another service won't connect from the browser, that service may not allow direct calls from web pages; try Gemini instead.

You can switch AI narration on or off anytime from the in-game ☰ menu.

Whichever narrator you pick:

- **Same rules:** the offline engine still handles every dice roll, stat, relationship meter, money change and time step, and it limits every change the AI suggests to sensible sizes. A small local model can't break your game.
- **What the AI adds:** it writes the scenes, handles any creative action (using real pre-rolled dice), and can bring in new characters and places.
- **Automatic fallback:** if a turn fails (server not running, too slow, unreadable reply, model declines), that turn quietly uses offline narration. The "Max wait per turn" setting controls how long to wait for slow local models.
- **Privacy:** local models keep everything on your device. API keys are stored only in this browser and sent only to the service they belong to; paid usage is billed to your account with that service. Don't enter a key on a shared computer.
- **Content rules:** every narrator gets the same in-game rules: all characters are adults, consent is respected, and mature mode stays non-graphic. Online services also apply their own usage policies, so some requests may be toned down or declined.
- **Quality:** smaller free models (1–4B) write simpler scenes and sometimes misread the situation. 7–8B models are noticeably better if your computer can run them.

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
js/online.js        optional AI narrator: Claude, online OpenAI-compatible services, Ollama, local servers, WebLLM
js/ui.js, main.js   interface
sw.js               offline cache when hosted
tests/              headless tests
```

Run the tests with Node 18+:

```
node tests/sim.test.js
```

The tests play thousands of random turns in every mode, setting and difficulty, including AI-narrated turns against fake Claude and local servers that return broken or extreme output, and check that the game state always stays valid.
