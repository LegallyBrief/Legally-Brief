/* Shared helpers and the two reader pages. */
const LB = {
  parseDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); },
  /* Monday of the week containing the given date. */
  monday(iso) { const d = LB.parseDate(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; },
  longDate(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); },
  weekLabel(iso) { return 'Week of ' + LB.monday(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }); },
  size(bytes) { return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; },
  sort(posts) { return posts.slice().sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug)); },
  el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    n.append(...kids);
    return n;
  },
  clean(html) {
    return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button'], FORBID_ATTR: ['style', 'class', 'id'] });
  },
  async json(path) {
    const r = await fetch(path, { cache: 'no-cache' });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return r.json();
  }
};

async function showHome() {
  const root = document.getElementById('list');
  try {
    const posts = LB.sort(await LB.json('posts/index.json'));
    root.textContent = '';
    if (!posts.length) { root.append(LB.el('p', { class: 'note' }, 'The first brief is on its way.')); return; }
    let year, ul;
    for (const p of posts) {
      const y = LB.monday(p.date).getFullYear();
      if (y !== year) {
        year = y;
        ul = LB.el('ul', { class: 'weeks' });
        root.append(LB.el('h2', { class: 'year' }, String(y)), ul);
      }
      const a = LB.el('a', { class: 'week', href: 'post.html?p=' + encodeURIComponent(p.slug) },
        LB.el('span', { class: 'date' }, LB.weekLabel(p.date)),
        LB.el('span', { class: 'title' }, p.title));
      if (p.summary) a.append(LB.el('span', { class: 'summary' }, p.summary));
      ul.append(LB.el('li', {}, a));
    }
  } catch (e) {
    root.textContent = '';
    root.append(LB.el('p', { class: 'note' }, 'The list of briefs could not be loaded. Please refresh the page.'));
  }
}

async function showPost() {
  const root = document.getElementById('post');
  const slug = new URLSearchParams(location.search).get('p') || '';
  try {
    if (!/^[a-z0-9-]+$/.test(slug)) throw Object.assign(new Error(), { status: 404 });
    const p = await LB.json('posts/' + slug + '.json');
    document.title = p.title + ' | Legally Brief';
    const body = LB.el('div', { class: 'prose' });
    body.innerHTML = LB.clean(p.html);
    root.textContent = '';
    root.append(LB.el('header', {}, LB.el('h1', {}, p.title),
      LB.el('p', { class: 'date' }, LB.weekLabel(p.date) + ' · Published ' + LB.longDate(LB.parseDate(p.date)))), body);
    if (p.doc) {
      root.append(LB.el('div', { class: 'download' },
        LB.el('a', { class: 'button', href: p.doc.path, download: p.doc.name }, 'Download the document'),
        LB.el('small', {}, p.doc.name + ' (' + LB.size(p.doc.size) + ')')));
    }
    if (window.LBComments) LBComments.mount(root, slug);
  } catch (e) {
    root.textContent = '';
    root.append(LB.el('p', { class: 'note' }, e.status === 404
      ? 'This brief does not exist. It may have been removed, or it was published a moment ago and is still going live.'
      : 'This brief could not be loaded. Please refresh the page.'));
  }
}

if (document.getElementById('list')) showHome();
if (document.getElementById('post')) showPost();
