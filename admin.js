(() => {
  const $ = (s) => document.querySelector(s);
  const CFG_KEY = "promptArchive.admin";
  const DEFAULT_GROUPS = [
    { label: "방향", tags: ["세로", "가로"] },
    { label: "버전", tags: ["v5", "v4.5", "픽스"], multi: true },
    { label: "인원", tags: ["1", "2"] },
    { label: "분류", tags: ["OUTFIT", "CHIBI", "MANHWA"], multi: true },
  ];

  let cfg = {};
  let db = null, dbSha = null;     // data.json 내용과 sha
  let cur = null;                  // 편집 중인 항목
  let busy = false;
  let selecting = false;            // 여러 개 선택 중인지
  const selected = new Set();       // 고른 글 id
  let shown = [];                   // 지금 목록에 보이는 글 id

  // ---------- 작은 도구들 ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let tt;
  function toast(msg, err) {
    const t = $("#toast");
    t.textContent = msg; t.className = "toast show" + (err ? " err" : "");
    clearTimeout(tt); tt = setTimeout(() => (t.className = "toast"), err ? 5000 : 2200);
  }
  function bytesToB64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const textToB64 = (t) => bytesToB64(new TextEncoder().encode(t));
  const b64ToText = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const rawUrl = (path) => `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const groups = () => mergeGroups(db && db.site && db.site.groups);
  function mergeGroups(saved) {
    if (!saved || !saved.length) return DEFAULT_GROUPS;
    const out = saved.map((g) => ({ ...g, tags: [...g.tags] }));
    for (const d of DEFAULT_GROUPS) {
      const g = out.find((x) => x.label === d.label);
      if (!g) { out.push({ ...d, tags: [...d.tags] }); continue; }
      for (const t of d.tags) if (!g.tags.includes(t)) g.tags.push(t);
      if (d.multi) g.multi = true;
    }
    return out;
  }

  // ---------- GitHub API ----------
  async function gh(path, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/${path}`, {
      cache: "no-store",
      ...opts,
      headers: {
        Authorization: "Bearer " + cfg.token,
        Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (!res.ok) {
      let m = res.status + "";
      try { m += " " + (await res.json()).message; } catch (e) {}
      const err = new Error(m); err.status = res.status; throw err;
    }
    return opts.raw ? res.text() : res.json();
  }
  const contentsPath = (p) => `contents/${p.split("/").map(encodeURIComponent).join("/")}`;

  async function loadDb() {
    const q = `?ref=${encodeURIComponent(cfg.branch)}&_=${Date.now()}`;
    const meta = await gh(`${contentsPath("data.json")}${q}`);
    dbSha = meta.sha;
    const text = meta.content && meta.encoding === "base64"
      ? b64ToText(meta.content)
      : await gh(`${contentsPath("data.json")}${q}`, { raw: true });
    db = JSON.parse(text);
    db.site = db.site || {};
    db.prompts = db.prompts || [];
  }
  async function putFile(path, b64, message, sha) {
    return gh(contentsPath(path), {
      method: "PUT",
      body: JSON.stringify({ message, content: b64, branch: cfg.branch, ...(sha ? { sha } : {}) }),
    });
  }
  async function deleteFile(path, message) {
    try {
      const meta = await gh(`${contentsPath(path)}?ref=${encodeURIComponent(cfg.branch)}&_=${Date.now()}`);
      await gh(contentsPath(path), { method: "DELETE", body: JSON.stringify({ message, sha: meta.sha, branch: cfg.branch }) });
    } catch (e) { /* 이미 없으면 무시 */ }
  }
  // data.json 저장 — 다른 곳에서 먼저 바뀌었으면 다시 받아서 한 번 더 시도
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // 방금 저장한 내용을 몇 분간 기억 — 저장 직후 페이지를 다시 열면 깃허브가 잠깐 옛 버전을 줄 때가 있어서
  const SNAP_KEY = "promptArchive.lastSave";
  function rememberSave() {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify({ repo: `${cfg.owner}/${cfg.repo}`, sha: dbSha, at: Date.now(), db })); } catch (e) {}
  }
  function useRecentSave() {
    try {
      const snap = JSON.parse(localStorage.getItem(SNAP_KEY) || "null");
      if (snap && snap.repo === `${cfg.owner}/${cfg.repo}` && Date.now() - snap.at < 5 * 60e3 && snap.sha !== dbSha) {
        db = snap.db; dbSha = snap.sha; // 다른 기기에서 그사이 바뀌었으면 저장할 때 자동으로 다시 받아 와요
      }
    } catch (e) {}
  }
  async function saveDb(mutate, message) {
    const MAX = 4;
    for (let attempt = 0; attempt < MAX; attempt++) {
      // 첫 시도는 지금 들고 있는 최신본(방금 저장한 결과)으로, 실패하면 깃허브에서 다시 받아서
      if (attempt > 0 || !db || !dbSha) {
        if (attempt > 0) await wait(1000 * attempt);
        await loadDb();
      }
      const next = JSON.parse(JSON.stringify(db));
      mutate(next);
      try {
        const r = await putFile("data.json", textToB64(JSON.stringify(next, null, 1) + "\n"), message, dbSha);
        db = next;
        dbSha = r.content.sha;
        rememberSave();
        return;
      } catch (e) {
        const conflict = e.status === 409 || e.status === 422;
        if (conflict && attempt < MAX - 1) continue;
        try { await loadDb(); } catch (_) {}
        throw e;
      }
    }
  }

  // ---------- 이미지 ----------
  async function prepImage(file, keepOriginal) {
    if (keepOriginal) {
      const ext = (file.name.split(".").pop() || "png").toLowerCase();
      return { b64: bytesToB64(new Uint8Array(await file.arrayBuffer())), ext };
    }
    const bmp = await createImageBitmap(file);
    const max = 1600, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    let blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.9));
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") { blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)); ext = "jpg"; }
    return { b64: bytesToB64(new Uint8Array(await blob.arrayBuffer())), ext };
  }

  // ---------- 연결 ----------
  function loadCfg() {
    try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || "{}"); } catch (e) { cfg = {}; }
    // username.github.io/repo/admin.html 에서 열면 자동으로 채움
    const host = location.hostname;
    if (host.endsWith(".github.io")) {
      cfg.owner = cfg.owner || host.split(".")[0];
      const seg = location.pathname.split("/").filter(Boolean)[0];
      cfg.repo = cfg.repo || (seg && !seg.endsWith(".html") ? seg : host);
    }
    cfg.branch = cfg.branch || "main";
    $("#owner").value = cfg.owner || "";
    $("#repo").value = cfg.repo || "";
    $("#branch").value = cfg.branch;
    $("#token").value = cfg.token || "";
  }
  async function connect() {
    cfg = {
      owner: $("#owner").value.trim(), repo: $("#repo").value.trim(),
      branch: $("#branch").value.trim() || "main", token: $("#token").value.trim(),
    };
    if (!cfg.owner || !cfg.repo || !cfg.token) return toast("아이디, 저장소, 토큰을 모두 넣어 주세요", true);
    $("#connectBtn").disabled = true;
    try {
      await loadDb();
      useRecentSave();
      try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
      $("#status").textContent = `${cfg.owner}/${cfg.repo} 연결됨`;
      $("#status").classList.add("ok");
      $("#connectPanel").hidden = true;
      $("#work").hidden = false;
      fillSite(); renderList(); edit(null);
      loadRepoFiles().then(syncRepair).catch(() => {});
    } catch (e) {
      toast(e.status === 401 ? "토큰이 틀렸거나 만료됐어요" : e.status === 404 ? "저장소나 data.json을 찾을 수 없어요 (권한도 확인)" : "연결 실패: " + e.message, true);
    } finally { $("#connectBtn").disabled = false; }
  }
  $("#connectBtn").addEventListener("click", connect);
  $("#logoutBtn").addEventListener("click", () => {
    try { localStorage.removeItem(CFG_KEY); } catch (e) {}
    $("#token").value = ""; toast("이 브라우저에서 토큰을 지웠어요");
  });

  // ---------- 목록 ----------
  // ---------- 섞인 그림 · 겹친 id 찾기 ----------
  let repoFiles = null; // 저장소에 실제로 있는 파일 목록
  async function loadRepoFiles() {
    const ref = await gh(`git/ref/heads/${encodeURIComponent(cfg.branch)}?_=${Date.now()}`);
    const c = await gh(`git/commits/${ref.object.sha}`);
    const t = await gh(`git/trees/${c.tree.sha}?recursive=1`);
    repoFiles = t.truncated ? null : new Set((t.tree || []).filter((x) => x.type === "blob").map((x) => x.path));
    return { ref, c, files: repoFiles };
  }
  function findProblems() {
    const idCount = new Map(), imgCount = new Map();
    for (const p of db.prompts) {
      idCount.set(p.id, (idCount.get(p.id) || 0) + 1);
      for (const i of p.images || []) imgCount.set(i, (imgCount.get(i) || 0) + 1);
    }
    const sharedImgs = new Set([...imgCount].filter(([, n]) => n > 1).map(([i]) => i));
    const dupIds = new Set([...idCount].filter(([, n]) => n > 1).map(([i]) => i));
    const missing = new Set(repoFiles ? [...imgCount.keys()].filter((i) => !repoFiles.has(i)) : []);
    const mixed = db.prompts.filter((p) => (p.images || []).some((i) => sharedImgs.has(i) || missing.has(i)));
    return { sharedImgs, dupIds, missing, mixed, nDup: db.prompts.filter((p) => dupIds.has(p.id)).length };
  }
  function syncRepair() {
    const box = $("#repairBox");
    if (!box || !db) return;
    const pr = findProblems();
    box.hidden = !pr.mixed.length && !pr.dupIds.size;
    $("#repairText").textContent = `그림이 섞였거나 깨진 글 ${pr.mixed.length}개` + (pr.nDup ? ` · 번호(id)가 겹친 글 ${pr.nDup}개` : "") + "가 있어요.";
  }
  $("#repairBtn").addEventListener("click", async () => {
    if (busy) return;
    const pr0 = findProblems();
    if (!confirm(`정리할까요?\n\n· 섞이거나 깨진 그림 ${pr0.sharedImgs.size + pr0.missing.size}장을 글 ${pr0.mixed.length}개에서 빼고 저장소에서도 지워요.\n· 번호가 겹친 글은 각자 다른 번호로 바꿔요.\n· 직접 올린 다른 그림, 프롬프트, 날짜, 태그는 그대로예요.\n\n정리한 뒤 노션에서 다시 가져오면 빠진 그림이 제자리에 채워져요.`)) return;
    busy = true; $("#repairBtn").disabled = true; $("#repairBtn").textContent = "정리하는 중…";
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        await loadDb();
        const { ref, c: headCommit, files } = await loadRepoFiles();
        const next = JSON.parse(JSON.stringify(db));
        const before = db; db = next;
        const pr = findProblems();
        db = before;
        // 1) 섞인 그림 빼기
        for (const p of next.prompts) p.images = (p.images || []).filter((i) => !pr.sharedImgs.has(i) && !pr.missing.has(i));
        // 저장소에 실제로 있는 파일만 지우기 (없는 파일을 지우라고 하면 깃허브가 거절해요)
        const toDelete = [...pr.sharedImgs].filter((path) => !files || files.has(path));
        // 2) 겹친 id 고치기 (첫 번째는 그대로, 나머지는 -2, -3…)
        const used = new Set(), seen = new Set();
        next.prompts.forEach((p) => { if (!pr.dupIds.has(p.id)) used.add(p.id); });
        for (const p of next.prompts) {
          if (!pr.dupIds.has(p.id)) continue;
          if (!seen.has(p.id) && !used.has(p.id)) { seen.add(p.id); used.add(p.id); continue; }
          let id; for (let k = 2; used.has(id = p.id + "-" + k); k++);
          used.add(id); p.id = id;
        }
        const blob = await gh("git/blobs", { method: "POST", body: JSON.stringify({ content: textToB64(JSON.stringify(next, null, 1) + "\n"), encoding: "base64" }) });
        const tree = await gh("git/trees", { method: "POST", body: JSON.stringify({
          base_tree: headCommit.tree.sha,
          tree: [{ path: "data.json", mode: "100644", type: "blob", sha: blob.sha },
                 ...toDelete.map((path) => ({ path, mode: "100644", type: "blob", sha: null }))],
        }) });
        const commit = await gh("git/commits", { method: "POST", body: JSON.stringify({ message: `정리: 섞이거나 깨진 그림 ${pr.sharedImgs.size + pr.missing.size}장 빼기, 겹친 id ${pr.nDup}개 고치기`, tree: tree.sha, parents: [ref.object.sha] }) });
        try {
          await gh(`git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
          db = next; dbSha = blob.sha; rememberSave();
          toast(`정리했어요. 이제 노션에서 다시 가져오면 그림이 채워져요`);
          break;
        } catch (err) {
          if ((err.status === 422 || err.status === 409) && attempt < 2) { await wait(2000); continue; }
          throw err;
        }
      }
      renderList(); edit(null);
    } catch (err) {
      toast("정리 실패: " + err.message, true);
    } finally { busy = false; $("#repairBtn").disabled = false; $("#repairBtn").textContent = "정리하기"; syncRepair(); }
  });

  function renderList() {
    syncRepair();
    const q = $("#filter").value.trim().toLowerCase();
    const items = [...db.prompts]
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
      .filter((p) => !$("#noImgOnly").checked || !(p.images && p.images.length))
      .filter((p) => !q || [p.title, ...(p.tags || []), p.date, String(p.from || "").replace(/^notion:/, ""), p.hidden ? "비공개" : ""].filter(Boolean).join(" ").toLowerCase().includes(q));
    shown = items.map((p) => p.id);
    const noImg = db.prompts.filter((p) => !(p.images && p.images.length)).length;
    $("#noImgCount").textContent = `(${noImg}개)`;
    syncNext();
    $("#list").classList.toggle("selecting", selecting);
    $("#list").innerHTML = items.map((p) => `
      <li data-id="${esc(p.id)}" class="${!selecting && cur && cur.id === p.id ? "on" : ""} ${selecting && selected.has(p.id) ? "sel" : ""} ${p.hidden ? "is-hidden" : ""}">
        ${selecting ? `<input type="checkbox" class="pick" ${selected.has(p.id) ? "checked" : ""}>` : ""}
        ${p.images && p.images[0] ? `<img src="${esc(rawUrl(p.images[0]))}" alt="" loading="lazy">` : `<span class="noimg"></span>`}
        <div style="min-width:0"><div class="t">${p.hidden ? `<span class="badge-hidden">비공개</span>` : ""}${esc(p.title)}</div><div class="s">${esc(p.date || "날짜 없음")}${p.from ? ` · ${esc(String(p.from).replace(/^notion:/, ""))}` : ""} · ${esc((p.tags || []).join(" "))}</div></div>
      </li>`).join("") || `<li class="s">항목이 없어요</li>`;
  }
  const syncClear = () => { $("#filterClear").hidden = !$("#filter").value; };
  $("#filter").addEventListener("input", () => { syncClear(); renderList(); });
  $("#filter").addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#filter").value) { $("#filter").value = ""; syncClear(); renderList(); } });
  $("#filterClear").addEventListener("click", () => { $("#filter").value = ""; syncClear(); renderList(); $("#filter").focus(); });
  $("#noImgOnly").addEventListener("change", renderList);
  $("#list").addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    if (selecting) {
      const id = li.dataset.id;
      selected.has(id) ? selected.delete(id) : selected.add(id);
      renderList(); syncBulk(); return;
    }
    edit(db.prompts.find((p) => p.id === li.dataset.id));
  });

  // ---------- 여러 개 선택 · 한 번에 삭제 ----------
  // (선택 상태 변수는 파일 위쪽에 있어요)
  function syncBulk() {
    $("#bulkTools").hidden = !selecting;
    $("#bulkToggle").textContent = selecting ? "선택 끝내기" : "여러 개 선택";
    $("#bulkDelete").hidden = !selecting;
    $("#bulkDelete").textContent = `선택한 ${selected.size}개 삭제`;
    $("#bulkDelete").disabled = !selected.size || busy;
    $("#bulkDateRow").hidden = !selecting;
    $("#bulkVisRow").hidden = !selecting;
    $("#bulkHide").textContent = `선택한 ${selected.size}개 비공개`;
    $("#bulkShow").textContent = `선택한 ${selected.size}개 공개`;
    $("#bulkHide").disabled = $("#bulkShow").disabled = !selected.size || busy;
    $("#bulkTagBox").hidden = !selecting;
    if (selecting) renderBulkTags();
    $("#bulkTrBtn").hidden = !selecting;
    $("#bulkTrBtn").textContent = `선택한 ${selected.size}개 일본어·영어 번역 채우기`;
    $("#bulkTrBtn").disabled = !selected.size || busy;
    $("#bulkDateBtn").textContent = $("#bulkDate").value ? `선택한 ${selected.size}개 날짜 지정` : `선택한 ${selected.size}개 날짜 비우기`;
    $("#bulkDateBtn").disabled = !selected.size || busy;
  }
  $("#bulkToggle").addEventListener("click", () => {
    selecting = !selecting; selected.clear(); renderList(); syncBulk();
  });
  $("#bulkNotion").addEventListener("click", () => {
    db.prompts.filter((p) => String(p.from || "").startsWith("notion:")).forEach((p) => selected.add(p.id));
    renderList(); syncBulk();
  });
  $("#bulkNone").addEventListener("click", () => { selected.clear(); renderList(); syncBulk(); });
  // 여러 개 비공개 / 공개
  async function bulkVisibility(hide) {
    const ids = new Set(selected);
    if (!ids.size || busy) return;
    if (!confirm(`${ids.size}개 글을 ${hide ? "비공개로 (사이트에서 안 보이게)" : "다시 공개로"} 바꿀까요?`)) return;
    busy = true; syncBulk();
    try {
      await saveDb((d) => { d.prompts.forEach((p) => { if (ids.has(p.id)) { if (hide) p.hidden = true; else delete p.hidden; } }); },
        `${hide ? "비공개" : "공개"}: ${ids.size}개`);
      toast(`${ids.size}개 글을 ${hide ? "비공개로" : "공개로"} 바꿨어요`);
      if (cur && !cur.isNew && ids.has(cur.id)) edit(db.prompts.find((p) => p.id === cur.id));
      renderList();
    } catch (err) {
      toast("바꾸기 실패: " + err.message, true);
    } finally { busy = false; syncBulk(); }
  }
  $("#bulkHide").addEventListener("click", () => bulkVisibility(true));
  $("#bulkShow").addEventListener("click", () => bulkVisibility(false));
  $("#bulkVisible").addEventListener("click", () => { shown.forEach((id) => selected.add(id)); renderList(); syncBulk(); });
  $("#bulkDate").addEventListener("input", syncBulk);

  // ---------- 여러 개 태그 바꾸기 ----------
  const tagPlan = new Map(); // tag -> "add" | "del"
  const extraTags = () => $("#bulkTagExtra").value.split(",").map((s) => s.trim()).filter(Boolean);
  function renderBulkTags() {
    const sel = db.prompts.filter((p) => selected.has(p.id));
    const has = (t) => sel.filter((p) => (p.tags || []).includes(t)).length;
    $("#bulkTagGroups").innerHTML = groups().map((g) => `<div class="btg"><span class="btg-label">${esc(g.label)}</span>` +
      g.tags.map((t) => `<button type="button" class="btag ${tagPlan.get(t) || ""}" data-bt="${esc(t)}" data-g="${esc(g.label)}">${esc(t)}<small>${has(t)}</small></button>`).join("") +
      `</div>`).join("");
    const nAdd = [...tagPlan.values()].filter((v) => v === "add").length + extraTags().length;
    const nDel = [...tagPlan.values()].filter((v) => v === "del").length;
    $("#bulkTagBtn").textContent = `선택한 ${selected.size}개 태그 바꾸기` + (nAdd || nDel ? ` (＋${nAdd} －${nDel})` : "");
    $("#bulkTagBtn").disabled = !selected.size || busy || !(nAdd || nDel);
  }
  $("#bulkTagGroups").addEventListener("click", (e) => {
    const b = e.target.closest("[data-bt]");
    if (!b) return;
    const t = b.dataset.bt, g = groups().find((x) => x.label === b.dataset.g);
    const nextState = { undefined: "add", add: "del", del: undefined }[tagPlan.get(t)];
    if (nextState) tagPlan.set(t, nextState); else tagPlan.delete(t);
    // 하나만 고르는 그룹(방향·인원)은 하나를 붙이면 같은 그룹의 다른 ＋는 꺼요
    if (nextState === "add" && g && !g.multi) g.tags.forEach((o) => { if (o !== t && tagPlan.get(o) === "add") tagPlan.delete(o); });
    renderBulkTags();
  });
  $("#bulkTagExtra").addEventListener("input", renderBulkTags);
  $("#bulkTagBtn").addEventListener("click", async () => {
    const ids = new Set(selected);
    const add = [...tagPlan].filter(([, v]) => v === "add").map(([t]) => t).concat(extraTags());
    const del = new Set([...tagPlan].filter(([, v]) => v === "del").map(([t]) => t));
    if (!ids.size || busy || !(add.length || del.size)) return;
    const desc = [add.length ? "붙이기: " + add.join(", ") : "", del.size ? "빼기: " + [...del].join(", ") : ""].filter(Boolean).join("\n");
    // 하나만 고르는 그룹에서 붙이는 태그가 있으면, 같은 그룹의 다른 태그는 자동으로 빠져요
    const single = groups().filter((g) => !g.multi);
    const swapOut = new Set();
    for (const t of add) { const g = single.find((x) => x.tags.includes(t)); if (g) g.tags.forEach((o) => { if (o !== t) swapOut.add(o); }); }
    if (!confirm(`${ids.size}개 글의 태그를 바꿀까요?\n\n${desc}` + (swapOut.size ? `\n(같은 그룹이라 자동으로 빠짐: ${[...swapOut].join(", ")})` : ""))) return;
    busy = true; syncBulk();
    try {
      await saveDb((d) => {
        d.prompts.forEach((p) => {
          if (!ids.has(p.id)) return;
          let tags = (p.tags || []).filter((t) => !del.has(t) && !swapOut.has(t));
          for (const t of add) if (!tags.includes(t)) tags.push(t);
          p.tags = tags;
        });
      }, `태그 바꾸기: ${ids.size}개 (${[...add.map((t) => "+" + t), ...[...del].map((t) => "-" + t)].join(" ")})`);
      toast(`${ids.size}개 글의 태그를 바꿨어요`);
      tagPlan.clear(); $("#bulkTagExtra").value = "";
      if (cur && !cur.isNew && ids.has(cur.id)) edit(db.prompts.find((p) => p.id === cur.id));
      renderList();
    } catch (err) {
      toast("태그 바꾸기 실패: " + err.message, true);
    } finally { busy = false; syncBulk(); }
  });
  $("#bulkDateBtn").addEventListener("click", async () => {
    const ids = new Set(selected);
    if (!ids.size || busy) return;
    const date = $("#bulkDate").value; // 비어 있으면 날짜 지우기
    const msg = date ? `${ids.size}개 날짜를 ${date}(으)로 바꿀까요?` : `${ids.size}개의 날짜를 비울까요?`;
    if (!confirm(msg)) return;
    const logEl = $("#bulkLog");
    busy = true; syncBulk(); logEl.hidden = false; logEl.textContent = "날짜 저장하는 중…";
    try {
      await saveDb((d) => { d.prompts.forEach((p) => { if (ids.has(p.id)) p.date = date; }); },
        date ? `날짜 지정: ${ids.size}개 → ${date}` : `날짜 비우기: ${ids.size}개`);
      logEl.textContent = date ? `${ids.size}개에 ${date} 날짜를 넣었어요. 사이트에는 1~2분 뒤 반영돼요.` : `${ids.size}개의 날짜를 비웠어요.`;
      toast("날짜를 저장했어요");
      selected.clear();
      renderList();
    } catch (err) {
      logEl.textContent = "날짜 저장 실패: " + err.message;
      toast("날짜 저장 실패: " + err.message, true);
    } finally { busy = false; syncBulk(); }
  });
  // 여러 개 한꺼번에 번역: 비어 있는 번역 칸만 채우기
  $("#bulkTrBtn").addEventListener("click", async () => {
    const ids = new Set(selected);
    if (!ids.size || busy) return;
    const jobs = [];
    for (const p of db.prompts) {
      if (!ids.has(p.id)) continue;
      for (const [src, key, to] of [["title", "title_ja", "ja"], ["title", "title_en", "en"], ["memo", "memo_ja", "ja"], ["memo", "memo_en", "en"]]) {
        if (p[src] && String(p[src]).trim() && !p[key]) jobs.push({ id: p.id, key, to, text: String(p[src]).trim() });
      }
    }
    if (!jobs.length) { toast("고른 글은 번역이 이미 다 채워져 있어요"); return; }
    if (!confirm(`${ids.size}개 글의 빈 번역 칸 ${jobs.length}개를 채울까요?\n이미 적힌 번역은 그대로 둬요. 몇 분 걸릴 수 있어요.`)) return;
    const logEl = $("#bulkLog");
    busy = true; syncBulk(); logEl.hidden = false;
    const done = {};  // id -> {key: value}
    let ok = 0, fail = 0, streak = 0, i = 0;
    const worker = async () => {
      while (i < jobs.length && streak < 8) {
        const j = jobs[i++];
        try {
          const t = await translate(j.text, j.to);
          streak = 0; ok++;
          // 원문과 똑같으면(이미 영어인 제목 등) 저장 안 함 → 사이트에선 원문이 그대로 보여요
          if (t && t !== j.text) (done[j.id] = done[j.id] || {})[j.key] = t;
        } catch (e) { fail++; streak++; }
        logEl.textContent = `번역하는 중… ${ok + fail}/${jobs.length}` + (fail ? ` (실패 ${fail})` : "");
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
      const n = Object.keys(done).length;
      if (n) {
        logEl.textContent = `번역 ${ok}개 저장하는 중…`;
        await saveDb((d) => { d.prompts.forEach((p) => { if (done[p.id]) Object.assign(p, done[p.id]); }); }, `번역 채우기: ${n}개`);
      }
      const stopped = streak >= 8 ? " 번역기가 막혀서 중간에 멈췄어요. 잠시 뒤 다시 누르면 남은 것만 이어서 채워요." : "";
      logEl.textContent = `${n}개 글에 번역을 채웠어요.` + (fail ? ` 실패 ${fail}칸.` : "") + stopped;
      toast(n ? "번역을 저장했어요" : "저장할 번역이 없었어요", !!stopped);
      if (cur && done[cur.id]) edit(db.prompts.find((p) => p.id === cur.id));
      renderList();
    } catch (err) {
      logEl.textContent = "번역 저장 실패: " + err.message;
      toast("번역 저장 실패: " + err.message, true);
    } finally { busy = false; syncBulk(); }
  });

  $("#bulkDelete").addEventListener("click", async () => {
    const ids = [...selected];
    if (!ids.length || busy) return;
    if (!confirm(`${ids.length}개를 삭제할까요? 그림도 같이 지워지고, 되돌릴 수 없어요.`)) return;
    const logEl = $("#bulkLog");
    busy = true; syncBulk(); logEl.hidden = false; logEl.textContent = "삭제하는 중…";
    try {
      // 커밋 한 번으로: data.json 고치고 그림 파일들 지우기
      for (let attempt = 0; attempt < 3; attempt++) {
        await loadDb();
        const next = JSON.parse(JSON.stringify(db));
        const gone = next.prompts.filter((p) => selected.has(p.id));
        next.prompts = next.prompts.filter((p) => !selected.has(p.id));
        const keep = new Set(next.prompts.flatMap((p) => p.images || []));
        const imgs = [...new Set(gone.flatMap((p) => p.images || []))].filter((x) => !keep.has(x));
        const blob = await gh("git/blobs", { method: "POST", body: JSON.stringify({ content: textToB64(JSON.stringify(next, null, 1) + "\n"), encoding: "base64" }) });
        const ref = await gh(`git/ref/heads/${encodeURIComponent(cfg.branch)}?_=${Date.now()}`);
        const headCommit = await gh(`git/commits/${ref.object.sha}`);
        const tree = await gh("git/trees", { method: "POST", body: JSON.stringify({
          base_tree: headCommit.tree.sha,
          tree: [{ path: "data.json", mode: "100644", type: "blob", sha: blob.sha },
                 ...imgs.map((path) => ({ path, mode: "100644", type: "blob", sha: null }))],
        }) });
        const commit = await gh("git/commits", { method: "POST", body: JSON.stringify({ message: `여러 개 삭제: ${gone.length}개`, tree: tree.sha, parents: [ref.object.sha] }) });
        try {
          await gh(`git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
          db = next; dbSha = blob.sha; // 새 data.json 의 버전 번호 = 방금 만든 blob
          rememberSave();
          logEl.textContent = `${gone.length}개 삭제했어요. 사이트에는 1~2분 뒤 반영돼요.`;
          toast(`${gone.length}개 삭제했어요`);
          break;
        } catch (err) {
          if ((err.status === 422 || err.status === 409) && attempt < 2) { await wait(2000); continue; }
          throw err;
        }
      }
      selected.clear(); selecting = false;
      renderList(); edit(null);
    } catch (err) {
      logEl.textContent = "삭제 실패: " + err.message;
      toast("삭제 실패: " + err.message, true);
    } finally { busy = false; syncBulk(); }
  });
  $("#newBtn").addEventListener("click", () => edit(null));

  // ---------- 자동 번역 (무료 번역기: 구글 → 안 되면 MyMemory) ----------
  // 번역기 3곳을 차례로 시도 (하나가 막혀도 다음 것으로)
  const TR = [
    ["구글", async (text, to) => {
      const r = await fetch("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + to + "&dt=t&q=" + encodeURIComponent(text));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      return (j[0] || []).map((x) => x[0]).join("");
    }],
    ["구글2", async (text, to) => {
      const r = await fetch("https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=" + to + "&q=" + encodeURIComponent(text));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const x = Array.isArray(j) ? j[0] : (j.sentences || []).map((s) => s.trans).join("");
      return Array.isArray(x) ? x[0] : x;
    }],
    ["MyMemory", async (text, to) => {
      const r = await fetch("https://api.mymemory.translated.net/get?langpair=ko|" + to + "&q=" + encodeURIComponent(text.slice(0, 480)));
      const j = await r.json();
      if (j.responseStatus != 200) throw new Error(j.responseDetails || "status " + j.responseStatus);
      return j.responseData && j.responseData.translatedText;
    }],
  ];
  async function translate(text, to) {
    text = String(text || "").trim();
    if (!text) return "";
    const errs = [];
    for (const [name, fn] of TR) {
      try {
        const out = String((await fn(text, to)) || "").trim();
        if (out) return out;
        errs.push(name + ": 빈 결과");
      } catch (e) { errs.push(name + ": " + (e.message || e)); }
    }
    console.warn("[자동 번역 실패]", errs);
    throw new Error(errs.join(" / "));
  }
  // onlyEmpty: 비어 있는 칸만 채우기
  async function autoTranslate(onlyEmpty) {
    const jobs = [], forId = cur && cur.id;
    for (const [src, ja, en] of [["#fTitle", "#fTitleJa", "#fTitleEn"], ["#fMemo", "#fMemoJa", "#fMemoEn"]]) {
      const text = $(src).value.trim();
      if (!text) continue;
      for (const [sel, to] of [[ja, "ja"], [en, "en"]]) {
        if (onlyEmpty && $(sel).value.trim()) continue;
        jobs.push(translate(text, to).then((t) => { if (cur && cur.id === forId) $(sel).value = t; }));
      }
    }
    if (!jobs.length) return 0;
    const btn = $("#autoTrBtn");
    btn.disabled = true; btn.textContent = "번역 중…";
    try {
      const res = await Promise.allSettled(jobs);
      const bad = res.filter((r) => r.status === "rejected");
      const fail = bad.length;
      if (fail) toast("번역을 못 했어요 (" + bad[0].reason.message + ")", true);
      return res.length - fail;
    } finally { btn.disabled = false; btn.textContent = "한글 → 日本語 · English 자동 번역"; }
  }
  $("#autoTrBtn").addEventListener("click", async () => {
    const hasAny = ["#fTitleJa", "#fTitleEn", "#fMemoJa", "#fMemoEn"].some((s) => $(s).value.trim());
    if (hasAny && !confirm("이미 적힌 번역도 새로 번역한 걸로 바꿀까요?")) return;
    if (!$("#fTitle").value.trim() && !$("#fMemo").value.trim()) { toast("먼저 한국어 제목이나 메모를 적어 주세요.", true); return; }
    const n = await autoTranslate(false);
    if (n) toast("번역을 채웠어요. 어색한 곳은 고쳐 주세요.");
  });
  for (const sel of ["#fTitle", "#fMemo"]) {
    $(sel).addEventListener("change", async () => {
      if (!$(sel).value.trim()) return;
      const n = await autoTranslate(true);
      if (n) document.querySelector(".trans").open = true;
    });
  }

  // ---------- 편집기 ----------
  function edit(p) {
    cur = p
      ? { ...p, isNew: false, imgs: (p.images || []).map((src) => ({ src, url: rawUrl(src) })), sections: (p.sections || []).map((s) => ({ ...s })) }
      : { isNew: true, id: "p-" + Date.now().toString(36), title: "", tags: [], date: today(), memo: "", setting: "", imgs: [], sections: [{ name: "베이스", text: "" }, { name: "네거티브", text: "" }] };
    if (p) { const i = shown.indexOf(p.id); cur.nextHint = i >= 0 ? shown[i + 1] || null : null; }
    const imp = document.getElementById("importer");
    if (imp) imp.hidden = true;
    document.getElementById("editor").hidden = false;
    $("#edTitle").textContent = cur.isNew ? "새 프롬프트" : "수정하기";
    $("#edId").textContent = "id: " + cur.id;
    $("#fTitle").value = cur.title || "";
    $("#fDate").value = cur.date || "";
    $("#fSetting").value = cur.setting || "";
    $("#fHidden").checked = !!cur.hidden;
    $("#fMemo").value = cur.memo || "";
    $("#fTitleJa").value = cur.title_ja || "";
    $("#fTitleEn").value = cur.title_en || "";
    $("#fMemoJa").value = cur.memo_ja || "";
    $("#fMemoEn").value = cur.memo_en || "";
    document.querySelector(".trans").open = !!(cur.title_ja || cur.title_en || cur.memo_ja || cur.memo_en);
    const known = new Set(groups().flatMap((g) => g.tags));
    $("#fExtraTags").value = (cur.tags || []).filter((t) => !known.has(t)).join(", ");
    $("#deleteBtn").hidden = cur.isNew;
    $("#fFiles").value = "";
    renderTags(); renderImgs(); renderSections(); renderList();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderTags() {
    $("#tagGroups").innerHTML = groups().map((g) => `
      <div class="tg"><span>${esc(g.label)}</span>
        ${g.tags.map((t) => `<button type="button" class="tbtn ${cur.tags.includes(t) ? "on" : ""}" data-g="${esc(g.label)}" data-t="${esc(t)}">${esc(t)}</button>`).join("")}
      </div>`).join("");
  }
  $("#tagGroups").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    const g = groups().find((x) => x.label === b.dataset.g), t = b.dataset.t;
    const had = cur.tags.includes(t);
    if (g.multi) {
      // 버전·분류는 여러 개 고를 수 있어요
      cur.tags = had ? cur.tags.filter((x) => x !== t) : [...cur.tags, t];
    } else {
      cur.tags = cur.tags.filter((x) => !g.tags.includes(x)); // 같은 그룹은 하나만
      if (!had) cur.tags.push(t);
    }
    renderTags();
  });

  function renderImgs() {
    $("#imgs").innerHTML = cur.imgs.map((im, i) => `
      <div class="imgbox">
        <img src="${esc(im.url)}" alt="">
        ${im.file ? `<div class="new">새 이미지 (저장할 때 올라가요)</div>` : ""}
        <div class="ctl">
          <button data-mv="${i}" data-d="-1" title="앞으로">◀</button>
          <button data-rm="${i}" title="빼기">✕</button>
          <button data-mv="${i}" data-d="1" title="뒤로">▶</button>
        </div>
      </div>`).join("");
  }
  $("#imgs").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-rm]"), mv = e.target.closest("[data-mv]");
    if (rm) cur.imgs.splice(+rm.dataset.rm, 1);
    if (mv) {
      const i = +mv.dataset.mv, j = i + +mv.dataset.d;
      if (j >= 0 && j < cur.imgs.length) [cur.imgs[i], cur.imgs[j]] = [cur.imgs[j], cur.imgs[i]];
    }
    renderImgs();
  });
  function addFiles(files) {
    const imgs = [...files].filter((f) => f.type.startsWith("image/"));
    if (!cur || !imgs.length) return 0;
    for (const f of imgs) cur.imgs.push({ file: f, url: URL.createObjectURL(f) });
    renderImgs();
    return imgs.length;
  }
  $("#fFiles").addEventListener("change", (e) => {
    addFiles(e.target.files);
    e.target.value = "";
  });
  // 편집기 어디에든 끌어다 놓으면 그림 추가
  const editorEl = document.getElementById("editor"), zone = $("#imgField");
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer && e.dataTransfer.types || [])].includes("Files");
  editorEl.addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; zone.classList.add("over"); });
  editorEl.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  editorEl.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; zone.classList.remove("over"); } });
  editorEl.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); dragDepth = 0; zone.classList.remove("over");
    const n = addFiles(e.dataTransfer.files);
    if (n) toast(`그림 ${n}장을 넣었어요. 저장해야 올라가요`);
  });
  // 편집기 밖에 떨어뜨려도 브라우저가 그림을 열어 버리지 않게
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => { if (hasFiles(e)) e.preventDefault(); });
  // Ctrl+V로 붙여넣기 (글씨 칸에 붙여넣을 땐 그림만 따로 처리)
  document.addEventListener("paste", (e) => {
    if (!cur || editorEl.hidden) return;
    const files = [...(e.clipboardData && e.clipboardData.files || [])];
    if (!files.length) return;
    e.preventDefault();
    const n = addFiles(files);
    if (n) toast(`그림 ${n}장을 붙여넣었어요. 저장해야 올라가요`);
  });

  function readSections() {
    document.querySelectorAll("#sections .secbox").forEach((box, i) => {
      cur.sections[i] = { name: box.querySelector("input").value.trim(), text: box.querySelector("textarea").value.trim() };
    });
  }
  function renderSections() {
    $("#sections").innerHTML = cur.sections.map((s, i) => `
      <div class="secbox">
        <div class="sh">
          <input value="${esc(s.name)}" placeholder="섹션 이름">
          <button data-up="${i}" title="위로">▲</button>
          <button data-del="${i}" title="섹션 삭제">✕</button>
        </div>
        <textarea rows="5" placeholder="프롬프트 붙여넣기">${esc(s.text)}</textarea>
      </div>`).join("");
  }
  $("#sections").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]"), up = e.target.closest("[data-up]");
    if (!del && !up) return;
    readSections();
    if (del) cur.sections.splice(+del.dataset.del, 1);
    if (up) { const i = +up.dataset.up; if (i > 0) [cur.sections[i - 1], cur.sections[i]] = [cur.sections[i], cur.sections[i - 1]]; }
    renderSections();
  });
  document.querySelector(".sec-add").addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]");
    if (!b) return;
    readSections();
    cur.sections.push({ name: b.dataset.add, text: "" });
    renderSections();
    const boxes = document.querySelectorAll("#sections .secbox");
    const last = boxes[boxes.length - 1];
    (b.dataset.add ? last.querySelector("textarea") : last.querySelector("input")).focus();
  });

  // ---------- 저장 / 삭제 ----------
  function setBusy(on, label) {
    busy = on;
    $("#saveBtn").disabled = on; $("#deleteBtn").disabled = on;
    $("#saveBtn").textContent = on ? label || "올리는 중…" : "저장하고 올리기";
  }
  // 목록에서 지금 글 다음에 오는 글
  function nextId() {
    if (!cur || cur.isNew) return null;
    const i = shown.indexOf(cur.id);
    if (i >= 0) return shown[i + 1] || null;
    return cur.nextHint || null; // (그림 없는 글만 보기에서 방금 저장해 목록에서 빠진 경우)
  }
  function syncNext() {
    const has = !!nextId();
    const nb = $("#saveNextBtn"), sb = $("#skipBtn");
    if (nb) nb.hidden = !has;
    if (sb) sb.hidden = !has;
  }
  $("#saveBtn").addEventListener("click", () => save(false));
  $("#saveNextBtn").addEventListener("click", () => save(true));
  $("#skipBtn").addEventListener("click", () => {
    const id = nextId(), p = id && db.prompts.find((q) => q.id === id);
    if (p) edit(p);
  });
  async function save(goNext) {
    if (busy) return;
    const nextAfter = goNext ? nextId() : null;  // 저장 전에 미리 정해 두기
    readSections();
    const title = $("#fTitle").value.trim();
    if (!title) return toast("제목을 넣어 주세요", true);
    const sections = cur.sections.filter((s) => s.text).map((s) => ({ name: s.name || "프롬프트", text: s.text }));
    if (!sections.length) return toast("프롬프트를 한 칸 이상 채워 주세요", true);

    const known = new Set(groups().flatMap((g) => g.tags));
    const extra = $("#fExtraTags").value.split(",").map((t) => t.trim()).filter(Boolean);
    const tags = [...cur.tags.filter((t) => known.has(t)), ...extra.filter((t) => !known.has(t))];

    try {
      // 1) 새 이미지 먼저 올리기
      const images = [];
      const newOnes = cur.imgs.filter((im) => im.file).length;
      let n = 0;
      for (const im of cur.imgs) {
        if (!im.file) { images.push(im.src); continue; }
        n++; setBusy(true, `이미지 올리는 중 ${n}/${newOnes}`);
        const { b64, ext } = await prepImage(im.file, $("#keepOriginal").checked);
        const path = `images/${cur.id}-${Date.now().toString(36)}${n}.${ext}`;
        await putFile(path, b64, `이미지 추가: ${title}`);
        im.src = path; im.file = null; im.url = rawUrl(path);
        images.push(path);
      }
      // 2) data.json 갱신
      setBusy(true, "목록 저장 중…");
      const removed = cur.isNew ? [] : ((db.prompts.find((p) => p.id === cur.id) || {}).images || []).filter((s) => !images.includes(s));
      const entry = {
        id: cur.id, title, tags, date: $("#fDate").value || "", images,
        memo: $("#fMemo").value.trim(), setting: $("#fSetting").value.trim(), sections,
      };
      if ($("#fHidden").checked) entry.hidden = true;
      // 목록 카드에서 보일 세로 위치(%) — 첫 그림이 그대로일 때만 유지
      const before = db.prompts.find((p) => p.id === cur.id);
      if (before && Number.isFinite(before.thumbY) && (before.images || [])[0] === images[0]) entry.thumbY = before.thumbY;
      // 번역은 적은 것만 저장
      for (const [key, sel] of [["title_ja", "#fTitleJa"], ["title_en", "#fTitleEn"], ["memo_ja", "#fMemoJa"], ["memo_en", "#fMemoEn"]]) {
        const v = $(sel).value.trim();
        if (v) entry[key] = v;
      }
      await saveDb((d) => {
        const i = d.prompts.findIndex((p) => p.id === entry.id);
        if (i >= 0) d.prompts[i] = entry; else d.prompts.unshift(entry);
      }, `${cur.isNew ? "추가" : "수정"}: ${title}`);
      // 3) 뺀 이미지는 저장소에서도 지우기
      const stillUsed = new Set(db.prompts.flatMap((p) => p.images || []));
      for (const path of removed) if (!stillUsed.has(path)) await deleteFile(path, `이미지 삭제: ${title}`).catch(() => {});

      const nextP = nextAfter && db.prompts.find((p) => p.id === nextAfter);
      if (nextP) {
        toast(`'${title}' 저장했어요 → 다음 글`);
        edit(nextP);
      } else {
        toast("저장했어요! 사이트에는 1~2분 뒤 반영돼요");
        edit(db.prompts.find((p) => p.id === entry.id));
      }
    } catch (e) {
      toast("저장 실패: " + e.message, true);
    } finally { setBusy(false); }
  }

  $("#deleteBtn").addEventListener("click", async () => {
    if (busy || cur.isNew) return;
    if (!confirm(`'${cur.title}'을(를) 삭제할까요? 이미지도 같이 지워져요.`)) return;
    try {
      setBusy(true, "삭제 중…");
      const target = db.prompts.find((p) => p.id === cur.id) || {};
      await saveDb((d) => { d.prompts = d.prompts.filter((p) => p.id !== cur.id); }, `삭제: ${cur.title}`);
      const stillUsed = new Set(db.prompts.flatMap((p) => p.images || []));
      for (const path of target.images || []) if (!stillUsed.has(path)) await deleteFile(path, `이미지 삭제: ${cur.title}`).catch(() => {});
      toast("삭제했어요");
      edit(null);
    } catch (e) {
      toast("삭제 실패: " + e.message, true);
    } finally { setBusy(false); }
  });

  // ---------- 사이트 설정 ----------
  function fillSite() {
    $("#sTitle").value = db.site.title || "";
    $("#sX").value = db.site.x || "";
    $("#sTheme").value = db.site.theme || "light";
    $("#sGc").value = db.site.goatcounter || "";
    loadStats();
  }
  $("#saveSite").addEventListener("click", async () => {
    try {
      $("#saveSite").disabled = true;
      await saveDb((d) => {
        d.site.title = $("#sTitle").value.trim();
        d.site.x = $("#sX").value.trim().replace(/^@/, "");
        d.site.theme = $("#sTheme").value;
        d.site.goatcounter = $("#sGc").value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\.goatcounter\.com.*$/, "");
      }, "사이트 설정 변경");
      toast("설정을 저장했어요");
      loadStats();
    } catch (e) { toast("저장 실패: " + e.message, true); }
    finally { $("#saveSite").disabled = false; }
  });

  // ---------- 방문자 (GoatCounter) ----------
  const GC_KEY = "promptArchive.gcKey";
  const getGcKey = () => { try { return localStorage.getItem(GC_KEY) || ""; } catch (e) { return ""; } };
  $("#gcKey").value = getGcKey();
  $("#saveGcKey").addEventListener("click", () => {
    try { localStorage.setItem(GC_KEY, $("#gcKey").value.trim()); } catch (e) {}
    toast("API 키를 이 브라우저에 저장했어요");
    loadStats();
  });
  $("#statsReload").addEventListener("click", () => loadStats());
  const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  async function gcGet(code, key, path) {
    const r = await fetch(`https://${code}.goatcounter.com/api/v0/${path}`, { headers: { Authorization: "Bearer " + key } });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  async function loadStats() {
    const code = db && db.site && db.site.goatcounter;
    const body = $("#statsBody"), link = $("#statsLink");
    if (!code) {
      body.innerHTML = `<p class="hint">사이트 설정에서 GoatCounter 코드를 넣으면 방문자 수가 여기 보여요.</p>`;
      link.hidden = true; return;
    }
    link.href = `https://${code}.goatcounter.com`;
    link.hidden = false;
    const key = getGcKey();
    body.innerHTML = `<p class="hint">불러오는 중…</p>`;
    const now = new Date(), day = 864e5;
    const ranges = [["오늘", 0], ["7일", 6], ["30일", 29]];
    const render = (nums, top, note) => {
      body.innerHTML = `
        <div class="stat-grid">
          ${ranges.map(([label], i) => `<div class="stat"><b>${esc(nums[i])}</b><span>${label}</span></div>`).join("")}
        </div>
        ${top && top.length ? `<ul class="top-paths">${top.map((h) => `<li><span>${esc(h.title || h.path)}</span><span>${Number(h.count ?? 0).toLocaleString()}</span></li>`).join("")}</ul>` : ""}
        ${note ? `<p class="hint">${note}</p>` : ""}`;
    };
    // 1) API 키가 있으면 API로 (많이 본 글까지)
    let apiErr = "";
    if (key) {
      try {
        const totals = await Promise.all(ranges.map(([, back]) =>
          gcGet(code, key, `stats/total?start=${ymd(new Date(now - back * day))}&end=${ymd(now)}`)));
        let top = [];
        try {
          const hits = await gcGet(code, key, `stats/hits?start=${ymd(new Date(now - 29 * day))}&end=${ymd(now)}&limit=5`);
          top = (hits.hits || []).slice(0, 5);
        } catch (e) {}
        render(totals.map((t) => Number(t.total ?? 0).toLocaleString()), top);
        return;
      } catch (e) { apiErr = e.message || String(e); console.warn("[GoatCounter API]", e); }
    }
    // 2) 공개 방문자 수(counter)로 — 키 없이 숫자만
    try {
      const nums = await Promise.all(ranges.map(async ([, back]) => {
        const r = await fetch(`https://${code}.goatcounter.com/counter/TOTAL.json?start=${ymd(new Date(now - back * day))}&_=${Date.now()}`);
        if (r.status === 404) return "0";
        if (!r.ok) throw new Error(r.status);
        const j = await r.json();
        return String(j.count ?? 0).trim();
      }));
      render(nums, null, "숫자는 최대 몇 시간 늦게 바뀌어요. 많이 본 글은 아래 통계 페이지에서 볼 수 있어요.");
    } catch (e) {
      body.innerHTML = `<p class="hint">여기서 숫자를 불러오지 못했어요${apiErr ? ` (API: ${esc(apiErr)})` : ""}.<br>
        GoatCounter → <b>Settings</b>에서 <b>"Allow adding visitor counts on your website"</b>를 켜고 저장한 뒤 ↻ 를 눌러 주세요.
        그 전엔 아래 버튼으로 통계 페이지에서 확인할 수 있어요.</p>`;
    }
  }

  // 관리자 페이지를 연 브라우저는 방문자 집계에서 빼기 (내 방문은 안 셈)
  try { localStorage.setItem("skipgc", "t"); } catch (e) {}

  // ---------- 노션 가져오기(importer.js)가 쓰는 것들 ----------
  window.ArchiveAdmin = {
    gh, loadDb, prepImage, toast, esc, groups, mergeGroups, bytesToB64, textToB64,
    get db() { return db; }, get cfg() { return cfg; },
    afterImport: async () => { await loadDb(); fillSite(); renderList(); edit(null); },
  };

  // ---------- 시작 ----------
  loadCfg();
  if (cfg.owner && cfg.repo && cfg.token) connect();
})();
