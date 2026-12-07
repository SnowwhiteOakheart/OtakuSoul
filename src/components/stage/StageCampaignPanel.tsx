import React, { useState } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import {
  Backpack,
  CheckCircle2,
  CircleDashed,
  HeartHandshake,
  KeyRound,
  PackageOpen,
  ScrollText,
  Sparkles,
  TriangleAlert,
  Pencil,
  Trash2,
} from 'lucide-react';
import { translate, useTranslation } from '../../i18n';
import { confirmDialog, toast } from '../ui/feedback';
import { errorMessage } from '../../utils/errors';
import { StageWorldEditor } from './StageWorldEditor';
import { standingKey } from './StageEventCardView';
import { itemSummary, useSrdItems } from '../../utils/srdItems';

const progressWidth = (current: number, max: number) =>
  `${Math.min(100, Math.round((current / Math.max(1, max)) * 100))}%`;

export const StageCampaignPanel: React.FC = () => {
  const { t } = useTranslation();
  const srdItems = useSrdItems();
  const { stageState, consumeStageInventoryItem, saveStageScene, isProcessingStageTurn } = useStoreFields(
    'stageState', 'consumeStageInventoryItem', 'saveStageScene', 'isProcessingStageTurn',
  );
  const [editing, setEditing] = useState(false);

  if (!stageState) return null;

  const deleteChronicleEntry = async (id: string) => {
    const confirmed = await confirmDialog({
      title: translate('stageWorld.deleteChronicleTitle'),
      message: translate('stageWorld.deleteChronicleText'),
      confirmLabel: translate('common.delete'),
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await saveStageScene({ ...stageState, consequence_ledger: stageState.consequence_ledger.filter((e) => e.id !== id) });
    } catch (e) {
      toast.error(translate('stage.saveFailed', { error: errorMessage(e) }));
    }
  };

  const { inventory, objectives, arcs, relationships, consequence_ledger: consequences } = stageState;
  const facts = Object.entries(stageState.world.key_facts || {});

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="xl:col-span-2 flex justify-end">
        <button
          onClick={() => setEditing(true)}
          disabled={isProcessingStageTurn}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold disabled:opacity-40"
        >
          <Pencil className="w-3.5 h-3.5" /> {t('stageWorld.edit')}
        </button>
      </div>
      {editing && <StageWorldEditor onClose={() => setEditing(false)} />}
      {(stageState.factions?.length ?? 0) > 0 && (
        <section className="p-4 rounded-card ui-card shadow-xl space-y-3 xl:col-span-2" data-stage-factions>
          <div className="border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-slate-100">{t('stage.factionsTitle')}</h3>
            <p className="text-xs text-slate-400">{t('stage.factionsIntro')}</p>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {stageState.factions?.map((faction) => (
              <li key={faction.id} className="rounded-lg border border-slate-800 bg-app/60 p-2.5" data-faction={faction.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">{faction.name}</span>
                  <span className={`text-xs font-semibold ${faction.standing > 0 ? 'text-emerald-300' : faction.standing < 0 ? 'text-rose-300' : 'text-slate-300'}`}>
                    {t(standingKey(faction.standing))} ({faction.standing > 0 ? '+' : ''}{faction.standing})
                  </span>
                </div>
                <meter min={-3} max={3} low={-1} high={1} optimum={3} value={faction.standing} className="mt-1.5 w-full h-1.5" aria-label={t('stage.factionStanding', { name: faction.name })} />
                {faction.note && <p className="mt-1 text-xs text-slate-400">{faction.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="p-4 rounded-card ui-card shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <Backpack className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">{t('stage.inventory')}</h3>
            <p className="text-xs text-slate-400">{t('stage.inventoryIntro')}</p>
          </div>
        </div>

        {inventory.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {inventory.map((item) => (
              <div key={item.id} className="p-3 rounded-xl bg-app/60 border border-slate-800 flex gap-3">
                <div className="p-2 h-fit rounded-lg bg-amber-500/10 text-amber-300">
                  {item.item_type === 'key' ? <KeyRound className="w-4 h-4" /> : <PackageOpen className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200 truncate">{item.name}</span>
                    <span className="text-[11px] font-mono text-amber-300">×{item.quantity}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                    {item.description || (item.srd_id && srdItems.get(item.srd_id) ? itemSummary(srdItems.get(item.srd_id)!) : '')}
                  </p>
                  {item.item_type === 'consumable' && (
                    <button
                      onClick={() => consumeStageInventoryItem(item.id)}
                      className="mt-2 px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition"
                    >
                      {t('stage.useItem')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-4 rounded-xl bg-app/40 border border-dashed border-slate-800 text-xs text-slate-400">{t('stage.inventoryEmpty')}</p>
        )}
      </section>

      <section className="p-4 rounded-card ui-card shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <ScrollText className="w-5 h-5 text-cyan-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">{t('stage.objectives')}</h3>
            <p className="text-xs text-slate-400">{t('stage.objectivesIntro')}</p>
          </div>
        </div>

        <div className="space-y-2">
          {objectives.map((objective) => (
            <div key={objective.id} className="p-3 rounded-xl bg-app/60 border border-slate-800">
              <div className="flex justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  {objective.status === 'completed' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <CircleDashed className="w-3.5 h-3.5 text-cyan-400" />}
                  {objective.title}
                </span>
                <span className="font-mono text-slate-400">{objective.current}/{objective.max}</span>
              </div>
              {objective.description && <p className="text-xs text-slate-400 mt-1">{objective.description}</p>}
              <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-linear-to-r from-cyan-500 to-accent-500" style={{ width: progressWidth(objective.current, objective.max) }} />
              </div>
            </div>
          ))}

          {arcs.filter((arc) => arc.is_revealed && !(stageState.arc_archive ?? []).some((a) => a.arc_id === arc.id)).map((arc) => (
            <div key={arc.id} className="p-3 rounded-xl bg-accent-950/20 border border-accent-500/20">
              <div className="flex justify-between gap-2 text-xs">
                <span className="font-semibold text-accent-200 flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" />{arc.title}</span>
                <span className="font-mono text-accent-300">{arc.stage}/{arc.max_stage}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">{arc.description}</p>
            </div>
          ))}

          {(stageState.arc_archive ?? []).map((arc) => (
            <div key={arc.arc_id} className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/20">
              <div className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />{arc.title}
                <span className="font-normal text-emerald-400/80">· {t('stage.arcResolved')}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">{arc.summary}</p>
            </div>
          ))}

          {!objectives.length && !arcs.some((arc) => arc.is_revealed) && !(stageState.arc_archive ?? []).length && (
            <p className="text-xs text-slate-400">{t('stage.noObjectives')}</p>
          )}
        </div>
      </section>

      <section className="p-4 rounded-card ui-card shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-5 h-5 text-accent2-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">{t('stage.relationships')}</h3>
            <p className="text-xs text-slate-400">{t('stage.relationshipsIntro')}</p>
          </div>
        </div>
        {relationships.length ? relationships.map((relationship) => (
          <div key={`${relationship.subject}-${relationship.target}`} className="p-3 rounded-xl bg-app/60 border border-slate-800">
            <div className="flex justify-between text-xs gap-2">
              <span className="font-semibold text-slate-200">{relationship.subject} → {relationship.target}</span>
              <span className="font-mono text-accent2-300">{relationship.affinity}/100</span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-linear-to-r from-accent2-600 to-fuchsia-400" style={{ width: `${Math.max(0, relationship.affinity)}%` }} />
            </div>
            {(relationship.role_view || relationship.last_shift_reason) && (
              <p className="text-xs text-slate-400 mt-1.5">{relationship.role_view}{relationship.last_shift_reason ? ` · ${relationship.last_shift_reason}` : ''}</p>
            )}
          </div>
        )) : <p className="text-xs text-slate-400">{t('stage.noRelationships')}</p>}
      </section>

      <section className="p-4 rounded-card ui-card shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <TriangleAlert className="w-5 h-5 text-rose-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">{t('stage.chronicle')}</h3>
            <p className="text-xs text-slate-400">{t('stage.chronicleIntro')}</p>
          </div>
        </div>
        <div className="space-y-2">
          {consequences.slice().reverse().map((entry) => (
            <div key={entry.id} className="group flex items-start gap-2 p-2.5 rounded-lg bg-rose-950/20 border border-rose-500/20 text-xs text-slate-300">
              <span className="flex-1">{entry.text}</span>
              <button
                onClick={() => void deleteChronicleEntry(entry.id)}
                disabled={isProcessingStageTurn}
                aria-label={t('stageWorld.deleteChronicle')}
                title={t('stageWorld.deleteChronicle')}
                className="text-slate-400 hover:text-rose-400 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {facts.map(([key, value]) => (
            <div key={key} className="p-2.5 rounded-lg bg-app/60 border border-slate-800 text-xs">
              <span className="text-accent-300 font-semibold">{key.replace(/_/g, ' ')}:</span>{' '}
              <span className="text-slate-400">{value}</span>
            </div>
          ))}
          {!consequences.length && !facts.length && <p className="text-xs text-slate-400">{t('stage.chronicleEmpty')}</p>}
        </div>
      </section>
    </div>
  );
};
