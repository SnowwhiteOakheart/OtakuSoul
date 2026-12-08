import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { SearchHit } from '../types/generated/SearchHit';

/** Shortest text that is searched in chats, diaries, memories and stories (`MIN_QUERY_CHARS`). */
export const CONTENT_SEARCH_MIN_CHARS = 2;
/** Pause after typing before the search runs. */
const DEBOUNCE_MS = 250;

/**
 * Hits for `query` across chats, diary entries, memories and saved stories, without those of
 * characters that are not in the library (deleted, or hidden as 18+). `searching` while the
 * answer for the current text is still out.
 */
export function useContentSearch(query: string, enabled: boolean) {
  const text = query.trim();
  const active = enabled && text.length >= CONTENT_SEARCH_MIN_CHARS;
  // The answer belongs to one text; an older one is not shown for newer text.
  const [result, setResult] = useState<{ text: string; hits: SearchHit[] } | null>(null);
  const characters = useAppStore((s) => s.availableCharacters);

  useEffect(() => {
    if (!active) return;
    let current = true;
    const timer = setTimeout(() => {
      api.globalSearch(text)
        .then((hits) => { if (current) setResult({ text, hits }); })
        .catch((error) => {
          console.warn('Content search failed:', error);
          if (current) setResult({ text, hits: [] });
        });
    }, DEBOUNCE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [active, text]);

  const answer = active && result?.text === text ? result : null;
  const known = new Set(characters.map((c) => c.id));
  const hits = (answer?.hits ?? []).filter((hit) => hit.kind === 'stage' || known.has(hit.owner_id));
  return { hits, searching: active && !answer };
}
