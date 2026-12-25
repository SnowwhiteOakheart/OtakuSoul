# OtakuSoul

**English** · [Deutsch](README.de.md) · **[Download for free](https://github.com/SnowwhiteOakheart/OtakuSoul/releases/latest)** · [Website](https://snowwhiteoakheart.github.io/OtakuSoul/?lang=en) · [Demo](#demo) · [Getting started](#quick-start)

[![Shiori opens a book in the library and the OtakuSoul mascot floats out of its pages.](docs/assets/shiori-library.webp)](https://snowwhiteoakheart.github.io/OtakuSoul/?lang=en)

**Your story lives on.** Meet AI characters who remember you. Tell Shiori about your upcoming recital, join her at the school festival or challenge her to a game of Four in a Row.

OtakuSoul is **free and open source** for Windows, Linux and macOS on Apple silicon. Download local models to play offline after setup, or connect a cloud provider.

[![GitHub Release](https://img.shields.io/github/v/release/SnowwhiteOakheart/OtakuSoul?color=blue&logo=github)](https://github.com/SnowwhiteOakheart/OtakuSoul/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/SnowwhiteOakheart/OtakuSoul/total?color=success&logo=github)](https://github.com/SnowwhiteOakheart/OtakuSoul/releases)
[![Open Issues](https://img.shields.io/github/issues/SnowwhiteOakheart/OtakuSoul?color=orange&logo=github)](https://github.com/SnowwhiteOakheart/OtakuSoul/issues)
[![Closed Issues](https://img.shields.io/github/issues-closed/SnowwhiteOakheart/OtakuSoul?color=purple&logo=github)](https://github.com/SnowwhiteOakheart/OtakuSoul/issues?q=is%3Aissue+is%3Aclosed)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)

## ✨ New in 0.8.4

**Hear how your character feels.** With **Higgs Audio v3**, every sentence carries its own feeling, from affection to pride. You can even hear \*laughs\*, \*sighs\* or \*sneezes\*. The model runs locally, needs about 5.6 GB of video memory and speaks with your cloned or designed voices. It is licensed for non-commercial use only. The app shows you the licence before the download.

* **Navigation with names:** hover over the sidebar and it opens. Use the pin to keep it open.
* **Better chat model suggestions:** with 8 or 20 GB of video memory, the app now suggests Gemma 4. Both versions can see images. Orion and Equinox are new for role-play.
* **More models reply:** Rocinante, Ministral and other models with a strict chat template now cope with the character's greeting.

[Full 0.8.4 release notes](packaging/release-notes/v0.8.4.md#-english) · [Interactive tour](https://snowwhiteoakheart.github.io/OtakuSoul/?lang=en#features)

## 🎮 16 mini-games

Open a chat and select **Games** in the sidebar: there are **16 mini-games**. Thirteen open right above your messages. To play the other three, right-click your desktop pet.

<p align="center">
  <a href="docs/assets/tour/en/games.webp"><img src="docs/assets/tour/en/games.webp" width="48%" alt="Games library with the chat games, including the word games" /></a>
  <a href="docs/assets/tour/en/four-in-a-row.webp"><img src="docs/assets/tour/en/four-in-a-row.webp" width="48%" alt="A game of Four in a Row with Shiori in chat" /></a>
</p>

* **Go head to head** in Four in a Row, Sea Battle, Reversi, Gomoku, Nine Men's Morris, Draughts, Three in a Row, *Who am I?* or the country chain. Each character plays according to their temperament. You can also set their strength to *Easy* or *Strong*.
* **Play as a group** in Mia (Mäxchen), Five Dice, Race Home or the word game Categories. Moves stay out of the chat history. Games only use the chat model when you enable *AI comments*.
* **Challenge your desktop pet** to Rock, Paper, Scissors, the Shell Game or Hide and Seek. Watch Shiori’s eyes as she shuffles the cups. She might give away where the ball is hiding.
* **Add more games.** Load Dots and Boxes or Matchsticks from the Hub, or write your own board game in JavaScript. It runs in a sandbox.

For 3D avatars, the Hub has accessories such as bunny ears, a crown, little horns, a hair bow or a flower crown. Adjust how each one sits in the avatar manager.

**Show your character something.** Click the eye during a voice call and pick an open window or take one webcam photo. After your approval, the picture goes along once with your next sentence. Your desktop pet can take a look at you too: right-click and choose *Look at me (webcam)*. OtakuSoul never stores these pictures. You need a model that understands images.

<a name="demo"></a>

## 💬 Meet Shiori

You tell Shiori you’re nervous about tomorrow’s piano recital. When you open a new chat later, she has a question for you.

![Shiori asks Kai how the piano recital went in a new chat.](docs/assets/demo/en-memory.gif)

[Watch the 15-second demo](https://snowwhiteoakheart.github.io/OtakuSoul/?lang=en#demo) · [MP4](docs/assets/demo/en-memory.mp4) · [Still image](docs/assets/tour/en/memory-chat.webp)

Recorded in OtakuSoul 0.8.2 with a test profile and scripted replies. The app retrieves the saved memory in the new chat.

## 🌸 Choose how to play

* **Chat and roleplay** with one character or a whole group. Type or talk, give each character their own voice and import your SillyTavern cards (PNG/JSON) and lorebooks.
* **Play interactive stories** with an AI game master. Decide what you say, do or think. Your companions react and bring their own memories along.
* **Try tactical 5e adventures** with dice and a battle map. The rules engine resolves hits and damage while the game master narrates the outcome.
* **Create art and music** for your scenes. Use local models in Image Studio and Song Studio to illustrate a moment or compose a soundtrack.

---

## 📥 Download

Get the latest version from the **[Releases page](https://github.com/SnowwhiteOakheart/OtakuSoul/releases/latest)**:

| System | File | How to start |
|---|---|---|
| 🪟 **Windows 10 / 11** | `OtakuSoul_*_x64-setup.exe` | Double-click and follow the installer. |
| 🐧 **Linux** | `OtakuSoul_*_amd64.AppImage` | Make it executable (`chmod +x`) and start it. |
| 🐧 **Debian / Ubuntu** | `OtakuSoul_*_amd64.deb` | `sudo apt install ./OtakuSoul_*_amd64.deb` |
| 🍏 **macOS** (Apple Silicon) | `OtakuSoul_*_aarch64.dmg` (macOS 13 or later) | Open the DMG and drag OtakuSoul into *Applications*. The app is not notarised yet, so macOS blocks the first start: try to open it once, then choose *System Settings → Privacy & Security → Open Anyway* (or run `xattr -dr com.apple.quarantine /Applications/OtakuSoul.app` in Terminal). Updates arrive in the app like on Windows and Linux. |

OtakuSoul updates itself: when a new version is out, a button appears in the title bar.

[Changelog](CHANGELOG.md)

---

<a name="quick-start"></a>

## 🚀 Your first ten minutes

1. **Choose your language, theme and experience level.** The setup assistant guides you through the essentials.
2. **Decide where to run the AI.**
   * **Locally**, OtakuSoul checks your graphics card, RAM and free disk space. Download a chat model that fits your computer. Depending on your experience level, you can also set up image and voice models at this point.
   * **In the cloud**, start with *Sign in with OpenRouter*. If your account has no credit, OtakuSoul selects a free model. You can also enter an API key for OpenAI, Anthropic, DeepSeek, Gemini or Mistral, or connect your own server.
3. **Pick a character.** Start a chat with Shiori. Choose **+ → Play a game** for a quick match, or open **Stage** to start a story together.

<p align="center">
  <a href="docs/assets/tour/en/setup-local.webp"><img src="docs/assets/tour/en/setup-local.webp" alt="Setup assistant: local AI with recommendation for your PC" width="48%" /></a>
  <a href="docs/assets/tour/en/setup-ai.webp"><img src="docs/assets/tour/en/setup-ai.webp" alt="Setup assistant: cloud providers" width="48%" /></a>
</p>

Stuck? The **question mark** at the top right opens *First steps* and a **glossary** that explains every technical term in one sentence. Common errors come with a fix button (“Check API key”, “Choose a smaller model”, “Start local AI”). The full guide: **[Getting started with OtakuSoul](docs/guide-getting-started.md)** – more help and an overview of all features are on the **[OtakuSoul website](https://snowwhiteoakheart.github.io/OtakuSoul/help.html?lang=en)**.

---

<details>
<summary><strong>Full app tour</strong></summary>

## 🗺️ A tour through the app

### 📖 Stories – choose, play, carry on later

The story gallery shows ready-made adventures with genre, playing time and difficulty; *For beginners* marks the easy ones. Each story has a preview with its situation, companions and ideas for your first move.

<p align="center">
  <a href="docs/assets/tour/en/story-gallery.webp"><img src="docs/assets/tour/en/story-gallery.webp" alt="Starter stories and the 5e adventure in the Stage gallery" width="95%" /></a>
</p>

<p align="center">
  <a href="docs/assets/tour/en/story-preview.webp"><img src="docs/assets/tour/en/story-preview.webp" alt="Story preview before starting" width="48%" /></a>
  <a href="docs/assets/tour/en/story-play.webp"><img src="docs/assets/tour/en/story-play.webp" alt="Playing a story with the AI game master" width="48%" /></a>
</p>

* **Five starter stories** ship with the app – cosy, funny, a mystery, a ghost story and science fiction – plus the three-act 5e adventure *The Crypt of Forgotten Shadows*. Related stories and series appear as **collections** with cover artwork, with a shortcut to get any missing parts from the Hub.
* **How to play:** write what your character *says*, *does* or *thinks*, whisper to a single companion or give the game master a stage *direction*. Your companions speak up and react in their own voice instead of just being summarised by the game master. No idea? Click one of the suggestions. *Continue* lets the story run a round without you, *Undo* takes back the last round.
* **Your own story:** the story wizard asks for genre, your character, companions, the starting situation and how it should sound – with ready-made ideas for every genre; the chat model can suggest the music on request.
* **Music for every story:** the game master picks the mood of each scene (calm, tavern, adventure, tension, mystery, fight, boss fight, romance, sorrow) and the music cross-fades to it; ambient sounds fade in and loop without a seam. Each story can bring its own soundtrack, and you can **generate it before playing with ACE-Step 1.5** right in the app – locally on your graphics card, optionally with soft singing in the background.
* **Like a visual novel:** while the voices read aloud, the speaker's portrait shows the feeling of each sentence and the sentence itself appears as a speech bubble, in sync with the voice.
* **Companions with a memory:** characters you know from chats bring their memories into the story and tell you at the start of a new session what they experienced in between.

<p align="center">
  <a href="docs/assets/tour/en/story-wizard.webp"><img src="docs/assets/tour/en/story-wizard.webp" alt="Story wizard: choose a genre" width="85%" /></a>
</p>

### 💬 Chat – characters with personality

<p align="center">
  <a href="docs/assets/tour/en/chat.webp"><img src="docs/assets/tour/en/chat.webp" alt="Chat with Shiori: portrait with emotion, mood display and reply" width="95%" /></a>
</p>

* The **picture changes with the emotion** of the reply – up to **15 emotion pictures** per character: six moods plus blushing, teasing, fear, disgust, crying and four romance pictures (most Hub characters bring the full set). The AI picks the expression itself; the portrait breathes gently and moves while speaking. Alternatively a **3D avatar** (VRM, MMD, glTF from games with downloadable motion packs, VRoid Hub models after signing in) or **Live2D** with lip sync. Sample models of every kind are included, and more wait in the Hub under **Avatars**. All models live in **Library → Avatars**: look at them, adjust parameters and framing, rename them and give them to characters with a tick.
* **Affection, energy, mood:** the bar at the top shows how the character feels – the AI updates it itself.
* **Replies you don't like?** Generate a new one (swipe), edit it or continue from any message as a new chat.
* **Pats & pokes:** tap the avatar in the chat – a tap on the head is a headpat, anywhere else a poke, and the character reacts with a moment of embarrassment or surprise.
* **Group chats:** invite more characters into a chat – each keeps their own memory and voice. Choose who answers next or let them talk in rounds.
* **Writes on their own:** If you like, the character writes to you after a pause or follows up when a plan is due ("How did your job interview go?"), and in the morning tells you about a dream woven from your memories – in a group chat instead what they did with a guest meanwhile – with quiet time, a daily limit and a notification; single characters can be muted.
* **Journaling mode:** if you like, the character reflects on your day in their diary every evening (with your habits and plans in mind), sends a short good-night message and writes a review at the end of each month.
* **Help with writing:** *What could I say?* suggests replies, *Write for me* drafts your next message, notes in ((double brackets)) steer the AI, the reply length can be set per chat and unwanted words and phrases filtered out.
* **Long chats** stay fast: the local model keeps its conversation memory compact (q8_0 KV cache, about twice the context in the same graphics memory), older parts are dropped in larger steps so the already processed prompt can be reused, and they are summarised automatically so the character never loses the thread.

### 👥 Characters – find, preview, create

<p align="center">
  <a href="docs/assets/tour/en/character-library.webp"><img src="docs/assets/tour/en/character-library.webp" alt="Character library" width="48%" /></a>
  <a href="docs/assets/tour/en/character-preview.webp"><img src="docs/assets/tour/en/character-preview.webp" alt="Character preview before chatting" width="48%" /></a>
</p>

* **Included:** Shiori Amane, Sota Minase, Lirwen, Faelion and the four heroes of the 5e adventure. *Good to start with* marks the recommended ones.
* **More in the Hub.** Browse characters, stories and lorebooks in **Worlds**, or find 3D and Live2D models in **Avatars**. **Collections** group related characters, lorebooks and scenes on one card with cover art and *“Install everything”*. The Hub indicates available updates. The optional 18+ section requires a one-time age confirmation.
* **3D models from the Hub.** If a card refers to a VRM model in the Hub, the Hub downloads it and assigns it to the character. This also works for collections and updates.
* **Create your own:** a guided assistant turns a rough idea into a complete character; SillyTavern cards (PNG/JSON) can be imported and exported.

### 🎲 5e adventures – tactics with real rules

<p align="center">
  <a href="docs/assets/tour/en/stage-5e-board.webp"><img src="docs/assets/tour/en/stage-5e-board.webp" alt="5e fight on the battle map" width="95%" /></a>
</p>

A rules engine based on the SRD 5.1 decides every roll, hit and enemy move – the AI only narrates. Battle map with movement, reach and line of sight; spells with area preview, conditions, death saves, rests; exploration with fog of war, doors, traps and loot; level-ups to level 3. A short guide explains everything during the first fight.

In 5e adventures with a map, the story chat, party and board share one view. Use “Map only” and “With chat” to switch layouts. The board offers top-down and 2.5D diorama views, zoom, initiative order, an action bar and movement previews.

### 🎵 Song Studio & Image Studio – your own music and pictures

<p align="center">
  <a href="docs/assets/tour/en/song-studio.webp"><img src="docs/assets/tour/en/song-studio.webp" alt="Song Studio with lyrics, style and a list of your own songs" width="48%" /></a>
  <a href="docs/assets/tour/en/image-studio.webp"><img src="docs/assets/tour/en/image-studio.webp" alt="Image Studio with image model, LoRAs and a gallery of your own pictures" width="48%" /></a>
</p>

* **Song Studio:** describe the style and mood, write lyrics with structure tags like `[Verse]` and `[Chorus]` or let the AI write them – or go instrumental. ACE-Step 1.5 creates the song locally on your graphics card, with vocal language, length, tempo, versions and, if you like, key and time signature. The song list plays your songs right away and loads their settings with one click.
* **Image Studio:** describe a scene and create up to eight pictures at once – with the local image model of your choice (SD 1.5 to FLUX.2), in the right format and with LoRAs for a style of your own, including ones you add yourself. The gallery shows every picture with its description, and the preview browses with the arrow keys.
* Songs and pictures go to a folder of your choice (default: your music or pictures folder). Both studios use the same models as stories and chat and share the graphics memory with the chat model.

### 🐾 Bring Shiori to your desktop

<img align="right" src="docs/assets/tour/en/pet.webp" width="21%" alt="Shiori holds up the golden ball in the shell game" />

On Windows and Linux, choose **Companion → Show desktop pet**, use the tray icon or press `Ctrl+Alt+Shift+P`. The pet supports VRM, GLB/glTF and MMD avatars.

* **Play together.** Right-click Shiori to open the ring menu. In the *Shell game*, she sits on the floor and shuffles the cups with her hands. In *Rock, paper, scissors*, she learns your habits and may challenge you to a rematch.
* **Watch her reactions.** Shiori looks at you while listening, glances away when thinking and stretches after a nap. VRM characters cheer, wave and react to pokes and headpats.
* **Keep talking.** Type in quick chat or turn on your microphone. Speech bubbles follow her voice sentence by sentence. You can interrupt or invite a second character to join you with a voice of their own.
* **Make room.** Resize your pet with `Ctrl + mouse wheel`. Characters walk across multiple monitors and climb window edges on Windows and KDE Plasma with Wayland, and on Linux with X11 (new, not yet widely tested). Find glasses, crowns, cat ears and hats in the Hub.
* **Spend time together.** Even without AI requests, Shiori plays fetch, learns your routines and reads beside you during Pomodoro focus sessions. She reminds you to take breaks and brings you a letter when a new message arrives.

As a companion, your character can look at your screen with your permission, search the web, read the clipboard or control music. You confirm sensitive actions individually.

[Set up the desktop pet](https://snowwhiteoakheart.github.io/OtakuSoul/help.html?lang=en#pet) · [Shiori Amane · 3D model by Snowwhite Oakheart, only for use in the published apps](assets/vrm/lizenzen.txt)

### 🧠 Memory, voice and more

* **Characters remember you:** after a conversation the memory is updated – beliefs, mood, your relationship, topics and a diary in the first person. For every reply the character recalls the memories that fit the conversation; outdated ones are replaced instead of stored twice (and can be restored). **Plans and promises** (“I'll call you tomorrow”) are kept with a due date and come up again when they are due. *Tidy up memory* merges overlapping entries after you confirm. Every memory shows where it came from and can be corrected, pinned or forgotten. The **relationship atlas** draws the memory as a map: which experiences shaped which beliefs, next to diary and plans on a time axis.
* **Voices & voice calls:** speech output and recognition run locally (Qwen3-TTS, Chatterbox, OmniVoice, VoxCPM2, Kokoro, TADA, Higgs Audio) or via Edge-TTS/ElevenLabs. During a **voice call** you can **cut in** at any time – speech output and generation stop immediately, your sentence seamlessly becomes the next turn, and the stored reply is trimmed to what you actually heard. *“Speak once”* checks microphone level, recognition and the character's voice in a single pass. **Clone a voice** from a short recording – the dialog suggests the best clip; only with the speaker's consent. If you like, a **narrator voice** reads the *actions* while the character speaks their own words – like an audio drama. A small AI (Silero VAD) recognises real speech: keyboard, breathing and noise no longer interrupt the character. You can also **show the character something** during a call: one window or one webcam photo, only after your approval and never stored (needs a model that sees images).
* **Voices with character:** Qwen3-TTS 1.7B speaks in a chosen style and with feeling – whispering, sad, excited – to suit the reply. A card can describe its voice (tone, age, pace), and VoiceDesign turns such descriptions into several designed voices. **OmniVoice** also builds a voice from a description and shows while you type which keywords it understood; **VoxCPM2** clones voices at 48 kHz.
* **Default voice and emotions.** Choose *Use as default for all* to apply voice, speech recognition and effects to characters without their own voice. The voice from setup also serves as a default. With VoiceDesign, *Rehearse feelings* creates a voice reference for each emotion. Shiori can sound relieved in one sentence and surprised in the next.
* **Pictures:** generate scene pictures locally with stable-diffusion.cpp (SD 1.5 to FLUX.2). The character looks like their portrait, and on request sends you a **selfie** in the chat.
* **Models, adapters & speed test:** downloads run over 8 connections at once and continue after an interruption, even after a restart; split GGUF files and the matching vision file come along. Every model keeps its own settings, can use **adapters (LoRA)** for storytelling style or uncensored roleplay, and can be measured and compared right on your PC with *“Test the speed”*.
* **Your language:** German, English, Russian and Japanese are included. More interface languages come from the Hub or as a JSON file you import in the settings – no new app version needed.
* **On your phone:** chat from your phone or tablet in the same Wi-Fi via QR code.
* **Share & export:** save Stage acts and chats as a standalone **HTML page** or **EPUB** book, Stage acts also as a **webtoon** (an image column with speech bubbles, mood portraits and scene pictures). Submit your own characters and stories to the Hub right from the app – checked, packed and with a pre-filled submission.
* **Stream with OBS:** a browser source shows your character's portrait, speech bubble and mood live in your stream (*Settings → Connections*).

<p align="center">
  <a href="docs/assets/tour/en/help-glossary.webp"><img src="docs/assets/tour/en/help-glossary.webp" alt="Help with glossary" width="48%" /></a>
  <a href="docs/assets/tour/en/settings.webp"><img src="docs/assets/tour/en/settings.webp" alt="Settings in the simple view" width="48%" /></a>
</p>

The **settings** start in a simple view; the *expert mode* adds samplers, server tuning, prompt templates, token counts and logs.

</details>

---

## 💻 Is my PC good enough?

| Your PC | Recommendation |
|---|---|
| No dedicated graphics card / laptop | **Cloud AI** via OpenRouter or your provider’s API key. |
| Graphics card with 6–8 GB memory | **Local** with a compact model (Gemma 4 E4B, from 8 GB Gemma 4 12B compact); the assistant picks a fitting one. |
| 10–16 GB | **Local** with Gemma 4 12B – fast, sees pictures, with room for voice output and local pictures at the same time. |
| 20 GB or more | **Local** with large models (Gemma 4 26B-A4B from 20 GB, Gemma 4 31B from 24 GB). |

Disk space: the app itself is small; local models need about 3–22 GB each. Supported graphics cards: NVIDIA (CUDA), AMD and Intel (Vulkan), Apple Silicon (Metal).

---

## 🛠️ For power users & developers

### 🧭 Coming from SillyTavern, Backyard AI or Character.ai?

* **All-in-one desktop app:** No separate Node.js or Python runtime to set up, and no external backends to configure manually. Everything runs natively in a single desktop app (Tauri 2 & Rust) with built-in engines for local LLMs, image generation, speech cloning, speaking 2D portraits, and 3D and Live2D avatars.
* **Character & lorebook compatible:** Import and export your existing SillyTavern cards (PNG/JSON), Chub characters, and lorebooks seamlessly. Your existing collection works out of the box.
* **What you can bring along:** besides characters, worlds and lorebooks also SillyTavern **regex scripts**, **quick reply sets**, sampler presets and system prompts. Regex scripts act on your messages, the replies, only the display or only the prompt.
* **Honest note on extensions:** there is no plugin system for third-party code (yet) – extensions from other frontends and STscript commands (slash commands in quick replies) do not run; the import leaves them out and says how many. Instruct and context templates are not needed, because OtakuSoul uses the model's own chat template.
* **Beyond chat:** Besides open roleplay chat, OtakuSoul offers guided narrative stories, tactical 5e adventures on a battle map, and an automatic 4-layer cognitive long-term memory in SQLite.

<details>
<summary><b>Feature reference</b></summary>

| Area | Details |
|---|---|
| 💬 **Chat** | Context management with exact token counting (llama-server `/tokenize`) or estimate for cloud, automatic summary of dropped turns, trimming in steps of a quarter window so the prompt cache keeps hitting, q8_0 KV cache by default (f16 V cache without flash attention), swipes, inline editor with draft protection, attachments (images, PDF, text; local vision via `mmproj`), translation, search (Ctrl+F), bookmarks, branching (optionally with a memory of its own: “what if …?” from any point, also from the relationship atlas), per-chat style (background, text size, ambient sound), chat tools (date/time, calculator, web search via a text tool protocol for every provider), prompt log. Group chats (guests with own memory and voice, choice of speaker, automatic rounds), reply suggestions and “write for me”, directions in ((…)), reply length per chat, word & phrase filter, repetition control, visible lorebook and memory hits per reply, “remember this message”, scene picture of a moment (also as chat background), alternative greetings as swipes, card macros (random, dice, time, notes), SillyTavern JSONL export, notifications that open the chat when clicked (Windows and Linux). |
| 🎮 **Mini-games** | Six duels, three group games and three word games (Who am I?, country chain, categories) in chat, plus three desktop pet games – in hide and seek the character hides behind one of your windows. Write your own games in JavaScript (they run sandboxed), load more from the Hub or contribute them. Local game logic handles rules and moves. Strength depends on character temperament or your selection. The app keeps score across matches. The chat model can provide optional commentary. |
| 🎭 **Avatars** | VRM 0.x/1.0, MMD (PMX/PMD + VMD, spring-bone physics), glTF/GLB (Mixamo/Unreal/Blender/VRoid/Bip001/MMD bone aliases, ARKit morphs, bone-driven faces, embedded clips by role and mood, face editor, toon look), Live2D Cubism 2/4; VRMA and Mixamo FBX motions with retargeting, downloadable **motion packs** (`motion_packs_registry.json`, e.g. Quaternius CC0), roles for speaking/dancing/falling/sleeping/jumping/landing/yawning and procedural posture; formant-based visemes. Guide: [Your own 3D model with animations](docs/guide-3d-avatars.md). Up to 15 portrait slots per card (six moods, blush/teasing/fear/disgust/crying, four romance slots), chosen by `[emotion: …]` or cue words per language (`presets/cues/<lang>.json`); living 2D portrait (breathing, sway); avatar manager with thumbnails and per-model pet framing. |
| 🧠 **Cognitive Memory** | Four layers (psyche, relationship, episodic topics, diary) in SQLite; router/archivist/diary agents apply a reflection in one transaction; sources, origin, pinning, review flags and change history; snapshots, import/export and Markdown sync (`MEMORY.md`, `USER.md`). FTS5 full-text search picks the memories that fit each reply (stable core in the system prompt for prompt caching); outdated memories are superseded instead of duplicated and stay restorable; plans and promises with due dates (real time or story time); habits condensed to at most 12 patterns; “tidy up memory” merges overlapping memories after confirmation; relationship atlas (beliefs, experiences, diary and plans as a graph, stored links plus links found via FTS5). |
| 🎲 **Stage** | Two-stage game master (planner + narrator), director with addressing detection, routing and spotlight fallback so companions react themselves, scene-bound NPCs with filtered memories and promotion to full characters, world state (facts, chronicle, arcs with archiving and consistency audits), lore cards, whisper/think/direct modes, auto-play, read-aloud with narrator voice and sentence-synced speech bubbles with portrait expressions, cross-faded ambient loops; mood music chosen by the game master (`otakusoul_music` per story, cross-fades, fight and boss music, music packs) and generated in the app with ACE-Step 1.5 (acestep.cpp, model tiers, VRAM planner, optional vocals); story gallery with collections and cover art. |
| ⚔️ **5e rules** | Pure Rust engine with injected RNG: SRD monsters/classes/spells/equipment, grid maps with pathfinding, opportunity attacks and line of sight, spell areas, conditions, concentration, reactions (*Shield*), death saves, skills, rests, class features, encounter difficulty from SRD XP, exploration (rooms, traps, locks, exits), multi-act adventures with goals. |
| 🌐 **Hub & models** | Chub AI browser with lorebook extraction, curated registries from [otakusoul-data](https://github.com/SnowwhiteOakheart/otakusoul-data) with revisions, “update all”, dedicated **Avatars** tab (`avatars_registry.json`: VRM and Live2D downloaded with SHA-256 or opened at source) and **collections** per story (`collections_registry.json`: characters, lorebooks and scenes bundled with “install everything”, also in the story gallery); locally modified lorebooks are protected (own copy kept). Story texts, interface languages (`locales/ui_registry.json`) and motion packs refresh from the data repository at start. Optional 18+ source with one-time age confirmation; installed adult content and uncensor adapters stay hidden while it is off. Model downloads over 8 parallel connections with resume (also after a restart), split GGUF, vision files (`mmproj`); guided first-time setup bundle (chat + open-licensed image + VoiceDesign/TTS checked against VRAM and free disk space); **chat LoRA adapters** per base model (`chat_loras` for style/abliteration plus custom GGUF and scale 0–2 in expert mode); built-in **speed test** for the local chat model (prompt & generation speed, time to first answer, VRAM, rating and comparison history of the last 50 runs). |
| 🎙️ **Voice** | CrispASR server (no Python): Qwen3-TTS (CustomVoice 0.6B/1.7B with speaking style and emotions, Base clone, VoiceDesign with several designed voices, voice description from the card), Chatterbox Multilingual/Turbo (sound tags such as `[laugh]`), OmniVoice (voice from a description, free text is mapped to its fixed keywords), VoxCPM2 (cloning, 48 kHz), Higgs Audio v3 via audio.cpp (cloning with 21 emotions and sounds, non-commercial), Kokoro, TADA 3B, F5; whisper.cpp recognition; **barge-in** during voice calls (live monitoring above 2.5× VAD threshold, seamless handover to the next turn, stored reply trimmed to what was actually heard); **microphone check** (*“Speak once”*: level meter, VAD diagnosis with threshold suggestion, Whisper transcription and character playback with lip motion); voice effects (pitch via WSOLA, reverb, echo, filters); clone trimmer with waveform; cloned voices in the profile backup; voice gallery across engines. |
| 🖼️ **Images & music** | stable-diffusion.cpp server (SD 1.5, SDXL, FLUX.1, Qwen-Image, FLUX.2), catalogue LoRAs only sent to their model family, your own LoRAs with model family, trigger words and 18+ flag, VRAM planner that shrinks or swaps the chat model in stages and restarts it in the background; **Image Studio** (model choice, format, up to 8 pictures per job, negative prompt, steps, CFG, seed, LoRAs) and **Song Studio** (ACE-Step 1.5: lyrics with structure tags, vocal language, length, BPM, key, time signature, versions) with a folder of your choice; image and music jobs lock each other out so VRAM suffices. |
| 🤖 **Desktop pet & companion** | Dedicated transparent always-on-top window for **real 3D avatars (VRM, GLB/glTF, MMD)**, optionally also Live2D or the character's picture, with pixel-accurate click-through via global cursor, smooth sizing (`Ctrl + mouse wheel`, remembered per model) and soft foot shadow; physics with gravity, throwing and bouncing, multi-monitor walking; on Windows standing, walking, sitting, **jumping/climbing** and riding along on visible window edges, head-nodding to system audio beat (WASAPI), pause during fullscreen apps and screen lock; on Linux via XWayland, with a KWin script on KDE Plasma (Wayland) for pointer, click-through, fullscreen pause and window edges, elsewhere freely movable with pause on screen lock (and fullscreen in X11 sessions); behaviour driven by hormones and time of day, quieter night voice (23:00–06:00), battery saver on laptop battery, projected head and hand zones (headpats, high-fives, holding hands, pokes), *“Come here”* to cursor, sentence-synced speech bubbles with pointer and auto-scroll, greeting bubbles for proactive messages, quick chat on the pet, talking by microphone (spoken mode with barge-in), a look at the screen after approval, game mode over fullscreen games, a guest pet with its own short conversation and voice, accessories from the hub (worn per model, also in the chat), per-character bond, greetings, break reminders, timer and Pomodoro with focus mode, props (nightcap, umbrella and scarf by weather), carrying by arm, foot or collar, optional ragdoll physics, settings tab with live preview, tray menu and freely assignable global shortcut (`Ctrl+Alt+Shift+P`). Plus MCP client and internal tools with an explicit allow-list (confirmation banner for every sensitive action). |
| 📱 **Web client** | Axum server in the LAN with QR code, token auth and DNS-rebinding protection. |
| 🎨 **UI** | 5 themes plus light mode, DE/EN/RU/JA plus own languages as JSON files (import in the settings, new ones from the data repository, check with `npm run i18n:check`), mouse drag-scrolling in libraries and Hub, close dialog (minimise to tray or quit, with *“Remember my choice”*), reset per settings section, command palette (Ctrl+K), keyboard navigation (Ctrl+1…9), WCAG AA contrast, expert mode, background task centre with progress, cancel and retry. |

</details>

<details>
<summary><b>Architecture</b></summary>

No Python runtime: every engine is C++ or Rust and is downloaded on demand with SHA-256 verification.

```mermaid
flowchart TD
    subgraph Frontend["Desktop frontend (React 19 + TypeScript + Tailwind 4)"]
        UI["Start page, stories, chat, games, characters, settings"]
        StageUI["Stage + 5e board"]
        AvatarUI["Avatars (Three.js VRM/MMD/glTF, PixiJS Live2D)"]
        CompanionUI["Desktop pet & companion (3D, physics, MCP)"]
    end

    subgraph TauriCore["Tauri 2 core (Rust)"]
        State["AppState, SQLite, settings, keychain"]
        ContextMgr["Context window & summaries"]
        PromptBuilder["Prompt builder & lorebooks"]
        Rules["Stage director & 5e rules engine"]
        HardwareSched["Hardware probe & VRAM planner"]
    end

    subgraph LocalEngines["Local engines (C++/Rust, downloaded on demand)"]
        Llama["llama.cpp / PrismML (GGUF)"]
        SD["stable-diffusion.cpp"]
        Crisp["CrispASR / audio.cpp (TTS, voice cloning)"]
        Whisper["whisper.cpp"]
    end

    subgraph Cloud["Optional cloud providers"]
        CloudLLM["OpenRouter / Anthropic / OpenAI / DeepSeek / Gemini / Mistral / custom"]
        CloudTTS["Edge-TTS / ElevenLabs"]
    end

    Frontend <==>|"Type-safe IPC (ts-rs)"| TauriCore
    HardwareSched -->|"load / unload in stages"| LocalEngines
    TauriCore --> LocalEngines
    TauriCore --> Cloud
```

```mermaid
flowchart LR
    Turn["User & character turn"] --> Buffer["Dialogue buffer"]
    Buffer --> Router{"Router agent<br/>(significant change?)"}
    Router -->|No| Idle["Nothing to store"]
    Router -->|Yes| Pipeline["Archivist & diary"]
    subgraph SQLiteMemory["Cognitive Memory (SQLite, one transaction)"]
        Psyche["Mind & psyche"]
        Rel["Relationship"]
        Episodes["Episodic topics"]
        Diary["Diary"]
        Plans["Plans & promises"]
    end
    Pipeline --> Psyche & Rel & Episodes & Diary & Plans
    SQLiteMemory --> Search["Matching memories<br/>(full-text search)"] --> Prompt["Prompt builder"] --> Next["Next turn"]
```

</details>

<details>
<summary><b>Measured performance</b></summary>

Reference system: **NVIDIA GeForce RTX 4070 Ti SUPER, 16 GB VRAM**, Linux, CUDA.

**Chat models (llama.cpp, 4–8K context, image model loaded alongside)** – from the Stage, group chat and lorebook tests:

| Model | Speed | VRAM | Note |
|---|---|---|---|
| **Gemma 4 E4B** (Q4_K_M) | 73–81 tokens/s | ~5.8 GB | Best overall result, sees pictures |
| **Gemma 4 12B** (Q4_K_M) | 43–46 tokens/s | ~8.9 GB | Recommended for 10–16 GB, sees pictures |
| **Gemma 4 26B-A4B** (MoE) | 20–22 tokens/s | ~11.3 GB | Partly offloaded on 16 GB |
| **Qwen3.6 35B-A3B** (MoE) | 18–19 tokens/s | ~11.1 GB | Partly offloaded on 16 GB |

**Local images (stable-diffusion.cpp)** – the VRAM planner shares graphics memory with the chat model:

| Model | Time | VRAM | Behaviour |
|---|---|---|---|
| **Counterfeit V3.0** (SD 1.5) | ~15 s | ~2 GB | Entry level for 4 GB cards |
| **Animagine XL 4.0** (SDXL) | ~28 s | ~7.6 GB | Next to a reduced chat model (44 GPU layers) |
| **FLUX.1 dev** (Q5_K_S) | ~48 s | ~9.0 GB | Next to the chat model (26 GPU layers) |
| **Qwen-Image 2.1** (Q4_K) | ~73 s | ~5.6 GB | With CPU offloading |
| **FLUX.2 dev** (Q4_K_S) | ~248 s | ~14.4 GB | Unloads the chat model and reloads it afterwards |

**Speech output (CrispASR)** – intelligibility measured by Whisper back-transcription:

| Model | Voice / mode | German | Russian | English | Real-time factor | VRAM |
|---|---|---|---|---|---|---|
| **Qwen3-TTS 0.6B** CustomVoice | Vivian / Ryan | 100 % | 90 % | 100 % | 0.12–0.13 | +2.3–3.2 GB |
| **Qwen3-TTS 1.7B Base** | own voice clone | 100 % | 100 % | 100 % | 0.15 | +3.3–3.6 GB |
| **Chatterbox Multilingual** | default voice | 92 % | 70 % | – | 0.30–0.55 | +1.8–2.3 GB |
| **Kokoro DE** | Victoria / Bernd / Eva | 77 % | – | – | 0.06–0.23 | +1.0–1.8 GB |

The local chat is ready again 1–4 seconds after an image or speech job.

</details>

### Data & privacy

* Profile data lives in the user data folder (`~/.local/share/otakusoul` on Linux, `%APPDATA%\snowwhite\otakusoul\data` on Windows, `~/Library/Application Support/com.snowwhite.otakusoul` on macOS); `OTAKUSOUL_HOME` redirects everything, including the webview storage.
* API keys are stored in the system keychain, never in plain text. The prompt log never contains keys.
* *Settings → Data* saves characters, personas, lorebooks, stories, chats and memories, settings and cloned voices in one file – you choose what goes in.
* **Sync between devices** without your own server: *Settings → Data* puts a state into a shared folder (Nextcloud, Dropbox, Syncthing, OneDrive …) or onto a WebDAV server; your other devices see newer states at start and restore them, with a safety copy first.

### Other installation options

* **Linux scripts:** `install.sh` installs to `~/.local/bin` with menu entry; Arch: `cd packaging/aur && makepkg -si`.
* **Windows script:** `powershell -ExecutionPolicy Bypass -File .\install.ps1` installs per user with shortcuts.
* **macOS script:** `install-macos.sh` copies the app to *Applications* and removes the quarantine flag.
* **Intel Macs:** no prebuilt package – build from source (below).

### Building from source

Prerequisites: **Node.js** 22.23.4+ (22.x), 24.22.1+ (24.x) or 26.12.1+ (26+), **Rust** 1.100+; on Linux WebKitGTK 4.1, GTK 3, libsoup 3, librsvg 2.

```bash
npm install
npm run tauri dev          # development with hot reload (Linux: npm run tauri:linux)
npm run tauri build        # installable package for your system
```

Quality checks (there is no CI for checks – everything runs locally; GitHub Actions only builds the release packages):

```bash
npm run check      # oxlint, tsc, vitest, cargo fmt, clippy, cargo test
npm run types:gen  # TypeScript types from Rust structs (ts-rs)
npm run e2e        # end-to-end suite against a mock LLM (tauri-driver)
npm run e2e:perf   # long-chat measurement (1,000 messages)
```

The README screenshots and the animation at the top are generated with `node e2e/readme-screenshots.mjs en` and `node e2e/readme-demo.mjs en` (or `de`; on Linux with `xvfb-run -a` in front, the animation needs `ffmpeg`). Notes for contributors and AI assistants: [AI.md](AI.md).

### Technology stack

* **Desktop:** [Tauri 2](https://tauri.app/) · **Backend:** [Rust](https://www.rust-lang.org/), [Tokio](https://tokio.rs/), SQLite (`rusqlite`), `reqwest`, `axum`
* **Frontend:** [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite](https://vitejs.dev/), [Tailwind CSS 4](https://tailwindcss.com/), [Zustand](https://github.com/pmndrs/zustand); user scripts run in [QuickJS](https://bellard.org/quickjs/) as WebAssembly ([quickjs-emscripten](https://github.com/justjake/quickjs-emscripten), MIT)
* **Avatars:** [Three.js](https://threejs.org/), [@pixiv/three-vrm](https://github.com/pixiv/three-vrm), `@moeru/three-mmd`, [PixiJS](https://pixijs.com/) & Live2D Cubism Core
* **Local AI:** llama.cpp & PrismML, stable-diffusion.cpp, CrispASR, audio.cpp, whisper.cpp, ONNX Runtime (`ort`, for Kokoro & Silero VAD)
* **Vibe-coding & AI:** Built primarily through vibe-coding and AI pair-programming with assistance from Claude, ChatGPT, and Gemini (Antigravity) – reinforced by strict typing (`ts-rs`), clippy, e2e tests, and architectural guidelines ([`AI.md`](AI.md)).

---

## ⭐ Support OtakuSoul

The easiest ways to help:

* **Leave a ⭐ on GitHub** – it helps other people find the app.
* **Share your characters and stories:** the share button on a character card in the library (or *Contribute to the hub* in the story menu) checks your work, packs it and opens a prefilled issue in the data repository.
* **Report bugs and wishes** under [Issues](https://github.com/SnowwhiteOakheart/OtakuSoul/issues) – screenshots and the log from *Settings → Expert mode* help a lot.
* **Translate:** new interface languages are plain JSON files, see *Settings → Interface language*.

---

## ⚖️ License & ethics

* **PDF import:** `pdf-extract` 0.12.1 (Jeff Muizelaar and contributors, MIT) uses an updated lopdf; [provenance and changes](src-tauri/vendor/pdf-extract/OTAKUSOUL-PATCH.md). Its license is bundled with the app.

* **Kokoro:** the local compatibility port of `kokoro-en` 0.1.5 is Apache-2.0; [provenance and changes](src-tauri/vendor/kokoro-en/OTAKUSOUL-PATCH.md). Its CMU pronunciation dictionary retains the [CMU license](src-tauri/vendor/kokoro-en/dict/CMUDICT-LICENSE). Both license texts are bundled with the app.

OtakuSoul is free software: Copyright (C) 2026 SnowwhiteOakheart.
Licensed under the **GNU General Public License v3.0** (`GPL-3.0-only`).

**Credits:** OtakuSoul began as an independent Rust/Tauri port and redesign of the Python project [Soul of Waifu](https://github.com/jofizcd/Soul-of-Waifu) by [jofizcd](https://github.com/jofizcd) (GPLv3).

**Third-party assets & additional permissions:**
* **Live2D Cubism Core:** (C) Live2D Inc., licensed under the [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html). It is **not** part of this repository or the installers: the first time a Live2D model is shown, the app asks you to agree to Live2D's license and then loads the file straight from Live2D, checked against a pinned SHA-256. Permission to use this component together with OtakuSoul is granted pursuant to Section 7 of the GNU GPLv3.
* **Unity-chan:** The Live2D model in `assets/live2d/unitychan` is © Unity Technologies Japan/UCL, provided under the [Unity-Chan License 2.0](https://unity-chan.com/contents/license_en/).
* **Live2D sample models:** `assets/live2d/` contains sample avatars (Hiyori, Haru, Rice, Tsumiki) by Live2D Inc. under the [Live2D Free Material License Agreement](https://www.live2d.com/eula/live2d-free-material-license-agreement_en.html) (details in `assets/live2d/lizenzen.txt`).
* **3D VRM sample avatars:** `Shiori Amane.vrm`, `Sota Minase.vrm`, `Lirwen.vrm` and `Faelion.vrm` in `assets/vrm/` are © 2026 Snowwhite Oakheart and not covered by the GPL but by the [OtakuSoul Avatar License 1.0](https://github.com/SnowwhiteOakheart/otakusoul-data/blob/main/avatars/vrm/OTAKUSOUL-AVATAR-LICENSE.md): use only in the published apps, not in forks or self-built versions (forks must remove them) (created with VRoid Studio using official standard presets by pixiv Inc., subject to the [VRoid Studio Guidelines](https://vroid.com/en/studio/guidelines), refined with custom textures and Blender). `Seed-san.vrm` is by the VRM Consortium / pixiv, dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). `Hinata Sakurai.vrm` (same license) is available via `otakusoul-data`. Details in `assets/vrm/lizenzen.txt`.
* **3D MMD avatar:** `Gene` in `assets/vrm/Gene/` is CG-CA Gene © 2023–2024 Nagoya Institute of Technology, Moonshot R&D Goal 1 Avatar Symbiotic Society, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

**5e rules (SRD 5.1):** the optional rules of the Stage (monsters, classes, spells and equipment in `presets/srd5/` and the rules engine) are based on the SRD 5.1:

> This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

**Models & transparency:**
* No model weights are bundled. Runtimes and AI models are downloaded on demand from their source and verified with **SHA-256**.
* Chat models with a restricted or non-commercial licence are offered with a clear note and a link to the licence and are never recommended automatically. Speech models with a non-commercial licence stay locked until you unlock them; for Higgs Audio the app also shows the licence before the download; non-commercial image models and image or chat LoRAs without an open licence are clearly marked (18+ adapters require age confirmation).
* **Responsible voice cloning:** cloning requires confirming the speaker's consent. Generated speech is watermarked by CrispASR (**EU AI Act, Art. 50**); Higgs Audio (audio.cpp) adds none, and the app says so.

---

<p align="center">
  <img src="src/assets/brand/otakusoul-icon.png" alt="OtakuSoul Icon" width="120" /><br>
  <em>Infinite Worlds. One Soul.</em>
</p>
