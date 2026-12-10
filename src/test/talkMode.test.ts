import { describe, expect, it } from 'vitest';
import { spokenSoFar, spokenWords, TALK_MAX_TOKENS, talkInstruction, talkSampling } from '../utils/talkMode';

describe('talk mode (desktop pet conversation)', () => {
  it('asks for short spoken words only', () => {
    const text = talkInstruction('Miku', 'Sebastian');
    expect(text).toContain('Sebastian is talking with Miku');
    expect(text).toContain('no actions, no asterisks');
  });

  it('keeps the reply short but never longer than the chat allows', () => {
    expect(talkSampling({ temperature: 0.8, max_tokens: 2048 } as never).max_tokens).toBe(TALK_MAX_TOKENS);
    expect(talkSampling({ temperature: 0.8, max_tokens: 100 } as never).max_tokens).toBe(100);
  });

  it('leaves out actions and ends a cut reply at its last sentence', () => {
    expect(spokenWords('*lächelt* Hey du! *winkt* Wie geht’s?')).toBe('Hey du! Wie geht’s?');
    expect(spokenWords('Klar, gern. Ich dachte gerade an den Park und wie wir')).toBe('Klar, gern.');
    expect(spokenWords('Na und wie')).toBe('Na und wie');
    expect(spokenWords('*nickt*')).toBe('');
    // Ended by itself (also in Japanese or with an emoji): nothing is cut.
    expect(spokenWords('元気だよ。君は？')).toBe('元気だよ。君は？');
    expect(spokenWords('Klar. Bis gleich 😊')).toBe('Klar. Bis gleich 😊');
    expect(spokenWords('うん。それでね、昨日')).toBe('うん。');
  });

  it('speaks finished sentences of a reply still being written, without actions', () => {
    expect(spokenSoFar('Hey du')).toBe('');
    // The stream may go on right after a mark (3.5, "Hm..."): only a following space settles it.
    expect(spokenSoFar('Hey du!')).toBe('');
    expect(spokenSoFar('Hey du! Wie')).toBe('Hey du!');
    expect(spokenSoFar('*lächelt* Hey du! *wink')).toBe('Hey du!');
    expect(spokenSoFar('*lächelt* Hey du! *winkt* Na? Ich')).toBe('Hey du! Na?');
    expect(spokenSoFar('Das kostet 3.5 Euro. Echt')).toBe('Das kostet 3.5 Euro.');
    expect(spokenSoFar('うん。それでね')).toBe('うん。');
    // Each step only adds to the one before.
    const reply = '*nickt* Klar, gern! Ich mag den Park. Und du?';
    let before = '';
    for (let i = 1; i <= reply.length; i += 1) {
      const now = spokenSoFar(reply.slice(0, i));
      expect(now.startsWith(before)).toBe(true);
      before = now;
    }
  });
});
