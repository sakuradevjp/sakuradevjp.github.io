/* 📖 表紙で見る（docs/仕様.md の決まり9）
   ブックマーク（ブックマークレット）の中身。index.html がこのファイルを読んで「javascript:…」のリンクにする。
   今開いている Amazon の検索結果のページを、その場で描き直す。Amazon には何も取りに行かない。どこにも送らない。tag は付けない。*/
(() => {
  const VER = '3';   // 中身を変えたら上げる（古いブックマークか分かるように、一覧の上に出す）
  if (location.hostname !== 'www.amazon.co.jp' || location.pathname !== '/s') { alert('Amazon の検索結果のページで押してください。'); return; }
  if (window.__kpsKu) { window.__kpsKu.show(); return; }   // 2回押した時は、描き直した一覧を出し直すだけ

  const Z2H = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  // 書名から名前と巻を作る（決まり9の2）：カッコの中を外し、後ろの巻の数を外す
  const fromTitle = t => {
    const z = Z2H(t), inBr = z.match(/[（(]\s*(?:第\s*)?(\d+)\s*(?:巻)?\s*[）)]/);   // 「（１）」のように、カッコの中が巻だけの時
    let s = z.replace(/（[^）]*）|\([^)]*\)|【[^】]*】|［[^］]*］|\[[^\]]*\]/g, ' ').trim();
    const m = s.match(/^(.*?)[\s　:：]*(?:第\s*)?(\d+)\s*(?:巻|話)?\s*$/);
    if (m && m[1].trim()) return { name:m[1].trim(), vol:+m[2] };
    return { name:s, vol:inBr ? +inBr[1] : null };
  };
  const key = s => Z2H(s).replace(/[\s　・:：!！?？、。,.「」『』〜~\-－]/g, '').toLowerCase();

  // 1. 一覧を読む（読み放題の本だけ・広告は出さない）
  const items = [];
  document.querySelectorAll('[data-component-type="s-search-result"]').forEach((r, i) => {
    const txt = r.innerText;
    if (r.querySelector('.puis-sponsored-label-text') || /^スポンサー/m.test(txt)) return;
    if (!/Kindle\+会員(?:特典|は無料)/.test(txt)) return;   // 会員でない・ログインしていない時は「Kindle+会員は無料」
    const h2 = r.querySelector('h2'), title = (h2?.getAttribute('aria-label') || h2?.innerText || '').trim();
    if (!title) return;
    const a = r.querySelector('a[href*="/dp/"]'), img = r.querySelector('img.s-image');
    const ser = txt.match(/全\s*(\d+)\s*(?:巻|話)(?:中|の)第\s*(\d+)\s*(?:巻|話)\s*[:：]\s*([^|\n]+)/);   // 「全13巻中第2巻: …」「全6巻の第1巻: …」「全65話中第35話: …」
    // 作者：「全19巻中第1巻: シリーズ | 作者 | 販売者:…」や「作者 | 販売者:… | 2024/11/7」の行から、シリーズ・販売者・日付を除いた最初の物
    const by = (txt.split('\n').find(l => l.includes('|')) || '').split('|').map(x => x.trim())
      .filter(x => x && !/^販売者|^全\s*\d+\s*(?:巻|話)(?:中|の)|^シリーズ[:：]|^\d{4}\/\d/.test(x))[0] || '';
    const t = fromTitle(title);
    // 一番大きい表紙：srcset の URL の中にもカンマがあるので、「, https:」の所でだけ区切る
    const srcset = (img?.getAttribute('srcset') || '').split(/,\s+(?=https?:)/).map(x => x.trim().split(/\s+/)[0]).filter(Boolean);
    items.push({
      i, title, by, href:a ? a.href : '#',
      img:srcset[srcset.length - 1] || img?.src || '',
      star:(r.querySelector('[aria-label*="つ星のうち"]')?.getAttribute('aria-label') || '').match(/うち([\d.]+)/)?.[1] || '',
      cnt:(txt.match(/^\s*\(([\d,]+)\)\s*$/m) || [])[1] || '',
      reviews:+((txt.match(/^\s*\(([\d,]+)\)\s*$/m) || [])[1] || '0').replace(/,/g, ''),   // レビューの件数（決まり9：50件未満は隠す）
      rank:(txt.match(/ベストセラー\d+位[^\n]*/) || [''])[0],
      total:ser ? +ser[1] : null, unit:/全\s*\d+\s*話(?:中|の)/.test(txt) ? '話' : '巻',
      name:ser ? ser[3].trim() : t.name,
      vol:ser ? +ser[2] : (t.vol ?? 1),
    });
  });

  // 2. 同じシリーズをまとめる（決まり9の1〜5）。レビュー50件未満の本は、まとめる前に外す（決まり9）
  const MIN_REVIEWS = 50;
  function group(list) {
    const groups = [];
    for (const it of list) {
      const k = key(it.name);
      const g = groups.find(g => g.k === k || (Math.min(g.k.length, k.length) >= 4 && (g.k.includes(k) || k.includes(g.k))));
      if (g) { g.list.push(it); if (k.length < g.k.length) g.k = k; } else groups.push({ k, list:[it] });
    }
    return groups.map(g => {
      const keep = g.list.reduce((a, b) => b.vol < a.vol ? b : a);   // 同じ巻なら前の方（reduce は先の物を残す）
      return { ...keep, pos:Math.min(...g.list.map(x => x.i)), more:g.list.length - 1 };
    }).sort((a, b) => a.pos - b.pos);
  }
  const trusted = items.filter(it => it.reviews >= MIN_REVIEWS);
  const hidden = items.length - trusted.length;
  let showAll = false;

  // 3. 描き直す
  const next = document.querySelector('a.s-pagination-next')?.href;
  const q = new URLSearchParams(location.search).get('k');
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.className = css; if (text != null) e.textContent = text; return e; };
  const root = el('div'); root.id = 'kpsKu';
  const style = el('style');
  style.textContent = `
    #kpsKu { position:fixed; inset:0; z-index:2147483646; overflow:auto; background:#f3ecdc; color:#3b3328;
      font-family:"BIZ UDPGothic","Yu Gothic UI","Meiryo",sans-serif; }
    #kpsKu * { box-sizing:border-box; }
    #kpsKu .in { width:min(1400px,100%); margin:0 auto; padding:20px 16px 48px; }
    #kpsKu .top { display:flex; flex-wrap:wrap; align-items:center; gap:12px; margin-bottom:16px; }
    #kpsKu h1 { font-size:22px; margin:0; flex:1; min-width:240px; }
    #kpsKu h1 small { display:block; font-size:14px; font-weight:normal; opacity:.7; margin-top:4px; }
    #kpsKu button, #kpsKu .btn { font:inherit; font-size:15px; padding:8px 16px; border:0; border-radius:10px; cursor:pointer;
      background:rgba(59,51,40,.1); color:inherit; text-decoration:none; }
    #kpsKu .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(190px, 1fr)); gap:16px; }
    #kpsKu .bk { display:flex; flex-direction:column; text-decoration:none; color:inherit; background:#fffaf0; border-radius:12px;
      overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,.08); }
    #kpsKu .bk:hover { outline:3px solid #c98a3a; }
    #kpsKu .bk.few { opacity:.55; }
    #kpsKu .cv { aspect-ratio:2/3; background:#e8dfcc; display:flex; align-items:center; justify-content:center; }
    #kpsKu .cv img { width:100%; height:100%; object-fit:contain; }
    #kpsKu .tx { padding:10px 12px 12px; font-size:15px; line-height:1.45; }
    #kpsKu .tt { font-weight:bold; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
    #kpsKu .sub { font-size:13px; opacity:.7; margin-top:4px; }
    #kpsKu .tag { display:inline-block; font-size:12px; padding:1px 8px; border-radius:8px; background:#c98a3a; color:#fff; margin:6px 4px 0 0; }
    #kpsKu .tag.g { background:rgba(59,51,40,.15); color:inherit; }
    #kpsKu .foot { margin-top:24px; text-align:center; }
    #kpsKu .foot small { display:block; opacity:.6; margin-top:8px; font-size:13px; }`;
  const head = el('div', 'top');
  const h1 = el('h1', '', '📖 ' + (q ? `「${q}」の読み放題` : '読み放題の一覧'));
  const info = el('small');
  h1.append(info);
  const toggle = el('button'); toggle.onclick = () => { showAll = !showAll; draw(); };
  const back = el('button', '', 'Amazon の一覧に戻す'); back.onclick = () => hide();
  head.append(h1);
  if (hidden) head.append(toggle);
  head.append(back);
  const grid = el('div', 'grid');
  function draw() {
    const shown = group(showAll ? items : trusted);
    const merged = (showAll ? items.length : trusted.length) - shown.length;
    info.textContent = `${shown.length} 冊` + (merged ? `（同じシリーズの ${merged} 冊をまとめました）` : '')
      + (hidden && !showAll ? `・レビュー${MIN_REVIEWS}件未満の ${hidden} 冊を隠しています` : '') + `　・表紙で見る v${VER}`;
    toggle.textContent = showAll ? `レビュー${MIN_REVIEWS}件未満を隠す` : '隠した本も出す';
    grid.replaceChildren();
    for (const b of shown) {
      const a = el('a', 'bk' + (b.reviews < MIN_REVIEWS ? ' few' : '')); a.href = b.href; a.target = '_blank'; a.rel = 'noopener';
      const cv = el('div', 'cv'); if (b.img) { const im = el('img'); im.src = b.img; im.alt = ''; im.loading = 'lazy'; cv.append(im); }
      const tx = el('div', 'tx');
      tx.append(el('div', 'tt', b.title));
      if (b.by) tx.append(el('div', 'sub', b.by));
      tx.append(el('div', 'sub', b.star ? `★${b.star}` + (b.cnt ? `（${b.cnt}）` : '') : 'レビューなし'));
      if (b.rank) tx.append(el('div', 'sub', b.rank));
      if (b.total) tx.append(el('span', 'tag g', `全${b.total}${b.unit}`));
      if (b.more) tx.append(el('span', 'tag', `ほか ${b.more} 冊をまとめた`));
      a.append(cv, tx); grid.append(a);
    }
    if (!shown.length) grid.append(el('div', '', items.length
      ? `このページに、レビュー${MIN_REVIEWS}件以上の読み放題の本がありませんでした。「隠した本も出す」で全部出せます。`
      : 'このページに読み放題の本がありませんでした。'));
  }
  draw();
  const foot = el('div', 'foot');
  if (next) { const n = el('a', 'btn', '次のページ →'); n.href = next; foot.append(n, el('small', '', '開いたら、もう一度ブックマークの「📖 表紙で見る」を押してください。')); }
  const inner = el('div', 'in'); inner.append(head, grid, foot);
  root.append(style, inner);

  const keep = document.documentElement.style.overflow;
  function show() { document.body.append(root); document.documentElement.style.overflow = 'hidden'; }
  function hide() { root.remove(); document.documentElement.style.overflow = keep; }
  window.__kpsKu = { show };
  show();
})();
