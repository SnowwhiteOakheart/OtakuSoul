import { describe, expect, it } from 'vitest';
import { spokenWords, TALK_MAX_TOKENS, talkInstruction, talkSampling } from '../utils/talkMode';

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
});
