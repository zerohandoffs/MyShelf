import { materialOf } from '../renderer/physical.js'
import { localArt, sampleArt } from '../core/edition.js'
import { activeRoom } from '../depth/rig.js'
import { rigPanel, woodControls } from './perspective.js'
import { rowsAt } from '../core/compartments.js'
import { arrangements, photoKeys, rooms } from '../core/interiors.js'
import * as lucide from 'lucide'
import { categories, collections, findItems } from '../core/catalogue.js'
import {
  isLamp,
  lookup,
  apertures,
  catalog,
  finishes,
  presets,
  geometry,
  shelfLimits
} from '../core/model.js'
import { sources } from '../renderer/assets.js'
import { dropLength, opening, maxDrop } from '../editor/mounts.js'
import { images, imageFor } from '../renderer/scene.js'

const icons = {
  Radio: lucide.Radio,
  Square: lucide.Square,
  Columns2: lucide.Columns2,
  ChevronsLeftRight: lucide.ChevronsLeftRight,
  MoveVertical: lucide.MoveVertical,
  GripVertical: lucide.GripVertical,
  Cable: lucide.Cable,
  Sparkles: lucide.Sparkles,
  Scissors: lucide.Scissors,
  VideoOff: lucide.VideoOff,
  SunMedium: lucide.SunMedium,
  Undo2: lucide.Undo2,
  Redo2: lucide.Redo2,
  ChevronDown: lucide.ChevronDown,
  ChevronLeft: lucide.ChevronLeft,
  ChevronRight: lucide.ChevronRight,
  Check: lucide.Check,
  CloudCheck: lucide.CircleCheck,
  Camera: lucide.Camera,
  Video: lucide.Video,
  Download: lucide.Download,
  LayoutTemplate: lucide.LayoutTemplate,
  Shapes: lucide.Shapes,
  PanelsTopLeft: lucide.PanelsTopLeft,
  Palette: lucide.Palette,
  Sun: lucide.Sun,
  ImageUp: lucide.ImageUp,
  CircleHelp: lucide.CircleHelp,
  Search: lucide.Search,
  Heart: lucide.Heart,
  X: lucide.X,
  Plus: lucide.Plus,
  Minus: lucide.Minus,
  Maximize: lucide.Maximize,
  Magnet: lucide.Magnet,
  MousePointer2: lucide.MousePointer2,
  Hand: lucide.Hand,
  Grid3x3: lucide.Grid3x3,
  UserRound: lucide.UserRound,
  Monitor: lucide.Monitor,
  Layers: lucide.Layers,
  Eye: lucide.Eye,
  EyeOff: lucide.EyeOff,
  PanelLeftClose: lucide.PanelLeftClose,
  PanelLeftOpen: lucide.PanelLeftOpen,
  SlidersHorizontal: lucide.SlidersHorizontal,
  Trash2: lucide.Trash2,
  FlipHorizontal2: lucide.FlipHorizontal2,
  Copy: lucide.Copy,
  BringToFront: lucide.BringToFront,
  SendToBack: lucide.SendToBack,
  Lock: lucide.Lock,
  LockOpen: lucide.LockOpen,
  RotateCw: lucide.RotateCw,
  ArrowLeft: lucide.ArrowLeft,
  ArrowUp: lucide.ArrowUp,
  ArrowDown: lucide.ArrowDown,
  AlignCenter: lucide.AlignCenter,
  Image: lucide.Image,
  FilePlus2: lucide.FilePlus2,
  FolderOpen: lucide.FolderOpen,
  FileDown: lucide.FileDown,
  Pencil: lucide.Pencil,
  Blend: lucide.Blend,
  Upload: lucide.Upload,
  Lightbulb: lucide.Lightbulb,
  BookOpen: lucide.BookOpen,
  Box: lucide.Box,
  Sunrise: lucide.Sunrise,
  Sunset: lucide.Sunset,
  Library: lucide.Library,
  SquareSplitVertical: lucide.SquareSplitVertical,
  LayoutGrid: lucide.LayoutGrid,
  Rows3: lucide.Rows3,
  PaintBucket: lucide.PaintBucket,
  MoreHorizontal: lucide.MoreHorizontal,
  ImagePlus: lucide.ImagePlus,
  Scan: lucide.Scan,
  Settings2: lucide.Settings2,
  RotateCcw: lucide.RotateCcw,
  FileImage: lucide.FileImage,
  Keyboard: lucide.Keyboard
}
const svgTree = ([name, attrs, kids]) =>
  '<' +
  name +
  ' ' +
  Object.entries(attrs)
    .map(([k, v]) => k + '="' + v + '"')
    .join(' ') +
  '>' +
  (kids || []).map(svgTree).join('') +
  '</' +
  name +
  '>'
export function icon(name, size = 20) {
  if (name === 'Shelves')
    return (
      '<svg width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="3.5" width="18" height="17" rx="1.7"/><path d="M3 12h18M10 3.5V12m4 0v8.5"/></svg>'
    )
  const svg = icons[name]
  if (!svg) throw new Error('Missing ' + name)
  return svgTree([
    'svg',
    { ...svg[1], width: size, height: size, 'stroke-width': 1.85, 'aria-hidden': true },
    svg[2]
  ])
}
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export const nameOf = (doc, key) => {
  const item = lookup.get(key)
  return item ? item[1] : doc.uploads.find((o) => o.key === key)?.name || 'Photo'
}
export function btn(action, ico, label, style = '', size = 19, text = '') {
  return (
    '<button type="button" data-act="' +
    action +
    '" class="' +
    style +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '">' +
    (ico ? icon(ico, size) : '') +
    text +
    '</button>'
  )
}
export function toggle(action, label, on, ico = '') {
  return (
    '<button role="switch" aria-checked="' +
    on +
    '" class="toggle" data-act="' +
    action +
    '">' +
    (ico ? icon(ico, 17) : '') +
    '<span>' +
    label +
    '</span><i></i></button>'
  )
}
function matchCameraButton() {
  const label = 'Match light with camera'
  return btn('match-camera', 'SunMedium', label, 'studio-action', 18, label)
}
export function range(key, label, n, lo, hi, suffix = '', step = 1) {
  return (
    '<label class="range"><span>' +
    label +
    '<output>' +
    n +
    suffix +
    '</output></span><input type="range" data-prop="' +
    key +
    '" data-suffix="' +
    suffix +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" step="' +
    step +
    '" value="' +
    n +
    '" style="--fill:' +
    (100 * (n - lo)) / Math.max(1, hi - lo) +
    '%"></label>'
  )
}
export function segment(key, options, active) {
  return (
    '<div class="segment">' +
    options
      .map(([id, label, ico]) => btn(key + ':' + id, ico, label, active === id ? 'chosen' : '', 17, label))
      .join('') +
    '</div>'
  )
}
const count = (key, label, n, lo, hi) =>
  '<div class="counter"><span>' +
  label +
  '</span><div><button data-act="step:' +
  key +
  ':-1" ' +
  (n <= lo ? 'disabled' : '') +
  '>' +
  icon('Minus', 15) +
  '</button><b>' +
  n +
  '</b><button data-act="step:' +
  key +
  ':1" ' +
  (n >= hi ? 'disabled' : '') +
  '>' +
  icon('Plus', 15) +
  '</button></div></div>'
export const heading = (label) => '<h3>' + label + '</h3>'
const tools = () => [
  ['scenes', 'LayoutTemplate', 'Scenes'],
  ['objects', 'Shapes', 'Objects'],
  ['shelves', 'Shelves', 'Shelves'],
  ['style', 'Palette', 'Style'],
  ['lighting', 'Sun', 'Lighting'],
  ['camera', 'Camera', 'Camera'],
  ['uploads', 'ImageUp', 'Uploads']
]
export const brand =
  '<div class="brand"><svg width="34" height="34" viewBox="0 0 36 36" fill="currentColor"><rect x="2.5" y="9.4" width="6.6" height="17.1" rx="1.5"/><rect x="12" y="3" width="6.6" height="23.5" rx="1.5"/><rect x="20.3" y="7.4" width="6.7" height="20.5" rx="1.5" transform="rotate(-16 20.3 7.4)"/><rect x=".5" y="29" width="35" height="3.7" rx="1.3"/></svg>MyShelf<sup>Open</sup></div>'
export function shell(doc) {
  const preview = 'Preview',
    exp = 'Export'
  return (
    '<header>' +
    brand +
    '<i class="sep"></i><button class="project-name" data-act="project"><span id="title">' +
    esc(doc.name) +
    '</span>' +
    icon('ChevronDown', 16) +
    '</button><span id="saved"></span><div class="grow"></div><div class="history">' +
    btn('undo', 'Undo2', 'Undo') +
    btn('redo', 'Redo2', 'Redo') +
    '</div><i class="sep end"></i>' +
    btn('preview', 'Video', preview, 'outline top', 18, '<span>' + preview + '</span>') +
    btn('export', 'Download', exp, 'primary top', 18, '<span>' + exp + '</span>') +
    '</header>' +
    '<nav>' +
    tools()
      .map(([key, ico, label]) => btn('panel:' + key, ico, label, 'navbtn', 23, label))
      .join('') +
    '<div class="grow"></div>' +
    btn('settings', 'Settings2', 'Settings · AI providers', 'help', 22) +
    btn('help', 'CircleHelp', 'Help & shortcuts', 'help', 22) +
    '</nav>' +
    '<aside id="side"></aside><main id="desk"><div class="bar upper"><div class="group">' +
    btn('select', 'MousePointer2', 'Select (V)') +
    btn('pan', 'Hand', 'Pan (H)') +
    '<i></i>' +
    btn('snap', 'Magnet', 'Snap to shelves (S)') +
    btn('grid', 'Grid3x3', 'Show grid (G)') +
    '<i></i>' +
    btn('panel:layers', 'Layers', 'Layers') +
    '</div><div class="guide">' +
    toggle('guide', 'Person guide', false, 'UserRound') +
    '</div></div>' +
    '<div id="stage"><div id="scene"><canvas id="art" width="1920" height="1080"></canvas><div id="grid" hidden></div><div id="person" hidden>' +
    person +
    '</div><div id="board-guides" hidden></div><div id="selection" hidden><i data-corner="nw"></i><i data-corner="ne"></i><i data-corner="se"></i><i data-corner="sw"></i><b data-corner="rotate">' +
    icon('RotateCw', 14) +
    '</b></div><div id="snapline" hidden></div></div><div id="actions" hidden></div></div>' +
    '<div class="bar lower"><div class="format">' +
    icon('Monitor', 16) +
    '<span>1920 × 1080</span><em></em>16:9 <b id="kew-engine"></b></div><div class="group zoom">' +
    btn('zoomout', 'Minus', 'Zoom out', '', 17) +
    '<button data-act="fit" id="zoom">100%</button>' +
    btn('zoomin', 'Plus', 'Zoom in', '', 17) +
    '<i></i>' +
    btn('fit', 'Scan', 'Fit to screen', '', 18) +
    '</div></div></main>' +
    '<input hidden id="inset" type="file" accept="image/png,image/jpeg,image/webp,image/avif"><input hidden id="files" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" multiple><input hidden id="projectfile" type="file" accept=".myshelf,.json,application/json">'
  )
}
export const person =
  '<svg viewBox="0 0 430 520" fill="currentColor"><path d="M0 520c13-89 18-123 74-143l84-35c11-9 12-26 11-49-27-16-48-49-50-73-13 3-28-48-21-56 2-3 7-4 11-2C91 74 131 9 215 9s124 65 106 153c4-2 9-1 11 2 7 8-8 59-21 56-2 24-23 57-50 73-1 23 0 40 11 49l84 35c56 20 61 54 74 143Z"/></svg>'
const sceneSections = [['rooms', 'Rooms'], ['custom', 'Custom'], ['mine', 'My Scenes']]
export function sceneTabs(s) {
  return '<div role="tablist" aria-label="Scenes" class="scene-tabs segment">' +
    sceneSections.map(([key, label]) => {
      const on = key === s.sceneTab
      return `<button type="button" role="tab" id="tab-${key}" aria-controls="scene-list"
        aria-selected="${on}" tabindex="${on ? 0 : -1}" class="${on ? 'chosen' : ''}"
        data-act="scene-tab:${key}">${label}</button>`
    }).join('') + '</div>'
}

function sceneList(s) {
  const { room } = s.doc
  const selected = !s.sceneId && (room.arrangement || room.photo)
  const custom = s.sceneTab === 'custom'
  const mine = s.sceneTab === 'mine'
  const list = mine ? s.scenes : presets
    .filter(([key]) => {
      const roomPreset = photoKeys.includes(key) || Object.hasOwn(arrangements, key)
      return key !== 'empty' && (custom ? !roomPreset : roomPreset)
    })
    .map(([id, name]) => ({ id, name }))
  const cards = list.map(({ id, name, preview }) => {
    const active = (mine ? s.sceneId : selected) === id
    const depth = !mine && (id === 'kew' || rooms[id]?.parallax)
    const picture = mine ? `src="${esc(preview || sources.oak)}" loading="lazy"` : `data-preset="${id}"`
    return `<div class="scene-card">
      <button type="button" data-act="${mine ? 'scene-open' : 'template'}:${esc(id)}" class="${active ? 'active' : ''}"
        aria-current="${active}" title="${esc(name)}">
        <img ${picture} alt="">
        <span><b>${esc(name)}</b>${depth ? '<small class="depth-label">3D parallax</small>' : ''}${active ? icon('Check', 16) : ''}</span>
      </button>
      ${mine ? btn('scene-menu:' + esc(id), 'MoreHorizontal', 'Options for ' + name, 'scene-more', 17) : ''}
    </div>`
  }).join('')
  return `<div id="scene-list" role="tabpanel" aria-labelledby="tab-${s.sceneTab}">
    ${mine ? '' : '<div class="retain">' + toggle('keep', 'Keep my objects', s.keep) + '</div>'}
    ${mine && !cards ? `<div class="scenes-empty">${icon('LayoutTemplate', 26)}
      <strong>No saved scenes yet</strong>
      <p>Edit a scene in Rooms or Custom. Your own copy will appear here automatically.</p>
      ${btn('scene-tab:rooms', '', 'Explore rooms', 'outline', 16, 'Explore rooms')}</div>` :
      '<div class="templates' + (mine ? ' saved-scenes' : '') + '">' + cards + '</div>'}
    ${custom ? btn('template:empty', 'Plus', 'Empty shelves', 'outline wide', 16, 'Empty shelves') : ''}
    ${mine ? '<p class="scene-storage">Saved in this browser. Use Save project file for a backup.</p>' : ''}
  </div>`
}
export function panelHeader(state) {
  const { panel, doc, selected, favOnly } = state
  const item = doc.objects.find((o) => o.id === selected)
  const title =
    panel === 'edit'
      ? item?.text || nameOf(doc, item?.key)
      : panel === 'layers'
        ? 'Layers'
        : tools().find((o) => o[0] === panel)[2]
  const favorite =
    panel === 'objects'
      ? btn('favorites', 'Heart', 'Show favourites', favOnly ? 'is-fav' : '', 19)
      : ''
  return (
    '<div class="panel-title">' +
    (panel === 'edit' ? btn('back', 'ArrowLeft', 'Back') : '') +
    '<h2>' +
    esc(title) +
    '</h2>' +
    favorite +
    btn('collapse', 'PanelLeftClose', 'Collapse panel', 'collapse', 18) +
    '</div>'
  )
}
export function searchUI(s) {
  const count = Object.keys(categories).map((k) => [
    k,
    categories[k],
    k === 'all' ? catalog.length : catalog.filter((a) => a[3] === k).length
  ])
  const visible = Object.entries(collections).filter(([id]) =>
    catalog.some((e) => (e[5] || 'studio') === id && (s.category === 'all' || s.category === e[3]))
  )
  if (visible.some(([id]) => id.startsWith('pack-'))) visible.unshift(['packs', ['All object packs']])
  const options = (list, value) =>
    list
      .map(
        ([id, label, n]) =>
          '<option value="' +
          id +
          '" ' +
          (value === id ? 'selected' : '') +
          '>' +
          esc(label[0]) +
          (n ? '  ·  ' + n : '') +
          '</option>'
      )
      .join('')
  return (
    '<div class="search">' +
    icon('Search', 18) +
    '<input id="query" type="search" autocomplete="off" aria-label="' +
    'Search objects' +
    '" placeholder="' +
    'Search ' + catalog.length + ' objects' +
    '" value="' +
    esc(s.query) +
    '"></div>' +
    '<div class="filter filters"><select id="category" aria-label="' +
    'Category' +
    '">' +
    options(count.filter(([, , n]) => n > 0), s.category) +
    '</select><select id="collection" aria-label="' +
    'Collection' +
    '">' +
    options([['', ['Collections']], ...visible], s.group) +
    '</select></div>'
  )
}
export function objectsUI(s) {
  const { favs, favOnly, doc } = s
  const items = findItems(s)
  const clear = 'Show all'
  if (!items.length)
    return (
      '<div class="empty">' +
      icon(favOnly ? 'Heart' : 'Search', 28) +
      '<b>' +
      'No objects found' +
      '</b>' +
      btn('reset-filter', '', clear, 'link', 0, clear) +
      '</div>'
    )
  const shown = items.slice(0, s.limit)
  const count = items.length.toLocaleString('en-GB')
  const heading =
    '<div class="result-count"><span>' +
    count +
    ' objects' +
    '</span>' +
    (favOnly || s.category !== 'all' || s.group || s.query
      ? btn('reset-filter', '', 'Clear', 'link', 0, 'Clear')
      : '<span>' + 'Drag to shelf' + '</span>') +
    '</div>'
  const more = 'Show more' + ' · ' + shown.length + ' / ' + count
  return (
    btn('panel:uploads', 'ImageUp', 'Add your own object', 'studio-action', 18,
      'Add your own object') +
    (!localArt && !sampleArt && !favOnly && !s.query && s.category === 'all' && !s.group
      ? '<div class="letter-tools">' +
        btn('add:book', 'Plus', 'Custom book', 'outline', 15, 'Custom book') +
        btn('add:sign', 'Plus', 'Nameplate', 'outline', 15, 'Nameplate') +
        '</div>'
      : '') +
    heading +
    '<div class="cards">' +
    shown.map(([key]) => card(key, nameOf(doc, key), favs.includes(key))).join('') +
    '</div>' +
    (items.length > shown.length ? btn('more-objects', 'Plus', more, 'outline wide next-page', 15, more) : '')
  )
}
function uploadActions(key = '') {
  const suffix = key ? ':' + key : ''
  const cut = 'Cut out an object'
  const enhance = 'Enhance with AI'
  return '<div class="upload-actions' + (key ? ' compact' : '') + '">' +
    btn('trim' + suffix, 'Scissors', cut, 'outline', 16, key ? '' : cut) +
    btn('enhance' + suffix, 'Sparkles', enhance, 'studio-action', 16, key ? '' : enhance) +
    '</div>'
}
function card(key, label, fav, upload = false) {
  return (
    '<div class="tile"><button class="asset" title="' +
    esc(label) +
    '" data-key="' +
    key +
    '" data-act="add:' +
    key +
    '" aria-label="' +
    esc(label) +
    '"><div class="thumb"><img loading="lazy" decoding="async" draggable="false" alt="" src="' +
    esc(sources['thumb-' + key] || sources[key] || images.get(key).src) +
    '">' +
    '</div><span>' +
    esc(label) +
    '</span></button>' +
    (upload
      ? btn('forget:' + key, 'Trash2', 'Remove upload', 'love', 15) + uploadActions(key)
      : btn('fav:' + key, 'Heart', 'Favourite', 'love ' + (fav ? 'is-fav' : ''), 15)) +
    '</div>'
  )
}
function boardControls(m, scope) {
  const layout = geometry(m)
  const selectable = layout.panels.length > 0
  const single = selectable && scope !== 'row'
  const partial =
    !m.photo &&
    m.type === 'cabinet' &&
    layout.sections
      .slice(0, -1)
      .some((r) => r.n > 1 && layout.panels.filter((p) => p.cell.r === r.r).length !== r.n)
  const mode = selectable
    ? segment(
        'scope',
        [
          ['part', 'One shelf'],
          ['row', 'Entire row']
        ],
        scope
      )
    : ''
  const align = partial
    ? '<p class="board-help">' +
      'For separate shelves, line up the dividers above and below.' +
      '</p>' +
      btn(
        'align-columns',
        'Shelves',
        'Align to top row',
        'outline wide',
        16,
        'Align to top row'
      )
    : ''
  const explanation = single
    ? 'Drag ↕ to move just one shelf. Its bin removes only that shelf.'
    : 'Drag ↕ to move the entire row. Its bin removes the row across all bays.'
  const groups = layout.sections
    .slice(0, -1)
    .map((row) => {
      const number = (row.source ?? row.r) + 1
      const panels = layout.panels.filter((p) => p.cell.r === row.r).sort((a, b) => a.cell.x - b.cell.x)
      if (!single || !panels.length) {
        const i = row.r
        const [lo, hi] = shelfLimits(m, i)
        const val = m.photo ? m.heights[i] || 0 : Math.round(100 * (m.heights[i] ?? (i + 1) / m.rows))
        const label = 'Shelf ' + number
        const rangeInput = m.photo
          ? range('height' + i, label, val, lo, hi, ' px')
          : range('height' + i, label, val, Math.round(lo * 100), Math.round(hi * 100), '%')
        return (
          '<div class="board-row">' +
          rangeInput +
          btn('remove-board:h:' + i, 'Trash2', 'Remove row ' + number, '', 16) +
          '</div>'
        )
      }
      return (
        '<div class="bay-group">' +
        heading('Shelf ' + number) +
        panels
          .map((p) => {
            const index = m.mirrored ? row.n - p.cell.c : p.cell.c + 1
            const label = 'Bay ' + index
            const id = 'Shelf ' + number + ' · ' + label
            if (p.removed)
              return (
                '<div class="board-row removed"><span>' +
                label +
                '</span>' +
                btn(
                  'restore-panel:' + p.key,
                  'Plus',
                  'Restore ' + id,
                  'outline',
                  14,
                  'Restore'
                ) +
                '</div>'
              )
            return (
              '<div class="board-row" data-panel="' +
              p.key +
              '">' +
              range(
                'part-' + p.key,
                label,
                Math.round(p.offset),
                Math.round(p.min),
                Math.round(p.max),
                ' px'
              ) +
              btn('remove-board:h:' + p.key, 'Trash2', 'Delete ' + id, '', 16) +
              '</div>'
            )
          })
          .join('') +
        '</div>'
      )
    })
    .join('')
  const help = m.rows > 1 ? '<p class="board-help">' + explanation + '</p>' : ''
  return mode + help + align + groups + restoreRows(m)
}
function restoreRows(m) {
  const missing =
    m.photo && m.boards
      ? rooms[m.photo].shelves
          .map((_, i) => {
            if (m.boards.includes(i)) return ''
            const label = 'Restore shelf ' + (i + 1)
            return btn('insert-board:' + i, 'Plus', label, 'outline wide restore-board', 16, label)
          })
          .join('')
      : ''
  return missing
}
function mountControls(o, m) {
  let length = ''
  if (o.mount === 'hang') {
    const row = opening(o, rowsAt(geometry(m), o.x))
    const drop = dropLength(o, row, m)
    const max = maxDrop(o, row, m)
    length = range('drop', 'Cord length', Math.round(drop), 12, max, ' px')
  }
  return (
    '<section>' +
    heading('Placement') +
    segment(
      'mount',
      [
        ['shelf', 'Shelf'],
        ['wall', 'Wall'],
        ['hang', 'Hang']
      ],
      o.mount || 'shelf'
    ) +
    length +
    '</section>'
  )
}
function printOptions(o, doc) {
  if (!Object.hasOwn(apertures, o.key)) return ''
  const add = 'Change photograph'
  let result = '<div class="print-options">' + btn('set-print', 'ImagePlus', add, 'outline wide', 16, add)
  if (doc.uploads.length)
    result +=
      '<div class="print-thumbs">' +
      doc.uploads
        .map(
          (u) =>
            '<button data-act="set-print:' +
            u.key +
            '" class="' +
            (o.inset === u.key ? 'marked' : '') +
            '" title="' +
            esc(u.name) +
            '"><img src="' +
            esc(u.src) +
            '" alt="' +
            esc(u.name) +
            '"></button>'
        )
        .join('') +
      '</div>'
  if (o.inset) {
    const pic = images.get(o.inset),
      a = apertures[o.key],
      img = images.get(o.key)
    const horizontal = pic.width / pic.height > (img.width * a[2]) / (img.height * a[3])
    const k = horizontal ? 'printX' : 'printY'
    result += range(k, 'Photo position', o[k] ?? 50, 0, 100, '%')
    const reset = 'Original photograph'
    result += btn('reset-print', 'RotateCcw', reset, 'link wide', 16, reset)
  }
  return result + '</div>'
}
export function bodyUI(s) {
  const { doc, panel, selected } = s,
    m = doc.room
  const item = doc.objects.find((o) => o.id === selected)
  switch (panel) {
    case 'objects':
      return objectsUI(s)
    case 'scenes':
      return sceneList(s)
    case 'shelves':
      if (m.photo) {
        const clear = 'Empty shelves',
          freestyle = 'Switch to custom layout',
          reset =
            m.boards || m.parts
              ? 'Restore all shelves'
              : 'Reset heights'
        return (
          heading(esc(m.arrangement === 'kew' ? arrangements.kew.label[0] : rooms[m.photo].label[0])) +
          (activeRoom(m) ? woodControls(m) : '') +
          btn('clear-items', 'Trash2', clear, 'outline wide', 16, clear) +
          '<section>' +
          heading('Shelf positions') +
          boardControls(m, s.shelfScope) +
          btn('reset-heights', 'RotateCcw', reset, 'outline wide', 16, reset) +
          '</section><section>' +
          heading('Custom layout') +
          '<p>' +
          'Change the number of shelves and columns. Keeps your objects and replaces the room with adjustable furniture.' +
          '</p>' +
          btn('free-layout', 'Shelves', freestyle, 'outline wide', 16, freestyle) +
          '</section>'
        )
      }
      return (
        heading('Structure') +
        segment(
          'type',
          [
            ['cabinet', 'Bookcase', 'Shelves'],
            ['open', 'Open', 'Rows3']
          ],
          m.type
        ) +
        '<section>' +
        count('rows', 'Rows', m.rows, 1, 6) +
        (m.type === 'cabinet' ? count('cols', 'Columns', m.cols, 1, 7) : '') +
        toggle('base', 'Base cabinets', m.base) +
        '</section><section>' +
        range('thickness', 'Board thickness', m.thickness, 12, 56, ' px') +
        range('depth', 'Depth', m.depth, 0, 15) +
        '</section>' +
        '<section>' +
        heading('Shelf positions') +
        boardControls(m, s.shelfScope) +
        btn(
          'reset-heights',
          'RotateCcw',
          m.parts ? 'Restore all shelves' : 'Even spacing',
          'outline wide',
          16,
          m.parts
            ? 'Restore all shelves'
            : 'Even spacing'
        ) +
        '</section>' +
        (m.type === 'cabinet'
          ? '<section>' +
            heading('Columns by row') +
            geometry(m)
              .sections.map((row) => count('row' + row.r, 'Row ' + (row.r + 1), row.n, 1, 7))
              .join('') +
            '</section>'
          : '')
      )
    case 'style':
      return (
        heading(m.photo ? 'Wood tone' : 'Shelf finish') +
        '<div class="swatches">' +
        Object.entries(finishes)
          .map(([key, [en, , color, density]]) => {
            return (
              '<button data-act="finish:' +
              key +
              '" class="' +
              (m.finish === key ? 'marked' : '') +
              '"><div style="background-color:' +
              color +
              '"><div class="texture" style="opacity:' +
              (1 - density) +
              '"></div>' +
              (m.finish === key ? icon('Check', 20) : '') +
              '</div>' +
              en +
              '</button>'
            )
          })
          .join('') +
        '</div>' +
        colorInput('custom', 'Custom finish', m.custom) +
        (m.photo
          ? '<section>' +
            btn(
              'finish:' + rooms[m.photo].finish,
              'RotateCcw',
              'Original tone',
              'outline wide',
              16,
              'Restore original tone'
            ) +
            '</section>'
          : '<section>' +
            heading('Back panel') +
            segment(
              'backing',
              [
                ['wall', 'Wall'],
                ['wood', 'Wood']
              ],
              m.woodBack ? 'wood' : 'wall'
            ) +
            (!m.woodBack
              ? '<div class="colors">' +
                ['#e6e4dd', '#d3c2a9', '#c4a08c', '#879182', '#5f707b', '#48433e', '#292d32']
                  .map(
                    (col) =>
                      '<button aria-label="' +
                      col +
                      '" data-act="wall:' +
                      col +
                      '" style="background:' +
                      col +
                      '">' +
                      (m.wall === col ? icon('Check', 18) : '') +
                      '</button>'
                  )
                  .join('') +
                '</div>' +
                colorInput('wall', 'Wall colour', m.wall)
              : '') +
            '</section>')
      )
    case 'lighting':
      return (
        matchCameraButton() +
        heading('Light direction') +
        '<div class="light-direction">' +
        segment(
          'direction',
          [
            ['auto', 'Auto'],
            ['left', 'Left'],
            ['front', 'Front'],
            ['right', 'Right']
          ],
          m.autoLight ? 'auto' : m.direction
        ) +
        '</div>' +
        '<p class="light-note">' +
        (m.autoLight
          ? 'Light follows the room and nearby lamps.'
          : m.cameraLight
            ? 'Camera match applied. Adjust the colour balance for each side below.'
            : 'Custom direction. Colour adapts to the shelf.') +
        '</p>' +
        '<section>' +
        range('light', 'Brightness', m.light, 0, 100, '%') +
        range('warmth', 'Warmth', m.warmth, 0, 100, '%') +
        (m.cameraLight
          ? range('tintShift', 'Tint · magenta to green', m.tintShift, -30, 30) +
            range(
              'splitWarmth',
              'Warmth · right to left',
              m.splitWarmth,
              -32,
              32
            )
          : '') +
        (m.direction !== 'front'
          ? range('falloff', 'Side light', m.falloff, 0, 100, '%')
          : '') +
        range('match', 'Match room light', m.match, 0, 100, '%') +
        range('shadow', 'Object shadows', m.shadow, 0, 100, '%') +
        range('grounding', 'Contact shadows', m.grounding, 0, 100, '%') +
        range('contact', 'Neighbour shadows', m.contact, 0, 100, '%') +
        range('specular', 'Reflections', m.specular, 0, 100, '%') +
        range('wear', 'Surface wear', m.wear, 0, 100, '%') +
        range('led', 'Shelf lighting', m.led, 0, 100, '%') +
        '</section>' +
        btn(
          'reset-light',
          'RotateCcw',
          'Reset lighting',
          'outline wide',
          16,
          'Reset lighting'
        )
      )
    case 'camera':
      return (
        matchCameraButton() +
        (activeRoom(m) ? rigPanel(m) : '') +
        heading('Framing') +
        (m.photo
          ? toggle('mirror-room', 'Reverse the room', m.mirrored, 'FlipHorizontal2') +
            '<p>' +
            'Match the light on your face. Photos and book titles stay the right way round.' +
            '</p>'
          : '') +
        range('crop', 'Camera zoom', m.crop, 100, 160, '%') +
        (m.crop > 100
          ? range('viewX', 'Horizontal position', m.viewX, 0, 100, '%') +
            range('viewY', 'Vertical position', m.viewY, 0, 100, '%')
          : '') +
        '<section>' +
        heading('Lens') +
        segment(
          'lens',
          [
            ['sharp', 'Sharp'],
            ['natural', 'Natural'],
            ['soft', 'Soft']
          ],
          m.cameraOptics
            ? ''
            : m.focus === 0 && !m.grain
              ? 'sharp'
              : m.focus === 14 && m.grain === 19
                ? 'natural'
                : m.focus === 51 && m.grain === 24
                  ? 'soft'
                  : ''
        ) +
        (m.cameraOptics
          ? '<p>' + 'Lens and grain matched to camera.' + '</p>'
          : '') +
        range('focus', 'Lens blur', m.focus, 0, 100, '%') +
        range('aperture', 'Depth of field', m.aperture, 0, 100, '%') +
        range('distortion', 'Lens curve · preview', m.distortion, 0, 100, '%') +
        range('grain', 'Grain', m.grain, 0, 100, '%') +
        '</section>' +
        btn(
          'reset-camera',
          'RotateCcw',
          'Reset camera',
          'outline wide',
          16,
          'Reset camera'
        )
      )
    case 'uploads':
      return (
        '<button class="drop" data-act="upload">' +
        icon('ImagePlus', 29) +
        '<strong>' +
        'Upload images' +
        '</strong><span>' +
        'or drop files here' +
        '</span><small>JPG, PNG, WebP, AVIF</small></button><p>' +
        'After uploading, cut out your object or enhance it with AI. Your image stays on this device until you choose to share it.' +
        '</p><div class="cards">' +
        doc.uploads.map((u) => card(u.key, u.name, false, true)).join('') +
        '</div>'
      )
    case 'layers':
      return doc.objects.length
        ? '<div class="layers">' +
            doc.objects
              .slice()
              .reverse()
              .map(
                (o) =>
                  '<div class="' +
                  (o.id === selected ? 'active' : '') +
                  '"><button data-act="layer:' +
                  o.id +
                  '"><img src="' +
                  esc(imageFor(o.inset || o.key, m).src) +
                  '" alt=""><span>' +
                  esc(o.text || nameOf(doc, o.key)) +
                  '</span></button>' +
                  btn('moveup:' + o.id, 'ArrowUp', 'Move forward', '', 15) +
                  btn('movedown:' + o.id, 'ArrowDown', 'Move backward', '', 15) +
                  btn(
                    'lock:' + o.id,
                    o.locked ? 'Lock' : 'LockOpen',
                    'Lock / unlock',
                    '',
                    16
                  ) +
                  btn('hide:' + o.id, o.hidden ? 'EyeOff' : 'Eye', 'Visibility', '', 16) +
                  '</div>'
              )
              .join('') +
            '</div>'
        : '<p>' + 'Your shelves are empty.' + '</p>'
    case 'edit': {
      if (!item) return ''
      const o = item
      return (
        (o.color
          ? '<label class="letter">' +
            (o.author === undefined ? 'Your text' : 'Title') +
            '<input type="text" maxlength="48" data-prop="text" value="' +
            esc(o.text) +
            '"></label>' +
            (o.author !== undefined
              ? '<label class="letter">' +
                'Author' +
                '<input type="text" maxlength="35" data-prop="author" value="' +
                esc(o.author) +
                '"></label>'
              : '') +
            colorInput('color', 'Colour', o.color)
          : '<div class="current"><img src="' + esc(imageFor(o.inset || o.key, m).src) + '" alt=""></div>') +
        (o.key.startsWith('upload-') ? uploadActions() : '') +
        mountControls(o, m) +
        printOptions(o, doc) +
        '<label class="studio-label">' +
        'Surface' +
        '<select id="material" aria-describedby="surface-note">' +
        [
          ['auto', 'Automatic'],
          ['matte', 'Matte'],
          ['glass', 'Glass'],
          ['metal', 'Metal'],
          ['ceramic', 'Ceramic'],
          ['wood', 'Wood'],
          ['paper', 'Paper']
        ]
          .map(
            ([id, en]) =>
              '<option value="' +
              id +
              '" ' +
              (o.material === id ? 'selected' : '') +
              '>' +
              en +
              '</option>'
          )
          .join('') +
        '</select></label>' +
        '<small id="surface-note">Controls how this object reflects light.' +
        (o.material === 'auto' ? ' Automatic uses ' + materialOf(o.key) + '.' : '') +
        '</small><section>' +
        range('h', 'Size', Math.round(o.h), 25, 1000, ' px') +
        range('stretch', 'Width', o.stretch, 40, 175, '%') +
        (!o.mount && m.photo
          ? range('recess', 'Depth on shelf', o.recess, 0, 100, '%')
          : '') +
        range('rotate', 'Rotation', Math.round(o.rotate), -180, 180, '°') +
        toggle('flip', 'Flip horizontally', o.flip) +
        (isLamp(o.key) ? toggle('glow', 'Light glow', o.glow) : '') +
        '</section>' +
        '<section>' +
        heading('Frame') +
        segment(
          'frame',
          [
            ['none', 'None'],
            ['wood', 'Wood'],
            ['black', 'Black'],
            ['white', 'White']
          ],
          o.frame
        ) +
        '</section>' +
        '<section>' +
        range('brightness', 'Brightness', o.brightness, 30, 160, '%') +
        range('hue', 'Hue', o.hue, -180, 180, '°') +
        '</section>' +
        '<div class="row-actions">' +
        btn('backward', 'SendToBack', 'Send to back') +
        btn('forward', 'BringToFront', 'Bring to front') +
        btn('duplicate', 'Copy', 'Duplicate') +
        btn('remove', 'Trash2', 'Delete', 'danger') +
        '</div>'
      )
    }
  }
}
function colorInput(key, label, value) {
  return (
    '<label class="color-input">' +
    label +
    '<span><input type="color" value="' +
    value +
    '" data-prop="' +
    key +
    '"><small>' +
    value.toUpperCase() +
    '</small></span></label>'
  )
}
export function actionStrip(o) {
  if (o.locked)
    return btn('lock:' + o.id, 'LockOpen', 'Unlock', '', 16, 'Unlock')
  return (
    btn('edit', 'SlidersHorizontal', 'Edit object', '', 17) +
    btn(
      o.mount ? 'mount:shelf' : 'mount:hang',
      o.mount ? 'Rows3' : 'Cable',
      o.mount ? 'Place on shelf' : 'Hang from above',
      o.mount ? 'on' : '',
      17
    ) +
    btn('duplicate', 'Copy', 'Duplicate', '', 17) +
    btn('flip', 'FlipHorizontal2', 'Flip', o.flip ? 'on' : '', 17) +
    btn('panel:layers', 'Layers', 'Layers', '', 17) +
    '<i></i>' +
    btn('remove', 'Trash2', 'Delete', 'danger', 17)
  )
}
