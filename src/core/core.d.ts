// core.js 的型別。規則本身沿用原版，不在這裡重寫。
import type zhTW from '../i18n/zh-TW';

export interface FxUnit { tool: string; params: Record<string, number> }

export interface Line {
  id: string;
  start_ms: number;
  end_ms: number;
  character: string;
  text: string;
  draft?: boolean;
  emotion?: string;
  kind?: string;
  chorus?: boolean;
  together?: string; // 同一組合唱的記號
  roomUnder?: unknown;
  fade_in_ms?: number;
  fade_out_ms?: number;
  fx?: FxUnit[];
}

export interface Character { id: string; name: string; color: string; portrait?: string }
export interface Cue { start_ms: number; end_ms: number; text: string; character?: string }
export type Translations = Record<string, Record<string, { text: string; src: string }>>;

export interface Project {
  id: string;
  title: string;
  language: string;
  languagePicked?: boolean;
  ageRating?: string;
  description?: string;
  credits?: string;
  thumbnailMs?: number;
  characters: Character[];
  lines: Line[];
  tags?: string[];
  customTags?: string[];
  roomFollow?: unknown;
  translations?: Translations;
  // 以下只讀，存檔時伺服器以硬碟上的為準
  readonly durationMs: number;
  readonly video: string;
  readonly vocals?: string;
  readonly backing?: string;
  readonly subtitles?: Cue[];
  readonly workshopId?: string;
  readonly editedAt?: number;
}

export type EditableKey = 'title' | 'language' | 'languagePicked' | 'ageRating' | 'description' | 'credits' | 'thumbnailMs'
  | 'characters' | 'lines' | 'tags' | 'customTags' | 'roomFollow' | 'translations';

export interface Finding { level: 'fail' | 'warn'; text: string; ids?: string[]; tab?: 'lines' | 'cast' | 'info' | 'translations'; translation?: { code: string; issue: TranslationIssue } }
export type CsvResult =
  | { error: string }
  | { error?: undefined; original: number; translated: Record<string, number>; unknown: number };

export const LIMITS: Readonly<Record<'title' | 'description' | 'characterName' | 'lineText' | 'translation' | 'characters' | 'lines' | 'tags'
  | 'customTags' | 'fx' | 'minLineMs' | 'shortLineMs', number>>;
export const CAST_COLORS: readonly string[];
export const TAGS: readonly (keyof typeof zhTW.tags)[];
export type FxTool = keyof typeof zhTW.effects.names;
export type FxParam = keyof typeof zhTW.effects.params;
export const FX: Readonly<Record<FxTool, readonly FxParam[]>>;
export const FX_DEFAULTS: Readonly<Record<FxParam, number>>;
export const EDITABLE: readonly EditableKey[];

export function newFx(tool: FxTool): FxUnit;
export function uid(): string;
export function clamp(v: number, lo: number, hi: number): number;
export function sortLines<T extends { start_ms: number; end_ms: number }>(lines: readonly T[]): T[];
export function fmt(ms: number): string;
export function parseTime(text: string): number | null;
export function check(p: Project): Finding[];
export function newLine(p: Project, startMs: number, character?: string): Line;
export function chorusUnits(lines: readonly Line[]): Line[][];
export function regroup(p: Project, ids: readonly string[], change: () => unknown): unknown;
export function removeLines(p: Project, ids: readonly string[]): void;
export function assignLines(p: Project, ids: readonly string[], character: string): void;
export function copyToCharacters(p: Project, ids: string[], characterIds: string[]): string[];
export function copyDown(p: Project, ids: string[]): { ids: string[]; made: string[] };
export function moveLanes(p: Project, ids: string[], dir: -1 | 1): boolean;
export function duplicateLines(p: Project, ids: string[], atMs: number): string[];
export function shiftLines(p: Project, ids: string[], deltaMs: number): number;
export type Edge = 'start_ms' | 'end_ms';
export function trimRange(set: readonly { start_ms: number; end_ms: number }[], edge: Edge, durationMs: number): [number, number];
export function trimLines(p: Project, ids: string[], edge: Edge, deltaMs: number): number;
export function splitLines(p: Project, ids: readonly string[], atMs: number): string[];
export function mergeLines(p: Project, ids: string[]): string[] | 'long' | 'long-translation' | null;
export function replaceText(p: Project, ids: string[] | null, find: string, to: string): number;
export function isEventCue(text: string): boolean;
export function linesFromCues(p: Project, cues: readonly Cue[], character: string, options?: { skipEvents?: boolean }): Line[];
export function toSrt(p: Project): string;
export function parseSrt(text: string, characters?: readonly Character[]): Cue[];
export function cleanTag(raw: string): string | null;
export const LANGUAGES: readonly (keyof typeof zhTW.languages)[];
export function languageName(code: string): string;
export function sameLanguage(a: string, b: string): boolean;
export function lineGroups(p: Project): Line[][];
export function tooLongToSay(text: string, line: Pick<Line, 'start_ms' | 'end_ms' | 'text'>): boolean;
export function translationCodes(p: Project): string[];
export function addLanguage(p: Project, code: string): boolean;
export function removeLanguage(p: Project, code: string): void;
export type TranslationIssue = 'missing' | 'changed' | 'tooLong';
export type TranslationStatus = { total: number; done: number } & Record<TranslationIssue, string[]>;
export function translationStatus(p: Project, code: string): TranslationStatus;
export function translationRows(groups: readonly Line[][], byId?: Translations[string], together?: ReadonlySet<string>): Line[][];
export function translationRoom(text?: string): number;
export function setTranslation(p: Project, code: string, ids: readonly string[], text: string, room?: number): void;
export function keepTranslation(p: Project, code: string, ids: readonly string[]): void;
export function toCsv(p: Project, options?: { grouped?: boolean }): string;
export function applyCsv(p: Project, text: string): CsvResult;
