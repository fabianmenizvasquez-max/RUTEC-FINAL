
import placesFallback from './data/places.json';
import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { createClient } from '@supabase/supabase-js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const categories = ['Restaurantes','Hoteles y alojamientos','Museos y atractivos históricos','Artesanía','Mercados','Naturaleza','Entretenimiento y otros servicios'];
const provinces = {
  'Chiclayo':['Chiclayo','Cayaltí','Chongoyape','Eten','José Leonardo Ortiz','La Victoria','Lagunas','Monsefú','Nueva Arica','Oyotún','Pátapo','Picsi','Pimentel','Pomalca','Pucalá','Puerto Eten','Reque','Santa Rosa','Tumán','Zaña'],
  'Lambayeque':['Lambayeque','Chochope','Íllimo','Jayanca','Mochumí','Mórrope','Motupe','Olmos','Pacora','Salas','San José','Túcume'],
  'Ferreñafe':['Ferreñafe','Cañaris','Incahuasi','Manuel Antonio Mesones Muro','Pítipo','Pueblo Nuevo']
};

let places = placesFallback;
let active = 'Mapa', selected = null, district = 'Chiclayo', route = [], map = null, markers = [];
let favorites = new Set(JSON.parse(localStorage.getItem('rutec-favs') || '[]'));

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey && !supabaseUrl.includes('TU-PROYECTO') ? createClient(supabaseUrl, supabaseKey) : null;

const verified = () => places.filter(p => p.status === 'VERIFICADO');
const provinceFor = d => Object.entries(provinces).find(([,ds]) => ds.includes(d))?.[0] || '';
const numeric = v => typeof v === 'number' ? v : Number(String(v ?? '').match(/[\d.]+/)?.[0] || 0);

function normalizeDbPlace(p, districtNames, categoryNames) {
  const d = districtNames[p.distrito_id] || {};
  const c = categoryNames[p.categoria_id] || {};

  return {
    id: p.id,
    name: p.nombre,
    category: c.nombre || 'Otros servicios',
    district: d.nombre || '',
    province: d.provincia || '',
    address: p.direccion || '',
    description: p.descripcion || '',
    price: p.precio_minimo != null || p.precio_maximo != null ? `S/ ${p.precio_minimo ?? '?'} – ${p.precio_maximo ?? '?'}` : 'No disponible públicamente',
    priceMin: p.precio_minimo,
    priceMax: p.precio_maximo,
    rating: p.valoracion,
    reviews: p.numero_resenas,
    mapsUrl: p.maps_url || p.fuente_url || '',
    googleMapsCid: p.google_maps_cid || '',
    status: p.estado_verificacion === 'verificado' ? 'VERIFICADO' : 'PENDIENTE DE VERIFICACIÓN',
    observation: p.observacion || '',
    lat: p.latitud,
    lng: p.longitud,
    imageUrl: p.imagen_url || ''
  };
}

async function loadPlaces() {
  if (!supabase) return;

  try {
    const [dRes, cRes, pRes] = await Promise.all([
      supabase.from('distritos').select('id,nombre,provincia_id'),
      supabase.from('categorias').select('id,nombre'),
      supabase.from('lugares').select('*').eq('publicado', true).eq('estado_verificacion', 'verificado')
    ]);

    if (dRes.error || cRes.error || pRes.error) throw dRes.error || cRes.error || pRes.error;

    const provinceIds = [...new Set((dRes.data || []).map(x => x.provincia_id).filter(Boolean))];
    const provRes = await supabase.from('provincias').select('id,nombre').in('id', provinceIds);

    if (provRes.error) throw provRes.error;

    const prov = Object.fromEntries((provRes.data || []).map(x => [x.id, x.nombre]));
    const dMap = Object.fromEntries((dRes.data || []).map(x => [x.id, {nombre:x.nombre, provincia:prov[x.provincia_id] || ''}]));
    const cMap = Object.fromEntries((cRes.data || []).map(x => [x.id, {nombre:x.nombre}]));

    const remote = (pRes.data || [])
      .map(p => normalizeDbPlace(p,dMap,cMap))
      .filter(p => p.name && p.district);

    if (remote.length) places = remote;

  } catch (e) {
    console.warn('RUTEC continúa con el directorio local. Supabase no respondió:', e.message);
  }
}

/* ESTRUCTURA GENERAL */

function header() {
  return `<header>
    <div class="brand">
      <img src="./assets/rutec-logo.png" alt="RUTEC">
      <div>
        <b>RUTEC</b>
        <small>Organiza tu ruta, vive tu experiencia</small>
      </div>
    </div>
    <div class="header-actions">
      <span class="connection ${supabase?'connected':''}">${supabase?'Datos conectados':'Modo demostración'}</span>
      <button data-tool="Ajustes">⚙ Ajustes</button>
      <button data-tool="Perfil">◉ Perfil</button>
    </div>
  </header>`;
}

function nav() {
  return `<nav class="floating-nav">
    <button data-tool="Logros">🏅<span>Logros</span></button>
    <button data-tool="Información de lugares">▤<span>Lugares</span></button>
    <button class="main-action" data-tool="Generar ruta">✦<span>Generar ruta</span></button>
    <button data-tool="Historial de rutas">◷<span>Historial</span></button>
    <button data-tool="Favoritos">♡<span>Favoritos</span></button>
  </nav>`;
}

/* TARJETAS Y SELECTORES */

function card(p) {
  const rating = p.rating
    ? `★ ${esc(p.rating)}${p.reviews ? ` · ${esc(p.reviews)} reseñas` : ''}`
    : 'Sin valoración registrada';

  return `<article class="place-card">
    <div class="place-top">
      <span class="category-tag">${esc(p.category)}</span>
      <span class="status ${p.status==='VERIFICADO'?'ok':'pending'}">${p.status==='VERIFICADO'?'Verificado':'Pendiente'}</span>
    </div>
    <h3>${esc(p.name)}</h3>
    <p>${esc(p.description)}</p>
    <div class="meta">${rating}</div>
    <small>${esc(p.address||'Dirección pendiente')}</small>
    <div class="card-actions">
      <button data-action="detail" data-id="${esc(p.id)}">Ver ficha</button>
      <button class="light" data-action="fav" data-id="${esc(p.id)}">${favorites.has(p.id)?'♥ Guardado':'♡ Favorito'}</button>
      <button class="light" data-action="add" data-id="${esc(p.id)}">＋ Ruta</button>
    </div>
  </article>`;
}

function districtOptions(selectedDistrict) {
  return Object.entries(provinces).map(([pr,ds]) =>
    `<optgroup label="${pr}">${ds.map(d =>
      `<option ${d===selectedDistrict?'selected':''}>${esc(d)}</option>`
    ).join('')}</optgroup>`
  ).join('');
}

/* CONTENIDO DE LAS PANTALLAS */

function content() {
  if (active === 'Mapa') {
    return `<section class="map-layout">
      <div class="map-frame">
        <div id="rutec-map" aria-label="Mapa interactivo de Lambayeque"></div>
        <div class="map-label">
          <b>Explora Lambayeque</b>
          <span>Cartografía OpenStreetMap</span>
        </div>
      </div>
      <aside class="map-side">
        <span class="eyebrow">EXPLORACIÓN</span>
        <h1>Descubre<br><em>Lambayeque.</em></h1>
        <p>Encuentra lugares, conoce su historia y organiza una experiencia a tu ritmo.</p>
        <label>Distrito de referencia</label>
        <select id="mapDistrict">${districtOptions(district)}</select>
        <div class="stats">
          <div><b>${places.length}</b><small>Registros del directorio</small></div>
          <div><b>${verified().length}</b><small>Verificados en el documento</small></div>
        </div>
        <button class="primary full" data-tool="Generar ruta">Diseñar mi ruta <span>→</span></button>
        <p class="tiny">Los marcadores solo aparecen cuando el registro dispone de coordenadas verificadas. Los registros sin coordenadas no se ubican de forma aproximada.</p>
      </aside>
    </section>`;
  }

  if (active === 'Información de lugares') {
    return `<section class="page">
      <div class="page-heading">
        <div>
          <span class="eyebrow">DIRECTORIO TURÍSTICO</span>
          <h1>Información de lugares</h1>
          <p>Consulta los registros disponibles y su estado de verificación.</p>
        </div>
        <div class="count-pill">${places.length} registros</div>
      </div>
      <div class="filters">
        <input id="search" placeholder="Buscar un lugar..."/>
        <select id="districtFilter">
          <option value="">Todos los distritos</option>
          ${Object.values(provinces).flat().map(d=>`<option>${esc(d)}</option>`).join('')}
        </select>
        <select id="categoryFilter">
          <option value="">Todas las categorías</option>
          ${categories.map(c=>`<option>${esc(c)}</option>`).join('')}
        </select>
        <select id="statusFilter">
          <option value="">Todos los estados</option>
          <option>VERIFICADO</option>
          <option>PENDIENTE DE VERIFICACIÓN</option>
        </select>
      </div>
      <div id="placesGrid" class="places-grid">${places.map(card).join('')}</div>
    </section>`;
  }

  if (active === 'Generar ruta') {
    return `<section class="page route-page">
      <div class="page-heading">
        <div>
          <span class="eyebrow">PLANIFICADOR RUTEC</span>
          <h1>Diseña tu experiencia</h1>
          <p>Las alternativas solo incluyen lugares verificados del distrito seleccionado.</p>
        </div>
        <span class="step-chip">01 / 02 · Preferencias</span>
      </div>

      <div class="route-form">
        <div class="form-panel">
          <label>Distrito de tu ruta</label>
          <select id="routeDistrict">${districtOptions(district)}</select>

          <label>Tipo de experiencia</label>
          <div class="choice-row">
            <label><input type="radio" name="group" value="Explorador" checked> Explorador</label>
            <label><input type="radio" name="group" value="Acompañado"> Acompañado</label>
            <label><input type="radio" name="group" value="Familiar"> Familiar</label>
          </div>

          <label>Tiempo disponible</label>
          <select id="duration">
            <option value="4">Medio día · 4 horas</option>
            <option value="8">Un día completo · 8 horas</option>
            <option value="12">Fin de semana · 2 días</option>
          </select>

          <label>Movilidad</label>
          <div class="choice-row">
            <label><input type="radio" name="mobility" value="Caminata" checked> Caminata</label>
            <label><input type="radio" name="mobility" value="Moto"> Moto</label>
            <label><input type="radio" name="mobility" value="Auto"> Auto</label>
          </div>

          <label>Presupuesto</label>
          <div class="choice-row">
            <label><input type="radio" name="budget" value="Bajo" checked> Bajo</label>
            <label><input type="radio" name="budget" value="Moderado"> Moderado</label>
            <label><input type="radio" name="budget" value="Alto"> Alto</label>
          </div>

          <label>Categorías de interés</label>
          <div class="category-checks">
            ${categories.map(c=>`<label><input type="checkbox" value="${esc(c)}" class="cat-check"> ${esc(c)}</label>`).join('')}
          </div>

          <button class="primary full" id="generate">Generar alternativas <span>→</span></button>
        </div>

        <div class="form-note">
          <div class="note-icon">✦</div>
          <h2>Una ruta con sentido</h2>
          <p>RUTEC analiza tus preferencias y los datos disponibles. No se usan lugares pendientes de verificación.</p>
          <ul>
            <li>Solo destinos del distrito elegido</li>
            <li>Sin inventar precios ni horarios</li>
            <li>Hasta tres propuestas distintas si los datos alcanzan</li>
            <li>Distancias y tiempos reales aún no calculados</li>
          </ul>
        </div>
      </div>
      <div id="routeResults"></div>
    </section>`;
  }

  if (active === 'Favoritos') {
    const arr = places.filter(p=>favorites.has(p.id));

    return `<section class="page">
      <div class="page-heading">
        <div>
          <span class="eyebrow">TU COLECCIÓN</span>
          <h1>Favoritos</h1>
          <p>Lugares que guardaste para consultar después.</p>
        </div>
      </div>
      ${arr.length
        ? `<div class="places-grid">${arr.map(card).join('')}</div>`
        : `<div class="empty">
            <div>♡</div>
            <h2>Aún no tienes favoritos</h2>
            <p>Guarda lugares desde el directorio para tenerlos a mano.</p>
            <button class="primary" data-tool="Información de lugares">Explorar directorio</button>
          </div>`
      }
    </section>`;
  }

  if (active === 'Historial de rutas') {
    return `<section class="page">
      <div class="page-heading">
        <div>
          <span class="eyebrow">TUS PLANES</span>
          <h1>Historial de rutas</h1>
          <p>Las rutas de esta demostración se conservan durante la sesión.</p>
        </div>
      </div>
      ${route.length
        ? `<div class="route-summary">
            <h2>Ruta de ${esc(district)}</h2>
            ${route.map((p,i)=>`<p>${i+1}. ${esc(p.name)}</p>`).join('')}
          </div>`
        : `<div class="empty">
            <div>◷</div>
            <h2>Tu historial está vacío</h2>
            <p>Cuando selecciones una ruta, aparecerá aquí.</p>
            <button class="primary" data-tool="Generar ruta">Crear primera ruta</button>
          </div>`
      }
    </section>`;
  }

  if (active === 'Perfil') {
    return `<section class="page narrow">
      <span class="eyebrow">TU ESPACIO RUTEC</span>
      <h1>Perfil de viajero</h1>
      <div class="profile-card">
        <div class="avatar">R</div>
        <h2>Usuario de ruta</h2>
        <p>La gestión de cuentas requiere habilitar y configurar la autenticación de Supabase.</p>
        <div class="notice">No ingreses contraseñas en esta versión. El acceso de usuarios todavía no está habilitado.</div>
      </div>
    </section>`;
  }

  if (active === 'Ajustes') {
    return `<section class="page narrow">
      <span class="eyebrow">PREFERENCIAS</span>
      <h1>Ajustes</h1>
      <div class="settings-list">
        <div><b>Ubicación</b><p>La ubicación del dispositivo se solicitará solo cuando una función la necesite.</p></div>
        <div><b>Privacidad</b><p>Este prototipo no comparte tu ubicación ni crea perfiles sociales.</p></div>
        <div><b>Mapa</b><p>OpenStreetMap con Leaflet. Los lugares sin coordenadas no se muestran como marcadores.</p></div>
        <div><b>Acerca de RUTEC</b><p>Organiza tu ruta, vive tu experiencia · Versión 1.1</p></div>
      </div>
    </section>`;
  }

  if (active === 'Logros') {
    return `<section class="page">
      <span class="eyebrow">DESCUBRIMIENTO</span>
      <h1>Logros</h1>
      <div class="empty">
        <div>🏅</div>
        <h2>Explora los 38 distritos</h2>
        <p>Los distintivos se habilitarán cuando exista un registro de visita validado. Explorar el mapa no cuenta como visita.</p>
        <div class="district-badges">
          ${Object.values(provinces).flat().map(d=>`<span>${esc(d)}</span>`).join('')}
        </div>
      </div>
    </section>`;
  }

  return `<section class="page"><h1>Sección no disponible</h1></section>`;
}

/* RESULTADOS Y MAPAS DE LAS RUTAS */

function resultsHtml(routes) {
  return `<div class="results">
    <div class="page-heading">
      <div>
        <span class="eyebrow">PROPUESTAS DISPONIBLES</span>
        <h2>Alternativas de ruta</h2>
      </div>
    </div>

    ${routes.map((arr,i)=>`
      <article class="result-card">
        <span class="category-tag">${['Ruta equilibrada','Ruta de descubrimiento','Ruta por valoración'][i]}</span>
        <h3>${arr.length} destinos en ${esc(district)}</h3>
        <p>Explora en el mapa los lugares incluidos en esta propuesta.</p>

        <div class="route-map" id="route-map-${i}"></div>
        <p class="route-map-note" id="route-map-note-${i}">Preparando visualización del recorrido...</p>

        ${arr.map((p,j)=>`
          <div class="stop">
            <b>${j+1}</b>
            <div>
              <strong data-place-id="${esc(p.id)}">${esc(p.name)}</strong>
              <small>${esc(p.category)} · ${esc(p.address)}</small>
            </div>
            <button data-action="detail" data-id="${esc(p.id)}">Ver</button>
          </div>
        `).join('')}

        <button class="primary" data-action="save-route" data-index="${i}">Usar esta ruta</button>
      </article>
    `).join('')}
  </div>`;
}

async function drawRouteMap(routePlaces, index) {
  const node = $(`#route-map-${index}`);
  const note = $(`#route-map-note-${index}`);

  if (!node || !routePlaces.length) return;

  const located = routePlaces.filter(p =>
    p.lat != null && p.lng != null &&
    Number.isFinite(Number(p.lat)) &&
    Number.isFinite(Number(p.lng))
  );

  if (!located.length) {
    note.textContent = 'Esta propuesta no tiene coordenadas disponibles para mostrar el recorrido.';
    return;
  }

  const routeMap = L.map(node).setView(
    [Number(located[0].lat), Number(located[0].lng)], 13
  );

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors'
  }).addTo(routeMap);

  const points = located.map(p => [
    Number(p.lat), Number(p.lng)
  ]);

  located.forEach((p, i) => {
    L.marker(points[i], {
      icon: L.divIcon({
        className: 'rutec-marker-wrap',
        html: `<span class="route-number">${i + 1}</span>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      })
    }).addTo(routeMap).bindPopup(
      `<b>${i + 1}. ${esc(p.name)}</b><br>${esc(p.district)}`
    );
  });

  routeMap.fitBounds(L.latLngBounds(points).pad(0.2));

  if (located.length < 2) {
    note.textContent = 'Se muestra el único destino con coordenadas disponibles.';
    setTimeout(() => routeMap.invalidateSize(), 200);
    return;
  }

  try {
    const coordinates = located
      .map(p => `${Number(p.lng)},${Number(p.lat)}`)
      .join(';');

    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true`
    );

    if (!response.ok) throw new Error('Servicio de rutas no disponible');

    const data = await response.json();

    if (data.code !== 'Ok' || !data.routes?.length) {
      throw new Error('No se encontró un recorrido');
    }

    const routeLine = L.geoJSON(data.routes[0].geometry, {
      style: { color: '#17465b', weight: 5, opacity: 0.85 }
    }).addTo(routeMap);

    routeMap.fitBounds(routeLine.getBounds().pad(0.15));

    note.textContent = `Recorrido por calles calculado para ${located.length} destinos.`;

  } catch (error) {
    L.polyline(points, {
      color: '#b86b43',
      weight: 4,
      dashArray: '8 8'
    }).addTo(routeMap);

    note.textContent = 'No se pudo calcular el recorrido por calles. Se muestra una conexión esquemática entre los destinos.';
  }

  setTimeout(() => routeMap.invalidateSize(), 200);
}

/* MAPA PRINCIPAL */

function initMap() {
  const node = $('#rutec-map');
  if (!node) return;

  if (map) {
    map.remove();
    map = null;
  }

  map = L.map(node, {zoomControl:true}).setView([-6.7714,-79.8409], 11);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
  }).addTo(map);

  markers = [];

  const located = places.filter(p =>
    Number.isFinite(Number(p.lat)) &&
    Number.isFinite(Number(p.lng)) &&
    p.lat !== null &&
    p.lng !== null
  );

  located.forEach(p => {
    const marker = L.marker([Number(p.lat),Number(p.lng)], {
      icon:L.divIcon({
        className:'rutec-marker-wrap',
        html:'<span class="rutec-marker"></span>',
        iconSize:[20,20],
        iconAnchor:[10,10]
      })
    }).addTo(map);

    marker.bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.district)} · ${esc(p.category)}`);
    markers.push(marker);
  });

  setTimeout(() => map?.invalidateSize(),100);
}

/* RENDERIZADO Y FICHAS */

function render() {
  $('#root').innerHTML = header() + content() + nav() + (selected ? modal(selected) : '');

  if (active === 'Mapa') initMap();
}

function modal(p) {
  return `<div class="overlay" data-action="close">
    <div class="detail-modal" onclick="event.stopPropagation()">
      <button class="close" data-action="close">×</button>
      <span class="category-tag">${esc(p.category)}</span>
      <h2>${esc(p.name)}</h2>
      <span class="status ${p.status==='VERIFICADO'?'ok':'pending'}">${p.status==='VERIFICADO'?'Verificado':'Pendiente de verificación'}</span>
      <p>${esc(p.description)}</p>
      <p><b>Dirección:</b> ${esc(p.address||'No disponible')}</p>
      <p><b>Precio:</b> ${esc(p.price||'No disponible públicamente')}</p>
      <p><b>Valoración:</b> ${p.rating?`${esc(p.rating)} estrellas`:'No disponible'} ${p.reviews?`· ${esc(p.reviews)} reseñas`:''}</p>
      ${p.observation?`<p class="notice">${esc(p.observation)}</p>`:''}
      <div class="card-actions">
        ${p.mapsUrl?`<a href="${esc(p.mapsUrl)}" target="_blank" rel="noreferrer">Abrir ficha de Google Maps ↗</a>`:''}
        <button data-action="fav" data-id="${esc(p.id)}">${favorites.has(p.id)?'♥ Guardado':'♡ Guardar favorito'}</button>
      </div>
    </div>
  </div>`;
}

/* GENERADOR DE RUTAS */

function generate() {
  district = $('#routeDistrict').value;

  const cats = [...document.querySelectorAll('.cat-check:checked')].map(x => x.value);
  const budget = document.querySelector('input[name="budget"]:checked')?.value || 'Moderado';

  const pool = verified().filter(p =>
    p.district.toLowerCase() === district.toLowerCase() &&
    (!cats.length || cats.includes(p.category))
  );

  if (!pool.length) {
    $('#routeResults').innerHTML = '<div class="notice">No hay lugares verificados disponibles en este distrito y combinación de categorías. No se añadieron destinos de otros distritos.</div>';
    return;
  }

  const scored = [...pool].sort((a, b) => numeric(b.rating) - numeric(a.rating));

  const affordable = p =>
    budget === 'Bajo' ? (p.priceMin == null || p.priceMin <= 25) :
    budget === 'Moderado' ? (p.priceMin == null || p.priceMin <= 60) :
    true;

  const byBudget = scored.filter(affordable);
  const base = byBudget.length ? byBudget : scored;

  const maxStops = Math.min(
    pool.length,
    Number($('#duration').value) === 4 ? 4 :
    Number($('#duration').value) === 8 ? 6 : 8
  );

  const build = (arr, offset, step) => {
    const out = [];

    for (let i = 0; i < arr.length && out.length < maxStops; i++) {
      const p = arr[(offset + i * step) % arr.length];
      if (!out.some(x => x.id === p.id)) out.push(p);
    }

    return out;
  };

  const discovery = [...base].sort((a, b) =>
    Number(Boolean(a.rating)) - Number(Boolean(b.rating)) ||
    a.name.localeCompare(b.name)
  );

  const variants = [
    build(base, 0, 1),
    build(discovery, Math.min(1, discovery.length - 1), 1),
    build(scored, Math.min(2, scored.length - 1), 2)
  ];

  const signatures = new Set();

  const unique = variants.filter(arr => {
    const sig = arr.map(x => x.id).sort().join('|');

    if (signatures.has(sig)) return false;

    signatures.add(sig);
    return true;
  });

  route = unique[0] || [];
  $('#routeResults').innerHTML = resultsHtml(unique);

  unique.forEach((arr, i) => {
    drawRouteMap(arr, i);
  });
}

/* INTERACCIONES */

document.addEventListener('click',e=>{
  const t = e.target.closest('[data-tool],[data-action],#generate');
  if (!t) return;

  if (t.dataset.tool) {
    active = t.dataset.tool;
    selected = null;
    render();
    return;
  }

  if (t.dataset.action === 'close') {
    selected = null;
    render();
    return;
  }

  if (t.dataset.action === 'detail') {
    selected = places.find(p => String(p.id) === String(t.dataset.id));
    render();
    return;
  }

  if (t.dataset.action === 'fav') {
    const id = t.dataset.id;

    favorites.has(id) ? favorites.delete(id) : favorites.add(id);

    localStorage.setItem('rutec-favs',JSON.stringify([...favorites]));

    if (selected) {
      selected = places.find(p => String(p.id) === String(id));
    }

    render();
    return;
  }

  if (t.dataset.action === 'add') {
    const p = places.find(x => String(x.id) === String(t.dataset.id));

    if (p) {
      if (route.length && route.some(x => x.district !== p.district)) route = [];

      district = p.district;

      if (!route.some(x => x.id === p.id)) route.push(p);
    }

    selected = null;
    active = 'Generar ruta';
    render();
    return;
  }

  if (t.id === 'generate') {
    generate();
    return;
  }

  if (t.dataset.action === 'save-route') {
    const idx = Number(t.dataset.index);
    const cards = document.querySelectorAll('.result-card');
    const target = cards[idx];

    if (target) {
      const ids = [...target.querySelectorAll('.stop strong')]
        .map(x => x.dataset.placeId);

      route = places.filter(p =>
        ids.includes(String(p.id)) && p.district === district
      );
    }

    active = 'Historial de rutas';
    render();
  }
});

document.addEventListener('change',e=>{
  if (e.target.id === 'mapDistrict') {
    district = e.target.value;
    render();
  }

  if (e.target.id === 'routeDistrict') {
    district = e.target.value;
    route = [];
  }
});

document.addEventListener('input',e=>{
  if (!['search','districtFilter','categoryFilter','statusFilter'].includes(e.target.id)) return;

  const q = ($('#search')?.value || '').toLowerCase();
  const d = $('#districtFilter')?.value || '';
  const c = $('#categoryFilter')?.value || '';
  const s = $('#statusFilter')?.value || '';

  const filtered = places.filter(p =>
    (!q || `${p.name} ${p.description}`.toLowerCase().includes(q)) &&
    (!d || p.district === d) &&
    (!c || p.category === c) &&
    (!s || p.status === s)
  );

  $('#placesGrid').innerHTML = filtered.map(card).join('') ||
    '<div class="empty">No hay resultados con esos filtros.</div>';
});

/* INICIO DE LA APLICACIÓN */

loadPlaces()
  .then(() => {
    render();
  })
  .catch((error) => {
    console.error("Error al cargar los lugares:", error);
    render();
  });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js')
    .catch(err => console.warn('Service worker no disponible:',err));
}
