import { describe, expect, it } from 'vitest';
import { afterWakeWord, wakeWordsFor } from '../utils/wakeWord';

describe('wake word', () => {
  const ayu = ['Ayu'];

  it('passes on what follows the name, with or without a greeting', () => {
    expect(afterWakeWord('Ayu, wie spät ist es?', ayu)).toBe('wie spät ist es?');
    expect(afterWakeWord('Hey Ayu: erzähl mir was.', ayu)).toBe('erzähl mir was.');
    expect(afterWakeWord('hallo, AYU! Bist du da?', ayu)).toBe('Bist du da?');
  });

  it('gives an empty rest for the name alone and null without it', () => {
    expect(afterWakeWord('Ayu.', ayu)).toBe('');
    expect(afterWakeWord('Ich glaube, Ayu schläft schon.', ayu)).toBeNull();
    expect(afterWakeWord('Mama, wo ist der Schlüssel?', ayu)).toBeNull();
    expect(afterWakeWord('', ayu)).toBeNull();
  });

  it('ignores accents, glued names and honorifics', () => {
    expect(afterWakeWord('Lírwen, komm her', ['Lirwen'])).toBe('komm her');
    expect(afterWakeWord('Hinatasakurai was machst du', ['Hinata Sakurai'])).toBe('was machst du');
    expect(afterWakeWord('Ayu-chan, guten Morgen', ayu)).toBe('guten Morgen');
  });

  it('uses the own phrase instead of the names', () => {
    const words = wakeWordsFor(['Hinata Sakurai', 'Lirwen'], '');
    expect(words).toEqual(['Hinata Sakurai', 'Hinata', 'Lirwen']);
    expect(afterWakeWord('Hinata, hörst du?', words)).toBe('hörst du?');
    expect(afterWakeWord('Lirwen bitte', words)).toBe('bitte');
    const own = wakeWordsFor(['Ayu'], 'Computer hör zu');
    expect(afterWakeWord('Computer, hör zu: Licht an', own)).toBe('Licht an');
    expect(afterWakeWord('Ayu, Licht an', own)).toBeNull();
  });
});
