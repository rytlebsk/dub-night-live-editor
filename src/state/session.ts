import { nextTick, ref } from 'vue';
import BackupsDialog from '../components/dialogs/BackupsDialog.vue';
import { api, codeOf, messageOf, type Backup, type ProjectSummary, type Status } from '../lib/api';
import { hold, restart } from './autosave';
import { CANCEL, ask, openDialog } from './dialogs';
import { adopt, close, dirty, markSaved, snapshot, state, view } from './editor';
import { loadAudio, stop } from './playback';
import { box, fit } from './timeline';
import { record, recordError } from '../lib/log';
import { toast } from './toasts';
import { t } from '../i18n';

/* ---------- 專案清單 ---------- */
export const shelf = ref<{ status: Status; projects: ProjectSummary[] } | { error: string } | null>(null);

export async function showShelf() {
  record('showShelf');
  stop(); close();
  view.value = 'shelf';
  history.replaceState(null, '', '/');
  try {
    const [status, projects] = await Promise.all([api.status(), api.projects()]);
    shelf.value = { status, projects };
  } catch (e) { shelf.value = { error: messageOf(e) }; }
}

export async function openProject(id: string) {
  try {
    const { project, hash } = await api.project(id);
    adopt(id, project, hash);
  } catch (e) {
    await showShelf();
    toast(messageOf(e));
    return;
  }
  view.value = 'editor';
  history.replaceState(null, '', `#${id}`);
  await nextTick();
  box.value?.scrollTo(0, 0);
  fit();
  try { await loadAudio(id, state.project!); }
  catch (e) { recordError(e); if (state.id === id) toast(t('stage.audioFailed', { reason: messageOf(e) })); }
}

/* ---------- 存檔 ---------- */
export const save = (force = false): Promise<boolean> => hold(() => store(force));
async function store(force: boolean): Promise<boolean> {
  const id = state.id;
  if (!id || !state.project || state.saving) return false;
  if (!dirty.value && !force) { toast(t('notices.nothingToSave')); return true; }
  state.saving = true;
  const sent = snapshot();
  try {
    const { hash } = await api.save(id, state.hash, state.project, { force });
    if (state.id === id) { state.hash = hash; markSaved(sent); restart(); }
    toast(t('notices.saved'));
    return true;
  } catch (e) {
    state.saving = false;
    if (codeOf(e) === 'game-running') {
      const go = await ask(t('saving.gameTitle'), t('saving.gameText'),
        [CANCEL, { label: t('saving.saveAnyway'), value: true, primary: true }]);
      return go ? save(true) : false;
    }
    if (codeOf(e) === 'changed') return resolveConflict(id, force);
    await ask(t('saving.failedTitle'), messageOf(e));
    return false;
  } finally { state.saving = false; }
}

async function resolveConflict(id: string, force: boolean): Promise<boolean> {
  const go = await ask<'load' | 'mine'>(t('saving.conflictTitle'), t('saving.conflictText'),
    [CANCEL, { label: t('saving.loadTheirs'), value: 'load' }, { label: t('saving.useMine'), value: 'mine', primary: true }]);
  if (go === 'load') { markSaved(); await openProject(id); }
  if (go !== 'mine') return false;
  try { state.hash = (await api.project(id)).hash; } catch (e) { toast(messageOf(e)); return false; }
  return save(force);
}

export const leave = () => hold(askLeave);
async function askLeave() {
  if (await confirmSaved(t('saving.beforeLeaving'))) void showShelf();
}
// 有未存的修改時先問。回傳 false 表示取消或沒存成功，不要繼續
export async function confirmSaved(question: string): Promise<boolean> {
  if (!dirty.value) return true;
  const go = await ask<'drop' | 'save'>(t('saving.unsavedTitle'), question,
    [CANCEL, { label: t('saving.dontSave'), value: 'drop' }, { label: t('common.save'), value: 'save', primary: true }]);
  return go === 'drop' || (go === 'save' && await save());
}

/* ---------- 備份 ---------- */
export const browseBackups = () => hold(pickBackup);
async function pickBackup() {
  record('backups');
  const id = state.id!;
  try {
    const pick = await openDialog<Backup>(BackupsDialog, { list: await api.backups(id) });
    if (!pick) return;
    if (dirty.value && !await ask(t('backups.discardTitle'), t('backups.discardText'),
      [CANCEL, { label: t('backups.discard'), value: true, primary: true }])) return;
    const { project, hash } = await restore(id, pick.name);
    adopt(id, project, hash);
    toast(t('notices.restored'));
  } catch (e) { toast(messageOf(e)); }
}

async function restore(id: string, name: string) {
  try { return await api.restore(id, name, state.hash, false); }
  catch (e) {
    if (codeOf(e) === 'game-running' && await ask(t('saving.gameTitle'), t('backups.gameText'),
      [CANCEL, { label: t('backups.restoreAnyway'), value: true, primary: true }])) return api.restore(id, name, state.hash, true);
    throw e;
  }
}
