/**
 * app.js — Geolocalización + Leaflet + LocationIQ
 */

// ── Token de LocationIQ ───────────────────────────────
const LIQ_KEY = 'pk.ae7b7f172109bfda17cbed120ebe1f8d';
const LIQ_TILES        = `https://tiles.locationiq.com/v3/dark/r/{z}/{x}/{y}.png?key=${LIQ_KEY}`;
const LIQ_REVERSE      = `https://us1.locationiq.com/v1/reverse`;
const LIQ_AUTOCOMPLETE = `https://api.locationiq.com/v1/autocomplete`;

const API = 'http://localhost:3000/api';

let map, userMarker, userCircle;
let currentLat = null, currentLng = null;
let reportesMarkers = [];
let watchId = null;

// ── INICIALIZAR MAPA ──────────────────────────────────
function initMap(lat, lng) {
  if (map) { map.remove(); map = null; }

  map = L.map('map', { center: [lat, lng], zoom: 15, zoomControl: false });

  L.tileLayer(LIQ_TILES, {
    attribution: '&copy; <a href="https://locationiq.com" target="_blank">LocationIQ</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);

  L.control.zoom({ position: 'topleft' }).addTo(map);
  dibujarUsuario(lat, lng);
}

// ── MARCADOR USUARIO ──────────────────────────────────
function dibujarUsuario(lat, lng) {
  const iconUser = L.divIcon({
    className: '',
    html: `<div style="width:22px;height:22px;background:linear-gradient(135deg,#00b4d8,#00f5d4);border-radius:50%;border:3px solid white;box-shadow:0 0 20px rgba(0,180,216,0.8)"></div>`,
    iconSize: [22, 22], iconAnchor: [11, 11],
  });
  if (userMarker) { userMarker.setLatLng([lat, lng]); }
  else { userMarker = L.marker([lat, lng], { icon: iconUser }).addTo(map).bindPopup('📍 Tú estás aquí'); }
  if (userCircle) { userCircle.setLatLng([lat, lng]); }
  else { userCircle = L.circle([lat, lng], { radius: 80, color: '#00b4d8', fillColor: '#00b4d8', fillOpacity: 0.08, weight: 1 }).addTo(map); }
}

// ── OBTENER UBICACIÓN ─────────────────────────────────
function obtenerUbicacion() {
  const btn = document.getElementById('btn-ubicacion');
  btn.innerHTML = '<span class="loader"></span> Localizando...';
  btn.disabled = true;

  if (!navigator.geolocation) {
    showToast('❌ Tu navegador no soporta geolocalización');
    resetBtn(btn); return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      currentLat = pos.coords.latitude;
      currentLng = pos.coords.longitude;

      document.getElementById('coord-lat').textContent = currentLat.toFixed(6);
      document.getElementById('coord-lng').textContent = currentLng.toFixed(6);
      document.getElementById('coord-acc').textContent = `±${Math.round(pos.coords.accuracy)}m`;
      document.getElementById('coords-card').style.display = 'block';
      document.getElementById('status-dot').classList.add('active');
      document.getElementById('status-text').textContent = 'Conectado';

      initMap(currentLat, currentLng);
      await reverseGeocode(currentLat, currentLng);


      try {
        const r = await fetch(`${API}/reportes`);
        const d = await r.json();
        mostrarReportesEnMapa(d.reportes || []);
      } catch (e) {}

      iniciarSeguimiento();
      resetBtn(btn);
      showToast('✅ Ubicación obtenida correctamente');
    },
    (err) => { showToast('❌ ' + err.message); resetBtn(btn); },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

// ── REVERSE GEOCODING ─────────────────────────────────
async function reverseGeocode(lat, lng) {
  try {
    const res = await fetch(`${LIQ_REVERSE}?key=${LIQ_KEY}&lat=${lat}&lon=${lng}&format=json`);
    const data = await res.json();
    if (data.display_name) {
      document.getElementById('coord-address').textContent = data.display_name;
      document.getElementById('coord-address-row').style.display = 'block';
    }
  } catch (e) { console.warn('Reverse geocode:', e.message); }
}


let searchTimeout = null;

async function buscarDireccion() {
  const q = document.getElementById('search-input').value.trim();
  const lista = document.getElementById('search-results');
  if (q.length < 3) { lista.style.display = 'none'; return; }

  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(async () => {
    lista.innerHTML = '<div style="color:var(--text-muted);font-size:0.8rem;padding:8px 14px">Buscando...</div>';
    lista.style.display = 'block';
    try {
      const res = await fetch(`${LIQ_AUTOCOMPLETE}?key=${LIQ_KEY}&q=${encodeURIComponent(q)}&limit=5&format=json`);
      const data = await res.json();
      lista.innerHTML = '';
      if (!Array.isArray(data) || !data.length) {
        lista.innerHTML = '<div style="color:var(--text-muted);font-size:0.8rem;padding:8px 14px">Sin resultados</div>';
        return;
      }
      data.forEach(item => {
        const div = document.createElement('div');
        div.className = 'search-result-item';
        div.textContent = item.display_place || item.display_name;
        div.addEventListener('click', () => {
          map.flyTo([parseFloat(item.lat), parseFloat(item.lon)], 16, { duration: 1.2 });
          L.popup().setLatLng([parseFloat(item.lat), parseFloat(item.lon)])
            .setContent(`<b>📍 ${item.display_place || item.display_name}</b>`).openOn(map);
          lista.style.display = 'none';
          document.getElementById('search-input').value = '';
        });
        lista.appendChild(div);
      });
    } catch (e) {
      lista.innerHTML = '<div style="color:var(--danger);font-size:0.8rem;padding:8px 14px">Error al buscar</div>';
    }
  }, 350);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box')) {
    const l = document.getElementById('search-results');
    if (l) l.style.display = 'none';
  }
});

// ── SEGUIMIENTO CONTINUO ──────────────────────────────
function iniciarSeguimiento() {
  if (watchId) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      currentLat = pos.coords.latitude;
      currentLng = pos.coords.longitude;
      document.getElementById('coord-lat').textContent = currentLat.toFixed(6);
      document.getElementById('coord-lng').textContent = currentLng.toFixed(6);
      dibujarUsuario(currentLat, currentLng);
    },
    null, { enableHighAccuracy: true, maximumAge: 5000 }
  );
}

// ── REPORTES EN MAPA ──────────────────────────────────
function mostrarReportesEnMapa(reportes) {
  reportesMarkers.forEach(m => map.removeLayer(m));
  reportesMarkers = [];
  reportes.forEach(r => {
    const icon = L.divIcon({ className: '', html: `<div style="font-size:1.3rem">${r.icono || '⚠️'}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
    const m = L.marker([r.lat, r.lng], { icon }).addTo(map)
      .bindPopup(`<b>${r.tipo.toUpperCase()}</b><br>${r.descripcion || ''}<br><small>${new Date(r.timestamp).toLocaleTimeString()}</small>`);
    reportesMarkers.push(m);
  });
}

// ── CENTRAR / COMPARTIR ───────────────────────────────
function centrarMapa() {
  if (!map || !currentLat) { showToast('⚠️ Primero obtén tu ubicación'); return; }
  map.flyTo([currentLat, currentLng], 16, { duration: 1.2 });
  showToast('📍 Centrado en tu ubicación');
}
function compartirUbicacion() {
  if (!currentLat) { showToast('⚠️ Primero obtén tu ubicación'); return; }
  const link = `https://maps.google.com/?q=${currentLat},${currentLng}`;
  if (navigator.share) { navigator.share({ title: 'Mi ubicación', url: link }); }
  else { navigator.clipboard.writeText(link).then(() => showToast('📋 Link copiado')); }
}

// ── REPORTE COMUNITARIO ───────────────────────────────
async function enviarReporte() {
  if (!currentLat) { showToast('⚠️ Primero obtén tu ubicación'); return; }
  const tipo = document.getElementById('reporte-tipo').value;
  const desc = document.getElementById('reporte-desc').value;
  if (!tipo) { showToast('⚠️ Selecciona un tipo'); return; }

  const iconos = { trafico:'🚦', accidente:'⚠️', policia:'🚔', obra:'🚧', peligro:'❗' };
  const icono = iconos[tipo] || '📍';

  const icon = L.divIcon({ className:'', html:`<div style="font-size:1.4rem">${icono}</div>`, iconSize:[28,28], iconAnchor:[14,14] });
  reportesMarkers.push(L.marker([currentLat, currentLng], { icon }).addTo(map).bindPopup(`<b>${tipo.toUpperCase()}</b><br>${desc}`));

  const tag = document.createElement('span');
  tag.className = 'reporte-tag';
  tag.textContent = `${icono} ${tipo}`;
  document.getElementById('reportes-tags').appendChild(tag);

  try {
    await fetch(`${API}/reportes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: currentLat, lng: currentLng, tipo, descripcion: desc }),
    });
  } catch (e) {}

  document.getElementById('reporte-desc').value = '';
  showToast(`${icono} Reporte "${tipo}" enviado`);
}

// ── HAVERSINE ─────────────────────────────────────────
function calcDistancia(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// ── HELPERS ───────────────────────────────────────────
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2800);
}
function resetBtn(btn) {
  btn.innerHTML = '📍 Obtener Ubicación';
  btn.disabled = false;
}