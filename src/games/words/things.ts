/**
 * The word list of the word games (B17): animals, food and everyday things in the four shipped
 * languages, each with yes/no properties for "Who am I?". Written for OtakuSoul (CC0), so the
 * games play without a model and without lists of unclear licence. Japanese names are in kana,
 * so their first and last sound can be compared.
 */

export type ThingKind = 'animal' | 'food' | 'object';

/** The yes/no questions; a property not listed for a thing is "no". */
export const QUESTIONS = [
  'animal',
  'food',
  'object',
  'flies',
  'water',
  'fur',
  'legs4',
  'eggs',
  'meat',
  'pet',
  'big',
  'small',
  'sweet',
  'fruit',
  'vegetable',
  'cooked',
  'red',
  'green',
  'yellow',
  'electric',
  'kitchen',
  'wear',
  'wood',
  'outdoors',
  'night',
  'stripes',
  'milk',
  'ride',
  'trees',
  'insect',
  'juice',
  'baked',
  'warm',
  'long',
  'liquid',
  'round',
  'metal',
  'drink',
  'screen',
  'music',
  'sit',
  'paper',
  'head',
  'wheels',
] as const;
export type Question = (typeof QUESTIONS)[number];

export interface Thing {
  id: string;
  kind: ThingKind;
  names: { de: string; en: string; ru: string; ja: string };
  /** Properties that are true (besides the kind). */
  has: Question[];
}

const t = (id: string, kind: ThingKind, de: string, en: string, ru: string, ja: string, has: Question[] = []): Thing => ({
  id,
  kind,
  names: { de, en, ru, ja },
  has,
});

export const THINGS: Thing[] = [
  // Animals
  t('cat', 'animal', 'Katze', 'cat', 'кошка', 'ねこ', ['fur', 'legs4', 'meat', 'pet', 'night', 'trees']),
  t('dog', 'animal', 'Hund', 'dog', 'собака', 'いぬ', ['fur', 'legs4', 'meat', 'pet']),
  t('rabbit', 'animal', 'Kaninchen', 'rabbit', 'кролик', 'うさぎ', ['fur', 'legs4', 'pet', 'small']),
  t('hamster', 'animal', 'Hamster', 'hamster', 'хомяк', 'はむすたー', ['fur', 'legs4', 'pet', 'small', 'night']),
  t('horse', 'animal', 'Pferd', 'horse', 'лошадь', 'うま', ['fur', 'legs4', 'big', 'outdoors', 'ride']),
  t('cow', 'animal', 'Kuh', 'cow', 'корова', 'うし', ['fur', 'legs4', 'big', 'outdoors', 'milk']),
  t('pig', 'animal', 'Schwein', 'pig', 'свинья', 'ぶた', ['legs4', 'outdoors']),
  t('sheep', 'animal', 'Schaf', 'sheep', 'овца', 'ひつじ', ['fur', 'legs4', 'outdoors']),
  t('elephant', 'animal', 'Elefant', 'elephant', 'слон', 'ぞう', ['legs4', 'big', 'outdoors']),
  t('lion', 'animal', 'Löwe', 'lion', 'лев', 'らいおん', ['fur', 'legs4', 'meat', 'big', 'outdoors', 'yellow']),
  t('tiger', 'animal', 'Tiger', 'tiger', 'тигр', 'とら', ['fur', 'legs4', 'meat', 'big', 'outdoors', 'stripes']),
  t('bear', 'animal', 'Bär', 'bear', 'медведь', 'くま', ['fur', 'legs4', 'meat', 'big', 'outdoors']),
  t('fox', 'animal', 'Fuchs', 'fox', 'лиса', 'きつね', ['fur', 'legs4', 'meat', 'outdoors', 'red', 'night']),
  t('mouse', 'animal', 'Maus', 'mouse', 'мышь', 'ねずみ', ['fur', 'legs4', 'small', 'night']),
  t('giraffe', 'animal', 'Giraffe', 'giraffe', 'жираф', 'きりん', ['legs4', 'big', 'outdoors', 'yellow', 'long']),
  t('monkey', 'animal', 'Affe', 'monkey', 'обезьяна', 'さる', ['fur', 'outdoors', 'trees']),
  t('bird', 'animal', 'Spatz', 'sparrow', 'воробей', 'すずめ', ['flies', 'eggs', 'small', 'outdoors', 'trees']),
  t('eagle', 'animal', 'Adler', 'eagle', 'орёл', 'わし', ['flies', 'eggs', 'meat', 'outdoors']),
  t('owl', 'animal', 'Eule', 'owl', 'сова', 'ふくろう', ['flies', 'eggs', 'meat', 'outdoors', 'night', 'trees']),
  t('chicken', 'animal', 'Huhn', 'chicken', 'курица', 'にわとり', ['eggs', 'outdoors']),
  t('duck', 'animal', 'Ente', 'duck', 'утка', 'あひる', ['flies', 'eggs', 'water', 'outdoors']),
  t('penguin', 'animal', 'Pinguin', 'penguin', 'пингвин', 'ぺんぎん', ['eggs', 'water', 'meat', 'outdoors']),
  t('fish', 'animal', 'Goldfisch', 'goldfish', 'золотая рыбка', 'きんぎょ', ['water', 'eggs', 'pet', 'small']),
  t('shark', 'animal', 'Hai', 'shark', 'акула', 'さめ', ['water', 'meat', 'big']),
  t('whale', 'animal', 'Wal', 'whale', 'кит', 'くじら', ['water', 'big']),
  t('dolphin', 'animal', 'Delfin', 'dolphin', 'дельфин', 'いるか', ['water', 'meat']),
  t('frog', 'animal', 'Frosch', 'frog', 'лягушка', 'かえる', ['water', 'eggs', 'legs4', 'small', 'green', 'outdoors']),
  t('turtle', 'animal', 'Schildkröte', 'turtle', 'черепаха', 'かめ', ['water', 'eggs', 'legs4', 'pet', 'green']),
  t('snake', 'animal', 'Schlange', 'snake', 'змея', 'へび', ['eggs', 'meat', 'outdoors', 'long']),
  t('bee', 'animal', 'Biene', 'bee', 'пчела', 'みつばち', ['flies', 'eggs', 'small', 'yellow', 'outdoors', 'insect', 'stripes']),
  t('butterfly', 'animal', 'Schmetterling', 'butterfly', 'бабочка', 'ちょう', ['flies', 'eggs', 'small', 'outdoors', 'insect']),
  t('spider', 'animal', 'Spinne', 'spider', 'паук', 'くも', ['eggs', 'meat', 'small']),
  t('snail', 'animal', 'Schnecke', 'snail', 'улитка', 'かたつむり', ['eggs', 'small', 'outdoors']),
  t('crab', 'animal', 'Krebs', 'crab', 'краб', 'かに', ['water', 'eggs', 'small', 'red']),
  // Food
  t('apple', 'food', 'Apfel', 'apple', 'яблоко', 'りんご', ['fruit', 'sweet', 'red', 'small', 'trees', 'juice', 'round']),
  t('banana', 'food', 'Banane', 'banana', 'банан', 'ばなな', ['fruit', 'sweet', 'yellow']),
  t('strawberry', 'food', 'Erdbeere', 'strawberry', 'клубника', 'いちご', ['fruit', 'sweet', 'red', 'small']),
  t('lemon', 'food', 'Zitrone', 'lemon', 'лимон', 'れもん', ['fruit', 'yellow', 'small', 'trees', 'juice']),
  t('orange', 'food', 'Orange', 'orange', 'апельсин', 'おれんじ', ['fruit', 'sweet', 'small', 'trees', 'juice', 'round']),
  t('cherry', 'food', 'Kirsche', 'cherry', 'вишня', 'さくらんぼ', ['fruit', 'sweet', 'red', 'small', 'trees', 'round']),
  t('watermelon', 'food', 'Wassermelone', 'watermelon', 'арбуз', 'すいか', ['fruit', 'sweet', 'green', 'round']),
  t('grape', 'food', 'Weintraube', 'grape', 'виноград', 'ぶどう', ['fruit', 'sweet', 'small', 'juice', 'round']),
  t('carrot', 'food', 'Karotte', 'carrot', 'морковь', 'にんじん', ['vegetable', 'long']),
  t('potato', 'food', 'Kartoffel', 'potato', 'картофель', 'じゃがいも', ['vegetable', 'cooked', 'warm']),
  t('tomato', 'food', 'Tomate', 'tomato', 'помидор', 'とまと', ['vegetable', 'red', 'small', 'juice', 'round']),
  t('cucumber', 'food', 'Gurke', 'cucumber', 'огурец', 'きゅうり', ['vegetable', 'green', 'long']),
  t('onion', 'food', 'Zwiebel', 'onion', 'лук', 'たまねぎ', ['vegetable', 'small']),
  t('bread', 'food', 'Brot', 'bread', 'хлеб', 'ぱん', ['baked']),
  t('cheese', 'food', 'Käse', 'cheese', 'сыр', 'ちーず', ['yellow']),
  t('rice', 'food', 'Reis', 'rice', 'рис', 'ごはん', ['cooked', 'warm']),
  t('noodles', 'food', 'Nudeln', 'noodles', 'лапша', 'らーめん', ['cooked', 'warm', 'long']),
  t('pizza', 'food', 'Pizza', 'pizza', 'пицца', 'ぴざ', ['baked', 'warm', 'round']),
  t('soup', 'food', 'Suppe', 'soup', 'суп', 'すーぷ', ['cooked', 'warm', 'liquid']),
  t('cake', 'food', 'Kuchen', 'cake', 'торт', 'けーき', ['sweet', 'baked']),
  t('chocolate', 'food', 'Schokolade', 'chocolate', 'шоколад', 'ちょこれーと', ['sweet', 'small']),
  t('icecream', 'food', 'Eis', 'ice cream', 'мороженое', 'あいす', ['sweet']),
  t('honey', 'food', 'Honig', 'honey', 'мёд', 'はちみつ', ['sweet', 'yellow', 'liquid']),
  t('egg', 'food', 'Ei', 'egg', 'яйцо', 'たまご', ['small', 'cooked', 'round']),
  // Everyday things
  t('chair', 'object', 'Stuhl', 'chair', 'стул', 'いす', ['wood', 'sit']),
  t('table', 'object', 'Tisch', 'table', 'стол', 'つくえ', ['wood']),
  t('bed', 'object', 'Bett', 'bed', 'кровать', 'べっど', ['wood', 'big', 'sit']),
  t('pencil', 'object', 'Bleistift', 'pencil', 'карандаш', 'えんぴつ', ['wood', 'small', 'long']),
  t('book', 'object', 'Buch', 'book', 'книга', 'ほん', ['small', 'paper']),
  t('cup', 'object', 'Tasse', 'cup', 'чашка', 'かっぷ', ['kitchen', 'small', 'drink']),
  t('spoon', 'object', 'Löffel', 'spoon', 'ложка', 'すぷーん', ['kitchen', 'small', 'metal']),
  t('pot', 'object', 'Kochtopf', 'pot', 'кастрюля', 'なべ', ['kitchen', 'metal']),
  t('fridge', 'object', 'Kühlschrank', 'fridge', 'холодильник', 'れいぞうこ', ['kitchen', 'electric', 'big']),
  t('kettle', 'object', 'Wasserkocher', 'kettle', 'чайник', 'やかん', ['kitchen', 'electric', 'metal']),
  t('phone', 'object', 'Handy', 'phone', 'телефон', 'すまほ', ['electric', 'small', 'screen']),
  t('computer', 'object', 'Computer', 'computer', 'компьютер', 'ぱそこん', ['electric', 'screen']),
  t('lamp', 'object', 'Lampe', 'lamp', 'лампа', 'らんぷ', ['electric']),
  t('tv', 'object', 'Fernseher', 'television', 'телевизор', 'てれび', ['electric', 'big', 'screen']),
  t('hat', 'object', 'Hut', 'hat', 'шляпа', 'ぼうし', ['wear', 'head']),
  t('shoe', 'object', 'Schuh', 'shoe', 'ботинок', 'くつ', ['wear']),
  t('scarf', 'object', 'Schal', 'scarf', 'шарф', 'まふらー', ['wear', 'long']),
  t('glasses', 'object', 'Brille', 'glasses', 'очки', 'めがね', ['wear', 'small', 'head']),
  t('umbrella', 'object', 'Regenschirm', 'umbrella', 'зонт', 'かさ', ['outdoors']),
  t('bicycle', 'object', 'Fahrrad', 'bicycle', 'велосипед', 'じてんしゃ', ['outdoors', 'wheels', 'ride', 'metal']),
  t('car', 'object', 'Auto', 'car', 'машина', 'くるま', ['outdoors', 'big', 'wheels', 'ride', 'metal']),
  t('ball', 'object', 'Ball', 'ball', 'мяч', 'ぼーる', ['outdoors', 'small', 'round']),
  t('key', 'object', 'Schlüssel', 'key', 'ключ', 'かぎ', ['small', 'metal']),
  t('clock', 'object', 'Uhr', 'clock', 'часы', 'とけい', ['small', 'round']),
  t('guitar', 'object', 'Gitarre', 'guitar', 'гитара', 'ぎたー', ['wood', 'music']),
  t('tree', 'object', 'Baum', 'tree', 'дерево', 'き', ['wood', 'big', 'outdoors', 'green', 'trees']),
];

/** Whether `thing` has the property `question` asks about. */
export function answer(thing: Thing, question: Question): boolean {
  if (question === 'animal' || question === 'food' || question === 'object') return thing.kind === question;
  return thing.has.includes(question);
}

export type WordLang = keyof Thing['names'];
export const WORD_LANGS: WordLang[] = ['de', 'en', 'ru', 'ja'];

/** The language the word games use for `lang` (an app or reply language code); English otherwise. */
export function wordLang(lang: string): WordLang {
  const base = lang.toLowerCase().split('-')[0] as WordLang;
  return WORD_LANGS.includes(base) ? base : 'en';
}
