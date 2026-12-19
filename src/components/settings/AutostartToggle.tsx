import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { api } from '../../services/api';
import { errorMessage } from '../../utils/errors';
import { toast } from '../ui/feedback';
import { Toggle } from '../ui/Toggle';

/** Start with Windows. The system holds the state (Task Manager); not shown where it is not offered. */
export function AutostartToggle() {
  const { t } = useTranslation();
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    let isCurrent = true;
    const read = () =>
      void api
        .autostartState()
        .then((state) => {
          if (isCurrent) setOn(state ?? null);
        })
        .catch(() => {});
    read();
    // It may have been switched in the Task Manager meanwhile.
    window.addEventListener('focus', read);
    return () => {
      isCurrent = false;
      window.removeEventListener('focus', read);
    };
  }, []);

  if (on === null) return null;

  const change = async (next: boolean) => {
    try {
      setOn((await api.setAutostart(next)) ?? null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Toggle
      id="setting-autostart"
      checked={on}
      onCheckedChange={(next) => void change(next)}
      label={t('settings.autostart')}
      description={t('settings.autostartHint')}
      className="-mx-2"
    />
  );
}
