const $ = id => document.getElementById(id);
const el = (tag, props) => Object.assign(document.createElement(tag), props);

async function refresh() {
  const list = await (await fetch('/api/images')).json();
  $('grid').replaceChildren(...list.map(card));
  if (!list.length) $('grid').textContent = 'No schematics yet. Upload an image or PDF to start.';
}

function card(m) {
  const fig = el('figure'), link = el('a', {href: '/view?id=' + m.id});
  link.append(el('img', {src: '/thumb/' + m.id, alt: m.name, loading: 'lazy'}));
  const ren = el('button', {textContent: 'Rename', onclick: async () => {
    const name = prompt('New name', m.name);
    if (!name) return;
    await fetch('/api/images/' + m.id, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name})});
    refresh();
  }});
  const del = el('button', {textContent: 'Delete', onclick: async () => {
    if (!confirm(`Delete "${m.name}" and all its markers?`)) return;
    await fetch('/api/images/' + m.id, {method: 'DELETE'});
    refresh();
  }});
  const cap = el('figcaption');
  cap.append(el('span', {textContent: m.name}), ren, del);
  fig.append(link, cap);
  return fig;
}

$('file').onchange = async e => {
  const failed = [];
  for (const f of e.target.files) {
    $('status').textContent = `Uploading ${f.name}…`;
    const body = new FormData();
    body.append('file', f);
    const r = await fetch('/api/images', {method: 'POST', body});
    if (!r.ok) failed.push(f.name);
    await refresh();
  }
  $('status').textContent = failed.length ? 'Could not upload: ' + failed.join(', ') : '';
  e.target.value = '';
};
refresh();
