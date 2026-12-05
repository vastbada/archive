// =========================================================
//  노션 가져오기
//  노션 "내보내기 → Markdown & CSV (하위 페이지 포함)" zip 을 읽어서
//  제목·태그·프롬·UC·그림을 짝지은 뒤, 깃허브에 커밋 한 번으로 올려요.
// =========================================================
(() => {
  const $ = (s) => document.querySelector(s);
  const A = () => window.ArchiveAdmin;

  // 노션 태그 → 아카이브 태그
  const TAG_MAP = { "1인": "1", "2인": "2", "세로": "세로", "가로": "가로", "v5": "v5", "v4.5": "v4.5", "픽스": "픽스" };
  // 데이터베이스 이름 → 덧붙일 분류 태그
  const DB_TAG = { "치비": "CHIBI", "만화": "MANHWA" };
  const IMG_RE = /\.(png|jpe?g|webp|gif|avif)$/i;
  const ID_RE = /\s+[0-9a-f]{32}$/i;           // 노션이 이름 뒤에 붙이는 id
  const ID_FIND = /([0-9a-f]{32})/i;

  let entries = [];   // 가져올 항목들
  let busy = false;

  // ---------- 작은 도구 ----------
  const strip = (name) => name.replace(/\.(md|csv)$/i, "").replace(/_all$/i, "").replace(ID_RE, "").trim();
  const base = (p) => p.split("/").pop();
  const dir = (p) => p.split("/").slice(0, -1).join("/");
  const norm = (p) => {
    const out = [];
    for (const part of p.split("/")) {
      if (part === "..") out.pop(); else if (part && part !== ".") out.push(part);
    }
    return out.join("/");
  };
  const safeDecode = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  // 파일 이름 비교용: 노션이 빼는 글자 제거, 공백 정리
  const loose = (s) => String(s).normalize("NFC").replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const sameName = (fileBase, title) => {
    const a = loose(fileBase), b = loose(title);
    if (!a || !b) return false;
    return a === b || (a.length >= 20 && b.startsWith(a)); // 긴 이름은 잘릴 수 있어요
  };
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0).toString(36); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => A().esc(s);

  // CSV (따옴표 안 줄바꿈·쉼표 처리)
  function parseCSV(text) {
    text = text.replace(/^﻿/, "");
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.trim());
    return rows.filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
  }

  // 프롬 글 → 섹션 (공통 / 남자 / 여자 같은 짧은 제목 줄 기준)
  function toSections(prom, uc) {
    const out = [];
    const text = String(prom || "").replace(/\r/g, "").trim();
    if (text) {
      const lines = text.split("\n");
      let cur = null;
      // 제목 줄: 한글·일본어가 들어간 짧은 줄이거나 ':' 로 끝나는 짧은 줄 (영어 프롬프트 줄은 제외)
      const CJK = /[\u3131-\u318E\uAC00-\uD7A3\u3040-\u30FF\u4E00-\u9FFF]/;
      const isHead = (l) => {
        const raw = l.trim();
        const t = raw.replace(/[:：]\s*$/, "");
        if (!t || t.length > 12 || /[,{}\[\]()]|::/.test(t)) return false;
        return CJK.test(t) || /[:：]\s*$/.test(raw);
      };
      for (const raw of lines) {
        const l = raw.trim();
        const m = l.match(/^([^,:{}\[\]()]{1,12})[:：]\s*(.+)$/); // "공용: 2people, ..." 한 줄 형태
        if (m && !/::/.test(m[1]) && CJK.test(m[1])) {
          cur = { name: m[1].trim(), lines: [m[2]] }; out.push(cur); continue;
        }
        if (isHead(l)) { cur = { name: l.replace(/[:：]\s*$/, ""), lines: [] }; out.push(cur); continue; }
        if (!cur) { cur = { name: "베이스", lines: [] }; out.push(cur); }
        cur.lines.push(raw);
      }
    }
    const secs = out.map((s) => ({ name: s.name, text: s.lines.join("\n").trim() })).filter((s) => s.text);
    const neg = String(uc || "").replace(/\r/g, "").trim();
    if (neg) secs.push({ name: "네거티브", text: neg });
    return secs;
  }

  // zip 안의 zip 까지 모두 펼치기
  async function readZipDeep(file, files = new Map(), prefix = "") {
    const zip = await JSZip.loadAsync(file);
    for (const [path, f] of Object.entries(zip.files)) {
      if (f.dir) continue;
      const full = prefix + path.normalize("NFC");
      if (/\.zip$/i.test(path)) await readZipDeep(await f.async("blob"), files, full.replace(/\.zip$/i, "") + "/");
      else files.set(full, f);
    }
    return files;
  }

  // ---------- 내보내기 분석 ----------
  function parseMdProps(text) {
    const lines = text.replace(/\r/g, "").split("\n");
    const props = { title: (lines.find((l) => l.startsWith("# ")) || "").slice(2).trim() };
    let key = null;
    for (const l of lines) {
      if (l.startsWith("# ")) continue;
      const m = l.match(/^(이름|태그|프롬|UC):\s?(.*)$/);
      if (m) { key = m[1]; props[key] = m[2]; continue; }
      if (key && l && !l.startsWith("!") && !l.startsWith("<")) props[key] += "\n" + l; else key = l ? null : key;
    }
    return props;
  }

  async function makeEntry({ dbName, title, row, md, files, imgSet, mdText, nth = 1 }) {
    // 그림: md 안의 링크 순서대로
    const images = [];
    if (md) {
      const text = mdText || await files.get(md).async("string");
      const links = [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g), ...text.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
      for (const link of links) {
        if (/^https?:/i.test(link)) continue;
        const p = norm(dir(md) + "/" + safeDecode(link.split(/[?#]/)[0]).normalize("NFC"));
        if (imgSet.has(p) && !images.includes(p)) images.push(p);
      }
      // 링크로 못 찾으면: 페이지 이름 폴더 안, 또는 페이지가 자기 폴더 안에 있는 형식이면 그 폴더 안
      if (!images.length) {
        const own = base(md).replace(/\.md$/i, "");
        const folders = [dir(md) + "/" + own + "/", dir(md) + "/" + strip(own) + "/"];
        if (sameName(strip(base(dir(md))), strip(own))) folders.push(dir(md) + "/");
        const found = [...imgSet].filter((p) => folders.some((f) => p.startsWith(f) && (f !== dir(md) + "/" || dir(p) === dir(md))));
        found.sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
        images.push(...found);
      }
    }
    const nTags = String(row["태그"] ?? row["Tags"] ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    const tags = [];
    for (const t of nTags) { const m = TAG_MAP[t]; if (m && !tags.includes(m)) tags.push(m); }
    const extra = DB_TAG[dbName] || (/치비|chibi/i.test(dbName) ? "CHIBI" : /만화|manhwa|comic/i.test(dbName) ? "MANHWA" : null);
    if (extra && !tags.includes(extra)) tags.push(extra);
    const idm = md && base(md).match(ID_FIND);
    return {
      db: dbName, title, tags, images,
      sections: toSections(row["프롬"], row["UC"]),
      notionId: idm ? idm[1].toLowerCase() : null,
      stableKey: `${dbName}|${title}|${nth}`,
      nth,
      pick: true,
    };
  }

  // ---------- 화면 ----------
  function open() {
    $("#editor").hidden = true;
    $("#importer").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function close() {
    if (busy) return;
    $("#importer").hidden = true;
    $("#editor").hidden = false;
  }

  function renderPreview() {
    const prompts = A().db.prompts || [];
    const byIdMap = new Map(prompts.map((p) => [p.id, p]));
    const titleCount = new Map();
    const byDb = new Map();
    // id: 노션 id 전체로 만들기 (앞 12자리만 쓰면 비슷한 때 만든 페이지끼리 겹쳐요)
    const usedIds = new Set(); // 이번 묶음 안에서 쓴 id
    const taken = (id, e) => usedIds.has(id) || (byIdMap.has(id) && byIdMap.get(id).title !== e.title);
    for (const e of entries) {
      const baseId = "n-" + (e.notionId ? hash(e.notionId) + e.notionId.slice(-4) : hash(e.stableKey));
      let id = baseId;
      for (let k = 2; taken(id, e); k++) id = baseId + "-" + k;
      usedIds.add(id);
      e.id = id;
      // 이미 올린 글 찾기: id 로, 없으면 같은 데이터베이스·같은 제목(같은 순번)으로
      let ex = byIdMap.get(e.id);
      if (!ex) {
        const k = e.db + "|" + e.title;
        const n = (titleCount.get(k) || 0) + 1; titleCount.set(k, n);
        ex = prompts.filter((p) => (p.from === "notion:" + e.db || !p.from) && p.title === e.title)[n - 1];
      }
      e.target = ex ? ex.id : null;
      e.mode = !ex ? "new" : (!(ex.images || []).length && e.images.length ? "fill" : "skip");
      if (e.mode === "skip") e.pick = false;
      if (!byDb.has(e.db)) byDb.set(e.db, []);
      byDb.get(e.db).push(e);
    }
    const st = zipStats;
    const nNew = entries.filter((e) => e.mode === "new").length;
    const nFill = entries.filter((e) => e.mode === "fill").length;
    const nSkip = entries.filter((e) => e.mode === "skip").length;
    const noImg = entries.filter((e) => !e.images.length).length;
    $("#impSummary").innerHTML = `
      <b>${entries.length}개</b> 찾았어요 · 짝지은 그림 ${entries.reduce((n, e) => n + e.images.length, 0)}장
      ${nFill ? ` · <b>그림만 추가 ${nFill}개</b>` : ""}
      ${nSkip ? ` · 이미 올림 ${nSkip}개 (건너뜀)` : ""}
      ${noImg ? ` · <span class="warn">그림 못 찾은 글 ${noImg}개</span>` : ""}
      <br><small class="hint">zip 안: 페이지 ${st.md}개 · 표(csv) ${st.csv}개 · 그림 파일 ${st.img}장${st.img === 0 ? ` — <span class="warn">그림 파일이 아예 없어요. 노션 내보내기에서 '파일과 이미지 포함'을 켜고 다시 받아 주세요.</span>` : ""}</small>`;
    const sample = zipSample ? `
      <details class="imp-db imp-debug">
        <summary>zip 구조 보기 <small>사진을 못 찾을 때 이 부분을 펼쳐서 스크린샷 보내 주세요</small></summary>
        <pre>${esc([
          "[표] " + zipSample.csv.join("\n[표] "),
          "[페이지] " + zipSample.md.join("\n[페이지] "),
          "[그림] " + zipSample.img.join("\n[그림] "),
          zipSample.miss.length ? "[못 찾음] " + zipSample.miss.join("\n[못 찾음] ") : "",
        ].join("\n"))}</pre>
      </details>` : "";
    $("#impList").innerHTML = sample + [...byDb].map(([name, list]) => `
      <details class="imp-db" open>
        <summary><label><input type="checkbox" data-db="${esc(name)}" ${list.some((e) => e.pick) ? "checked" : ""}> ${esc(name)}</label> <small>${list.length}개</small></summary>
        <ul>${list.map((e) => `
          <li class="${e.mode === "skip" ? "dup" : ""}">
            <input type="checkbox" data-i="${entries.indexOf(e)}" ${e.pick ? "checked" : ""} ${e.mode === "skip" ? "disabled" : ""}>
            <span class="t">${esc(e.title)}${e.mode === "fill" ? ` <em class="fill">그림 추가</em>` : ""}</span>
            <span class="g">${esc(e.tags.join(" · "))}</span>
            <span class="g">${e.images.length ? `그림 ${e.images.length}` : `<span class="warn">그림 없음</span>`}</span>
            <span class="g">${e.sections.map((s) => esc(s.name)).join(" / ") || `<span class="warn">프롬 없음</span>`}</span>
          </li>`).join("")}</ul>
      </details>`).join("");
    updateCount();
  }
  function picked() { return entries.filter((e) => e.pick && e.mode !== "skip"); }
  let zipStats = { md: 0, csv: 0, img: 0 };
  let zipSample = null;
  function updateCount() {
    const n = picked().length;
    $("#impGo").textContent = n ? `${n}개 올리기` : "올릴 항목을 골라 주세요";
    $("#impGo").disabled = !n || busy;
  }

  // ---------- 업로드: 커밋 한 번 ----------
  async function gh(path, opts) {
    // 깃허브가 "너무 빠르다"고 하면 기다렸다가 다시
    for (let i = 0; i < 6; i++) {
      try { return await A().gh(path, opts); }
      catch (e) {
        if ((e.status === 403 || e.status === 429) && /rate limit|abuse|secondary/i.test(e.message)) {
          log(`깃허브가 잠깐 쉬어 가래요. 60초 기다렸다가 이어서 할게요…`);
          await wait(60000); continue;
        }
        if (e.status >= 500 && i < 3) { await wait(3000); continue; }
        throw e;
      }
    }
    throw new Error("깃허브가 계속 요청을 받아 주지 않아요. 잠시 뒤 다시 시도해 주세요.");
  }
  function log(msg) { $("#impLog").textContent = msg; }
  function progress(done, all) {
    $("#impBar").style.width = all ? `${Math.round((done / all) * 100)}%` : "0";
  }

  async function upload() {
    const list = picked();
    if (!list.length || busy) return;
    busy = true; updateCount();
    $("#impClose").disabled = true;
    $("#impProgress").hidden = false;
    const keep = $("#impKeep").checked;
    const branch = A().cfg.branch;
    try {
      const totalImgs = list.reduce((n, e) => n + e.images.length, 0);
      let done = 0;
      const treeItems = [];
      const newEntries = [];
      // 1) 그림 → blob
      for (const e of list) {
        const paths = [];
        for (let k = 0; k < e.images.length; k++) {
          log(`그림 올리는 중 ${done + 1} / ${totalImgs} — ${e.title}`);
          const f = e._files.get(e.images[k]);
          const blob = await f.async("blob");
          const file = new File([blob], base(e.images[k]), { type: blob.type || "image/png" });
          if (k === 0 && !e.tags.includes("세로") && !e.tags.includes("가로")) {
            try {
              const bmp = await createImageBitmap(blob);
              if (bmp.height > bmp.width * 1.05) e.tags.unshift("세로");
              else if (bmp.width > bmp.height * 1.05) e.tags.unshift("가로");
            } catch (err) {}
          }
          let prepped;
          try { prepped = await A().prepImage(file, keep); }
          catch (err) { log(`그림 하나를 읽지 못해 건너뛰어요: ${e.title}`); done++; progress(done, totalImgs); continue; }
          // 파일 이름이 절대 겹치지 않게: 글 id + 시간 + 순번
          const path = `images/${e.mode === "fill" ? e.target : e.id}-${Date.now().toString(36)}${k + 1}.${prepped.ext}`;
          const b = await gh("git/blobs", { method: "POST", body: JSON.stringify({ content: prepped.b64, encoding: "base64" }) });
          treeItems.push({ path, mode: "100644", type: "blob", sha: b.sha });
          paths.push(path);
          done++; progress(done, totalImgs);
          await wait(700); // 깃허브 속도 제한 피하기
        }
        if (e.mode === "fill") {
          newEntries.push({ fill: true, target: e.target, images: paths, tags: [...e.tags] });
          continue;
        }
        newEntries.push({
          id: e.id, title: e.title, tags: [...e.tags], date: "", images: paths,
          memo: "", setting: "", sections: e.sections, from: "notion:" + e.db,
        });
      }

      // 2) data.json 합치기 + 커밋 (그사이 바뀌었으면 다시)
      for (let attempt = 0; attempt < 3; attempt++) {
        log("목록 합치는 중…");
        await A().loadDb();
        const db = JSON.parse(JSON.stringify(A().db));
        const have = new Set(db.prompts.map((p) => p.id));
        // 이미 올린 글에 그림만 붙이기
        let filled = 0;
        for (const f of newEntries.filter((p) => p.fill)) {
          const t = db.prompts.find((p) => p.id === f.target);
          if (!t || (t.images || []).length || !f.images.length) continue;
          t.images = f.images;
          for (const tag of ["세로", "가로"]) if (f.tags.includes(tag) && !t.tags.includes("세로") && !t.tags.includes("가로")) t.tags.unshift(tag);
          filled++;
        }
        // 노션 순서(최근 데이터베이스가 위)로 기존 글 뒤에 붙이기
        const add = newEntries.filter((p) => !p.fill && !have.has(p.id));
        db.prompts = db.prompts.concat(sortForSite(add));
        db.site = db.site || {};
        db.site.groups = A().mergeGroups(db.site.groups);
        const dataBlob = await gh("git/blobs", { method: "POST", body: JSON.stringify({ content: A().textToB64(JSON.stringify(db, null, 1) + "\n"), encoding: "base64" }) });

        const ref = await gh(`git/ref/heads/${encodeURIComponent(branch)}?_=${Date.now()}`);
        const head = ref.object.sha;
        const headCommit = await gh(`git/commits/${head}`);
        const tree = await gh("git/trees", { method: "POST", body: JSON.stringify({
          base_tree: headCommit.tree.sha,
          tree: [...treeItems, { path: "data.json", mode: "100644", type: "blob", sha: dataBlob.sha }],
        }) });
        const commit = await gh("git/commits", { method: "POST", body: JSON.stringify({
          message: `노션에서 가져오기: 새 글 ${add.length}개, 그림 추가 ${filled}개`, tree: tree.sha, parents: [head],
        }) });
        try {
          await gh(`git/refs/heads/${encodeURIComponent(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
          log(`완료! 새 글 ${add.length}개${filled ? `, 그림 추가 ${filled}개` : ""}를 올렸어요. 사이트에는 1~2분 뒤 보여요.`);
          A().toast(`노션에서 가져오기 완료 (새 글 ${add.length} · 그림 추가 ${filled})`);
          break;
        } catch (err) {
          if ((err.status === 422 || err.status === 409) && attempt < 2) { await wait(2000); continue; }
          throw err;
        }
      }
      progress(1, 1);
      await A().afterImport();
      $("#importer").hidden = false; $("#editor").hidden = true;
      renderPreview();
    } catch (err) {
      log(`멈췄어요: ${err.message}. 다시 '올리기'를 누르면 처음부터 이어서 해요 (이미 올라간 글은 건너뛰어요).`);
      A().toast("가져오기 실패: " + err.message, true);
    } finally {
      busy = false; $("#impClose").disabled = false; updateCount();
    }
  }

  // 사이트 '최신순'이 노션 번호 순서와 비슷하게: 251-300 → … → 01-50 → 2인실·치비·만화
  function sortForSite(list) {
    const rank = (db) => {
      const m = db.match(/^(\d+)\s*-\s*(\d+)/);
      return m ? -parseInt(m[2], 10) : 1000;
    };
    return list.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.from.slice(7)) - rank(b.p.from.slice(7)) || a.i - b.i).map((x) => x.p);
  }

  // ---------- 이벤트 ----------
  function wire() {
    $("#importBtn").addEventListener("click", open);
    $("#impClose").addEventListener("click", close);
    $("#impFiles").addEventListener("change", async (ev) => {
      const fl = [...ev.target.files];
      if (!fl.length) return;
      if (!window.JSZip) { A().toast("zip 읽기 도구를 불러오지 못했어요. 새로고침해 주세요", true); return; }
      $("#impSummary").textContent = "zip 읽는 중… (용량이 크면 잠깐 걸려요)";
      $("#impList").innerHTML = "";
      try {
        const filesMap = new Map();
        for (const f of fl) await readZipDeep(f, filesMap);
        const keys = [...filesMap.keys()];
        zipStats = { md: keys.filter((p) => /\.md$/i.test(p)).length, csv: keys.filter((p) => /\.csv$/i.test(p)).length, img: keys.filter((p) => IMG_RE.test(p)).length };
        const found = await analyzeFromMap(filesMap);
        found.forEach((e) => (e._files = filesMap));
        entries = found;
        if (!entries.length) {
          $("#impSummary").innerHTML = `<span class="warn">가져올 글을 못 찾았어요.</span> 노션에서 <b>Markdown & CSV</b>, <b>하위 페이지 포함</b>으로 내보낸 zip 이 맞는지 확인해 주세요.`;
          return;
        }
        renderPreview();
      } catch (err) {
        $("#impSummary").innerHTML = `<span class="warn">zip 을 읽지 못했어요: ${esc(err.message)}</span>`;
      } finally { ev.target.value = ""; }
    });
    $("#impList").addEventListener("change", (ev) => {
      const t = ev.target;
      if (t.dataset.i != null) entries[+t.dataset.i].pick = t.checked;
      if (t.dataset.db != null) {
        entries.filter((e) => e.db === t.dataset.db).forEach((e) => (e.pick = t.checked));
        renderPreview(); return;
      }
      updateCount();
    });
    $("#impGo").addEventListener("click", upload);
    window.addEventListener("beforeunload", (e) => { if (busy) { e.preventDefault(); e.returnValue = ""; } });
  }

  // 펼친 zip 내용에서 글 찾기
  function analyzeFromMap(files) { return analyzeInner(files, [...files.keys()]); }
  async function analyzeInner(files, paths) {
    const mdPaths = paths.filter((p) => /\.md$/i.test(p));
    const csvPaths = paths.filter((p) => /\.csv$/i.test(p));
    const imgSet = new Set(paths.filter((p) => IMG_RE.test(p)));
    // 표 파일: 같은 데이터베이스의 "이름 id.csv" 와 "이름 id_all.csv" 중 _all 우선
    // (이름이 같은 데이터베이스끼리 섞이지 않게 노션 id 까지 포함해서 구분)
    const csvByDb = new Map();
    for (const p of csvPaths) {
      const key = p.replace(/_all\.csv$/i, ".csv");
      if (!csvByDb.has(key) || /_all\.csv$/i.test(p)) csvByDb.set(key, p);
    }
    // 폴더 구조와 상관없이: 모든 페이지를 제목으로 색인
    const mdByName = new Map();
    for (const p of mdPaths) {
      const k = loose(strip(base(p)));
      if (!mdByName.has(k)) mdByName.set(k, []);
      mdByName.get(k).push(p);
    }
    const mdText = new Map();
    const textOf = async (p) => { if (!mdText.has(p)) mdText.set(p, (await files.get(p).async("string")).normalize("NFC")); return mdText.get(p); };
    const squash = (t) => String(t || "").normalize("NFC").replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, "");

    // 데이터베이스 진짜 이름: 상위 페이지의 링크 글자 ([2인실](Untitled%20abc.csv) 같은 것)
    const linkName = new Map();
    for (const p of mdPaths) {
      const t = await textOf(p);
      if (!/\.csv/i.test(t)) continue;
      for (const m of t.matchAll(/\[([^\]]+)\]\(([^)]+?\.csv)\)/gi)) {
        const label = m[1].replace(/^\//, "").trim();
        if (label) linkName.set(base(safeDecode(m[2])).normalize("NFC").replace(/_all\.csv$/i, ".csv"), label);
      }
    }
    const out = [], usedMd = new Set();
    for (const [key, csvPath] of csvByDb) {
      const dbName = linkName.get(base(key)) || strip(base(csvPath));
      const rows = parseCSV(await files.get(csvPath).async("string"));
      if (!rows.length) continue;
      const titleKey = ["이름", "Name", "제목", "Title"].find((k) => k in rows[0]) || Object.keys(rows[0])[0];
      const seen = new Map();
      for (const row of rows) {
        const title = String(row[titleKey] ?? "").trim().normalize("NFC");
        if (!title) continue;
        // 1) 같은 제목 페이지들  2) 이름이 잘린 경우
        let cands = (mdByName.get(loose(title)) || []).filter((p) => !usedMd.has(p));
        if (!cands.length) {
          for (const [k, list] of mdByName) if (k.length >= 20 && loose(title).startsWith(k)) cands.push(...list.filter((p) => !usedMd.has(p)));
        }
        let md = null;
        if (cands.length === 1) md = cands[0];
        else if (cands.length > 1) {
          // 같은 데이터베이스 폴더 쪽을 먼저, 그다음 프롬 내용이 같은 페이지
          const inDb = cands.filter((p) => p.split("/").some((seg) => strip(seg) === dbName));
          const pool = inDb.length ? inDb : cands;
          const want = squash(row["프롬"]).slice(0, 40);
          if (want) for (const p of pool) { if (squash(await textOf(p)).includes(want)) { md = p; break; } }
          if (!md) md = pool[0];
        }
        if (md) usedMd.add(md);
        const nth = (seen.get(title) || 0) + 1; seen.set(title, nth);
        out.push(await makeEntry({ dbName, title, row, md, files, imgSet, nth, mdText: md ? await textOf(md) : undefined }));
      }
    }
    if (!out.length) {
      for (const md of mdPaths) {
        const text = await textOf(md);
        const props = parseMdProps(text);
        if (!props["프롬"] && !props["태그"]) continue;
        out.push(await makeEntry({ dbName: strip(base(dir(md))), title: props.title || strip(base(md)), row: props, md, files, imgSet, mdText: text }));
      }
    }
    // 문제 찾기용: zip 구조 예시
    zipSample = {
      csv: csvPaths.slice(0, 20),
      md: mdPaths.slice(0, 6),
      img: [...imgSet].slice(0, 6),
      miss: out.filter((e) => !e.images.length).slice(0, 5).map((e) => `${e.db} / ${e.title}`),
    };
    return out;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
})();
