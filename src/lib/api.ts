import type { Project } from '../core/core.js';
import type { LogEvent } from './log';
import { t } from '../i18n';

export interface Status { projectsDir: string; found: boolean; gameRunning: boolean }
export interface ProjectSummary {
  id: string; title: string; error?: string;
  durationMs: number; lines: number; editedAt: number; workshopId?: string;
  characters: { name: string; color: string }[];
}
export interface Backup { name: string; editedAt: number; title: string; lines: number; characters: number }
export interface About { version: string; windows: string; webview2: string; update?: { outcome: 'done' | 'failed'; version: string } }
export interface Release { version: string; notes: string }
export interface UpdateProgress { stage: 'idle' | 'downloading' | 'ready' | 'installing' | 'failed'; received: number; total: number; message?: string }
export type WindowAction = 'minimize' | 'maximize' | 'close';
export interface Stored { project: Project; hash: string }

export class ApiError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : undefined);

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method, headers: { 'X-DNL-Editor': '1' },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch { throw new ApiError(t('errors.offline'), 'offline'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? t('errors.unknown', { status: res.status }), data.error);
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
