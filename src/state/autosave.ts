import { computed, reactive, watch } from 'vue';
import { api, codeOf, messageOf } from '../lib/api';
import { current } from './dialogs';
import { dirty, markSaved, snapshot, state } from './editor';
import { arranging } from './panels';
import { settings } from './settings';
import { dragging } from './timeline';
import { t } from '../i18n';

const GAME_CHECK_MS = 5000;
type Issue = 'game' | 'changed' | 'failed';
const auto = reactive({ at: 0, issue: null as Issue | null, error: null as unknown });

let since = 0; // 從什麼時候開始有未存的修改
let askedGame = 0;
let running: Promise<void> | null = null;
let holds = 0;

// 剛存好或換了專案：重新計時
export function restart() { auto.at = 0; auto.issue = null; since = dirty.value ? Date.now() : 0; }
watch(dirty, (now) => { since = now ? Date.now() : 0; }, { flush: 'sync' });
watch(() => state.project, restart, { flush: 'sync' });

// 等進行中的自動存檔做完，並且在 job 結束前不要再開始，兩邊才不會搶著寫
export async function hold<T>(job: () => Promise<T>): Promise<T> {
  holds++;
  try { await running; return await job(); } finally { holds--; }
}

const busy = () => holds > 0 || state.saving || current.value !== null || dragging.value || arranging.value;
const due = () => settings.autosave > 0 && dirty.value && auto.issue !== 'changed' && Date.now() >= since + settings.autosave * 60000;

async function run() {
  const id = state.id!;
  try {
    if (auto.issue === 'game') { // 遊戲還開著就不必送出整個專案
      askedGame = Date.now();
      if ((await api.status()).gameRunning || state.id !== id || busy() || !due()) return;
    }
    const sent = snapshot();
    const { hash } = await api.save(id, state.hash, state.project!, { auto: true });
    if (state.id !== id) return;
    state.hash = hash; markSaved(sent, true);
    restart(); auto.at = Date.now();
  } catch (e) {
    if (state.id !== id) return;
    const code = codeOf(e);
    if (code === 'game-running') { auto.issue = 'game'; askedGame = Date.now(); }
    else if (code === 'changed') auto.issue = 'changed';
    else { auto.issue = 'failed'; auto.error = e; since = Date.now(); } // 下次時間到再試
  }
}

export function startAutosave() {
  const timer = setInterval(() => {
    if (!state.project || running || busy() || !due()) return;
    if (auto.issue === 'game' && Date.now() < askedGame + GAME_CHECK_MS) return;
    running = run().finally(() => { running = null; });
  }, 1000);
  return () => clearInterval(timer);
}

const clock = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
export const saveStatus = computed(() => {
  if (state.saving) return t('saveStatus.saving');
  if (settings.autosave && auto.issue === 'changed') return t('saveStatus.changedElsewhere');
  if (!dirty.value) return auto.at ? t('saveStatus.autoSaved', { time: clock.format(auto.at) }) : t('saveStatus.saved');
  if (settings.autosave && auto.issue === 'game') return t('saveStatus.gameRunning');
  if (settings.autosave && auto.issue === 'failed') return t('saveStatus.failed', { reason: messageOf(auto.error) });
  return t('saveStatus.unsaved');
});
