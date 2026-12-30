// 使用者自己的內容（台詞、譯文、角色名稱、標題）用固定的字型和語言，切換介面語言時字形和寬度都不變。
// 同一個漢字的寫法、找不到字時改用的字型都看 lang，所以要和字型一起固定。在元素上寫 v-bind="OWN"，字型在 style.css 的 .own。
export const OWN = { class: 'own', lang: 'zh-TW' };
/** 沒有內容時顯示的是介面的提示，跟著介面語言 */
export const own = (text: string | undefined) => (text?.trim() ? OWN : undefined);
