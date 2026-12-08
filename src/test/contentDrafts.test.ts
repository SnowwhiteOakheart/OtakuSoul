import { describe, expect, it } from 'vitest';
import { lorebookDraftPrompt, MAX_DRAFT_ENTRIES, parseLorebookDraft, parseSceneDraft, parseStoryDraft, sceneDraftPrompt, storyDraftPrompt } from '../services/contentDrafts';

describe('lorebook drafts', () => {
  it('names existing entries and the language in the prompt', () => {
    const prompt = lorebookDraftPrompt('  Hafenstadt im Nebel ', 'Deutsch', ['Nebelhafen', '']);
    expect(prompt.system).toContain('[DRAFT — LOREBOOK]');
    expect(prompt.user).toContain('Hafenstadt im Nebel');
    expect(prompt.user).toContain('do not repeat them): Nebelhafen\n');
    expect(prompt.user).toContain('in Deutsch');
  });

  it('reads entries from a fenced answer with reasoning and fills the defaults', () => {
    const answer = '<think>{"entries":[]}</think>```json\n{"entries":[{"name":"Gilde","keys":["Graue Hand",""],"content":"Diebe."},' +
      '{"name":"","content":"ohne Namen"},{"name":"Ohne Schlüssel","content":"Text"}]}\n```';
    const entries = parseLorebookDraft(answer);
    expect(entries.map((e) => [e.name, e.key])).toEqual([['Gilde', ['Graue Hand']], ['Ohne Schlüssel', ['Ohne Schlüssel']]]);
    expect(entries[0]).toMatchObject({ trigger_type: 'keyword', enabled: true, probability: 100, content: 'Diebe.' });
  });

  it('caps the number of entries and gives nothing for broken answers', () => {
    const many = { entries: Array.from({ length: 20 }, (_, i) => ({ name: `E${i}`, keys: ['k'], content: 'c' })) };
    expect(parseLorebookDraft(JSON.stringify(many))).toHaveLength(MAX_DRAFT_ENTRIES);
    expect(parseLorebookDraft('Leider kann ich das nicht.')).toEqual([]);
    expect(parseLorebookDraft('{"entries": "nein"}')).toEqual([]);
  });
});

describe('story drafts', () => {
  it('builds the prompt with genre and language', () => {
    const prompt = storyDraftPrompt('Schiffe verschwinden', 'mystery', 'English');
    expect(prompt.system).toContain('[DRAFT — STORY]');
    expect(prompt.user).toContain('Genre: mystery');
    expect(prompt.user).toContain('Write in English');
  });

  it('keeps situation, place and the written secrets up to the limit', () => {
    const answer = JSON.stringify({
      situation: 'Schiffe verschwinden.',
      location: 'Kaimauer',
      secrets: [{ about: 'Gilde', text: 'Sie war es.' }, { about: 'leer', text: '' }, { text: 'Zwei' }, { text: 'Drei' }],
    });
    expect(parseStoryDraft(answer, 2)).toEqual({
      situation: 'Schiffe verschwinden.',
      location: 'Kaimauer',
      secrets: [{ about: 'Gilde', text: 'Sie war es.' }, { about: '', text: 'Zwei' }],
    });
    expect(parseStoryDraft('{"location":"nur ein Ort"}', 3)).toBeNull();
  });
});

describe('scene drafts', () => {
  it('names tone, companions and language in the prompt', () => {
    const prompt = sceneDraftPrompt(' Karawane im Sandsturm ', 'Dark Fantasy', ['Lirwen', ''], 'Deutsch');
    expect(prompt.system).toContain('[DRAFT — SCENE]');
    expect(prompt.user).toContain('Tone: Dark Fantasy\nCompanions in the party: Lirwen\n');
    expect(prompt.user).toContain('Idea:\nKarawane im Sandsturm\n');
    expect(prompt.user).toContain('Write in Deutsch');
    expect(sceneDraftPrompt('x', 'Epic Fantasy', [], 'English').user).not.toContain('Companions');
  });

  it('reads the fields and gives nothing without title and opening', () => {
    const answer = '<think>…</think>```json\n{"title":" Sandtempel ","description":"Gestrandet.","location":"Tempeltor",' +
      '"world":"Eine Wüste.","opening":"Der Sturm legt sich."}\n```';
    expect(parseSceneDraft(answer)).toEqual({
      title: 'Sandtempel', description: 'Gestrandet.', location: 'Tempeltor', world: 'Eine Wüste.', opening: 'Der Sturm legt sich.',
    });
    expect(parseSceneDraft('{"world":"nur Welt"}')).toBeNull();
    expect(parseSceneDraft('Kein JSON')).toBeNull();
  });
});
