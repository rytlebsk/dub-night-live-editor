// 自動產生的假語言：從繁體中文換成沒有意義的英文字母，寬度約是中文的 1.6 倍，前後加上 [ ]。
// 按鈕上的短詞差更多，例如「設定」的德文是 Einstellungen，所以四個字以內的加長到約 2.5 倍。
// 畫面上還看得到中文，就是沒有放進語言檔的文字；少了括號就是用拼接的。
const WORDS = 'lorem ipsum dolor sitamet consectetur adipiscing elit seddo eiusmodtempor incididunt utlabore etdolore magnaaliqua ';
const MARKS = { '，': ', ', '。': '. ', '、': ', ', '：': ': ', '；': '; ', '（': ' (', '）': ') ', '「': ' “', '」': '” ', '？': '? ', '＋': ' + ', '…': '…' };

export function pseudo(messages) {
  const one = (text) => {
    let n = [...text].reduce((sum, c, i) => (sum * 31 + c.codePointAt(0) + i) % 9973, 7); // 從不同的地方開始，每一句才不會一樣
    const han = text.match(/[\u3400-\u9fff]/g)?.length ?? 0, size = han <= 4 ? 5 : 3.4; // 一個中文字換成幾個字母
    let at = 0;
    const long = text.replace(/[\u3400-\u9fff]/g, () => { const from = Math.round(at); at += size; const s = Array.from({ length: Math.round(at) - from }, () => WORDS[n++ % WORDS.length]).join(''); return s; }).replace(/ +/g, ' ');
    return `[${long.replace(/[，。、：；（）「」？＋…]/g, (c) => MARKS[c]).trim()}]`;
  };
  return Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, one(v)]));
}
