import { ref, watch } from 'vue';
import UpdateDialog from '../components/dialogs/UpdateDialog.vue';
import UpdateProgress from '../components/dialogs/UpdateProgress.vue';
import { api, codeOf, updateProblem, type Release } from '../lib/api';
import { record } from '../lib/log';
import { hold } from './autosave';
import { ask, current, openDialog } from './dialogs';
import { snapshot, state, view } from './editor';
import { stop } from './playback';
import { confirmSaved } from './session';
import { settings } from './settings';
import { toast } from './toasts';
import { t } from '../i18n';

// 檢查、下載和驗證都在後端，這裡只負責問使用者。
const HOUR_MS = 3600000, DOWNLOADS = 'https://github.com/rytlebsk/dub-night-live-editor/releases/latest';
export const openDownloads = () => { window.open(DOWNLOADS, '_blank', 'noopener'); };

const pending = ref<Release | null>(null); // 自動檢查找到、還沒問過的

async function autoCheck() {
  if (!settings.checkUpdates) return;
  // 一天連一次由後端控制；查不到時後端會寫進紀錄，這裡不打擾
  const { found } = await api.checkUpdate(true).catch(() => ({ found: null }));
  if (found && found.version !== settings.skipVersion) pending.value = found;
}
// 編輯到一半不跳出來，等回到專案清單、也沒有別的對話框時再問
watch([pending, view, current], () => {
  if (!pending.value || view.value !== 'shelf' || current.value) return;
  const found = pending.value;
  pending.value = null;
  if (settings.checkUpdates) void offerUpdate(found);
});

export async function startUpdates() {
  const update = (await api.about().catch(() => null))?.update;
  if (update?.outcome === 'done') toast(t('notices.updated'));
  if (update?.outcome === 'failed') {
    settings.skipVersion = update.version; // 不要每天都再試一次開不起來的版本，手動檢查還是可以
    await tellFailure(t('update.rolledBackTitle'), t('update.rolledBackText', { version: update.version }));
  }
  void autoCheck();
  setInterval(() => void autoCheck(), HOUR_MS);
}

export async function offerUpdate(found: Release) {
  const pick = await openDialog<'now' | 'skip'>(UpdateDialog, { found });
  record(pick === 'now' ? 'updateNow' : pick === 'skip' ? 'updateSkip' : 'updateLater');
  if (pick === 'now') { await hold(() => update(found.version)); return; }
  if (pick === 'skip') settings.skipVersion = found.version;
  await api.updateLater().catch(() => {});
}

// 使用者同意更新時的專案內容。之後又有改變，就是沒問過使用者的修改
let agreed = '';
const content = () => (state.project ? snapshot() : '');
export const changedSinceAgreed = () => content() !== agreed;

async function update(version: string) {
  if (!await confirmSaved(t('saving.beforeUpdating'))) return;
  agreed = content();
  stop();
  const problem = await openDialog<string>(UpdateProgress, { version });
  if (problem) await tellFailure(t('update.notDone'), problem);
}
async function tellFailure(title: string, text: string) {
  if (await ask<true>(title, text, [{ label: t('settings.openDownloads'), value: true }, { label: t('common.close'), value: null, primary: true }])) openDownloads();
}

export async function checkNow(): Promise<{ supported: boolean; found: Release | null } | string> {
  record('checkUpdate');
  try { return await api.checkUpdate(false); } catch (e) { return updateProblem(codeOf(e) ?? ''); }
}
