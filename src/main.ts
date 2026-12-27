import './style.css';
import { DEFAULT_PARAMS, type DigitizeParams, type DigitizeResult } from './types';
import { loadSvg, rasterize, type LoadedSvg } from './svg';
import { blockColor, renderTextured, type Finish } from './render/textured';
import { renderPlan } from './render/plan';
import { writeDst } from './export/dst';
import { writeExp } from './export/exp';
import { machineStats, machineStitches } from './export/machine';
import { buildPatchSvg } from './patchSvg';
import { nearestThread } from './threadCharts';
import { profileOf, threadColor as sourceThread } from './profiles';
import { createDigitizer, DEFAULT_PAD_MM } from './digitizer';
import { LIBRARY, cardLabel, cardOf, collectionOrgs, findPatch, isCard, loadPatchSvg, orgsBySector, variantsOf, type ResolvedPatch } from './library';

/** Transparent margin around the art for the merrow lip and shadows. */
const PAD_MM = DEFAULT_PAD_MM;
/** state.source for a library patch: its id survives rebuilds, its hashed asset URL doesn't. */
const LIBRARY_SOURCE = 'library:';
/** CSS px per mm at zoom 1 — every pane shares this so they line up. */
const BASE = 5;
const STORE_KEY = 'patcher:v1';
const SAMPLES = [
  { file: 'city-police.svg', label: 'City police shield' },
  { file: 'state-trooper.svg', label: 'State trooper seal' },
  { file: 'k9-unit.svg', label: 'K-9 unit' },
  { file: 'harbor-patrol.svg', label: 'Harbor patrol' },
  // The forestoval live lettering presets (github.com/ahzs645/forestoval),
  // exported at their defaults with the lettering outlined.
  { file: 'bc-forest-service.svg', label: 'Forest Service', group: 'bc' },
  { file: 'bc-forests.svg', label: 'Forests', group: 'bc' },
  { file: 'bc-forests-wildfire.svg', label: 'Forests · Wildfire Service', group: 'bc' },
  { file: 'bc-long-ministry.svg', label: 'Long ministry', group: 'bc' },
  { file: 'bc-long-wildfire.svg', label: 'Long ministry · Wildfire', group: 'bc' },
  { file: 'bc-airtanker-package.svg', label: 'Airtanker Operations', group: 'bc' },
];
/** Garment backdrops — the patch shown on the fabric it will be sewn to. */
const BACKDROPS: { id: string; label: string; color?: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'navy', label: 'Navy uniform', color: '#1d2a44' },
  { id: 'black', label: 'Tactical black', color: '#1e1f22' },
  { id: 'khaki', label: 'Khaki', color: '#b59f78' },
  { id: 'olive', label: 'Olive drab', color: '#4f5534' },
  { id: 'light', label: 'Light blue shirt', color: '#aebfd6' },
];

type View = 'compare' | 'split' | 'svg' | 'stitched' | 'plan';
const isMobile = () => window.matchMedia('(max-width: 860px)').matches;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const state = {
  svg: null as LoadedSvg | null,
  name: 'patch',
  source: '',
  params: { ...DEFAULT_PARAMS } as DigitizeParams,
  result: null as DigitizeResult | null,
  /** Thread colour overrides keyed by the detected colour. */
  overrides: {} as Record<string, string>,
  view: (isMobile() ? 'compare' : 'split') as View,
  lightDeg: 225,
  finish: 'matte' as Finish,
  backdrop: 'studio',
  chart: 'Brother',
  snap: false,
  zoom: { k: 1, x: 0, y: 0 },
  wipe: 0.5,
  /** null = fully sewn; otherwise the number of needle points shown. */
  simLimit: null as number | null,
  patchSvgUrl: '',
  libraryCollection: 'patches',
  libraryOrg: '',
  useArtworkPalette: true,
};

// ---------------------------------------------------------------- persistence (per-viewer convenience)

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    Object.assign(state.params, p.params ?? {});
    for (const k of ['view', 'lightDeg', 'finish', 'backdrop', 'chart', 'snap', 'source', 'libraryCollection', 'libraryOrg'] as const) {
      if (p[k] !== undefined) (state as Record<string, unknown>)[k] = p[k];
    }
    // Older preferences recorded the open badge but had no badge picker to remember.
    if (!p.libraryCollection && state.source.startsWith(LIBRARY_SOURCE)) {
      const previous = findPatch(state.source.slice(LIBRARY_SOURCE.length));
      if (previous && previous.collection !== 'patches') {
        state.libraryCollection = previous.collection;
        state.libraryOrg = previous.orgId;
      }
    }
  } catch { /* storage unavailable — defaults are fine */ }
}
let saveTimer = 0;
function savePrefs() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      const { params, view, lightDeg, finish, backdrop, chart, snap, source, libraryCollection, libraryOrg } = state;
      localStorage.setItem(STORE_KEY, JSON.stringify({ params, view, lightDeg, finish, backdrop, chart, snap, source, libraryCollection, libraryOrg }));
    } catch { /* ignore */ }
  }, 300);
}

// ---------------------------------------------------------------- worker

const digitizer = createDigitizer();
let jobId = 0;
let readyJob = -1;
let selectionId = 0;
let loadingArtwork = false;

function exportsReady() {
  return !!state.result && readyJob === jobId && !loadingArtwork;
}

function syncExportButtons() {
  const disabled = !exportsReady();
  document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((button) => { button.disabled = disabled; });
}

let digitizeTimer = 0;
function scheduleDigitize(delay = 200) {
  clearTimeout(digitizeTimer);
  const id = ++jobId;
  syncExportButtons();
  digitizeTimer = window.setTimeout(() => runDigitize(id), delay);
  savePrefs();
}

/** What the source photograph shows about the open library patch; null for other artwork. */
const openProfile = () => (state.source.startsWith(LIBRARY_SOURCE) ? profileOf(state.source.slice(LIBRARY_SOURCE.length)) : null);

/** Library palette selection is per artwork, not a persisted global palette. */
function artworkPaletteParams(): Partial<DigitizeParams> {
  const params = openProfile()?.params ?? {};
  return params.fixedPalette?.length ? params : {};
}

async function runDigitize(id: number) {
  if (!state.svg || id !== jobId) return;
  setBusy('Digitizing…');
  showError(null);
  try {
    const raster = await rasterize(state.svg, state.params.widthMm, state.params.pxPerMm, PAD_MM);
    if (id !== jobId) return;
    const profile = state.useArtworkPalette ? artworkPaletteParams() : {};
    const source = openProfile()?.params ?? {};
    const result = await digitizer.digitizeRaster(raster, {
      ...state.params,
      fixedPalette: profile.fixedPalette,
      groundColor: profile.groundColor ?? state.params.groundColor ?? source.groundColor ?? null,
      borderColor: source.borderColor ?? null,
      areas: source.areas,
      fillAngles: { ...source.fillAngles, ...state.params.fillAngles },
    });
    if (id !== jobId) return;
    state.result = result;
    stopPlay();
    state.simLimit = null;
    setBusy('Rendering…');
    await nextFrame();
    if (id !== jobId) return;
    renderAll();
    updatePalette();
    updateDetails();
    updateSim();
    readyJob = id;
    syncExportButtons();
  } catch (err) {
    // A job that was superseded while it ran has nothing to report.
    if (id !== jobId) return;
    console.error(err);
    showError((err as Error).message.split('\n')[0]);
  } finally {
    if (id === jobId) setBusy(null);
  }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

// ---------------------------------------------------------------- colours

function threadColor(detected: string): string {
  if (state.overrides[detected]) return state.overrides[detected];
  const sewn = sourceThread(openProfile(), detected) ?? detected;
  if (state.snap) return nearestThread(sewn, state.chart)?.[0] ?? sewn;
  return sewn;
}
function colors(): string[] {
  return state.result ? state.result.palette.map(threadColor) : [];
}
function borderColor(): string | null {
  const r = state.result;
  if (!r || state.params.border === 'none') return null;
  if (state.params.borderColor) return state.params.borderColor;
  return r.borderColor ? threadColor(r.borderColor) : null;
}

// ---------------------------------------------------------------- rendering

function renderScale(r: DigitizeResult) {
  return (Math.min(16, 3200 / Math.max(r.widthMm, r.heightMm)) * Math.min(2, window.devicePixelRatio || 1)) / 1.4;
}

/** fast = lower resolution, used while scrubbing / playing the sew-out. */
function renderStitched(fast = false) {
  const r = state.result;
  if (!r) return;
  const c = $<HTMLCanvasElement>('stitched');
  renderTextured(r, {
    scale: fast ? Math.min(7, renderScale(r)) : renderScale(r),
    lightDeg: state.lightDeg,
    colors: colors(),
    borderColor: borderColor(),
    limit: state.simLimit ?? undefined,
    dropShadow: true,
    finish: state.finish,
    cloth: openProfile()?.cloth,
  }, c);
  // The compare view shows the same pixels.
  const cmp = $<HTMLCanvasElement>('cmpCanvas');
  cmp.width = c.width;
  cmp.height = c.height;
  cmp.getContext('2d')!.drawImage(c, 0, 0);
}

function renderPlanView(fast = false) {
  const r = state.result;
  if (!r) return;
  renderPlan(r, {
    scale: fast ? Math.min(7, renderScale(r)) : renderScale(r),
    colors: colors(), borderColor: borderColor(), showJumps: true, limit: state.simLimit ?? undefined,
  }, $<HTMLCanvasElement>('plan'));
}

function renderAll() {
  if (!state.result) return;
  renderStitched();
  renderPlanView();
  updatePatchSvg();
  layoutStages();
  updateDoc();
}

function updatePatchSvg() {
  if (!state.svg) return;
  const text = buildPatchSvg(state.svg, state.params, state.result, borderColor(), PAD_MM);
  if (state.patchSvgUrl) URL.revokeObjectURL(state.patchSvgUrl);
  state.patchSvgUrl = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  $<HTMLImageElement>('svgImg').src = state.patchSvgUrl;
  $<HTMLImageElement>('cmpImg').src = state.patchSvgUrl;
}

let recolorRaf = 0;
function scheduleRecolor() {
  cancelAnimationFrame(recolorRaf);
  recolorRaf = requestAnimationFrame(() => {
    renderStitched();
    renderPlanView();
    updatePatchSvg();
    updateDetails();
  });
  savePrefs();
}

// ---------------------------------------------------------------- stage layout, pan / zoom / pinch

/** Design size in mm (art + padding), known before digitizing finishes. */
function designMm(): [number, number] {
  const aspect = state.svg?.aspect ?? 1;
  return [state.params.widthMm + PAD_MM * 2, state.params.widthMm * aspect + PAD_MM * 2];
}

function layoutStages() {
  const [wmm, hmm] = designMm();
  document.querySelectorAll<HTMLElement>('.stage').forEach((s) => {
    s.style.width = `${wmm * BASE}px`;
    s.style.height = `${hmm * BASE}px`;
  });
  applyZoom();
}

function visiblePane(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>('.pane')).find((p) => p.offsetParent) ?? null;
}

function fit() {
  const pane = visiblePane();
  if (!pane || !pane.clientWidth) return;
  const [wmm, hmm] = designMm();
  const k = Math.min(pane.clientWidth / (wmm * BASE), pane.clientHeight / (hmm * BASE)) * 0.9;
  state.zoom = { k, x: (pane.clientWidth - wmm * BASE * k) / 2, y: (pane.clientHeight - hmm * BASE * k) / 2 };
  applyZoom();
}

function applyZoom() {
  const { k, x, y } = state.zoom;
  document.querySelectorAll<HTMLElement>('.stage').forEach((s) => {
    s.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  });
  updateWipe();
}

function zoomAt(px: number, py: number, factor: number) {
  const z = state.zoom;
  const k = Math.max(0.1, Math.min(40, z.k * factor));
  const f = k / z.k;
  state.zoom = { k, x: px - (px - z.x) * f, y: py - (py - z.y) * f };
  applyZoom();
}

function setupPanZoom() {
  document.querySelectorAll<HTMLElement>('.pane').forEach((pane) => {
    pane.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = pane.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });

    // One pointer pans; two pointers pinch-zoom around their midpoint.
    const pts = new Map<number, { x: number; y: number }>();
    let last: { cx: number; cy: number; d: number } | null = null;
    const summary = () => {
      const v = [...pts.values()];
      const rect = pane.getBoundingClientRect();
      const cx = v.reduce((a, p) => a + p.x, 0) / v.length - rect.left;
      const cy = v.reduce((a, p) => a + p.y, 0) / v.length - rect.top;
      const d = v.length > 1 ? Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) : 0;
      return { cx, cy, d };
    };
    pane.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.wipe, .zoom, button')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pane.setPointerCapture(e.pointerId);
      pane.classList.add('dragging');
      last = summary();
    });
    pane.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !last) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const now = summary();
      state.zoom.x += now.cx - last.cx;
      state.zoom.y += now.cy - last.cy;
      if (now.d && last.d) zoomAt(now.cx, now.cy, now.d / last.d);
      else applyZoom();
      last = now;
    });
    const end = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      last = pts.size ? summary() : null;
      if (!pts.size) pane.classList.remove('dragging');
    };
    pane.addEventListener('pointerup', end);
    pane.addEventListener('pointercancel', end);
    pane.addEventListener('dblclick', fit);
  });

  const center = (factor: number) => {
    const pane = visiblePane();
    if (pane) zoomAt(pane.clientWidth / 2, pane.clientHeight / 2, factor);
  };
  $('zoomIn').onclick = () => center(1.4);
  $('zoomOut').onclick = () => center(1 / 1.4);
  $('zoomFit').onclick = fit;
  new ResizeObserver(() => fit()).observe($('panes'));
}

// ---------------------------------------------------------------- compare wipe

function updateWipe() {
  const pane = document.querySelector<HTMLElement>('[data-pane=compare]')!;
  const wipe = $('wipe');
  const px = pane.clientWidth * state.wipe;
  wipe.style.left = `${px}px`;
  wipe.setAttribute('aria-valuenow', String(Math.round(state.wipe * 100)));
  // Clip the embroidered layer to the right of the handle, in stage-local units.
  const [wmm] = designMm();
  const localX = (px - state.zoom.x) / state.zoom.k;
  const pct = Math.max(0, Math.min(100, (localX / (wmm * BASE)) * 100));
  $('cmpCanvas').style.clipPath = `inset(0 0 0 ${pct}%)`;
}

function setupWipe() {
  const wipe = $('wipe');
  const pane = wipe.parentElement!;
  const move = (clientX: number) => {
    const rect = pane.getBoundingClientRect();
    state.wipe = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    updateWipe();
  };
  wipe.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    wipe.setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => move(ev.clientX);
    const up = () => { wipe.removeEventListener('pointermove', mv); wipe.removeEventListener('pointerup', up); };
    wipe.addEventListener('pointermove', mv);
    wipe.addEventListener('pointerup', up);
  });
  wipe.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      state.wipe = Math.max(0, Math.min(1, state.wipe + (e.key === 'ArrowLeft' ? -0.05 : 0.05)));
      updateWipe();
      e.preventDefault();
    }
  });
}

// ---------------------------------------------------------------- sew-out simulator (bastidor-style scrubber)

let playRaf = 0;
function blockColorAt(limit: number): string | null {
  const r = state.result;
  if (!r) return null;
  let acc = 0;
  for (const b of r.blocks) {
    acc += b.points.length / 2;
    if (limit <= acc) return b.kind === 'border' ? borderColor() : colors()[b.paletteIndex] ?? b.color;
  }
  return null;
}

function updateSim() {
  const r = state.result;
  const scrub = $<HTMLInputElement>('scrub');
  if (!r) { $('simCount').textContent = '—'; $('simColor').style.background = 'transparent'; return; }
  const total = r.stitchCount;
  const cur = state.simLimit ?? total;
  scrub.max = String(total);
  scrub.value = String(cur);
  $('simCount').textContent = `${cur.toLocaleString()} / ${total.toLocaleString()}`;
  $('simColor').style.background = blockColorAt(Math.max(1, cur)) ?? 'transparent';
}

function simRender(fast: boolean) {
  if (state.view === 'plan') renderPlanView(fast);
  else renderStitched(fast);
}

function stopPlay() {
  if (!playRaf) return;
  cancelAnimationFrame(playRaf);
  playRaf = 0;
  $('playIcon').setAttribute('d', 'M7 5v14l12-7z');
}

function setupSim() {
  const scrub = $<HTMLInputElement>('scrub');
  let raf = 0;
  scrub.addEventListener('input', () => {
    stopPlay();
    const v = parseInt(scrub.value, 10);
    state.simLimit = v >= (state.result?.stitchCount ?? 0) ? null : v;
    updateSim();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => simRender(true));
  });
  scrub.addEventListener('change', () => simRender(false));

  $('play').onclick = () => {
    const r = state.result;
    if (!r) return;
    if (playRaf) { stopPlay(); simRender(false); return; }
    if (state.view === 'svg') setView('stitched');
    $('playIcon').setAttribute('d', 'M7 5h4v14H7zM13 5h4v14h-4z');
    const total = r.stitchCount;
    let pos = state.simLimit ?? 0;
    if (pos >= total) pos = 0;
    let prev = performance.now();
    const step = (now: number) => {
      const speed = parseFloat($<HTMLSelectElement>('simSpeed').value);
      // A full design takes ~8 s at 1×.
      pos += ((now - prev) / 1000) * (total / 8) * speed;
      prev = now;
      if (pos >= total) {
        state.simLimit = null;
        playRaf = 0;
        $('playIcon').setAttribute('d', 'M7 5v14l12-7z');
        updateSim();
        simRender(false);
        return;
      }
      state.simLimit = Math.floor(pos);
      updateSim();
      simRender(true);
      playRaf = requestAnimationFrame(step);
    };
    playRaf = requestAnimationFrame(step);
  };
}

// ---------------------------------------------------------------- controls

type NumKey = { [K in keyof DigitizeParams]-?: DigitizeParams[K] extends number ? K : never }[keyof DigitizeParams];

const FORMAT: Partial<Record<NumKey | 'lightDeg', (v: number) => string>> = {
  widthMm: (v) => `${v} mm · ${(v / 25.4).toFixed(2)}″`,
  maxColors: (v) => `${v}`,
  colorTolerance: (v) => `${v}`,
  fillSpacingMm: (v) => `${v.toFixed(2)} mm`,
  fillStitchMm: (v) => `${v.toFixed(1)} mm`,
  fillAngleDeg: (v) => `${v}°`,
  satinMaxWidthMm: (v) => (v === 0 ? 'off' : `${v.toFixed(1)} mm`),
  borderWidthMm: (v) => `${v.toFixed(1)} mm`,
  lightDeg: (v) => `${v}°`,
};
const RANGE_KEYS: NumKey[] = ['widthMm', 'maxColors', 'colorTolerance', 'fillSpacingMm', 'fillStitchMm', 'fillAngleDeg', 'satinMaxWidthMm', 'borderWidthMm'];

function syncControls() {
  syncArtworkPalette();
  for (const key of RANGE_KEYS) {
    $<HTMLInputElement>(key).value = String(state.params[key]);
    $(`${key}Out`).textContent = FORMAT[key]!(state.params[key]);
  }
  $<HTMLInputElement>('varyAngles').checked = state.params.varyAngles;
  $<HTMLInputElement>('underlay').checked = state.params.underlay;
  $<HTMLInputElement>('raiseText').checked = state.params.raiseText;
  $<HTMLInputElement>('clothGround').checked = state.params.ground === 'cloth';
  $<HTMLInputElement>('borderAuto').checked = !state.params.borderColor;
  $<HTMLInputElement>('borderColor').disabled = !state.params.borderColor;
  if (state.params.borderColor) $<HTMLInputElement>('borderColor').value = state.params.borderColor;
  $<HTMLInputElement>('lightDeg').value = String(state.lightDeg);
  $('lightDegOut').textContent = FORMAT.lightDeg!(state.lightDeg);
  $<HTMLInputElement>('snapChart').checked = state.snap;
  $<HTMLSelectElement>('chart').value = state.chart;
  document.querySelectorAll<HTMLElement>('[data-seg-sync]').forEach((el) => el.dispatchEvent(new Event('sync')));
  syncSizeChips();
}

function syncArtworkPalette() {
  const palette = artworkPaletteParams().fixedPalette;
  const available = Boolean(palette?.length);
  $('artworkPaletteRow').hidden = !available;
  $<HTMLInputElement>('artworkPalette').checked = available && state.useArtworkPalette;
  for (const key of ['maxColors', 'colorTolerance']) {
    $<HTMLInputElement>(key).disabled = available && state.useArtworkPalette;
  }
}

function bindRange(key: NumKey) {
  const input = $<HTMLInputElement>(key);
  const out = $(`${key}Out`);
  input.addEventListener('input', () => {
    (state.params[key] as number) = parseFloat(input.value);
    out.textContent = FORMAT[key]!(state.params[key]);
    if (key === 'widthMm') { updateSizeInfo(); layoutStages(); fit(); syncSizeChips(); }
    scheduleDigitize(key === 'widthMm' ? 350 : 220);
  });
}

function bindSeg(id: string, get: () => string, set: (v: string) => void) {
  const el = $(id);
  el.dataset.segSync = '';
  const sync = () => el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    const on = b.dataset.v === get();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { set(b.dataset.v!); sync(); }));
  el.addEventListener('sync', sync);
  sync();
}

function setView(v: View) {
  state.view = v;
  $('panes').dataset.view = v;
  $('view').dispatchEvent(new Event('sync'));
  requestAnimationFrame(fit);
  savePrefs();
}

function setTab(tab: string) {
  document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) => {
    b.classList.toggle('on', b.dataset.tab === tab);
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  });
  document.querySelectorAll<HTMLElement>('.panel').forEach((p) => (p.hidden = p.dataset.panel !== tab));
}

function syncSizeChips() {
  document.querySelectorAll<HTMLButtonElement>('#sizePresets button').forEach((b) =>
    b.classList.toggle('on', Math.abs(parseFloat(b.dataset.w!) - state.params.widthMm) < 1));
}

function updateSizeInfo() {
  const [w, h] = [state.params.widthMm, state.params.widthMm * (state.svg?.aspect ?? 1)];
  $('sizeInfo').textContent = `Artwork size ${w.toFixed(0)} × ${h.toFixed(0)} mm (${(w / 25.4).toFixed(2)} × ${(h / 25.4).toFixed(2)} in)`;
}

function updateDoc() {
  $('docName').textContent = state.name;
  const r = state.result;
  const [w, h] = [state.params.widthMm, state.params.widthMm * (state.svg?.aspect ?? 1)];
  $('docMeta').textContent = r
    ? `${w.toFixed(0)} × ${h.toFixed(0)} mm · ${(r.stitchCount / 1000).toFixed(1)}k stitches · ${r.palette.length} artwork ${r.palette.length === 1 ? 'color' : 'colors'}`
    : `${w.toFixed(0)} × ${h.toFixed(0)} mm`;
}

function updatePalette() {
  const r = state.result;
  const ul = $('palette');
  ul.innerHTML = '';
  if (!r) return;
  const order = r.palette.map((_, i) => i).sort((a, b) => r.coverage[b] - r.coverage[a]);
  for (const i of order) {
    const c = r.palette[i];
    const li = document.createElement('li');
    const input = document.createElement('input');
    input.type = 'color';
    input.value = threadColor(c);
    input.setAttribute('aria-label', `Thread color ${i + 1}`);
    const name = document.createElement('span');
    name.className = 'name';
    const pct = document.createElement('span');
    pct.className = 'pct';
    pct.textContent = `${(r.coverage[i] * 100).toFixed(1)}%`;
    const bar = document.createElement('span');
    bar.className = 'bar';
    const fillBar = document.createElement('i');
    bar.append(fillBar);
    const refresh = () => {
      const t = nearestThread(input.value, state.chart);
      name.innerHTML = '';
      const b = document.createElement('b');
      b.textContent = t ? `${t[1]} · ${state.chart} ${t[2]}` : input.value;
      const code = document.createElement('code');
      const raisedNote = !state.params.relief[c] && r.raisedShare[i] > 0.005
        ? ` · lettering raised${r.raisedShare[i] < 0.995 ? ` (${Math.round(r.raisedShare[i] * 100)}%)` : ''}` : '';
      code.textContent = input.value + (state.overrides[c] ? ' · edited' : '') + raisedNote;
      name.append(b, code);
      fillBar.style.width = `${Math.max(2, r.coverage[i] * 100)}%`;
      fillBar.style.background = input.value;
    };
    input.addEventListener('input', () => {
      state.overrides[c] = input.value;
      refresh();
      scheduleRecolor();
    });
    refresh();
    // Raised: sewn as satin on top of the fill around it. Auto raises lettering only.
    const relief = document.createElement('div');
    relief.className = 'seg mini relief';
    relief.setAttribute('aria-label', `Relief for thread ${i + 1}`);
    const current = state.params.relief[c] ?? 'auto';
    for (const [v, label] of [['auto', 'Auto'], ['flat', 'Flat'], ['raised', 'Raised']] as const) {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.classList.toggle('on', v === current);
      btn.setAttribute('aria-pressed', String(v === current));
      btn.onclick = () => {
        const next = { ...state.params.relief };
        if (v === 'auto') delete next[c]; else next[c] = v;
        state.params.relief = next;
        relief.querySelectorAll('button').forEach((x) => {
          x.classList.toggle('on', x === btn);
          x.setAttribute('aria-pressed', String(x === btn));
        });
        scheduleDigitize(0);
      };
      relief.append(btn);
    }
    li.append(input, name, pct, bar, relief);
    ul.append(li);
  }
  if (!state.params.borderColor) $<HTMLInputElement>('borderColor').value = borderColor() ?? '#222222';
}

function machineDesign(result: DigitizeResult): DigitizeResult {
  const options = { colors: colors(), borderColor: borderColor() };
  return { ...result, blocks: result.blocks.map((block, i) => ({ ...block, color: blockColor(result, options, i) })) };
}

function updateDetails() {
  const r = state.result;
  const dl = $('details');
  const ol = $('sequence');
  if (!r) { dl.innerHTML = ''; ol.innerHTML = ''; return; }
  const design = machineDesign(r);
  const st = machineStats(machineStitches(design));
  const threadCount = new Set(design.blocks.map((block) => block.color)).size;
  const areaCm2 = (state.params.widthMm * state.params.widthMm * (state.svg?.aspect ?? 1)) / 100; // bounding box
  const minutes = st.stitches / 800 + st.colorChanges * 0.5; // bastidor sewtime.js
  const fmtTime = (m: number) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min`);
  const rows: [string, string, boolean?][] = [
    ['Stitched size', `${st.widthMm.toFixed(1)} × ${st.heightMm.toFixed(1)} mm`],
    ['Stitches', st.stitches.toLocaleString()],
    ['Colors', `${threadCount}`],
    ['Color changes', `${st.colorChanges}`],
    ['Trims', `${st.trims}`],
    ['Longest stitch', `${st.longestMm.toFixed(1)} mm`, st.longestMm > 12.1],
    ['Density', `${Math.round(st.stitches / areaCm2)} st/cm²`],
    ['Sew time @ 800 spm', fmtTime(minutes)],
  ];
  dl.innerHTML = '';
  for (const [k, v, warn] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    if (warn) dd.className = 'warn';
    dl.append(dt, dd);
  }
  // Thread stops in sewing order (consecutive same-colour blocks merged).
  ol.innerHTML = '';
  let prev = '', count = 0;
  let countEl: HTMLElement | null = null;
  const flush = () => { if (countEl) countEl.textContent = `${count.toLocaleString()} st`; };
  for (const b of design.blocks) {
    const hex = b.color;
    if (hex !== prev) {
      flush();
      prev = hex;
      count = 0;
      const t = nearestThread(hex, state.chart);
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = hex;
      const label = document.createElement('span');
      label.textContent = `${t ? `${t[1]} (${state.chart} ${t[2]})` : hex}${b.kind === 'border' ? ' — border' : ''} · `;
      countEl = document.createElement('span');
      countEl.className = 'muted';
      li.append(dot, label, countEl);
      ol.append(li);
    }
    count += b.points.length / 2;
  }
  flush();
}

function setBusy(text: string | null) {
  if (loadingArtwork) text = 'Loading…';
  $('busy').classList.toggle('on', !!text);
  if (text) $('busyText').textContent = text;
}
function showError(msg: string | null) {
  $('error').hidden = !msg;
  $('errorText').textContent = msg ?? '';
}

// ---------------------------------------------------------------- backdrops (bastidor-style procedural fabric)

function fabricTile(hex: string): string {
  const s = 24;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const col = (d: number) => `rgb(${rgb.map((v) => Math.max(0, Math.min(255, v + d))).join(',')})`;
  g.fillStyle = col(-6);
  g.fillRect(0, 0, s, s);
  // Twill: diagonal ribs, each with a lit and a shaded side.
  for (let i = -s; i < s * 2; i += 4) {
    g.strokeStyle = col(10);
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(i, s); g.lineTo(i + s, 0); g.stroke();
    g.strokeStyle = col(-16);
    g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(i + 1.8, s); g.lineTo(i + 1.8 + s, 0); g.stroke();
  }
  // Deterministic speckle so large areas don't look printed.
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 2 ? col(14) : col(-18);
    g.fillRect((i * 37) % s, (i * 53) % s, 1, 1);
  }
  return c.toDataURL();
}

function applyBackdrop() {
  const b = BACKDROPS.find((x) => x.id === state.backdrop) ?? BACKDROPS[0];
  const panes = $('panes');
  if (!b.color) {
    panes.style.removeProperty('--backdrop');
    panes.style.removeProperty('--backdrop-size');
  } else {
    panes.style.setProperty('--backdrop', `url(${fabricTile(b.color)})`);
    panes.style.setProperty('--backdrop-size', '12px 12px');
  }
  document.querySelectorAll<HTMLButtonElement>('#backdrop button').forEach((el) => el.classList.toggle('on', el.dataset.id === b.id));
}

function setupBackdrops() {
  const wrap = $('backdrop');
  for (const b of BACKDROPS) {
    const btn = document.createElement('button');
    btn.dataset.id = b.id;
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = b.color
      ? `url(${fabricTile(b.color)}) 0 0 / 12px 12px`
      : 'radial-gradient(circle at 30% 20%, #eee 0, #bbb 80%)';
    btn.append(sw, document.createTextNode(b.label));
    btn.onclick = () => { state.backdrop = b.id; applyBackdrop(); savePrefs(); };
    wrap.append(btn);
  }
  applyBackdrop();
}

// ---------------------------------------------------------------- loading

function openSvgText(text: string, name: string, source = '') {
  const svg = loadSvg(text);
  if (state.svg) URL.revokeObjectURL(state.svg.url);
  state.svg = svg;
  state.name = name.replace(/\.svg$/i, '').replace(/_+/g, ' ').slice(0, 60) || 'patch';
  state.source = source;
  state.useArtworkPalette = true;
  syncArtworkPalette();
  if (!source.startsWith(LIBRARY_SOURCE)) {
    $('libraryVariants').hidden = true;
    $('libraryPhotos').replaceChildren();
  }
  state.result = null;
  state.overrides = {};
  state.simLimit = null;
  stopPlay();
  $<HTMLCanvasElement>('stitched').width = 0;
  $<HTMLCanvasElement>('cmpCanvas').width = 0;
  $<HTMLCanvasElement>('plan').width = 0;
  $('palette').innerHTML = '';
  updateDetails();
  updateSim();
  updateSizeInfo();
  updateDoc();
  updatePatchSvg();
  layoutStages();
  fit();
  document.querySelectorAll<HTMLElement>('.sample').forEach((b) => b.classList.toggle('on', b.dataset.src === source));
  scheduleDigitize(0);
}

type Artwork = { text: string; name: string; source?: string };

async function loadArtwork(label: string, read: () => Promise<Artwork>, opened?: () => void) {
  const selection = ++selectionId;
  loadingArtwork = true;
  syncExportButtons();
  setBusy('Loading…');
  showError(null);
  try {
    const art = await read();
    if (selection !== selectionId) return;
    openSvgText(art.text, art.name, art.source);
    opened?.();
  } catch (err) {
    if (selection === selectionId) showError(`Couldn't load that ${label}: ${(err as Error).message}`);
  } finally {
    if (selection === selectionId) {
      loadingArtwork = false;
      syncExportButtons();
      setBusy(null);
    }
  }
}

function openUrl(input: string, name?: string) {
  return loadArtwork('URL', async () => {
    const url = await resolveUrl(input);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    return { text: await res.text(), name: name ?? decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || 'patch.svg'), source: url };
  });
}

/**
 * Accept Commons "File:" page links as well as direct upload URLs. File pages
 * are resolved through the MediaWiki API (CORS-enabled with origin=*) to the
 * upload.wikimedia.org URL, which serves the raw SVG cross-origin.
 */
async function resolveUrl(u: string): Promise<string> {
  const m = /(?:commons\.wikimedia|[a-z]+\.wikipedia)\.org\/wiki\/(File:[^?#]+)/.exec(u);
  if (!m) return u;
  const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&titles=${encodeURIComponent(decodeURIComponent(m[1]))}`;
  const json = await (await fetch(api)).json();
  const page = Object.values(json?.query?.pages ?? {})[0] as { imageinfo?: { url: string }[] } | undefined;
  const url = page?.imageinfo?.[0]?.url;
  if (!url) throw new Error('File not found on Wikimedia Commons');
  return url;
}

function setupLoading() {
  const drop = $('drop');
  const file = $<HTMLInputElement>('file');
  const readFile = (f: File) => loadArtwork('file', async () => ({ text: await f.text(), name: f.name }));
  file.onchange = () => { if (file.files?.[0]) readFile(file.files[0]); file.value = ''; };
  $('openBtn').onclick = () => file.click();
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('hover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('hover'));
  // Dropping anywhere on the page works too.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('hover');
    const f = e.dataTransfer?.files?.[0];
    if (f) readFile(f);
  });

  $('urlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = $<HTMLInputElement>('url').value.trim();
    if (u) openUrl(u);
  });

  for (const s of SAMPLES) {
    const src = `${import.meta.env.BASE_URL}samples/${s.file}`;
    const b = document.createElement('button');
    b.className = 'sample';
    b.title = s.label;
    b.dataset.src = src;
    const img = document.createElement('img');
    img.src = src;
    img.alt = s.label;
    b.append(img);
    b.onclick = () => openUrl(src, s.label);
    $(s.group === 'bc' ? 'bcSamples' : 'samples').append(b);
  }
  setupLibrary();
}

// ---------------------------------------------------------------- patch library

/** Library patches are stored with their shared crests and outlines apart; loadPatchSvg joins them. */
async function openPatch(p: ResolvedPatch, reveal = true) {
  if (reveal) {
    if (p.collection !== state.libraryCollection) showLibraryCollection(p.collection, p.orgId);
    else if (p.orgId !== state.libraryOrg) showLibraryOrg(p.orgId);
  }
  await loadArtwork('patch', async () => ({
    text: await loadPatchSvg(p),
    name: p.variant ? `${cardLabel(p)} — ${p.variant}` : p.label,
    source: LIBRARY_SOURCE + p.id,
  }), () => showLibraryDetails(p));
}

function showLibraryOrg(orgId: string) {
  const orgs = collectionOrgs(state.libraryCollection);
  const org = orgs.find((o) => o.id === orgId) ?? orgs[0];
  if (!org) return;
  state.libraryOrg = org.id;
  $<HTMLSelectElement>('libraryOrg').value = org.id;
  $('libraryNote').textContent = state.libraryCollection === 'patches' ? org.description ?? '' : '';
  const grid = $('librarySamples');
  // One tile per card: a variant group shows its first member, and the variant row switches.
  const current = state.source.startsWith(LIBRARY_SOURCE) ? findPatch(state.source.slice(LIBRARY_SOURCE.length)) : undefined;
  grid.replaceChildren(...org.patches.filter(isCard).map((p) => {
    const b = document.createElement('button');
    b.className = 'sample';
    const variants = variantsOf(p);
    b.title = `${cardLabel(p)} (${[p.medium, p.finish].filter(Boolean).join(' · ')}${variants ? `, ${variants.members.length} variants` : ''})`;
    b.dataset.src = LIBRARY_SOURCE + p.id;
    b.classList.toggle('on', !!current && cardOf(current).id === p.id);
    const img = document.createElement('img');
    if (p.previewUrl) img.src = p.previewUrl;
    img.alt = p.label;
    img.loading = 'lazy';
    b.append(img);
    b.onclick = () => openPatch(p);
    return b;
  }));
  if (current) showLibraryDetails(current);
  savePrefs();
}

/** Show each photograph just once, including entries with multiple occurrences. */
function showLibraryDetails(p: ResolvedPatch) {
  const visible = state.libraryCollection === p.collection && state.libraryOrg === p.orgId;
  const photos = $('libraryPhotos');
  photos.replaceChildren();
  if (visible) {
    const urls = new Set(p.sightings.map((s) => s.sourceUrl));
    if (p.sourceUrl) urls.add(p.sourceUrl);
    let index = 0;
    for (const url of urls) {
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Reference ' + ++index;
      link.setAttribute('aria-label', link.textContent + ' for ' + p.label + ' (opens in a new tab)');
      if (index > 1) photos.append(' · ');
      photos.append(link);
    }
  }
  const row = $('libraryVariants');
  const variants = visible ? variantsOf(p) : null;
  row.hidden = !variants;
  if (!variants) return row.replaceChildren();
  row.replaceChildren(...variants.members.map((m) => {
    const b = document.createElement('button');
    b.textContent = m.variant;
    b.classList.toggle('on', m.id === p.id);
    b.onclick = () => openPatch(m);
    return b;
  }));
  document.querySelectorAll<HTMLElement>('#librarySamples .sample').forEach((t) => t.classList.toggle('on', t.dataset.src === LIBRARY_SOURCE + cardOf(p).id));
}

function showLibraryCollection(id: string, orgId: string) {
  const selector = $<HTMLSelectElement>('libraryCollection');
  selector.value = id;
  if (selector.selectedIndex === -1) selector.selectedIndex = 0;
  state.libraryCollection = selector.value;
  const select = $<HTMLSelectElement>('libraryOrg');
  const sections = orgsBySector(state.libraryCollection);
  let cards = 0;
  let designs = 0;
  select.replaceChildren();
  for (const { sector, orgs } of sections) {
    const group = document.createElement('optgroup');
    group.label = sector.name;
    for (const org of orgs) {
      const count = org.patches.filter(isCard).length;
      cards += count;
      designs += org.patches.length;
      group.append(new Option(`${org.name} (${count})`, org.id));
    }
    select.append(group);
  }
  $('libraryCount').textContent = cards === designs
    ? `${cards} ${selector.selectedOptions[0].text.toLowerCase()}`
    : `${cards} cards · ${designs} designs and variants`;
  showLibraryOrg(orgId);
}

function setupLibrary() {
  const selector = $<HTMLSelectElement>('libraryCollection');
  for (const collection of LIBRARY.collections.filter((c) => !c.hidden)) {
    selector.append(new Option(collection.name, collection.id));
  }
  selector.onchange = () => showLibraryCollection(selector.value, state.libraryOrg);
  const org = $<HTMLSelectElement>('libraryOrg');
  org.onchange = () => showLibraryOrg(org.value);
  showLibraryCollection(state.libraryCollection, state.libraryOrg);
}

// ---------------------------------------------------------------- export

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const fileBase = () => state.name.replace(/[^\w-]+/g, '_').slice(0, 40) || 'patch';

function doExport(kind: string) {
  const r = state.result;
  if (!r || !exportsReady()) return;
  if (kind === 'svg') {
    if (!state.svg) return;
    download(new Blob([buildPatchSvg(state.svg, state.params, r, borderColor(), PAD_MM)], { type: 'image/svg+xml' }), `${fileBase()}-patch.svg`);
    return;
  }
  if (kind === 'png') {
    const c = renderTextured(r, {
      scale: Math.min(24, 6000 / Math.max(r.widthMm, r.heightMm)),
      lightDeg: state.lightDeg, colors: colors(), borderColor: borderColor(), dropShadow: true, finish: state.finish, cloth: openProfile()?.cloth,
    });
    const filename = `${fileBase()}-embroidered.png`;
    c.toBlob((b) => b && download(b, filename), 'image/png');
  } else if (kind === 'dst') {
    download(new Blob([writeDst(machineDesign(r), fileBase())], { type: 'application/octet-stream' }), `${fileBase()}.dst`);
  } else if (kind === 'exp') {
    download(new Blob([writeExp(machineDesign(r))], { type: 'application/octet-stream' }), `${fileBase()}.exp`);
  }
}

// ---------------------------------------------------------------- keyboard

function setupKeys() {
  const views: View[] = ['compare', 'split', 'stitched', 'plan', 'svg'];
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input, select, textarea')) return;
    if (e.key >= '1' && e.key <= '5') setView(views[+e.key - 1]);
    else if (e.key === ' ') { e.preventDefault(); $('play').click(); }
    else if (e.key === 'f') fit();
    else if (e.key === '+' || e.key === '=') $('zoomIn').click();
    else if (e.key === '-') $('zoomOut').click();
    else if (e.key === 'o') $<HTMLInputElement>('file').click();
  });
}

// ---------------------------------------------------------------- boot

function init() {
  loadPrefs();
  RANGE_KEYS.forEach(bindRange);
  $<HTMLInputElement>('artworkPalette').onchange = (e) => {
    state.useArtworkPalette = (e.target as HTMLInputElement).checked;
    syncArtworkPalette();
    scheduleDigitize(0);
  };

  $<HTMLInputElement>('varyAngles').onchange = (e) => { state.params.varyAngles = (e.target as HTMLInputElement).checked; scheduleDigitize(); };
  $<HTMLInputElement>('underlay').onchange = (e) => { state.params.underlay = (e.target as HTMLInputElement).checked; scheduleDigitize(); };
  $<HTMLInputElement>('clothGround').onchange = (e) => { state.params.ground = (e.target as HTMLInputElement).checked ? 'cloth' : 'stitched'; scheduleDigitize(); };
  $<HTMLInputElement>('raiseText').onchange = (e) => { state.params.raiseText = (e.target as HTMLInputElement).checked; scheduleDigitize(); };
  bindSeg('border', () => state.params.border, (v) => { state.params.border = v as DigitizeParams['border']; scheduleDigitize(); });
  const auto = $<HTMLInputElement>('borderAuto');
  const bc = $<HTMLInputElement>('borderColor');
  auto.onchange = () => {
    bc.disabled = auto.checked;
    state.params.borderColor = auto.checked ? null : bc.value;
    scheduleRecolor();
  };
  bc.oninput = () => { state.params.borderColor = bc.value; scheduleRecolor(); };
  $('resetParams').onclick = () => {
    const keep = { widthMm: state.params.widthMm, maxColors: state.params.maxColors, colorTolerance: state.params.colorTolerance };
    state.params = { ...DEFAULT_PARAMS, ...keep };
    syncControls();
    scheduleDigitize(0);
  };

  document.querySelectorAll<HTMLButtonElement>('#sizePresets button').forEach((b) => (b.onclick = () => {
    state.params.widthMm = parseFloat(b.dataset.w!);
    syncControls();
    updateSizeInfo();
    layoutStages();
    fit();
    scheduleDigitize(0);
  }));

  $<HTMLInputElement>('snapChart').onchange = (e) => { state.snap = (e.target as HTMLInputElement).checked; updatePalette(); scheduleRecolor(); };
  $<HTMLSelectElement>('chart').onchange = (e) => { state.chart = (e.target as HTMLSelectElement).value; updatePalette(); scheduleRecolor(); };

  bindSeg('finish', () => state.finish, (v) => { state.finish = v as Finish; scheduleRecolor(); });
  const light = $<HTMLInputElement>('lightDeg');
  light.oninput = () => {
    state.lightDeg = parseFloat(light.value);
    $('lightDegOut').textContent = FORMAT.lightDeg!(state.lightDeg);
    scheduleRecolor();
  };

  document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab!)));
  $('exportBtn').onclick = () => {
    setTab('export');
    if (isMobile()) $('tabs').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((b) => (b.onclick = () => doExport(b.dataset.export!)));
  $('errorClose').onclick = () => showError(null);

  bindSeg('view', () => state.view, (v) => setView(v as View));
  setView(state.view);
  syncControls();
  setupBackdrops();
  setupPanZoom();
  setupWipe();
  setupSim();
  setupLoading();
  setupKeys();

  // ?patch=<id> opens a library patch (other apps link here that way).
  const linked = findPatch(new URLSearchParams(location.search).get('patch') ?? '');
  if (linked) { openPatch(linked); return; }
  const remembered = state.source.startsWith(LIBRARY_SOURCE) ? findPatch(state.source.slice(LIBRARY_SOURCE.length)) : undefined;
  if (remembered) { openPatch(remembered, false); return; }
  const sampleSrcs = SAMPLES.map((s) => `${import.meta.env.BASE_URL}samples/${s.file}`);
  // Reopen the last remote/sample source; local files can't be reopened.
  const src = state.source && /^(https?:|\/)/.test(state.source) ? state.source : sampleSrcs[0];
  const sample = SAMPLES[sampleSrcs.indexOf(src)];
  openUrl(src, sample?.label);
}

init();
