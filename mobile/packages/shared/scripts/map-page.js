(function () {
  // belgi: [fon, emoji, o'lcham, "tomchi" shakli, hoshiya]
  var KINDS = { home: ['#07543f', '🏠', 38, 1], order: ['#e5484d', '📦', 36, 1], orderNew: ['#d92d20', '📦', 42, 1], place: ['#475569', '📍', 34, 1],
    courier: ['#ffc928', '🛵', 42], free: ['#e6f6ec', '🛵', 40, 0, '#0a9b50'], busy: ['#ffc928', '🛵', 40], offline: ['#eef1ee', '🛵', 34, 0, '#9aa79f'], me: ['#1a73e8', '', 40, 0, '#fff'] };
  var map = L.map('m', { zoomControl: false }).setView([41.2565, 71.5458], 14);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  var marks = {}, sig = {}, lines = [], lineSig = '', fitted = null, followSig = '', pickable = false;
  function post(m) { var t = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(t); else parent.postMessage({ keMap: t }, '*'); }
  function icon(m) {
    var k = KINDS[m.kind] || KINDS.place, size = k[2], box = document.createElement('div'), e = document.createElement('div');
    box.style.position = 'relative';
    e.className = 'pin' + (k[3] ? ' drop' : '') + (m.selected ? ' sel' : '');
    e.style.width = e.style.height = size + 'px'; e.style.background = k[0]; e.style.fontSize = Math.round(size * .46) + 'px';
    if (k[4]) e.style.borderColor = k[4];
    if (m.dim) { e.style.opacity = '.65'; e.style.borderStyle = 'dashed'; }
    if (m.kind === 'me' && m.heading != null) { e.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="#fff"><path d="M12 2l7 19-7-4-7 4z"/></svg>'; e.style.transform = 'rotate(' + Number(m.heading) + 'deg)'; }
    else if (m.kind === 'me') e.innerHTML = '<i style="width:11px;height:11px;border-radius:50%;background:#fff"></i>';
    else { var s = document.createElement('span'); s.textContent = k[1]; e.appendChild(s); }
    box.appendChild(e);
    if (m.label) { var l = document.createElement('div'); l.className = 'lab'; l.textContent = m.label; box.appendChild(l); } // textContent: ism HTML sifatida bajarilmaydi
    return L.divIcon({ className: '', html: box, iconSize: [size, size], iconAnchor: [size / 2, k[3] ? size : size / 2] });
  }
  function clearLines() { lines.forEach(function (l) { map.removeLayer(l); }); lines = []; }
  window.KE = { set: function (s) {
    pickable = !!s.pickable;
    var seen = {};
    (s.markers || []).forEach(function (m) {
      seen[m.id] = 1;
      var sg = [m.kind, m.label, m.heading, m.dim, m.selected].join('|');
      if (!marks[m.id]) marks[m.id] = L.marker([m.lat, m.lng], { icon: icon(m), title: m.label || '', zIndexOffset: m.kind === 'me' ? 1000 : 0 }).addTo(map).on('click', function () { post({ type: 'marker', id: m.id }); });
      else { marks[m.id].setLatLng([m.lat, m.lng]); if (sig[m.id] !== sg) marks[m.id].setIcon(icon(m)); }
      sig[m.id] = sg;
    });
    Object.keys(marks).forEach(function (id) { if (!seen[id]) { map.removeLayer(marks[id]); delete marks[id]; delete sig[id]; } });
    var ls = JSON.stringify([s.route, s.dashed]);
    if (ls !== lineSig) {
      lineSig = ls; clearLines();
      if (s.route && s.route.length > 1) lines = [L.polyline(s.route, { color: '#fff', weight: 10, opacity: .9 }).addTo(map), L.polyline(s.route, { color: '#1a73e8', weight: 6, dashArray: s.dashed ? '8 10' : null }).addTo(map)];
    }
    if (s.fitKey !== fitted && s.fit && s.fit.length) {
      fitted = s.fitKey;
      if (s.fit.length === 1) map.setView(s.fit[0], 16, { animate: false }); else map.fitBounds(s.fit, { padding: [48, 48], maxZoom: 17, animate: false });
    }
    if (s.follow) { var fs = s.follow.join(); if (fs !== followSig) { followSig = fs; map.setView(s.follow, Math.max(map.getZoom(), 16), { animate: false }); } } else followSig = '';
  } };
  map.on('click', function (e) { if (pickable) post({ type: 'pick', lat: e.latlng.lat, lng: e.latlng.lng }); });
  map.on('dragstart', function () { post({ type: 'drag' }); });
  window.addEventListener('message', function (e) { if (e.source === parent && e.data && e.data.keSet) window.KE.set(e.data.keSet); });
  window.addEventListener('resize', function () { map.invalidateSize(); });
  post({ type: 'ready' });
})();
