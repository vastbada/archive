(() => {
  const $ = (s) => document.querySelector(s);
  const BM_KEY = "promptArchive.bookmarks";
  const THEME_KEY = "promptArchive.theme";
  const LANG_KEY = "promptArchive.lang";
  const DEFAULT_GROUPS = [
    { label: "방향", tags: ["세로", "가로"] },
    { label: "버전", tags: ["v5", "v4.5", "픽스"], multi: true },
    { label: "인원", tags: ["1", "2"] },
    { label: "분류", tags: ["OUTFIT", "CHIBI", "MANHWA"], multi: true },
  ];

  // =========================================================
  //  번역 — 사이트 글씨
  // =========================================================
  const I18N = {
    ko: {
      htmlLang: "ko", all: "Prompts", bookmarks: "Bookmarks", searchTitle: "Search", searchHint: "찾고 싶은 키워드를 입력해 보세요.",
      count: (n) => `${n}`,
      search: "검색",
      sortNew: "최신순", sortOld: "오래된순", sortName: "이름순",
      reset: (n) => `선택 ${n}개 · 초기화`, resetShort: (n) => `초기화 ${n}`,
      emptyBm: "아직 북마크가 없어요. 마음에 드는 카드의 ♡를 눌러 보세요.",
      emptyNone: "조건에 맞는 프롬프트가 없어요.",
      loadFail: "data.json을 불러오지 못했어요.",
      copyAll: "전체 복사", bookmark: "♡ 북마크", bookmarked: "♥ 북마크됨", copyLink: "링크 복사", copy: "복사",
      setting: "세팅",
      added: "북마크에 담았어요", removed: "북마크에서 뺐어요",
      copied: (name) => "복사되었습니다", copiedAll: "복사되었습니다", copiedLink: "링크가 복사되었습니다",
      untitled: "제목 없음", other: "기타",
      aBookmark: "북마크", aClose: "닫기", aTheme: "다크/라이트 전환", aTop: "맨 위로", aBottom: "맨 아래로",
      noticeTitle: "♡ 이용 안내", notice: ["프롬프트는 자유롭게 사용·수정 OK", "자작 발언 금지", "이미지 도용·재업로드 금지", "상업적 사용 금지", "에셋 사용은 DM 주세요"],
      noticeShort: "Use & edit freely · No claiming, reposting, or commercial use · DM for asset use",
    },
    ja: {
      htmlLang: "ja", all: "Prompts", bookmarks: "Bookmarks", searchTitle: "Search", searchHint: "キーワードを入力してください。",
      count: (n) => `${n}`,
      search: "検索",
      sortNew: "新しい順", sortOld: "古い順", sortName: "名前順",
      reset: (n) => `${n}件選択中 · リセット`, resetShort: (n) => `リセット ${n}`,
      emptyBm: "まだブックマークがありません。気になるカードの♡を押してみてください。",
      emptyNone: "条件に合うプロンプトがありません。",
      loadFail: "data.json を読み込めませんでした。",
      copyAll: "すべてコピー", bookmark: "♡ ブックマーク", bookmarked: "♥ ブックマーク済み", copyLink: "リンクをコピー", copy: "コピー",
      setting: "設定",
      added: "ブックマークしました", removed: "ブックマークを外しました",
      copied: (name) => "コピーしました", copiedAll: "コピーしました", copiedLink: "リンクをコピーしました",
      untitled: "無題", other: "その他",
      aBookmark: "ブックマーク", aClose: "閉じる", aTheme: "ダーク/ライト切り替え", aTop: "トップへ", aBottom: "一番下へ",
      noticeTitle: "♡ ご利用について", notice: ["プロンプトは自由に使用・編集OK", "自作発言禁止", "画像の無断転載・再アップロード禁止", "商用利用禁止", "素材のご利用はDMへ"],
      noticeShort: "自由に使用・編集OK・自作発言禁止・画像の無断転載禁止・商用利用禁止・素材のご利用はDMへ",
    },
    en: {
      htmlLang: "en", all: "Prompts", bookmarks: "Bookmarks", searchTitle: "Search", searchHint: "Type a keyword to search.",
      count: (n) => `${n}`,
      search: "Search",
      sortNew: "Newest", sortOld: "Oldest", sortName: "Name",
      reset: (n) => `${n} selected · Reset`, resetShort: (n) => `Reset ${n}`,
      emptyBm: "No bookmarks yet. Tap ♡ on a card you like.",
      emptyNone: "No prompts match these filters.",
      loadFail: "Couldn't load data.json.",
      copyAll: "Copy all", bookmark: "♡ Bookmark", bookmarked: "♥ Bookmarked", copyLink: "Copy link", copy: "Copy",
      setting: "Settings",
      added: "Added to bookmarks", removed: "Removed from bookmarks",
      copied: (name) => "Copied!", copiedAll: "Copied!", copiedLink: "Link copied!",
      untitled: "Untitled", other: "Other",
      aBookmark: "Bookmark", aClose: "Close", aTheme: "Toggle dark/light", aTop: "Back to top", aBottom: "Go to bottom",
      noticeTitle: "♡ Notice", notice: ["Use & edit prompts freely", "No claiming as your own", "No image theft or reposting", "No commercial use", "DM for asset use"],
      noticeShort: "Use & edit freely · No claiming, reposting, or commercial use · DM for asset use",
    },
  };
  // 태그·그룹·섹션 이름 번역 (저장은 한국어 그대로, 보여줄 때만 바꿈)
  const WORDS = {
    "방향": { ja: "向き", en: "Orientation" },
    "버전": { ja: "バージョン", en: "Version" },
    "인원": { ja: "人数", en: "People" },
    "분류": { ja: "分類", en: "Category" },
    "기타": { ja: "その他", en: "Other" },
    "세로": { ja: "縦", en: "Portrait" },
    "가로": { ja: "横", en: "Landscape" },
    "정사각": { ja: "正方形", en: "Square" },
    "베이스": { ja: "ベース", en: "Base" },
    "네거티브": { ja: "ネガティブ", en: "Negative" },
    "의상": { ja: "衣装", en: "Outfit" },
    "픽스": { ja: "PixAI", en: "PixAI" },
    "공통": { ja: "共通", en: "Common" },
    "공용": { ja: "共通", en: "Common" },
    "남자": { ja: "男性", en: "Male" },
    "여자": { ja: "女性", en: "Female" },
    "프롬프트": { ja: "プロンプト", en: "Prompt" },
  };
  let lang = "ko";
  const T = () => I18N[lang];
  const SHOW = { OUTFIT: "Outfit", CHIBI: "Chibi", MANHWA: "Manhwa" }; // 화면에만 이렇게 보이기
  function w(word) {
    if (SHOW[word]) return SHOW[word];
    if (lang === "ko") return word;
    if (WORDS[word] && WORDS[word][lang]) return WORDS[word][lang];
    const m = String(word).match(/^캐릭터\s*(\d+)$/);
    if (m) return (lang === "ja" ? "キャラクター " : "Character ") + m[1];
    return word;
  }
  // 글마다 적은 번역 (title_ja, title_en, memo_ja, memo_en) — 없으면 한국어
  const tr = (p, field) => (lang !== "ko" && p[`${field}_${lang}`]) || p[field] || "";

  // =========================================================
  //  상태
  // =========================================================
  let DATA = [], byId = new Map(), GROUPS = DEFAULT_GROUPS, SITE = {};
  const state = { view: "all", q: "", sort: "new", sel: {}, page: 1 }; // sel: {groupLabel: tag}
  const PER_PAGE = 40;
  let lastKey = "";

  // ---------- bookmarks (보는 사람 브라우저에만 저장) ----------
  let marks = new Set();
  try { marks = new Set(JSON.parse(localStorage.getItem(BM_KEY) || "[]")); } catch (e) {}
  const saveMarks = () => { try { localStorage.setItem(BM_KEY, JSON.stringify([...marks])); } catch (e) {} };
  function toggleMark(id) {
    marks.has(id) ? marks.delete(id) : marks.add(id);
    saveMarks();
    toast(marks.has(id) ? T().added : T().removed);
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const placeholder = () => `<div class="ph"><span></span><span></span><span></span></div>`;
  const HEART = `<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`;
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    // 상세창이 열려 있으면 안내를 상세창 안으로 옮겨야 보여요 (창이 맨 위에 덮여서)
    const dlg = document.querySelector("dialog[open]");
    const home = dlg || document.body;
    if (t.parentNode !== home) home.appendChild(t);
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1000);
  }
  async function copy(text, msg) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (_) {}
      ta.remove();
    }
    toast(msg);
  }
  // 전체 복사는 원래 섹션 이름 그대로 (NAI에 붙여 넣을 때 헷갈리지 않게)
  const fullText = (p) => p.sections.map((s) => `[ ${s.name} ]\n${s.text}`).join("\n\n");
  const titleOf = (p) => tr(p, "title") || T().untitled;

  // ---------- list ----------
  const base = () => (state.view === "bookmark" ? DATA.filter((p) => marks.has(p.id)) : DATA);
  function groupOf(tag) {
    const g = GROUPS.find((g) => g.tags.includes(tag));
    return g ? g.label : "기타";
  }
  function matches(p, skipGroup) {
    for (const [g, t] of Object.entries(state.sel)) {
      if (g === skipGroup || !t) continue;
      if (!p.tags.includes(t)) return false;
    }
    const q = state.view === "search" ? state.q.trim().toLowerCase() : "";
    if (!q) return true;
    const hay = [
      p.title, p.title_ja, p.title_en, p.memo, p.memo_ja, p.memo_en,
      ...p.tags, ...p.tags.map((t) => w(t)),
      ...p.sections.map((s) => s.text),
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(q);
  }
  function list() {
    if (state.view === "search" && !state.q.trim()) return []; // 검색어를 넣기 전엔 비워 두기
    const out = base().filter((p) => matches(p));
    if (state.sort === "new") out.sort((a, b) => b._t - a._t || a._i - b._i);
    if (state.sort === "old") out.sort((a, b) => (a._t || Infinity) - (b._t || Infinity) || a._i - b._i);
    if (state.sort === "name") out.sort((a, b) => titleOf(a).localeCompare(titleOf(b), T().htmlLang, { numeric: true }));
    return out;
  }

  function renderFilters() {
    const groups = GROUPS.map((g) => ({ label: g.label, tags: [...g.tags] }));
    const known = new Set(groups.flatMap((g) => g.tags));
    const extra = [...new Set(DATA.flatMap((p) => p.tags))].filter((t) => !known.has(t));
    if (extra.length) groups.push({ label: "기타", tags: extra });

    const none = !Object.values(state.sel).some(Boolean);
    $("#filters").innerHTML = `<button class="opt opt-all ${none ? "on" : ""}" data-all>All</button>` + groups.map((g) => {
      const pool = base().filter((p) => matches(p, g.label));
      const opts = g.tags.map((t) => {
        const n = pool.filter((p) => p.tags.includes(t)).length;
        const on = state.sel[g.label] === t;
        if (!n && !on) return "";
        return `<button class="opt ${on ? "on" : ""}" data-g="${esc(g.label)}" data-t="${esc(t)}"><i></i>${esc(w(t))}<small>${n}</small></button>`;
      }).join("");
      return opts ? `<div class="fgroup"><span class="flabel">${esc(w(g.label))}</span><div class="fopts">${opts}</div></div>` : "";
    }).join("");
  }

  function render() {
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === state.view));
    $("#viewLabel").textContent = state.view === "bookmark" ? T().bookmarks : state.view === "search" ? T().searchTitle : T().all;
    $("#searchView").hidden = state.view !== "search";
    $("#searchClear").hidden = !state.q;
    renderFilters();
    const all = list();
    // 보기·검색·필터·정렬이 바뀌면 1쪽부터
    const key = JSON.stringify([state.view, state.q, state.sort, state.sel]);
    if (key !== lastKey) { state.page = 1; lastKey = key; }
    const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
    state.page = Math.min(Math.max(1, state.page), pages);
    const items = all.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);
    renderPager(pages);
    $("#countLine").innerHTML = T().count(all.length);
    const active = Object.values(state.sel).filter(Boolean).length;
    $("#resetBtn").hidden = !active;
    const nSel = Object.values(state.sel).filter(Boolean).length;
    $("#resetBtnM").hidden = !nSel; // 폰: 검색어는 "검색어 ✕"로 지우니, 필터 고른 경우에만
    $("#resetLabel").textContent = T().reset(active);
    $("#resetLabelM").textContent = T().resetShort(nSel);
    $("#grid").innerHTML = items.map((p) => `
      <article class="card" data-id="${esc(p.id)}">
        <div class="thumb">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="" loading="lazy"${Number.isFinite(p.thumbY) ? ` style="object-position:center ${p.thumbY}%"` : ""}>` : placeholder()}</div>
        <div class="card-foot">
          <div class="card-text">
            <div class="card-title">${esc(titleOf(p))}</div>
            <div class="card-tags">${p.tags.map((t) => `<span>${esc(w(t))}</span>`).join("")}</div>
          </div>
          <button class="heart ${marks.has(p.id) ? "on" : ""}" data-heart="${esc(p.id)}" aria-label="${esc(T().aBookmark)}">${HEART}</button>
        </div>
      </article>`).join("");
    const empty = $("#empty");
    empty.hidden = !!items.length;
    if (!items.length) {
      empty.textContent = state.view === "search" && !state.q.trim() ? T().searchHint
        : state.view === "bookmark" && !marks.size ? T().emptyBm : T().emptyNone;
    }
  }

  // ---------- 그림 저장 막기 · 개발자 도구 단축키 막기 ----------
  // 시도하면 GoatCounter에 "guard/종류"로 횟수만 남겨요 (누군지는 안 남음)
  const guardLast = {};
  function guardLog(kind) {
    const now = Date.now();
    if (now - (guardLast[kind] || 0) < 2000) return;
    guardLast[kind] = now;
    if (window.goatcounter && window.goatcounter.count) {
      try { window.goatcounter.count({ path: "guard/" + kind, title: "막음: " + kind, event: true }); } catch (e) {}
    }
  }
  const TEXT_OK = "input, textarea, pre, .sec, [contenteditable]";
  // 우클릭: 그림은 막고, 프롬프트 글씨·입력칸은 그대로 (복사 메뉴 쓸 수 있게)
  document.addEventListener("contextmenu", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t && t.closest(TEXT_OK) && !t.closest("img")) return;
    e.preventDefault();
    guardLog(t && t.closest("img, .thumb, .m-main, .m-thumbs") ? "image-menu" : "menu");
  }, { capture: true });
  // 그림 끌어다 저장하기 막기
  document.addEventListener("dragstart", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t && t.closest("img, a, .thumb")) { e.preventDefault(); guardLog("drag"); }
  }, { capture: true });
  // F12, Ctrl+Shift+I/J/C, Ctrl+U(소스 보기), Ctrl+S(페이지 저장)
  window.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const k = String(e.key || "").toUpperCase(), c = String(e.code || "").replace(/^Key/, "").toUpperCase();
    const key = c || k, mod = e.ctrlKey || e.metaKey;
    let kind = "";
    if (key === "F12" || k === "F12") kind = "f12";
    else if (mod && e.shiftKey && ["I", "J", "C"].includes(key)) kind = "tools";
    else if (e.metaKey && e.altKey && ["I", "J", "C", "U"].includes(key)) kind = "tools";
    else if (mod && !e.shiftKey && !e.altKey && key === "U") kind = "source";
    else if (mod && !e.shiftKey && !e.altKey && key === "S") kind = "save";
    if (!kind) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) guardLog(kind);
  }, { capture: true });

  // ---------- 쪽 넘기기 ----------
  function renderPager(pages) {
    const el = $("#pager");
    el.hidden = pages <= 1;
    if (pages <= 1) { el.innerHTML = ""; return; }
    const cur = state.page, nums = [];
    const add = (n) => { if (n >= 1 && n <= pages && !nums.includes(n)) nums.push(n); };
    add(1); for (let n = cur - 2; n <= cur + 2; n++) add(n); add(pages);
    nums.sort((a, b) => a - b);
    let html = `<button data-pg="${cur - 1}" ${cur === 1 ? "disabled" : ""} aria-label="prev">‹</button>`;
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) html += `<span class="gap">…</span>`;
      html += `<button data-pg="${n}" class="${n === cur ? "on" : ""}">${n}</button>`;
    });
    html += `<button data-pg="${cur + 1}" ${cur === pages ? "disabled" : ""} aria-label="next">›</button>`;
    el.innerHTML = html;
  }
  $("#pager").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pg]");
    if (!b || b.disabled) return;
    state.page = Number(b.dataset.pg);
    render();
    const top = document.querySelector(".result-bar").getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  });

  // ---------- modal ----------
  const modal = $("#modal");
  let openId = null;
  function showImage(p, i) {
    $("#mMain").innerHTML = p.images[i] ? `<img src="${esc(p.images[i])}" alt="${esc(titleOf(p))}">` : placeholder();
    document.querySelectorAll("#mThumbs button").forEach((b, j) => b.classList.toggle("on", i === j));
  }
  function syncBm() {
    const on = marks.has(openId), b = $("#bmBtn");
    b.textContent = on ? T().bookmarked : T().bookmark;
    b.classList.toggle("on", on);
  }
  function openModal(id) {
    const p = byId.get(id);
    if (!p) return;
    openId = id;
    $("#mTitle").textContent = titleOf(p);
    $("#mTags").innerHTML = p.tags.map((t) => `<span><i></i>${esc(w(groupOf(t)))} <b>${esc(w(t))}</b></span>`).join("");
    $("#mMeta").textContent = [p.date, p.setting ? `${T().setting} ${p.setting}` : ""].filter(Boolean).join("   ·   ");
    const memo = tr(p, "memo");
    $("#mMemo").hidden = !memo; $("#mMemo").textContent = memo;
    $("#mThumbs").innerHTML = p.images.length > 1
      ? p.images.map((src, i) => `<button data-img="${i}"><img src="${esc(src)}" alt=""></button>`).join("") : "";
    showImage(p, 0);
    $("#mSections").innerHTML = p.sections.map((s, i) => `
      <div class="sec">
        <div class="sec-head"><b>${esc(w(s.name))}</b><button class="btn-white sm" data-copy="${i}">${esc(T().copy)}</button></div>
        <pre>${esc(s.text)}</pre>
      </div>`).join("");
    syncBm();
    if (!modal.open) modal.showModal();
    modal.querySelector(".m-info").scrollTop = 0;
    history.replaceState(null, "", "#p/" + encodeURIComponent(id));
    // 어떤 프롬프트가 많이 열렸는지 집계 (GoatCounter를 켰을 때만)
    if (window.goatcounter && window.goatcounter.count) {
      try { window.goatcounter.count({ path: "prompt/" + id, title: p.title, event: true }); } catch (e) {}
    }
  }
  modal.addEventListener("close", () => {
    openId = null;
    history.replaceState(null, "", state.view === "bookmark" ? "#bookmark" : state.view === "search" ? "#search" : location.pathname + location.search);
    render();
  });

  // ---------- 언어 ----------
  function applyLang(next) {
    lang = I18N[next] ? next : "ko";
    document.documentElement.lang = T().htmlLang;
    $("#q").placeholder = T().search;
    $("#noticeTitle").textContent = T().noticeTitle;
    $("#noticeList").innerHTML = T().notice.map((s) => `<li>${esc(s)}</li>`).join("");
    $("#footNotice").textContent = T().noticeShort;
    $("#sort").options[0].text = T().sortNew;
    $("#sort").options[1].text = T().sortOld;
    $("#sort").options[2].text = T().sortName;
    $("#copyAll").textContent = T().copyAll;
    $("#linkBtn").textContent = T().copyLink;
    $("#closeBtn").setAttribute("aria-label", T().aClose);
    $("#themeBtn").setAttribute("aria-label", T().aTheme);
    $("#toTop").setAttribute("aria-label", T().aTop);
    $("#toBottom").setAttribute("aria-label", T().aBottom);
    $("#searchBtn").setAttribute("aria-label", T().search);
    $("#langCode").textContent = lang.toUpperCase();
    document.querySelectorAll("#langMenu button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
    render();
    if (openId) openModal(openId);
  }
  // 지구본 버튼 → 언어 메뉴
  function setMenu(open) {
    $("#langMenu").hidden = !open;
    $("#langBtn").setAttribute("aria-expanded", String(open));
  }
  $("#langBtn").addEventListener("click", (e) => { e.stopPropagation(); setMenu($("#langMenu").hidden); });
  $("#langMenu").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lang]");
    if (!b) return;
    try { localStorage.setItem(LANG_KEY, b.dataset.lang); } catch (err) {}
    applyLang(b.dataset.lang);
    setMenu(false);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#lang")) setMenu(false); });
  // 로고 옆 동그라미 → 이용 안내
  const setNotice = (open) => { $("#noticePop").hidden = !open; $("#noticeBtn").setAttribute("aria-expanded", open); };
  $("#noticeBtn").addEventListener("click", (e) => { e.stopPropagation(); setNotice($("#noticePop").hidden); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".brand-wrap")) setNotice(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setNotice(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
  function initialLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q && I18N[q]) return q;
    try { const s = localStorage.getItem(LANG_KEY); if (s && I18N[s]) return s; } catch (e) {}
    const nav = (navigator.language || "ko").toLowerCase();
    if (nav.startsWith("ja")) return "ja";
    if (nav.startsWith("ko")) return "ko";
    return "en";
  }

  // ---------- routing ----------
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h === "bookmark") { state.view = "bookmark"; render(); }
    else if (h === "search") {
      state.view = "search"; render();
      if (!modal.open) requestAnimationFrame(() => $("#q").focus());
    }
    else if (h.startsWith("p/")) { render(); openModal(h.slice(2)); }
    else { state.view = "all"; render(); }
  }

  // ---------- events ----------
  $("#q").addEventListener("input", (e) => { state.q = e.target.value; render(); });

  // ---------- 검색 화면 ----------
  $("#q").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#q").blur(); } });
  $("#searchClear").addEventListener("click", (e) => { e.preventDefault(); state.q = ""; $("#q").value = ""; render(); $("#q").focus(); });
  // PC: / 키로 검색 화면 열기
  document.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === "/" && !typing && !modal.open) { e.preventDefault(); goSearch(); }
  });
  function goSearch() {
    history.replaceState(null, "", "#search");
    route();
  }
  $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  $("#filters").addEventListener("click", (e) => {
    if (e.target.closest("[data-all]")) { state.sel = {}; render(); return; }
    const b = e.target.closest("[data-t]");
    if (!b) return;
    const g = b.dataset.g, t = b.dataset.t;
    state.sel[g] = state.sel[g] === t ? "" : t;
    render();
  });
  const resetAll = () => { state.sel = {}; state.q = ""; $("#q").value = ""; render(); };
  $("#resetBtn").addEventListener("click", resetAll);
  $("#resetBtnM").addEventListener("click", resetAll);
  $("#grid").addEventListener("click", (e) => {
    const h = e.target.closest("[data-heart]");
    if (h) { e.stopPropagation(); toggleMark(h.dataset.heart); render(); return; }
    const c = e.target.closest(".card");
    if (c) openModal(c.dataset.id);
  });
  document.querySelectorAll("#nav a").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    if (modal.open) modal.close();
    const href = a.getAttribute("href");
    history.replaceState(null, "", href === "#" ? location.pathname + location.search : href);
    route();
  }));
  // 로고 → 처음 화면으로 새로고침
  $("#brand").addEventListener("click", (e) => {
    e.preventDefault();
    location.href = location.pathname;
  });
  // 맨 위로 버튼
  // 맨 위로 / 맨 아래로 버튼
  const toTop = $("#toTop"), toBottom = $("#toBottom");
  const syncTop = () => {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    toTop.hidden = window.scrollY < 500;
    toBottom.hidden = end < 800 || end - window.scrollY < 500;
  };
  window.addEventListener("scroll", syncTop, { passive: true });
  window.addEventListener("resize", syncTop);
  new ResizeObserver(syncTop).observe(document.body);
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  toBottom.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
  syncTop();
  $("#mThumbs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-img]");
    if (b) showImage(byId.get(openId), +b.dataset.img);
  });
  $("#mSections").addEventListener("click", (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const s = byId.get(openId).sections[+b.dataset.copy];
    copy(s.text, T().copied(w(s.name)));
  });
  $("#copyAll").addEventListener("click", () => copy(fullText(byId.get(openId)), T().copiedAll));
  $("#bmBtn").addEventListener("click", () => { toggleMark(openId); syncBm(); });
  $("#linkBtn").addEventListener("click", () => copy(location.href, T().copiedLink));
  $("#closeBtn").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.close(); });
  window.addEventListener("hashchange", route);
  // 다크 / 라이트 토글 (보는 사람 브라우저에 기억)
  $("#themeBtn").addEventListener("click", () => {
    const next = document.body.dataset.theme === "dark" ? "light" : "dark";
    document.body.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  });

  // ---------- load ----------
  lang = initialLang();
  fetch("data.json?v=" + Date.now(), { cache: "no-store" })
    .then((r) => r.json())
    .then((json) => {
      SITE = json.site || {};
      GROUPS = DEFAULT_GROUPS.map((d) => {
        const g = (SITE.groups || []).find((x) => x.label === d.label);
        return g ? { ...d, tags: [...new Set([...g.tags, ...d.tags])] } : d;
      }).concat((SITE.groups || []).filter((g) => !DEFAULT_GROUPS.some((d) => d.label === g.label)));
      // 비공개(hidden) 글은 사이트에 안 보여요
      DATA = (json.prompts || []).filter((p) => !p.hidden).map((p, i) => ({
        ...p,
        id: String(p.id ?? i),
        title: p.title || "",
        tags: p.tags || [],
        images: p.images || [],
        sections: (p.sections || []).filter((s) => s.text),
        _i: i,
        _t: p.date ? Date.parse(p.date) || 0 : 0,
      }));
      byId = new Map(DATA.map((p) => [p.id, p]));

      let saved = null;
      try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
      const theme = new URLSearchParams(location.search).get("theme") || saved || SITE.theme || "light";
      document.body.dataset.theme = theme === "dark" ? "dark" : "light";
      if (SITE.title) { $("#siteTitle").textContent = SITE.title; $("#footTitle").textContent = SITE.title; document.title = SITE.title + " · Prompt Archive"; }
      if (SITE.x) { $("#xLink").href = "https://x.com/" + SITE.x; $("#xLink").textContent = "@" + SITE.x; }
      // 방문자 집계 — data.json 의 site.goatcounter 에 코드가 있을 때만 켜짐
      if (SITE.goatcounter) {
        const gc = document.createElement("script");
        gc.async = true;
        gc.src = "https://gc.zgo.at/count.js";
        gc.dataset.goatcounter = `https://${SITE.goatcounter}.goatcounter.com/count`;
        document.body.appendChild(gc);
      }
      applyLang(lang);
      route();
    })
    .catch(() => {
      $("#empty").hidden = false;
      $("#empty").textContent = T().loadFail;
    });
})();
