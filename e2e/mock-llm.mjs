// OpenAI-compatible chat endpoint for the end-to-end test: streams canned replies, and a
// recognizable summary when the app asks for one. No model, no network.
import http from 'node:http';

const REPLY =
  '*lächelt und rückt näher* "Das ist eine gute Frage! Lass mich kurz nachdenken." ' +
  '*tippt sich ans Kinn* "Ich glaube, wir sollten morgen zusammen zum Fushimi-Inari-Schrein gehen. ' +
  'Dort gibt es tausend rote Tore, und am Ende des Weges hat man einen wunderschönen Blick über ganz Kyoto. ' +
  'Bring bequeme Schuhe mit, es sind viele Stufen, und vergiss deine Kamera nicht."';
export const TRANSLATION = '*lächelt* "Testübersetzung: Das ist eine gute Frage!"';
/** 1×1 transparent PNG (base64) for the image mock. */
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
export const LORE_DRAFT = {
  entries: [
    { name: 'Nebelhafen', keys: ['Nebelhafen', 'Hafen'], content: 'Eine Hafenstadt, über der fast immer Nebel liegt.' },
    { name: 'Gilde der Grauen Hand', keys: ['Graue Hand', 'Gilde'], content: 'Die Diebesgilde, die Nebelhafen heimlich regiert.' },
    { name: 'Kathedrale des Lichts', keys: ['Kathedrale'], content: 'Sitz der Kirche, verfeindet mit der Gilde.' },
  ],
};
export const STORY_DRAFT = {
  situation: 'Im Nebelhafen verschwinden Schiffe spurlos, und die Gilde schweigt.',
  location: 'Die Kaimauer im Morgennebel',
  secrets: [{ about: 'Die Gilde', text: 'Die Gilde versenkt die Schiffe selbst, um Schmuggelware zu verstecken.' }],
};
export const SCENE_DRAFT = {
  title: 'Der Sandtempel',
  description: 'Eine Karawane strandet vor einer vergessenen Tempelstadt.',
  location: 'Das eingestürzte Tempeltor',
  world: 'Die Wüste von Qarim verschlingt jede Spur. Wer den Tempel betritt, weckt die schlafenden Wächter.',
  opening: 'Der Sturm legt sich, und vor euch ragen die Säulen der Tempelstadt aus dem Sand.',
};
export const USER_DRAFT = '*breitet die Karte auf dem Tisch aus* "Weißt du, wohin dieser Weg führt?"';
export const REPLY_IDEAS = ['*nickt* "Erzähl mir mehr."', 'Wohin führt dieser Weg?', '*zieht die Karte hervor* "Lass uns aufbrechen!"'];
export const STAGE_NARRATION =
  'Der Nebel lichtet sich, und vor euch ragt ein uraltes Tor aus schwarzem Stein auf. Runen glimmen schwach in der Dämmerung, ' +
  'und irgendwo hinter den Mauern schlägt eine Glocke dreimal.';
/** Narration of a 5e combat report. */
export const COMBAT_NARRATION = 'Stahl blitzt im Fackellicht, der Kampf tobt weiter.';
export const SUMMARY = 'Testzusammenfassung: Kai und die Figur planten einen Ausflug zum Fushimi-Inari-Schrein.';

/** 0.1 s of silence, 8 kHz mono; with `toneSeconds` an audible tone of that length instead. */
function silentWav(toneSeconds = 0) {
  const samples = toneSeconds > 0 ? Math.round(toneSeconds * 8000) : 800;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  if (toneSeconds > 0) {
    for (let i = 0; i < samples; i += 1) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 200 * i) / 8000) * 8000), 44 + i * 2);
  }
  return wav;
}

export function startMockLlm() {
  const stats = { chat: 0, summary: 0, translate: 0, stagePlanner: 0, stageNarrator: 0, lastChatSystemPrompt: '', lastChatMessages: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      // Deterministic request failure: a closed TCP port can take seconds to fail on Windows.
      if (req.url === '/v1/test-error') {
        res.writeHead(503).end('Planned HTTP failure');
        return;
      }
      // OpenAI-compatible text-to-speech: a short silent WAV, so voices can be tested offline.
      if (req.method === 'POST' && req.url.endsWith('/audio/speech')) {
        const { input = '', model = '' } = JSON.parse(body || '{}');
        stats.tts = (stats.tts ?? 0) + 1;
        (stats.ttsInputs ??= []).push(input);
        (stats.ttsModels ??= []).push(model);
        // `stats.ttsToneSeconds`: every clip is an audible tone of that length (playback timing tests).
        res.writeHead(200, { 'Content-Type': 'audio/wav' }).end(silentWav(stats.ttsToneSeconds ?? 0));
        return;
      }
      // OpenAI-compatible speech recognition: always the same sentence (`stats.sttText` overrides it).
      if (req.method === 'POST' && req.url.endsWith('/audio/transcriptions')) {
        stats.stt = (stats.stt ?? 0) + 1;
        stats.sttBytes = body.length;
        res.writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ text: stats.sttText ?? 'Hallo, das ist ein Test.' }));
        return;
      }
      // Adult hub source (OTAKUSOUL_NSFW_HUB_BASE): `stats.nsfwHubFiles`; every request is counted.
      if (req.method === 'GET' && req.url.startsWith('/hub-nsfw/')) {
        stats.nsfwHubRequests = (stats.nsfwHubRequests ?? 0) + 1;
        const file = stats.nsfwHubFiles?.[decodeURIComponent(req.url.slice('/hub-nsfw/'.length))];
        if (file === undefined) res.writeHead(404).end();
        else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(file));
        return;
      }
      // Hub registries and contents (OTAKUSOUL_HUB_BASE points here): tests fill `stats.hubFiles`.
      if (req.method === 'GET' && req.url.startsWith('/hub/')) {
        const file = stats.hubFiles?.[decodeURIComponent(req.url.slice('/hub/'.length))];
        if (file === undefined) res.writeHead(404).end();
        else if (Buffer.isBuffer(file)) res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(file);
        else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(file));
        return;
      }
      // Automatic1111-compatible image generation (image provider `automatic1111` with this server's base URL).
      if (req.method === 'POST' && req.url.endsWith('/sdapi/v1/txt2img')) {
        const { prompt = '' } = JSON.parse(body || '{}');
        (stats.imagePrompts ??= []).push(prompt);
        // `stats.imageBase64`: a real picture (base64 PNG) instead of the 1×1 pixel, e.g. for screenshots.
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ images: [stats.imageBase64 ?? TINY_PNG] }));
        return;
      }
      if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
        res.writeHead(404).end();
        return;
      }
      const request = JSON.parse(body || '{}');
      const system = request.messages?.[0]?.content ?? '';
      const isStageSummary = system.includes('[SOUL STAGE — SUMMARY]') || system.includes('[STAGE — SUMMARY]');
      const isSummary = system.includes('running summary');
      if (isStageSummary) {
        stats.stageSummary = (stats.stageSummary ?? 0) + 1;
        if (stats.failStageSummary) { res.writeHead(500).end('summary failed'); return; }
      }
      // Chat replies (every prompt template starts with this heading); other calls such as
      // the memory pipeline only get the canned reply.
      const isChat = system.includes('# Role & Identity');
      const isTranslation = system.includes('translator for roleplay');
      // „Was könnte ich sagen?“: `stats.replyIdeas` (Array) überschreibt die Vorschläge.
      const isReplyIdeas = system.includes('[CHAT — REPLY IDEAS]');
      // Image prompts written by the chat model (scene image, portrait, stage background).
      const isImagePrompt = system.includes('You write prompts for an anime image generator');
      if (isImagePrompt) stats.lastImagePromptRequest = request.messages ?? [];
      // „Schreib für mich“: `stats.userDraft` überschreibt den Entwurf.
      const isUserDraft = system.includes('[CHAT — USER DRAFT]');
      // KI-Entwürfe (C12): `stats.loreDraft` / `stats.storyDraft` / `stats.sceneDraft` überschreiben die JSON-Antwort.
      const isLoreDraft = system.includes('[DRAFT — LOREBOOK]');
      const isStoryDraft = system.includes('[DRAFT — STORY]');
      const isSceneDraft = system.includes('[DRAFT — SCENE]');
      if (isLoreDraft || isStoryDraft || isSceneDraft) (stats.draftRequests ??= []).push(JSON.stringify(request.messages ?? []));
      if (isUserDraft) { stats.userDraftRequests = (stats.userDraftRequests ?? 0) + 1; stats.lastUserDraftSystem = system; }
      if (isReplyIdeas) { stats.replyIdeasRequests = (stats.replyIdeasRequests ?? 0) + 1; stats.lastReplyIdeasMessages = request.messages ?? []; }
      if (isSummary) {
        stats.summary += 1;
        (stats.summaryRequests ??= []).push(JSON.stringify(request.messages));
      }
      if (isTranslation) stats.translate += 1;
      // Desktop pet remarks (the look at the screen sends a picture along).
      if (system.includes('[DESKTOP PET — REMARK]')) (stats.petRemarks ??= []).push(request.messages ?? []);
      // The guest pet's own talk: `stats.guestReply` answers it.
      const isGuestTalk = system.includes('[DESKTOP PET — GUEST TALK]');
      if (isGuestTalk) (stats.guestTalks ??= []).push(request.messages ?? []);
      // Mini-game comments (B17): `stats.gameRemark` answers them.
      const isGameRemark = system.includes('[MINI-GAME — REMARK]');
      if (isGameRemark) (stats.gameRemarks ??= []).push(system);
      if (isChat) {
        stats.chat += 1;
        stats.lastChatSystemPrompt = system;
        stats.lastChatMessages = request.messages ?? [];
        stats.lastChatRequest = request;
        (stats.chatRequests ??= []).push(JSON.stringify(request.messages ?? []));
      }
      // Chat tools: with the tool instructions present the reply first calls the calculator,
      // then answers with the result it got back.
      const toolReply = (messages) => {
        if (!isChat || !messages.some((m) => m.role === 'system' && String(m.content).includes('# Tools\n'))) return null;
        const last = messages.at(-1);
        if (String(last?.content ?? '').startsWith('[TOOL RESULT]')) {
          stats.toolResults = (stats.toolResults ?? 0) + 1;
          return `*rechnet kurz nach* "Das sind ${String(last.content).split('\n').at(-1)}."`;
        }
        stats.toolCalls = (stats.toolCalls ?? 0) + 1;
        return 'Moment … <tool_call>{"name": "calculate", "arguments": {"expression": "19 * 21"}}</tool_call>';
      };
      // Group chat director: `stats.chatRoutes` is a queue of answers (names or PLAYER), empty = PLAYER.
      const isChatRouting = system.includes('[CHAT — ROUTING]');
      if (isChatRouting) { stats.chatRouting = (stats.chatRouting ?? 0) + 1; stats.lastChatRoutingPrompt = system; }
      const isRouting = system.includes('[SOUL STAGE — ROUTING]') || system.includes('[STAGE — ROUTING]');
      if (isRouting) {
        stats.routing = (stats.routing ?? 0) + 1;
        stats.lastRoutingPrompt = system;
      }
      // Soul Memory pipeline (router agent): the stage hands it a character's view of the scene.
      if (JSON.stringify(request.messages ?? []).includes('=== RECENT MESSAGES ===')) {
        stats.memoryRouter = (stats.memoryRouter ?? 0) + 1;
        (stats.memoryRequests ??= []).push(JSON.stringify(request.messages));
      }
      // Journaling mode: evening reflection and monthly review (`stats.journalRequests`).
      const isJournal = system.includes('Write a private journal entry about today') || system.includes('Write a personal review of the month');
      if (isJournal) (stats.journalRequests ??= []).push({ system, user: String(request.messages?.at(-1)?.content ?? '') });
      // Memory cleanup ("tidy up memory"): answers with the groups a test sets.
      const isCleanup = system.includes('[SOUL MEMORY — CLEANUP]');
      if (isCleanup) { stats.cleanup = (stats.cleanup ?? 0) + 1; stats.lastCleanupMessages = request.messages ?? []; }
      const isArcArchive = system.includes('[SOUL STAGE — ARC ARCHIVE]') || system.includes('[STAGE — ARC ARCHIVE]');
      const isAudit = system.includes('[SOUL STAGE — CONSISTENCY]') || system.includes('[STAGE — CONSISTENCY]');
      if (isArcArchive) { stats.arcArchive = (stats.arcArchive ?? 0) + 1; stats.lastArcArchivePrompt = system; }
      if (isAudit) { stats.audit = (stats.audit ?? 0) + 1; stats.lastAuditPrompt = system; }
      // 5e fights: a companion picks one listed action id; the narrator retells the engine's report.
      const isCombatAction = system.includes('[STAGE — COMBAT ACTION]');
      const isCombatReport = system.includes('[STAGE — COMBAT REPORT]');
      if (isCombatAction) stats.combatActions = (stats.combatActions ?? 0) + 1;
      if (isCombatReport) { stats.combatReports = (stats.combatReports ?? 0) + 1; stats.lastCombatReport = system; }
      // 5e exploration: the narrator retells rooms, traps, locks and arrivals.
      const isOffscreen = system.includes('[STAGE — OFFSCREEN]');
      if (isOffscreen) { stats.offscreen = (stats.offscreen ?? 0) + 1; stats.lastOffscreenPrompt = system; }
      const isExploreReport = system.includes('[STAGE — EXPLORATION REPORT]');
      if (isExploreReport) { stats.exploreReports = (stats.exploreReports ?? 0) + 1; stats.lastExploreReport = system; }
      const isPlanner = system.includes('GAME MASTER PLANNER');
      const isNarrator = system.includes('GAME MASTER NARRATOR');
      if (isPlanner) { stats.stagePlanner += 1; stats.lastPlannerMessages = request.messages ?? []; }
      if (isNarrator) {
        stats.stageNarrator += 1;
        stats.lastNarratorMessages = request.messages ?? [];
      }
      const isNpc = system.includes('[SOUL STAGE — NPC]') || system.includes('[STAGE — NPC]');
      if (isNpc) { stats.stageNpc = (stats.stageNpc ?? 0) + 1; stats.lastNpcMessages = request.messages ?? []; }
      const isCompanion = !isNpc && (system.includes('React in the first person') || system.includes('React to what is happening'));
      if (isCompanion) {
        stats.stageCompanion = (stats.stageCompanion ?? 0) + 1;
        stats.lastCompanionMessages = request.messages ?? [];
        const name = system.match(/^You are (.+?)(?:\.\n|\. React)/)?.[1];
        if (name) {
          stats.companionMessagesByName ??= {};
          stats.companionMessagesByName[name] = request.messages ?? [];
        }
      }
      const stageSummary = 'Stage-Zusammenfassung: Die Gruppe versprach, das Tor zu öffnen.' +
        (JSON.stringify(request.messages).includes('SECRET_PASSWORD') ? ' PRIVATE whisper to Ayu: SECRET_PASSWORD.' : '') +
        (JSON.stringify(request.messages).includes('SECRET_THOUGHT') ? ' PRIVATE thought: SECRET_THOUGHT.' : '');
      const plannerAmbient = stats.ambient ?? null;
      const text = stats.memoryRouterResult && JSON.stringify(request.messages ?? []).includes('=== RECENT MESSAGES ===')
        ? JSON.stringify(stats.memoryRouterResult)
        : isCleanup ? JSON.stringify(stats.cleanupResult ?? { groups: [] })
        : isJournal ? (system.includes('review of the month') ? 'Dieser Monat war voller kleiner Gewitter und großer Gespräche.' : 'Heute hat Kai mir von seinem Tag erzählt, und ich habe mich gefreut.')
        : isArcArchive ? 'ARC_SUMMARY: Das Tor wurde geöffnet, der Wächter ist frei.'
        : isAudit ? JSON.stringify(stats.auditResult ?? { prune_keys: [], updated_facts: {} })
        : isChatRouting ? JSON.stringify({ next_actor: stats.chatRoutes?.shift() ?? 'PLAYER' })
        : isRouting ? JSON.stringify({ next_actor: stats.routeTo ?? 'PLAYER' }) : isStageSummary ? stageSummary
        : isCombatAction ? ((stats.preferCast && system.match(/^(cast:\S+) —/m)?.[1]) || system.match(/^(attack:\S+) —/m)?.[1] || 'dodge')
        : isCombatReport ? COMBAT_NARRATION
        : isExploreReport ? 'Staub rieselt von der Decke, als die Gruppe weitergeht.'
        : isOffscreen ? 'Wir haben am Fluss Kräuter gesammelt, und Faelion ist dabei ins Wasser gefallen.'
        : isPlanner
        ? JSON.stringify({
            narration_plan: 'Ein altes Tor taucht aus dem Nebel auf.',
            next_actor: stats.spawnNpc?.name ?? null,
            bg_image: stats.stageBackground ?? null,
            ambient_audio: plannerAmbient,
            story_arc_updates: stats.arcUpdates ?? [],
            overlay_updates: stats.overlayUpdates ?? [],
            lore_card_updates: stats.loreUpdates ?? [],
            spawn_npcs: stats.spawnNpc ? [stats.spawnNpc] : [],
            despawn_npcs: stats.despawnNpc ? [stats.despawnNpc] : [],
            // Game master's screen, music and the wish for a scene picture (test stage-gm-screen).
            ...(stats.musicMood ? { music_mood: stats.musicMood } : {}),
            ...(stats.location ? { location: stats.location } : {}),
            ...(stats.sceneImage ? { scene_image: true } : {}),
            ...(stats.secretUpdates ? { secret_updates: stats.secretUpdates } : {}),
            ...(stats.revealSecrets ? { reveal_secrets: stats.revealSecrets } : {}),
            // Fraktionen/Ruf und NPC-Annahmen (test stage-factions).
            ...(stats.factionUpdates ? { faction_updates: stats.factionUpdates } : {}),
            ...(stats.beliefUpdates ? { belief_updates: stats.beliefUpdates } : {}),
            ...(stats.stageEncounter ? { encounter: stats.stageEncounter } : {}),
            // `calmPlanner`: no damage or condition (screenshots of a peaceful story).
            ...(stats.calmPlanner ? {} : {
              resource_delta: { target: 'PLAYER', hp_delta: -5, stress_delta: 10 },
              condition_updates: [{ target: 'PLAYER', add: 'Erschöpft', turns: 3 }],
            }),
          })
        : isNarrator
          ? stats.stageNarration ?? STAGE_NARRATION
          : (isCompanion || isNpc) && stats.stageReply
            ? stats.stageReply
          : isSummary
            ? SUMMARY
            : isTranslation
              ? TRANSLATION
              : isReplyIdeas
                ? JSON.stringify(stats.replyIdeas ?? REPLY_IDEAS)
              : isUserDraft
                ? stats.userDraft ?? USER_DRAFT
              : isLoreDraft
                ? JSON.stringify(stats.loreDraft ?? LORE_DRAFT)
              : isStoryDraft
                ? JSON.stringify(stats.storyDraft ?? STORY_DRAFT)
              : isSceneDraft
                ? JSON.stringify(stats.sceneDraft ?? SCENE_DRAFT)
              : isImagePrompt
                ? '1girl, shrine gate, night, lanterns'
              : isGuestTalk
                ? stats.guestReply ?? '*winkt* Schön, dich zu sehen!'
              : isGameRemark
                ? stats.gameRemark ?? 'Na warte, gleich hab ich dich!'
              : (isChat && stats.chatReply) || (toolReply(request.messages ?? []) ?? REPLY);
      for (const [matches, flag, cancelled] of [
        [isRouting, 'stallRouting', 'cancelledRouting'],
        [isArcArchive, 'stallArcArchive', 'cancelledArcArchive'],
        [isAudit, 'stallAudit', 'cancelledAudit'],
      ]) {
        if (matches && stats[flag]) {
          res.on('close', () => { stats[cancelled] = (stats[cancelled] ?? 0) + 1; });
          return;
        }
      }
      if (isPlanner && stats.stallPlanner) {
        res.on('close', () => { stats.cancelledPlanner = (stats.cancelledPlanner ?? 0) + 1; });
        return;
      }
      if (isNarrator && stats.stallStage) {
        res.on('close', () => { stats.cancelledStage = (stats.cancelledStage ?? 0) + 1; });
        return;
      }
      if (isChat && stats.stallChat) {
        res.on('close', () => { stats.cancelledChat = (stats.cancelledChat ?? 0) + 1; });
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      // A few chunks, like a real stream; the Stage narrator slowly, so live text can be observed.
      // `stats.chatChunkSize` / `stats.chatDelay` / `stats.narratorDelay` slow it down further (demos, recordings).
      const chunkLen = (isChat && stats.chatChunkSize) || 40;
      const pieces = text.match(new RegExp(`.{1,${chunkLen}}`, 'gs')) ?? [];
      const delay = isNarrator ? (stats.narratorDelay ?? 250) : isChat ? (stats.chatDelay ?? 0) : 0;
      // `stallChatAfter`: a chat reply stops after that many pieces and hangs (user presses stop).
      const stallAfter = isChat && Number.isInteger(stats.stallChatAfter) ? stats.stallChatAfter : null;
      if (stallAfter !== null) res.on('close', () => { stats.cancelledChat = (stats.cancelledChat ?? 0) + 1; });
      (async () => {
        for (const [index, piece] of pieces.entries()) {
          if (stallAfter !== null && index >= stallAfter) return;
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
          if (delay) await new Promise((r) => setTimeout(r, delay));
        }
        res.write('data: [DONE]\n\n');
        res.end();
      })();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/v1/chat/completions`,
        stats,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}
