import type { CharacterProfile } from '../../../types';
import { tastes, temperamentOf, type Tastes } from '../petBond';
import { PET_FOODS, type PetFood } from '../petFood';
import { TEMPERAMENTS, type Nature, type NatureMix, type Temperament } from './petTemperament';

/**
 * Who a character is as a desktop pet, from its card: its own entry
 * (`extensions.otakusoul_pet`), else read from its personality and description (words in all
 * four languages, no model), and only if those say nothing fixed by chance per character.
 */
export const PET_CARD_KEY = 'otakusoul_pet';

/** The card's entry: shares of the temperaments (any scale, e.g. 70 and 30) and its tastes. */
export interface PetCardEntry {
  nature?: NatureMix;
  favorite?: PetFood['id'];
  disliked?: PetFood['id'];
}

type CardText = Partial<Pick<CharacterProfile['card']['data'], 'personality' | 'description' | 'tags' | 'extensions'>>;

export interface PetCharacter {
  nature: Nature;
  tastes: Tastes;
}

/** Shares that add up to 1, without those that hardly count; null when nothing is left. */
function normalized(scores: NatureMix, least = 0): NatureMix | null {
  const sum = (mix: [Temperament, number][]) => mix.reduce((all, [, n]) => all + n, 0);
  const given = TEMPERAMENTS.map((t): [Temperament, number] => [t, scores[t] ?? 0]).filter(([, n]) => Number.isFinite(n) && n > 0);
  const all = sum(given);
  const kept = given.filter(([, n]) => n / all >= least);
  const total = sum(kept);
  return total > 0 ? Object.fromEntries(kept.map(([t, n]) => [t, Math.round((n / total) * 100) / 100])) : null;
}

/** The card's own entry, every field checked (cards come from other people). */
export function readPetEntry(extensions: Record<string, unknown> | null | undefined): PetCardEntry {
  const raw = extensions?.[PET_CARD_KEY];
  if (!raw || typeof raw !== 'object') return {};
  const { nature, favorite, disliked } = raw as Record<string, unknown>;
  const food = (id: unknown) => PET_FOODS.find((f) => f.id === id)?.id;
  const shares: NatureMix = {};
  if (nature && typeof nature === 'object') {
    for (const t of TEMPERAMENTS) {
      const n = (nature as Record<string, unknown>)[t];
      if (typeof n === 'number') shares[t] = n;
    }
  }
  return { nature: normalized(shares) ?? undefined, favorite: food(favorite), disliked: food(disliked) };
}

/** The entry as the card keeps it (shares in percent); undefined when there is nothing in it. */
export function petEntryForCard({ nature, favorite, disliked }: PetCardEntry): Record<string, unknown> | undefined {
  if (!nature && !favorite && !disliked) return undefined;
  const percent = nature && Object.fromEntries(Object.entries(nature).map(([t, n]) => [t, Math.round(n * 100)]));
  return { ...(percent && { nature: percent }), ...(favorite && { favorite }), ...(disliked && { disliked }) };
}

/**
 * Beginnings of words that speak for a temperament (German, English, Russian); Japanese has no
 * word borders and is searched as it is.
 */
const WORDS: Record<Temperament, string[]> = {
  curious: [
    'neugier', 'wissbegier', 'wissensdurst', 'abenteuer', 'entdeck', 'forsch', 'experimentier', 'erfinder', 'kreativ', 'fantasievoll', 'belesen', 'klug', 'gelehrt', 'ungeduldig',
    'curio', 'inquisitive', 'adventur', 'explor', 'eager to learn', 'inventive', 'creative', 'imaginative', 'well-read', 'learned', 'knowledge', 'impatient', 'open-minded',
    'любопыт', 'любознат', 'приключен', 'изобретат', 'начитан', 'жаждет знан', 'нетерпел', 'творческ',
    '好奇心', '探究', '冒険', '読書家', '知識', '学ぶこと', 'せっかち', '創造', '観察', '独創', '博識', '探求',
  ],
  lazy: [
    'gemütlich', 'faul', 'träge', 'schläfrig', 'verschlafen', 'müde', 'bequem', 'gelassen', 'lässig', 'entspannt', 'geduldig', 'ruhig', 'gemächlich', 'langschläfer',
    'lazy', 'sleepy', 'sleep-depriv', 'drowsy', 'laid-back', 'relaxed', 'easygoing', 'easy-going', 'calm', 'patient', 'slow-paced', 'sluggish', 'unhurried',
    'ленив', 'сонн', 'сонлив', 'спокой', 'расслабл', 'терпелив', 'неторопл', 'невозмут',
    '怠け', 'のんびり', '眠そう', '眠たが', '落ち着い', '穏やか', '忍耐強', '辛抱強', 'マイペース', '冷静', '怠惰',
  ],
  playful: [
    'verspielt', 'frech', 'schelmisch', 'übermütig', 'energiegeladen', 'energisch', 'lebhaft', 'temperamentvoll', 'aufgedreht', 'quirlig', 'fröhlich', 'witzig', 'schlagfertig', 'kompetitiv', 'ehrgeizig', 'neckisch', 'neckt', 'sportlich', 'impulsiv', 'theatralisch', 'lacht gern', 'kindlich',
    'playful', 'cheeky', 'mischievous', 'teasing', 'energetic', 'lively', 'hyperactive', 'cheerful', 'joyful', 'exuberant', 'witty', 'quick-witted', 'competitive', 'boisterous', 'impulsive', 'impetuous', 'theatrical', 'dramatic', 'childlike', 'childish', 'genki', 'gamer', 'athletic', 'extroverted', 'outgoing', 'laughs easily',
    'игрив', 'озорн', 'дерзк', 'энергичн', 'весёл', 'весел', 'жизнерадост', 'азартн', 'острый на язык', 'остроумн', 'импульсивн', 'шаловл',
    '遊び心', 'いたずら', '元気', '明るい', '陽気', '活発', '負けず嫌い', '頭の回転', '生意気', '無邪気', '機知', 'からか', '茶目っ気', '活気', '社交的', '衝動', 'おどけ',
  ],
  cuddly: [
    'anhänglich', 'liebevoll', 'warmherzig', 'herzlich', 'zärtlich', 'fürsorglich', 'kuschel', 'verschmust', 'einfühlsam', 'beschützend', 'freundlich', 'sanft', 'hilfsbereit', 'eifersüchtig', 'romantisch', 'mütterlich', 'verliebt',
    'clingy', 'affectionate', 'loving', 'warm', 'tender', 'caring', 'cuddl', 'empathetic', 'protective', 'friendly', 'gentle', 'kind', 'helpful', 'possessive', 'romantic', 'motherly', 'in love', 'devoted', 'sweet',
    'ласков', 'нежн', 'заботлив', 'добросерд', 'сердечн', 'дружелюб', 'мягк', 'ревнив', 'преданн', 'оберега',
    '甘えん坊', '優し', '温か', '思いやり', '献身', '世話好き', '面倒見', '愛情', '守護', '一途', '嫉妬', '親切',
  ],
  shy: [
    'schüchtern', 'zurückhaltend', 'scheu', 'still', 'leise', 'verschlossen', 'wortkarg', 'misstrauisch', 'introvertiert', 'vorsichtig', 'wachsam', 'unsicher', 'distanziert', 'kühl', 'ernst', 'tsundere', 'kuudere', 'einsam', 'verlegen', 'nervös', 'ängstlich',
    'shy', 'reserved', 'timid', 'quiet', 'taciturn', 'terse', 'withdrawn', 'introvert', 'distrust', 'mistrust', 'wary', 'watchful', 'cautious', 'unsure', 'insecure', 'self-conscious', 'aloof', 'distant', 'cool', 'cold', 'stoic', 'tsundere', 'kuudere', 'lonely', 'socially awkward', 'nervous', 'anxious', 'restrained', 'blushes',
    'застенчив', 'сдержанн', 'робк', 'тих', 'замкнут', 'немногослов', 'недоверчив', 'осторожн', 'бдительн', 'неуверен', 'не уверен', 'холодн', 'одинок', 'цундэрэ',
    '内気', '人見知り', '控えめ', '寡黙', '無口', '疑り深', '用心深', '不安', '物静か', '恥ずかしがり', 'クール', 'ツンデレ', '孤独', '慎重', '警戒', '口数', '不器用', '静か', '抑制', '自己批判',
  ],
};

/** "not shy", "nie schüchtern", "не робкий": speaks for nothing. */
const NOT = /(?:^|[^\p{L}])(?:nicht|nie|niemals|kein|keine|keinen|keineswegs|ohne|not|never|no|neither|nor|without|hardly|не|без|никогда)\s+(?:\p{L}+\s+)?$/u;
const JAPANESE = /[぀-ヿ㐀-鿿]/;

function mentions(text: string, word: string): number {
  const japanese = JAPANESE.test(word);
  let found = 0;
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
    if (!japanese && at > 0 && /\p{L}/u.test(text[at - 1]!)) continue;
    // The Russian "не уверен" carries its "not" itself.
    if (!japanese && NOT.test(text.slice(Math.max(0, at - 30), at))) continue;
    found += 1;
  }
  return found;
}

/** Its nature by the words of its card; null when they say nothing about it. */
export function natureFromText(personality: string, description: string, tags: string[] = []): NatureMix | null {
  const sources: [string, number][] = [
    [personality.toLowerCase(), 3],
    [tags.join(', ').toLowerCase(), 2],
    // Long texts mention much in passing.
    [description.toLowerCase(), 0.5],
  ];
  const scores: NatureMix = {};
  for (const t of TEMPERAMENTS) {
    const score = sources.reduce((sum, [text, weight]) => sum + weight * WORDS[t].reduce((n, word) => n + Math.min(2, mentions(text, word)), 0), 0);
    // What stands out counts more: otherwise long lists of traits all end up in the middle.
    scores[t] = score ** 1.5;
  }
  return normalized(scores, 0.12);
}

/** Who this character is as a pet. `id`: its key for what its card does not say. */
export function petCharacter(id: string, data: CardText | null | undefined): PetCharacter {
  const entry = readPetEntry(data?.extensions);
  const byChance = tastes(id);
  const favorite = entry.favorite ?? (entry.disliked === byChance.favorite ? byChance.disliked : byChance.favorite);
  const disliked = entry.disliked ?? (favorite === byChance.disliked ? byChance.favorite : byChance.disliked);
  return {
    nature: entry.nature ?? natureFromText(data?.personality ?? '', data?.description ?? '', data?.tags ?? []) ?? temperamentOf(id),
    tastes: { favorite, disliked: disliked === favorite ? PET_FOODS.find((food) => food.id !== favorite)!.id : disliked },
  };
}
