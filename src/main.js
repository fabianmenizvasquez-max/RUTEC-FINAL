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
    id: p.id, name: p.nombre, category: c.nombre || 'Otros servicios', district: d.nombre || '', province: d.provincia || '',
    address: p.direccion || '', description: p.descripcion || '', price: p.precio_minimo != null || p.precio_maximo != null ? `S/ ${p.precio_minimo ?? '?'} – ${p.precio_maximo ?? '?'}` : 'No disponible públicamente',
    priceMin: p.precio_minimo, priceMax: p.precio_maximo, rating: p.valoracion, reviews: p.numero_resenas,
    mapsUrl: p.maps_url || p.fuente_url || '', googleMapsCid: p.google_maps_cid || '', status: p.estado_verificacion === 'verificado' ? 'VERIFICADO' : 'PENDIENTE DE VERIFICACIÓN',
    observation: p.observacion || '', lat: p.latitud, lng: p.longitud, imageUrl: p.imagen_url || ''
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
    const remote = (pRes.data || []).map(p => normalizeDbPlace(p,dMap,cMap)).filter(p => p.name && p.district);
    if (remote.length) places = remote;
  } catch (e) {
    console.warn('RUTEC continúa con el directorio local. Supabase no respondió:', e.message);
  }
}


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

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-tool],[data-action],#generate'); if(!t)return;
  if(t.dataset.tool){active=t.dataset.tool;selected=null;render();return;}
  if(t.dataset.action==='close'){selected=null;render();return;}
  if(t.dataset.action==='detail'){selected=places.find(p=>String(p.id)===String(t.dataset.id));render();return;}
  if(t.dataset.action==='fav'){const id=t.dataset.id;favorites.has(id)?favorites.delete(id):favorites.add(id);localStorage.setItem('rutec-favs',JSON.stringify([...favorites]));if(selected){selected=places.find(p=>String(p.id)===String(id));}render();return;}
  if(t.dataset.action==='add'){const p=places.find(x=>String(x.id)===String(t.dataset.id));if(p){if(route.length&&route.some(x=>x.district!==p.district))route=[];district=p.district;if(!route.some(x=>x.id===p.id))route.push(p);}selected=null;active='Generar ruta';render();return;}
  if(t.id==='generate'){generate();return;}
  if(t.dataset.action==='save-route'){const idx=Number(t.dataset.index);const cards=document.querySelectorAll('.result-card');const target=cards[idx];if(target){const ids=[...target.querySelectorAll('.stop strong')].map(x=>x.dataset.placeId);route=places.filter(p=>ids.includes(String(p.id)) && p.district===district);}active='Historial de rutas';render();}
});
document.addEventListener('change',e=>{if(e.target.id==='mapDistrict'){district=e.target.value;render();}if(e.target.id==='routeDistrict'){district=e.target.value;route=[];}});
document.addEventListener('input',e=>{if(!['search','districtFilter','categoryFilter','statusFilter'].includes(e.target.id))return;const q=($('#search')?.value||'').toLowerCase();const d=$('#districtFilter')?.value||'';const c=$('#categoryFilter')?.value||'';const s=$('#statusFilter')?.value||'';const filtered=places.filter(p=>(!q||`${p.name} ${p.description}`.toLowerCase().includes(q))&&(!d||p.district===d)&&(!c||p.category===c)&&(!s||p.status===s));$('#placesGrid').innerHTML=filtered.map(card).join('')||'<div class="empty">No hay resultados con esos filtros.</div>';});
loadPlaces()
  .then(() => {
    render();
  })
  .catch((error) => {
    console.error("Error al cargar los lugares:", error);
    render();
  });
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker no disponible:',err));
