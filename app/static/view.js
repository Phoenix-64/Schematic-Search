const $ = id => document.getElementById(id);
const id = new URLSearchParams(location.search).get('id');
const api = `/api/images/${id}`;
let meta, markers = [], x = 0, y = 0, z = 1, sel = null, mode = null, hit = -1, last = '';
const norm = s => s.replace(/[\s-]/g, '').toUpperCase();
const say = t => $('status').textContent = t;

function apply() {
  $('stage').style.transform = `translate(${x}px,${y}px) scale(${z})`;
  $('stage').style.setProperty('--z', z);
}
function fit() {
  const v = $('vp');
  z = Math.min(v.clientWidth / meta.w, v.clientHeight / meta.h);
  x = (v.clientWidth - meta.w * z) / 2;
  y = (v.clientHeight - meta.h * z) / 2;
  apply();
}
function zoomAt(px, py, f) {
  const nz = Math.min(4, Math.max(0.03, z * f));
  x = px - (px - x) * nz / z;
  y = py - (py - y) * nz / z;
  z = nz;
  apply();
}
function draw() {
  $('stage').querySelectorAll('.m').forEach(e => e.remove());
  for (const m of markers) {
    if (!$('all').checked && m.id !== sel) continue;
    const d = document.createElement('div');
    d.className = 'm' + (m.id === sel ? ' hit' : '');
    d.title = m.label;
    d.dataset.id = m.id;
    d.style.left = m.x * 100 + '%';
    d.style.top = m.y * 100 + '%';
    $('stage').append(d);
  }
  $('edit').hidden = !sel;
}
async function reload() {
  markers = await (await fetch(api + '/markers')).json();
  if (!markers.some(m => m.id === sel)) sel = null;
  draw();
}
async function send(url, method, body) {
  const r = await fetch(url, {method, headers: {'Content-Type': 'application/json'}, body: body && JSON.stringify(body)});
  say(r.ok ? 'Saved' : 'Not saved (error ' + r.status + ')');
  await reload();
}
function find() {
  const k = norm($('q').value);
  const found = markers.filter(m => m.label === k);
  hit = k === last ? hit + 1 : 0;
  last = k;
  if (!found.length) { sel = null; draw(); return say(k + ' not found. Use "Add here".'); }
  const m = found[hit % found.length];
  sel = m.id;
  z = Math.max(z, 0.8);
  x = $('vp').clientWidth / 2 - m.x * meta.w * z;
  y = $('vp').clientHeight / 2 - m.y * meta.h * z;
  apply();
  draw();
  say(`${k}: ${hit % found.length + 1} of ${found.length}`);
}
function click(e) {
  const r = $('img').getBoundingClientRect();
  const pos = {x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height};
  if (mode) {
    if (pos.x < 0 || pos.x > 1 || pos.y < 0 || pos.y > 1) return;
    const m = mode;
    mode = null;
    if (m.id) send(`${api}/markers/${m.id}`, 'PUT', {label: m.label, ...pos});
    else send(api + '/markers', 'POST', {label: m.label, ...pos});
    return;
  }
  const t = document.elementFromPoint(e.clientX, e.clientY);
  sel = t.dataset.id || null;
  draw();
  if (sel) say(markers.find(m => m.id === sel).label);
}

const pts = new Map();
let moved = 0;
const vp = $('vp');
vp.onpointerdown = e => {
  vp.setPointerCapture(e.pointerId);
  if (!pts.size) moved = 0;
  pts.set(e.pointerId, e);
};
vp.onpointermove = e => {
  const old = pts.get(e.pointerId);
  if (!old) return;
  const other = [...pts.values()].find(p => p.pointerId !== e.pointerId);
  pts.set(e.pointerId, e);
  const dx = e.clientX - old.clientX, dy = e.clientY - old.clientY;
  moved += Math.abs(dx) + Math.abs(dy);
  if (other) {
    const r = vp.getBoundingClientRect();
    const d = p => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY) || 1;
    zoomAt((e.clientX + other.clientX) / 2 - r.left, (e.clientY + other.clientY) / 2 - r.top, d(e) / d(old));
    moved = 99;
  } else { x += dx; y += dy; apply(); }
};
vp.onpointerup = e => { pts.delete(e.pointerId); if (!pts.size && moved < 6) click(e); };
vp.onpointercancel = e => pts.delete(e.pointerId);
vp.addEventListener('wheel', e => {
  e.preventDefault();
  const r = vp.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)));
}, {passive: false});

$('find').onclick = find;
$('q').onkeydown = e => { if (e.key === 'Enter') find(); };
$('fit').onclick = fit;
$('all').onchange = draw;
$('add').onclick = () => {
  const label = norm($('q').value);
  if (!label) return say('Type the label first.');
  mode = {label};
  say('Click where ' + label + ' is. Esc cancels.');
};
$('move').onclick = () => { mode = {...markers.find(m => m.id === sel)}; say('Click the new spot. Esc cancels.'); };
$('ren').onclick = () => {
  const m = markers.find(m => m.id === sel);
  const label = prompt('Label', m.label);
  if (label) send(`${api}/markers/${m.id}`, 'PUT', {...m, label});
};
$('del').onclick = () => { if (confirm('Delete this marker?')) send(`${api}/markers/${sel}`, 'DELETE'); };
$('import').onchange = async e => {
  try { await send(api + '/import', 'POST', JSON.parse(await e.target.files[0].text())); }
  catch { say('That file is not valid JSON.'); }
  e.target.value = '';
};
document.onkeydown = e => { if (e.key === 'Escape') { mode = null; say(''); } };

(async () => {
  meta = (await (await fetch('/api/images')).json()).find(m => m.id === id);
  if (!meta) return say('Schematic not found.');
  $('name').textContent = document.title = meta.name;
  $('export').href = api + '/export';
  $('img').width = meta.w;
  $('img').height = meta.h;
  $('img').src = '/img/' + id;
  fit();
  reload();
})();
