import { useCallback, useRef, useState } from 'react';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { translate } from '../../i18n';
import { api } from '../../services/api';
import { llmTarget } from '../../store/helpers';
import { languageCode, localizeCard } from '../../utils/cardI18n';
import { manualEmotion } from '../avatars/avatarMatch';
import { petCharacter } from '../companion/pet/petCard';
import { gameEmotion, gameLineKey } from '../../games/gameLines';
import { loadGamePrefs, saveGamePrefs, type GamePrefs, type GameRecord } from '../../games/gamePrefs';
import { playStyle } from '../../games/playStyle';
import type { GameId } from '../../games/gameStore';
import { isScriptGame } from '../../games/script/catalog';
import type { GameMoment } from '../../types/generated/GameMoment';
import type { CharacterProfile } from '../../types';
import type { PlayStyle } from '../../games/types';

export interface Remark {
  /** Who speaks (shown before the line). */
  name: string;
  text: string;
  pending: boolean;
}

export interface CommentArgs {
  moment: GameMoment;
  /** The character who speaks. */
  speaker: CharacterProfile;
  /** The speaker made the move (else `opponent` or the user did). */
  byCharacter: boolean;
  /** Another character the moment is about (group games); empty = the user. */
  opponent?: string;
  record: GameRecord;
}

/**
 * What all game cards share: the user's settings (strength, comments by the model), names in the
 * reply language, the play style per character, and the characters' comments: a fixed line, or
 * one model request when the user wants that and a model is ready (never during a running reply;
 * a newer comment drops an older one still on its way). The avatar shows the mood when the
 * chat's own character speaks.
 */
export function useGameTable(game: GameId, gameName?: string) {
  const { activeCharacter, replyLanguage, setCurrentEmotion } = useStoreFields('activeCharacter', 'replyLanguage', 'setCurrentEmotion');
  const [prefs, setPrefs] = useState<GamePrefs>(loadGamePrefs);
  const [remark, setRemark] = useState<Remark | null>(null);
  const seq = useRef(0);

  const updatePrefs = useCallback((next: Partial<GamePrefs>) => {
    setPrefs((p) => {
      const merged = { ...p, ...next };
      saveGamePrefs(merged);
      return merged;
    });
  }, []);

  const nameOf = useCallback(
    (character: CharacterProfile) => localizeCard(character.card.data, languageCode(replyLanguage)).name || character.card.data.name,
    [replyLanguage],
  );

  const styleOf = useCallback(
    (character: CharacterProfile): PlayStyle => playStyle(petCharacter(character.id, character.card.data).nature, prefs.difficulty),
    [prefs.difficulty],
  );

  const comment = useCallback(
    ({ moment, speaker, byCharacter, opponent, record }: CommentArgs) => {
      const mine = ++seq.current;
      const name = nameOf(speaker);
      if (speaker.id === activeCharacter?.id) {
        const emotion = gameEmotion(moment, byCharacter);
        if (emotion) setCurrentEmotion(manualEmotion(emotion));
      }
      const fixed = () => {
        if (mine === seq.current) setRemark({ name, text: translate(gameLineKey(moment, byCharacter)), pending: false });
      };
      const s = useAppStore.getState();
      const modelReady = s.selectedBackend === 'cloud' || s.serverStatus.state === 'running';
      if (!prefs.aiRemarks || s.isGenerating || !modelReady) {
        fixed();
        return;
      }
      setRemark({ name, text: '', pending: true });
      api
        .gameRemark({
          ...(isScriptGame(game) ? { game: 'custom' as const, game_name: gameName ?? '' } : { game }),
          moment,
          by_character: byCharacter,
          char_name: name,
          char_description: speaker.card.data.description ?? '',
          char_personality: speaker.card.data.personality ?? '',
          user_name: s.activePersona.name,
          ...(opponent ? { opponent_name: opponent } : {}),
          won: record.won,
          lost: record.lost,
          drawn: record.drawn,
          language: s.replyLanguage,
          ...llmTarget(s),
        })
        .then((text) => {
          if (mine === seq.current) setRemark({ name, text, pending: false });
        })
        .catch(fixed);
    },
    [game, gameName, nameOf, activeCharacter?.id, setCurrentEmotion, prefs.aiRemarks],
  );

  return { prefs, updatePrefs, remark, comment, nameOf, styleOf };
}
