import Map from 'ol/Map';
import View from 'ol/View';
import { Tile as TileLayer, Vector as VectorLayer } from 'ol/layer';
import { OSM, XYZ, TileWMS, Vector as VectorSource, Cluster } from 'ol/source';
import { fromLonLat, toLonLat } from 'ol/proj';
import { ScaleLine, defaults as defaultControls } from 'ol/control';
import Overlay from 'ol/Overlay';
import { Circle as CircleStyle, Fill, Icon, RegularShape, Stroke, Style, Text } from 'ol/style';
import { GeoJSON } from 'ol/format';
import { getCenter } from 'ol/extent';
import { createXYZ } from 'ol/tilegrid';
import api, { MAPSERVER_URL } from './api-client.js';
import { t, setInstanceDefault, i18nReady } from './i18n.js';
import { applyNav, initHeaderControls } from './site-nav.js';
import { formatSamplingMeta } from './sampling-meta.js';
import { showMetadataPopup } from './metadata-popup.js';

// Global variables
let map;
let appConfig = {};
let currentLayers = {};
let allRasterConfigs = [];   // every published raster layer config, for sibling-depth lookups
let profileLayers = {};
let profileColors = {};
let profileMapsetIds = {};
let profileSymbology = {};             // mapset_id -> {shape,size,color,opacity} (admin-set)
let blurredMapsetIds = new Set();        // mapset_ids whose profile coords are blurred
let locationsOnlyMapsetIds = new Set();  // mapset_ids sharing points only, no attribute data
let activeLayer = null;
let activePopup = null;   // the map info-popup overlay (set in setupPopup)

// Close the map info-popup if it's open. Called whenever the active raster
// layer changes or is unselected, so a stale popup doesn't linger.
function closeInfoPopup() {
  if (activePopup) activePopup.setPosition(undefined);
}

// ==================== Admin panel (loaded on demand) ====================

// The admin panel is a third of this page's code and only signed-in users
// ever open it, so it is fetched when first needed rather than shipped to
// every visitor.
let adminDashboard = null;          // the panel, once its code has arrived
let adminDashboardLoad = null;

function loadAdminDashboard() {
  if (!adminDashboardLoad) {
    adminDashboardLoad = import('./admin-dashboard.js').then((module) => {
      adminDashboard = module.default;
      return adminDashboard;
    });
    // A failed download is not remembered, so the next attempt retries.
    adminDashboardLoad.catch(() => { adminDashboardLoad = null; });
  }
  return adminDashboardLoad;
}

// ==================== Start-up requests ====================

// The start-up API calls do not depend on one another; only their results
// have to be applied in order (settings, map, layers, profiles, ...). They
// are all sent at once and the loaders claim them in turn, so start-up
// waits for about one network round trip rather than one per request.
let startupRequests = {};

function sendStartupRequests() {
  // The browser opens six connections per host, so the seventh request
  // queues: the two smallest responses go last.
  const calls = [
    ['settings', () => api.getSettings()],
    ['layers', () => api.getLayers()],
    ['profiles', () => api.getProfiles()],
    ['samplingPublic', () => api.getSamplingPublic()],
    ['adminDivisions', () => api.getAdminDivisions()],
    ['profileBlur', () => api.getProfileBlurFlags()],
    ['profileSymbology', () => api.getProfileSymbology()],
  ];
  startupRequests = {};
  calls.forEach(([key, call]) => {
    const pending = call();
    // The loader that claims it handles a failure; this only keeps a
    // rejection that settles before it is awaited from being reported as
    // unhandled.
    pending.catch(() => {});
    startupRequests[key] = pending;
  });
}

/** The start-up response for `key` while it is unclaimed, otherwise a fresh
 *  request (loaders that run again later must not reuse stale data). */
function startupOr(key, call) {
  const pending = startupRequests[key];
  if (!pending) return call();
  delete startupRequests[key];
  return pending;
}

// ==================== Initialization ====================

async function initializeApp() {
  try {
    console.log('Starting application initialization...');
    // On /admin the panel is the destination: open it before the map
    // initialises, so the admin never watches the map load first.
    if (location.pathname === '/admin' && api.restoreSession()) {
      showAdminPanel();
      // The panel's own first request must go out ahead of the map's
      // start-up requests, or it queues behind all of them.
      await adminPanelStarted;
    }
    sendStartupRequests();
    showLoading(true);

    // Load settings from API
    console.log('Fetching settings...');
    const settings = await startupOr('settings', () => api.getSettings());
    console.log('Settings loaded:', settings);
    appConfig = settingsArrayToObject(settings);
    await setInstanceDefault((appConfig.LANGUAGE || '').trim().toLowerCase());
    applyStaticTranslations();

    // Apply settings to UI
    applySettings();
    applySiteNav();

    // Initialize map
    console.log('Initializing map...');
    initializeMap();

    // Load layers from API
    console.log('Loading layers...');
    await loadLayers();

    // Load profiles
    console.log('Loading profiles...');
    await loadProfiles();

    // Administrative division boundaries — listed inside the "Base layers"
    // group (which loadLayers has already built).
    console.log('Loading administrative divisions...');
    await loadAdminDivisions();
    await loadSamplingDesigns();

    // Setup UI controls
    setupControls();

    // Check if user is logged in
    // if (api.restoreSession()) {
    //   showAdminPanel();
    // }
    // A signed-in visitor is likely to open the panel: fetch its code now
    // that the map itself has everything it needs.
    if (api.restoreSession()) loadAdminDashboard().catch(() => {});

    console.log('Application initialized successfully!');
    showLoading(false);
  } catch (error) {
    console.error('Failed to initialize app:', error);
    console.error('Error details:', error.message, error.stack);
    showError(t('err.loadApp') + error.message);
    showLoading(false);
  }
}

function settingsArrayToObject(settingsArray) {
  const config = {};
  settingsArray.forEach(s => config[s.key] = s.value);
  return config;
}

function applySettings() {
  // Update logo
  if (appConfig.ORG_LOGO_URL) {
    document.getElementById('site-logo').src = appConfig.ORG_LOGO_URL;
  }

  // Update title
  if (appConfig.APP_TITLE) {
    document.getElementById('site-name').textContent = appConfig.APP_TITLE;
    document.title = appConfig.APP_TITLE;
  }
}

// Shared header navigation: link the public pages when the landing is
// enabled; with the landing off the map stays a lone full-screen app and
// the nav never appears.
async function applySiteNav() {
  try {
    const site = await api.getSite();
    const nav = document.getElementById('site-nav');
    const ok = !!(site && site.enabled && site.content);
    if (ok) applyNav(location.pathname === '/admin' ? 'admin' : 'map',
                     site.content.pages, site.content);
    if (nav) nav.hidden = !ok;
  } catch (e) { /* nav stays hidden */ }
}

// The Website tab announces every publish/unpublish so the header above
// the admin panel reflects it immediately.
window.addEventListener('site:published', () => applySiteNav());

// ==================== Map Initialization ====================

function initializeMap() {
  const latitude = parseFloat(appConfig.LATITUDE || 27.5);
  const longitude = parseFloat(appConfig.LONGITUDE || 89.7);
  const zoom = parseInt(appConfig.ZOOM || 9);

  // Base layers
  const baseLayers = {
    'esri-imagery': new TileLayer({
      source: new XYZ({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attributions: 'Tiles © Esri'
      }),
      visible: appConfig.BASE_MAP_DEFAULT === 'esri-imagery'
    }),
    'osm': new TileLayer({
      source: new OSM(),
      visible: appConfig.BASE_MAP_DEFAULT === 'osm'
    }),
    'terrain': new TileLayer({
      source: new XYZ({
        url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
        attributions: '© OpenTopoMap'
      }),
      visible: appConfig.BASE_MAP_DEFAULT === 'terrain'
    }),
    // Neutral hillshade backdrop — EOX::Maps Terrain Light (WMTS via the
    // XYZ-compatible REST endpoint; rendering CC-BY 4.0).
    'eox-terrain-light': new TileLayer({
      source: new XYZ({
        url: 'https://tiles.maps.eox.at/wmts/1.0.0/terrain-light_3857/default/g/{z}/{y}/{x}.jpg',
        attributions: 'Terrain Light © EOX (CC-BY 4.0), data © OpenStreetMap contributors and others',
        maxZoom: 16
      }),
      visible: appConfig.BASE_MAP_DEFAULT === 'eox-terrain-light'
    })
  };

  map = new Map({
    target: 'map',
    layers: Object.values(baseLayers),
    view: new View({
      center: fromLonLat([longitude, latitude]),
      zoom: zoom
    }),
    controls: defaultControls({ 
      attribution: false,
      zoom: false  // Add this to remove default zoom controls
    }).extend([
      new ScaleLine({ target: 'scale-line' })
    ])
  });

  // Store base layers for later use
  map.set('baseLayers', baseLayers);
  updateControlTheme(appConfig.BASE_MAP_DEFAULT || 'esri-imagery');

  // Instance preference: start with the layer panel collapsed (burger only).
  if (appConfig.LAYER_PANEL_COLLAPSED === 'true') {
    const ls = document.getElementById('layer-switcher');
    if (ls) ls.classList.add('collapsed');
  }

  // Setup popup
  setupPopup();
}

// ==================== Layer Loading ====================

async function loadLayers() {
  try {
    const layers = await startupOr('layers', () => api.getLayers());
    allRasterConfigs = layers;

    // Main raster groups come from the catalogue classification keywords:
    // chemical and physical properties first, and anything unclassified
    // falls back to its project group as before.
    const CHEM_GROUP = t('groups.chemical');
    const PHYS_GROUP = t('groups.physical');
    const groupedLayers = layers.reduce((acc, layer) => {
      const kws = (layer.keywords || []).map(k => String(k).toLowerCase());
      let group;
      if (kws.includes('chemical')) group = CHEM_GROUP;
      else if (kws.includes('physical')) group = PHYS_GROUP;
      else group = layer.project_name || 'Rasters';
      if (!acc[group]) {
        acc[group] = [];
      }
      acc[group].push(layer);
      return acc;
    }, {});

    // Create layer groups in UI
    const layerGroupsContainer = document.getElementById('layer-groups');
    layerGroupsContainer.innerHTML = '';

    // Add data layer groups — chemical, then physical, then the rest
    const groupNames = [
      ...[CHEM_GROUP, PHYS_GROUP].filter(g => groupedLayers[g]),
      ...Object.keys(groupedLayers).filter(g => g !== CHEM_GROUP && g !== PHYS_GROUP)
    ];
    for (const groupName of groupNames) {
      addLayerGroup(layerGroupsContainer, groupName, groupedLayers[groupName]);
    }

    // Add base maps group last
    addBaseMapsGroup(layerGroupsContainer);

    // Load default layer if one is flagged in the layer list
    const defaultLayer = layers.find(l => l.is_default);
    if (defaultLayer) {
      const radio = document.getElementById(`layer-${defaultLayer.layer_id}`);
      if (radio) {
        radio.checked = true;
        switchLayer(defaultLayer);
        updateFamilyActiveStates();
      }
    }

  } catch (error) {
    console.error('Failed to load layers:', error);
    showError(t('err.loadLayers'));
  }
}

// ==================== Administrative divisions ====================
// Admin-uploaded polygon boundary layers, drawn as client-side vector layers
// (no MapServer involvement) with the symbology configured in the admin
// panel. Geometry loads lazily on the first tick of each layer's checkbox.

let adminDivisionLayers = {};   // division_id -> { layer, loaded }

function hexToRgba(hex, alpha) {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex || '');
  if (!m) return `rgba(204, 204, 204, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function adminDivisionLineDash(strokeType, width) {
  const w = Math.max(Number(width) || 1.5, 1);
  switch (strokeType) {
    case 'dashed':   return [6 * w, 4 * w];
    case 'dotted':   return [1, 3 * w];
    case 'dash-dot': return [8 * w, 3 * w, 1, 3 * w];
    default:         return undefined;   // solid / continuous
  }
}

function adminDivisionStyle(d) {
  const base = new Style({
    stroke: new Stroke({
      color: d.stroke_color || '#444444',
      width: Number(d.stroke_width) || 1.5,
      lineDash: adminDivisionLineDash(d.stroke_type, d.stroke_width),
      lineCap: d.stroke_type === 'dotted' ? 'round' : 'butt'
    }),
    fill: new Fill({
      color: hexToRgba(d.fill_color || '#cccccc',
                       d.fill_opacity == null ? 0 : Number(d.fill_opacity))
    })
  });
  if (!d.label_attribute) return base;
  // Text label per feature from the admin-chosen attribute; dark text with a
  // light halo stays readable over any basemap. Cached per value.
  const cache = {};
  return (feature) => {
    const v = feature.get(d.label_attribute);
    if (v == null || v === '') return base;
    const key = String(v);
    if (!cache[key]) {
      cache[key] = [base, new Style({
        text: new Text({
          text: key,
          font: '12px system-ui, sans-serif',
          fill: new Fill({ color: '#2b2b2b' }),
          stroke: new Stroke({ color: 'rgba(255,255,255,0.85)', width: 3 }),
          overflow: false
        })
      })];
    }
    return cache[key];
  };
}

async function loadAdminDivisions() {
  let divisions = [];
  try {
    divisions = await startupOr('adminDivisions', () => api.getAdminDivisions());
  } catch (error) {
    console.error('Failed to load administrative divisions:', error);
    return;
  }
  if (!divisions.length) return;

  // The division layers live inside the "Base layers" group, listed above
  // the basemap radios.
  const baseGroup = document.getElementById('base-layers-group');
  const contentDiv = baseGroup && baseGroup.querySelector('.layer-group-content');
  if (!contentDiv) {
    console.error('Base layers group not found — cannot list administrative divisions');
    return;
  }
  const frag = document.createDocumentFragment();

  divisions.forEach(d => {
    const item = document.createElement('div');
    item.className = 'layer-item';
    const cbId = `admdiv-${d.division_id}`;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = cbId;
    const label = document.createElement('label');
    label.htmlFor = cbId;
    label.textContent = d.name;
    item.appendChild(cb);
    item.appendChild(label);
    frag.appendChild(item);

    // Above rasters (zIndex 0) but under profile clusters (1000).
    const layer = new VectorLayer({
      source: new VectorSource(),
      style: adminDivisionStyle(d),
      zIndex: 900,
      visible: false,
      // Zoom visibility: render only when zoomed in beyond this level
      // (NULL/0 = always). The checkbox still controls overall visibility.
      minZoom: (d.min_zoom != null && d.min_zoom > 0) ? d.min_zoom : -Infinity
    });
    map.addLayer(layer);
    adminDivisionLayers[d.division_id] = { layer, loaded: false };

    const applyVisibility = async (checked) => {
      const entry = adminDivisionLayers[d.division_id];
      if (checked && !entry.loaded) {
        try {
          const fc = await api.getAdminDivisionGeoJson(d.division_id);
          entry.layer.getSource().addFeatures(
            new GeoJSON().readFeatures(fc, { featureProjection: 'EPSG:3857' }));
          entry.loaded = true;
        } catch (err) {
          console.error('Failed to load division layer:', err);
          cb.checked = false;
          return;
        }
      }
      entry.layer.setVisible(checked);
    };
    cb.addEventListener('change', (e) => applyVisibility(e.target.checked));

    // Published layers start ticked unless the admin set Active = No.
    // Deliberately not awaited — geometry downloads must not delay start-up.
    const startActive = d.active_default !== false;
    cb.checked = startActive;
    if (startActive) applyVisibility(true);
  });

  contentDiv.insertBefore(frag, contentDiv.firstChild);
}

function addBaseMapsGroup(container) {
  const groupDiv = document.createElement('div');
  groupDiv.className = 'layer-group collapsed';
  groupDiv.id = 'base-layers-group';
  groupDiv.innerHTML = `
    <div class="layer-group-header">${t('groups.baseLayers')}</div>
    <div class="layer-group-content">
      <div class="layer-item">
        <input type="radio" name="basemap" id="basemap-esri" value="esri-imagery" 
               ${appConfig.BASE_MAP_DEFAULT === 'esri-imagery' ? 'checked' : ''}>
        <label for="basemap-esri">${t('basemap.satellite')}</label>
      </div>
      <div class="layer-item">
        <input type="radio" name="basemap" id="basemap-osm" value="osm"
               ${appConfig.BASE_MAP_DEFAULT === 'osm' ? 'checked' : ''}>
        <label for="basemap-osm">${t('basemap.osm')}</label>
      </div>
      <div class="layer-item">
        <input type="radio" name="basemap" id="basemap-terrain" value="terrain"
               ${appConfig.BASE_MAP_DEFAULT === 'terrain' ? 'checked' : ''}>
        <label for="basemap-terrain">${t('basemap.terrain')}</label>
      </div>
      <div class="layer-item">
        <input type="radio" name="basemap" id="basemap-eox" value="eox-terrain-light"
               ${appConfig.BASE_MAP_DEFAULT === 'eox-terrain-light' ? 'checked' : ''}>
        <label for="basemap-eox">${t('basemap.eox')}</label>
      </div>
    </div>
  `;

  container.appendChild(groupDiv);

  // Add event listeners for basemap switching
  groupDiv.querySelectorAll('input[name="basemap"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      switchBasemap(e.target.value);
    });
  });

  // Make group collapsible (expanded by default)
  groupDiv.querySelector('.layer-group-header').addEventListener('click', () => {
    groupDiv.classList.toggle('collapsed');
  });
}

function groupDisplayName(name) {
  // Historic project-name override, now also the translation hook.
  if (name === 'Soil Nutrients') return t('groups.maps');
  return name;
}

function addLayerGroup(container, groupName, layers) {
  const groupDiv = document.createElement('div');
  groupDiv.className = 'layer-group';
  const displayName = groupDisplayName(groupName);

  const headerDiv = document.createElement('div');
  headerDiv.className = 'layer-group-header';
  headerDiv.textContent = displayName;
  groupDiv.appendChild(headerDiv);

  const contentDiv = document.createElement('div');
  contentDiv.className = 'layer-group-content';

  // Tag filter (driven by layer.keywords) — shown for any group that has
  // keywords. Catalogue-wide keywords that would match everything stay in
  // the DB for metadata but are not offered as UI filter chips.
  let activeTags = new Set();
  {
    const allTags = new Set();
    layers.forEach(l => (l.keywords || []).forEach(k => {
      if (k && !SPC_HIDDEN_KEYWORDS.has(String(k).toLowerCase())) allTags.add(k);
    }));
    if (allTags.size > 0) {
      const filterWrapper = document.createElement('div');
      filterWrapper.className = 'layer-tag-filter-wrapper';

      const filterDiv = document.createElement('div');
      filterDiv.className = 'layer-tag-filter';
      Array.from(allTags).sort().forEach(tag => {
        const chip = document.createElement('span');
        chip.className = 'layer-tag';
        chip.textContent = tag;
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          if (activeTags.has(tag)) {
            activeTags.delete(tag);
            chip.classList.remove('active');
          } else {
            activeTags.add(tag);
            chip.classList.add('active');
          }
          applyTagFilter();
        });
        filterDiv.appendChild(chip);
      });
      filterWrapper.appendChild(filterDiv);

      contentDiv.appendChild(filterWrapper);
    }
  }

  // Group rasters of the same soil property and year into one collapsible
  // family entry (the depth/statistic variants become compact children);
  // single-layer properties render as a plain item, exactly as before.
  const itemByLayerId = {};   // family key (or layer_id) -> rendered element + keywords
  const famIndex = {};
  const families = [];
  layers.forEach(l => {
    const key = rasterBaseAndYear(l).base;   // one family per property, all years
    if (!famIndex[key]) {
      famIndex[key] = { key, layers: [] };
      families.push(famIndex[key]);
    }
    famIndex[key].layers.push(l);
  });
  families.forEach(f => {
    const keywords = [];
    f.layers.forEach(l => (l.keywords || []).forEach(k => k && keywords.push(k)));
    // Single-layer properties render as a family too, so every entry in the
    // panel reads the same way.
    const el = createLayerFamily(f.layers);
    itemByLayerId[f.key] = { el, keywords };
    contentDiv.appendChild(el);
  });

  function applyTagFilter() {
    Object.values(itemByLayerId).forEach(({ el, keywords }) => {
      const visible = activeTags.size === 0 ||
        keywords.some(k => activeTags.has(k));
      el.style.display = visible ? '' : 'none';
    });
  }

  groupDiv.appendChild(contentDiv);
  container.appendChild(groupDiv);

  // Make group collapsible (expanded by default)
  headerDiv.addEventListener('click', () => {
    groupDiv.classList.toggle('collapsed');
  });
}

// One collapsible panel entry for a whole property family (every year,
// depth interval and statistical dimension of the same raster). The header
// carries the shared name and unit; expanding shows one tab per year
// (newest first) with that year's depth/statistic layers beneath it.
function createLayerFamily(famLayers) {
  const { base } = rasterBaseAndYear(famLayers[0]);
  const unit = famLayers[0].unit_of_measure_id || '';
  const famDiv = document.createElement('div');
  famDiv.className = 'layer-family collapsed';

  const head = document.createElement('div');
  head.className = 'layer-family-header';
  const famName = unit ? `${base} (${unit})` : base;
  head.innerHTML = `
    <svg class="family-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
    <span class="family-name" title="${famName}">${famName}</span>
    <span class="family-count">${famLayers.length}</span>`;
  famDiv.appendChild(head);

  const kids = document.createElement('div');
  kids.className = 'layer-family-children';

  const byYear = Object.create(null);
  famLayers.forEach(l => {
    const y = String(rasterBaseAndYear(l).year || '—');
    (byYear[y] = byYear[y] || []).push(l);
  });
  const years = Object.keys(byYear).sort((a, b) => (Number(b) || 0) - (Number(a) || 0));

  // Year tabs (only when there is more than one vintage).
  const panes = Object.create(null);
  let tabs = null;
  if (years.length > 1) {
    tabs = document.createElement('div');
    tabs.className = 'family-years';
    kids.appendChild(tabs);
  }
  let defaultYear = null;
  const activateYear = (year) => {
    years.forEach(y => {
      panes[y].classList.toggle('active', y === year);
      if (tabs) tabs.querySelector(`[data-year="${y}"]`).classList.toggle('active', y === year);
    });
  };

  years.forEach((y, idx) => {
    if (tabs) {
      const tab = document.createElement('span');
      tab.className = 'family-year-tab' + (idx === 0 ? ' active' : '');
      tab.dataset.year = y;
      tab.textContent = y;
      tab.addEventListener('click', () => activateYear(y));
      tabs.appendChild(tab);
    }
    const pane = document.createElement('div');
    pane.className = 'family-year-pane' + (idx === 0 ? ' active' : '');
    panes[y] = pane;

    const sorted = [...byYear[y]].sort((a, b) => {
      const da = parseDepthDim(a.dimension);
      const db = parseDepthDim(b.dimension);
      if (da && db && (da.top !== db.top || da.bottom !== db.bottom)) {
        return (da.top - db.top) || (da.bottom - db.bottom);
      }
      if (!!da !== !!db) return da ? -1 : 1;
      const sa = (a.dimension_stats || 'X').toUpperCase();
      const sb = (b.dimension_stats || 'X').toUpperCase();
      if (sa === sb) return 0;
      if (sa === 'MEAN') return -1;
      if (sb === 'MEAN') return 1;
      return sa.localeCompare(sb);
    });
    sorted.forEach(l => {
      const d = parseDepthDim(l.dimension);
      const depthLabel = d ? `${d.top}–${d.bottom} cm` : (l.dimension || '');
      const stats = (!l.dimension_stats || l.dimension_stats === 'X') ? '' : l.dimension_stats;
      const short = [depthLabel, stats].filter(Boolean).join(' · ') || l.property_name;
      pane.appendChild(createLayerItem(l, short));
      if (l.is_default) {
        famDiv.classList.remove('collapsed');
        defaultYear = y;
      }
    });
    kids.appendChild(pane);
  });
  if (defaultYear) activateYear(defaultYear);

  famDiv.appendChild(kids);
  head.addEventListener('click', () => famDiv.classList.toggle('collapsed'));
  return famDiv;
}

// Tint the header of the family whose child layer is the active one.
function updateFamilyActiveStates() {
  document.querySelectorAll('.layer-family').forEach(f => {
    f.classList.toggle('has-active', !!f.querySelector('input[name="data-layer"]:checked'));
  });
}

function createLayerItem(layer, shortLabel) {
  const itemDiv = document.createElement('div');
  itemDiv.className = 'layer-item';

  // e.g. "Bulk Density of the fine earth fraction (2024, 0-30, MEAN, kg/dm³)"
  // — year (from mapset.creation_date), depth, statistical dimension and
  // unit in one parenthesis. A trailing "(YYYY)" in the title is stripped so
  // the year isn't shown twice (and serves as fallback when creation_date is
  // not set). "X" means "no statistical dimension" and is not shown.
  // Inside a family entry the shared parts live on the header, so the item
  // shows only the passed-in short label (depth · statistic).
  const ym = /^(.*)\s+\((\d{4})\)\s*$/.exec(layer.property_name || '');
  const baseName = ym ? ym[1] : layer.property_name;
  const year = layer.year || (ym && ym[2]);
  const stats = layer.dimension_stats === 'X' ? null : layer.dimension_stats;
  // A scanned map (RGB image) has no depth, statistic or unit worth showing.
  const dims = (layer.is_image ? [year] : [year, layer.dimension, stats, layer.unit_of_measure_id])
    .filter(Boolean).join(', ');
  const layerName = dims ? `${baseName} (${dims})` : layer.property_name;

  itemDiv.innerHTML = `
    <input type="radio" name="data-layer" id="layer-${layer.layer_id}" value="${layer.layer_id}">
    <label for="layer-${layer.layer_id}" title="${layerName}">${shortLabel || layerName}</label>
    <div class="layer-icons">
      ${layer.metadata_url ? `<a href="#" class="metadata-link" data-url="${layer.metadata_url}" title="${t('icons.metadata')}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23666' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 3h7l5 5v13H7z'/%3E%3Cpath d='M14 3v5h5M10 13h6M10 17h6'/%3E%3C/svg%3E" alt="${t('icons.info')}"></a>` : ''}
      ${layer.download_url ? `<a href="${layer.download_url}" download title="${t('icons.downloadGeotiff')}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23666'%3E%3Cpath d='M5 20h14v-2H5m14-9h-4V3H9v6H5l7 7 7-7z'/%3E%3C/svg%3E" alt="${t('icons.download')}"></a>` : ''}
    </div>
  `;

  const radio = itemDiv.querySelector('input[type="radio"]');
  // Track pre-click state so a click on an already-selected radio toggles it off
  let wasChecked = false;
  itemDiv.addEventListener('mousedown', () => { wasChecked = radio.checked; });
  radio.addEventListener('click', (e) => {
    if (wasChecked) {
      e.preventDefault();
      radio.checked = false;
      closeInfoPopup();   // layer unselected → drop any open info-popup
      if (activeLayer) {
        map.removeLayer(activeLayer);
        activeLayer = null;
        const legend = document.getElementById('legend');
        if (legend) legend.style.display = 'none';
      }
      updateFamilyActiveStates();
    }
  });
  radio.addEventListener('change', (e) => {
    if (e.target.checked) {
      switchLayer(layer);
      updateFamilyActiveStates();
    }
  });

  // Add metadata link handler
  const metadataLink = itemDiv.querySelector('.metadata-link');
  if (metadataLink) {
    metadataLink.addEventListener('click', async (e) => {
      e.preventDefault();
      const metadataUrl = e.currentTarget.dataset.url;
      await showMetadataPopup(metadataUrl);
    });
  }

  return itemDiv;
}

// The floating controls are white glyphs — unreadable over light basemaps.
// Flip the family dark whenever a light basemap is active.
const LIGHT_BASEMAPS = new Set(['osm', 'terrain', 'eox-terrain-light']);
function updateControlTheme(basemapId) {
  document.body.classList.toggle('light-basemap', LIGHT_BASEMAPS.has(basemapId));
}

// Keep the map chrome visible around the attribute panel: when it is docked
// to the bottom, lift the legend and scale bar above it; when docked to the
// right, shift the legend and the zoom/north controls left of it; floating
// (or closed), everything stays put.
function updateBottomOverlays() {
  const panel = document.getElementById('profiles-data-modal');
  const open = panel && panel.style.display !== 'none';
  const mode = (open && panel._mode) || 'float';
  const legend = document.getElementById('legend');
  const scale = document.querySelector('.scale-line');
  const controls = document.querySelector('.map-controls');
  const bottomOffset = (mode === 'bottom') ? panel.getBoundingClientRect().height : 0;
  const rightOffset = (mode === 'right') ? panel.getBoundingClientRect().width : 0;
  if (legend) {
    legend.style.bottom = bottomOffset ? `${bottomOffset + 40}px` : '';
    legend.style.right = rightOffset ? `${rightOffset + 20}px` : '';
  }
  if (scale) scale.style.bottom = bottomOffset ? `${bottomOffset + 8}px` : '';
  if (controls) controls.style.right = rightOffset ? `${rightOffset + 14}px` : '';
  // Theme/login/language live in the fixed header bar now — panels never
  // overlap them, so no shifting needed.
}

function switchBasemap(basemapId) {
  updateControlTheme(basemapId);
  const baseLayers = map.get('baseLayers');
  Object.entries(baseLayers).forEach(([id, layer]) => {
    layer.setVisible(id === basemapId);
  });
}

function switchLayer(layerConfig) {
  // A different layer is being selected → drop any open info-popup.
  closeInfoPopup();
  // Remove currently active layer
  if (activeLayer) {
    map.removeLayer(activeLayer);
    document.getElementById('legend').style.display = 'none';
  }

  // Create and add new layer
  const layer = createWMSLayer(layerConfig);
  map.addLayer(layer);
  activeLayer = layer;

  // Reflect the layer's starting opacity on the slider.
  const opacitySlider = document.getElementById('opacity');
  if (opacitySlider) {
    opacitySlider.value = layerConfig.default_opacity == null ? 1 : Number(layerConfig.default_opacity);
  }

  // Show legend (dynamic when the layer ships legend classes).
  showLegend(layerConfig);

  // Store current layer config
  currentLayers[layerConfig.layer_id] = layerConfig;
}

// Rasters are requested on a fixed tile grid, so every visitor asks for the
// same images and browser and server caches can reuse them. 512 px tiles,
// not the default 256: a quarter of the requests, which matters while
// browsers open only six connections per host.
const WMS_TILE_GRID = createXYZ({ tileSize: 512 });

// MapServer runs a handful of worker processes, and a request that finds
// them all busy waits a full second before another worker is started. A
// burst of uncached tiles is therefore fed to it a few at a time.
const WMS_TILE_CONCURRENCY = 4;
let wmsTilesLoading = 0;
const wmsTileQueue = [];

function loadWmsTile(tile, src) {
  const start = () => {
    wmsTilesLoading++;
    const image = tile.getImage();
    const finished = () => {
      image.removeEventListener('load', finished);
      image.removeEventListener('error', finished);
      wmsTilesLoading--;
      const next = wmsTileQueue.shift();
      if (next) next();
    };
    image.addEventListener('load', finished);
    image.addEventListener('error', finished);
    image.src = src;
  };
  if (wmsTilesLoading < WMS_TILE_CONCURRENCY) start();
  else wmsTileQueue.push(start);
}

function createWMSLayer(layerConfig) {
  // Parse the get_map_url to extract the map parameter AND the cache-buster
  // token (_v) the API stamps on so re-rendered tiles aren't served from
  // browser / proxy cache.
  let mapParam = null;
  let cacheToken = null;

  if (layerConfig.get_map_url) {
    try {
      const url = new URL(layerConfig.get_map_url);
      mapParam = url.searchParams.get('map');
      cacheToken = url.searchParams.get('_v');
    } catch (e) {
      console.warn('Could not parse get_map_url:', layerConfig.get_map_url);
    }
  }

  // MapServer base URL
  const mapServerUrl = MAPSERVER_URL;

  const params = {
    'LAYERS': layerConfig.layer_id,
    'FORMAT': 'image/png',
    'TRANSPARENT': true
  };

  // Add map parameter if found
  if (mapParam) {
    params['map'] = mapParam;
  }
  if (cacheToken) {
    params['_v'] = cacheToken;
  }

  const layer = new TileLayer({
    source: new TileWMS({
      url: mapServerUrl,
      params: params,
      serverType: 'mapserver',
      tileGrid: WMS_TILE_GRID,
      tileLoadFunction: loadWmsTile,
      // Between zoom levels the browser scales the tiles: it must repeat
      // pixels, never blend neighbours into colours the legend does not have.
      // A scanned map (RGB image) is a picture with no legend: smoothing it
      // keeps print and linework readable.
      interpolate: !!layerConfig.is_image,
      // A fade-in would show through a semi-transparent layer as flicker.
      transition: 0
    })
  });

  layer.set('layerId', layerConfig.layer_id);
  layer.set('featureInfoUrl', layerConfig.get_feature_info_url);
  // Admin-set initial opacity (the visitor's slider still overrides it).
  layer.setOpacity(layerConfig.default_opacity == null ? 1 : Number(layerConfig.default_opacity));

  return layer;
}


// ==================== Metadata ====================

// Allow only http(s) URLs through; everything else (javascript:, data:, etc.) becomes "#".
// MapServer URLs are emitted server-side as absolute http://localhost/mapserver/…
// (the API's MAPSERVER_WMS_URL), which points at the visitor's own machine, not
// the SIS host — so preview images and WMS links fail to load. Strip the origin
// so the browser requests /mapserver/… on whatever origin served the app.
function relMapserverUrl(url) {
  if (!url) return url;
  try {
    const u = new URL(url, window.location.origin);
    return /\/mapserver\b/.test(u.pathname) ? (u.pathname + u.search) : url;
  } catch (e) { return url; }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}


async function loadSamplingDesigns() {
  // Published sampling designs (admin → Sampling design tab) rendered as
  // vector layers: PSU/SSU cell outlines + the sample points, replacements
  // drawn smaller and fainter. One panel group, one row per design, with
  // the design's auto-generated abstract behind the metadata icon.
  let designs = [];
  try {
    designs = await startupOr('samplingPublic', () => api.getSamplingPublic());
  } catch (e) {
    console.error('Failed to load sampling designs:', e);
    return;
  }
  if (!designs.length) return;

  const group = document.createElement('div');
  group.className = 'layer-group';
  const header = document.createElement('div');
  header.className = 'layer-group-header';
  header.textContent = t('groups.sampling');
  const content = document.createElement('div');
  content.className = 'layer-group-content';
  group.appendChild(header);
  group.appendChild(content);

  designs.forEach((d) => {
    const styleFactory = (rawSym) => {
    // Per-layer symbology (structured), tolerating the legacy flat form.
    const raw = rawSym || {};
    const flat = { shape: raw.shape || 'circle', size: Number(raw.size) || 7,
                   color: raw.color || '#d97706',
                   opacity: raw.opacity != null ? Number(raw.opacity) : 1 };
    const cellCol = raw.outline_color || flat.color;
    const sym = {
      point: { ...flat, ...(raw.point || {}) },
      replacement: { shape: flat.shape, size: Math.max(3, flat.size - 3),
                     color: flat.color, opacity: flat.opacity * 0.45,
                     ...(raw.replacement || {}) },
      psu: { color: cellCol, width: 2, opacity: 0.9, style: 'solid', ...(raw.psu || {}) },
      ssu: { color: cellCol, width: 1, opacity: 0.7, style: 'dashed', ...(raw.ssu || {}) },
    };
    const DASHES = { solid: undefined, dashed: [4, 3], dotted: [1, 3] };

    const mkPoint = (p) => {
      const fill = new Fill({ color: hexWithAlpha(p.color, p.opacity) });
      const stroke = new Stroke({ color: '#ffffff', width: 1.2 });
      const radius = Number(p.size) || 7;
      if (p.shape === 'square') {
        return new RegularShape({ points: 4, radius, angle: Math.PI / 4, fill, stroke });
      }
      if (p.shape === 'triangle') {
        return new RegularShape({ points: 3, radius, fill, stroke });
      }
      return new CircleStyle({ radius, fill, stroke });
    };
    const mkCell = (cc) => new Style({
      stroke: new Stroke({
        color: hexWithAlpha(cc.color, cc.opacity),
        width: Number(cc.width) || 1,
        lineDash: DASHES[cc.style] }),
      // Near-invisible fill: without one, OpenLayers only hit-tests the
      // outline, so clicks inside the cell would never open the popup.
      fill: new Fill({ color: 'rgba(255,255,255,0.01)' }),
    });
    const styles = {
      psu: mkCell(sym.psu),
      ssu: mkCell(sym.ssu),
      target: new Style({ image: mkPoint(sym.point) }),
      replacement: new Style({ image: mkPoint(sym.replacement) }),
    };
    const DESIGN_LABEL_RES = 40;   // sample-id labels appear when zoomed in
    const styleFn = (feature, resolution) => {
      const kind = feature.get('kind');
      if (kind === 'psu') return styles.psu;
      if (kind === 'ssu') return styles.ssu;
      const isTarget = (feature.get('rank') || 0) === 0;
      if (isTarget && resolution < DESIGN_LABEL_RES && feature.get('sample_id')) {
        return new Style({
          image: mkPoint(sym.point),
          text: new Text({
            text: feature.get('sample_id'),
            offsetY: -(Number(sym.point.size) || 7) - 8,
            font: '11px var(--font-sans, sans-serif)',
            fill: new Fill({ color: '#222' }),
            stroke: new Stroke({ color: 'rgba(255,255,255,0.9)', width: 2.5 }),
          }),
        });
      }
      return isTarget ? styles.target : styles.replacement;
    };
    return styleFn;
    };
    const layer = new VectorLayer({
      source: new VectorSource({
        features: new GeoJSON().readFeatures(d.features,
          { featureProjection: 'EPSG:3857' }),
      }),
      style: styleFactory(d.symbology),
      visible: d.active_default !== false,
      zIndex: 900,
    });
    map.addLayer(layer);
    // Admin tab saves restyle the layer in place (same SPA, same session).
    window.addEventListener('sampling:symbology', (ev) => {
      if (ev.detail && ev.detail.design_id === d.design_id) {
        layer.setStyle(styleFactory(ev.detail.symbology));
      }
    });

    const item = document.createElement('div');
    item.className = 'layer-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = `sdlayer-${d.design_id}`;
    cb.checked = d.active_default !== false;
    cb.addEventListener('change', () => layer.setVisible(cb.checked));
    const label = document.createElement('label');
    label.htmlFor = cb.id;
    label.textContent = d.name;
    item.appendChild(cb);
    item.appendChild(label);
    if (d.abstract) {
      const icons = document.createElement('div');
      icons.className = 'layer-icons';
      icons.innerHTML = `<a href="#" title="${t('icons.metadata')}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23666' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 3h7l5 5v13H7z'/%3E%3Cpath d='M14 3v5h5M10 13h6M10 17h6'/%3E%3C/svg%3E" alt="${t('icons.info')}"></a>`;
      icons.querySelector('a').addEventListener('click', (ev) => {
        ev.preventDefault();
        showHtmlPopup(formatSamplingMeta(d.name, d.manifest, d.abstract));
      });
      item.appendChild(icons);
    }
    content.appendChild(item);
  });

  const panel = document.querySelector('.layer-panel .layer-panel-content')
    || document.getElementById('layer-panel');
  const baseGroup = document.getElementById('base-layers-group');
  if (baseGroup && baseGroup.parentNode) {
    baseGroup.parentNode.insertBefore(group, baseGroup);
  } else if (panel) {
    panel.appendChild(group);
  }
}

function showDesignFeaturePopup(evt, feature, popupOverlay) {
  const kind = feature.get('kind');
  const rank = feature.get('rank') || 0;
  const title = kind === 'point'
    ? (feature.get('sample_id') || t('groups.sampling'))
    : `${kind.toUpperCase()} ${feature.get(kind) || ''}`;
  const sub = kind === 'point'
    ? (rank === 0 ? t('sd.target') : `${t('sd.replacement')} R${rank}`)
    : (kind === 'psu' ? t('a.sd.symPsu') : t('a.sd.symSsu'));
  const rows = [];
  if (kind === 'point') rows.push([t('a.sd.psus'), feature.get('psu')], [t('a.sd.ssus'), feature.get('ssu')]);
  const props = feature.getProperties();
  Object.keys(props).filter((k) => k.startsWith('cov_')).sort().forEach((k) => {
    const v = props[k];
    rows.push([k.slice(4), v == null ? '—' : v]);
  });
  const html = `
    <div style="min-width:190px;">
      <strong>${escapeHtml(title)}</strong>
      <div style="color:var(--color-text-muted);font-size:12px;margin-bottom:6px;">${escapeHtml(sub)}</div>
      <table style="border-collapse:collapse;font-size:12.5px;">
        ${rows.map(([k, v]) => `<tr>
          <td style="padding:1px 10px 1px 0;color:var(--color-text-muted);">${escapeHtml(String(k))}</td>
          <td style="padding:1px 0;">${escapeHtml(String(v ?? ''))}</td></tr>`).join('')}
      </table>
    </div>`;
  document.getElementById('popup-content').innerHTML = html;
  popupOverlay.setPosition(evt.coordinate);
}

function hexWithAlpha(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function showHtmlPopup(html) {
  // html comes from our own formatter (every data value escaped there).
  const modal = document.createElement('div');
  modal.style.cssText = 'position: fixed; inset: 0; background: rgba(0,0,0,0.7); z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 20px;';
  modal.innerHTML = `
    <div style="background: var(--color-surface); color: var(--color-text); border-radius: 8px; max-width: 720px; max-height: 82vh; overflow: auto; padding: 22px 26px;">${html}</div>`;
  modal.addEventListener('click', (ev) => { if (ev.target === modal) modal.remove(); });
  document.body.appendChild(modal);
}

// ==================== Profile Layer ====================



async function loadProfiles() {
  try {
    const profiles = await startupOr('profiles', () => api.getProfiles());

    // Which profile layers have spatial blur applied (booleans only — the
    // radius is never sent). Used to warn that locations are approximate.
    try {
      const flags = await startupOr('profileBlur', () => api.getProfileBlurFlags());
      blurredMapsetIds = new Set((flags && flags.blurred_mapset_ids) || []);
      locationsOnlyMapsetIds = new Set((flags && flags.locations_only_mapset_ids) || []);
    } catch (e) {
      blurredMapsetIds = new Set();
      locationsOnlyMapsetIds = new Set();
    }

    if (!profiles || profiles.length === 0) {
      console.log(t('profiles.noneInDb'));
      return;
    }

    console.log('Loading profiles:', profiles.length);
    console.log('First profile sample:', profiles[0]);
    
    // Get unique project names
    const projectNames = [...new Set(profiles.map(p => p.project_name || t('profiles.unknownProject')))];
    console.log('Projects found:', projectNames);

    // Generate colors for each project
    // Default symbology: every project starts as a brown soil-profile bar;
    // per-project colours/shapes come from the admin symbology below.
    profileColors = {};
    projectNames.forEach(n => { profileColors[n] = '#63452C'; });

    // Map project_name → mapset_id so the layer-control row can link to the
    // ISO 19139 metadata popup (the stub mapset_id is also the catalogue id).
    profileMapsetIds = {};
    profiles.forEach(p => {
      const name = p.project_name || t('profiles.unknownProject');
      if (p.mapset_id && !profileMapsetIds[name]) {
        profileMapsetIds[name] = p.mapset_id;
      }
    });

    // Admin-set marker symbology (shape/size/colour/opacity per project);
    // a configured colour overrides the generated palette entry.
    try {
      profileSymbology = await startupOr('profileSymbology', () => api.getProfileSymbology()) || {};
    } catch (e) {
      console.warn('profile symbology unavailable:', e.message);
      profileSymbology = {};
    }
    Object.entries(profileMapsetIds).forEach(([name, mapsetId]) => {
      const sym = profileSymbology[mapsetId];
      if (sym && sym.color) profileColors[name] = sym.color;
    });

    // Admin-defined panel order (lower first, unset last, then by name).
    projectNames.sort((a, b) => {
      const oa = (profileSymbology[profileMapsetIds[a]] || {}).order;
      const ob = (profileSymbology[profileMapsetIds[b]] || {}).order;
      const na = oa == null ? Infinity : Number(oa);
      const nb = ob == null ? Infinity : Number(ob);
      return na - nb || a.localeCompare(b);
    });
    const orderedColors = {};
    projectNames.forEach(n => { orderedColors[n] = profileColors[n]; });
    profileColors = orderedColors;
    
    // Create GeoJSON format parser
    const geoJsonFormat = new GeoJSON();
    
    // Create ALL features in one array (not separated by project)
    const allFeatures = profiles.map(profile => {
      try {
        if (!profile.geometry) {
          console.warn('Profile missing geometry:', profile.profile_code);
          return null;
        }

        const feature = geoJsonFormat.readFeature(profile.geometry, {
          dataProjection: 'EPSG:4326',
          featureProjection: 'EPSG:3857'
        });
        
        // Set properties including project name for styling
        const coords = profile.geometry && profile.geometry.coordinates;
        feature.setProperties({
          profile_id: profile.gid,
          profile_code: profile.profile_code,
          project_name: profile.project_name || t('profiles.unknownProject'),
          altitude: profile.altitude,
          date: profile.date,
          sampling_date: profile.date,
          longitude: Array.isArray(coords) ? coords[0] : null,
          latitude: Array.isArray(coords) ? coords[1] : null
        });
        
        return feature;
      } catch (e) {
        console.error('Failed to create feature for profile:', profile.profile_code, e);
        return null;
      }
    }).filter(f => f !== null);

    if (allFeatures.length === 0) {
      console.warn(t('profiles.noValidFeatures'));
      return;
    }

    console.log(`Created ${allFeatures.length} total features`);

    // Group features by project for per-dataset clustering
    const featuresByProject = {};
    projectNames.forEach(name => { featuresByProject[name] = []; });
    allFeatures.forEach(f => {
      const name = f.get('project_name');
      (featuresByProject[name] = featuresByProject[name] || []).push(f);
    });

    // Build one clustered layer per project. Clustering is looser than it
    // was (45px) and switches off entirely once zoomed past
    // PROFILE_UNCLUSTER_RES, so individual profiles appear early.
    const clusterSources = [];
    projectNames.forEach(name => {
      const vectorSource = new VectorSource({ features: featuresByProject[name] });
      const clusterSource = new Cluster({ distance: 45, source: vectorSource });
      clusterSources.push(clusterSource);
      // Admin can publish a layer without activating it by default — it then
      // starts unticked and the visitor opts in.
      const startVisible = projectSymbology(name).active !== false;
      const layer = new VectorLayer({
        source: clusterSource,
        style: getUnifiedClusterStyle,
        zIndex: 1000,
        visible: startVisible
      });
      layer.set('name', name);
      profileLayers[name] = { visible: startVisible, layer };
      map.addLayer(layer);
    });

    const applyClusterDistance = () => {
      const res = map.getView().getResolution() || 0;
      const d = res < PROFILE_UNCLUSTER_RES ? 0 : 45;
      clusterSources.forEach(s => { if (s.getDistance() !== d) s.setDistance(d); });
    };
    map.getView().on('change:resolution', applyClusterDistance);
    applyClusterDistance();

    // Keep a combined reference used by the data panel and highlight layer
    profileLayers['all'] = { get: (key) => key === 'allFeatures' ? allFeatures : undefined };

    // Add checkbox controls
    addProfileLayerControl();

  } catch (error) {
    console.error('Failed to load profiles:', error);
    console.error('Error details:', error.message, error.stack);
  }
}



// Below this view resolution (m/px) profiles stop clustering altogether…
const PROFILE_UNCLUSTER_RES = 100;
// …and below this one (the scale bar reads about 2 km) each point carries
// its profile code as a label.
const PROFILE_LABEL_RES = 30;

function getUnifiedClusterStyle(feature, resolution) {
  const features = feature.get('features');
  const size = features.length;
  
  if (size > 1) {
    // Clustered style - count projects in cluster
    const projectCounts = {};
    features.forEach(f => {
      const projectName = f.get('project_name');
      projectCounts[projectName] = (projectCounts[projectName] || 0) + 1;
    });
    
    // Get dominant project color (project with most profiles in cluster)
    let dominantProject = Object.keys(projectCounts)[0];
    let maxCount = 0;
    Object.entries(projectCounts).forEach(([project, count]) => {
      if (count > maxCount) {
        maxCount = count;
        dominantProject = project;
      }
    });
    
    const color = profileColors[dominantProject] || '#63452C';
    const sym = projectSymbology(dominantProject);
    const clusterOpacity = sym.opacity == null ? 0.8 : Number(sym.opacity);

    // Convert hex to rgba
    const hexToRgba = (hex, alpha) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    
    // Clusters wear the dominant project's symbology too — same shape,
    // colour and opacity as its single points, sized by member count.
    return new Style({
      image: markerImage(
        sym.shape || 'profile',
        15 + Math.min(size / 2, 10),
        new Fill({ color: hexToRgba(color, clusterOpacity) }),
        new Stroke({ color: color, width: 2 }),
        color, clusterOpacity
      ),
      text: new Text({
        text: size.toString(),
        fill: new Fill({ color: '#fff' }),
        font: 'bold 12px sans-serif'
      })
    });
  } else {
    // Single point style - use project color
    const projectName = features[0].get('project_name');
    const color = profileColors[projectName] || '#63452C';
    
    const hexToRgba = (hex, alpha) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    
    const sym = projectSymbology(projectName);
    const label = (resolution != null && resolution <= PROFILE_LABEL_RES)
      ? new Text({
          text: String(features[0].get('profile_code') || ''),
          offsetY: -14,
          font: '11px "IBM Plex Mono", monospace',
          fill: new Fill({ color: '#2b2b2b' }),
          stroke: new Stroke({ color: 'rgba(255,255,255,0.85)', width: 3 })
        })
      : undefined;
    return new Style({
      text: label,
      image: markerImage(
        sym.shape || 'profile',
        sym.size == null ? 8 : Number(sym.size),
        new Fill({ color: hexToRgba(color, sym.opacity == null ? 0.8 : Number(sym.opacity)) }),
        new Stroke({ color: '#fff', width: 2 }),
        color, sym.opacity == null ? 0.8 : Number(sym.opacity)
      )
    });
  }
}


// Admin symbology for a project name (may be undefined).
function projectSymbology(projectName) {
  const mapsetId = profileMapsetIds[projectName];
  return (mapsetId && profileSymbology[mapsetId]) || {};
}

// Mix a hex colour towards black (f < 0) or white (f > 0).
function shadeColor(hex, f) {
  const n = (i) => parseInt(hex.slice(i, i + 2), 16);
  const mix = (c) => Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f)));
  return '#' + [n(1), n(3), n(5)].map(c => mix(c).toString(16).padStart(2, '0')).join('');
}

// The profile bar carries a vertical gradient (darker topsoil → lighter
// subsoil). RegularShape can't gradient-fill, so it's an SVG data-URI Icon,
// cached per colour/size/opacity.
const profileBarIconCache = {};
function profileBarIcon(hexColor, radius, opacity) {
  const key = `${hexColor}|${radius}|${opacity}`;
  if (!profileBarIconCache[key]) {
    const w = Math.max(4, Math.round(radius * 0.8));
    const h = Math.round(radius * 2.2);
    const dark = shadeColor(hexColor, -0.35);
    const light = shadeColor(hexColor, 0.35);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 4}" height="${h + 4}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="${light}"/>` +
      `</linearGradient></defs>` +
      `<rect x="2" y="2" width="${w}" height="${h}" fill="url(#g)" fill-opacity="${opacity}" ` +
      `stroke="#fff" stroke-width="1.5"/></svg>`;
    profileBarIconCache[key] = new Icon({ src: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg) });
  }
  return profileBarIconCache[key];
}

// Build the marker image for a shape. Circle is the default; the polygonal
// shapes use RegularShape; the profile bar is a gradient SVG icon (hexColor
// and opacity are only needed for that case).
function markerImage(shape, radius, fill, stroke, hexColor, opacity) {
  switch (shape) {
    case 'square':
      return new RegularShape({ points: 4, radius, angle: Math.PI / 4, fill, stroke });
    case 'triangle':
      return new RegularShape({ points: 3, radius, angle: 0, fill, stroke });
    case 'diamond':
      return new RegularShape({ points: 4, radius, angle: 0, fill, stroke });
    case 'star':
      return new RegularShape({ points: 5, radius, radius2: radius * 0.45, angle: 0, fill, stroke });
    case 'profile':
      return profileBarIcon(hexColor || '#63452C', radius, opacity == null ? 0.8 : opacity);
    default:
      return new CircleStyle({ radius, fill, stroke });
  }
}

// Small inline-SVG rendering of a project's marker for the layer panel —
// same shapes as markerImage, so the panel mimics the map.
function markerSvgIcon(shape, color, opacity, px = 20) {
  const shapes = {
    circle:   `<circle cx="9" cy="9" r="7"/>`,
    square:   `<rect x="2.5" y="2.5" width="13" height="13"/>`,
    triangle: `<polygon points="9,2 16,15.5 2,15.5"/>`,
    diamond:  `<polygon points="9,1.5 16.5,9 9,16.5 1.5,9"/>`,
    star:     `<polygon points="9,1.5 11.2,6.5 16.5,7 12.6,10.7 13.8,16 9,13.2 4.2,16 5.4,10.7 1.5,7 6.8,6.5"/>`,
    profile:  `<rect x="6" y="1.5" width="6" height="15"/>`,
  };
  if (shape === 'profile') {
    const gid = 'pg' + color.replace('#', '');
    return `<svg width="${px}" height="${px}" viewBox="0 0 18 18" aria-hidden="true">`
      + `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">`
      + `<stop offset="0" stop-color="${shadeColor(color, -0.35)}"/>`
      + `<stop offset="1" stop-color="${shadeColor(color, 0.35)}"/></linearGradient></defs>`
      + `<rect x="6" y="1.5" width="6" height="15" fill="url(#${gid})" fill-opacity="${opacity}" stroke="#fff" stroke-width="1.2"/></svg>`;
  }
  return `<svg width="${px}" height="${px}" viewBox="0 0 18 18" aria-hidden="true">`
    + `<g fill="${color}" fill-opacity="${opacity}" stroke="#fff" stroke-width="1.2">${shapes[shape] || shapes.circle}</g></svg>`;
}

function addProfileLayerControl() {
  const profileGroup = document.createElement('div');
  profileGroup.className = 'layer-group';
  
  // Create header
  const header = document.createElement('div');
  header.className = 'layer-group-header';
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'flex-start';
  header.style.gap = '8px';

  const headerLabel = document.createElement('span');
  headerLabel.textContent = t('groups.soilProfiles');
  header.appendChild(headerLabel);

  const showDataBtn = document.createElement('button');
  showDataBtn.type = 'button';
  showDataBtn.id = 'profiles-data-btn';
  showDataBtn.textContent = t('profiles.data');
  showDataBtn.className = 'btn btn-primary';
  showDataBtn.style.padding = '2px 8px';
  showDataBtn.style.fontSize = '0.8em';
  showDataBtn.style.marginLeft = 'auto';
  showDataBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const panel = document.getElementById('profiles-data-modal');
    if (panel && panel.style.display !== 'none') {
      panel.style.display = 'none';
      updateBottomOverlays();
      selectedProfileCodes.clear();
      refreshHighlight();
      showDataBtn.textContent = t('profiles.data');
    } else {
      showVisibleProfilesData();
      showDataBtn.textContent = t('profiles.hide');
    }
  });
  header.appendChild(showDataBtn);

  profileGroup.appendChild(header);
  
  // Create content container
  const content = document.createElement('div');
  content.className = 'layer-group-content';
  
  // Add a checkbox and colour picker for each project
  Object.entries(profileColors).forEach(([projectName, color]) => {
    const layerItem = document.createElement('div');
    layerItem.className = 'layer-item';
    layerItem.style.display = 'flex';
    layerItem.style.alignItems = 'center';
    layerItem.style.gap = '8px';
    
    const checkboxId = `layer-profile-${projectName.replace(/\s+/g, '-').toLowerCase()}`;
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = checkboxId;
    checkbox.checked = profileLayers[projectName] ? profileLayers[projectName].visible : true;
    
    const label = document.createElement('label');
    label.htmlFor = checkboxId;
    label.textContent = projectName;
    label.style.flex = '1';
    
    // Static marker swatch — a miniature of the admin-set symbology
    // (shape, colour and opacity), so the panel mimics the map.
    const sym = projectSymbology(projectName);
    const colorWrapper = document.createElement('span');
    colorWrapper.style.lineHeight = '0';
    colorWrapper.style.filter = 'drop-shadow(0 1px 2px rgba(0,0,0,0.3))';
    colorWrapper.innerHTML = markerSvgIcon(
      sym.shape || 'profile', color, sym.opacity == null ? 0.85 : Number(sym.opacity));
    
    layerItem.appendChild(checkbox);
    layerItem.appendChild(label);

    // Metadata "i" icon — same style as the raster layer items. The stub
    // mapset_id IS the catalogue identifier, so /api/raster/metadata/<id>
    // resolves for both grid and vector layers.
    const mapsetId = profileMapsetIds[projectName];

    // Privacy warnings for this layer — a single ⚠ listing every applicable
    // restriction (never any value).
    const warnings = [];
    if (mapsetId && locationsOnlyMapsetIds.has(mapsetId)) {
      warnings.push('This layer shares only profile locations — no observational/attribute data is shared.');
    }
    if (mapsetId && blurredMapsetIds.has(mapsetId)) {
      warnings.push('Profile locations on this layer are approximate (privacy protection applied).');
    }
    if (warnings.length) {
      const warn = document.createElement('span');
      warn.className = 'layer-privacy-warning';
      warn.textContent = '⚠';
      warn.title = warnings.join('\n');
      warn.setAttribute('aria-label', warnings.join(' '));
      warn.style.cursor = 'help';
      warn.style.color = '#b8860b';
      layerItem.appendChild(warn);
    }

    if (mapsetId) {
      const infoIcons = document.createElement('div');
      infoIcons.className = 'layer-icons';
      infoIcons.innerHTML = `<a href="#" class="metadata-link" title="${t('icons.metadata')}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23666' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 3h7l5 5v13H7z'/%3E%3Cpath d='M14 3v5h5M10 13h6M10 17h6'/%3E%3C/svg%3E" alt="${t('icons.info')}"></a>`;
      infoIcons.querySelector('a').addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await showMetadataPopup(`/api/raster/metadata/${encodeURIComponent(mapsetId)}`);
      });
      layerItem.appendChild(infoIcons);
    }

    // Per-project download — exports the profiles belonging to this project
    // (in the same CSV columns the data panel uses).
    const dlIcons = document.createElement('div');
    dlIcons.className = 'layer-icons';
    dlIcons.innerHTML = `<a href="#" title="${t('icons.downloadCsv')}"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23666'%3E%3Cpath d='M5 20h14v-2H5m14-9h-4V3H9v6H5l7 7 7-7z'/%3E%3C/svg%3E" alt="${t('icons.download')}"></a>`;
    dlIcons.querySelector('a').addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await downloadProjectProfilesCsv(projectName);
      } catch (err) {
        console.error('Profile CSV download failed:', err);
        alert(t('err.csvDownload') + (err && err.message ? err.message : err));
      }
    });
    layerItem.appendChild(dlIcons);

    layerItem.appendChild(colorWrapper);
    content.appendChild(layerItem);
    
    // Toggle visibility by filtering features
    checkbox.addEventListener('change', (e) => {
      profileLayers[projectName].visible = e.target.checked;
      const lyr = profileLayers[projectName].layer;
      if (lyr) lyr.setVisible(e.target.checked);
      const panel = document.getElementById('profiles-data-modal');
      if (panel && panel.style.display !== 'none') {
        refreshVisibleProfilesData();
      }
    });

  });
  
  profileGroup.appendChild(content);

  // Insert at the beginning of layer groups
  const layerGroupsContainer = document.getElementById('layer-groups');
  layerGroupsContainer.insertBefore(profileGroup, layerGroupsContainer.firstChild);

  // Make collapsible (expanded by default)
  header.addEventListener('click', () => {
    profileGroup.classList.toggle('collapsed');
  });
}


// ==================== GetFeatureInfo ====================

async function showRasterInfo(evt, popup) {
  // DST outputs get a richer popup: a breakdown of every input raster used
  // in the recipe, its value at the clicked pixel, and the reclassification.
  const activeId = activeLayer.get('layerId');
  const activeConfig = currentLayers[activeId];
  // A scanned map (RGB image) holds colours, not values: nothing to report.
  if (activeConfig && activeConfig.is_image) { popup.setPosition(undefined); return; }
  if (activeConfig && activeConfig.is_dst) {
    await showDstPixelInfo(evt, popup, activeId, activeConfig);
    return;
  }

  if (!activeConfig) { popup.setPosition(undefined); return; }
  await showDepthProfileInfo(evt, popup, activeConfig);
}


// ---- Depth-profile raster popup --------------------------------------------
// One click tells the whole story of that spot: every depth interval the
// clicked property was mapped at, stacked like a soil profile, with the MEAN
// prominent and the uncertainty statistic (STDV/UNC/…) muted in parentheses.
// DST (raster-calculator) outputs never reach this — they keep their own
// recipe-breakdown popup above.

const UNC_STAT_RE = /^(SD|SDEV|STD|STDV|STDEV|UNC|UNCERTAINTY|SIGMA|ERR|ERROR|CI|RMSE)$/i;
const SPC_BAND_COLORS = ['#3F2E1F', '#5A4330', '#73573C', '#8C6D4B', '#A5845D', '#BD9C72'];

function rasterBaseAndYear(cfg) {
  const ym = /^(.*)\s+\((\d{4})\)\s*$/.exec(cfg.property_name || '');
  return {
    base: ym ? ym[1] : (cfg.property_name || ''),
    year: cfg.year || (ym && ym[2]) || null
  };
}

function parseDepthDim(dim) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*(?:cm)?\s*$/i.exec(dim || '');
  return m ? { top: Number(m[1]), bottom: Number(m[2]) } : null;
}

// GetFeatureInfo against any published layer (active or not) via a detached
// WMS source — same request the old popup made, just not limited to the
// layer currently on the map.
async function fetchRasterValue(cfg, coordinate, viewResolution) {
  try {
    const src = createWMSLayer(cfg).getSource();
    const url = src.getFeatureInfoUrl(coordinate, viewResolution, 'EPSG:3857',
                                      { 'INFO_FORMAT': 'text/html' });
    if (!url) return null;
    const response = await fetch(url);
    const htmlText = await response.text();
    if (!htmlText || !htmlText.trim() || htmlText.includes('no features')) return null;
    const m = htmlText.match(/Value:\s*(-?[0-9.]+)/);
    return m ? Number(m[1]) : null;
  } catch (e) {
    return null;
  }
}

function fmtRasterValue(v) {
  if (v == null || !Number.isFinite(v)) return null;
  const a = Math.abs(v);
  const fixed = a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3);
  return String(parseFloat(fixed));
}

function layerKeywordsLc(cfg) {
  return (cfg.keywords || []).map(k => String(k).toLowerCase());
}
function classKeywordOf(cfg) {
  const kws = layerKeywordsLc(cfg);
  if (kws.includes('chemical')) return 'chemical';
  if (kws.includes('physical')) return 'physical';
  return null;
}
// Chemical symbol from titles like "Nitrogen (N) - total" or
// "Calcium (Ca++) - exchangeable"; first word as fallback.
function nutrientSymbol(base) {
  const m = /\(([A-Za-z]{1,2})[+\-\d]*\)/.exec(base || '');
  return m ? m[1] : ((base || '').split(/\s+/)[0] || '?');
}
const NUTRIENT_COLORS = ['#3E7D4E', '#C98A2B', '#1D5F73', '#A6513B', '#63452C', '#4FA3BD'];

// Dialogue-level toggles. The pills row offers the keywords available under
// the clicked layer's class (chemical/physical) — tapping one renders a
// generic group table of every property carrying that keyword, tapping it
// again returns to the property card — plus one pill per available YEAR:
// in the property card they toggle vintage columns on/off, in a group card
// they pick the displayed vintage. Remembered for the session; a pill
// re-renders the popup in place.
const SPC_HIDDEN_KEYWORDS = new Set(['soil', 'digital soil mapping', 'chemical', 'physical']);
const pixelInfoPrefs = { groupKws: new Set(), hiddenYears: new Set() };
let lastInfoEvt = null;
let lastPillLayerId = null;   // pills reset to the clicked property's own keywords

function ownKeywordsOf(cfg) {
  return layerKeywordsLc(cfg).filter(k => !SPC_HIDDEN_KEYWORDS.has(k)).sort();
}

// Keywords present on the clicked layer's class siblings (same project),
// minus the catalogue-wide ones that would match everything.
function classKeywordsAvailable(cfg) {
  const cls = classKeywordOf(cfg);
  if (!cls) return [];
  const found = new Set();
  allRasterConfigs.forEach(l => {
    if (l.is_dst || l.is_image || l.project_name !== cfg.project_name) return;
    const kws = layerKeywordsLc(l);
    if (!kws.includes(cls)) return;
    kws.forEach(k => { if (!SPC_HIDDEN_KEYWORDS.has(k)) found.add(k); });
  });
  return [...found].sort();
}

// The property bases a keyword matches (class-sibling scope). Keyword
// hierarchy needs no extra DB structure: silt layers carry both "silt" and
// "texture", so "silt is part of texture" is simply props(silt) being a
// subset of props(texture).
function propsForKeyword(cfg, kw) {
  const out = new Set();
  allRasterConfigs.forEach(l => {
    if (l.is_dst || l.is_image || l.project_name !== cfg.project_name) return;
    if (layerKeywordsLc(l).includes(kw)) out.add(rasterBaseAndYear(l).base);
  });
  return out;
}

function unionPropsOfSelection(cfg, selKws) {
  const out = new Set();
  selKws.forEach(kw => propsForKeyword(cfg, kw).forEach(b => out.add(b)));
  return out;
}

function isSubset(a, b) {
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function spcTogglesHtml(activeConfig, years, mode, currentYears) {
  const pills = [];
  const avail = classKeywordsAvailable(activeConfig);
  const sel = avail.filter(k => pixelInfoPrefs.groupKws.has(k));
  const covered = unionPropsOfSelection(activeConfig, sel);
  avail.forEach(kw => {
    // Lit when explicitly selected OR fully covered by the selection
    // (e.g. "silt" lights up when "texture" is selected).
    const lit = pixelInfoPrefs.groupKws.has(kw) ||
      (covered.size && isSubset(propsForKeyword(activeConfig, kw), covered));
    pills.push(`<span class="spc-pill${lit ? ' on' : ''}" data-spc-kw="${escapeHtml(kw)}">${escapeHtml(kw)}</span>`);
  });
  (years || []).forEach(y => {
    const on = (currentYears || []).includes(y);
    pills.push(`<span class="spc-pill spc-year-pill${on ? ' on' : ''}" data-spc-year="${escapeHtml(y)}" data-spc-mode="${mode}">${escapeHtml(y)}</span>`);
  });
  return pills.length ? `<div class="spc-toggles">${pills.join('')}</div>` : '';
}

function wireSpcToggles(popup) {
  document.querySelectorAll('#popup-content [data-spc-kw]').forEach(el => {
    el.addEventListener('click', async () => {
      const kw = el.dataset.spcKw;
      const cfg = activeLayer && currentLayers[activeLayer.get('layerId')];
      if (!cfg) return;
      if (el.classList.contains('on')) {
        // Deselect: drop the keyword itself and any broader selected keyword
        // that covers it (removing "silt" also removes "texture").
        const kwProps = propsForKeyword(cfg, kw);
        pixelInfoPrefs.groupKws.delete(kw);
        [...pixelInfoPrefs.groupKws].forEach(k2 => {
          if (isSubset(kwProps, propsForKeyword(cfg, k2))) pixelInfoPrefs.groupKws.delete(k2);
        });
      } else {
        pixelInfoPrefs.groupKws.add(kw);
      }
      if (lastInfoEvt) await showRasterInfo(lastInfoEvt, popup);
    });
  });
  document.querySelectorAll('#popup-content [data-spc-year]').forEach(el => {
    el.addEventListener('click', async () => {
      const y = el.dataset.spcYear;
      if (pixelInfoPrefs.hiddenYears.has(y)) {
        pixelInfoPrefs.hiddenYears.delete(y);
      } else if (document.querySelectorAll('#popup-content .spc-year-pill.on').length > 1) {
        pixelInfoPrefs.hiddenYears.add(y);   // never hide the last visible year
      } else {
        return;
      }
      if (lastInfoEvt) await showRasterInfo(lastInfoEvt, popup);
    });
  });
}

async function showDepthProfileInfo(evt, popup, activeConfig) {
  lastInfoEvt = evt;
  // The pills describe what the dialogue shows: a fresh click pre-selects
  // the clicked property's SPECIFIC keywords (those matching only this
  // property) and renders its property card. A selection covering more
  // properties switches to the group table (no trend, equal-weight means);
  // trimming it back to this property alone returns to the card.
  const { base: clickedBase } = rasterBaseAndYear(activeConfig);
  if (activeConfig.layer_id !== lastPillLayerId) {
    lastPillLayerId = activeConfig.layer_id;
    pixelInfoPrefs.groupKws = new Set(ownKeywordsOf(activeConfig).filter(kw => {
      const p = propsForKeyword(activeConfig, kw);
      return p.size === 1 && p.has(clickedBase);
    }));
  }
  const selKws = classKeywordsAvailable(activeConfig)
    .filter(k => pixelInfoPrefs.groupKws.has(k));
  const covered = unionPropsOfSelection(activeConfig, selKws);
  if (selKws.length && !(covered.size === 1 && covered.has(clickedBase))) {
    const title = selKws.map(k => k.charAt(0).toUpperCase() + k.slice(1)).join(' \u00b7 ');
    await showPropsGroupInfo(evt, popup, activeConfig, title,
      l => { const kws = layerKeywordsLc(l); return selKws.some(k => kws.includes(k)); },
      { trend: false, equal: true });
    return;
  }

  const viewResolution = map.getView().getResolution();
  const lonLat = toLonLat(evt.coordinate);
  const longitude = lonLat[0].toFixed(5);
  const latitude = lonLat[1].toFixed(5);

  // The clicked property's whole family: same project and property, EVERY
  // published year. One row per depth interval; within a row each year
  // contributes its primary layer (MEAN, or the only statistic there is),
  // and the clicked year also its uncertainty sibling. When more than one
  // year holds data at a depth, the vintages sit side by side (clicked year
  // prominent) with a trend chip for the oldest→newest change.
  const { base, year } = rasterBaseAndYear(activeConfig);
  const activeYearS = String(year || '');
  const familyAll = allRasterConfigs.filter(l => {
    if (l.is_dst || l.is_image) return false;
    if (l.project_name !== activeConfig.project_name) return false;
    return rasterBaseAndYear(l).base === base;
  });
  const availYears = [...new Set(familyAll.map(l => String(rasterBaseAndYear(l).year || '')))]
    .filter(Boolean).sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  const visYears = availYears.filter(y => !pixelInfoPrefs.hiddenYears.has(y));
  const shownYears = visYears.length ? visYears : availYears;
  const family = familyAll.filter(l => shownYears.includes(String(rasterBaseAndYear(l).year || '')));

  // NB: plain object, not `new Map()` — `Map` here is OpenLayers' Map.
  const byDepth = Object.create(null);
  (family.length ? family : [activeConfig]).forEach(l => {
    const d = parseDepthDim(l.dimension);
    const key = d ? `${d.top}-${d.bottom}` : (l.dimension || '·');
    if (!byDepth[key]) byDepth[key] = { key, depth: d, rawDim: l.dimension, years: Object.create(null) };
    const yr = String(rasterBaseAndYear(l).year || '');
    const years = byDepth[key].years;
    if (!years[yr]) years[yr] = { mean: null, unc: null };
    const slot = years[yr];
    const stat = (l.dimension_stats || 'X').toUpperCase();
    if (stat !== 'MEAN' && UNC_STAT_RE.test(stat)) {
      if (!slot.unc) slot.unc = l;
    } else if (stat === 'MEAN' || !slot.mean) {
      slot.mean = l;
    }
  });

  const rows = Object.values(byDepth).sort((a, b) => {
    if (!a.depth) return 1;
    if (!b.depth) return -1;
    return (a.depth.top - b.depth.top) || (a.depth.bottom - b.depth.bottom);
  });

  // Means and uncertainty for every year shown.
  await Promise.all(rows.map(r => Promise.all(Object.values(r.years).map(async (slot) => {
    const [mv, uv] = await Promise.all([
      slot.mean ? fetchRasterValue(slot.mean, evt.coordinate, viewResolution) : null,
      slot.unc ? fetchRasterValue(slot.unc, evt.coordinate, viewResolution) : null
    ]);
    slot.meanVal = mv;
    slot.uncVal = uv;
  }))));

  if (!rows.some(r => Object.values(r.years).some(s => s.meanVal != null || s.uncVal != null))) {
    popup.setPosition(undefined);
    return;
  }

  const unit = activeConfig.unit_of_measure_id || '';
  const ad = parseDepthDim(activeConfig.dimension);
  const activeKey = ad ? `${ad.top}-${ad.bottom}` : (activeConfig.dimension || '·');
  const uncStat = rows.map(r => (r.years[activeYearS] || {}).unc).find(Boolean);
  const maxBottom = Math.max(1, ...rows.map(r => (r.depth ? r.depth.bottom : 0)));

  // A real table: ONE header row with the years (always shown, even for a
  // single year), then one row per depth with MEAN above (± SDEV) in each
  // year column.
  const yearList = [...new Set(rows.flatMap(r =>
    Object.keys(r.years).filter(y => r.years[y].meanVal != null)))]
    .sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  const gridCols = `max-content${' max-content'.repeat(yearList.length)}`;

  const headHtml = `
    <div class="spc-th spc-th-first"></div>
    ${yearList.map(y => `<div class="spc-th">${escapeHtml(y)}${unit ? ` <span class="spc-th-unit">${escapeHtml(unit)}</span>` : ''}</div>`).join('')}`;

  const bodyHtml = rows.map((r, i) => {
    const thick = r.depth ? (r.depth.bottom - r.depth.top) : 0;
    const h = r.depth ? Math.round(42 + 50 * Math.min(1, thick / maxBottom)) : 44;
    const depthLabel = r.depth ? `${r.depth.top}–${r.depth.bottom} cm` : (r.rawDim || '');
    const color = SPC_BAND_COLORS[Math.min(i, SPC_BAND_COLORS.length - 1)];
    const rowCls = `${r.key === activeKey ? ' active' : ''}${i === rows.length - 1 ? ' last' : ''}`;
    const style = `--spc-h:${h}px; --spc-i:${i}; --spc-c:${color};`;

    const cells = yearList.map(y => {
      const s = r.years[y];
      const mv = s ? fmtRasterValue(s.meanVal) : null;
      const uv = s ? fmtRasterValue(s.uncVal) : null;
      if (mv == null) {
        return `<div class="spc-td spc-vcell${rowCls}" style="${style}"><span class="spc-mean spc-nodata">—</span></div>`;
      }
      const isActive = y === activeYearS || yearList.length === 1;
      return `
        <div class="spc-td spc-vcell${isActive ? ' colactive' : ''}${rowCls}" style="${style}">
          <span class="spc-mean">${mv}</span>
          ${uv != null ? `<span class="spc-unc" title="${escapeHtml((s.unc && s.unc.dimension_stats) || '')}">(± ${uv})</span>` : ''}
        </div>`;
    }).join('');

    return `
      <div class="spc-td spc-dcell${rowCls}" style="${style}">
        <div class="spc-band" aria-hidden="true"></div>
        ${depthLabel ? `<div class="spc-depth">${escapeHtml(depthLabel)}</div>` : ''}
      </div>
      ${cells}`;
  }).join('');

  const yearLabel = yearList.length > 1
    ? `${yearList[0]} → ${yearList[yearList.length - 1]}` : (yearList[0] || year || '');
  const sub = [yearLabel, uncStat ? `± ${uncStat.dimension_stats}` : null]
    .filter(Boolean).map(escapeHtml).join(' · ');
  const html = `
    <div class="soil-profile-card">
      <div class="spc-head">
        <h3>${escapeHtml(base)}</h3>
        ${sub ? `<div class="spc-sub">${sub}</div>` : ''}
        ${spcTogglesHtml(activeConfig, availYears, 'multi', shownYears)}
      </div>
      <div class="spc-rows spc-table" style="grid-template-columns: ${gridCols};">${headHtml}${bodyHtml}</div>
      <div class="spc-foot">${latitude}°, ${longitude}°</div>
    </div>`;

  document.getElementById('popup-content').innerHTML = html;
  wireSpcToggles(popup);
  popup.setPosition(evt.coordinate);
}


// Combined property-group popup, driven by the accumulated keyword pills:
// every member property is a column — and every selected YEAR adds its own
// column under each property (property-major, year-minor) — one row per
// depth, MEAN over (± SDEV) in each cell, all means at the same relevance.
async function showPropsGroupInfo(evt, popup, activeConfig, groupTitle, memberFn, opts) {
  const viewResolution = map.getView().getResolution();
  const lonLat = toLonLat(evt.coordinate);
  const longitude = lonLat[0].toFixed(5);
  const latitude = lonLat[1].toFixed(5);

  // Available vintages across the group; year pills accumulate like the
  // keyword pills (the last visible year can never be hidden).
  const grpYearSet = new Set();
  allRasterConfigs.forEach(l => {
    if (l.is_dst || l.is_image || l.project_name !== activeConfig.project_name) return;
    if (!memberFn(l)) return;
    const y = String(rasterBaseAndYear(l).year || '');
    if (y) grpYearSet.add(y);
  });
  const availYears = [...grpYearSet].sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  const visYears = availYears.filter(y => !pixelInfoPrefs.hiddenYears.has(y));
  const shownYears = visYears.length ? visYears : availYears;

  // Macronutrients first (N P K Ca Mg S), then micronutrients (Fe Mn Zn Cu B Mo).
  const NPK_ORDER = { N: 0, P: 1, K: 2, Ca: 3, Mg: 4, S: 5,
                      Fe: 6, Mn: 7, Zn: 8, Cu: 9, B: 10, Mo: 11 };
  const propOrder = Object.create(null);   // base -> stable colour/order index
  const byDepth = Object.create(null);     // key -> { key, depth, rawDim, props: {base: {byYear}} }
  allRasterConfigs.forEach(l => {
    if (l.is_dst || l.is_image || l.project_name !== activeConfig.project_name) return;
    if (!memberFn(l)) return;
    const { base } = rasterBaseAndYear(l);
    const yr = String(rasterBaseAndYear(l).year || '');
    if (!shownYears.includes(yr)) return;
    const d = parseDepthDim(l.dimension);
    const key = d ? `${d.top}-${d.bottom}` : (l.dimension || '\u00b7');
    if (!byDepth[key]) byDepth[key] = { key, depth: d, rawDim: l.dimension, props: Object.create(null) };
    const props = byDepth[key].props;
    if (!props[base]) {
      if (!(base in propOrder)) propOrder[base] = Object.keys(propOrder).length;
      props[base] = Object.create(null);
    }
    if (!props[base][yr]) props[base][yr] = { mean: null, unc: null };
    const cell = props[base][yr];
    const stat = (l.dimension_stats || 'X').toUpperCase();
    if (stat !== 'MEAN' && UNC_STAT_RE.test(stat)) {
      if (!cell.unc) cell.unc = l;
    } else if (stat === 'MEAN') {
      cell.mean = l;
    } else if (!cell.mean) {
      cell.mean = l;
    }
  });

  // N -> P -> K first (the fertiliser trio), everything else in upload order.
  const bases = Object.keys(propOrder).sort((a, b) => {
    const na = NPK_ORDER[nutrientSymbol(a)], nb = NPK_ORDER[nutrientSymbol(b)];
    if (na != null || nb != null) {
      if (na == null) return 1;
      if (nb == null) return -1;
      if (na !== nb) return na - nb;
    }
    return propOrder[a] - propOrder[b];
  });

  let rows = Object.values(byDepth).sort((a, b) => {
    if (!a.depth) return 1;
    if (!b.depth) return -1;
    return (a.depth.top - b.depth.top) || (a.depth.bottom - b.depth.bottom);
  });

  await Promise.all(rows.map(r => Promise.all(bases.flatMap(base =>
    shownYears.map(async y => {
      const cell = r.props[base] && r.props[base][y];
      if (!cell) return;
      const [mv, uv] = await Promise.all([
        cell.mean ? fetchRasterValue(cell.mean, evt.coordinate, viewResolution) : null,
        cell.unc ? fetchRasterValue(cell.unc, evt.coordinate, viewResolution) : null
      ]);
      cell.meanVal = mv;
      cell.uncVal = uv;
    })))));

  rows = rows.filter(r => bases.some(b => shownYears.some(y => {
    const c = r.props[b] && r.props[b][y];
    return c && (c.meanVal != null || c.uncVal != null);
  })));
  if (!rows.length) {
    popup.setPosition(undefined);
    return;
  }

  const ad = parseDepthDim(activeConfig.dimension);
  const activeKey = ad ? `${ad.top}-${ad.bottom}` : (activeConfig.dimension || '\u00b7');
  const hasUnc = rows.some(r => bases.some(b => shownYears.some(y => {
    const c = r.props[b] && r.props[b][y];
    return c && c.uncVal != null;
  })));

  // One column per property-and-year combination that holds any data.
  const cols = [];
  bases.forEach(b => shownYears.forEach(y => {
    if (rows.some(r => r.props[b] && r.props[b][y] && r.props[b][y].mean)) {
      cols.push({ b, y });
    }
  }));
  const unitOf = Object.create(null);
  rows.forEach(r => cols.forEach(({ b, y }) => {
    const c = r.props[b] && r.props[b][y];
    if (c && c.mean && c.mean.unit_of_measure_id && !unitOf[b]) {
      unitOf[b] = c.mean.unit_of_measure_id;
    }
  }));
  const gridCols = `max-content${' max-content'.repeat(cols.length)}`;

  const headHtml = `
    <div class="spc-th spc-th-first"></div>
    ${cols.map(({ b, y }) => {
      const color = NUTRIENT_COLORS[propOrder[b] % NUTRIENT_COLORS.length];
      return `
        <div class="spc-th spc-propth" title="${escapeHtml(b)}">
          <span class="spc-prop-sym"><i style="background:${color}"></i>${escapeHtml(nutrientSymbol(b))}</span>
          <span class="spc-prop-sub">${escapeHtml(unitOf[b] || '')}</span>
          <span class="spc-prop-sub">${escapeHtml(y)}</span>
        </div>`;
    }).join('')}`;

  const bodyHtml = rows.map((r, i) => {
    const depthLabel = r.depth ? `${r.depth.top}\u2013${r.depth.bottom} cm` : (r.rawDim || '');
    const color = SPC_BAND_COLORS[Math.min(i, SPC_BAND_COLORS.length - 1)];
    const rowCls = `${r.key === activeKey ? ' active' : ''}${i === rows.length - 1 ? ' last' : ''}`;
    const style = `--spc-i:${i}; --spc-c:${color};`;
    const cells = cols.map(({ b, y }) => {
      const c = r.props[b] && r.props[b][y];
      const mv = c ? fmtRasterValue(c.meanVal) : null;
      const uv = c ? fmtRasterValue(c.uncVal) : null;
      if (mv == null) {
        return `<div class="spc-td spc-vcell${rowCls}" style="${style}"><span class="spc-mean spc-nodata">\u2014</span></div>`;
      }
      return `
        <div class="spc-td spc-vcell${rowCls}" style="${style}" title="${escapeHtml(b)} (${escapeHtml(y)})">
          <span class="spc-mean">${mv}</span>
          ${uv != null ? `<span class="spc-unc" title="${escapeHtml((c.unc && c.unc.dimension_stats) || '')}">(\u00b1 ${uv})</span>` : ''}
        </div>`;
    }).join('');
    return `
      <div class="spc-td spc-dcell${rowCls}" style="--spc-h:44px; ${style}">
        <div class="spc-band" aria-hidden="true"></div>
        ${depthLabel ? `<div class="spc-depth">${escapeHtml(depthLabel)}</div>` : ''}
      </div>
      ${cells}`;
  }).join('');

  const shownWithData = [...new Set(cols.map(c => c.y))].sort((a, b) => (Number(a) || 0) - (Number(b) || 0));
  const yearLabel = shownWithData.length > 1
    ? `${shownWithData[0]} \u2192 ${shownWithData[shownWithData.length - 1]}` : (shownWithData[0] || '');
  const sub = [yearLabel, hasUnc ? '\u00b1 SDEV' : null].filter(Boolean).join(' \u00b7 ');
  const html = `
    <div class="soil-profile-card nutrient-card">
      <div class="spc-head">
        <h3>${escapeHtml(groupTitle)}</h3>
        ${sub ? `<div class="spc-sub">${escapeHtml(sub)}</div>` : ''}
        ${spcTogglesHtml(activeConfig, availYears, 'multi', shownYears)}
      </div>
      <div class="spc-rows spc-table spc-equal" style="grid-template-columns: ${gridCols};">${headHtml}${bodyHtml}</div>
      <div class="spc-foot">${latitude}\u00b0, ${longitude}\u00b0</div>
    </div>`;

  document.getElementById('popup-content').innerHTML = html;
  wireSpcToggles(popup);
  popup.setPosition(evt.coordinate);
}


// DST output popup — a table of each input raster used in the recipe with
// its pixel value and the reclassified score, plus the aggregated output.
async function showDstPixelInfo(evt, popup, layerId, layerConfig) {
  const lonLat = toLonLat(evt.coordinate);
  const lon = lonLat[0];
  const lat = lonLat[1];
  try {
    const data = await api.getDstPixel(layerId, lon, lat);
    const title = (layerConfig && layerConfig.property_name) || layerId;
    const fmt = (v) => (v == null) ? '—' : (Number.isInteger(v) ? v : Number(v).toFixed(3));
    const rows = (data.inputs || []).map(i => `
      <tr>
        <td style="padding:2px 6px;">${escapeHtml(i.label || i.layer_id)}</td>
        <td style="padding:2px 6px;text-align:right;">${fmt(i.value)} ${escapeHtml(i.unit_of_measure_id || '')}</td>
        <td style="padding:2px 6px;text-align:center;color:#666;">≥ ${fmt(i.threshold)}</td>
        <td style="padding:2px 6px;text-align:right;font-weight:600;">${fmt(i.reclass)}</td>
      </tr>`).join('');
    const agg = escapeHtml(data.aggregation || 'sum');
    const html = `
      <div class="feature-info-layer">
        <h3>${escapeHtml(title)}</h3>
        <table style="border-collapse:collapse;font-size:12px;width:100%;min-width:510px;">
          <thead>
            <tr style="border-bottom:1px solid #ccc;color:var(--color-text-muted);">
              <th style="padding:2px 6px;text-align:left;width:54%;">${t('dst.raster')}</th>
              <th style="padding:2px 6px;text-align:right;width:25%;">${t('dst.value')}</th>
              <th style="padding:2px 6px;text-align:center;">${t('dst.threshold')}</th>
              <th style="padding:2px 6px;text-align:right;">${t('dst.reclass')}</th>
            </tr>
          </thead>
          <tbody>${rows || `<tr><td colspan="4" style="padding:4px 6px;color:var(--color-text-muted);">${t('dst.noInputs')}</td></tr>`}</tbody>
          <tfoot>
            <tr style="border-top:2px solid #999;font-weight:700;">
              <td style="padding:4px 6px;" colspan="3">${t('dst.output')} (${agg})</td>
              <td style="padding:4px 6px;text-align:right;">${fmt(data.output_value)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="feature-info-item" style="margin-top:6px;color:#666;font-size:11px;">
          <div><strong>Latitude:</strong> ${lat.toFixed(6)}°</div>
          <div><strong>Longitude:</strong> ${lon.toFixed(6)}°</div>
        </div>
      </div>`;
    document.getElementById('popup-content').innerHTML = html;
    popup.setPosition(evt.coordinate);
  } catch (error) {
    console.error('Failed to get DST pixel info:', error);
    popup.setPosition(undefined);
  }
}


// ==================== Popup ====================

function setupPopup() {
  const popup = new Overlay({
    element: document.getElementById('popup'),
    autoPan: true,
    autoPanAnimation: { duration: 250 }
  });
  map.addOverlay(popup);
  activePopup = popup;   // expose for closeInfoPopup()

  // Close popup
  document.getElementById('popup-closer').addEventListener('click', () => {
    popup.setPosition(undefined);
  });

  // Dynamic-legend hover: track the raster value under the pointer.
  map.on('pointermove', (evt) => {
    if (evt.dragging) return;
    if (!activeLayer || !legendState) return;
    scheduleLegendProbe(evt.coordinate);
  });
  map.getViewport().addEventListener('pointerleave', () => setLegendCursor(null));

  // Handle map clicks
  map.on('singleclick', async (evt) => {
    const features = map.getFeaturesAtPixel(evt.pixel, {
      layerFilter: (lyr) => lyr !== highlightLayer,
      hitTolerance: 4
    });
    
    // Check for profile points first (priority)
    if (features && features.length > 0) {
      const feature = features[0];
      const clusterFeatures = feature.get('features');
      
      if (clusterFeatures && clusterFeatures.length === 1) {
        // Clicking a profile opens the attribute table with it selected —
        // no popup card.
        const code = clusterFeatures[0].get('profile_code');
        const panel = document.getElementById('profiles-data-modal');
        if (!panel || panel.style.display === 'none') {
          await showVisibleProfilesData();
          const btn = document.getElementById('profiles-data-btn');
          if (btn) btn.textContent = t('profiles.hide');
        }
        toggleProfileSelection(code, { scrollIntoView: true });
        return; // Stop here, don't check raster
      } else if (clusterFeatures && clusterFeatures.length > 1) {
        // Cluster: zoom in and open the attribute table alongside, so the
        // profiles coming into view are immediately browsable.
        const extent = clusterFeatures[0].getGeometry().getExtent();
        map.getView().fit(extent, { duration: 500, maxZoom: map.getView().getZoom() + 2 });
        const panel = document.getElementById('profiles-data-modal');
        if (!panel || panel.style.display === 'none') {
          await showVisibleProfilesData();
          const btn = document.getElementById('profiles-data-btn');
          if (btn) btn.textContent = t('profiles.hide');
        }
        return; // Stop here
      }

      // Sampling-design features (points and PSU/SSU cells): attribute popup.
      const sdFeat = features.find((f) => f.get('kind') === 'point' && !f.get('features'))
        || features.find((f) => f.get('kind') && !f.get('features'));
      if (sdFeat) {
        showDesignFeaturePopup(evt, sdFeat, popup);
        return;
      }
    }
    
    // No profile clicked, check for active raster layer
    if (activeLayer) {
      await showRasterInfo(evt, popup);
    } else {
      popup.setPosition(undefined);
    }
  });
}


// ==================== Dynamic legend ====================
// Built from soil_data.class rows shipped on each layer (legend_classes) —
// the exact colours MapServer renders — with a cursor that tracks the pixel
// value under the pointer via throttled WMS GetFeatureInfo probes.

let legendState = null;
let legendProbeCoord = null;
let legendProbeTimer = null;
let legendProbeSeq = 0;

function showLegend(layerConfig) {
  const legendContainer = document.getElementById('legend');
  const legendContent = legendContainer.querySelector('.legend-content');
  legendState = null;
  const classes = (layerConfig && layerConfig.legend_classes) || [];
  legendContainer.classList.toggle('bare', classes.length > 0);
  if (classes.length) {
    buildDynamicLegend(legendContent, layerConfig, classes);
  } else if (layerConfig && layerConfig.get_legend_url) {
    // Fallback: the static MapServer legend image.
    // get_legend_url is emitted as http://localhost/mapserver/… — relativize it
    // so the legend image loads from the SIS host, not the visitor's machine.
    // The PNG has a white background with uneven margins (label gutter on the
    // right), which reads as a stray white line on the dark theme — frame it
    // as a deliberate white card instead.
    legendContent.innerHTML = `<img src="${relMapserverUrl(layerConfig.get_legend_url)}" alt="${t('legend.alt')}" style="background:#fff;padding:3px 4px;border-radius:4px;display:block;">`;
  } else {
    legendContainer.style.display = 'none';
    return;
  }
  legendContainer.style.display = 'block';
}

function buildDynamicLegend(container, layerConfig, classes) {
  const categorical = layerConfig.property_type === 'categorical';
  // Custom class breaks: non-uniform intervals — render like a classed map
  // (labels beside the blocks) rather than a linear ramp scale.
  const classed = categorical || (layerConfig.custom_classes && classes.length > 1);
  const min = layerConfig.stats_minimum != null ? layerConfig.stats_minimum : classes[0].value;
  let max = layerConfig.stats_maximum;
  if (max == null) {
    const iv = classes.length > 1 ? (classes[1].value - classes[0].value) : 1;
    max = classes[classes.length - 1].value + iv;
  }
  // Unit exceptions: no-unit markers show nothing; long unit names render
  // smaller (and may wrap) so they don't widen the whole stack.
  let unit = layerConfig.unit_of_measure_id || '';
  if (/^(dimensionless|no.?unit|unitless|none|-+)$/i.test(unit.trim())) unit = '';
  const unitLong = unit.length > 8;
  const range = max - min;
  // escapeHtml() covers text nodes; attributes also need quotes neutralised.
  const attr = (x) => escapeHtml(x).replace(/"/g, '&quot;');

  // Highest class on top; the value axis runs bottom (min) → top (max).
  const blocks = classes.slice().reverse().map(c =>
    `<div class="dyn-legend-block" style="background:${attr(c.color)};" title="${attr(c.label)}"></div>`
  ).join('');

  const bar = `
      <div class="dyn-legend-bar">
        ${blocks}
        <div class="dyn-legend-cursor" hidden>
          <span class="dyn-legend-chip"></span>
        </div>
      </div>`;

  // Plain quantitative: one centred stack — unit, max, bar, min.
  // Categorical / custom breaks: unit + bar with labels beside the blocks.
  container.innerHTML = classed
    ? `
    <div class="dyn-legend">
      ${unit ? `<div class="dyn-legend-unit${unitLong ? ' long' : ''}">${escapeHtml(unit)}</div>` : ''}
      ${bar}
      <div class="dyn-legend-labels categorical">${classes.slice().reverse().map(c =>
        `<span class="dyn-legend-cat">${escapeHtml(c.label)}</span>`).join('')}</div>
    </div>`
    : `
    <div class="dyn-legend stacked">
      ${unit ? `<div class="dyn-legend-unit${unitLong ? ' long' : ''}">${escapeHtml(unit)}</div>` : ''}
      <span class="dyn-legend-minmax">${fmtLegendVal(max, range)}</span>
      ${bar}
      <span class="dyn-legend-minmax">${fmtLegendVal(min, range)}</span>
    </div>`;

  legendState = {
    min, max, categorical, classed, classes,
    cursorEl: container.querySelector('.dyn-legend-cursor'),
    chipEl: container.querySelector('.dyn-legend-chip'),
  };
}

// Decimals proportional to the value range: fine ranges get more precision.
function fmtLegendVal(v, range) {
  if (v == null || !isFinite(v)) return '';
  const r = Math.abs(range) || 1;
  const dp = r < 1 ? 3 : r < 10 ? 2 : r < 100 ? 1 : 0;
  return Number(v).toFixed(dp);
}

function setLegendCursor(value) {
  if (!legendState || !legendState.cursorEl) return;
  const st = legendState;
  if (value == null || !isFinite(value)) { st.cursorEl.hidden = true; return; }
  const span = st.max - st.min;
  if (!(span > 0)) { st.cursorEl.hidden = true; return; }
  let frac;
  if (st.classed) {
    // Snap to the centre of the matching class block. Categorical shows the
    // class label; custom breaks show the actual pixel value.
    let idx = 0;
    for (let i = 0; i < st.classes.length; i++) {
      if (value >= st.classes[i].value) idx = i; else break;
    }
    frac = (idx + 0.5) / st.classes.length;
    st.chipEl.textContent = st.categorical && st.classes[idx]
      ? st.classes[idx].label : fmtLegendVal(value, span);
  } else {
    frac = Math.max(0, Math.min(1, (value - st.min) / span));
    st.chipEl.textContent = fmtLegendVal(value, span);
  }
  st.cursorEl.style.bottom = `${(frac * 100).toFixed(2)}%`;
  st.cursorEl.hidden = false;
}

// Trailing throttle (~100 ms) so panning the pointer does not flood MapServer.
// Probes overlap freely — with a round-trip longer than the probe interval,
// both discarding "stale" replies and aborting superseded requests starve the
// cursor (nothing ever lands while the pointer moves). Instead every reply is
// applied unless a NEWER one already has, so updates stream continuously with
// one round-trip of latency.
let legendProbeApplied = 0;

function scheduleLegendProbe(coordinate) {
  legendProbeCoord = coordinate;
  if (legendProbeTimer) return;
  legendProbeTimer = setTimeout(async () => {
    legendProbeTimer = null;
    const coord = legendProbeCoord;
    if (!coord || !activeLayer || !legendState) return;
    const source = activeLayer.getSource();
    if (!source || !source.getFeatureInfoUrl) return;
    const url = source.getFeatureInfoUrl(
      coord, map.getView().getResolution(), 'EPSG:3857',
      { 'INFO_FORMAT': 'text/html' });
    if (!url) return;
    const seq = ++legendProbeSeq;
    try {
      const text = await (await fetch(url)).text();
      if (seq <= legendProbeApplied || !legendState) return; // a newer reply already landed
      legendProbeApplied = seq;
      const m = text && text.match(/Value:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
      let v = m ? parseFloat(m[1]) : null;
      // Suppress NoData: the layer's declared sentinel, or the common ones.
      const cfg = currentLayers[activeLayer.get('layerId')];
      if (v != null && cfg && cfg.no_data_value != null && v === cfg.no_data_value) v = null;
      if (v != null && v <= -9998) v = null;
      setLegendCursor(v);
    } catch (e) {
      if (seq === legendProbeSeq) setLegendCursor(null);
    }
  }, 100);
}


// ==================== UI Controls ====================

function setupControls() {
  // Layer switcher collapse
  const collapseBtn = document.getElementById('collapse-btn');
  const layerSwitcher = document.getElementById('layer-switcher');
  
  collapseBtn.addEventListener('click', () => {
    layerSwitcher.classList.toggle('collapsed');
  });

  // Opacity control
  const opacitySlider = document.getElementById('opacity');
  opacitySlider.addEventListener('input', (e) => {
    if (activeLayer) {
      activeLayer.setOpacity(parseFloat(e.target.value));
    }
    showOpacityTip();
  });
  opacitySlider.addEventListener('change', hideOpacityTip);
  opacitySlider.addEventListener('pointerup', hideOpacityTip);
  opacitySlider.addEventListener('blur', hideOpacityTip);

  // Zoom controls
  document.getElementById('zoom-in').addEventListener('click', () => {
    const view = map.getView();
    view.setZoom(view.getZoom() + 1);
  });

  document.getElementById('zoom-out').addEventListener('click', () => {
    const view = map.getView();
    view.setZoom(view.getZoom() - 1);
  });

  // Add login button
  addLoginButton();
}

// Icon states for the floating auth button — same stroke style as the globe.
function setAuthButtonIcon(btn, kind, label) {
  const icons = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-3.5 4.5-5.5 8-5.5s6.5 2 8 5.5"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    logout: '<path d="M12 19H5V5h7M16 17l5-5-5-5M21 12H9"/>',
  };
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">'
    + icons[kind] + '</svg>';
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

function addLoginButton() {
  // Shared header controls (theme / sign-in / language) — same component
  // as the public pages; only the sign-in behaviour is map-specific.
  initHeaderControls({
    onLogin: (loginBtn) => {
      if (api.restoreSession()) {
        setAuthButtonIcon(loginBtn, 'user', t('auth.adminPanel'));
        loginBtn.onclick = showAdminPanel;
      } else {
        setAuthButtonIcon(loginBtn, 'user', t('auth.login'));
        loginBtn.onclick = showLoginModal;
      }
      window.addEventListener('auth:expired', () => {
        if (adminDashboard && typeof adminDashboard.hide === 'function') adminDashboard.hide();
        setAuthButtonIcon(loginBtn, 'user', t('auth.login'));
        loginBtn.onclick = showLoginModal;
        syncAdminNav();
      });
    },
  });

  // A language switch made from inside the admin panel reloads the page;
  // reopen the panel so the user lands back where they were.
  try {
    if (sessionStorage.getItem('sis_reopen_admin') === '1') {
      sessionStorage.removeItem('sis_reopen_admin');
      if (api.isAuthenticated()
          && !document.getElementById('admin-dashboard')?.classList.contains('active')) {
        showAdminPanel();
      }
    }
  } catch (e) { /* private mode */ }

  // /admin is the panel's own address: opening it pushes the path, the
  // back button or closing returns to /map, and loading /admin directly
  // opens the panel (or the sign-in dialogue first).
  if (location.pathname === '/admin') {
    const open = document.getElementById('admin-dashboard')?.classList.contains('active');
    if (api.isAuthenticated()) { if (open) markPanelOpenGlyph(); else showAdminPanel(); }
    else showLoginModal();
  } else if (new URLSearchParams(location.search).has('login') && !api.isAuthenticated()) {
    showLoginModal();
  }
  window.addEventListener('popstate', () => {
    const open = document.getElementById('admin-dashboard')?.classList.contains('active');
    if (location.pathname === '/admin') {
      if (api.isAuthenticated() && !open) showAdminPanel();
    } else if (open) {
      adminDashboard.hide();
      const loginBtn = document.getElementById('login-btn');
      if (loginBtn && api.isAuthenticated()) {
        setAuthButtonIcon(loginBtn, 'user', t('auth.adminPanel'));
        loginBtn.onclick = showAdminPanel;
      }
    }
    syncAdminNav();
  });
}

// ==================== Admin Functions ====================

function showLoginModal() {
  // If already authenticated, show admin panel instead
  if (api.isAuthenticated()) {
    showAdminPanel();
    return;
  }

  // Create modal HTML
  const modal = document.createElement('div');
  modal.className = 'login-modal active';
  modal.innerHTML = `
    <div class="login-content">
      <h2>${t('auth.adminLogin')}</h2>
      <div id="login-error" class="login-error"></div>
      <form class="login-form" id="login-form">
        <div class="form-group">
          <label for="login-email">${t('auth.username')}</label>
          <input type="text" id="login-email" required>
        </div>
        <div class="form-group">
          <label for="login-password">${t('auth.password')}</label>
          <input type="password" id="login-password" required>
        </div>
        <div class="login-actions">
          <button type="submit" class="btn btn-primary">${t('auth.login')}</button>
          <button type="button" id="login-cancel" class="btn btn-secondary">${t('auth.cancel')}</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(modal);
  // Whoever opens this dialogue is about to need the panel: fetch its code
  // while they type.
  loadAdminDashboard().catch(() => {});

  // Handle form submission
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    try {
      await api.login(email, password);
      document.body.removeChild(modal);
      showAdminPanel();
    } catch (error) {
      document.getElementById('login-error').textContent = error.message;
      document.getElementById('login-error').classList.add('active');
    }
  });

  document.getElementById('login-cancel').addEventListener('click', () => {
    document.body.removeChild(modal);
  });
}

// Make it globally accessible:
window.showLoginModal = showLoginModal;
// Admin dashboard restores the button icon on hide/logout via this.
window.setAuthButtonIcon = setAuthButtonIcon;

// Opening is asynchronous (the panel's code and the active language may
// still be on their way), so calls made while one is in flight join it
// instead of opening the panel twice.
let adminPanelOpening = null;
// Settles once the panel has been told to show (or could not be loaded).
let adminPanelStarted = Promise.resolve();

function showAdminPanel() {
  if (!adminPanelOpening) {
    let started;
    adminPanelStarted = new Promise((resolve) => { started = resolve; });
    adminPanelOpening = openAdminPanel(started)
      .catch((error) => {
        console.error('Failed to open the admin panel:', error);
        showError(t('err.loadApp') + error.message);
      })
      .finally(() => { started(); adminPanelOpening = null; });
  }
  return adminPanelOpening;
}

async function openAdminPanel(started) {
  const [dashboard] = await Promise.all([loadAdminDashboard(), i18nReady()]);
  const shown = dashboard.show();
  started();
  if (location.pathname !== '/admin') history.pushState({ sisAdmin: 1 }, '', '/admin');

  markPanelOpenGlyph();
  syncAdminNav();
  await shown;
}

/** Header "Admin Panel" entry: visible only while signed in, and marked
 * as the current page while the panel owns the /admin path (the Map
 * entry takes the highlight back when the panel closes). */
function syncAdminNav() {
  const adminEl = document.getElementById('nav-admin');
  if (!adminEl) return;
  adminEl.style.display = api.isAuthenticated() ? '' : 'none';
  const onAdmin = location.pathname === '/admin';
  adminEl.classList.toggle('nav-current', onAdmin);
  const mapEl = document.getElementById('nav-map');
  if (mapEl) mapEl.classList.toggle('nav-current', !onAdmin);
}
window.syncAdminNav = syncAdminNav;

// While the panel is open the header glyph signs the admin out and
// returns to Home; leaving the panel without logging out is the nav
// (Map, Home, ...) or the browser's back button.
function markPanelOpenGlyph() {
  const loginBtn = document.getElementById('login-btn');
  if (!loginBtn) return;
  setAuthButtonIcon(loginBtn, 'logout', t('a.logout'));
  loginBtn.onclick = () => {
    api.logout();
    location.href = '/';
  };
}

window.showAdminPanel = showAdminPanel;

// ==================== Utility Functions ====================

function showLoading(show) {
  const loader = document.getElementById('loading-overlay');
  if (loader) {
    // The map's loading veil must not cover the admin panel — neither an
    // open one nor the one about to open on /admin (show() is async).
    const panelOpen = document.getElementById('admin-dashboard')?.classList.contains('active')
      || (location.pathname === '/admin' && api.isAuthenticated());
    loader.style.display = (show && !panelOpen) ? 'flex' : 'none';
  }
}

function updateOpacityLabel() {
  const label = document.querySelector('label[for="opacity"]');
  if (label) label.textContent = t('layers.opacity');
}

/* Show the percentage as a bubble over the slider thumb while dragging. */
let opacityTipTimer = null;
function showOpacityTip() {
  const slider = document.getElementById('opacity');
  const tip = document.getElementById('opacity-tip');
  if (!slider || !tip) return;
  const val = parseFloat(slider.value);
  tip.textContent = Math.round(val * 100) + '%';
  const ctrl = slider.closest('.opacity-control');
  const sRect = slider.getBoundingClientRect();
  const cRect = ctrl.getBoundingClientRect();
  const thumb = 14; // native range thumb is ~14px in the major engines
  const x = (sRect.left - cRect.left) + thumb / 2 + val * (sRect.width - thumb);
  tip.style.left = x + 'px';
  tip.style.top = (sRect.top - cRect.top - 22) + 'px';
  tip.style.display = 'block';
  clearTimeout(opacityTipTimer);
  opacityTipTimer = setTimeout(hideOpacityTip, 900);
}
function hideOpacityTip() {
  clearTimeout(opacityTipTimer);
  const tip = document.getElementById('opacity-tip');
  if (tip) tip.style.display = 'none';
}

function applyStaticTranslations() {
  // The few strings that live in index.html rather than JS templates.
  const loading = document.querySelector('#loading-overlay div');
  if (loading) loading.textContent = t('app.loading');
  updateOpacityLabel();
}

function showError(message) {
  alert(message);
}

// ==================== Start App ====================

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeApp);
} else {
  initializeApp();
}

// ==================== Map Data Refresh ====================

function refreshMapData() {
  console.log('Refreshing map after admin changes...');
  window.location.reload();
}

window.refreshMapData = refreshMapData;

let _allObservationsCache = null;
let _observationBoundsCache = null;   // Map<"prop|proc", {value_min, value_max, typical_min, typical_max, unit}>
let _profilesPanelMoveHooked = false;
const selectedProfileCodes = new Set();
let highlightLayer = null;

function ensureHighlightLayer() {
  if (highlightLayer) return;
  highlightLayer = new VectorLayer({
    source: new VectorSource(),
    zIndex: 1500,
    style: new Style({
      image: new CircleStyle({
        radius: 12,
        stroke: new Stroke({ color: '#ffeb3b', width: 4 }),
        fill: new Fill({ color: 'rgba(255,235,59,0.25)' })
      })
    })
  });
  map.addLayer(highlightLayer);
}

function refreshHighlight() {
  ensureHighlightLayer();
  const src = highlightLayer.getSource();
  src.clear();
  const allFeatures = (profileLayers['all'] && profileLayers['all'].get('allFeatures')) || [];
  const feats = allFeatures
    .filter(f => selectedProfileCodes.has(f.get('profile_code')))
    .map(f => f.clone());
  src.addFeatures(feats);

  const modal = document.getElementById('profiles-data-modal');
  if (modal && modal._state && modal.style.display !== 'none') {
    renderProfilesDataTable();
  }
}

function toggleProfileSelection(profileCode, opts) {
  if (!profileCode) return;
  const wasSelected = selectedProfileCodes.has(profileCode);
  if (wasSelected) selectedProfileCodes.delete(profileCode);
  else selectedProfileCodes.add(profileCode);
  refreshHighlight();
  if (!wasSelected && opts && opts.scrollIntoView) scrollProfileRowIntoView(profileCode);
}
window.toggleProfileSelection = toggleProfileSelection;

function panMapToSelectedProfiles() {
  const unifiedLayer = profileLayers['all'];
  if (!unifiedLayer || selectedProfileCodes.size === 0) return;
  const allFeatures = unifiedLayer.get('allFeatures') || [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let count = 0;
  allFeatures.forEach(f => {
    if (!selectedProfileCodes.has(f.get('profile_code'))) return;
    const geom = f.getGeometry();
    if (!geom) return;
    const [x, y] = geom.getType() === 'Point' ? geom.getCoordinates() : getCenter(geom.getExtent());
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    count++;
  });
  if (!count) return;
  map.getView().animate({ center: [(minX + maxX) / 2, (minY + maxY) / 2], duration: 400 });
}

// Set while the form's own navigation moves the map, so the moveend
// refresh doesn't rewrite the very list being navigated.
let _suppressPanelRefresh = false;

// ---- Data panel: general description and photographs of a profile ----
// What the Database tab shows under General and Photographs, as far as the
// API shares it for a published profile. Fetched once per profile and kept:
// the panel is redrawn on every map move.
const profileDetails = Object.create(null);     // profile id → detail, or null when there is none
const profileDetailLoads = Object.create(null); // profile id → request under way
const profilePhotoUrls = Object.create(null);   // "photo id|size" → object URL

// Only what holds a value is drawn: an empty field is left out, and a
// profile with nothing more to tell keeps the short header.
function profileDetailHtml(d) {
  if (!d) return '';
  const has = v => v != null && String(v).trim() !== '';
  const cell = (label, value, cls) =>
    `<div${cls ? ` class="${cls}"` : ''}><span class="pd-m-l">${escapeHtml(label)}</span><span class="pd-m-v">${escapeHtml(String(value))}</span></div>`;
  const parts = [];
  if (has(d.type)) parts.push(cell(t('a.db.type'), d.type));
  if (has(d.positional_accuracy)) parts.push(cell(t('a.db.accuracy'), d.positional_accuracy));
  if (has(d.location)) parts.push(cell(t('a.db.location'), d.location, 'pd-m-wide'));
  if (has(d.map_sheet_id)) parts.push(cell(t('a.db.mapSheet'), d.map_sheet_id, 'pd-m-wide'));
  const authors = (d.authors || []).filter(a => has(a.name)).map(a => {
    const orgs = (a.organisations || []).filter(has);
    return orgs.length ? `${a.name} (${orgs.join(', ')})` : a.name;
  });
  if (authors.length) parts.push(cell(t('a.db.authors'), authors.join('; '), 'pd-m-wide'));
  if (has(d.remarks)) parts.push(cell(t('a.db.remarks'), d.remarks, 'pd-m-wide'));
  const cls = (d.classifications || []).filter(c => has(c.name));
  if (cls.length) {
    parts.push(`<div class="pd-m-wide"><span class="pd-m-l">${escapeHtml(t('a.db.classification'))}</span>
      <div class="pd-m-cls">${cls.map(c =>
        `<span class="pd-m-cls-s">${escapeHtml([c.system, c.version].filter(has).join(' '))}</span><span class="pd-m-cls-n">${escapeHtml(c.name)}</span>`).join('')}</div></div>`);
  }
  const photos = d.photos || [];
  if (photos.length) {
    parts.push(`<div class="pd-m-wide"><span class="pd-m-l">${escapeHtml(t('a.db.photos'))}</span>
      <div class="pd-m-photos">${photos.map(ph => {
        const cap = has(ph.caption) ? escapeHtml(ph.caption) : '';
        return `<button type="button" class="pd-m-photo" data-pd-photo="${Number(ph.photo_id)}" data-caption="${cap}" title="${cap}" aria-label="${cap || escapeHtml(t('a.db.photos'))}"><img alt="${cap}"></button>`;
      }).join('')}</div></div>`);
  }
  return parts.length ? `<div class="pd-report-meta pd-report-more">${parts.join('')}</div>` : '';
}

function profilePhotoUrl(photoId, size) {
  const key = `${photoId}|${size}`;
  if (!profilePhotoUrls[key]) {
    profilePhotoUrls[key] = api.getProfilePhotoBlob(photoId, size)
      .then(blob => URL.createObjectURL(blob))
      .catch(e => { delete profilePhotoUrls[key]; throw e; });
  }
  return profilePhotoUrls[key];
}

// The soil profile report of the Database tab, for the profile in the panel.
// Its module is fetched on the first use; what it shows comes from the public
// API, so a visitor sees what the layer shares and nothing more.
const PD_REPORT_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M4 1.5h5.2L12.5 4.8V14a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 1.7V5h3.3M5.6 8h4.8M5.6 10.2h4.8M5.6 12.4h3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
async function openProfileReport(profileId, btn) {
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const [payload, mod] = await Promise.all([
      api.getProfileReport(profileId), import('./profile-database.js')]);
    await mod.openSharedReport(payload, (id, size) => profilePhotoUrl(id, size));
  } catch (err) {
    showError(err && err.message ? err.message : String(err));
  } finally {
    btn.disabled = false;
  }
}

// Fill the detail blocks now in the panel: from memory when the profile was
// seen before, otherwise once the answer is in (the card may have been
// redrawn meanwhile, so it is looked up again by profile id).
function fillProfileDetails() {
  const root = document.getElementById('profiles-data-forms');
  if (!root) return;
  root.querySelectorAll('[data-pd-detail]').forEach(holder => {
    const id = holder.dataset.pdDetail;
    if (!id) return;
    if (id in profileDetails) {
      if (!holder.dataset.filled) {
        holder.innerHTML = profileDetailHtml(profileDetails[id]);
        holder.dataset.filled = '1';
      }
      // the report is offered once the layer is known to share more than locations
      const card = holder.closest('.pd-form-card');
      const rep = card && card.querySelector('[data-pd-report]');
      if (rep) rep.hidden = !(profileDetails[id] && profileDetails[id].report);
      holder.querySelectorAll('[data-pd-photo]').forEach(btn => {
        const img = btn.querySelector('img');
        if (!img || img.getAttribute('src')) return;
        profilePhotoUrl(btn.dataset.pdPhoto, 'thumb')
          .then(url => { img.src = url; })
          .catch(() => { btn.remove(); });
      });
      return;
    }
    if (profileDetailLoads[id]) return;
    profileDetailLoads[id] = api.getProfileDetail(id)
      .then(d => { profileDetails[id] = d; })
      .catch(() => { profileDetails[id] = null; })   // nothing shared, or not reachable: short header
      .then(() => { delete profileDetailLoads[id]; fillProfileDetails(); });
  });
}

// The photographs of a profile at full size over the page. With more than
// one, a click on the right or left half of the picture, the arrows at the
// edges and the arrow keys step to the next or previous one (the other way
// round in a right-to-left language, like the thumbnails). Escape, the close
// button or a click beside the picture closes it.
function showProfilePhoto(photos, start) {
  const old = document.getElementById('pd-photo-view');
  if (old && old._close) old._close();
  if (!photos || !photos.length) return;
  const many = photos.length > 1;
  const rtl = document.documentElement.dir === 'rtl';
  let index = Math.min(Math.max(start || 0, 0), photos.length - 1);

  const view = document.createElement('div');
  view.id = 'pd-photo-view';
  view.className = 'pd-photo-view' + (many ? ' many' : '');
  view.setAttribute('role', 'dialog');
  view.setAttribute('aria-modal', 'true');
  view.innerHTML = `
    <button type="button" class="pd-pv-close" data-pv="close" aria-label="${escapeHtml(t('a.close'))}" title="${escapeHtml(t('a.close'))}">×</button>
    ${many ? `<button type="button" class="pd-pv-nav pd-pv-prev" data-pv="prev" aria-label="${escapeHtml(t('a.db.prev'))}" title="${escapeHtml(t('a.db.prev'))}">‹</button>` : ''}
    <figure><img alt=""><figcaption></figcaption></figure>
    ${many ? `<button type="button" class="pd-pv-nav pd-pv-next" data-pv="next" aria-label="${escapeHtml(t('a.db.next'))}" title="${escapeHtml(t('a.db.next'))}">›</button>` : ''}`;
  const img = view.querySelector('img');
  const cap = view.querySelector('figcaption');

  const show = () => {
    const ph = photos[index];
    const shown = index;
    img.removeAttribute('src');
    img.alt = ph.caption || '';
    cap.textContent = [many ? `${index + 1} / ${photos.length}` : '', ph.caption || ''].filter(Boolean).join(' · ');
    profilePhotoUrl(ph.id, 'full')
      .then(url => { if (index === shown && view.isConnected) img.src = url; })   // a slow picture must not replace a later one
      .catch(() => { if (index === shown && !many) close(); });
    if (many) {                                                                    // have the neighbours ready
      [index + 1, index - 1].forEach(k => {
        profilePhotoUrl(photos[(k + photos.length) % photos.length].id, 'full').catch(() => {});
      });
    }
  };
  const step = (d) => {
    if (!many) return;
    index = (index + d + photos.length) % photos.length;
    show();
  };
  const onKey = (e) => {
    // the viewer is on top: keys go to it alone (not to the map or the panel)
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      step((e.key === 'ArrowRight') !== rtl ? 1 : -1);
    }
  };
  function close() { view.remove(); document.removeEventListener('keydown', onKey, true); }
  view._close = close;

  view.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pv]');
    if (btn) {
      if (btn.dataset.pv === 'close') close();
      else step(btn.dataset.pv === 'next' ? 1 : -1);
      return;
    }
    if (many && e.target === img) {
      const r = img.getBoundingClientRect();
      const rightHalf = e.clientX >= r.left + r.width / 2;
      step(rightHalf !== rtl ? 1 : -1);
      return;
    }
    close();
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(view);
  show();
}

// Draw, per property column of the profile report, a smooth curve through
// the values down the depth rows (x = value within the column's own range,
// y = depth row centre) — the classic soil-profile depth plot.
function drawProfileSplines() {
  document.querySelectorAll('#profiles-data-forms .pd-prof-grid').forEach(grid => {
    grid.querySelectorAll('svg.pd-spline').forEach(s => s.remove());
    const gr = grid.getBoundingClientRect();
    if (!gr.width || !gr.height) return;
    const byCol = Object.create(null);
    grid.querySelectorAll('.pd-g-val[data-col]').forEach(cell => {
      (byCol[cell.dataset.col] = byCol[cell.dataset.col] || []).push(cell);
    });
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'pd-spline');
    svg.setAttribute('viewBox', `0 0 ${gr.width} ${gr.height}`);
    Object.values(byCol).forEach(cells => {
      let min = Infinity, max = -Infinity;
      cells.forEach(cell => {
        const v = parseFloat(cell.dataset.v);
        if (Number.isFinite(v)) { min = Math.min(min, v); max = Math.max(max, v); }
      });
      const pts = [];
      cells.forEach(cell => {
        const v = parseFloat(cell.dataset.v);
        if (!Number.isFinite(v)) return;
        const r = cell.getBoundingClientRect();
        const pad = Math.min(20, r.width * 0.18);
        const fx = (max > min) ? (v - min) / (max - min) : 0.5;
        pts.push({
          x: (r.left - gr.left + pad) + fx * (r.width - 2 * pad),
          y: r.top - gr.top + r.height / 2
        });
      });
      if (!pts.length) return;
      if (pts.length > 1) {
        let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)], p1 = pts[i],
                p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
          d += ` C ${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)},` +
               ` ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)},` +
               ` ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
        }
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', d);
        path.setAttribute('class', 'pd-spline-path');
        svg.appendChild(path);
      }
      pts.forEach(pt => {
        const c = document.createElementNS(svgNS, 'circle');
        c.setAttribute('cx', pt.x.toFixed(1));
        c.setAttribute('cy', pt.y.toFixed(1));
        c.setAttribute('r', 3);
        c.setAttribute('class', 'pd-spline-dot');
        svg.appendChild(c);
      });
    });
    grid.appendChild(svg);
  });
}

// Form view: select the shown profile on the map and bring it into view.
function syncFormProfile() {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state || modal._mode !== 'right') return;
  const order = modal._state.profOrder || [];
  const code = order[modal._state.page];
  if (!code) return;
  modal._state.currentProfile = code;
  if (!(selectedProfileCodes.size === 1 && selectedProfileCodes.has(code))) {
    selectedProfileCodes.clear();
    selectedProfileCodes.add(code);
    refreshHighlight();
  }
  const allFeatures = (profileLayers['all'] && profileLayers['all'].get('allFeatures')) || [];
  const f = allFeatures.find(ft => ft.get('profile_code') === code);
  if (f && f.getGeometry()) {
    const g = f.getGeometry();
    const c = g.getType() === 'Point' ? g.getCoordinates() : getCenter(g.getExtent());
    const v = map.getView();
    _suppressPanelRefresh = true;
    v.animate({ center: c, zoom: Math.max(v.getZoom() || 0, 12), duration: 450 });
  }
}

function scrollProfileRowIntoView(profileCode) {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state || modal.style.display === 'none') return;
  if (modal._mode === 'right' && profileCode) {
    // Jump the profile report to the clicked profile.
    modal._state.currentProfile = profileCode;
    const i = (modal._state.profOrder || []).indexOf(profileCode);
    if (i >= 0) modal._state.page = i;
    renderProfilesDataTable();
  } else if (modal._state.page !== 0) {
    modal._state.page = 0;
    renderProfilesDataTable();
  }
  const scroller = document.querySelector('#profiles-data-modal div[style*="overflow:auto"]');
  if (scroller) scroller.scrollTop = 0;
}

async function showVisibleProfilesData() {
  if (!profileLayers['all']) {
    alert(t('profiles.notLoadedYet'));
    return;
  }
  ensureProfilesDataModal();
  const modal = document.getElementById('profiles-data-modal');
  modal.style.display = 'flex';
  updateBottomOverlays();

  if (!_profilesPanelMoveHooked) {
    map.on('moveend', () => {
      if (_suppressPanelRefresh) { _suppressPanelRefresh = false; return; }
      const panel = document.getElementById('profiles-data-modal');
      if (panel && panel.style.display !== 'none') {
        refreshVisibleProfilesData();
      }
    });
    _profilesPanelMoveHooked = true;
  }

  await refreshVisibleProfilesData();
}

async function refreshVisibleProfilesData() {
  const unifiedLayer = profileLayers['all'];
  if (!unifiedLayer) return;
  const allFeatures = unifiedLayer.get('allFeatures') || [];
  const extent = map.getView().calculateExtent(map.getSize());

  const visibleCodes = new Set(
    allFeatures
      .filter(f => {
        const proj = f.get('project_name');
        if (profileLayers[proj] && profileLayers[proj].visible === false) return false;
        const geom = f.getGeometry();
        return geom && geom.intersectsExtent(extent);
      })
      .map(f => f.get('profile_code'))
      .filter(Boolean)
  );

  const tbody = document.getElementById('profiles-data-tbody');
  if (!_allObservationsCache) {
    tbody.innerHTML = '<tr><td class="loading">Loading observations…</td></tr>';
    document.getElementById('profiles-data-count').textContent = '';
  }

  try {
    if (!_allObservationsCache) {
      _allObservationsCache = await api.getObservations();
    }
    if (!_observationBoundsCache) {
      _observationBoundsCache = new Map();
      try {
        const list = await api.getObservationBounds();
        list.forEach(b => {
          _observationBoundsCache.set(`${b.property_num_id}|${b.procedure_num_id}`, b);
        });
      } catch (e) {
        // Bounds are optional; if the endpoint fails we just don't draw bars.
        console.warn('Failed to load observation bounds:', e);
      }
    }
    // Plain object — this module imports OpenLayers' Map class, so
    // `new Map()` would build an OL Map, not a JS Map.
    const profileInfoByCode = {};
    allFeatures.forEach(f => {
      const code = f.get('profile_code');
      if (code) profileInfoByCode[code] = {
        profile_id: f.get('profile_id'),
        project_name: f.get('project_name') || '',
        latitude: f.get('latitude'),
        longitude: f.get('longitude'),
        altitude: f.get('altitude'),
        sampling_date: f.get('sampling_date') || f.get('date') || ''
      };
    });

    const baseCols = ['project_name', 'profile_id', 'profile_code', 'latitude', 'longitude', 'altitude', 'sampling_date', 'upper_depth', 'lower_depth'];
    const groups = {};
    const propColsSet = {};
    _allObservationsCache
      .filter(o => visibleCodes.has(o.profile_code))
      .forEach(o => {
        const key = o.profile_code + '|' +
          (o.upper_depth == null ? '' : o.upper_depth) + '|' +
          (o.lower_depth == null ? '' : o.lower_depth);
        let row = groups[key];
        if (!row) {
          const info = profileInfoByCode[o.profile_code] || {};
          row = {
            profile_id: info.profile_id != null ? info.profile_id : '',
            project_name: info.project_name || '',
            profile_code: o.profile_code,
            latitude: info.latitude != null ? Number(info.latitude).toFixed(5) : '',
            longitude: info.longitude != null ? Number(info.longitude).toFixed(5) : '',
            altitude: info.altitude != null ? info.altitude : '',
            sampling_date: info.sampling_date || '',
            upper_depth: o.upper_depth,
            lower_depth: o.lower_depth
          };
          groups[key] = row;
        }
        const prop = o.property_num_id || o.property_phys_chem_id || '';
        const proc = o.procedure_num_id || o.procedure_phys_chem_id || '';
        const unit = o.unit_of_measure_id || '';
        const colKey = [prop, proc, unit].filter(Boolean).join('.');
        if (!colKey) return;
        if (!propColsSet[colKey]) propColsSet[colKey] = { key: colKey, prop, proc, unit };
        row[colKey] = o.value;
      });

    const rows = Object.keys(groups).map(k => groups[k]);
    const propCols = Object.keys(propColsSet).sort().map(k => propColsSet[k]);
    const columns = baseCols.concat(propCols.map(c => c.key));
    const columnMeta = {};
    baseCols.forEach(c => { columnMeta[c] = { key: c, line1: c, line2: '', isBase: true }; });
    propCols.forEach(c => {
      columnMeta[c.key] = {
        key: c.key,
        line1: [c.prop, c.unit].filter(Boolean).join(' '),
        line2: c.proc || '',
        prop: c.prop,
        proc: c.proc,
      };
    });

    const modal = document.getElementById('profiles-data-modal');
    const prevPage = modal._state ? modal._state.page : 0;
    const hadState = !!(modal._state && modal._state.hiddenCols);
    const prevHidden = hadState ? modal._state.hiddenCols : new Set();
    const defaultHidden = ['profile_id', 'latitude', 'longitude', 'altitude', 'project_name'];
    const hiddenCols = hadState
      ? new Set([...prevHidden].filter(c => columns.includes(c)))
      : new Set(defaultHidden.filter(c => columns.includes(c)));
    modal._state = {
      rows,
      filtered: rows,
      page: prevPage,
      columns,
      columnMeta,
      hiddenCols,
      sort: [{ col: 'profile_code', dir: 'asc' }, { col: 'upper_depth', dir: 'asc' }]
    };
    renderProfilesDataTable();
  } catch (e) {
    tbody.innerHTML = `<tr><td class="empty-state">Error: ${escapeHtml(e.message)}</td></tr>`;
  }
}

function ensureProfilesDataModal() {
  if (document.getElementById('profiles-data-modal')) return;
  const modal = document.createElement('div');
  modal.id = 'profiles-data-modal';
  // Floating card by default, with two dock zones: drag to the bottom edge
  // to dock it as the classic bottom panel (table view), drag to the right
  // edge to dock it as a sidebar showing the records as forms. Mode and
  // geometry are remembered per browser.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('sis-attr-panel') || 'null'); } catch (e) { saved = null; }
  saved = saved || {};
  modal._saved = saved;
  modal.style.cssText = 'position:fixed;z-index:10000;display:flex;';
  modal.innerHTML = `
    <div style="color:var(--color-text);width:100%;height:100%;display:flex;flex-direction:column;position:relative;min-width:0;">
      <div id="pd-resize-top" aria-hidden="true"></div>
      <div id="pd-resize-left" aria-hidden="true"></div>
      <div id="profiles-data-drag" title="${t('profiles.dragMove')}" style="display:flex;align-items:center;gap:10px;padding:6px 14px;cursor:move;user-select:none;border-bottom:1px solid var(--color-border);background:var(--color-surface-alt);">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="opacity:.55;" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>
        <span style="flex:1;font-weight:600;font-size:.85em;">${t('profiles.data')}</span>
        <button type="button" id="profiles-data-close" title="${t('profiles.hide')}" style="background:none;border:none;cursor:pointer;color:var(--color-text-muted);padding:2px;line-height:0;">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
        </button>
      </div>
      <style>
        #profiles-data-table { border-collapse: separate; border-spacing: 0; }
        #profiles-data-table th, #profiles-data-table td {
          padding: 2px 6px !important;
          line-height: 1.2 !important;
          white-space: nowrap;
        }
        #profiles-data-table tr { height: auto !important; }
        #profiles-data-table thead th {
          position: sticky;
          top: 0;
          background: var(--color-surface-alt);
          z-index: 2;
          box-shadow: inset 0 -1px 0 var(--color-border-strong);
        }
        #profiles-data-table td.pd-base,
        #profiles-data-table th.pd-base {
          width: 1%;
          background: var(--color-surface-alt);
        }
        #profiles-data-table thead th.pd-base { background: var(--color-surface-hover); }
        #profiles-data-table tr[style*="background:#fff8c4"] td.pd-base { background: #f5ecb4; }
      </style>
      <div style="overflow:auto;flex:1;padding:6px 16px 0 16px;font-size:0.78em;">
        <table class="admin-table" id="profiles-data-table" style="width:100%;font-size:inherit;">
          <thead><tr></tr></thead>
          <tbody id="profiles-data-tbody"></tbody>
        </table>
        <div id="profiles-data-forms" style="display:none;"></div>
      </div>
      <div id="profiles-data-footer" style="padding:4px 16px;border-top:1px solid var(--color-border);display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:0.85em;">
        <div style="display:flex;align-items:center;gap:8px;position:relative;">
          <span id="profiles-data-count" style="color:var(--color-text-muted);"></span>
          <button type="button" id="profiles-data-columns-btn" class="btn btn-primary" style="padding:2px 8px;font-size:0.9em;">${t('profiles.columns')}</button>
          <div id="profiles-data-columns-popover" style="display:none;position:absolute;bottom:100%;left:0;margin-bottom:4px;background:var(--color-surface);border:1px solid var(--color-border-strong);box-shadow:0 2px 8px rgba(0,0,0,0.15);padding:6px 8px;max-height:300px;overflow:auto;z-index:10;min-width:220px;"></div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span id="profiles-data-rows-wrap" style="display:inline-flex;align-items:center;gap:6px;">Rows:
          <select id="profiles-data-pagesize" style="padding:1px 2px;">
            <option>25</option><option selected>50</option><option>100</option><option>250</option>
          </select></span>
          <button type="button" id="profiles-data-prev" style="padding:2px 6px;">◀</button>
          <span id="profiles-data-pageinfo"></span>
          <button type="button" id="profiles-data-next" style="padding:2px 6px;">▶</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // Dock-zone hint shown while dragging near an edge.
  const hint = document.createElement('div');
  hint.id = 'pd-dock-hint';
  document.body.appendChild(hint);

  const DOCK_ZONE = 42;   // px from the window edge that triggers docking
  const savePanelState = () => {
    try { localStorage.setItem('sis-attr-panel', JSON.stringify(modal._saved)); }
    catch (e) { /* private mode etc. — state just won't persist */ }
  };

  const applyPanelMode = (mode) => {
    const s = modal._saved;
    modal._mode = mode;
    s.mode = mode;
    modal.classList.remove('dock-bottom', 'dock-right');
    if (mode === 'bottom') {
      modal.classList.add('dock-bottom');
      const h = Math.min(Math.max(s.bh || Math.round(window.innerHeight * 0.33), 140), window.innerHeight - 80);
      modal.style.cssText = `position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;height:${h}px;z-index:10000;display:flex;`;
    } else if (mode === 'right') {
      modal.classList.add('dock-right');
      const w = Math.min(Math.max(s.rw || 420, 300), window.innerWidth - 220);
      modal.style.cssText = `position:fixed;right:0;left:auto;top:0;bottom:0;width:${w}px;height:auto;z-index:10000;display:flex;`;
    } else {
      const w = Math.min(s.w || Math.min(920, window.innerWidth - 48), window.innerWidth - 24);
      const h = Math.min(s.h || Math.round(window.innerHeight * 0.38), window.innerHeight - 24);
      const x = Math.min(Math.max(s.x != null ? s.x : (window.innerWidth - w) / 2, 80 - w), Math.max(window.innerWidth - 80, 0));
      const y = Math.min(Math.max(s.y != null ? s.y : window.innerHeight - h - 24, 0), Math.max(window.innerHeight - 48, 0));
      modal.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:10000;display:flex;`;
    }
    savePanelState();
    updateBottomOverlays();
    // Rebuild the rows for the new mode: the report browses all profiles,
    // the table only those in view.
    if (modal._state) refreshVisibleProfilesData();
  };
  modal._applyMode = applyPanelMode;
  applyPanelMode(saved.mode || 'float');

  // Drag by the header bar. Dragging a docked panel undocks it first; a
  // release inside a dock zone docks it there.
  const dragBar = document.getElementById('profiles-data-drag');
  let drag = null;
  dragBar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) return;
    if (modal._mode !== 'float') {
      // Undock under the cursor and continue the drag seamlessly.
      modal._saved.x = e.clientX - 150;
      modal._saved.y = e.clientY - 14;
      applyPanelMode('float');
    }
    drag = { dx: e.clientX - modal.offsetLeft, dy: e.clientY - modal.offsetTop };
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    const nx = Math.min(Math.max(e.clientX - drag.dx, 80 - modal.offsetWidth), window.innerWidth - 80);
    const ny = Math.min(Math.max(e.clientY - drag.dy, 0), window.innerHeight - 40);
    modal.style.left = nx + 'px';
    modal.style.top = ny + 'px';
    // Dock-zone preview
    if (e.clientY >= window.innerHeight - DOCK_ZONE) {
      hint.style.cssText = `display:block;left:8px;right:8px;bottom:8px;height:${Math.min(240, Math.round(window.innerHeight * 0.3))}px;`;
    } else if (e.clientX >= window.innerWidth - DOCK_ZONE) {
      hint.style.cssText = 'display:block;top:8px;bottom:8px;right:8px;width:360px;';
    } else {
      hint.style.display = 'none';
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (!drag) return;
    drag = null;
    document.body.style.userSelect = '';
    hint.style.display = 'none';
    if (e.clientY >= window.innerHeight - DOCK_ZONE) {
      applyPanelMode('bottom');
    } else if (e.clientX >= window.innerWidth - DOCK_ZONE) {
      applyPanelMode('right');
    } else {
      modal._saved.x = modal.offsetLeft;
      modal._saved.y = modal.offsetTop;
      savePanelState();
    }
  });

  // Edge resizers for the docked modes; the native corner handle (CSS
  // resize:both) covers the floating card.
  const edgeResize = (el, apply) => {
    let on = false;
    el.addEventListener('mousedown', (e) => { on = true; e.preventDefault(); document.body.style.userSelect = 'none'; });
    window.addEventListener('mousemove', (e) => { if (on) { apply(e); updateBottomOverlays(); } });
    window.addEventListener('mouseup', () => {
      if (on) { on = false; document.body.style.userSelect = ''; savePanelState(); }
    });
  };
  edgeResize(document.getElementById('pd-resize-top'), (e) => {
    const h = Math.max(140, Math.min(window.innerHeight - 80, window.innerHeight - e.clientY));
    modal.style.height = h + 'px';
    modal._saved.bh = h;
  });
  edgeResize(document.getElementById('pd-resize-left'), (e) => {
    const w = Math.max(300, Math.min(window.innerWidth - 220, window.innerWidth - e.clientX));
    modal.style.width = w + 'px';
    modal._saved.rw = w;
  });
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (modal.style.display === 'none') return;
      if (modal._mode === 'right') requestAnimationFrame(drawProfileSplines);
      if (modal._mode !== 'float') return;
      modal._saved.w = modal.offsetWidth;
      modal._saved.h = modal.offsetHeight;
      savePanelState();
    }).observe(modal);
  }
  document.getElementById('profiles-data-close').addEventListener('click', () => {
    // Same path as the panel's Hide button (clears selection, resets label).
    const btn = document.getElementById('profiles-data-btn');
    if (btn) btn.click();
    else modal.style.display = 'none';
  });
  // Row selection from the form view (right dock) — same behaviour as tbody.
  document.getElementById('profiles-data-forms').addEventListener('click', (e) => {
    const rep = e.target.closest('[data-pd-report]');
    if (rep) { openProfileReport(rep.dataset.pdReport, rep); return; }
    const photo = e.target.closest('[data-pd-photo]');
    if (photo) {
      // every photograph of this profile, in the order of the thumbnails
      const all = [...photo.parentElement.querySelectorAll('[data-pd-photo]')];
      showProfilePhoto(all.map(b => ({ id: b.dataset.pdPhoto, caption: b.dataset.caption || '' })),
                       all.indexOf(photo));
      return;
    }
    const pill = e.target.closest('[data-pd-prop]');
    if (pill) {
      const c = pill.dataset.pdProp;
      let sel = modal._state ? (modal._state.formProps || []) : [];
      if (sel.includes(c)) {
        if (sel.length > 1) sel = sel.filter(x => x !== c);   // keep at least one
      } else {
        sel = sel.concat(c);
      }
      if (modal._state) { modal._state.formProps = sel; renderProfilesDataTable(); }
      return;
    }
    const nav = e.target.closest('.pd-nav-btn');
    if (nav) {
      document.getElementById(nav.dataset.nav === '-1' ? 'profiles-data-prev' : 'profiles-data-next').click();
      return;
    }
    const card = e.target.closest('[data-profile-code]');
    if (!card) return;
    const code = card.getAttribute('data-profile-code');
    const wasSelected = selectedProfileCodes.has(code);
    toggleProfileSelection(code);
    if (!wasSelected) panMapToSelectedProfiles();
  });

  document.getElementById('profiles-data-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-profile-code]');
    if (!tr) return;
    const code = tr.getAttribute('data-profile-code');
    const wasSelected = selectedProfileCodes.has(code);
    toggleProfileSelection(code);
    if (!wasSelected) panMapToSelectedProfiles();
  });
  document.getElementById('profiles-data-pagesize').addEventListener('change', () => {
    if (!modal._state) return;
    modal._state.page = 0;
    renderProfilesDataTable();
  });
  document.getElementById('profiles-data-prev').addEventListener('click', () => {
    if (!modal._state || modal._state.page === 0) return;
    modal._state.currentProfile = null;
    modal._state.page--;
    renderProfilesDataTable();
    syncFormProfile();
  });
  document.getElementById('profiles-data-next').addEventListener('click', () => {
    if (!modal._state) return;
    // pagesTotal is set by the renderer for the current view (table pages,
    // or one profile per page in the form view).
    if (modal._state.page < (modal._state.pagesTotal || 1) - 1) {
      modal._state.currentProfile = null;
      modal._state.page++;
      renderProfilesDataTable();
      syncFormProfile();
    }
  });

  const columnsBtn = document.getElementById('profiles-data-columns-btn');
  const columnsPop = document.getElementById('profiles-data-columns-popover');
  columnsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (columnsPop.style.display === 'none') {
      renderProfilesColumnsPopover();
      columnsPop.style.display = 'block';
    } else {
      columnsPop.style.display = 'none';
    }
  });
  document.addEventListener('click', (e) => {
    if (columnsPop.style.display !== 'none' && !columnsPop.contains(e.target) && e.target !== columnsBtn) {
      columnsPop.style.display = 'none';
    }
  });
}

function renderProfilesColumnsPopover() {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state) return;
  const { columns, columnMeta, hiddenCols } = modal._state;
  const pop = document.getElementById('profiles-data-columns-popover');
  const rows = columns.map(c => {
    const meta = (columnMeta && columnMeta[c]) || { line1: c, line2: '' };
    const label = [meta.line1, meta.line2].filter(Boolean).join(' — ') || c;
    const checked = !hiddenCols.has(c) ? 'checked' : '';
    return `<label style="display:flex;align-items:center;gap:6px;padding:2px 0;white-space:nowrap;">
      <input type="checkbox" data-col="${escapeHtml(c)}" ${checked}>${escapeHtml(label)}
    </label>`;
  }).join('');
  pop.innerHTML = `
    <div style="display:flex;gap:6px;margin-bottom:4px;border-bottom:1px solid var(--color-border);padding-bottom:4px;">
      <button type="button" id="profiles-cols-all" style="padding:1px 6px;font-size:0.9em;">${t('profiles.all')}</button>
      <button type="button" id="profiles-cols-none" style="padding:1px 6px;font-size:0.9em;">${t('profiles.none')}</button>
    </div>
    ${rows}
  `;
  pop.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', () => {
      const col = cb.dataset.col;
      if (cb.checked) hiddenCols.delete(col);
      else hiddenCols.add(col);
      renderProfilesDataTable();
    });
  });
  pop.querySelector('#profiles-cols-all').addEventListener('click', () => {
    hiddenCols.clear();
    renderProfilesColumnsPopover();
    renderProfilesDataTable();
  });
  pop.querySelector('#profiles-cols-none').addEventListener('click', () => {
    columns.forEach(c => hiddenCols.add(c));
    renderProfilesColumnsPopover();
    renderProfilesDataTable();
  });
}

// Per-project download — same rich CSV the Data panel produces, but
// filtered to one project. Builds rows from `allFeatures` (the source of
// truth before clustering) joined with the observations cache.
async function downloadProjectProfilesCsv(projectName) {
  const unifiedLayer = profileLayers['all'];
  const allFeatures = (unifiedLayer && unifiedLayer.get('allFeatures')) || [];
  const projectFeatures = allFeatures.filter(
    f => (f.get('project_name') || '') === projectName
  );
  if (!projectFeatures.length) {
    alert(t('profiles.noneForProject', {name: projectName}));
    return;
  }

  if (!_allObservationsCache) {
    try {
      _allObservationsCache = await api.getObservations();
    } catch (e) {
      alert(t('profiles.loadObsFailed') + (e && e.message ? e.message : e));
      return;
    }
  }

  // Plain object keyed by profile_code (NOT `new Map()` — this module
  // imports OpenLayers' Map class, which would shadow the JS built-in).
  const profileInfoByCode = {};
  projectFeatures.forEach(f => {
    const code = f.get('profile_code');
    if (!code) return;
    profileInfoByCode[code] = {
      profile_id: f.get('profile_id'),
      project_name: f.get('project_name') || '',
      latitude: f.get('latitude'),
      longitude: f.get('longitude'),
      altitude: f.get('altitude'),
      sampling_date: f.get('sampling_date') || f.get('date') || '',
    };
  });
  const codes = new Set(Object.keys(profileInfoByCode));

  const baseCols = ['project_name', 'profile_id', 'profile_code', 'latitude',
                    'longitude', 'altitude', 'sampling_date',
                    'upper_depth', 'lower_depth'];
  const groups = {};
  const propColsSet = {};
  _allObservationsCache
    .filter(o => codes.has(o.profile_code))
    .forEach(o => {
      const key = o.profile_code + '|' +
        (o.upper_depth == null ? '' : o.upper_depth) + '|' +
        (o.lower_depth == null ? '' : o.lower_depth);
      let row = groups[key];
      if (!row) {
        const info = profileInfoByCode[o.profile_code] || {};
        row = {
          profile_id: info.profile_id != null ? info.profile_id : '',
          project_name: info.project_name || '',
          profile_code: o.profile_code,
          latitude: info.latitude != null ? Number(info.latitude).toFixed(5) : '',
          longitude: info.longitude != null ? Number(info.longitude).toFixed(5) : '',
          altitude: info.altitude != null ? info.altitude : '',
          sampling_date: info.sampling_date || '',
          upper_depth: o.upper_depth,
          lower_depth: o.lower_depth,
        };
        groups[key] = row;
      }
      const prop = o.property_num_id || o.property_phys_chem_id || '';
      const proc = o.procedure_num_id || o.procedure_phys_chem_id || '';
      const unit = o.unit_of_measure_id || '';
      const colKey = [prop, proc, unit].filter(Boolean).join('.');
      if (!colKey) return;
      if (!propColsSet[colKey]) propColsSet[colKey] = true;
      row[colKey] = o.value;
    });

  const rows = Object.keys(groups).map(k => groups[k]);
  if (!rows.length) {
    // No observations for any of this project's profiles — fall back to a
    // profile-only dump so the user still gets something useful.
    projectFeatures.forEach(f => {
      const code = f.get('profile_code');
      if (!code) return;
      const info = profileInfoByCode[code] || {};
      rows.push({
        profile_id: info.profile_id != null ? info.profile_id : '',
        project_name: info.project_name || '',
        profile_code: code,
        latitude: info.latitude != null ? Number(info.latitude).toFixed(5) : '',
        longitude: info.longitude != null ? Number(info.longitude).toFixed(5) : '',
        altitude: info.altitude != null ? info.altitude : '',
        sampling_date: info.sampling_date || '',
        upper_depth: '',
        lower_depth: '',
      });
    });
  }
  const propCols = Object.keys(propColsSet).sort();
  const columns = baseCols.concat(propCols);

  const defuse = (s) => /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  const csv = [columns.join(',')].concat(
    rows.map(r => columns.map(c => {
      const raw = r[c] == null ? '' : String(r[c]);
      const v = defuse(raw);
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(','))
  ).join('\n');

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = projectName.replace(/[^A-Za-z0-9._-]+/g, '_');
  a.href = url; a.download = `${safe}_observations.csv`; a.click();
  URL.revokeObjectURL(url);
}

function downloadProfilesCsv() {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state) {
    alert(t('profiles.openPanelFirst'));
    return;
  }
  const { filtered, columns } = modal._state;
  // Defuse Excel/LibreOffice formula injection: cells that begin with =, +,
  // -, @, tab, or CR get a leading apostrophe so spreadsheet apps treat
  // them as text. https://owasp.org/www-community/attacks/CSV_Injection
  const defuse = (s) => /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  const csv = [columns.join(',')].concat(
    filtered.map(r => columns.map(c => {
      const raw = r[c] == null ? '' : String(r[c]);
      const v = defuse(raw);
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(','))
  ).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'visible_observations.csv'; a.click();
  URL.revokeObjectURL(url);
}

function toggleProfilesDataSort(col, additive) {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state) return;
  const state = modal._state;
  if (!state.sort) state.sort = [];
  const idx = state.sort.findIndex(s => s.col === col);
  if (!additive) {
    if (state.sort.length === 1 && idx === 0) {
      state.sort = state.sort[0].dir === 'asc' ? [{ col, dir: 'desc' }] : [];
    } else {
      state.sort = [{ col, dir: 'asc' }];
    }
  } else {
    if (idx === -1) state.sort.push({ col, dir: 'asc' });
    else if (state.sort[idx].dir === 'asc') state.sort[idx].dir = 'desc';
    else state.sort.splice(idx, 1);
  }
  state.page = 0;
  renderProfilesDataTable();
}

function renderProfilesDataTable() {
  const modal = document.getElementById('profiles-data-modal');
  if (!modal || !modal._state) return;
  const { rows, columns, columnMeta } = modal._state;
  const hiddenCols = modal._state.hiddenCols || new Set();
  const visibleColumns = columns.filter(c => !hiddenCols.has(c));
  const sortList = modal._state.sort || [];
  const pageSize = parseInt(document.getElementById('profiles-data-pagesize').value, 10);

  const formView = modal._mode === 'right';
  let filtered = rows.slice();
  const asNum = v => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  filtered.sort((a, b) => {
    if (!formView) {
      const aSel = selectedProfileCodes.has(a.profile_code) ? 0 : 1;
      const bSel = selectedProfileCodes.has(b.profile_code) ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
    }
    for (const { col, dir } of sortList) {
      const va = a[col], vb = b[col];
      const aEmpty = va === null || va === undefined || va === '';
      const bEmpty = vb === null || vb === undefined || vb === '';
      if (aEmpty && bEmpty) continue;
      if (aEmpty) return 1;
      if (bEmpty) return -1;
      const na = asNum(va), nb = asNum(vb);
      let cmp;
      if (na !== null && nb !== null) cmp = na - nb;
      else cmp = String(va).localeCompare(String(vb));
      if (cmp !== 0) return dir === 'asc' ? cmp : -cmp;
    }
    return 0;
  });
  modal._state.filtered = filtered;

  const total = filtered.length;
  const maxPage = Math.max(0, Math.ceil(total / pageSize) - 1);
  // Observation-based paging belongs to the table; the form view pages one
  // PROFILE at a time and clamps itself in its own branch below.
  if (!formView && modal._state.page > maxPage) modal._state.page = maxPage;
  const start = modal._state.page * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  const sortIndicator = c => {
    const i = sortList.findIndex(s => s.col === c);
    if (i === -1) return '';
    const arrow = sortList[i].dir === 'asc' ? '▲' : '▼';
    const badge = sortList.length > 1 ? `<sup style="font-size:0.75em;">${i + 1}</sup>` : '';
    return ` ${arrow}${badge}`;
  };
  const thead = document.querySelector('#profiles-data-table thead tr');
  thead.innerHTML = visibleColumns.map(c => {
    const meta = (columnMeta && columnMeta[c]) || { line1: c, line2: '' };
    const line1 = escapeHtml(meta.line1 || '') + sortIndicator(c);
    const line2 = escapeHtml(meta.line2 || '\u00A0');
    const baseCls = meta.isBase ? ' pd-base' : '';
    return `<th class="pd-sort${baseCls}" data-col="${escapeHtml(c)}" style="cursor:pointer;user-select:none;" title="Click to sort; Shift+click to add secondary sort">` +
      `<div>${line1}</div><div style="font-weight:normal;color:#666;">${line2}</div></th>`;
  }).join('');
  thead.querySelectorAll('.pd-sort').forEach(th => {
    th.addEventListener('click', (e) => toggleProfilesDataSort(th.dataset.col, e.shiftKey));
  });

  // Inline bar showing where the value sits inside the typical/admissable
  // range from soil_data.observation_num. Padded by 50% on each side so
  // out-of-typical values are visible at the edges instead of clipping.
  // Falls back gracefully when bounds are missing or partial.
  function renderObservationBar(meta, raw) {
    if (!meta || !meta.prop || !meta.proc) return '';
    if (raw == null || raw === '') return '';
    const v = parseFloat(raw);
    if (!isFinite(v)) return '';
    if (!_observationBoundsCache) return '';
    const b = _observationBoundsCache.get(`${meta.prop}|${meta.proc}`);
    if (!b) return '';
    let lo = (b.typical_min != null) ? b.typical_min : b.value_min;
    let hi = (b.typical_max != null) ? b.typical_max : b.value_max;
    if (lo == null || hi == null || hi <= lo) return '';
    const span = hi - lo;
    const pmin = lo - span * 0.5;
    const pmax = hi + span * 0.5;
    const pos = Math.max(0, Math.min(1, (v - pmin) / (pmax - pmin)));
    const tloPct = ((lo - pmin) / (pmax - pmin)) * 100;
    const thiPct = ((hi - pmin) / (pmax - pmin)) * 100;

    let color = '#28a745';                       // green: in typical
    if (v < lo) color = '#f0ad4e';               // yellow: below typical
    else if (v > hi) color = '#fd7e14';          // orange: above typical
    if (b.value_min != null && v < b.value_min) color = '#dc3545'; // red: below admissable
    if (b.value_max != null && v > b.value_max) color = '#dc3545'; // red: above admissable

    const title = `value ${v} | typical ${lo}-${hi}` +
      (b.value_min != null || b.value_max != null
        ? ` | admissable ${b.value_min ?? '−∞'}-${b.value_max ?? '+∞'}`
        : '');
    return `<span title="${escapeHtml(title)}" style="display:inline-block;width:50px;height:8px;background:#eee;position:relative;margin-left:6px;vertical-align:middle;border-radius:2px;">
      <span style="position:absolute;left:${tloPct.toFixed(1)}%;width:${(thiPct - tloPct).toFixed(1)}%;height:100%;background:#cfd8dc;border-radius:1px;"></span>
      <span style="position:absolute;left:${(pos * 100).toFixed(1)}%;width:2px;height:10px;top:-1px;background:${color};border-radius:1px;"></span>
    </span>`;
  }

  // Right dock renders the records as forms (one card per observation,
  // label/value pairs); every other mode keeps the table.
  const table = document.getElementById('profiles-data-table');
  const forms = document.getElementById('profiles-data-forms');
  table.style.display = formView ? 'none' : '';
  forms.style.display = formView ? '' : 'none';

  let formPageInfo = null;
  if (formView) {
    // One card per PROFILE: its depth layers stacked like the raster
    // depth-profile popup (horizon bands, interval labels) with the soil
    // property values beside each depth. Pagination counts profiles here.
    const profs = [];
    const profIdx = Object.create(null);
    filtered.forEach(r => {
      const code = r.profile_code || '';
      if (!(code in profIdx)) {
        profIdx[code] = profs.length;
        profs.push({ code, rows: [] });
      }
      profs[profIdx[code]].rows.push(r);
    });
    // One profile per page: prev/next step through the profiles. The shown
    // profile is pinned by code so map moves (which refresh the visible
    // rows) don't shuffle it away.
    modal._state.profOrder = profs.map(p => p.code);
    if (modal._state.currentProfile) {
      const ci = modal._state.profOrder.indexOf(modal._state.currentProfile);
      if (ci >= 0) modal._state.page = ci;
    }
    const maxProfPage = Math.max(0, profs.length - 1);
    if (modal._state.page > maxProfPage) modal._state.page = maxProfPage;
    const pageProfs = profs.length ? [profs[modal._state.page]] : [];
    formPageInfo = { pages: Math.max(profs.length, 1) };
    const navBar = profs.length ? `
      <div class="pd-prof-nav">
        <button type="button" class="pd-nav-btn" data-nav="-1" ${modal._state.page === 0 ? 'disabled' : ''} aria-label="previous">\u25c0</button>
        <span class="pd-nav-info">${modal._state.page + 1} / ${profs.length}</span>
        <button type="button" class="pd-nav-btn" data-nav="1" ${modal._state.page >= profs.length - 1 ? 'disabled' : ''} aria-label="next">\u25b6</button>
      </div>` : '';

    // Soil properties offered as pills — only those with data for the shown
    // profile; the first is on by default and each extra pill adds a column.
    const allProps = columns.filter(c => !(((columnMeta && columnMeta[c]) || {}).isBase));
    const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };

    forms.innerHTML = navBar + (pageProfs.length
      ? pageProfs.map(p => {
          const selected = selectedProfileCodes.has(p.code);
          const depths = p.rows.slice().sort((a, b) =>
            (num(a.upper_depth) ?? 1e9) - (num(b.upper_depth) ?? 1e9));
          const info = depths[0] || {};

          const propsWithData = allProps.filter(c =>
            depths.some(r => r[c] != null && r[c] !== ''));
          let selProps = propsWithData.filter(c => (modal._state.formProps || []).includes(c));
          if (!selProps.length && propsWithData.length) selProps = [propsWithData[0]];
          modal._state.formProps = (modal._state.formProps || []).length
            ? modal._state.formProps : selProps.slice();
          const pillsBar = propsWithData.length ? `<div class="pd-prop-pills">${propsWithData.map(c => {
            const meta = (columnMeta && columnMeta[c]) || { line1: c, line2: '' };
            return `<span class="spc-pill${selProps.includes(c) ? ' on' : ''}" data-pd-prop="${escapeHtml(c)}" title="${escapeHtml(meta.line2 || '')}">${escapeHtml(meta.line1 || c)}</span>`;
          }).join('')}</div>` : '';

          const fmtCoord = v => { const n = Number(v); return Number.isFinite(n) ? n.toFixed(5) : (v == null ? '' : String(v)); };
          const metaFields = [
            [t('pr.project'), info.project_name || ''],
            [t('pr.sampled'), info.sampling_date ? String(info.sampling_date) : ''],
            [t('pr.lat'), (info.latitude != null && info.latitude !== '') ? `${fmtCoord(info.latitude)}\u00b0` : ''],
            [t('pr.lon'), (info.longitude != null && info.longitude !== '') ? `${fmtCoord(info.longitude)}\u00b0` : ''],
            [t('pr.alt'), (info.altitude != null && info.altitude !== '') ? `${info.altitude} m` : '']
          ].filter(([, v]) => v !== '');
          const metaHtml = metaFields.length ? `<div class="pd-report-meta">${metaFields.map(([l, v]) =>
            `<div><span class="pd-m-l">${escapeHtml(l)}</span><span class="pd-m-v">${escapeHtml(v)}</span></div>`).join('')}</div>` : '';
          // More about the profile (type, location, authors, classification,
          // photographs): drawn at once when already known, else filled in
          // by fillProfileDetails() when the answer arrives.
          const pid = (info.profile_id != null && info.profile_id !== '') ? String(info.profile_id) : '';
          const known = pid && (pid in profileDetails);
          const moreHtml = pid
            ? `<div data-pd-detail="${escapeHtml(pid)}"${known ? ' data-filled="1"' : ''}>${known ? profileDetailHtml(profileDetails[pid]) : ''}</div>` : '';

          const gHead = '<div class="pd-g-h"></div>' + selProps.map(c => {
            const meta = (columnMeta && columnMeta[c]) || { line1: c, line2: '' };
            return `<div class="pd-g-h" title="${escapeHtml(meta.line2 || '')}">${escapeHtml(meta.line1 || c)}</div>`;
          }).join('');
          const gRows = depths.map((r, i) => {
            const hasD = r.upper_depth != null && r.upper_depth !== '' &&
                         r.lower_depth != null && r.lower_depth !== '';
            const depthLabel = hasD ? `${r.upper_depth}\u2013${r.lower_depth} cm` : '\u2014';
            const color = SPC_BAND_COLORS[Math.min(i, SPC_BAND_COLORS.length - 1)];
            const last = i === depths.length - 1 ? ' last' : '';
            const band = `<div class="pd-g-cell pd-g-band${last}" style="background:linear-gradient(180deg, color-mix(in srgb, ${color} 88%, #fff), ${color});">${escapeHtml(depthLabel)}</div>`;
            const cells = selProps.map((c, ci) => {
              const raw = r[c];
              const meta = (columnMeta && columnMeta[c]) || { line1: c, line2: '' };
              if (raw == null || raw === '') {
                return `<div class="pd-g-cell pd-g-val${last}" data-col="${ci}" data-v=""><span class="pd-g-none">\u2014</span></div>`;
              }
              return `<div class="pd-g-cell pd-g-val${last}" data-col="${ci}" data-v="${num(raw) ?? ''}" title="${escapeHtml(meta.line1 || c)}"><span>${escapeHtml(String(raw))}</span></div>`;
            }).join('');
            return band + cells;
          }).join('');
          const grid = selProps.length
            ? `<div class="pd-prof-grid" style="grid-template-columns:68px repeat(${selProps.length}, minmax(90px, 1fr));">${gHead}${gRows}</div>` : '';

          return `<div class="pd-form-card${selected ? ' sel' : ''}" data-profile-code="${escapeHtml(p.code)}">
            <div class="pd-report-head">
              <div class="pd-report-top">
                <div class="pd-report-code">${escapeHtml(p.code)}</div>
                ${pid ? `<button type="button" class="pd-report-btn" data-pd-report="${escapeHtml(pid)}" title="${escapeHtml(t('a.db.reportTitle'))}"${known && profileDetails[pid] && profileDetails[pid].report ? '' : ' hidden'}>${PD_REPORT_ICON}<span>${escapeHtml(t('a.db.report'))}</span></button>` : ''}
              </div>
              ${metaHtml}
              ${moreHtml}
            </div>
            ${pillsBar}
            ${grid}
          </div>`;
        }).join('')
      : `<div class="empty-state" style="padding:14px;">${t('profiles.noObservations')}</div>`);
    fillProfileDetails();
    requestAnimationFrame(drawProfileSplines);
  }

  const tbody = document.getElementById('profiles-data-tbody');
  tbody.innerHTML = formView ? '' : (pageRows.length
    ? pageRows.map(r => {
        const code = r.profile_code || '';
        const selected = selectedProfileCodes.has(code);
        const bg = selected ? 'background:#fff8c4;' : '';
        return `<tr data-profile-code="${escapeHtml(code)}" style="cursor:pointer;${bg}">` +
          visibleColumns.map(c => {
            const meta = (columnMeta && columnMeta[c]) || {};
            const cls = meta.isBase ? ' class="pd-base"' : '';
            const raw = r[c];
            const valueText = escapeHtml(raw == null ? '' : String(raw));
            const bar = renderObservationBar(meta, raw);
            return `<td${cls} style="white-space:nowrap;">${valueText}${bar}</td>`;
          }).join('') +
          '</tr>';
      }).join('')
    : `<tr><td colspan="${visibleColumns.length || 1}" class="empty-state">${t('profiles.noObservations')}</td></tr>`);

  document.getElementById('profiles-data-count').textContent = `${total} observation${total === 1 ? '' : 's'}`;
  // The report's big navigation replaces the whole footer bar.
  const footer = document.getElementById('profiles-data-footer');
  if (footer) footer.style.display = formView ? 'none' : 'flex';
  const rowsWrap = document.getElementById('profiles-data-rows-wrap');
  if (rowsWrap) rowsWrap.style.display = formView ? 'none' : 'inline-flex';
  const pages = formPageInfo ? formPageInfo.pages : maxPage + 1;
  modal._state.pagesTotal = pages;
  document.getElementById('profiles-data-pageinfo').textContent =
    total ? `Page ${modal._state.page + 1} / ${pages}` : '—';
  document.getElementById('profiles-data-prev').disabled = modal._state.page === 0;
  document.getElementById('profiles-data-next').disabled = modal._state.page >= pages - 1;
}

