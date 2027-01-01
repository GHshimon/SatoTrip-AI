/** 一覧から詳細を開いて戻ったときに、同じ位置に戻す */
const KEY = 'sato_list_position';
let openedFromList = false;

/** 詳細を開く直前に呼ぶ */
export function rememberList() {
  openedFromList = true;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ route: route(), y: window.scrollY }));
  } catch { /* 覚えられなければ、先頭から */ }
}

const route = () => window.location.hash.replace('#', '').split('?')[0];

export function takeListPosition(): number | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (saved?.route !== route()) return null;
    sessionStorage.removeItem(KEY);
    return saved.y;
  } catch {
    return null;
  }
}

/** 詳細の「戻る」で、ブラウザの戻るを使えるか。1回だけ true */
export function takeOpenedFromList(): boolean {
  const value = openedFromList;
  openedFromList = false;
  return value;
}
