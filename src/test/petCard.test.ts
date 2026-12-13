import { describe, expect, it } from 'vitest';
import { natureFromText, petCharacter, petEntryForCard, readPetEntry } from '../components/companion/pet/petCard';
import { leaning, NEUTRAL_TRAITS, shareOf, TRAITS, traitsOf } from '../components/companion/pet/petTemperament';
import { chooseScene, type PeerReport } from '../components/companion/pet/petSocial';
import faelion from '../../presets/characters/faelion.json';
import lirwen from '../../presets/characters/lirwen.json';
import shiori from '../../presets/characters/shiori_amane.json';
import sota from '../../presets/characters/sota_minase.json';

const cards = { faelion, lirwen, shiori, sota };
const main = (personality: string, description = '') => {
  const nature = natureFromText(personality, description);
  return nature && leaning(nature)[0];
};

describe('who a character is as a pet', () => {
  it('its card says so', () => {
    const entry = { nature: { shy: 70, curious: 30 }, favorite: 'tea', disliked: 'cake' };
    expect(petCharacter('x', { personality: 'playful', extensions: { otakusoul_pet: entry } })).toEqual({
      nature: { shy: 0.7, curious: 0.3 },
      tastes: { favorite: 'tea', disliked: 'cake' },
    });
    expect(petEntryForCard(readPetEntry({ otakusoul_pet: entry }))).toEqual(entry);
  });

  it('broken entries of foreign cards do no harm', () => {
    for (const raw of [null, 7, 'shy', [], { nature: { shy: -3, bold: 9, lazy: 'x' }, favorite: 'pizza' }]) {
      expect(readPetEntry({ otakusoul_pet: raw })).toEqual(Array.isArray(raw) || (raw && typeof raw === 'object') ? { nature: undefined, favorite: undefined, disliked: undefined } : {});
    }
    expect(petEntryForCard({})).toBeUndefined();
    for (const favorite of ['apple', 'cake', 'onigiri', 'tea']) {
      for (const id of ['a', 'b', 'c', 'd', 'e']) {
        const { tastes } = petCharacter(id, { extensions: { otakusoul_pet: { favorite } } });
        expect(tastes.favorite).toBe(favorite);
        expect(tastes.disliked).not.toBe(favorite);
      }
    }
  });

  it('without an entry the words of the card tell, in every language alike', () => {
    for (const [name, card] of Object.entries(cards)) {
      const { otakusoul_pet: entry, otakusoul_i18n: i18n } = card.data.extensions;
      const wanted = leaning(readPetEntry({ otakusoul_pet: entry }).nature!)[0];
      expect(main(card.data.personality, card.data.description), `${name} de`).toBe(wanted);
      for (const [language, text] of Object.entries(i18n.translations)) {
        expect(main(text.personality, text.description), `${name} ${language}`).toBe(wanted);
      }
    }
  });

  it('knows "not shy" from "shy" and parts of words', () => {
    expect(main('not shy, playful')).toBe('playful');
    expect(main('nie schüchtern, gern verspielt')).toBe('playful');
    expect(natureFromText('she is sly', 'a pineapple')).toBeNull();
    expect(petCharacter('figure-1', { personality: '' }).nature).toBe(petCharacter('figure-1', null).nature);
  });
});

describe('a mixed nature', () => {
  it('lies between its parts; one part alone is that part', () => {
    const mixed = traitsOf({ shy: 0.7, curious: 0.3 });
    expect(mixed.plans.explore).toBeGreaterThan(TRAITS.shy.plans.explore!);
    expect(mixed.plans.explore).toBeLessThan(TRAITS.curious.plans.explore!);
    expect(mixed.patience).toBeLessThan(TRAITS.shy.patience);
    const { eager, actions } = traitsOf({ lazy: 1 });
    expect(eager).toBeCloseTo(TRAITS.lazy.eager);
    expect(actions.sit).toBeCloseTo(TRAITS.lazy.actions.sit!);
    expect(traitsOf({}).eager).toBe(NEUTRAL_TRAITS.eager);
  });

  it('names what it mostly is', () => {
    expect(leaning({ shy: 0.7, curious: 0.3 })).toEqual(['shy', 'curious']);
    expect(leaning({ shy: 0.9, curious: 0.1 })).toEqual(['shy', null]);
    expect(leaning('lazy')).toEqual(['lazy', null]);
    expect(shareOf({ shy: 0.7 }, 'lazy')).toBe(0);
  });

  it('weighs what two pets do together', () => {
    const peer = (nature: PeerReport['nature']): PeerReport => ({ x: 0, y: 0, width: 300, height: 440, scale: 1, support: null, free: true, nature });
    const rounds = (a: PeerReport['nature']) => Array.from({ length: 200 }, (_, i) => chooseScene(peer(a), peer('playful'), 'greet', () => i / 200)).filter((kind) => kind === 'tag').length;
    expect(rounds({ playful: 0.8, shy: 0.2 })).toBeGreaterThan(rounds({ playful: 0.2, shy: 0.8 }));
  });
});
