/* Anonymous reader comments at the bottom of a post. Switched on by assets/config.js. */
(() => {
  const MAX = 350;
  const THUMB = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>';
  const base = () => ((window.LB_CONFIG && window.LB_CONFIG.commentsUrl) || '').replace(/\/+$/, '');
  let memoryId = null;

  /* A random label kept in this browser so one person can like a comment once. */
  function voter() {
    try {
      let v = localStorage.getItem('lb-voter');
      if (!v) { v = crypto.randomUUID(); localStorage.setItem('lb-voter', v); }
      return v;
    } catch { return memoryId || (memoryId = crypto.randomUUID()); }
  }

  async function call(path, options) {
    const r = await fetch(base() + path, { cache: 'no-store', ...options });
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: r.status });
    return data;
  }

  function setLike(button, liked, count) {
    button.setAttribute('aria-pressed', String(liked));
    button.setAttribute('aria-label', (liked ? 'Remove your like. ' : 'Like this comment. ') + count + (count === 1 ? ' like' : ' likes'));
    button.querySelector('.n').textContent = String(count);
  }

  function item(c, id) {
    const like = LB.el('button', { type: 'button', class: 'like' });
    like.insertAdjacentHTML('afterbegin', THUMB);
    like.append(LB.el('span', { class: 'n' }, '0'));
    setLike(like, c.liked, c.likes);
    let pending = false;
    like.addEventListener('click', async () => {
      if (pending) return;
      pending = true;
      const was = like.getAttribute('aria-pressed') === 'true', n = Number(like.querySelector('.n').textContent);
      setLike(like, !was, n + (was ? -1 : 1));
      try {
        const r = await call('/comments/' + c.id + '/like', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voter: id, on: !was }) });
        setLike(like, r.liked, r.likes);
      } catch { setLike(like, was, n); }
      pending = false;
    });
    return LB.el('li', { class: 'comment' },
      LB.el('p', { class: 'meta' }, 'Anonymous · ' + LB.longDate(new Date(c.created))),
      LB.el('p', { class: 'text' }, c.body),
      like);
  }

  function mount(root, slug) {
    if (!base()) return;
    const id = voter();
    const section = LB.el('section', { class: 'comments', 'aria-labelledby': 'comments-title' });
    section.innerHTML =
      '<h2 id="comments-title">Comments</h2>' +
      '<p class="hint">Share your feedback with us. Comments are anonymous and everyone can read them. Replies are not available.</p>' +
      '<form id="comment-form" novalidate>' +
        '<label for="comment-text" class="sr">Your comment</label>' +
        '<textarea id="comment-text" rows="4" maxlength="' + MAX + '" placeholder="Write your comment here"></textarea>' +
        '<div class="hp" aria-hidden="true"><label for="comment-website">Leave this empty</label><input type="text" id="comment-website" tabindex="-1" autocomplete="off"></div>' +
        '<div class="comment-row"><span class="count" id="comment-count" aria-live="polite"></span><button type="submit" class="primary" id="comment-send">Post comment</button></div>' +
      '</form>' +
      '<p id="comment-status" role="status"></p>' +
      '<ul class="comment-list" id="comment-list"></ul>';
    root.append(section);

    const text = section.querySelector('#comment-text'), count = section.querySelector('#comment-count');
    const status = section.querySelector('#comment-status'), listEl = section.querySelector('#comment-list');
    const send = section.querySelector('#comment-send');
    const say = (msg, bad) => { status.textContent = msg; status.className = bad ? 'error' : ''; };
    const left = () => { const n = MAX - text.value.length; count.textContent = n + (n === 1 ? ' character left' : ' characters left'); };
    text.addEventListener('input', left); left();

    async function load() {
      try {
        const { comments } = await call('/comments?post=' + encodeURIComponent(slug) + '&voter=' + encodeURIComponent(id));
        listEl.textContent = '';
        if (!comments.length) listEl.append(LB.el('li', { class: 'empty' }, 'No comments yet. Be the first to share your thoughts.'));
        comments.forEach(c => listEl.append(item(c, id)));
      } catch { listEl.textContent = ''; listEl.append(LB.el('li', { class: 'empty' }, 'Comments could not be loaded. Please refresh the page.')); }
    }

    section.querySelector('#comment-form').addEventListener('submit', async e => {
      e.preventDefault();
      const body = text.value.trim();
      if (!body) { say('Write a comment first.', true); return; }
      send.disabled = true; say('Posting…');
      try {
        await call('/comments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ post: slug, body, website: section.querySelector('#comment-website').value }) });
        text.value = ''; left(); say('Thank you. Your comment has been posted.');
        await load();
      } catch (err) { say(err.status ? err.message : 'Could not post your comment. Check your connection and try again.', true); }
      send.disabled = false;
    });
    load();
  }
  window.LBComments = { mount };
})();
