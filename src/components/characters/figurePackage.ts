import { translate, type TranslationKey } from '../../i18n';
import type { FigurePackageExport } from '../../types/generated/FigurePackageExport';
import type { FigurePackageImport } from '../../services/api/characters';
import type { PackageAvatar } from '../../types/generated/PackageAvatar';

/** File ending of a figure to pass on (`modules/figure_package.rs`). */
export const PACKAGE_EXTENSION = 'otakusoul';

const LEFT_OUT: Partial<Record<PackageAvatar, TranslationKey>> = {
  vroid: 'package.avatarVroid',
  license: 'package.avatarLicense',
};

const contents = (parts: { avatar: boolean; voice: boolean; lorebooks: number }) =>
  [
    translate('package.card'),
    parts.avatar && translate('package.avatar'),
    parts.voice && translate('package.voice'),
    parts.lorebooks > 0 && translate('package.lorebooks', { count: parts.lorebooks }),
  ]
    .filter(Boolean)
    .join(', ');

/** What went into the package, and why the 3D model did not. */
export function exportSummary(name: string, result: FigurePackageExport): string {
  const text = translate('package.exported', { name, contents: contents({ ...result, avatar: result.avatar === 'included' }) });
  const reason = LEFT_OUT[result.avatar];
  return reason ? `${text} ${translate(reason)}` : text;
}

export const importSummary = (result: FigurePackageImport): string =>
  translate('package.imported', { name: result.profile.card.data.name, contents: contents(result) });
