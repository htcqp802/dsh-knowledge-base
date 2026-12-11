window.__ModuleLoader__.load({
	id: "dsh-knowledge-base",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.ts
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/KnowledgePanel.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var card = {
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-lg)",
  padding: "14px 16px",
  background: "var(--dsw-alias-card-fill)",
  color: "var(--dsw-alias-label-primary)",
  boxShadow: "var(--dsw-shadow-lv1)"
};
var heading = {
  margin: "0 0 4px",
  fontSize: 16,
  fontWeight: 600,
  color: "var(--dsw-alias-label-primary)"
};
var sub = { margin: "0 0 12px", fontSize: 12.5, color: "var(--dsw-alias-label-secondary)" };
var dropZone = {
  border: "1px dashed var(--dsw-alias-border-l3)",
  borderRadius: "var(--dsw-radius-md)",
  padding: "18px",
  textAlign: "center",
  fontSize: 13,
  color: "var(--dsw-alias-label-secondary)",
  cursor: "pointer",
  background: "var(--dsw-alias-interactive-bg-hover)",
  transition: "border-color .15s, background .15s"
};
var breadcrumb = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: 13.5,
  padding: "2px 0 10px",
  color: "var(--dsw-alias-label-tertiary)",
  flexWrap: "wrap"
};
var crumb = { cursor: "pointer", color: "var(--dsw-alias-link)", fontWeight: 500 };
var crumbCurrent = { color: "var(--dsw-alias-label-primary)", fontWeight: 600 };
var backBtn = {
  border: ".5px solid var(--dsw-alias-border-l3)",
  background: "transparent",
  borderRadius: "var(--dsw-radius-sm)",
  padding: "2px 10px",
  fontSize: 12,
  cursor: "pointer",
  color: "var(--dsw-alias-label-primary)"
};
var row = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "9px 10px",
  borderRadius: "var(--dsw-radius-sm)",
  fontSize: 13,
  cursor: "pointer"
};
var rowActions = { display: "flex", alignItems: "center", gap: 6, flexShrink: 0 };
var smallBtn = {
  border: ".5px solid var(--dsw-alias-border-l3)",
  background: "transparent",
  borderRadius: "var(--dsw-radius-sm)",
  padding: "2px 8px",
  fontSize: 11.5,
  cursor: "pointer",
  color: "var(--dsw-alias-label-primary)"
};
var primaryBtn = {
  border: "1px solid transparent",
  background: "var(--dsw-alias-button-primary-fill)",
  color: "var(--dsw-alias-label-primary-foreground)",
  borderRadius: "var(--dsw-radius-sm)",
  padding: "2px 8px",
  fontSize: 11.5,
  cursor: "pointer"
};
var renameInput = {
  border: "1px solid var(--dsw-alias-border-l3)",
  background: "var(--dsw-specific-input-major)",
  color: "var(--dsw-alias-label-primary)",
  borderRadius: "var(--dsw-radius-sm)",
  padding: "3px 8px",
  fontSize: 13,
  width: 260
};
var iconSize = { fontSize: 18, flexShrink: 0 };
var meta = { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
var inputStyle = {
  border: "1px solid var(--dsw-alias-border-l3)",
  background: "var(--dsw-specific-input-major)",
  color: "var(--dsw-alias-label-primary)",
  borderRadius: "var(--dsw-radius-md)",
  padding: "8px 12px",
  fontSize: 13,
  flex: 1
};
var button = {
  border: ".5px solid var(--dsw-alias-border-l3)",
  background: "transparent",
  borderRadius: "var(--dsw-radius-md)",
  padding: "8px 14px",
  fontSize: 13,
  cursor: "pointer",
  color: "var(--dsw-alias-label-primary)"
};
var primaryButton = {
  ...button,
  background: "var(--dsw-alias-button-primary-fill)",
  color: "var(--dsw-alias-label-primary-foreground)",
  borderColor: "transparent"
};
var panelCss = `
.kb-panel input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1 }
`;
async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return await res.json();
}
async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      const idx = raw.indexOf(",");
      resolve(idx === -1 ? raw : raw.slice(idx + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
function buildFolders(entries) {
  const byCategory = /* @__PURE__ */ new Map();
  const metaOf = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const source = entry.source ?? "(\u65E0\u6765\u6E90)";
    let files = byCategory.get(entry.category);
    if (files === void 0) {
      files = /* @__PURE__ */ new Map();
      byCategory.set(entry.category, files);
    }
    files.set(source, (files.get(source) ?? 0) + 1);
    const prev = metaOf.get(`${entry.category}\0${source}`);
    if (prev === void 0 || entry.updatedAt > prev.updatedAt) {
      metaOf.set(`${entry.category}\0${source}`, { updatedAt: entry.updatedAt });
    }
  }
  const folders = [];
  for (const [category, files] of byCategory) {
    const fileInfos = [];
    for (const [source, chunks] of files) {
      fileInfos.push({ source, chunks, updatedAt: metaOf.get(`${category}\0${source}`)?.updatedAt ?? "" });
    }
    fileInfos.sort((a, b) => a.updatedAt < b.updatedAt ? 1 : -1);
    folders.push({
      category,
      files: fileInfos,
      count: fileInfos.reduce((n, f) => n + f.chunks, 0)
    });
  }
  folders.sort((a, b) => a.category < b.category ? -1 : 1);
  return folders;
}
function KnowledgePanel(_props) {
  const [entries, setEntries] = (0, import_react.useState)([]);
  const [categories, setCategories] = (0, import_react.useState)([]);
  const [importing, setImporting] = (0, import_react.useState)(false);
  const [importingLabel, setImportingLabel] = (0, import_react.useState)("\u5BFC\u5165\u4E2D\u2026");
  const [lastImport, setLastImport] = (0, import_react.useState)(null);
  const [view, setView] = (0, import_react.useState)({ kind: "root" });
  const [editing, setEditing] = (0, import_react.useState)(null);
  const [moving, setMoving] = (0, import_react.useState)(null);
  const [hoveredFolder, setHoveredFolder] = (0, import_react.useState)(null);
  const [collapsedFiles, setCollapsedFiles] = (0, import_react.useState)(/* @__PURE__ */ new Set());
  const [creatingCategory, setCreatingCategory] = (0, import_react.useState)(false);
  const [query, setQuery] = (0, import_react.useState)("");
  const [searchResults, setSearchResults] = (0, import_react.useState)(null);
  const [classifying, setClassifying] = (0, import_react.useState)(false);
  const [suggestions, setSuggestions] = (0, import_react.useState)(null);
  const [accepted, setAccepted] = (0, import_react.useState)(/* @__PURE__ */ new Set());
  const [folderStatus, setFolderStatus] = (0, import_react.useState)(null);
  const [rescanning, setRescanning] = (0, import_react.useState)(false);
  const [showProblems, setShowProblems] = (0, import_react.useState)(false);
  const fileInput = (0, import_react.useRef)(null);
  const editInput = (0, import_react.useRef)(null);
  const createInput = (0, import_react.useRef)(null);
  const refresh = (0, import_react.useCallback)(async () => {
    try {
      const data = await getJson("/api/kb/list");
      setEntries(data.rows);
      setCategories(data.categories);
    } catch (error) {
      console.error("knowledge-base: list failed", error);
    }
  }, []);
  const refreshFolders = (0, import_react.useCallback)(async () => {
    try {
      const data = await getJson("/api/kb/folders");
      setFolderStatus(data);
    } catch (error) {
      console.debug("knowledge-base: folders unavailable", error);
    }
  }, []);
  (0, import_react.useEffect)(() => {
    void refresh();
  }, [refresh]);
  (0, import_react.useEffect)(() => {
    void refreshFolders();
  }, [refreshFolders]);
  const rescanFolders = (0, import_react.useCallback)(async () => {
    setRescanning(true);
    try {
      const result = await postJson("/api/kb/folder-rescan", {});
      if (result.error !== void 0) {
        window.alert(`\u540C\u6B65\u5931\u8D25\uFF1A${result.error}`);
      } else if (result.note !== void 0) {
        window.alert(result.note);
      } else {
        window.alert(
          `\u540C\u6B65\u5B8C\u6210\uFF1A\u626B\u63CF ${result.scanned} \u4E2A\u6587\u4EF6\uFF0C\u65B0\u589E ${result.added}\uFF0C\u66F4\u65B0 ${result.updated}\uFF0C\u6E05\u7406 ${result.removed}\uFF0C\u5931\u8D25 ${result.failed}`
        );
      }
      await refresh();
      await refreshFolders();
    } catch (error) {
      window.alert(`\u540C\u6B65\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRescanning(false);
    }
  }, [refresh, refreshFolders]);
  (0, import_react.useEffect)(() => {
    if (editing !== null) editInput.current?.focus();
  }, [editing]);
  (0, import_react.useEffect)(() => {
    if (creatingCategory) createInput.current?.focus();
  }, [creatingCategory]);
  const createCategory = (0, import_react.useCallback)(async (name) => {
    setCreatingCategory(false);
    const trimmed = name.trim();
    if (trimmed === "") return;
    try {
      await postJson("/api/kb/create-category", { name: trimmed });
      await refresh();
    } catch (error) {
      window.alert(`\u65B0\u5EFA\u76EE\u5F55\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [refresh]);
  const deleteCategory = (0, import_react.useCallback)(async (name) => {
    if (!window.confirm(`\u5220\u9664\u76EE\u5F55\u300C${name}\u300D\uFF1F\u4EC5\u7A7A\u76EE\u5F55\u53EF\u5220\u9664\u3002`)) return;
    try {
      await postJson("/api/kb/delete-category", { name });
      await refresh();
    } catch (error) {
      window.alert(`\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [refresh]);
  const importFile = (0, import_react.useCallback)(async (file) => {
    const contentBase64 = await fileToBase64(file);
    const result = await postJson("/api/kb/import", { name: file.name, contentBase64 });
    return result;
  }, []);
  const importFiles = (0, import_react.useCallback)(async (files) => {
    if (files.length === 0) return;
    setImporting(true);
    const total = files.length;
    let done = 0;
    let failed = 0;
    let lastOk = null;
    for (const file of files) {
      try {
        lastOk = await importFile(file);
      } catch (error) {
        failed++;
        console.error(`knowledge-base: import failed: ${file.name}`, error);
      }
      done++;
      setImportingLabel(`\u5BFC\u5165\u4E2D\uFF08${done}/${total}\uFF09`);
    }
    setImporting(false);
    if (lastOk !== null) {
      setLastImport(lastOk);
      setView({ kind: "root" });
    }
    await refresh();
    if (failed > 0) {
      window.alert(`\u5BFC\u5165\u5B8C\u6210\uFF1A\u6210\u529F ${total - failed}/${total}\uFF0C\u5931\u8D25 ${failed} \u4E2A\u6587\u4EF6`);
    }
  }, [importFile, refresh]);
  const runClassify = (0, import_react.useCallback)(async () => {
    setClassifying(true);
    setSuggestions(null);
    setAccepted(/* @__PURE__ */ new Set());
    try {
      const data = await postJson("/api/kb/classify", {});
      setSuggestions(data.suggestions);
      setAccepted(new Set(
        data.suggestions.map((_, i) => i).filter((i) => data.suggestions[i]?.error === void 0)
      ));
    } catch (error) {
      window.alert(`AI \u5206\u6790\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setClassifying(false);
    }
  }, []);
  const applySuggestions = (0, import_react.useCallback)(async () => {
    if (suggestions === null) return;
    let ok = 0;
    let failed = 0;
    for (const i of accepted) {
      const s = suggestions[i];
      if (s === void 0 || s.error !== void 0) continue;
      try {
        const currentCat = entries.find((e) => e.source === s.source)?.category;
        if (currentCat !== void 0 && s.category !== void 0 && s.category !== "" && s.category !== currentCat) {
          await postJson("/api/kb/move-file", { source: s.source, category: s.category });
        }
        if (s.name !== void 0 && s.name !== "" && !s.source.includes(s.name)) {
          const newName = `${s.name}${s.source.slice(s.source.lastIndexOf("."))}`;
          await postJson("/api/kb/rename-file", { source: s.source, newSource: newName });
        }
        ok++;
      } catch (error) {
        failed++;
        console.error(`apply suggestion failed: ${s.source}`, error);
      }
    }
    setSuggestions(null);
    await refresh();
    if (failed > 0) window.alert(`\u6574\u7406\u5B8C\u6210\uFF1A\u6210\u529F ${ok} \u4E2A\uFF0C\u5931\u8D25 ${failed} \u4E2A`);
  }, [accepted, suggestions, entries, refresh]);
  const submitRename = (0, import_react.useCallback)(async (value) => {
    const target = editing;
    setEditing(null);
    if (target === null) return;
    const name = value.trim();
    if (name === "" || name === target.value) return;
    try {
      if (target.kind === "category") {
        await postJson("/api/kb/rename-category", { oldCategory: target.value, newCategory: name });
        setView({ kind: "root" });
      } else {
        await postJson("/api/kb/rename-file", { source: target.value, newSource: name });
      }
      await refresh();
    } catch (error) {
      window.alert(`\u91CD\u547D\u540D\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [editing, refresh]);
  const moveTo = (0, import_react.useCallback)(async (source, category) => {
    setMoving(null);
    try {
      await postJson("/api/kb/move-file", { source, category });
      await refresh();
    } catch (error) {
      window.alert(`\u79FB\u52A8\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [refresh]);
  const toggleFile = (0, import_react.useCallback)((source) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(source)) next.delete(source);
      else next.add(source);
      return next;
    });
  }, []);
  const deleteFile = (0, import_react.useCallback)(async (source) => {
    if (!window.confirm(`\u5220\u9664\u6587\u4EF6\u300C${source}\u300D\uFF1F\u5176\u6240\u6709\u6761\u76EE\u5C06\u4E00\u5E76\u5220\u9664\u3002`)) return;
    try {
      await postJson("/api/kb/delete-file", { source });
      await refresh();
    } catch (error) {
      window.alert(`\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [refresh]);
  const deleteEntry = (0, import_react.useCallback)(async (id) => {
    if (!window.confirm("\u5220\u9664\u8FD9\u6761\u5185\u5BB9\uFF1F")) return;
    try {
      await postJson("/api/kb/delete-entry", { id });
      await refresh();
    } catch (error) {
      window.alert(`\u5220\u9664\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
  }, [refresh]);
  const runSearch = (0, import_react.useCallback)(async () => {
    if (query.trim() === "") {
      setSearchResults(null);
      return;
    }
    try {
      const data = await getJson(`/api/kb/search?q=${encodeURIComponent(query.trim())}`);
      setSearchResults(data.rows);
    } catch (error) {
      console.error("knowledge-base: search failed", error);
    }
  }, [query]);
  const folders = buildFolders(entries);
  const fullFolders = [];
  for (const category of categories) {
    const existing = folders.find((f) => f.category === category);
    fullFolders.push(existing ?? { category, files: [], count: 0 });
  }
  for (const f of folders) {
    if (!categories.includes(f.category)) fullFolders.push(f);
  }
  const breadcrumbs = [];
  if (view.kind === "category") {
    breadcrumbs.push({
      label: view.category,
      onClick: () => setView({ kind: "category", category: view.category }),
      current: true
    });
  }
  const currentFiles = view.kind === "category" ? fullFolders.find((f) => f.category === view.category)?.files ?? [] : [];
  const categoryEntries = view.kind === "category" ? entries.filter((e) => e.category === view.category) : [];
  const isRoot = view.kind === "root";
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "div",
    {
      className: "kb-panel",
      style: {
        maxWidth: "var(--dsh-chat-content-width)",
        width: "100%",
        margin: "0 auto",
        padding: "20px 24px",
        color: "var(--dsw-alias-label-primary)"
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("style", { children: panelCss }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...card, marginBottom: 14 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: heading, children: "\u77E5\u8BC6\u5E93" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: sub, children: "\u652F\u6301 md / txt / json / yml / csv / docx / xlsx / doc / xls / pdf\uFF0C\u65E0\u5927\u5C0F\u9650\u5236\uFF1B \u6587\u4EF6\u6309\u7AE0\u8282\u5207\u5757\uFF0C\u540C\u540D\u91CD\u5BFC = \u8986\u76D6\u66F4\u65B0\u3002\u6574\u4E2A\u6587\u4EF6\u5939\u53EF\u5728\u63D2\u4EF6\u914D\u7F6E\u7684 folders \u4E2D\u63A5\u5165\u81EA\u52A8\u540C\u6B65\u3002" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "div",
            {
              style: dropZone,
              onClick: () => fileInput.current?.click(),
              children: importing ? importingLabel : "\u70B9\u51FB\u9009\u62E9\u6587\u4EF6\uFF08\u53EF\u591A\u9009\uFF09"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "input",
            {
              ref: fileInput,
              type: "file",
              multiple: true,
              style: { display: "none" },
              onChange: (e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) void importFiles(files);
                e.target.value = "";
              }
            }
          ),
          lastImport !== null && lastImport.imported > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginTop: 10, fontSize: 12.5, color: "var(--dsw-alias-state-success-primary)", background: "var(--dsw-alias-state-success-tertiary)", borderRadius: "var(--dsw-radius-sm)", padding: "8px 12px" }, children: [
            "\u2713 \u5DF2\u5BFC\u5165\u300A",
            lastImport.source,
            "\u300B\uFF1A",
            lastImport.imported,
            " \u4E2A\u6761\u76EE\uFF0C\u5206\u7C7B\u300C",
            lastImport.category,
            "\u300D\uFF08\u53EF\u5728\u76EE\u5F55\u4E2D\u91CD\u547D\u540D / \u79FB\u52A8\uFF09"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8, marginTop: 12, borderTop: "1px solid var(--dsw-alias-border-l1)", paddingTop: 12, alignItems: "center" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: primaryButton, onClick: () => void runClassify(), disabled: classifying, children: classifying ? "AI \u5206\u6790\u4E2D\u2026" : "\u{1F916} AI \u6574\u7406" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, children: "\u5BF9\u672A\u5206\u7C7B\u6587\u4EF6\u81EA\u52A8\u5EFA\u8BAE\u5206\u7C7B / \u6587\u4EF6\u540D / \u6807\u7B7E\uFF0C\u786E\u8BA4\u540E\u5E94\u7528" })
          ] })
        ] }),
        folderStatus !== null && folderStatus.folders.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...card, marginBottom: 14 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: { ...heading, fontSize: 14, margin: 0 }, children: "\u{1F4C2} \u76D1\u63A7\u76EE\u5F55" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, children: [
              folderStatus.sync.watch ? "\u5B9E\u65F6\u76D1\u542C\u4E2D" : "\u4EC5\u5B9A\u65F6\u626B\u63CF",
              folderStatus.sync.rescanMinutes > 0 ? ` \xB7 \u6BCF ${folderStatus.sync.rescanMinutes} \u5206\u949F\u515C\u5E95\u91CD\u626B` : "",
              " \xB7 ",
              folderStatus.office.pythonAvailable ? "Office \u8D70 Python \u89E3\u6790" : "Office \u8D70\u5185\u7F6E\u89E3\u6790"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                style: { ...smallBtn, marginLeft: "auto" },
                onClick: () => void rescanFolders(),
                disabled: rescanning,
                children: rescanning ? "\u540C\u6B65\u4E2D\u2026" : "\u21BB \u7ACB\u5373\u540C\u6B65"
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: folderStatus.folders.map((folder) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.5,
                padding: "7px 10px",
                borderRadius: "var(--dsw-radius-sm)",
                background: "var(--dsw-alias-fill-l1)"
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 600, color: "var(--dsw-alias-label-primary)", flexShrink: 0 }, children: folder.label }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                  "span",
                  {
                    style: {
                      fontSize: 11.5,
                      color: "var(--dsw-alias-label-tertiary)",
                      flex: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    },
                    title: folder.path,
                    children: folder.path
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-secondary)", flexShrink: 0 }, children: [
                  folder.files,
                  " \u4E2A\u6587\u4EF6 \xB7 ",
                  folder.chunks,
                  " \u4E2A\u6761\u76EE"
                ] }),
                folder.error > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: {
                  fontSize: 11,
                  color: "var(--dsw-alias-state-error-primary)",
                  background: "var(--dsw-alias-state-error-tertiary)",
                  borderRadius: 999,
                  padding: "1px 8px",
                  flexShrink: 0
                }, children: [
                  folder.error,
                  " \u4E2A\u5931\u8D25"
                ] }),
                folder.skipped > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: {
                  fontSize: 11,
                  color: "var(--dsw-alias-state-warning-primary)",
                  background: "var(--dsw-alias-state-warning-tertiary)",
                  borderRadius: 999,
                  padding: "1px 8px",
                  flexShrink: 0
                }, children: [
                  folder.skipped,
                  " \u4E2A\u8DF3\u8FC7"
                ] })
              ]
            },
            folder.label
          )) }),
          folderStatus.problems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginTop: 10 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setShowProblems((v) => !v), children: showProblems ? "\u6536\u8D77\u6E05\u5355" : `\u67E5\u770B\u5931\u8D25/\u8DF3\u8FC7\u6E05\u5355\uFF08${folderStatus.problems.length}\uFF09` }),
            showProblems && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }, children: folderStatus.problems.map((problem) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
              "div",
              {
                style: {
                  fontSize: 11.5,
                  padding: "6px 10px",
                  borderRadius: "var(--dsw-radius-sm)",
                  background: problem.status === "error" ? "var(--dsw-alias-state-error-tertiary)" : "var(--dsw-alias-state-warning-tertiary)"
                },
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: {
                    fontWeight: 600,
                    color: problem.status === "error" ? "var(--dsw-alias-state-error-primary)" : "var(--dsw-alias-state-warning-primary)"
                  }, children: problem.source }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { color: "var(--dsw-alias-label-secondary)", marginTop: 2, wordBreak: "break-all" }, children: problem.message ?? problem.status })
                ]
              },
              problem.source
            )) })
          ] })
        ] }),
        suggestions !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...card, border: ".5px solid var(--dsw-alias-state-business-primary)", background: "var(--dsw-alias-state-business-tertiary)", marginBottom: 14 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { fontSize: 13, fontWeight: 600, marginBottom: 8 }, children: '\u{1F916} AI \u5EFA\u8BAE\uFF08\u53EA\u5EFA\u8BAE\uFF0C\u4E0D\u6539\u52A8\uFF1B\u52FE\u9009\u540E\u70B9"\u5E94\u7528"\uFF09' }),
          suggestions.map((s, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: "1px solid var(--dsw-alias-border-l1)", fontSize: 12.5 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "input",
              {
                type: "checkbox",
                checked: accepted.has(i),
                disabled: s.error !== void 0,
                onChange: () => {
                  setAccepted((prev) => {
                    const next = new Set(prev);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    return next;
                  });
                }
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { flex: "0 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: s.source }),
            s.error !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { color: "var(--dsw-alias-state-error-primary)", flex: 1 }, children: [
              "\u26A0\uFE0F ",
              s.error
            ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-tertiary)" }, children: "\u2192" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-link)", fontWeight: 500 }, children: s.category }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { color: "var(--dsw-alias-label-secondary)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
                s.name,
                Array.isArray(s.tags) && s.tags.length > 0 ? ` \xB7 #${s.tags.join(" #")}` : ""
              ] })
            ] })
          ] }, s.source)),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginTop: 10, display: "flex", gap: 8 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", { style: primaryBtn, onClick: () => void applySuggestions(), children: [
              "\u5E94\u7528\u9009\u4E2D\uFF08",
              accepted.size,
              "\uFF09"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setSuggestions(null), children: "\u53D6\u6D88" })
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { ...card, marginBottom: 14 }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "input",
            {
              style: inputStyle,
              placeholder: "\u68C0\u7D22\u77E5\u8BC6\u5E93\u2026\uFF08\u5982\uFF1AISO9001\u3001\u53C2\u6570\u3001\u5B89\u88C5\uFF09",
              value: query,
              onChange: (e) => {
                setQuery(e.target.value);
                setSearchResults(null);
              },
              onKeyDown: (e) => {
                if (e.key === "Enter") void runSearch();
              }
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: primaryButton, onClick: () => void runSearch(), children: "\u68C0\u7D22" }),
          searchResults !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: button, onClick: () => {
            setQuery("");
            setSearchResults(null);
          }, children: "\u8FD4\u56DE\u76EE\u5F55" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: card, children: searchResults === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: breadcrumb, children: [
            !isRoot && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: backBtn, onClick: () => setView({ kind: "root" }), children: "\u2190 \u4E0A\u4E00\u7EA7" }),
            breadcrumbs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-tertiary)" }, children: "/" }),
            breadcrumbs.map((c, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: c.current ? crumbCurrent : crumb, onClick: c.onClick, children: c.label }, i)),
            view.kind === "category" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                style: { ...smallBtn, marginLeft: "auto" },
                onClick: () => setEditing({ kind: "category", value: view.category }),
                children: "\u91CD\u547D\u540D\u5206\u7C7B"
              }
            )
          ] }),
          editing !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "center", padding: "0 0 10px" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "input",
              {
                ref: editInput,
                style: renameInput,
                defaultValue: editing.value,
                onKeyDown: (e) => {
                  if (e.key === "Enter") void submitRename(e.target.value);
                  if (e.key === "Escape") setEditing(null);
                },
                onBlur: (e) => void submitRename(e.target.value)
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: primaryBtn, onClick: (e) => void submitRename(e.target.previousElementSibling ? e.target.previousElementSibling.value : ""), children: "\u786E\u5B9A" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setEditing(null), children: "\u53D6\u6D88" })
          ] }),
          isRoot && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", gap: 8, alignItems: "center", padding: "0 0 10px" }, children: creatingCategory ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "input",
                {
                  ref: createInput,
                  style: renameInput,
                  placeholder: "\u8F93\u5165\u65B0\u76EE\u5F55\u540D\u79F0\uFF0C\u56DE\u8F66\u521B\u5EFA",
                  onKeyDown: (e) => {
                    if (e.key === "Enter") void createCategory(e.target.value);
                    if (e.key === "Escape") setCreatingCategory(false);
                  },
                  onBlur: (e) => void createCategory(e.target.value)
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: primaryBtn, onClick: (e) => void createCategory(e.target.previousElementSibling ? e.target.previousElementSibling.value : ""), children: "\u521B\u5EFA" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setCreatingCategory(false), children: "\u53D6\u6D88" })
            ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setCreatingCategory(true), children: "\uFF0B \u65B0\u5EFA\u76EE\u5F55" }) }),
            fullFolders.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, padding: "8px 0" }, children: "\u77E5\u8BC6\u5E93\u4E3A\u7A7A\uFF0C\u5148\u5BFC\u5165\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6216\u65B0\u5EFA\u4E00\u4E2A\u76EE\u5F55\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: fullFolders.map((folder) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "11px 12px",
                  borderRadius: "var(--dsw-radius-sm)",
                  border: editing !== null && editing.kind === "category" && editing.value === folder.category ? "1px solid var(--dsw-alias-border-selected)" : hoveredFolder === folder.category ? ".5px solid var(--dsw-alias-border-l3)" : ".5px solid transparent",
                  cursor: "pointer",
                  background: hoveredFolder === folder.category ? "var(--dsw-alias-interactive-bg-hover)" : "transparent",
                  transition: "border-color .15s, background .15s",
                  position: "relative"
                },
                onClick: () => setView({ kind: "category", category: folder.category }),
                onMouseEnter: () => setHoveredFolder(folder.category),
                onMouseLeave: () => setHoveredFolder(null),
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 18, flexShrink: 0 }, children: "\u{1F4C1}" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 600, fontSize: 14, color: "var(--dsw-alias-label-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: folder.category }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", marginLeft: 4, flexShrink: 0 }, children: folder.files.length > 0 ? `${folder.files.length} \u4E2A\u6587\u4EF6 \xB7 ${folder.count} \u4E2A\u6761\u76EE` : "\u7A7A\u76EE\u5F55" }),
                  hoveredFolder === folder.category && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginLeft: "auto", display: "flex", gap: 6, flexShrink: 0 }, onClick: (e) => e.stopPropagation(), children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                      "button",
                      {
                        style: { ...smallBtn, padding: "1px 8px", fontSize: 12 },
                        onClick: () => setEditing({ kind: "category", value: folder.category }),
                        title: "\u91CD\u547D\u540D\u76EE\u5F55",
                        children: "\u270F\uFE0F \u91CD\u547D\u540D"
                      }
                    ),
                    folder.files.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                      "button",
                      {
                        style: { ...smallBtn, padding: "1px 8px", fontSize: 12, color: "var(--dsw-alias-state-error-primary)", borderColor: "var(--dsw-alias-state-error-primary)" },
                        onClick: () => void deleteCategory(folder.category),
                        title: "\u5220\u9664\u7A7A\u76EE\u5F55",
                        children: "\u{1F5D1} \u5220\u9664"
                      }
                    )
                  ] })
                ]
              },
              folder.category
            )) })
          ] }),
          view.kind === "category" && (currentFiles.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, padding: "8px 0" }, children: "\u8BE5\u5206\u7C7B\u4E3A\u7A7A\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6, paddingTop: 4 }, children: currentFiles.map((file) => {
            const fileChunks = categoryEntries.filter((e) => (e.source ?? "(\u65E0\u6765\u6E90)") === file.source);
            const collapsed = collapsedFiles?.has(file.source) ?? false;
            return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { border: ".5px solid var(--dsw-alias-border-l1)", borderRadius: "var(--dsw-radius-md)" }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
                "div",
                {
                  style: { display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", cursor: "pointer", borderRadius: "var(--dsw-radius-md)" },
                  onClick: () => toggleFile(file.source),
                  onMouseEnter: (e) => {
                    e.currentTarget.style.background = "var(--dsw-alias-interactive-bg-hover)";
                  },
                  onMouseLeave: (e) => {
                    e.currentTarget.style.background = "transparent";
                  },
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 11, color: "var(--dsw-alias-label-tertiary)", width: 12, flexShrink: 0 }, children: collapsed ? "\u25B8" : "\u25BE" }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: iconSize, children: "\u{1F4C4}" }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 600, fontSize: 13.5, color: "var(--dsw-alias-label-primary)" }, children: file.source }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: meta, children: [
                      fileChunks.length,
                      " \u5757 \xB7 ",
                      file.updatedAt
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: rowActions, onClick: (e) => e.stopPropagation(), children: [
                      moving?.source === file.source && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
                        "select",
                        {
                          autoFocus: true,
                          style: { border: "1px solid var(--dsw-alias-border-l3)", background: "var(--dsw-specific-input-major)", color: "var(--dsw-alias-label-primary)", borderRadius: "var(--dsw-radius-sm)", padding: "2px 6px", fontSize: 11.5 },
                          value: "",
                          onChange: (e) => {
                            if (e.target.value !== "") void moveTo(file.source, e.target.value);
                          },
                          onBlur: () => setMoving(null),
                          children: [
                            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "", disabled: true, children: "\u79FB\u52A8\u5230\u2026" }),
                            categories.filter((c) => c !== view.category).map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: c, children: c }, c))
                          ]
                        }
                      ),
                      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setMoving({ source: file.source }), children: "\u79FB\u52A8\u5230\u2026" }),
                      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: smallBtn, onClick: () => setEditing({ kind: "file", value: file.source }), children: "\u270F\uFE0F \u91CD\u547D\u540D" }),
                      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...smallBtn, color: "var(--dsw-alias-state-error-primary)", borderColor: "var(--dsw-alias-state-error-primary)" }, onClick: () => void deleteFile(file.source), children: "\u{1F5D1} \u5220\u9664" })
                    ] })
                  ]
                }
              ),
              !collapsed && fileChunks.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...row, cursor: "default", paddingLeft: 34, borderTop: "1px solid var(--dsw-alias-border-l1)", borderRadius: 0 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-dimmed)" }, children: "\xB7" }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 500, color: "var(--dsw-alias-label-primary)", flex: "0 1 auto", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.name }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", flex: "1 1 auto", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.summary }),
                  entry.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { display: "inline-block", fontSize: 11, color: "var(--dsw-alias-label-secondary)", background: "var(--dsw-alias-markdown-tag)", borderRadius: 999, padding: "1px 8px", flexShrink: 0 }, children: tag }, tag))
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                  "button",
                  {
                    style: { ...smallBtn, color: "var(--dsw-alias-label-tertiary)", borderColor: "transparent", fontSize: 13, padding: "1px 6px", flexShrink: 0 },
                    title: "\u5220\u9664\u8FD9\u6761\u5185\u5BB9",
                    onClick: (e) => {
                      e.stopPropagation();
                      void deleteEntry(entry.id);
                    },
                    children: "\u2715"
                  }
                )
              ] }, entry.id))
            ] }, file.source);
          }) }))
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", { style: { ...heading, fontSize: 14 }, children: [
              "\u68C0\u7D22\u7ED3\u679C\uFF08",
              searchResults.length,
              "\uFF09"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: button, onClick: () => {
              setQuery("");
              setSearchResults(null);
            }, children: "\u8FD4\u56DE\u76EE\u5F55" })
          ] }),
          searchResults.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...row, cursor: "default" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 8 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-primary)", flex: "0 1 auto", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.name }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { color: "var(--dsw-alias-label-tertiary)", fontSize: 11.5, flexShrink: 0 }, children: [
                entry.category,
                " / ",
                entry.source ?? ""
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.summary })
          ] }, entry.id))
        ] }) })
      ]
    }
  );
}

// src/client/index.ts
var NS = "knowledge.base";
var inject = ["slots", "locale"];
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, {
    zh: { "view.knowledgeBase": "\u77E5\u8BC6\u5E93" },
    en: { "view.knowledgeBase": "Knowledge Base" }
  }), "dsh-knowledge-base: dictionaries");
  const t = ctx.get("locale").bind(NS);
  ctx.slots.inject("conversation.view", () => ctx.slots.register({
    name: "conversation.view",
    id: "knowledge-base",
    order: 30,
    locale: NS,
    label: () => t("view.knowledgeBase")
  }, KnowledgePanel));
}

		return module.exports;
	}
});
//# sourceMappingURL=client.js.map
