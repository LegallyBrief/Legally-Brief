/* Creator desk. Publishing writes to your GitHub repository, and GitHub
   refuses every write that does not carry a valid access key. */
(() => {
  const $ = id => document.getElementById(id);
  const MAX_DOC = 25 * 1048576;
  let repo, token, branch, posts = [], editing = null, docFile = null, keepDoc = null, savedRange = null, busy = false, dirty = false;

  /* ---------- GitHub ---------- */
  async function api(path, options = {}) {
    const r = await fetch('https://api.github.com/repos/' + repo + path, {
      cache: 'no-store', ...options,
      headers: { Authorization: 'Bearer ' + token, Accept: options.accept || 'application/vnd.github+json' }
    });
    if (!r.ok) {
      const messages = {
        401: 'GitHub did not accept the access key. It may be mistyped or expired.',
        403: 'This access key is not allowed to do that. Check it has "Contents: Read and write" for this repository.',
        404: 'Repository or file not found. Check the repository name and that the key covers it.'
      };
      throw Object.assign(new Error(messages[r.status] || 'GitHub returned an error (' + r.status + '). Try again in a minute.'), { status: r.status });
    }
    return options.accept ? r.text() : r.json();
  }
  const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });

  async function readFile(path, ref) {
    return JSON.parse(await api('/contents/' + path + '?ref=' + encodeURIComponent(ref), { accept: 'application/vnd.github.raw+json' }));
  }
  const head = async () => (await api('/git/ref/heads/' + branch)).object.sha;

  /* Apply a set of file changes as one commit, so a post is never half published.
     build(sha) returns [{path, text | base64 | remove}] based on that commit. */
  async function commit(message, build) {
    for (let attempt = 0; ; attempt++) {
      const parent = await head();
      const base = (await api('/git/commits/' + parent)).tree.sha;
      const tree = [];
      for (const f of await build(parent)) {
        const entry = { path: f.path, mode: '100644', type: 'blob' };
        if (f.remove) entry.sha = null;
        else if (f.base64 !== undefined) entry.sha = (await send('/git/blobs', 'POST', { content: f.base64, encoding: 'base64' })).sha;
        else entry.content = f.text;
        tree.push(entry);
      }
      const t = await send('/git/trees', 'POST', { base_tree: base, tree });
      const c = await send('/git/commits', 'POST', { message, tree: t.sha, parents: [parent] });
      try { await send('/git/refs/heads/' + branch, 'PATCH', { sha: c.sha }); return; }
      catch (e) { if (e.status !== 422 || attempt > 1) throw e; }
    }
  }
  async function mediaFiles(slug, ref) {
    try { return (await api('/contents/media/' + slug + '?ref=' + ref)).map(f => f.path); }
    catch (e) { if (e.status === 404) return []; throw e; }
  }

  /* ---------- Sign in ---------- */
  function store(kind) { try { return window[kind]; } catch { return null; } }
  function guessRepo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    if (!m) return '';
    const first = location.pathname.split('/')[1];
    return m[1] + '/' + (first && !first.endsWith('.html') ? first : location.hostname);
  }
  async function signIn(remember) {
    $('signin-status').textContent = 'Signing in…';
    try {
      const info = await api('');
      if (info.permissions && !info.permissions.push) throw new Error('This key can read the repository but cannot publish to it.');
      branch = info.default_branch;
      posts = await readFile('posts/index.json', await head());
      if (remember !== undefined) {
        const s = store(remember ? 'localStorage' : 'sessionStorage');
        try { s.setItem('lb-auth', JSON.stringify({ repo, token })); } catch {}
      }
      $('signin').hidden = true; $('desk').hidden = false; $('signin-status').textContent = '';
      $('token').value = '';
      reset(); renderManage(); loadComments();
    } catch (e) { $('signin-status').textContent = e.message; }
  }
  $('signin-form').addEventListener('submit', e => {
    e.preventDefault();
    repo = $('repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/+$/, '');
    token = $('token').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $('signin-status').textContent = 'Write the repository as username/repository-name.'; return; }
    signIn($('remember').checked);
  });
  $('signout').addEventListener('click', () => {
    ['localStorage', 'sessionStorage'].forEach(k => { try { store(k).removeItem('lb-auth'); } catch {} });
    dirty = false; location.reload();
  });

  /* ---------- Editor ---------- */
  const editor = $('editor');
  function status(text, isError) { $('status').textContent = text; $('status').className = isError ? 'error' : ''; }
  function today() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function weekHint() { $('week-hint').textContent = $('date').value ? 'Listed on the home page under "' + LB.weekLabel($('date').value) + '".' : ''; }
  function docUI() {
    $('doc-current').textContent = docFile ? 'Selected: ' + docFile.name : keepDoc ? 'Attached now: ' + keepDoc.name : '';
    $('import').hidden = !(docFile && /\.docx$/i.test(docFile.name));
    $('remove-doc').hidden = !(docFile || keepDoc);
  }
  function reset() {
    editing = null; docFile = null; keepDoc = null; savedRange = null; dirty = false;
    $('post-form').reset(); editor.innerHTML = '<p><br></p>';
    $('date').value = today(); $('form-title').textContent = 'New brief'; $('publish').textContent = 'Publish';
    weekHint(); docUI(); status('');
  }
  const okToDiscard = button => {
    /* Two clicks to throw away unpublished changes. */
    if (!dirty || button.dataset.armed) return true;
    button.dataset.armed = '1';
    const label = button.textContent; button.textContent = 'Discard changes?';
    setTimeout(() => { delete button.dataset.armed; button.textContent = label; }, 4000);
    return false;
  };
  $('new').addEventListener('click', e => { if (!busy && okToDiscard(e.currentTarget)) { delete e.currentTarget.dataset.armed; e.currentTarget.textContent = 'New brief'; reset(); } });
  $('date').addEventListener('input', weekHint);
  $('post-form').addEventListener('input', () => { dirty = true; });
  window.addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

  $('doc').addEventListener('change', () => {
    const f = $('doc').files[0];
    if (f && f.size > MAX_DOC) { $('doc').value = ''; status('That document is over 25 MB. Choose a smaller file.', true); return; }
    docFile = f || null; if (f) dirty = true; status(''); docUI();
  });
  $('remove-doc').addEventListener('click', () => { docFile = null; keepDoc = null; $('doc').value = ''; dirty = true; docUI(); });
  $('import').addEventListener('click', async e => {
    if (editor.textContent.trim() && !e.currentTarget.dataset.armed) {
      const b = e.currentTarget; b.dataset.armed = '1'; b.textContent = 'Click again to replace the current text';
      setTimeout(() => { delete b.dataset.armed; b.textContent = 'Use this Word file as the blog text'; }, 4000);
      return;
    }
    delete e.currentTarget.dataset.armed; e.currentTarget.textContent = 'Use this Word file as the blog text';
    try {
      status('Reading the Word file…');
      const result = await mammoth.convertToHtml({ arrayBuffer: await docFile.arrayBuffer() });
      editor.innerHTML = LB.clean(result.value); dirty = true;
      const first = editor.firstElementChild, t = $('title').value.trim().toLowerCase();
      if (t && first && first.textContent.trim().toLowerCase() === t) first.remove();
      status('Text imported. Check the headings and pictures before publishing.');
    } catch { status('That Word file could not be read. You can paste the text in instead.', true); }
  });

  document.querySelector('.toolbar').addEventListener('mousedown', e => e.preventDefault());
  function remember() {
    const s = getSelection();
    if (s.rangeCount && editor.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
  }
  document.addEventListener('selectionchange', remember);
  function restore() {
    editor.focus();
    if (savedRange && editor.contains(savedRange.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
  }
  function run(cmd, value) { restore(); document.execCommand(cmd, false, value); dirty = true; }
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => run(b.dataset.cmd)));
  document.querySelectorAll('[data-block]').forEach(b => b.addEventListener('click', () => run('formatBlock', '<' + b.dataset.block + '>')));
  $('link').addEventListener('click', () => { $('link-row').hidden = !$('link-row').hidden; if (!$('link-row').hidden) $('link-url').focus(); });
  $('link-apply').addEventListener('click', () => {
    const url = $('link-url').value.trim();
    if (!/^https?:\/\//i.test(url)) { status('Links need to start with https://', true); return; }
    restore();
    if (getSelection().isCollapsed) run('insertHTML', LB.el('a', { href: url }, url).outerHTML);
    else run('createLink', url);
    $('link-url').value = ''; $('link-row').hidden = true; status('');
  });
  $('link-url').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('link-apply').click(); } });

  const dataURL = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  /* Large photos are scaled down so pages load quickly. */
  async function prepareImage(file) {
    if (file.type === 'image/gif') return dataURL(file);
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1048576) return dataURL(file);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.86);
  }
  async function insertImages(files) {
    for (const f of files) {
      if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { status('Use a PNG, JPG, GIF or WebP picture.', true); continue; }
      try {
        const img = LB.el('img', { src: await prepareImage(f), alt: f.name.replace(/\.\w+$/, '') });
        run('insertHTML', img.outerHTML + '<p><br></p>');
        status('');
      } catch { status('That picture could not be read.', true); }
    }
  }
  $('image').addEventListener('click', () => $('image-file').click());
  $('image-file').addEventListener('change', async e => { await insertImages([...e.target.files]); e.target.value = ''; });
  editor.addEventListener('paste', e => {
    e.preventDefault();
    const d = e.clipboardData, html = d.getData('text/html');
    const images = [...d.files].filter(f => f.type.startsWith('image/'));
    if (html) {
      const box = document.createElement('div'); box.innerHTML = LB.clean(html);
      /* Pictures linked from elsewhere would break later, so only embedded ones stay. */
      box.querySelectorAll('img').forEach(i => { if (!/^(data:image\/(png|jpeg|gif|webp);|media\/)/.test(i.getAttribute('src') || '')) { i.remove(); status('Some pasted pictures were left out. Add them with "Add image".', true); } });
      box.querySelectorAll('font').forEach(f => f.replaceWith(...f.childNodes));
      document.execCommand('insertHTML', false, box.innerHTML);
    } else if (images.length) insertImages(images);
    else document.execCommand('insertText', false, d.getData('text/plain'));
    dirty = true;
  });
  editor.addEventListener('drop', e => { e.preventDefault(); insertImages([...e.dataTransfer.files]); });

  /* ---------- Publish, edit, delete ---------- */
  const slugify = (date, title) => date + '-' + (title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'brief');
  const stamp = () => Date.now().toString(36);
  const safeName = n => n.replace(/[^\w.\- ()]+/g, '-').replace(/^\.+/, '') || 'document';
  function lock(on) { busy = on; document.querySelectorAll('#desk button').forEach(b => b.disabled = on); editor.contentEditable = String(!on); }

  $('post-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const title = $('title').value.trim(), date = $('date').value, summary = $('summary').value.trim();
    const box = document.createElement('div'); box.innerHTML = LB.clean(editor.innerHTML);
    if (!title) { status('Add a title.', true); return; }
    if (!box.textContent.trim() && !box.querySelector('img')) { status('Write or import the blog text before publishing.', true); return; }
    lock(true); status('Publishing… keep this page open.');
    try {
      const wasEditing = editing;
      let slug = editing;
      const chosen = docFile, kept = keepDoc;
      let result;
      await commit((wasEditing ? 'Update: ' : 'Publish: ') + title, async ref => {
        const index = await readFile('posts/index.json', ref);
        if (!wasEditing) {
          const base = slugify(date, title); slug = base;
          for (let n = 2; index.some(p => p.slug === slug); n++) slug = base + '-' + n;
        }
        const old = await mediaFiles(slug, ref);
        const copy = box.cloneNode(true), files = [], used = new Set();
        let n = 0; const s = stamp();
        for (const img of copy.querySelectorAll('img')) {
          const src = img.getAttribute('src') || '';
          const m = src.match(/^data:image\/(png|jpeg|gif|webp);base64,(.+)$/);
          if (m) {
            const path = `media/${slug}/image-${s}-${++n}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
            files.push({ path, base64: m[2] }); img.setAttribute('src', path); used.add(path);
          } else if (old.includes(src)) used.add(src);
          else img.remove();
        }
        let doc = null;
        if (chosen) {
          const name = safeName(chosen.name), path = `media/${slug}/doc-${s}-${name.replace(/[ ()]+/g, '-')}`;
          files.push({ path, base64: (await dataURL(chosen)).split(',')[1] || '' });
          doc = { name, path, size: chosen.size }; used.add(path);
        } else if (kept) { doc = kept; used.add(kept.path); }
        old.filter(p => !used.has(p)).forEach(path => files.push({ path, remove: true }));
        const meta = { slug, title, date, summary };
        result = LB.sort([...index.filter(p => p.slug !== slug), meta]);
        files.push({ path: `posts/${slug}.json`, text: JSON.stringify({ title, date, summary, html: copy.innerHTML, doc }, null, 1) });
        files.push({ path: 'posts/index.json', text: JSON.stringify(result, null, 1) });
        return files;
      });
      posts = result; lock(false); reset(); renderManage();
      status('Published. It will appear on the site in a minute or two.');
    } catch (err) {
      lock(false);
      status((err.status ? err.message : 'Could not reach GitHub. Check your connection.') + ' Nothing was published and your text is still here.', true);
    }
  });

  async function edit(slug) {
    status('Opening…');
    try {
      const ref = await head();
      const p = await readFile(`posts/${slug}.json`, ref);
      reset(); editing = slug; keepDoc = p.doc || null;
      $('title').value = p.title; $('date').value = p.date; $('summary').value = p.summary || '';
      editor.innerHTML = LB.clean(p.html);
      $('form-title').textContent = 'Editing brief'; $('publish').textContent = 'Publish changes';
      weekHint(); docUI(); window.scrollTo(0, 0);
    } catch (e) { status(e.message, true); }
  }
  async function remove(slug) {
    lock(true); status('Deleting…');
    try {
      let result;
      await commit('Delete: ' + slug, async ref => {
        result = (await readFile('posts/index.json', ref)).filter(p => p.slug !== slug);
        return [{ path: `posts/${slug}.json`, remove: true },
          ...(await mediaFiles(slug, ref)).map(path => ({ path, remove: true })),
          { path: 'posts/index.json', text: JSON.stringify(result, null, 1) }];
      });
      posts = result; forgetComments(slug); lock(false); if (editing === slug) reset(); renderManage();
      status('Deleted. The site will update in a minute or two.');
    } catch (e) { lock(false); status(e.message, true); }
  }
  function renderManage() {
    const ul = $('manage'); ul.textContent = '';
    if (!posts.length) ul.append(LB.el('li', {}, 'Nothing published yet.'));
    LB.sort(posts).forEach(p => {
      const ed = LB.el('button', { type: 'button' }, 'Edit'), del = LB.el('button', { type: 'button' }, 'Delete');
      ed.addEventListener('click', () => { if (okToDiscard(ed)) edit(p.slug); });
      del.addEventListener('click', () => {
        if (del.dataset.armed) return remove(p.slug);
        del.dataset.armed = '1'; del.textContent = 'Confirm delete';
        setTimeout(() => { delete del.dataset.armed; del.textContent = 'Delete'; }, 4000);
      });
      ul.append(LB.el('li', {}, LB.el('span', {}, LB.weekLabel(p.date) + ': ' + p.title), ed, del));
    });
  }

  /* ---------- Reader comments ---------- */
  const commentsBase = () => ((window.LB_CONFIG && window.LB_CONFIG.commentsUrl) || '').replace(/\/+$/, '');
  async function commentsApi(path, method = 'GET') {
    const r = await fetch(commentsBase() + path, { method, cache: 'no-store', headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw Object.assign(new Error('failed'), { status: r.status });
    return r.json();
  }
  const commentsStatus = (text, bad) => { $('comments-status').textContent = text; $('comments-status').className = bad ? 'error' : ''; };
  async function forgetComments(slug) {
    if (!commentsBase()) return;
    try { await commentsApi('/posts/' + encodeURIComponent(slug), 'DELETE'); } catch {}
    loadComments();
  }
  async function loadComments() {
    const ul = $('comment-list'); ul.textContent = '';
    if (!commentsBase()) {
      $('comments-hint').textContent = 'Reader comments are not switched on yet. UPDATE-GUIDE.md explains how to set them up.';
      $('comments-refresh').hidden = true; commentsStatus(''); return;
    }
    $('comments-refresh').hidden = false;
    $('comments-hint').textContent = 'Newest first. Readers can see every comment until you delete it.';
    commentsStatus('Loading comments…');
    try {
      const { comments } = await commentsApi('/admin/comments');
      const titles = Object.fromEntries(posts.map(p => [p.slug, p.title]));
      commentsStatus(comments.length ? '' : 'No comments yet.');
      comments.forEach(c => {
        const del = LB.el('button', { type: 'button' }, 'Delete');
        const li = LB.el('li', {}, LB.el('span', {},
          LB.el('small', {}, (titles[c.post] || c.post) + ' · ' + LB.longDate(new Date(c.created)) + ' · ' + c.likes + (c.likes === 1 ? ' like' : ' likes')),
          LB.el('span', { class: 'c-text' }, c.body)), del);
        del.addEventListener('click', async () => {
          if (!del.dataset.armed) {
            del.dataset.armed = '1'; del.textContent = 'Confirm delete';
            setTimeout(() => { delete del.dataset.armed; del.textContent = 'Delete'; }, 4000);
            return;
          }
          del.disabled = true;
          try { await commentsApi('/comments/' + c.id, 'DELETE'); li.remove(); commentsStatus('Comment deleted.'); }
          catch { del.disabled = false; commentsStatus('That comment could not be deleted. Try again.', true); }
        });
        ul.append(li);
      });
    } catch (e) {
      commentsStatus(e.status === 401 || e.status === 403
        ? 'The comments service did not accept your key. Check the REPO setting in Cloudflare.'
        : 'Could not reach the comments service. Check the address in assets/config.js.', true);
    }
  }
  $('comments-refresh').addEventListener('click', loadComments);

  /* ---------- Start ---------- */
  let saved = null;
  for (const k of ['sessionStorage', 'localStorage']) { try { saved = saved || JSON.parse(store(k).getItem('lb-auth')); } catch {} }
  $('repo').value = saved?.repo || guessRepo();
  if (saved) { ({ repo, token } = saved); signIn(); }
})();
