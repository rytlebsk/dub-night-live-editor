import type { Project } from '../core/core.js';
import type { LogEvent } from './log';
import { lookup, t } from '../i18n';

// 後端出錯時只給代碼。detail 是說明裡要填的內容
export interface Problem { error: string; detail?: unknown }
export interface Status { projectsDir: string; found: boolean; gameRunning: boolean }
export interface ProjectSummary {
  id: string; title: string; problem?: Problem; // 打不開時才有
  durationMs: number; lines: number; editedAt: number; workshopId?: string;
  characters: { name: string; color: string }[];
}
export interface Backup { name: string; editedAt: number; title: string; lines: number; characters: number }
export interface About { version: string; windows: string; webview2: string; update?: { outcome: 'done' | 'failed'; version: string } }
export interface Release { version: string; notes: string; notesByLanguage?: Record<string, string> }
export interface UpdateProgress { stage: 'idle' | 'downloading' | 'ready' | 'installing' | 'failed'; received: number; total: number; error?: string | null }
export type WindowAction = 'minimize' | 'maximize' | 'close';
export interface Stored { project: Project; hash: string }

const DISCONNECTED = 'disconnected'; // 連不到後端，不是後端給的代碼
export class ApiError extends Error {
  constructor(readonly code: string, readonly detail?: unknown) { super(code); }
}
export function describe({ error, detail }: Problem): string {
  if (error === 'invalid' && Array.isArray(detail)) {
    return (detail as { code: string }[]).map((p) => lookup(`invalid.${p.code}`, { ...p }) ?? p.code).join(t('errors.separator'));
  }
  return lookup(`errors.${error}`, { detail: String(detail ?? '?') }) ?? t('errors.unknown', { code: error });
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? describe({ error: e.code, detail: e.detail }) : e instanceof Error ? e.message : String(e));
// 更新失敗的說明。沒有列出來的代碼都是 GitHub 上的資料有問題
export const updateProblem = (code: string) => (code === DISCONNECTED ? t(`errors.${DISCONNECTED}`) : lookup(`updateErrors.${code}`) ?? t('updateErrors.unreadable'));
export const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : undefined);

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method, headers: { 'X-DNL-Editor': '1' },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch { throw new ApiError(DISCONNECTED); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? String(res.status), data.detail);
  return data as T;
}

const at = (id: string) => `/api/projects/${encodeURIComponent(id)}`;
export const mediaUrl = (id: string, file = '') => `/media/${id}/${file}`;
export const thumbUrl = (id: string) => `${at(id)}/thumb`;

export const api = {
  about: () => request<About>('GET', '/api/about'),
  window: () => request<{ maximized: boolean }>('GET', '/api/window'),
  pressWindow: (action: WindowAction) => request<{ maximized: boolean }>('POST', `/api/window/${action}`),
  ready: () => request<void>('POST', '/api/ready'),
  checkUpdate: (auto: boolean) => request<{ supported: boolean; found: Release | null }>('POST', '/api/update/check', { auto }),
  updateLater: () => request<void>('POST', '/api/update/later'),
  startUpdate: (version: string) => request<void>('POST', '/api/update/start', { version }),
  updateProgress: () => request<UpdateProgress>('GET', '/api/update'),
  cancelUpdate: () => request<void>('POST', '/api/update/cancel'),
  installUpdate: () => request<void>('POST', '/api/update/install'),
  log: (events: LogEvent[]) => request<void>('POST', '/api/log', { events }),
  readLog: () => request<{ text: string }>('GET', '/api/log'),
  clearLog: () => request<void>('DELETE', '/api/log'),
  openLog: () => request<void>('POST', '/api/log/open'),
  status: () => request<Status>('GET', '/api/status'),
  projects: () => request<ProjectSummary[]>('GET', '/api/projects'),
  project: (id: string) => request<Stored>('GET', at(id)),
  save: (id: string, base: string, project: Project, options: { force?: boolean; auto?: boolean }) => request<Stored>('PUT', at(id), { base, project, ...options }),
  portrait: (id: string, png: Blob) => request<{ file: string }>('POST', `${at(id)}/portrait`, png),
  backups: (id: string) => request<Backup[]>('GET', `${at(id)}/backups`),
  restore: (id: string, name: string, base: string, force: boolean) => request<Stored>('POST', `${at(id)}/backups/${name}/restore`, { base, force }),
};
