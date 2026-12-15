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
var treeRow = {
  display: "flex",
  alignItems: "center",
  gap: 7,
  padding: "5px 8px",
  borderRadius: "var(--dsw-radius-sm)",
  fontSize: 13,
  cursor: "pointer",
  userSelect: "none"
};
var treeChevron = {
  width: 14,
  flexShrink: 0,
  fontSize: 10,
  color: "var(--dsw-alias-label-tertiary)",
  textAlign: "center",
  display: "inline-block"
};
var treeName = {
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap"
};
var treeCount = {
  fontSize: 11,
  color: "var(--dsw-alias-label-tertiary)",
  flexShrink: 0,
  marginLeft: 4
};
function treeIndent(depth) {
  return { paddingLeft: 8 + depth * 18 };
}
function TreeBranch(props) {
  const { nodes, depth, expanded, selected, onToggle, onSelect } = props;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: nodes.map((node) => node.type === "dir" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
      "div",
      {
        style: { ...treeRow, ...treeIndent(depth) },
        onClick: () => onToggle(node.relPath),
        onMouseEnter: (e) => {
          e.currentTarget.style.background = "var(--dsw-alias-interactive-bg-hover)";
        },
        onMouseLeave: (e) => {
          e.currentTarget.style.background = "transparent";
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: treeChevron, children: expanded.has(node.relPath) ? "\u25BE" : "\u25B8" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { flexShrink: 0, fontSize: 13 }, children: "\u{1F4C1}" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { ...treeName, fontWeight: 600 }, title: node.relPath, children: node.name }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: treeCount, children: node.fileCount })
        ]
      }
    ),
    expanded.has(node.relPath) && node.children.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      TreeBranch,
      {
        nodes: node.children,
        depth: depth + 1,
        expanded,
        selected,
        onToggle,
        onSelect
      }
    )
  ] }, `d:${node.relPath}`) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "div",
    {
      style: {
        ...treeRow,
        ...treeIndent(depth),
        background: selected === node.source ? "var(--dsw-alias-interactive-bg-hover)" : "transparent",
        borderLeft: selected === node.source ? "2px solid var(--dsw-alias-border-selected)" : "2px solid transparent"
      },
      onClick: () => onSelect(node.source),
      title: node.summary || node.relPath,
      onMouseEnter: (e) => {
        e.currentTarget.style.background = "var(--dsw-alias-interactive-bg-hover)";
      },
      onMouseLeave: (e) => {
        e.currentTarget.style.background = selected === node.source ? "var(--dsw-alias-interactive-bg-hover)" : "transparent";
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: treeChevron }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { flexShrink: 0, fontSize: 13 }, children: "\u{1F4C4}" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: treeName, children: node.name }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { ...meta, flex: "none" }, children: [
          node.chunks,
          " \u5757"
        ] })
      ]
    },
    `f:${node.source}`
  )) });
}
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
@keyframes kb-spin { to { transform: rotate(360deg) } }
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
async function postJsonExpectAny(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, data };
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
  const [mode, setMode] = (0, import_react.useState)("upload");
  const [treeNodes, setTreeNodes] = (0, import_react.useState)([]);
  const [treeLoading, setTreeLoading] = (0, import_react.useState)(true);
  const [expandedDirs, setExpandedDirs] = (0, import_react.useState)(null);
  const [selectedFile, setSelectedFile] = (0, import_react.useState)(null);
  const [treeChunks, setTreeChunks] = (0, import_react.useState)({});
  const [treeChunksLoading, setTreeChunksLoading] = (0, import_react.useState)(false);
  const [syncStatus, setSyncStatus] = (0, import_react.useState)(null);
  const fileInput = (0, import_react.useRef)(null);
  const editInput = (0, import_react.useRef)(null);
  const createInput = (0, import_react.useRef)(null);
  const loadedSources = (0, import_react.useRef)(/* @__PURE__ */ new Set());
  const readOnly = mode === "mirror";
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
      if (data.mode === "mirror" || data.mode === "upload") setMode(data.mode);
    } catch (error) {
      console.debug("knowledge-base: folders unavailable", error);
    }
  }, []);
  const refreshTree = (0, import_react.useCallback)(async () => {
    try {
      const data = await getJson("/api/kb/tree");
      setTreeNodes(data.tree);
      setExpandedDirs((prev) => {
        if (prev !== null) return prev;
        return new Set(data.tree.map((n) => n.relPath));
      });
      setTreeLoading(false);
      return data;
    } catch (error) {
      console.debug("knowledge-base: tree unavailable", error);
      setTreeLoading(false);
      return null;
    }
  }, []);
  const refreshSyncStatus = (0, import_react.useCallback)(async () => {
    try {
      const data = await getJson("/api/kb/sync-status");
      setSyncStatus(data);
      if (data.mode === "mirror" || data.mode === "upload") setMode(data.mode);
      return data;
    } catch (error) {
      console.debug("knowledge-base: sync-status unavailable", error);
      return null;
    }
  }, []);
  const refreshMode = (0, import_react.useCallback)(async () => {
    try {
      const data = await getJson("/api/kb/settings");
      const value = data.settings?.mode;
      if (value === "mirror" || value === "upload") setMode(value);
    } catch (error) {
      console.debug("knowledge-base: settings unavailable", error);
    }
  }, []);
  (0, import_react.useEffect)(() => {
    void refresh();
  }, [refresh]);
  (0, import_react.useEffect)(() => {
    void refreshFolders();
  }, [refreshFolders]);
  (0, import_react.useEffect)(() => {
    void refreshMode();
  }, [refreshMode]);
  (0, import_react.useEffect)(() => {
    void refreshSyncStatus();
  }, [refreshSyncStatus]);
  (0, import_react.useEffect)(() => {
    if (mode === "mirror") void refreshTree();
  }, [mode, refreshTree]);
  const syncRunning = mode === "mirror" && (syncStatus?.running ?? false);
  (0, import_react.useEffect)(() => {
    if (!syncRunning) return;
    const timer = setInterval(() => {
      void refreshSyncStatus();
      void refreshTree();
      void refresh();
    }, 1200);
    return () => clearInterval(timer);
  }, [syncRunning, refreshSyncStatus, refreshTree, refresh]);
  const wasSyncRunning = (0, import_react.useRef)(false);
  (0, import_react.useEffect)(() => {
    if (wasSyncRunning.current && !syncRunning && mode === "mirror") {
      void refreshTree();
      void refresh();
      void refreshFolders();
    }
    wasSyncRunning.current = syncRunning;
  }, [syncRunning, mode, refreshTree, refresh, refreshFolders]);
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
      await refreshTree();
      await refreshSyncStatus();
    } catch (error) {
      window.alert(`\u540C\u6B65\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRescanning(false);
    }
  }, [refresh, refreshFolders, refreshTree, refreshSyncStatus]);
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
    try {
      const first = await postJsonExpectAny("/api/kb/delete-category", { name });
      if (first.status === 200) {
        await refresh();
        return;
      }
      if (first.status === 404) {
        window.alert(`\u76EE\u5F55\u300C${name}\u300D\u4E0D\u5B58\u5728\uFF08\u53EF\u80FD\u5DF2\u88AB\u5220\u9664\uFF09`);
        await refresh();
        return;
      }
      if (first.status !== 409 || first.data.needsConfirm !== true) {
        window.alert(`\u5220\u9664\u5931\u8D25\uFF1A${first.data.error ?? `HTTP ${first.status}`}`);
        return;
      }
      const entries2 = first.data.entries ?? 0;
      const files = first.data.files ?? 0;
      const monitored = first.data.monitoredFiles ?? 0;
      const extra = monitored > 0 ? `

\u5176\u4E2D ${monitored} \u4E2A\u6587\u4EF6\u6765\u81EA\u76D1\u63A7\u76EE\u5F55\u3002` : "";
      const ok = window.confirm(
        `\u5220\u9664\u76EE\u5F55\u300C${name}\u300D\uFF1F

\u5C06\u540C\u65F6\u5220\u9664 ${files} \u4E2A\u6587\u4EF6\u3001${entries2} \u4E2A\u6761\u76EE\uFF0C\u6B64\u64CD\u4F5C\u4E0D\u53EF\u6062\u590D\u3002${extra}`
      );
      if (!ok) return;
      const second = await postJsonExpectAny(
        "/api/kb/delete-category",
        { name, force: true }
      );
      if (second.status !== 200) {
        window.alert(`\u5220\u9664\u5931\u8D25\uFF1A${second.data.error ?? `HTTP ${second.status}`}`);
        return;
      }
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
  const toggleDir = (0, import_react.useCallback)((relPath) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  }, []);
  const selectTreeFile = (0, import_react.useCallback)(async (source) => {
    setSelectedFile(source);
    if (loadedSources.current.has(source)) return;
    setTreeChunksLoading(true);
    try {
      const data = await getJson(`/api/kb/tree?source=${encodeURIComponent(source)}`);
      loadedSources.current.add(source);
      setTreeChunks((prev) => ({ ...prev, [source]: data.chunks }));
    } catch (error) {
      console.error("knowledge-base: tree chunks failed", error);
      setTreeChunks((prev) => ({ ...prev, [source]: [] }));
    } finally {
      setTreeChunksLoading(false);
    }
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
  const syncProgressWidth = () => {
    const st = syncStatus?.status;
    if (st === null || st === void 0 || st.total <= 0) return "35%";
    const pct = Math.min(100, Math.round(st.done / st.total * 100));
    return `${Math.max(4, pct)}%`;
  };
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
        readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: {
          ...card,
          marginBottom: 14,
          background: "var(--dsw-alias-state-warning-tertiary)",
          border: ".5px solid var(--dsw-alias-state-warning-primary)"
        }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 13 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 16 }, children: "\u{1F512}" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 600, color: "var(--dsw-alias-state-warning-primary)" }, children: "\u6620\u5C04\u6A21\u5F0F \xB7 \u53EA\u8BFB" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, margin: "6px 0 0", color: "var(--dsw-alias-label-secondary)" }, children: "\u77E5\u8BC6\u5E93\u4E25\u683C\u6620\u5C04\u4F60\u914D\u7F6E\u7684\u78C1\u76D8\u6587\u4EF6\u5939\uFF0C\u5185\u5BB9\u7531\u78C1\u76D8\u51B3\u5B9A\u3002 \u8981\u589E\u5220\u6539\u5185\u5BB9\uFF0C\u8BF7\u76F4\u63A5\u4FEE\u6539\u78C1\u76D8\u6587\u4EF6\uFF0C\u7136\u540E\u70B9\u300C\u7ACB\u5373\u540C\u6B65\u300D\uFF08\u6216\u7B49\u81EA\u52A8\u540C\u6B65\uFF09\u3002 \u5982\u9700\u81EA\u5DF1\u7BA1\u7406\u5185\u5BB9\uFF0C\u8BF7\u5728\u8BBE\u7F6E\u91CC\u5207\u6362\u4E3A\u300C\u4E0A\u4F20\u6A21\u5F0F\u300D\u3002" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...card, marginBottom: 14 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: heading, children: "\u77E5\u8BC6\u5E93" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: sub, children: [
            "\u652F\u6301 md / txt / json / yml / csv / docx / xlsx / doc / xls / pdf\uFF0C\u65E0\u5927\u5C0F\u9650\u5236\uFF1B \u6587\u4EF6\u6309\u7AE0\u8282\u5207\u5757\uFF0C\u540C\u540D\u91CD\u5BFC = \u8986\u76D6\u66F4\u65B0\u3002",
            readOnly ? "\u5F53\u524D\u4E3A\u6620\u5C04\u6A21\u5F0F\uFF0C\u5185\u5BB9\u7531\u78C1\u76D8\u76EE\u5F55\u540C\u6B65\u800C\u6765\u3002" : "\u6574\u4E2A\u6587\u4EF6\u5939\u53EF\u5728\u8BBE\u7F6E\u91CC\u63A5\u5165\u81EA\u52A8\u540C\u6B65\u3002"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "div",
            {
              style: readOnly ? { ...dropZone, cursor: "not-allowed", opacity: 0.55 } : dropZone,
              onClick: () => {
                if (!readOnly) fileInput.current?.click();
              },
              title: readOnly ? "\u6620\u5C04\u6A21\u5F0F\u4E0B\u5185\u5BB9\u6765\u81EA\u78C1\u76D8\uFF0C\u4E0D\u652F\u6301\u4E0A\u4F20" : void 0,
              children: importing ? importingLabel : readOnly ? "\u6620\u5C04\u6A21\u5F0F\uFF1A\u5185\u5BB9\u6765\u81EA\u78C1\u76D8\uFF0C\u4E0D\u652F\u6301\u4E0A\u4F20" : "\u70B9\u51FB\u9009\u62E9\u6587\u4EF6\uFF08\u53EF\u591A\u9009\uFF09"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "input",
            {
              ref: fileInput,
              type: "file",
              multiple: true,
              style: { display: "none" },
              disabled: readOnly,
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
          !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8, marginTop: 12, borderTop: "1px solid var(--dsw-alias-border-l1)", paddingTop: 12, alignItems: "center" }, children: [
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
            mode === "mirror" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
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
        suggestions !== null && !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...card, border: ".5px solid var(--dsw-alias-state-business-primary)", background: "var(--dsw-alias-state-business-tertiary)", marginBottom: 14 }, children: [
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
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: card, children: searchResults === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: readOnly ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 13, fontWeight: 600 }, children: "\u76EE\u5F55\u7ED3\u6784" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, children: "\u70B9\u76EE\u5F55\u5C55\u5F00/\u6536\u8D77\uFF0C\u70B9\u6587\u4EF6\u67E5\u770B\u5207\u5757" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...smallBtn, marginLeft: "auto" }, onClick: () => void refreshTree(), children: "\u21BB \u5237\u65B0" })
          ] }),
          syncRunning && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: {
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "9px 12px",
            marginBottom: 10,
            borderRadius: "var(--dsw-radius-sm)",
            background: "var(--dsw-alias-state-warning-tertiary)",
            border: ".5px solid var(--dsw-alias-state-warning-primary)",
            fontSize: 12.5,
            color: "var(--dsw-alias-state-warning-primary)"
          }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { animation: "kb-spin 1s linear infinite", display: "inline-block" }, children: "\u27F3" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { fontWeight: 600 }, children: [
              "\u6B63\u5728\u540C\u6B65",
              syncStatus?.status?.reason ? `\uFF08${syncStatus.status.reason}\uFF09` : "",
              "\u2026"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-secondary)" }, children: (() => {
              const st = syncStatus?.status;
              if (st === null || st === void 0) return `\u5DF2\u5165\u5E93 ${syncStatus?.files ?? 0} \u4E2A\u6587\u4EF6`;
              if (st.total > 0) return `${st.done}/${st.total} \u4E2A\u6587\u4EF6 \xB7 \u65B0\u589E ${st.added} \xB7 \u66F4\u65B0 ${st.updated}${st.failed > 0 ? ` \xB7 \u5931\u8D25 ${st.failed}` : ""}`;
              return `\u5DF2\u5165\u5E93 ${syncStatus?.files ?? 0} \u4E2A\u6587\u4EF6`;
            })() }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: {
              flex: "1 1 120px",
              minWidth: 80,
              height: 6,
              borderRadius: 999,
              background: "var(--dsw-alias-border-l2)",
              overflow: "hidden",
              position: "relative"
            }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: {
              position: "absolute",
              inset: 0,
              width: syncProgressWidth(),
              background: "var(--dsw-alias-state-warning-primary)",
              borderRadius: 999,
              transition: "width .3s"
            } }) })
          ] }),
          treeLoading && treeNodes.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: [
            [0, 1, 2, 3].map((i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { ...treeRow, ...treeIndent(0), background: "var(--dsw-alias-fill-l1)", opacity: 0.6 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: treeChevron, children: "\u25B8" }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { ...treeName, height: 13, background: "var(--dsw-alias-border-l2)", borderRadius: 4, width: `${120 - i * 18}px` } })
            ] }, i)),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, margin: "8px 0 0" }, children: "\u6B63\u5728\u8BFB\u53D6\u76EE\u5F55\u7ED3\u6784\u2026" })
          ] }),
          !treeLoading && treeNodes.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { flex: "1 1 280px", minWidth: 240, maxHeight: "58vh", overflowY: "auto" }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              TreeBranch,
              {
                nodes: treeNodes,
                depth: 0,
                expanded: expandedDirs ?? /* @__PURE__ */ new Set(),
                selected: selectedFile,
                onToggle: toggleDir,
                onSelect: (source) => void selectTreeFile(source)
              }
            ) }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { flex: "1 1 320px", minWidth: 260, borderLeft: ".5px solid var(--dsw-alias-border-l1)", paddingLeft: 14 }, children: selectedFile === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, paddingTop: 6 }, children: "\u4ECE\u5DE6\u4FA7\u9009\u62E9\u4E00\u4E2A\u6587\u4EF6\u67E5\u770B\u5176\u5185\u5BB9\u6761\u76EE\u3002" }) : treeChunksLoading && treeChunks[selectedFile] === void 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, paddingTop: 6 }, children: "\u52A0\u8F7D\u5207\u5757\u4E2D\u2026" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { fontSize: 12.5, fontWeight: 600, marginBottom: 6, wordBreak: "break-all" }, children: [
                "\u{1F4C4} ",
                selectedFile
              ] }),
              (treeChunks[selectedFile] ?? []).length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub }, children: "\u8BE5\u6587\u4EF6\u6CA1\u6709\u53EF\u663E\u793A\u7684\u6761\u76EE\u3002" }) : (treeChunks[selectedFile] ?? []).map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { ...row, cursor: "default", padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1)", borderRadius: 0 }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { flex: 1, minWidth: 0 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "baseline", gap: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { fontWeight: 500, color: "var(--dsw-alias-label-primary)", flex: "0 1 auto", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.name }),
                  entry.tags.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { display: "inline-block", fontSize: 11, color: "var(--dsw-alias-label-secondary)", background: "var(--dsw-alias-markdown-tag)", borderRadius: 999, padding: "1px 8px", flexShrink: 0 }, children: tag }, tag))
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", marginTop: 3, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }, children: entry.summary })
              ] }) }, entry.id))
            ] }) })
          ] }),
          !treeLoading && treeNodes.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { ...sub, padding: "8px 0" }, children: [
            "\u77E5\u8BC6\u5E93\u4E3A\u7A7A\uFF1A\u8BF7\u68C0\u67E5\u76D1\u63A7\u76EE\u5F55\u662F\u5426\u5DF2\u914D\u7F6E\u5E76\u540C\u6B65\u3002",
            syncRunning ? "\uFF08\u6B63\u5728\u540C\u6B65\u4E2D\uFF0C\u7A0D\u5019\u4F1A\u81EA\u52A8\u51FA\u73B0\uFF09" : ""
          ] })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: breadcrumb, children: [
            !isRoot && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: backBtn, onClick: () => setView({ kind: "root" }), children: "\u2190 \u4E0A\u4E00\u7EA7" }),
            breadcrumbs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-tertiary)" }, children: "/" }),
            breadcrumbs.map((c, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: c.current ? crumbCurrent : crumb, onClick: c.onClick, children: c.label }, i)),
            view.kind === "category" && !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
              "button",
              {
                style: { ...smallBtn, marginLeft: "auto" },
                onClick: () => setEditing({ kind: "category", value: view.category }),
                children: "\u91CD\u547D\u540D\u5206\u7C7B"
              }
            )
          ] }),
          editing !== null && !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "center", padding: "0 0 10px" }, children: [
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
            !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", gap: 8, alignItems: "center", padding: "0 0 10px" }, children: creatingCategory ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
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
            fullFolders.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { ...sub, padding: "8px 0" }, children: readOnly ? "\u77E5\u8BC6\u5E93\u4E3A\u7A7A\uFF1A\u8BF7\u68C0\u67E5\u76D1\u63A7\u76EE\u5F55\u662F\u5426\u5DF2\u914D\u7F6E\u5E76\u540C\u6B65\u3002" : "\u77E5\u8BC6\u5E93\u4E3A\u7A7A\uFF0C\u5148\u5BFC\u5165\u4E00\u4E2A\u6587\u4EF6\uFF0C\u6216\u65B0\u5EFA\u4E00\u4E2A\u76EE\u5F55\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: fullFolders.map((folder) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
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
                  !readOnly && hoveredFolder === folder.category && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginLeft: "auto", display: "flex", gap: 6, flexShrink: 0 }, onClick: (e) => e.stopPropagation(), children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                      "button",
                      {
                        style: { ...smallBtn, padding: "1px 8px", fontSize: 12 },
                        onClick: () => setEditing({ kind: "category", value: folder.category }),
                        title: "\u91CD\u547D\u540D\u76EE\u5F55",
                        children: "\u270F\uFE0F \u91CD\u547D\u540D"
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                      "button",
                      {
                        style: { ...smallBtn, padding: "1px 8px", fontSize: 12, color: "var(--dsw-alias-state-error-primary)", borderColor: "var(--dsw-alias-state-error-primary)" },
                        onClick: () => void deleteCategory(folder.category),
                        title: folder.files.length > 0 ? "\u5220\u9664\u76EE\u5F55\uFF08\u5185\u5BB9\u4F1A\u88AB\u4E00\u5E76\u5220\u9664\uFF09" : "\u5220\u9664\u7A7A\u76EE\u5F55",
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
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: rowActions, onClick: (e) => e.stopPropagation(), children: !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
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
                    ] }) })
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
                !readOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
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
        ] }) }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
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
          searchResults.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { ...row, cursor: "default", alignItems: "flex-start" }, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { style: { color: "var(--dsw-alias-label-primary)", flex: "0 1 auto", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.name }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { style: { color: "var(--dsw-alias-label-tertiary)", fontSize: 11.5, flex: "0 1 auto", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, title: `${entry.category} / ${entry.source ?? ""}`, children: [
                entry.category,
                " / ",
                entry.source ?? ""
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, children: entry.summary })
          ] }) }, entry.id))
        ] }) })
      ]
    }
  );
}

// src/client/SettingsPanel.tsx
var import_react3 = require("react");

// src/client/FolderPicker.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
var overlay = {
  position: "fixed",
  inset: 0,
  zIndex: 1e3,
  background: "color-mix(in srgb, var(--dsw-alias-label-primary) 35%, transparent)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 24
};
var dialog = {
  width: "min(720px, 100%)",
  maxHeight: "86vh",
  display: "flex",
  flexDirection: "column",
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-lg)",
  background: "var(--dsw-alias-card-fill)",
  color: "var(--dsw-alias-label-primary)",
  boxShadow: "var(--dsw-shadow-lv1)",
  overflow: "hidden"
};
var header = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "12px 16px",
  borderBottom: ".5px solid var(--dsw-alias-border-l2)"
};
var title = { fontSize: 13.5, fontWeight: 600, flex: 1, minWidth: 0 };
var btn = {
  padding: "5px 12px",
  fontSize: 12,
  cursor: "pointer",
  flexShrink: 0,
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-sm)",
  background: "var(--dsw-alias-fill-l1)",
  color: "var(--dsw-alias-label-primary)"
};
var primaryBtn2 = {
  ...btn,
  background: "var(--dsw-alias-button-primary-fill)",
  color: "var(--dsw-alias-label-primary-foreground)",
  border: ".5px solid var(--dsw-alias-button-primary-fill)"
};
var input = {
  flex: 1,
  minWidth: 0,
  padding: "6px 10px",
  fontSize: 12,
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-sm)",
  background: "var(--dsw-alias-fill-l1)",
  color: "var(--dsw-alias-label-primary)",
  outline: "none",
  fontFamily: "var(--dsw-font-mono, monospace)"
};
var toolbar = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "8px 16px",
  borderBottom: ".5px solid var(--dsw-alias-border-l2)"
};
var crumbBar = {
  display: "flex",
  alignItems: "center",
  gap: 2,
  padding: "6px 16px",
  borderBottom: ".5px solid var(--dsw-alias-border-l2)",
  fontSize: 12,
  overflowX: "auto",
  whiteSpace: "nowrap"
};
var crumb2 = {
  padding: "2px 7px",
  fontSize: 12,
  cursor: "pointer",
  flexShrink: 0,
  border: "none",
  borderRadius: "var(--dsw-radius-sm)",
  background: "transparent",
  color: "var(--dsw-alias-label-secondary)"
};
var crumbActive = {
  ...crumb2,
  background: "var(--dsw-alias-fill-l2)",
  color: "var(--dsw-alias-label-primary)",
  fontWeight: 600
};
var list = {
  flex: 1,
  minHeight: 220,
  overflowY: "auto",
  padding: "6px 8px"
};
var row2 = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "7px 10px",
  borderRadius: "var(--dsw-radius-sm)",
  fontSize: 12.5,
  cursor: "pointer"
};
var footer = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "10px 16px",
  borderTop: ".5px solid var(--dsw-alias-border-l2)"
};
var hoverOn = (e) => {
  e.currentTarget.style.background = "var(--dsw-alias-interactive-bg-hover)";
};
var hoverOff = (e) => {
  e.currentTarget.style.background = "transparent";
};
function buildCrumbs(p) {
  const isWin = /^[A-Za-z]:/.test(p);
  const sep = isWin ? "\\" : "/";
  const root = isWin ? `${p.slice(0, 2)}\\` : "/";
  const rest = isWin ? p.slice(3) : p.slice(1);
  const parts = rest.split(/[\\/]+/).filter(Boolean);
  const crumbs = [{ label: isWin ? root : "/", path: root }];
  let acc = root;
  for (const part of parts) {
    acc = acc === root ? root + part : acc + sep + part;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}
function FolderPicker(props) {
  const { initialPath, onPick, onClose } = props;
  const [data, setData] = (0, import_react2.useState)(null);
  const [loading, setLoading] = (0, import_react2.useState)(false);
  const [error, setError] = (0, import_react2.useState)(null);
  const [drives, setDrives] = (0, import_react2.useState)([]);
  const [pathInput, setPathInput] = (0, import_react2.useState)("");
  const [keyword, setKeyword] = (0, import_react2.useState)("");
  const [searching, setSearching] = (0, import_react2.useState)(false);
  const [searchResults, setSearchResults] = (0, import_react2.useState)(null);
  const [searchError, setSearchError] = (0, import_react2.useState)(null);
  const inSearch = searchResults !== null || searching;
  const load = (0, import_react2.useCallback)(async (dir) => {
    setLoading(true);
    setError(null);
    setSearchResults(null);
    try {
      const res = await fetch(`/api/kb/browse?path=${encodeURIComponent(dir)}`);
      const payload = await res.json();
      if (!res.ok || payload.error !== void 0) {
        setError(payload.error ?? `HTTP ${res.status}`);
        return;
      }
      setData(payload);
      setPathInput(payload.path ?? "");
      if (payload.path === null) setDrives(payload.children);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  (0, import_react2.useEffect)(() => {
    void load(initialPath.trim());
  }, [initialPath, load]);
  (0, import_react2.useEffect)(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/kb/browse?path=");
        const payload = await res.json();
        if (!cancelled && payload.path === null) setDrives(payload.children);
      } catch {
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  (0, import_react2.useEffect)(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (searchResults !== null) setSearchResults(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchResults, onClose]);
  const runSearch = (0, import_react2.useCallback)(async () => {
    const q = keyword.trim();
    const root = data?.path;
    if (q === "" || root == null || root === "" || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/kb/search-dir?q=${encodeURIComponent(q)}&root=${encodeURIComponent(root)}`);
      const payload = await res.json();
      if (!res.ok || payload.error !== void 0) {
        setSearchError(payload.error ?? `HTTP ${res.status}`);
        setSearchResults(null);
      } else {
        setSearchResults(payload);
      }
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : String(e));
      setSearchResults(null);
    } finally {
      setSearching(false);
    }
  }, [keyword, data?.path, searching]);
  const atRoot = data?.parent === null || data?.parent === void 0;
  const canPick = data?.path != null && data.path !== "";
  const currentDrive = data?.path != null && /^[A-Za-z]:/.test(data.path) ? data.path.slice(0, 2).toUpperCase() : null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: overlay, onClick: onClose, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: dialog, onClick: (e) => e.stopPropagation(), children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: header, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: title, children: "\u9009\u62E9\u76D1\u63A7\u76EE\u5F55" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: btn, onClick: onClose, children: "\u53D6\u6D88" })
    ] }),
    drives.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { ...toolbar, gap: 6, padding: "6px 16px" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", flexShrink: 0 }, children: "\u78C1\u76D8" }),
      drives.map((d) => {
        const letter = d.path.slice(0, 1).toUpperCase();
        const active = letter === currentDrive;
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "button",
          {
            style: active ? crumbActive : crumb2,
            onClick: () => {
              void load(d.path);
            },
            disabled: loading || searching,
            children: [
              letter,
              ":"
            ]
          },
          d.path
        );
      })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: toolbar, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "input",
        {
          style: input,
          value: pathInput,
          placeholder: "\u8F93\u5165\u76EE\u5F55\u8DEF\u5F84\uFF0C\u56DE\u8F66\u76F4\u8FBE\uFF08\u5982 E:\\doc\\\u7F51\u7EDC\u5B89\u5168\uFF09",
          spellCheck: false,
          onChange: (e) => setPathInput(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const t = pathInput.trim();
              if (t !== "") void load(t);
            }
          }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          style: btn,
          disabled: loading || pathInput.trim() === "",
          onClick: () => {
            void load(pathInput.trim());
          },
          children: "\u524D\u5F80"
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: crumbBar, children: inSearch ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
        "\u5728 ",
        data?.path ?? "",
        " \u4E2D\u641C\u7D22\u300C",
        keyword.trim(),
        "\u300D"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: crumb2, onClick: () => setSearchResults(null), children: "\u2190 \u9000\u51FA\u641C\u7D22" })
    ] }) : data?.path != null ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { style: crumb2, onClick: () => {
        void load("");
      }, disabled: loading, children: "\u8BA1\u7B97\u673A" }),
      buildCrumbs(data.path).map((c, i, arr) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { display: "flex", alignItems: "center", minWidth: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { color: "var(--dsw-alias-label-tertiary)", flexShrink: 0 }, children: "\u203A" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          "button",
          {
            style: i === arr.length - 1 ? crumbActive : crumb2,
            title: c.path,
            onClick: () => {
              void load(c.path);
            },
            disabled: loading,
            children: c.label
          }
        )
      ] }, c.path))
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" }, children: "\u9009\u62E9\u78C1\u76D8" }) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: toolbar, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "input",
        {
          style: input,
          value: keyword,
          placeholder: "\u641C\u7D22\u5F53\u524D\u76EE\u5F55\u4E0B\u7684\u5B50\u76EE\u5F55\u540D\u79F0\u2026",
          spellCheck: false,
          disabled: !canPick || loading,
          onChange: (e) => setKeyword(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void runSearch();
            }
          }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          style: btn,
          onClick: () => void runSearch(),
          disabled: !canPick || searching || keyword.trim() === "",
          children: searching ? "\u641C\u7D22\u4E2D\u2026" : "\u641C\u7D22"
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: list, children: [
      (loading || searching) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { padding: "24px 12px", fontSize: 12.5, color: "var(--dsw-alias-label-tertiary)", textAlign: "center" }, children: searching ? "\u641C\u7D22\u76EE\u5F55\u2026" : "\u8BFB\u53D6\u76EE\u5F55\u2026" }),
      !loading && error !== null && !inSearch && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { padding: "10px 12px", fontSize: 12.5, color: "var(--dsw-alias-state-error-primary)" }, children: [
        "\u65E0\u6CD5\u8BFB\u53D6\uFF1A",
        error
      ] }),
      searchError !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { padding: "10px 12px", fontSize: 12.5, color: "var(--dsw-alias-state-error-primary)" }, children: [
        "\u641C\u7D22\u5931\u8D25\uFF1A",
        searchError
      ] }),
      !searching && searchResults !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        searchResults.matches.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { padding: "24px 12px", fontSize: 12.5, color: "var(--dsw-alias-label-tertiary)", textAlign: "center" }, children: [
          "\u6CA1\u6709\u540D\u79F0\u5305\u542B\u300C",
          keyword.trim(),
          "\u300D\u7684\u5B50\u76EE\u5F55",
          searchResults.truncated ? "\uFF08\u641C\u7D22\u8303\u56F4\u5DF2\u8FBE\u4E0A\u9650\uFF09" : "",
          "\u3002"
        ] }),
        searchResults.matches.map((m) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "div",
          {
            style: row2,
            onClick: () => {
              void load(m.path);
            },
            onMouseEnter: hoverOn,
            onMouseLeave: hoverOff,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flexShrink: 0 }, children: "\u{1F4C1}" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flexShrink: 0, fontWeight: 600 }, children: m.name }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, title: m.path, children: m.path.slice(0, m.path.length - m.name.length - 1) })
            ]
          },
          m.path
        )),
        searchResults.truncated && searchResults.matches.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { padding: "8px 12px", fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, children: [
          "\u7ED3\u679C\u8FC7\u591A\u6216\u76EE\u5F55\u8FC7\u6DF1\uFF0C\u4EC5\u5217\u51FA\u524D ",
          searchResults.matches.length,
          " \u6761\u3002"
        ] })
      ] }),
      !loading && !inSearch && error === null && data !== null && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        data.children.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { padding: "24px 12px", fontSize: 12.5, color: "var(--dsw-alias-label-tertiary)", textAlign: "center" }, children: data.path === null ? "\u6CA1\u6709\u53EF\u7528\u7684\u78C1\u76D8\u3002" : "\u6CA1\u6709\u5B50\u76EE\u5F55 \u2014\u2014 \u5F53\u524D\u5C31\u662F\u53EF\u9009\u62E9\u7684\u76EE\u5F55\uFF0C\u70B9\u53F3\u4E0B\u89D2\u300C\u9009\u62E9\u6B64\u76EE\u5F55\u300D\u3002" }),
        data.children.map((child) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "div",
          {
            style: row2,
            onClick: () => {
              void load(child.path);
            },
            onMouseEnter: hoverOn,
            onMouseLeave: hoverOff,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flexShrink: 0 }, children: data.path === null ? "\u{1F4BD}" : "\u{1F4C1}" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: child.path, children: child.name })
            ]
          },
          child.path
        )),
        data.hasMore && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { padding: "8px 12px", fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)" }, children: "\u5B50\u76EE\u5F55\u8FC7\u591A\uFF0C\u4EC5\u5217\u51FA\u524D\u4E00\u90E8\u5206\u3002\u53EF\u7528\u4E0A\u65B9\u641C\u7D22\u7F29\u5C0F\u8303\u56F4\u3002" })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: footer, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flex: 1, fontSize: 11.5, color: "var(--dsw-alias-label-tertiary)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: data?.path ?? "", children: canPick ? `\u5C06\u76D1\u63A7\uFF1A${data?.path}` : "\u8BF7\u5148\u8FDB\u5165\u6216\u505C\u7559\u5728\u4E00\u4E2A\u76EE\u5F55" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          style: { ...primaryBtn2, opacity: canPick ? 1 : 0.5 },
          disabled: !canPick,
          onClick: () => {
            if (data?.path != null) onPick(data.path);
          },
          children: "\u9009\u62E9\u6B64\u76EE\u5F55"
        }
      )
    ] })
  ] }) });
}

// src/client/SettingsPanel.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var card2 = {
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-lg)",
  padding: "14px 16px",
  background: "var(--dsw-alias-card-fill)",
  color: "var(--dsw-alias-label-primary)",
  marginBottom: 14
};
var sectionTitle = {
  margin: "0 0 10px",
  fontSize: 13.5,
  fontWeight: 600,
  color: "var(--dsw-alias-label-primary)"
};
var hint = {
  margin: "4px 0 0",
  fontSize: 11.5,
  color: "var(--dsw-alias-label-tertiary)",
  lineHeight: 1.5
};
var fieldRow = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "7px 0"
};
var fieldLabel = {
  fontSize: 12.5,
  color: "var(--dsw-alias-label-primary)",
  minWidth: 150,
  flexShrink: 0
};
var input2 = {
  flex: 1,
  minWidth: 0,
  padding: "6px 10px",
  fontSize: 12.5,
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-sm)",
  background: "var(--dsw-specific-input-major)",
  color: "var(--dsw-alias-label-primary)",
  outline: "none",
  boxSizing: "border-box"
};
var inputError = {
  ...input2,
  border: ".5px solid var(--dsw-alias-state-error-primary)"
};
var errorText = {
  margin: 0,
  fontSize: 11.5,
  color: "var(--dsw-alias-state-error-primary)",
  flexBasis: "100%"
};
var btn2 = {
  padding: "5px 12px",
  fontSize: 12,
  cursor: "pointer",
  border: ".5px solid var(--dsw-alias-border-l2)",
  borderRadius: "var(--dsw-radius-sm)",
  background: "var(--dsw-alias-fill-l1)",
  color: "var(--dsw-alias-label-primary)"
};
var primaryBtn3 = {
  ...btn2,
  background: "var(--dsw-alias-button-primary-fill)",
  color: "var(--dsw-alias-label-primary-foreground)",
  border: ".5px solid var(--dsw-alias-button-primary-fill)"
};
var dangerBtn = {
  ...btn2,
  color: "var(--dsw-alias-state-error-primary)",
  border: ".5px solid var(--dsw-alias-state-error-primary)"
};
var banner = (kind) => ({
  padding: "8px 12px",
  borderRadius: "var(--dsw-radius-sm)",
  fontSize: 12.5,
  marginBottom: 12,
  background: kind === "warn" ? "var(--dsw-alias-state-warning-tertiary)" : kind === "ok" ? "var(--dsw-alias-state-success-tertiary)" : "var(--dsw-alias-state-error-tertiary)",
  color: kind === "warn" ? "var(--dsw-alias-state-warning-primary)" : kind === "ok" ? "var(--dsw-alias-state-success-primary)" : "var(--dsw-alias-state-error-primary)"
});
async function getJson2(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}
async function postJsonExpectAny2(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, data };
}
function formatBytes(bytes) {
  if (bytes === null || bytes <= 0) return "\u2014";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
function SettingsPanel() {
  const [payload, setPayload] = (0, import_react3.useState)(null);
  const [loadError, setLoadError] = (0, import_react3.useState)(null);
  const [draft, setDraft] = (0, import_react3.useState)(null);
  const [errors, setErrors] = (0, import_react3.useState)({});
  const [saving, setSaving] = (0, import_react3.useState)(false);
  const [saveMessage, setSaveMessage] = (0, import_react3.useState)(null);
  const [restartFields, setRestartFields] = (0, import_react3.useState)([]);
  const [maintaining, setMaintaining] = (0, import_react3.useState)(false);
  const [maintenanceResult, setMaintenanceResult] = (0, import_react3.useState)(null);
  const [migrateOnSave, setMigrateOnSave] = (0, import_react3.useState)(false);
  const [pickingIndex, setPickingIndex] = (0, import_react3.useState)(null);
  const load = (0, import_react3.useCallback)(async () => {
    try {
      const data = await getJson2("/api/kb/settings");
      setPayload(data);
      setDraft(data.settings);
      setErrors({});
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, []);
  (0, import_react3.useEffect)(() => {
    void load();
  }, [load]);
  const patch = (0, import_react3.useCallback)((key, value) => {
    setDraft((prev) => prev === null ? prev : { ...prev, [key]: value });
    setErrors((prev) => {
      if (prev[key] === void 0) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setSaveMessage(null);
  }, []);
  const patchNumber = (0, import_react3.useCallback)((key, raw) => {
    const trimmed = raw.trim();
    if (trimmed === "" || !/^-?\d+$/.test(trimmed)) {
      setErrors((prev) => ({ ...prev, [key]: "\u8BF7\u8F93\u5165\u6574\u6570" }));
      return;
    }
    patch(key, Number(trimmed));
  }, [patch]);
  const save = (0, import_react3.useCallback)(async () => {
    if (draft === null) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const result = await postJsonExpectAny2("/api/kb/settings", { settings: draft, migrate: migrateOnSave });
      if (result.status !== 200) {
        const text = result.data.error ?? `HTTP ${result.status}`;
        setSaveMessage({ kind: "error", text });
        return;
      }
      if (result.data.settings !== void 0) {
        setDraft(result.data.settings);
        setPayload((prev) => prev === null ? prev : { ...prev, settings: result.data.settings });
      }
      setRestartFields(result.data.restartRequired === true ? result.data.restartFields ?? [] : []);
      setMigrateOnSave(false);
      setSaveMessage({ kind: "ok", text: "\u5DF2\u4FDD\u5B58" });
    } catch (error) {
      setSaveMessage({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setSaving(false);
    }
  }, [draft, migrateOnSave]);
  const resetToDefaults = (0, import_react3.useCallback)(() => {
    if (payload === null) return;
    setDraft(payload.defaults);
    setErrors({});
    setSaveMessage({ kind: "ok", text: "\u5DF2\u6062\u590D\u9ED8\u8BA4\u503C\uFF08\u5C1A\u672A\u4FDD\u5B58\uFF09" });
  }, [payload]);
  const runMaintenance = (0, import_react3.useCallback)(async (action) => {
    setMaintaining(true);
    setMaintenanceResult(null);
    try {
      const result = await postJsonExpectAny2("/api/kb/maintenance", { action });
      if (result.status !== 200) {
        setMaintenanceResult(`\u5931\u8D25\uFF1A${result.data.error ?? `HTTP ${result.status}`}`);
        return;
      }
      const h = result.data.health;
      if (h === void 0) {
        setMaintenanceResult("\u5B8C\u6210\uFF08\u65E0\u5065\u5EB7\u6570\u636E\u8FD4\u56DE\uFF09");
        return;
      }
      if (action === "rebuild-fts") {
        setMaintenanceResult(
          `\u7D22\u5F15\u5DF2\u91CD\u5EFA\uFF1A${result.data.rebuilt ?? 0} \u6761\u3002\u5F53\u524D\u6761\u76EE ${h.entries}\uFF0C\u7D22\u5F15 ${h.ftsRows}\uFF0C${h.ftsConsistent ? "\u4E00\u81F4 \u2713" : "\u4ECD\u4E0D\u4E00\u81F4 \u2717"}\u3002`
        );
      } else {
        setMaintenanceResult(
          `\u6761\u76EE ${h.entries} \xB7 \u7D22\u5F15 ${h.ftsRows}\uFF08${h.ftsConsistent ? "\u4E00\u81F4 \u2713" : "\u4E0D\u4E00\u81F4 \u2717"}\uFF09 \xB7 \u6587\u4EF6\u72B6\u6001 ${h.fileStates}\uFF08\u5F02\u5E38 ${h.orphanFileStates}\uFF09\xB7 \u5206\u7C7B ${h.categories} \xB7 \u4F53\u79EF ${formatBytes(h.dbSizeBytes)} \xB7 ${h.journalMode}`
        );
      }
      await load();
    } catch (error) {
      setMaintenanceResult(`\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setMaintaining(false);
    }
  }, [load]);
  const updateFolder = (0, import_react3.useCallback)((index, changes) => {
    setDraft((prev) => {
      if (prev === null) return prev;
      const folders = prev.folders.map((f, i) => i === index ? { ...f, ...changes } : f);
      return { ...prev, folders };
    });
    setSaveMessage(null);
  }, []);
  const pickFolder = (0, import_react3.useCallback)((index) => {
    setPickingIndex(index);
  }, []);
  const addFolder = (0, import_react3.useCallback)(() => {
    const newIndex = draft?.folders.length ?? 0;
    setDraft((prev) => prev === null ? prev : { ...prev, folders: [...prev.folders, { path: "", categoryDepth: 1, recursive: true }] });
    setSaveMessage(null);
    pickFolder(newIndex);
  }, [draft, pickFolder]);
  const removeFolder = (0, import_react3.useCallback)((index) => {
    setDraft((prev) => prev === null ? prev : { ...prev, folders: prev.folders.filter((_, i) => i !== index) });
    setSaveMessage(null);
  }, []);
  if (loadError !== null) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { color: "var(--dsw-alias-label-primary)" }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: banner("error"), children: [
        "\u65E0\u6CD5\u8BFB\u53D6\u77E5\u8BC6\u5E93\u914D\u7F6E\uFF1A",
        loadError
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u8BF7\u786E\u8BA4\u77E5\u8BC6\u5E93\u63D2\u4EF6\u7684 Web \u7AEF\u70B9\u5DF2\u6302\u8F7D\uFF08/api/kb/settings \u53EF\u8BBF\u95EE\uFF09\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: btn2, onClick: () => void load(), children: "\u91CD\u8BD5" })
    ] });
  }
  if (payload === null || draft === null) {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { color: "var(--dsw-alias-label-secondary)", fontSize: 13 }, children: "\u52A0\u8F7D\u77E5\u8BC6\u5E93\u914D\u7F6E\u2026" });
  }
  const isMirror = draft.mode === "mirror";
  const limits = payload.limits;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { color: "var(--dsw-alias-label-primary)" }, children: [
    restartFields.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: banner("warn"), children: [
      "\u4EE5\u4E0B\u6539\u52A8\u9700\u8981",
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontWeight: 600 }, children: "\u91CD\u542F DSH" }),
      "\u540E\u751F\u6548\uFF1A",
      restartFields.map((f) => ` ${labelOfField(f)}`).join("\u3001"),
      "\u3002"
    ] }),
    saveMessage !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: banner(saveMessage.kind === "ok" ? "ok" : "error"), children: saveMessage.text }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u4F7F\u7528\u6A21\u5F0F" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        "div",
        {
          style: {
            display: "flex",
            gap: 10,
            padding: "11px 12px",
            cursor: "pointer",
            borderRadius: "var(--dsw-radius-md)",
            marginBottom: 8,
            border: draft.mode === "upload" ? ".5px solid var(--dsw-alias-border-selected)" : ".5px solid var(--dsw-alias-border-l2)",
            background: draft.mode === "upload" ? "var(--dsw-alias-interactive-bg-hover)" : "transparent"
          },
          onClick: () => patch("mode", "upload"),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { type: "radio", checked: draft.mode === "upload", onChange: () => patch("mode", "upload"), style: { marginTop: 3 } }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { flex: 1, minWidth: 0 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 13, fontWeight: 600 }, children: "\u4E0A\u4F20\u6A21\u5F0F\uFF08\u9ED8\u8BA4\uFF09" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: { ...hint, margin: "3px 0 0" }, children: "\u81EA\u5DF1\u4E0A\u4F20\u6587\u4EF6\u3001\u81EA\u5DF1\u7BA1\u7406\u76EE\u5F55\u4E0E\u5185\u5BB9\u3002\u5185\u5BB9\u53EF\u81EA\u7531\u7F16\u8F91\uFF1A\u65B0\u5EFA/\u91CD\u547D\u540D/\u5220\u9664\u76EE\u5F55\u3001 \u79FB\u52A8/\u91CD\u547D\u540D/\u5220\u9664\u6587\u4EF6\u3001\u5220\u9664\u6761\u76EE\u3002\u4E0D\u542F\u52A8\u78C1\u76D8\u626B\u63CF\u3002" })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        "div",
        {
          style: {
            display: "flex",
            gap: 10,
            padding: "11px 12px",
            cursor: "pointer",
            borderRadius: "var(--dsw-radius-md)",
            border: draft.mode === "mirror" ? ".5px solid var(--dsw-alias-border-selected)" : ".5px solid var(--dsw-alias-border-l2)",
            background: draft.mode === "mirror" ? "var(--dsw-alias-interactive-bg-hover)" : "transparent"
          },
          onClick: () => patch("mode", "mirror"),
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { type: "radio", checked: draft.mode === "mirror", onChange: () => patch("mode", "mirror"), style: { marginTop: 3 } }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { flex: 1, minWidth: 0 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 13, fontWeight: 600 }, children: "\u6620\u5C04\u6A21\u5F0F" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: { ...hint, margin: "3px 0 0" }, children: [
                "\u77E5\u8BC6\u5E93\u4E25\u683C\u6620\u5C04\u4F60\u6307\u5B9A\u7684\u6587\u4EF6\u5939\uFF0C\u5185\u5BB9",
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontWeight: 600 }, children: "\u53EA\u8BFB" }),
                "\uFF1A \u76EE\u5F55\u4E0E\u6587\u4EF6\u7ED3\u6784\u7531\u78C1\u76D8\u51B3\u5B9A\uFF0C\u754C\u9762\u4E0A\u4E0D\u63D0\u4F9B\u7F16\u8F91\u5165\u53E3\u3002 \u8981\u6539\u5185\u5BB9\u5C31\u76F4\u63A5\u6539\u78C1\u76D8\u6587\u4EF6\uFF0C\u63D2\u4EF6\u4F1A\u81EA\u52A8\u540C\u6B65\u3002"
              ] })
            ] })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u5207\u6362\u6A21\u5F0F\u9700\u8981\u91CD\u542F DSH \u624D\u751F\u6548\u3002\u5DF2\u6709\u5185\u5BB9\u4E0D\u4F1A\u88AB\u6E05\u7406\u3002" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u5207\u5757\u4E0E\u68C0\u7D22" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5355\u5757\u6700\u5927\u5B57\u7B26\u6570" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.chunkMax !== void 0 ? inputError : input2,
            value: String(draft.chunkMax),
            onChange: (e) => patchNumber("chunkMax", e.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        "\u53C2\u8003\u8303\u56F4 ",
        limits.chunkMax.min,
        "\u2013",
        limits.chunkMax.max,
        "\u3002\u8D85\u957F\u5185\u5BB9\u4F1A\u6309\u6B64\u957F\u5EA6\u5207\u5206\uFF0C\u5F71\u54CD\u6BCF\u6761\u7ED3\u679C\u7684\u7C92\u5EA6\u3002"
      ] }),
      errors.chunkMax !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.chunkMax }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u6700\u5C0F\u5757\u5B57\u7B26\u6570" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.minChunk !== void 0 ? inputError : input2,
            value: String(draft.minChunk),
            onChange: (e) => patchNumber("minChunk", e.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u5C0F\u4E8E\u6B64\u957F\u5EA6\u7684\u76F8\u90BB\u788E\u7247\u4F1A\u88AB\u5408\u5E76\uFF0C\u51CF\u5C11\u96F6\u788E\u6761\u76EE\u3002\u4E0D\u80FD\u8D85\u8FC7\u300C\u5355\u5757\u6700\u5927\u5B57\u7B26\u6570\u300D\u3002" }),
      errors.minChunk !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.minChunk }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u68C0\u7D22\u8FD4\u56DE\u6761\u6570" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.searchLimit !== void 0 ? inputError : input2,
            value: String(draft.searchLimit),
            onChange: (e) => patchNumber("searchLimit", e.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        limits.searchLimit.min,
        "\u2013",
        limits.searchLimit.max,
        "\u3002\u8FC7\u5927\u65F6\u5355\u6B21\u68C0\u7D22\u8FD4\u56DE\u5185\u5BB9\u4F1A\u53D8\u591A\u3002"
      ] }),
      errors.searchLimit !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.searchLimit }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5217\u8868\u6761\u6570\u4E0A\u9650" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.listLimit !== void 0 ? inputError : input2,
            value: String(draft.listLimit),
            onChange: (e) => patchNumber("listLimit", e.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        limits.listLimit.min,
        "\u2013",
        limits.listLimit.max,
        "\u3002"
      ] }),
      errors.listLimit !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.listLimit }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u515C\u5E95\u5206\u7C7B\u540D" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.defaultCategory !== void 0 ? inputError : input2,
            value: draft.defaultCategory,
            onChange: (e) => patch("defaultCategory", e.target.value)
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        "\u672A\u6307\u5B9A\u5206\u7C7B\u7684\u6761\u76EE\u5F52\u5165\u6B64\u5206\u7C7B\u3002\u6700\u591A ",
        limits.defaultCategoryMaxLength,
        " \u4E2A\u5B57\u7B26\u3002"
      ] }),
      errors.defaultCategory !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.defaultCategory })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u76D1\u63A7\u76EE\u5F55" }),
      !isMirror && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: { ...hint, margin: "0 0 8px", color: "var(--dsw-alias-label-secondary)" }, children: "\u5F53\u524D\u662F\u4E0A\u4F20\u6A21\u5F0F\uFF0C\u78C1\u76D8\u76EE\u5F55\u540C\u6B65\u672A\u542F\u7528\u3002\u8981\u542F\u7528\u8BF7\u5148\u628A\u4F7F\u7528\u6A21\u5F0F\u5207\u5230\u300C\u6620\u5C04\u6A21\u5F0F\u300D\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { opacity: isMirror ? 1 : 0.5, pointerEvents: isMirror ? "auto" : "none" }, children: [
        draft.folders.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: { ...hint, margin: "0 0 8px" }, children: "\u8FD8\u6CA1\u6709\u914D\u7F6E\u76EE\u5F55\u3002" }),
        draft.folders.map((folder, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
          "div",
          {
            style: {
              padding: "9px 10px",
              marginBottom: 8,
              border: ".5px solid var(--dsw-alias-border-l2)",
              borderRadius: "var(--dsw-radius-md)",
              background: "var(--dsw-alias-fill-l1)"
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u8DEF\u5F84" }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                  "input",
                  {
                    style: input2,
                    placeholder: "\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u5982 D:/\u6211\u7684\u6587\u6863",
                    value: folder.path,
                    onChange: (e) => updateFolder(index, { path: e.target.value })
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: btn2, onClick: () => pickFolder(index), children: "\u9009\u62E9\u76EE\u5F55\u2026" })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u663E\u793A\u540D" }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                  "input",
                  {
                    style: input2,
                    placeholder: "\u7559\u7A7A\u5219\u7528\u76EE\u5F55\u540D",
                    value: folder.label ?? "",
                    onChange: (e) => updateFolder(index, { label: e.target.value === "" ? void 0 : e.target.value })
                  }
                )
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5B50\u76EE\u5F55\u5C42\u7EA7\uFF08\u5206\u7C7B\u6DF1\u5EA6\uFF09" }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                  "input",
                  {
                    style: input2,
                    value: String(folder.categoryDepth ?? 1),
                    onChange: (e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n)) updateFolder(index, { categoryDepth: Math.max(1, Math.floor(n)) });
                    }
                  }
                )
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { ...fieldRow, gap: 8 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    "input",
                    {
                      type: "checkbox",
                      checked: folder.recursive !== false,
                      onChange: (e) => updateFolder(index, { recursive: e.target.checked })
                    }
                  ),
                  "\u9012\u5F52\u5B50\u76EE\u5F55"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: { ...dangerBtn, marginLeft: "auto" }, onClick: () => removeFolder(index), children: "\u79FB\u9664" })
              ] })
            ]
          },
          index
        )),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: btn2, onClick: addFolder, children: "\uFF0B \u6DFB\u52A0\u76EE\u5F55" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u5206\u7C7B\u7531\u5B50\u76EE\u5F55\u7ED3\u6784\u63A8\u5BFC\uFF08\u5B50\u76EE\u5F55\u5373\u5206\u7C7B\uFF09\uFF1B\u6839\u76EE\u5F55\u4E0B\u7684\u6587\u4EF6\u5F52\u5165\u4EE5\u6587\u4EF6\u5939\u540D\u547D\u540D\u7684\u5206\u7C7B\u3002" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u540C\u6B65\u884C\u4E3A" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { opacity: isMirror ? 1 : 0.5, pointerEvents: isMirror ? "auto" : "none" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: fieldRow, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, cursor: "pointer" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              type: "checkbox",
              checked: draft.sync.watch !== false,
              onChange: (e) => patch("sync", { ...draft.sync, watch: e.target.checked })
            }
          ),
          "\u5B9E\u65F6\u76D1\u542C\u76EE\u5F55\u53D8\u5316"
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5B9A\u65F6\u515C\u5E95\u91CD\u626B\uFF08\u5206\u949F\uFF09" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              style: input2,
              value: String(draft.sync.rescanMinutes ?? 30),
              onChange: (e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) patch("sync", { ...draft.sync, rescanMinutes: Math.max(0, Math.floor(n)) });
              }
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "0 = \u5173\u95ED\u5B9A\u65F6\u626B\u63CF\u3002Windows \u4E0A\u76D1\u542C\u5076\u6709\u4E22\u4E8B\u4EF6\uFF0C\u5EFA\u8BAE\u4FDD\u7559\u4E00\u4E2A\u515C\u5E95\u95F4\u9694\u3002" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5355\u6587\u4EF6\u5927\u5C0F\u4E0A\u9650\uFF08MB\uFF09" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              style: input2,
              value: String(draft.sync.maxFileMB ?? 50),
              onChange: (e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) patch("sync", { ...draft.sync, maxFileMB: Math.max(1, Math.floor(n)) });
              }
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5355\u6B21\u626B\u63CF\u6587\u4EF6\u6570\u4E0A\u9650" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              style: input2,
              value: String(draft.sync.maxFiles ?? 5e3),
              onChange: (e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) patch("sync", { ...draft.sync, maxFiles: Math.max(1, Math.floor(n)) });
              }
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "Python \u8DEF\u5F84" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              style: input2,
              placeholder: "\u7559\u7A7A\u81EA\u52A8\u63A2\u6D4B\uFF08\u7528\u4E8E docx/xlsx \u589E\u5F3A\u89E3\u6790\uFF09",
              value: draft.sync.pythonPath ?? "",
              onChange: (e) => patch("sync", { ...draft.sync, pythonPath: e.target.value })
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
          "\u5F53\u524D Python ",
          payload.python.available ? "\u53EF\u7528 \u2713\uFF08docx/xlsx \u8D70 Python \u89E3\u6790\uFF09" : "\u4E0D\u53EF\u7528\uFF08\u8D70\u5185\u7F6E JS \u89E3\u6790\uFF0C\u80FD\u529B\u7B49\u4EF7\uFF09",
          "\u3002"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u6570\u636E\u5E93\u5B58\u50A8" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u5F53\u524D\u6570\u636E\u5E93" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)", wordBreak: "break-all" }, children: payload.health.dbPath !== "" ? payload.health.dbPath : "\uFF08\u9ED8\u8BA4\u4F4D\u7F6E\uFF09" })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        "\u4F53\u79EF ",
        formatBytes(payload.health.dbSizeBytes),
        " \xB7 \u65E5\u5FD7\u6A21\u5F0F ",
        payload.health.journalMode
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: fieldRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: fieldLabel, children: "\u81EA\u5B9A\u4E49\u8DEF\u5F84" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            style: errors.dbPath !== void 0 ? inputError : input2,
            placeholder: "\u7559\u7A7A\u4F7F\u7528\u9ED8\u8BA4\u4F4D\u7F6E\uFF1B\u586B\u76EE\u5F55\u6216 kk.sqlite \u5B8C\u6574\u8DEF\u5F84",
            value: draft.dbPath,
            onChange: (e) => patch("dbPath", e.target.value)
          }
        )
      ] }),
      errors.dbPath !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: errorText, children: errors.dbPath }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u5FC5\u987B\u662F\u7EDD\u5BF9\u8DEF\u5F84\u3002\u4FEE\u6539\u540E\u52FE\u9009\u4E0B\u65B9\u300C\u8FC1\u79FB\u6570\u636E\u300D\u518D\u4FDD\u5B58\uFF0C\u4F1A\u628A\u73B0\u6709\u6570\u636E\u5E93\u590D\u5236\u5230\u65B0\u4F4D\u7F6E\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: fieldRow, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, cursor: "pointer" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { type: "checkbox", checked: migrateOnSave, onChange: (e) => setMigrateOnSave(e.target.checked) }),
        "\u8FC1\u79FB\u6570\u636E\u5230\u65B0\u8DEF\u5F84\uFF08\u590D\u5236\u73B0\u6709\u6570\u636E\u5E93\uFF1B\u76EE\u6807\u5DF2\u5B58\u5728\u540C\u540D\u6587\u4EF6\u65F6\u4F1A\u88AB\u62D2\u7EDD\uFF09"
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        "\u914D\u7F6E\u4FDD\u5B58\u5728 ",
        payload.settingsFile
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: card2, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { style: sectionTitle, children: "\u7EF4\u62A4" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            style: btn2,
            disabled: maintaining,
            onClick: () => void runMaintenance("health-check"),
            children: maintaining ? "\u6267\u884C\u4E2D\u2026" : "\u5E93\u5065\u5EB7\u68C0\u67E5"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            style: btn2,
            disabled: maintaining,
            onClick: () => void runMaintenance("rebuild-fts"),
            children: maintaining ? "\u6267\u884C\u4E2D\u2026" : "\u91CD\u5EFA\u5168\u6587\u7D22\u5F15"
          }
        )
      ] }),
      maintenanceResult !== null && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: banner("ok"), children: maintenanceResult }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { style: hint, children: [
        "\u6761\u76EE ",
        payload.health.entries,
        " \xB7 \u7D22\u5F15 ",
        payload.health.ftsRows,
        "\uFF08",
        payload.health.ftsConsistent ? "\u4E00\u81F4 \u2713" : "\u4E0D\u4E00\u81F4 \u2717",
        "\uFF09 \xB7 \u6587\u4EF6\u72B6\u6001 ",
        payload.health.fileStates,
        " \xB7 \u5206\u7C7B ",
        payload.health.categories
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { style: hint, children: "\u68C0\u7D22\u7ED3\u679C\u5F02\u5E38\u3001\u6216\u6000\u7591\u7D22\u5F15\u635F\u574F\u65F6\uFF0C\u70B9\u300C\u91CD\u5EFA\u5168\u6587\u7D22\u5F15\u300D\u3002\u7D22\u5F15\u4E0D\u4E00\u81F4\u901A\u5E38\u8868\u73B0\u4E3A \u300C\u6761\u76EE\u660E\u660E\u5728\uFF0C\u5374\u641C\u4E0D\u51FA\u6765\u300D\u3002" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", gap: 8, alignItems: "center", paddingBottom: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: primaryBtn3, disabled: saving, onClick: () => void save(), children: saving ? "\u4FDD\u5B58\u4E2D\u2026" : "\u4FDD\u5B58" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: btn2, disabled: saving, onClick: resetToDefaults, children: "\u6062\u590D\u9ED8\u8BA4\u503C" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { style: btn2, disabled: saving, onClick: () => {
        setDraft(payload.settings);
        setErrors({});
        setSaveMessage(null);
      }, children: "\u653E\u5F03\u6539\u52A8" })
    ] }),
    pickingIndex !== null && draft.folders[pickingIndex] !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      FolderPicker,
      {
        initialPath: draft.folders[pickingIndex]?.path ?? "",
        onClose: () => setPickingIndex(null),
        onPick: (path) => {
          updateFolder(pickingIndex, { path });
          setPickingIndex(null);
        }
      }
    )
  ] });
}
function labelOfField(field) {
  switch (field) {
    case "mode":
      return "\u4F7F\u7528\u6A21\u5F0F";
    case "folders":
      return "\u76D1\u63A7\u76EE\u5F55";
    case "sync":
      return "\u540C\u6B65\u884C\u4E3A";
    case "dbPath":
      return "\u6570\u636E\u5E93\u8DEF\u5F84";
    default:
      return field;
  }
}

// src/client/index.ts
var NS = "knowledge.base";
var inject = ["slots", "locale"];
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, {
    zh: {
      "view.knowledgeBase": "\u77E5\u8BC6\u5E93",
      "settings.title": "\u77E5\u8BC6\u5E93",
      "settings.description": "\u4F7F\u7528\u6A21\u5F0F\u3001\u5207\u5757\u3001\u68C0\u7D22\u3001\u76D1\u63A7\u76EE\u5F55\u4E0E\u5B58\u50A8"
    },
    en: {
      "view.knowledgeBase": "Knowledge Base",
      "settings.title": "Knowledge Base",
      "settings.description": "Mode, chunking, search, watched folders and storage"
    }
  }), "dsh-knowledge-base: dictionaries");
  const t = ctx.get("locale").bind(NS);
  ctx.slots.inject("conversation.view", () => ctx.slots.register({
    name: "conversation.view",
    id: "knowledge-base",
    order: 30,
    locale: NS,
    label: () => t("view.knowledgeBase")
  }, KnowledgePanel));
  ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: "knowledge-base",
    order: 50,
    locale: NS,
    label: () => t("settings.title")
  }, SettingsPanel));
}

		return module.exports;
	}
});
//# sourceMappingURL=client.js.map
