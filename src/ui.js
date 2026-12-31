// Ícones em SVG, toast e diálogos acessíveis.

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ICONS = {
  play: '<path d="M8 5.2v13.6L19 12z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5l-4.2-4.2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevronLeft: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  chevronRight: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  chevronDown: '<path d="M5.5 9l6.5 6.5L18.5 9"/>',
  arrowLeft: '<path d="M19.5 12h-15M10.5 6l-6 6 6 6"/>',
  arrowRight: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  home: '<path d="M3.5 11.2L12 4l8.5 7.2"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2 5.2-5.2 2 2-5.2z"/>',
  bookmark: '<path d="M6 4.5h12v15.5l-6-4.2L6 20z"/>',
  sliders: '<path d="M4 7h5M13 7h7M4 17h7M15 17h5M4 12h9M17 12h3"/><circle cx="11" cy="7" r="2"/><circle cx="13" cy="17" r="2"/><circle cx="15" cy="12" r="2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3.5 12h17M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.6l4.2 4.2L19 7"/>',
  heart: '<path d="M12 20s-7.2-4.3-7.2-9.8A4.2 4.2 0 0112 7.8a4.2 4.2 0 017.2 2.4C19.2 15.7 12 20 12 20z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.2"/>',
  share: '<path d="M12 15.5V4M12 4L7.8 8.2M12 4l4.2 4.2"/><path d="M5 13.5v6h14v-6"/>',
  download: '<path d="M12 4v11.5M12 15.5l-4.3-4.3M12 15.5l4.3-4.3"/><path d="M5 19.5h14"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a8 8 0 010 11"/>',
  volumeMute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  maximize: '<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>',
  minimize: '<path d="M4.5 9H9V4.5M19.5 9H15V4.5M4.5 15H9v4.5M19.5 15H15v4.5"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11" width="7" height="5.5" rx="1" fill="currentColor" stroke="none"/>',
  captions: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10.5 10.4a2.2 2.2 0 100 3.2M17 10.4a2.2 2.2 0 100 3.2"/>',
  sparkles: '<path d="M10.5 3.5l1.7 4.6 4.6 1.7-4.6 1.7-1.7 4.6-1.7-4.6-4.6-1.7 4.6-1.7z"/><path d="M18.5 14l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.3l3.4 2"/>',
  moon: '<path d="M20.2 14.6A8.6 8.6 0 119.4 3.8a6.8 6.8 0 0010.8 10.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.2 14.2a4.3 4.3 0 007.6 0M9 9.5v.2M15 9.5v.2"/>',
  eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  spark: '<path d="M12 3l2 5.8L20 11l-6 2.2L12 19l-2-5.8L4 11l6-2.2z"/><path d="M19 17l.7 1.8 1.8.7-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7z"/>',
  lamp: '<path d="M9.5 18.5h5M10.2 21.5h3.6"/><path d="M12 3a6.2 6.2 0 00-3.8 11.1c.7.6 1.1 1.4 1.2 2.4h5.2c.1-1 .5-1.8 1.2-2.4A6.2 6.2 0 0012 3z"/>',
  film: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7.5 4.5v15M16.5 4.5v15M3 9.5h4.5M16.5 9.5H21M3 14.5h4.5M16.5 14.5H21"/>',
  reel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="6.8" r="1.5"/><circle cx="12" cy="17.2" r="1.5"/><circle cx="6.8" cy="12" r="1.5"/><circle cx="17.2" cy="12" r="1.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10 10.5v5.5M14 10.5v5.5"/>',
  compare: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M12 4v16"/><path d="M7.5 12l-2-2 2-2M16.5 12l2-2-2-2" transform="translate(0 2)"/>',
  skipBack: '<path d="M5.5 8.5A8 8 0 1112 20"/><path d="M5 4v5h5"/>',
  skipForward: '<path d="M18.5 8.5A8 8 0 1012 20"/><path d="M19 4v5h-5"/>',
  replay: '<path d="M4.5 12a7.5 7.5 0 111.8 4.9"/><path d="M4.5 19v-5h5"/>',
  external: '<path d="M13.5 5H19v5.5M19 5l-8 8"/><path d="M10 6.5H5.5v12h12V14"/>',
  shield: '<path d="M12 3l7.5 3v5.7c0 4.5-3 7.8-7.5 9.3-4.5-1.5-7.5-4.8-7.5-9.3V6z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/>',
  alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 9.5v4.5M12 17v.2"/>',
  wifiOff: '<path d="M3 4l18 16M8.5 15.7a5 5 0 017 0M5 12.2a10 10 0 013.2-2.2M19 12.2a10 10 0 00-6.8-2.6M2 8.5a15 15 0 014.2-2.7M22 8.5a15 15 0 00-9-3.9"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  ticket: '<path d="M3.5 8.5A2.5 2.5 0 016 6h12a2.5 2.5 0 012.5 2.5v1.2a2.3 2.3 0 000 4.6v1.2A2.5 2.5 0 0118 18H6a2.5 2.5 0 01-2.5-2.5v-1.2a2.3 2.3 0 000-4.6z"/><path d="M14 6v2M14 11v2M14 16v2" stroke-dasharray="1.5 2.5"/>',
  sleep: '<path d="M15.5 3.5h4l-4 5h4M8 9.5h3l-3 3.8h3"/><path d="M19.5 14.5A7.5 7.5 0 1110 5.2"/>',
  speed: '<path d="M4.5 17a8.5 8.5 0 1115 0"/><path d="M12 14.5l3.5-4"/><circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none"/>',
  popcorn: '<path d="M5.5 9.5h13l-1.2 10H6.7z"/><path d="M5.5 9.5c-.8-1.5.2-3.2 1.9-3.2.4-1.7 2.6-2 3.4-.6.8-1.4 3-1.1 3.4.6 1.7 0 2.7 1.7 1.9 3.2"/>',
  bolt: '<path d="M13.5 3.5L6 13h5l-1 7.5L18 10.5h-5.2z"/>',
};

export function icon(name, { size = 20, stroke = 1.8, className = '' } = {}) {
  const content = ICONS[name] || ICONS.film;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${content}</svg>`;
}

export function logoMark(size = 36) {
  return `<svg class="brand-mark" width="${size}" height="${size}" viewBox="0 0 48 48" role="img" aria-label="PoorFlix">
    <rect x="3" y="6" width="42" height="36" rx="11" fill="var(--sun)" />
    <path d="M12 14.5h24v19H12z" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-dasharray="2.4 3.2" opacity=".55"/>
    <path d="M20.5 15.5v17l14-8.5z" fill="var(--ink)"/>
    <circle cx="10.5" cy="24" r="1.7" fill="var(--ink)" opacity=".8"/>
    <circle cx="37.5" cy="24" r="1.7" fill="var(--ink)" opacity=".8"/>
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Toast                                                              */
/* ------------------------------------------------------------------ */

export function toast(message, { tone = 'default', duration = 3200 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast--${tone}`;
  el.setAttribute('role', 'status');
  el.textContent = message;
  root.appendChild(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => {
    el.classList.remove('is-in');
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 320);
  }, duration);
}

/* ------------------------------------------------------------------ */
/* Diálogos                                                           */
/* ------------------------------------------------------------------ */

const dialogStack = [];

export function closeModal() {
  const top = dialogStack[dialogStack.length - 1];
  if (top) top.close();
}

export function openModal({ title = '', html = '', content = null, className = '', dismissible = true, onClose = null, closeLabel = 'Fechar', stack = false }) {
  if (!stack) closeModal();
  const root = document.getElementById('modal-root');
  if (!root) return null;
  const previousFocus = document.activeElement;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <section class="modal ${className}" role="dialog" aria-modal="true" tabindex="-1">
      <header class="modal__head">
        <h2 class="modal__title"></h2>
        <button class="icon-btn modal__close" type="button" aria-label="${esc(closeLabel)}">${icon('x', { size: 20 })}</button>
      </header>
      <div class="modal__content"></div>
    </section>`;
  const modal = backdrop.querySelector('.modal');
  const titleEl = backdrop.querySelector('.modal__title');
  const contentEl = backdrop.querySelector('.modal__content');
  titleEl.textContent = title;
  if (!title) titleEl.hidden = true;
  if (content instanceof Node) contentEl.appendChild(content);
  else contentEl.innerHTML = html;

  let closed = false;
  const dialog = {
    el: backdrop,
    modal,
    content: contentEl,
    close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeydown, true);
      backdrop.classList.remove('is-open');
      const index = dialogStack.indexOf(dialog);
      if (index >= 0) dialogStack.splice(index, 1);
      const remaining = dialogStack.length;
      document.body.classList.toggle('has-modal', remaining > 0);
      setTimeout(() => backdrop.remove(), 220);
      if (remaining > 0) {
        const top = dialogStack[remaining - 1];
        requestAnimationFrame(() => {
          try { top.modal.focus({ preventScroll: true }); } catch { /* ignora */ }
        });
      } else if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
        try { previousFocus.focus({ preventScroll: true }); } catch { /* ignora */ }
      }
      if (typeof onClose === 'function') onClose(result);
    },
  };

  function onKeydown(event) {
    if (dialogStack[dialogStack.length - 1] !== dialog) return;
    if (event.key === 'Escape' && dismissible) {
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((node) => node.offsetParent !== null);
    if (!focusable.length) {
      event.preventDefault();
      modal.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  backdrop.querySelector('.modal__close').addEventListener('click', () => dialog.close());
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop && dismissible) dialog.close();
  });
  document.addEventListener('keydown', onKeydown, true);
  root.appendChild(backdrop);
  document.body.classList.add('has-modal');
  dialogStack.push(dialog);
  requestAnimationFrame(() => {
    backdrop.classList.add('is-open');
    const firstFocusable = modal.querySelector('[data-autofocus], button:not(.modal__close):not([disabled]), input:not([disabled]), select:not([disabled]), [href]');
    (firstFocusable || modal).focus({ preventScroll: true });
  });
  return dialog;
}

export function confirmDialog({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false, iconName = 'alert' }) {
  return new Promise((resolve) => {
    let result = false;
    let dialog = null;
    const html = `
      <div class="confirm">
        <span class="confirm__icon ${danger ? 'is-danger' : ''}">${icon(iconName, { size: 22 })}</span>
        <p class="confirm__message"></p>
      </div>
      <div class="modal__actions">
        <button class="btn btn--ghost" type="button" data-cancel>${esc(cancelLabel)}</button>
        <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" type="button" data-confirm data-autofocus>${esc(confirmLabel)}</button>
      </div>`;
    dialog = openModal({
      title,
      html,
      className: 'modal--confirm',
      onClose: () => resolve(result),
      stack: true,
    });
    if (!dialog) { resolve(false); return; }
    dialog.content.querySelector('.confirm__message').textContent = message;
    dialog.content.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
    dialog.content.querySelector('[data-confirm]').addEventListener('click', () => {
      result = true;
      dialog.close();
    });
  });
}
