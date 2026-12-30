import en from './en.json' with { type: 'json' };
import ja from './ja.json' with { type: 'json' };
import ko from './ko.json' with { type: 'json' };
import zhCN from './zh-CN.json' with { type: 'json' };
import zhTW from './zh-TW.json' with { type: 'json' };

/** 內建的語言。加一種語言：放好 JSON，再到這裡加一行 */
export const LOCALES: Record<string, Readonly<Record<string, string>>> = {
  'zh-TW': zhTW,
  en,
  ja,
  ko,
  'zh-CN': zhCN,
};
