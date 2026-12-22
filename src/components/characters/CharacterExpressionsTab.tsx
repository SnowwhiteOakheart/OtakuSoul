import { Image, Trash2 } from 'lucide-react';
import { assetAsBlobUrl, PORTRAIT_GROUPS, PORTRAIT_MOODS, PortraitMood, resolveCharacterImageSource } from '../../utils/characterPortraits';
import { useTranslation } from '../../i18n';

interface CharacterExpressionsTabProps {
  name: string;
  sourcePath?: string;
  avatarDataUrl: string | null;
  images: Record<string, string>;
  onPick: (mood: PortraitMood) => void;
  onRemove: (mood: PortraitMood) => void;
}

/** Editor tab: the optional portraits per mood. */
export const CharacterExpressionsTab = ({ name, sourcePath, avatarDataUrl, images, onPick, onRemove }: CharacterExpressionsTabProps) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-accent-500/30 bg-accent-500/10 text-xs text-accent-100">
        {t('editor.emotionsIntro')}
      </div>

      {PORTRAIT_GROUPS.map((group) => (
      <section key={group} className="space-y-2" data-portrait-group={group}>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t(`editor.portraitGroup.${group}`)}</h3>
        {group !== 'standard' && <p className="text-xs text-slate-500">{t(`editor.portraitGroupHint.${group}`)}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {PORTRAIT_MOODS.filter((mood) => mood.group === group).map((mood) => {
          const storedImage = images[mood.key];
          const previewImage = resolveCharacterImageSource(storedImage, sourcePath);
          const fallbackImage = mood.key === 'neutral' ? avatarDataUrl : null;

          return (
            <div
              key={mood.key}
              className="rounded-2xl border border-slate-800 bg-app/60 overflow-hidden"
            >
              <div className="relative aspect-[4/5] bg-slate-900 flex items-center justify-center overflow-hidden group">
                {previewImage || fallbackImage ? (
                  <img
                    src={previewImage || fallbackImage || undefined}
                    alt={t('editor.moodAlt', { name: name || t('editor.defaultName'), mood: t(`portrait.${mood.key}`) })}
                    onError={(e) => {
                      const image = e.currentTarget;
                      // Under `tauri dev` asset files only show as blob URLs; a missing file shows the base picture.
                      if (!image.dataset.blobTried) {
                        image.dataset.blobTried = '1';
                        void assetAsBlobUrl(image.src)
                          .then((url) => {
                            image.src = url;
                          })
                          .catch(() => {
                            if (fallbackImage && image.src !== fallbackImage) image.src = fallbackImage;
                          });
                      } else if (fallbackImage && image.src !== fallbackImage) {
                        image.src = fallbackImage;
                      }
                    }}
                    className={`w-full h-full object-cover ${!previewImage ? 'opacity-60' : ''}`}
                  />
                ) : (
                  <Image className="w-10 h-10 text-slate-600" />
                )}
                <button
                  type="button"
                  onClick={() => onPick(mood.key)}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition-opacity"
                >
                  {storedImage ? t('editor.changeImage') : t('editor.chooseImage')}
                </button>
                {!previewImage && fallbackImage && (
                  <span className="absolute bottom-2 left-2 px-2 py-1 rounded-md bg-app/80 text-[11px] text-slate-300">
                    {t('editor.defaultAvatar')}
                  </span>
                )}
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-100">{t(`portrait.${mood.key}`)}</h3>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                      {t(`portrait.${mood.key}Desc`)}
                    </p>
                  </div>
                  {storedImage && (
                    <button
                      type="button"
                      onClick={() => onRemove(mood.key)}
                      className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      title={t('editor.removeMoodImage', { mood: t(`portrait.${mood.key}`) })}
                      aria-label={t('editor.removeMoodImage', { mood: t(`portrait.${mood.key}`) })}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      </section>
      ))}
    </div>
  );
};
