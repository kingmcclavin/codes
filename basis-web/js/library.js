// Library: the top bar, home screen and folders, new-notebook sheet,
// customize / move / rename, search and settings.

import { h, relativeTime, plural, hexToRgba, rgbaToHex, storage } from './util.js';
import { icon } from './icons.js';
import { sheet, askText, confirmDialog, menu, toast, segmented, selectField, swatches, toggle, iconButton, pickFile, saveFile } from './ui.js';
import { store } from './store.js';
import { PAPER_SIZES, TEMPLATES, PAPER_COLORS, LIBRARY_COLORS, sizeFor, makeBackground, makeDocument, makePage, describeSize } from './model.js';
import { renderPageCanvas } from './render.js';
import { importPDF } from './pdf.js';
import { importGoodNotes, ZipReader } from './goodnotes.js';
import { importNotability } from './notability.js';
import { exportBasis, importBasis, isBasisArchive } from './basisfile.js';
import { safeFileName } from './editor.js';
import { calc } from './calc/store.js';
import { formatNumber, prettyMath } from './calc/engine.js';
import { VERSION } from './version.js';
import { searchable } from './recognize.js';
import { cloudSyncGroup } from './syncsettings.js';
import { FEATURES, feature, devUnlocked, unlockDev, lockDev, setFeatureOn } from './features.js';
import { inputLogText, inputLogSize } from './inputlog.js';
import { LIBRARY_ICON_GROUPS, libraryIcon, libraryIconName } from './libicons.js';

// ---------- Tiles ----------

export function docTile(color, iconText, size = 36) {
  const c = color || 'var(--accent)';
  return h('span', { class: 'doc-tile', style: { '--tile': c, width: size + 'px', height: Math.round(size * 1.28) + 'px', fontSize: Math.round(size * 0.42) + 'px' }, 'aria-hidden': 'true' },
    h('span', { class: 'doc-tile-spine' }), h('span', { class: 'doc-tile-icon' }, libraryIcon(iconText, Math.max(9, Math.round(size * 0.5)))));
}

export function folderTile(color, iconText, size = 36) {
  return h('span', { class: 'folder-tile', style: { '--tile': color || 'var(--accent)', width: size + 'px', height: Math.round(size * 0.82) + 'px', fontSize: Math.round(size * 0.36) + 'px' }, 'aria-hidden': 'true' },
    h('span', { class: 'folder-tab' }), h('span', { class: 'folder-body' }, size >= 20 ? libraryIcon(iconText, Math.round(size * (size < 30 ? 0.5 : 0.42))) : null));
}

// ---------- Header: divider tabs ----------

const TAB_ROUTES = { library: 'notes', folder: 'notes', search: 'notes', calculator: 'calculator', formulas: 'formulas', units: 'units', graphs: 'more', history: 'more', ai: 'more' };
const MORE_LABEL = { graphs: 'Graphs', history: 'History', ai: 'AI' };

/** The top bar: wordmark, divider tabs for each section, search, New notebook and Settings. */
export function deskHeader(app) {
  const bar = h('header', { class: 'desk-header' });
  const search = h('input', { class: 'desk-search-input', type: 'search', id: 'desk-search', placeholder: 'Search notes, formulas, units', 'aria-label': 'Search' });
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    app.go({ name: 'search', q: search.value });
  });
  const here = () => (app.route.name === 'folder' ? app.route.folderId ?? null : null);
  const newBtn = h('button', { class: 'btn primary new-btn', 'data-tour': 'new', onclick: () => newNotebookSheet(app, here()) }, icon('plus', 17), h('span', { class: 'new-label' }, 'New notebook'));
  const addMore = h('button', { class: 'btn primary new-more', 'aria-label': 'More ways to add', 'aria-haspopup': 'menu' }, icon('chevronDown', 16));
  addMore.addEventListener('click', () => menu(addMore, [
    { label: 'New Notebook', icon: 'docPlus', hint: 'N', action: () => newNotebookSheet(app, here()) },
    { label: 'New Folder', icon: 'folderPlus', action: () => newFolderAt(app, here()) },
    { label: 'Import PDF…', icon: 'import', action: () => importPDFNotebook(app, here()) },
    { label: 'Import GoodNotes or Notability File…', icon: 'import', action: () => importGoodNotesFiles(app, here()) },
    { label: 'Import Basis Notebook (.basis)…', icon: 'import', action: () => importBasisFiles(app, here()) },
  ], { align: 'end' }));
  const settingsBtn = h('button', { class: 'icon-btn settings-btn', 'aria-label': 'Settings', title: 'Settings', onclick: () => app.go({ name: 'settings' }) }, icon('settings'));
  const tabs = h('nav', { class: 'desk-tabs', 'aria-label': 'Sections' });
  const render = () => {
    const cur = TAB_ROUTES[app.route.name] || null;
    const tab = (id, label, route, extra = {}) => h('button', { class: `desk-tab tab-${id} ${cur === id ? 'on' : ''}`, 'aria-current': cur === id ? 'page' : null, onclick: () => app.go(route), ...extra }, label);
    const toolbox = app.prefs.toolbox !== false;
    const moreItems = [
      toolbox ? { label: 'Graphs', icon: 'graph', action: () => app.go({ name: 'graphs' }) } : null,
      toolbox ? { label: 'History', icon: 'history', action: () => app.go({ name: 'history' }) } : null,
      feature('ai') ? { label: 'AI', icon: 'sparkle', action: () => app.go({ name: 'ai' }) } : null,
    ].filter(Boolean);
    const moreBtn = moreItems.length ? h('button', { class: `desk-tab tab-more ${cur === 'more' ? 'on' : ''}`, 'aria-haspopup': 'menu' }, cur === 'more' ? MORE_LABEL[app.route.name] : 'More', icon('chevronDown', 14)) : null;
    if (feature('ai') && moreBtn) moreBtn.dataset.tour = 'ai';
    moreBtn?.addEventListener('click', () => menu(moreBtn, moreItems));
    tabs.replaceChildren(
      tab('notes', 'Notebooks', { name: 'library' }),
      tab('calculator', 'Calculator', { name: 'calculator' }),
      toolbox ? tab('formulas', 'Formulas', { name: 'formulas' }) : null,
      toolbox ? tab('units', 'Units', { name: 'units' }) : null,
      moreBtn);
    settingsBtn.classList.toggle('on', app.route.name === 'settings');
    if (app.route.name !== 'search') search.value = '';
  };
  bar.append(
    h('button', { class: 'desk-brand', 'aria-label': 'Basis, home', onclick: () => app.go({ name: 'library' }) }, h('span', { class: 'wordmark', role: 'img', 'aria-label': 'Basis' })),
    tabs,
    h('label', { class: 'desk-search' }, icon('search', 17), search),
    h('div', { class: 'new-split' }, newBtn, addMore), settingsBtn);
  bar.render = render;
  render();
  return bar;
}

async function newFolderAt(app, parentId) {
  const name = await askText({ title: 'New Folder', label: 'Name', placeholder: 'Folder name', confirm: 'Create' });
  if (name == null) return;
  const f = await store.createFolder(name, parentId);
  app.go({ name: 'folder', folderId: f.id });
}

// ---------- Covers ----------

const COVERS = ['#2d4466', '#3d5a48', '#6e2f2c', '#33363b', '#b59b74', '#4a3f6b', '#2f5f66'];
const coverColor = (d) => d.color || COVERS[[...(d.id || '')].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % COVERS.length];
const shortTime = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 6) return new Date(t).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

/** A notebook as a clothbound cover with its label; ⋯ for its actions. */
function coverTile(app, d, onMenu) {
  const color = coverColor(d);
  const light = isLightHex(color);
  const more = iconButton('more', `${d.title || 'Untitled'} actions`, (e) => { e.stopPropagation(); onMenu(more, d); }, { cls: 'small cover-more', size: 18 });
  const el = h('div', { class: 'cover-item', draggable: 'true' },
    h('button', { class: `cover ${light ? 'light' : ''}`, style: { '--cover': color }, onclick: () => app.openDocument(d.id), 'aria-label': `Open ${d.title || 'Untitled'}` },
      d.icon ? h('span', { class: 'cover-icon' }, libraryIcon(d.icon, 16)) : null,
      h('span', { class: 'cover-label' }, d.title || 'Untitled')),
    h('span', { class: 'cover-meta mono' }, `${d.pageCount} pp · ${shortTime(d.modifiedAt)}`),
    more);
  el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/basis-item', `doc:${d.id}`));
  return el;
}
function isLightHex(hex) { try { const c = hexToRgba(hex); return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.6; } catch { return false; } }

// ---------- Library (home and folders) ----------

export function libraryScreen(app, folderId) {
  const folder = store.folder(folderId);
  const home = !folder;
  const left = h('div', { class: 'home-main' });
  const aside = home ? h('aside', { class: 'home-aside' }) : null;
  const root = h('section', { class: `screen library desk-library ${home ? 'home' : ''}` }, h('div', { class: 'home-grid' }, left, aside));

  function folderMenu(anchor, f) {
    menu(anchor, [
      { label: 'Rename', icon: 'pencilLine', action: async () => { const n = await askText({ title: 'Rename Folder', value: f.name, confirm: 'Rename' }); if (n?.trim()) store.updateFolder(f.id, { name: n.trim() }); } },
      { label: 'Customize…', icon: 'palette', action: () => customizeSheet({ kind: 'folder', id: f.id }) },
      { label: 'Move to…', icon: 'move', action: () => moveSheet({ kind: 'folder', id: f.id }) },
      'sep',
      { label: 'Delete', icon: 'trash', danger: true, action: async () => {
        const n = store.totalDocumentCount(f.id);
        const ok = await confirmDialog({ title: n ? `Delete “${f.name}” and ${plural(n, 'notebook')}?` : `Delete “${f.name}”?`, message: 'Everything inside it will be deleted. This can’t be undone.', confirm: 'Delete Folder' });
        if (ok) { await store.deleteFolder(f.id); if (app.route.folderId === f.id) app.go({ name: 'library' }); }
      } },
    ], { align: 'end' });
  }

  function docMenu(anchor, d) {
    menu(anchor, [
      { label: 'Open', icon: 'pen', action: () => app.openDocument(d.id) },
      { label: 'Rename', icon: 'pencilLine', action: async () => { const n = await askText({ title: 'Rename Notebook', value: d.title, confirm: 'Rename' }); if (n?.trim()) store.rename(d.id, n.trim()); } },
      { label: 'Customize…', icon: 'palette', action: () => customizeSheet({ kind: 'doc', id: d.id }) },
      { label: 'Move to…', icon: 'move', action: () => moveSheet({ kind: 'doc', id: d.id }) },
      { label: 'Duplicate', icon: 'duplicate', action: () => store.duplicate(d.id) },
      { label: 'Export as Basis Notebook (.basis)', icon: 'export', action: async () => {
        const doc = await store.loadDocument(d.id);
        if (!doc) return;
        toast('Preparing notebook…');
        try { if (saveFile(await exportBasis(doc), `${safeFileName(doc.title)}.basis`)) toast('Notebook exported'); } catch (e) { toast(e.message || 'Export failed.'); }
      } },
      'sep',
      { label: 'Delete', icon: 'trash', danger: true, action: async () => {
        if (await confirmDialog({ title: `Delete “${d.title}”?`, message: 'The notebook and its pages will be deleted. This can’t be undone.' })) { app.tabs.close(d.id, true); await store.deleteDocument(d.id); }
      } },
    ], { align: 'end' });
  }

  function dropOn(el, targetId) {
    el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/basis-item')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', async (e) => {
      el.classList.remove('drop');
      const [kind, id] = (e.dataTransfer.getData('text/basis-item') || '').split(':');
      if (!kind) return;
      e.preventDefault();
      if (kind === 'doc') await store.moveDocument(id, targetId); else if (kind === 'folder' && id !== targetId) await store.moveFolder(id, targetId);
    });
  }

  // "Continue": the last notebook you wrote in, with a picture of that page.
  let continueEl = null;
  function renderContinue() {
    const recent = store.allDocuments().slice().sort((a, b) => b.modifiedAt - a.modifiedAt)[0];
    if (!recent) return null;
    const thumb = h('div', { class: 'continue-thumb' });
    const el = h('div', { class: 'continue' },
      h('button', { class: 'continue-page', onclick: () => app.openDocument(recent.id), 'aria-label': `Continue ${recent.title}` }, thumb),
      h('div', { class: 'continue-text' },
        h('span', { class: 'eyebrow' }, 'Continue'),
        h('h1', {}, recent.title || 'Untitled'),
        h('span', { class: 'mono muted small continue-meta' }, `${plural(recent.pageCount, 'page')} · ${relativeTime(recent.modifiedAt)}`),
        h('button', { class: 'btn outline', onclick: () => app.openDocument(recent.id) }, 'Open', icon('arrowRight', 16))));
    (async () => {
      const doc = await store.loadDocument(recent.id);
      if (!doc) return;
      const i = Math.min(doc.pages.length - 1, Math.max(0, doc.view?.pageIndex ?? 0));
      const page = doc.pages[i];
      el.querySelector('.continue-meta').textContent = `Page ${i + 1} of ${doc.pages.length} · ${relativeTime(recent.modifiedAt)}`;
      try {
        const { preloadAssets } = await import('./render.js');
        await preloadAssets([page]);
        const c = renderPageCanvas(page, (300 / page.w) * Math.min(2, window.devicePixelRatio || 1), 1.5e6);
        c.className = 'continue-canvas';
        thumb.replaceChildren(c);
      } catch { /* the picture is optional */ }
    })();
    return el;
  }

  function render() {
    const f = store.folder(folderId);
    const docs = store.documentsIn(folderId).slice().sort((a, b) => b.modifiedAt - a.modifiedAt);
    const folders = store.subfolders(folderId);
    const parts = [];
    if (home) { continueEl = renderContinue(); if (continueEl) parts.push(continueEl); }
    else {
      const up = h('button', { class: 'btn ghost small up-btn', onclick: () => app.go(f.parentId ? { name: 'folder', folderId: f.parentId } : { name: 'library' }) }, icon('back', 16), store.folder(f.parentId)?.name || 'Notebooks');
      parts.push(h('header', { class: 'screen-header folder-head' },
        h('div', { class: 'title-block' }, up, h('h1', {}, f.name)),
        iconButton('more', 'Folder actions', (e) => folderMenu(e.currentTarget, f))));
    }
    if (!docs.length && !folders.length) {
      parts.push(h('div', { class: 'empty-state' },
        icon(home ? 'pen' : 'folder', 40),
        h('h2', {}, home ? 'No notebooks yet' : 'This folder is empty'),
        h('p', { class: 'muted' }, 'Create a notebook to start writing, or import a PDF to annotate.'),
        h('div', { class: 'row-actions center' },
          h('button', { class: 'btn primary', onclick: () => newNotebookSheet(app, folderId) }, icon('docPlus', 18), 'New Notebook'),
          h('button', { class: 'btn', onclick: () => newFolderAt(app, folderId) }, icon('folderPlus', 18), 'New Folder'))));
    }
    if (docs.length) {
      parts.push(h('div', { class: 'shelf-head' }, h('h2', {}, home ? 'Notebooks' : 'In this folder'), h('span', { class: 'mono muted small' }, plural(docs.length, 'notebook'))));
      parts.push(h('div', { class: 'shelf' }, ...docs.map((d) => coverTile(app, d, docMenu))));
    }
    if (folders.length || (home && docs.length)) {
      const rows = folders.map((sub) => {
        const more = iconButton('more', `${sub.name} actions`, (e) => { e.stopPropagation(); folderMenu(more, sub); }, { cls: 'small' });
        const row = h('div', { class: 'folder-line', draggable: 'true' },
          h('button', { class: 'folder-open', onclick: () => app.go({ name: 'folder', folderId: sub.id }) },
            folderTile(sub.color || '#b59b74', sub.icon, 22), h('span', { class: 'folder-name' }, sub.name), h('span', { class: 'mono muted small' }, String(store.itemCount(sub.id)))),
          more);
        row.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/basis-item', `folder:${sub.id}`));
        dropOn(row, sub.id);
        return row;
      });
      parts.push(h('div', { class: 'folders-block' },
        h('h2', {}, 'Folders'),
        ...rows,
        h('button', { class: 'folder-line add', onclick: () => newFolderAt(app, folderId) }, icon('folderPlus', 18), h('span', {}, 'New folder'))));
    }
    left.replaceChildren(...parts);
    if (aside) aside.replaceChildren(calcCard(app), pinnedCard(app));
  }

  const onChange = () => render();
  store.addEventListener('change', onChange);
  const onCalc = () => { if (aside) aside.replaceChildren(calcCard(app), pinnedCard(app)); };
  if (home) calc.addEventListener('change', onCalc);
  root.cleanup = () => { store.removeEventListener('change', onChange); calc.removeEventListener('change', onCalc); };
  render();
  return root;
}

/** The home screen's calculator: an LCD with the last few results and a line to type into. */
function calcCard(app) {
  const lines = calc.history.slice(0, 4).reverse();
  const lcd = h('div', { class: 'lcd' }, ...(lines.length ? lines.map((r, i) => h('div', { class: `lcd-line ${i === lines.length - 1 ? 'last' : ''}` },
    h('span', { class: 'lcd-expr' }, r.expression ? prettyMath(r.expression) : r.title),
    h('span', { class: 'lcd-val' }, r.results?.[0] ? formatNumber(r.results[0].value) : ''))) : [h('div', { class: 'lcd-line' }, h('span', { class: 'lcd-expr' }, 'Ready'), h('span', { class: 'lcd-val' }, '0'))]));
  const input = h('input', { class: 'calc-line-input', id: 'home-calc', placeholder: 'Type a calculation', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Calculation' });
  const err = h('div', { class: 'calc-line-error', role: 'status' });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    try { calc.evaluate(input.value); input.value = ''; err.textContent = ''; } catch (x) { err.textContent = x.message || 'That doesn’t calculate.'; }
  });
  return h('section', { class: 'calc-card', 'aria-label': 'Calculator' },
    h('div', { class: 'calc-card-head' }, h('button', { class: 'calc-card-title', onclick: () => app.go({ name: 'calculator' }) }, 'Calculator'),
      h('button', { class: 'calc-card-mode mono', title: 'Switch degrees and radians', onclick: () => calc.setAngleMode(calc.angleMode === 'degrees' ? 'radians' : 'degrees') }, calc.angleMode === 'degrees' ? 'DEG' : 'RAD')),
    lcd,
    h('label', { class: 'calc-line' }, input, h('span', { class: 'mono', 'aria-hidden': 'true' }, '=')),
    err);
}

/** Formulas pinned from the Formulas tab. */
function pinnedCard(app) {
  const pins = calc.pinnedFormulas;
  const open = (f) => { storage.set('basis.selectedFormula', f.id); app.go({ name: 'formulas' }); };
  return h('section', { class: 'pinned', 'aria-label': 'Pinned formulas' },
    h('h2', {}, 'Pinned formulas'),
    ...(pins.length ? pins.map((f) => h('button', { class: 'pin-card', onclick: () => open(f) },
      h('span', { class: 'pin-name' }, f.name),
      h('span', { class: 'pin-expr mono' }, (f.expression || '').split('\n')[0])))
      : [h('p', { class: 'muted small' }, 'Pin formulas you use a lot from the ', h('button', { class: 'link-btn', onclick: () => app.go({ name: 'formulas' }) }, 'Formulas'), ' tab, and they’ll wait here.')]));
}

// ---------- New notebook ----------

export function newNotebookSheet(app, folderId, defaults = {}) {
  const last = storage.get('basis.newNotebook', { paper: 'letter', orientation: 'portrait', template: 'ruled', color: 0 });
  const state = { title: '', ...last, cover: null, ...defaults };
  const title = h('input', { class: 'field big', id: 'nn-title', placeholder: 'Untitled', 'aria-label': 'Title' });
  const preview = h('canvas', { class: 'template-preview' });
  const drawPreview = () => {
    const size = sizeFor(PAPER_SIZES.find((p) => p.id === state.paper), state.orientation);
    const c = renderPageCanvas({ w: size.w, h: size.h, background: makeBackground(state.template, PAPER_COLORS[state.color].c), elements: [] }, (220 / Math.max(size.w, size.h)) * 2, 500000);
    preview.width = c.width; preview.height = c.height;
    preview.getContext('2d').drawImage(c, 0, 0);
  };
  const templates = h('div', { class: 'template-grid', role: 'radiogroup', 'aria-label': 'Template' });
  const renderTemplates = () => templates.replaceChildren(...TEMPLATES.map((t) => {
    const c = renderPageCanvas({ w: 120, h: 156, background: { ...makeBackground(t.id, PAPER_COLORS[state.color].c), spacing: t.id === 'engineering' ? 36 : t.spacing * 0.6 }, elements: [] }, 1, 50000);
    c.className = 'template-thumb';
    const on = state.template === t.id;
    const b = h('button', { class: `template-btn ${on ? 'on' : ''}`, role: 'radio', 'aria-checked': String(on) }, c, h('span', {}, t.name));
    b.addEventListener('click', () => { state.template = t.id; renderTemplates(); drawPreview(); });
    return b;
  }));
  const create = async () => {
    const paper = PAPER_SIZES.find((p) => p.id === state.paper);
    const doc = makeDocument({
      title: title.value.trim() || 'Untitled',
      size: sizeFor(paper, state.orientation),
      background: makeBackground(state.template, PAPER_COLORS[state.color].c),
      folderId: folderId ?? null,
      color: state.cover,
    });
    storage.set('basis.newNotebook', { paper: state.paper, orientation: state.orientation, template: state.template, color: state.color });
    await store.saveDocument(doc);
    app.openDocument(doc.id);
  };
  sheet({
    title: 'New Notebook',
    wide: true,
    actions: { confirm: 'Create', onConfirm: () => { create(); return true; } },
    build(body, close) {
      title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { create(); close(true); } });
      renderTemplates();
      body.append(h('div', { class: 'settings-split' },
        h('div', { class: 'settings-form' },
          title,
          h('label', { class: 'form-row', for: 'nn-paper' }, h('span', { class: 'form-label' }, 'Size'),
            selectField('nn-paper', ['Paper', 'Screen', 'Other'].map((cat) => ({ group: cat, options: PAPER_SIZES.filter((p) => p.cat === cat).map((p) => ({ value: p.id, label: `${p.name} · ${p.sub}` })) })), state.paper, (v) => { state.paper = v; drawPreview(); })),
          h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Orientation'), segmented([{ value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }], state.orientation, (v) => { state.orientation = v; drawPreview(); })),
          h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Paper'), segmented(PAPER_COLORS.map((p, i) => ({ value: i, label: p.name })), state.color, (v) => { state.color = v; renderTemplates(); drawPreview(); })),
          h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Template'), templates),
          h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Cover color'), swatches(LIBRARY_COLORS.map((c) => hexToRgba(c)), null, (c) => { state.cover = rgbaToHex(c); }, { custom: false }))),
        h('div', { class: 'settings-preview' }, preview)));
      drawPreview();
    },
  });
}

async function importPDFNotebook(app, folderId, picked) {
  const files = picked || await pickFile('application/pdf', true);
  if (!files.length) return;
  let opened = null;
  for (const file of files) {
    toast(`Importing ${file.name}…`);
    try {
      const pages = await importPDF(file, (n, t) => toast(`Importing page ${n} of ${t}…`));
      const doc = makeDocument({ title: file.name.replace(/\.pdf$/i, ''), size: { w: pages[0].w, h: pages[0].h }, background: makeBackground('blank'), folderId });
      doc.pages = pages.map((p) => makePage({ w: p.w, h: p.h }, { ...makeBackground('blank'), image: p.asset, pdf: p.pdf }));
      await store.saveDocument(doc);
      opened = doc.id;
    } catch (e) {
      toast(e.message || `Couldn’t import ${file.name}.`);
    }
  }
  if (opened) app.openDocument(opened);
}

/** Files dropped on the library (e.g. dragged from the Files app): PDFs become notebooks; notebook files are imported. */
export async function importDroppedFiles(app, files, folderId = null) {
  const ext = (f) => (f.name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const pdfs = files.filter((f) => f.type === 'application/pdf' || ext(f) === 'pdf');
  const basis = files.filter((f) => ext(f) === 'basis');
  const other = files.filter((f) => ['goodnotes', 'note'].includes(ext(f)));
  if (!pdfs.length && !basis.length && !other.length) { toast('Drop a PDF, or a Basis, GoodNotes or Notability file.'); return; }
  if (pdfs.length) await importPDFNotebook(app, folderId, pdfs);
  if (basis.length) await importBasisFiles(app, folderId, basis);
  if (other.length) await importGoodNotesFiles(app, folderId, other);
}

/** Imports .basis notebooks (from this app or the Basis iPad app). */
async function importBasisFiles(app, folderId, picked) {
  const files = picked || await pickFile('', true);
  if (!files.length) return;
  let opened = null, count = 0;
  for (const f of files) {
    const file = f.file || f, parsed = f.json;
    try {
      const json = parsed || JSON.parse(await file.text());
      toast(`Importing ${file.name}…`);
      const doc = await importBasis(json, { folderId, onProgress: (n, t) => toast(`Importing ${file.name}: page ${n} of ${t}…`) });
      await store.saveDocument(doc);
      opened = doc.id;
      count++;
    } catch (e) {
      toast(/JSON|Unexpected/.test(e.message) ? `“${file.name}” isn’t a Basis notebook.` : e.message);
    }
  }
  if (count) toast(`Imported ${plural(count, 'notebook')}`);
  if (files.length === 1 && opened) app.openDocument(opened);
}

/** Converts .goodnotes files into Basis notebooks in this folder. */
export async function importGoodNotesFiles(app, folderId, picked) {
  // No accept filter: iPadOS greys out file types it doesn't know.
  const files = picked || await pickFile('', true);
  if (!files.length) return;
  const lines = [];
  let opened = null;
  for (const file of files) {
    const name = file.name.replace(/\.(goodnotes|note)$/i, '');
    try {
      toast(`Importing ${name}…`);
      // Both are zips: Notability notes hold a Session.plist, GoodNotes files an event log.
      let isNotability = /\.note$/i.test(file.name);
      try { isNotability = [...(await ZipReader.open(new Uint8Array(await file.arrayBuffer()))).entries.keys()].some((n) => /(^|\/)Session\.plist$/.test(n)); } catch { /* reported by the importer */ }
      const r = isNotability
        ? await importNotability(file, { folderId })
        : await importGoodNotes(file, { folderId, onProgress: (n, t) => toast(`Importing ${name}: page ${n} of ${t}…`) });
      await store.saveDocument(r.doc);
      opened = r.doc.id;
      let line = `${name} (${isNotability ? 'Notability' : 'GoodNotes'}): ${plural(r.doc.pages.length, 'page')}, ${plural(r.strokes, 'stroke')}`;
      if (r.images) line += `, ${plural(r.images, 'image')}`;
      if (r.text) line += ', typed text';
      if (r.skipped) line += ` (${plural(r.skipped, 'item')} couldn’t be brought over)`;
      if (r.paperErrors?.length) line += `. The paper on some pages couldn’t be drawn (${r.paperErrors[0]})`;
      lines.push(line);
    } catch (e) {
      lines.push(`${name}: ${e.message || 'couldn’t be imported.'}`);
    }
  }
  sheet({
    title: 'Import',
    className: 'compact',
    build(body, close) {
      body.append(...lines.map((l) => h('p', { class: 'dialog-message' }, l)),
        h('p', { class: 'muted small' }, 'Handwriting comes in as Basis ink you can erase and edit. GoodNotes text boxes and Notability images and audio aren’t imported yet.'),
        h('div', { class: 'dialog-actions' }, h('button', { class: 'btn primary', onclick: () => close(true) }, 'OK')));
    },
  });
  if (files.length === 1 && opened) app.openDocument(opened);
}

// ---------- Customize & move ----------

function customizeSheet(item) {
  const isFolder = item.kind === 'folder';
  const cur = isFolder ? store.folder(item.id) : store.summary(item.id);
  let color = cur?.color || null, ic = cur?.icon || null;
  const previewHost = h('div', { class: 'customize-preview' });
  const renderPreview = () => previewHost.replaceChildren(isFolder ? folderTile(color, ic, 90) : docTile(color, ic, 76));
  ic = libraryIconName(ic);
  const icons = h('div', { class: 'icon-picker' });
  const cell = (x) => {
    const b = h('button', { class: `icon-cell ${ic === x ? 'on' : ''}`, 'aria-label': x || 'No icon', 'aria-pressed': String(ic === x) }, x ? libraryIcon(x, 22) : h('span', { class: 'icon-none' }, 'None'));
    b.addEventListener('click', () => { ic = x; renderIcons(); renderPreview(); });
    return b;
  };
  const renderIcons = () => icons.replaceChildren(
    h('div', { class: 'icon-grid' }, cell(null)),
    ...LIBRARY_ICON_GROUPS.flatMap(([label, names]) => [h('h3', { class: 'icon-group-title' }, label), h('div', { class: 'icon-grid' }, ...names.map(cell))]));
  sheet({
    title: 'Customize',
    actions: {
      confirm: 'Done',
      onConfirm: () => { if (isFolder) store.updateFolder(item.id, { color, icon: ic }); else store.setDocumentAppearance(item.id, color, ic); },
    },
    build(body) {
      renderPreview(); renderIcons();
      const colors = swatches(LIBRARY_COLORS.map((c) => hexToRgba(c)), color ? hexToRgba(color) : null, (c) => { color = rgbaToHex(c); renderPreview(); });
      body.append(previewHost,
        h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Color'), colors, h('button', { class: 'btn ghost small', onclick: () => { color = null; colors.setValue(null); renderPreview(); } }, 'Use accent color')),
        h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Icon'), icons));
    },
  });
}

function moveSheet(item) {
  const excluded = item.kind === 'folder' ? store.descendants(item.id) : new Set();
  const current = item.kind === 'doc' ? store.summary(item.id)?.folderId ?? null : store.folder(item.id)?.parentId ?? null;
  sheet({
    title: 'Move to…',
    build(body, close) {
      const rows = [{ id: null, name: 'All Notes', depth: 0 }];
      const add = (parent, depth) => { for (const f of store.subfolders(parent)) if (!excluded.has(f.id)) { rows.push({ id: f.id, name: f.name, depth, f }); add(f.id, depth + 1); } };
      add(null, 1);
      body.append(h('div', { class: 'list' }, ...rows.map((r) => h('button', { class: 'list-row button', style: { paddingLeft: 12 + r.depth * 18 + 'px' }, onclick: async () => {
        if (item.kind === 'doc') await store.moveDocument(item.id, r.id); else await store.moveFolder(item.id, r.id);
        close(true);
      } }, r.id ? folderTile(r.f.color, r.f.icon, 22) : icon('tray', 20), h('span', { class: 'list-main' }, r.name), r.id === current ? icon('check', 18) : null))));
    },
  });
}

// ---------- Search ----------

export function searchScreen(app) {
  const input = h('input', { class: 'field search big', type: 'search', id: 'global-search', placeholder: 'Search notebooks, typed text, sections, formulas', 'aria-label': 'Search' });
  const results = h('div', { class: 'search-results' });
  const root = h('section', { class: 'screen search-screen' }, h('header', { class: 'screen-header' }, h('h1', {}, 'Search')), input, results);
  if (app.route?.q) input.value = app.route.q;
  const snippet = (text, q) => {
    const i = text.toLowerCase().indexOf(q);
    if (i < 0) return null;
    const s = Math.max(0, i - 40);
    return h('span', { class: 'snippet' }, (s ? '…' : '') + text.slice(s, i), h('mark', {}, text.slice(i, i + q.length)), text.slice(i + q.length, i + q.length + 60) + '…');
  };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { results.replaceChildren(h('p', { class: 'muted' }, 'Search looks through notebook titles, typed text and calculation cards, handwriting that AI has read, PDF text, section names, folders and formulas.')); return; }
    const groups = [];
    const fq = searchable(q).trim();
    const inPages = (d) => (fq ? d.pageText?.find((x) => searchable(x.text).includes(fq)) : null);
    const docs = store.allDocuments().filter((d) => d.title.toLowerCase().includes(q) || d.text?.toLowerCase().includes(q) || d.sections?.some((s) => s.title.toLowerCase().includes(q)) || inPages(d));
    if (docs.length) groups.push(h('h2', { class: 'list-title' }, 'Notebooks'), h('div', { class: 'rows' }, ...docs.map((d) => {
      const sec = d.sections?.find((s) => s.title.toLowerCase().includes(q));
      const typed = d.text?.toLowerCase().includes(q);
      const hit = !sec && !typed ? inPages(d) : null;
      const sub = d.title.toLowerCase().includes(q) ? relativeTime(d.modifiedAt)
        : sec ? `Section “${sec.title}” · page ${sec.page + 1}`
          : typed ? snippet(d.text || '', q)
            : h('span', {}, `Page ${hit.page + 1} · `, snippet(searchable(hit.text), fq));
      return h('div', { class: 'row' }, h('button', { class: 'row-main', onclick: () => app.openDocument(d.id, sec?.page ?? hit?.page) }, docTile(d.color, d.icon, 28),
        h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, d.title), h('span', { class: 'row-sub' }, sub))));
    })));
    const folders = store.folders.filter((f) => f.name.toLowerCase().includes(q));
    if (folders.length) groups.push(h('h2', { class: 'list-title' }, 'Folders'), h('div', { class: 'rows' }, ...folders.map((f) => h('div', { class: 'row' }, h('button', { class: 'row-main', onclick: () => app.go({ name: 'folder', folderId: f.id }) }, folderTile(f.color, f.icon, 28), h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, f.name)))))));
    const formulas = calc.allFormulas.filter((f) => f.name.toLowerCase().includes(q) || f.summary?.toLowerCase().includes(q));
    if (formulas.length) groups.push(h('h2', { class: 'list-title' }, 'Formulas'), h('div', { class: 'rows' }, ...formulas.map((f) => h('div', { class: 'row' }, h('button', { class: 'row-main', onclick: () => { storage.set('basis.selectedFormula', f.id); app.go({ name: 'formulas' }); } }, icon('function', 22), h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, f.name), h('span', { class: 'row-sub' }, `${f.category} · ${f.summary || ''}`)))))));
    results.replaceChildren(...(groups.length ? groups : [h('p', { class: 'muted' }, `Nothing matches “${input.value}”.`)]));
  };
  input.addEventListener('input', render);
  render();
  setTimeout(() => input.focus(), 50);
  return root;
}

// ---------- Settings ----------

// Tapping the version five times asks for the Developer Mode password.
function versionLine() {
  let taps = 0, timer = 0;
  const el = h('p', { class: 'version' }, `Basis Version ${VERSION}`, devUnlocked() ? ' · Developer Mode' : '');
  el.addEventListener('click', async () => {
    clearTimeout(timer);
    timer = setTimeout(() => { taps = 0; }, 1500);
    if (++taps < 5 || devUnlocked()) return;
    taps = 0;
    const password = await askText({ title: 'Developer Mode', label: 'Password', confirm: 'Unlock', type: 'password' });
    if (!password) return;
    try {
      if (await unlockDev(password)) location.reload();
      else toast('That password isn’t right.');
    } catch (e) { toast(e.message); }
  });
  return el;
}

function developerGroup() {
  const entries = Object.entries(FEATURES).filter(([, f]) => f.status !== 'released');
  const label = { testing: 'Testing' };
  return h('div', { class: 'settings-group' },
    h('h2', { class: 'list-title' }, 'Developer Mode'),
    h('p', { class: 'muted' }, 'Features that are still being tested show up on this device only. Switch one off to see Basis as everyone else does.'),
    entries.length
      ? h('div', { class: 'dev-features' }, ...entries.map(([id, f]) => h('div', { class: 'dev-feature' },
        toggle(`dev-${id}`, `${f.name} (${label[f.status] || f.status})`, feature(id), (on) => { setFeatureOn(id, on); location.reload(); }),
        f.note ? h('p', { class: 'muted small' }, f.note) : null)))
      : h('p', { class: 'muted small' }, 'Nothing is in testing right now.'),
    h('p', { class: 'muted small' }, 'Pencil acting up? Reproduce it in a notebook, come back here, and copy the input log to send it along.'),
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn', onclick: async () => {
        if (!inputLogSize()) { toast('Nothing logged yet. Write in a notebook first.'); return; }
        try { await navigator.clipboard.writeText(inputLogText()); toast('Input log copied.'); } catch { saveFile(new Blob([inputLogText()], { type: 'text/plain' }), 'basis-input-log.txt'); }
      } }, 'Copy Input Log'),
      h('button', { class: 'btn', onclick: () => { lockDev(); location.reload(); } }, 'Turn Off Developer Mode')));
}


export function settingsScreen(app) {
  const prefs = app.prefs;
  const accent = swatches(LIBRARY_COLORS.map((c) => hexToRgba(c)), prefs.accent ? hexToRgba(prefs.accent) : null, (c) => app.setPrefs({ accent: rgbaToHex(c) }));
  const theme = segmented([{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], prefs.theme || 'system', (v) => app.setPrefs({ theme: v }));
  const usage = h('span', { class: 'muted' }, 'Calculating…');
  if (navigator.storage?.estimate) navigator.storage.estimate().then((e) => { usage.textContent = `${(e.usage / 1e6).toFixed(1)} MB used`; }).catch(() => { usage.textContent = ''; });
  else usage.textContent = '';
  const root = h('section', { class: 'screen settings-screen' },
    h('header', { class: 'screen-header' }, h('h1', {}, 'Settings')),
    h('div', { class: 'settings-group' },
      h('h2', { class: 'list-title' }, 'Appearance'),
      h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Accent color'), accent, h('button', { class: 'btn ghost small', onclick: () => { app.setPrefs({ accent: null }); accent.setValue(null); } }, 'Use default')),
      h('div', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Theme'), theme),
      toggle('pref-toolbox', 'Show the Formulas, Units, Graphs and History tabs', prefs.toolbox !== false, (on) => { app.setPrefs({ toolbox: on }); app.nav.render(); }),
      h('p', { class: 'muted small' }, 'The Calculator tab always stays.')),
    feature('sync') ? cloudSyncGroup(app) : null,
    h('div', { class: 'settings-group' },
      h('h2', { class: 'list-title' }, 'Your data'),
      h('p', { class: 'muted' }, store.persistent
        ? 'Notebooks are saved in this browser on this device. Make a backup to move them to another browser or keep a copy.'
        : 'This browser isn’t letting Basis save data, so notebooks last only until you close the page. Make a backup before leaving.'),
      h('div', { class: 'form-row inline' }, h('span', {}, `${plural(store.summaries.length, 'notebook')}, ${plural(store.folders.length, 'folder')}`), usage),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn', onclick: async () => {
          toast('Preparing backup…');
          const json = await store.exportBackup({ calculator: calc.exportData() });
          if (saveFile(new Blob([json], { type: 'application/json' }), `Basis Backup ${new Date().toISOString().slice(0, 10)}.json`)) toast('Backup saved');
        } }, icon('export', 18), 'Back Up Everything'),
        h('button', { class: 'btn', onclick: async () => {
          // Any file type: iPadOS greys out types a picker doesn't list.
          // Basis backups (.json) restore; GoodNotes files (zips) import.
          const files = await pickFile('', true);
          if (!files.length) return;
          const goodnotes = [];
          for (const file of files) {
            const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
            if (head[0] === 0x50 && head[1] === 0x4b) { goodnotes.push(file); continue; } // "PK" zip
            try {
              const text = await file.text();
              const json = JSON.parse(text);
              if (isBasisArchive(json)) { await importBasisFiles(app, null, [{ file, json }]); continue; }
              const r = await store.importBackup(text);
              if (r.extra.calculator) calc.importData(r.extra.calculator);
              toast(`Restored ${plural(r.docs, 'notebook')} and ${plural(r.folders, 'folder')}`);
            } catch (e) { toast(/JSON|Unexpected/.test(e.message) ? `“${file.name}” isn’t a file Basis can open.` : e.message); }
          }
          if (goodnotes.length) importGoodNotesFiles(app, null, goodnotes);
        } }, icon('import', 18), 'Restore from Backup…'),
        h('button', { class: 'btn', onclick: () => importGoodNotesFiles(app, null) }, icon('import', 18), 'Import GoodNotes or Notability File…')),
      h('p', { class: 'muted small' }, 'Restore accepts Basis backups (.json), Basis notebooks (.basis), GoodNotes files (.goodnotes) and Notability notes (.note).')),
    h('div', { class: 'settings-group' },
      h('h2', { class: 'list-title' }, 'Help'),
      h('p', { class: 'muted' }, 'Take the tour of Basis again. The notebook tour plays the next time you open a notebook.'),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn', onclick: () => app.showTutorial() }, icon('play', 18), 'Show Tutorial'))),
    h('div', { class: 'settings-group' },
      h('h2', { class: 'list-title' }, 'Shortcuts'),
      h('dl', { class: 'shortcuts' },
        ...[['1 – 6', 'Pen, Highlighter, Eraser, Shapes, Lasso, Text'], ['E', 'Toggle eraser'], ['K', 'Floating calculator'], ['⌘/Ctrl Z', 'Undo (add Shift to redo)'],
          ['⌘/Ctrl C, X, V, D', 'Copy, cut, paste, duplicate selection'], ['Delete', 'Delete selection'], ['⌘/Ctrl + / −', 'Zoom'], ['Space + drag', 'Scroll with a mouse'],
          ['Two fingers', 'Scroll and pinch to zoom'], ['Double-tap', 'Zoom so the page fills the screen edge to edge; again to zoom back'], ['Hold still', 'Snap a pen stroke to a shape'], ['Scribble', 'Scribble fast over ink with the pen to erase it']].flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, v)]))),
    devUnlocked() ? developerGroup() : null,
    versionLine(),
    h('p', { class: 'muted small about' }, `Basis for the web. Pens with pressure and tilt, shape recognition, vector erasing, templates, live calculation cards, formulas and unit conversion. Free forever, no ads, all stored locally.`),
    h('p', { class: 'muted small legal-links' }, h('a', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy Policy'), ' · ', h('a', { href: 'terms.html', target: '_blank', rel: 'noopener' }, 'Terms of Service')),
  );
  return root;
}
