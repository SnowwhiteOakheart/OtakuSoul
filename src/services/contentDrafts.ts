import type { LorebookEntry } from '../types';

/**
 * Drafts from a short idea for the lorebook and the story wizard: the prompt for the chat model
 * (`quick_reply`) and the forgiving parse of its JSON answer. The editor then shows the draft to
 * change before anything is saved.
 */

/** Entries one lorebook draft brings at most. */
export const MAX_DRAFT_ENTRIES = 8;

const clean = (value: unknown, max = 2000): string =>
  typeof value === 'string' ? value.replace(/\s+\n/g, '\n').trim().slice(0, max) : '';

/** The JSON object in a model answer (reasoning and code fences around it are dropped). */
function jsonObject(text: string): Record<string, unknown> | null {
  const body = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(body.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function lorebookDraftPrompt(idea: string, language: string, existing: string[]) {
  const known = existing.filter(Boolean).slice(0, 40);
  return {
    system:
      '[DRAFT — LOREBOOK] You write lorebook entries for roleplay: short, concrete facts about places, people, ' +
      'factions, items and rules of a world. Each entry is injected into the prompt when one of its keywords ' +
      'comes up, so keywords are the names and words a player would actually type. Reply ONLY with JSON.',
    user:
      `Idea for the world:\n${idea.trim()}\n\n` +
      (known.length > 0 ? `Entries that already exist (do not repeat them): ${known.join(', ')}\n\n` : '') +
      `Write 3 to ${MAX_DRAFT_ENTRIES} entries in ${language}. Content: 1 to 4 sentences in the third person, ` +
      'no headings. Keywords: 1 to 4 per entry, in the same language.\n' +
      'Format: {"entries":[{"name":"…","keys":["…"],"content":"…"}]}',
    max_tokens: 1800,
  };
}

/** The entries of a lorebook draft as new keyword entries (empty when the answer is unusable). */
export function parseLorebookDraft(text: string): LorebookEntry[] {
  const list = jsonObject(text)?.entries;
  if (!Array.isArray(list)) return [];
  const entries: LorebookEntry[] = [];
  for (const item of list.slice(0, MAX_DRAFT_ENTRIES)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const name = clean(raw.name, 80);
    const content = clean(raw.content);
    const keys = (Array.isArray(raw.keys) ? raw.keys : []).map((k) => clean(k, 60)).filter(Boolean).slice(0, 6);
    if (!name || !content) continue;
    entries.push({
      name,
      key: keys.length > 0 ? keys : [name],
      secondary_keys: [],
      exclude_key: [],
      regex_keys: [],
      content,
      trigger_type: 'keyword',
      probability: 100,
      priority: 10,
      enabled: true,
      injection_behavior: 'passive',
      case_sensitive: false,
      match_whole_words: false,
      chain_requires: [],
      chain_activates: [],
      tension_threshold: undefined,
    });
  }
  return entries;
}

export interface StoryIdeaDraft {
  situation: string;
  location: string;
  secrets: { about: string; text: string }[];
}

export function storyDraftPrompt(idea: string, genre: string, language: string) {
  return {
    system:
      '[DRAFT — STORY] You help an author start an interactive roleplay story with a language model as game ' +
      'master. From a short idea you write the opening situation, the starting place and a few secrets only the ' +
      'game master knows. Reply ONLY with JSON.',
    user:
      `Genre: ${genre}\nIdea:\n${idea.trim()}\n\n` +
      `Write in ${language}. "situation": 2 to 4 sentences on where the story begins and what is at stake, ` +
      'addressed to no one. "location": the starting place in a few words. "secrets": 1 to 3, each with ' +
      '"about" (who or what, a few words) and "text" (one sentence the players do not know yet).\n' +
      'Format: {"situation":"…","location":"…","secrets":[{"about":"…","text":"…"}]}',
    max_tokens: 900,
  };
}

/** The worked-out idea, or null when the answer has no situation. */
export function parseStoryDraft(text: string, maxSecrets: number): StoryIdeaDraft | null {
  const raw = jsonObject(text);
  const situation = clean(raw?.situation, 1200);
  if (!raw || !situation) return null;
  const secrets = (Array.isArray(raw.secrets) ? raw.secrets : [])
    .map((s) => (s && typeof s === 'object' ? (s as Record<string, unknown>) : {}))
    .map((s) => ({ about: clean(s.about, 80), text: clean(s.text, 400) }))
    .filter((s) => s.text)
    .slice(0, maxSecrets);
  return { situation, location: clean(raw.location, 120), secrets };
}

export interface SceneDraft {
  title: string;
  description: string;
  location: string;
  world: string;
  opening: string;
}

export function sceneDraftPrompt(idea: string, tone: string, party: string[], language: string) {
  const members = party.filter(Boolean).slice(0, 8);
  return {
    system:
      '[DRAFT — SCENE] You help an author set up a roleplay scene that a language model runs as game master. ' +
      'From a short idea you write the title, a one-line description, the starting place, the world context the ' +
      'game master keeps in mind and the opening narration the players read first. Reply ONLY with JSON.',
    user:
      `Tone: ${tone}\n` +
      (members.length > 0 ? `Companions in the party: ${members.join(', ')}\n` : '') +
      `Idea:\n${idea.trim()}\n\n` +
      `Write in ${language}. "title": a few words. "description": one sentence. "location": the starting place in ` +
      'a few words. "world": 2 to 4 sentences on the setting, its powers and what is at stake. "opening": 2 to 4 ' +
      'sentences of narration in the second person that set the scene, without speaking or acting for the player.\n' +
      'Format: {"title":"…","description":"…","location":"…","world":"…","opening":"…"}',
    max_tokens: 1000,
  };
}

/** The scene draft, or null when the answer has neither title nor opening. */
export function parseSceneDraft(text: string): SceneDraft | null {
  const raw = jsonObject(text);
  if (!raw) return null;
  const draft = {
    title: clean(raw.title, 120),
    description: clean(raw.description, 300),
    location: clean(raw.location, 120),
    world: clean(raw.world, 1500),
    opening: clean(raw.opening, 1500),
  };
  return draft.title || draft.opening ? draft : null;
}
