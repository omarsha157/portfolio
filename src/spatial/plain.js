// Plain view: the same notes as an ordinary, accessible list.
// Used when 3D can't run, for reduced motion, for screen readers, and as the
// comparison for task timing.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function mountPlain(root, notes) {
  let editing = null;
  root.innerHTML = `
    <form class="pl-add">
      <label class="sr" for="pl-new">New note</label>
      <input id="pl-new" name="text" autocomplete="off" placeholder="Write a note">
      <button class="btn" type="submit"><span class="btn-icon" aria-hidden="true">+</span>Add</button>
    </form>
    <ul class="pl-list" aria-label="Notes"></ul>
    <p class="pl-empty">No notes yet.</p>`;
  const list = root.querySelector('.pl-list');
  const empty = root.querySelector('.pl-empty');
  const form = root.querySelector('.pl-add');

  function render() {
    const all = notes.list();
    empty.hidden = all.length > 0;
    list.innerHTML = all.map((n) => editing === n.id
      ? `<li class="pl-item editing" data-id="${n.id}">
          <form class="pl-edit"><label class="sr" for="pl-e-${n.id}">Edit note</label>
            <textarea id="pl-e-${n.id}" name="text" rows="${Math.min(8, n.text.split('\n').length + 1)}" autocomplete="off">${esc(n.text)}</textarea>
            <button type="submit" class="pl-btn strong">Save</button><button type="button" class="pl-btn" data-act="cancel">Cancel</button></form></li>`
      : `<li class="pl-item${n.done ? ' done' : ''}" data-id="${n.id}">
          <label class="pl-check"><input type="checkbox" data-act="done"${n.done ? ' checked' : ''}><span class="sr">Done: </span><span class="pl-text">${esc(n.text)}</span></label>
          <button type="button" class="pl-btn" data-act="edit">Edit</button>
          <button type="button" class="pl-btn" data-act="delete">Delete</button></li>`).join('');
    if (editing) { const i = list.querySelector('.pl-edit textarea'); i?.focus(); i?.select(); }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = form.elements.text;
    if (notes.add(input.value)) input.value = '';
    input.focus();
  });
  list.addEventListener('change', (e) => {
    const li = e.target.closest('.pl-item');
    if (e.target.dataset.act === 'done') notes.update(li.dataset.id, { done: e.target.checked });
  });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const nid = b.closest('.pl-item').dataset.id;
    if (b.dataset.act === 'edit') { editing = nid; render(); }
    else if (b.dataset.act === 'cancel') { editing = null; render(); }
    else if (b.dataset.act === 'delete') notes.remove(nid);
  });
  list.addEventListener('submit', (e) => {
    e.preventDefault();
    const nid = e.target.closest('.pl-item').dataset.id;
    editing = null;
    notes.update(nid, { text: e.target.elements.text.value });
    render();
  });
  list.addEventListener('keydown', (e) => { if (e.key === 'Escape' && editing) { editing = null; render(); } });

  const off = notes.on(render);
  render();
  return () => { off(); root.innerHTML = ''; };
}
