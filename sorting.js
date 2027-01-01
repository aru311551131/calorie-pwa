const grip = document.querySelector("#gripTemplate");
let activeDrag = null;

export function sortHandle(row, item, onChange) {
  const handle = grip.content.firstElementChild.cloneNode(true);
  row.dataset.itemId = item.id;
  handle.setAttribute("aria-label", "調整順序 " + item.name);

  function commit() {
    onChange([...row.parentElement.children].map(child => child.dataset.itemId));
  }

  handle.addEventListener("keydown", event => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const up = event.key === "ArrowUp";
    const sibling = up ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return;
    const parent = row.parentElement;
    if (up) sibling.before(row);
    else sibling.after(row);
    commit();
    const moved = [...parent.children].find(child => child.dataset.itemId === item.id);
    moved?.querySelector(".drag-handle").focus();
  });

  handle.addEventListener("pointerdown", event => {
    if (activeDrag || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const parent = row.parentElement;
    const originalNext = row.nextElementSibling;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let pointerY = event.clientY;
    const bounds = row.getBoundingClientRect();
    const centerOffset = bounds.top + bounds.height / 2 - pointerY;
    let frame;
    activeDrag = { parent, cancel };
    row.classList.add("is-dragging");

    function position() {
      const next = [...parent.children].find(child => {
        if (child === row) return false;
        const box = child.getBoundingClientRect();
        return pointerY + centerOffset < box.top + box.height / 2;
      }) || null;
      if (row.nextElementSibling !== next) parent.insertBefore(row, next);
    }

    function scroll() {
      const delta = pointerY < 60 ? -10 : pointerY > window.innerHeight - 60 ? 10 : 0;
      if (delta) {
        window.scrollBy(0, delta);
        position();
      }
      frame = requestAnimationFrame(scroll);
    }

    function finish(save) {
      listeners.abort();
      cancelAnimationFrame(frame);
      activeDrag = null;
      row.classList.remove("is-dragging");
      if (!row.isConnected || row.nextElementSibling === originalNext) return;
      if (save) commit();
      else parent.insertBefore(row, originalNext);
    }

    function cancel() {
      finish(false);
    }

    document.addEventListener("pointermove", move => {
      if (move.pointerId !== event.pointerId) return;
      pointerY = move.clientY;
      position();
      if (!frame) frame = requestAnimationFrame(scroll);
    }, options);
    document.addEventListener("pointerup", up => {
      if (up.pointerId === event.pointerId) finish(true);
    }, options);
    document.addEventListener("pointercancel", cancel, options);
    window.addEventListener("blur", cancel, options);
    document.addEventListener("keydown", key => {
      if (key.key === "Escape") cancel();
    }, options);
  });
  return handle;
}

export function cancelDrag(parent) {
  if (activeDrag?.parent === parent) activeDrag.cancel();
}
