/* Phone Stream Deck - layar HP */
(function () {
  'use strict';

  const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  const state = {
    config: null,
    pageId: null,
    lastJson: '',
    connected: false,
    toggles: {},
  };

  const gridEl = document.getElementById('grid');
  const tabsEl = document.getElementById('pageTabs');
  const statusEl = document.getElementById('connStatus');
  const brandLed = document.getElementById('brandLed');
  const clockEl = document.getElementById('clock');
  const toastEl = document.getElementById('toast');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const pinGate = document.getElementById('pinGate');
  const pinInput = document.getElementById('pinInput');
  const pinSubmit = document.getElementById('pinSubmit');
  const pinError = document.getElementById('pinError');
  const dotsEl = document.getElementById('pageDots');

  // ---------- PIN ----------
  const PIN_KEY = 'deckPin';
  function getPin() { try { return localStorage.getItem(PIN_KEY) || ''; } catch (e) { return ''; } }
  function setPin(value) { try { localStorage.setItem(PIN_KEY, value); } catch (e) { /* diabaikan */ } }

  function showPinGate() {
    pinGate.hidden = false;
    pinError.hidden = true;
    setTimeout(() => pinInput.focus(), 60);
  }
  function hidePinGate() { pinGate.hidden = true; pinInput.value = ''; }

  async function api(url, opts) {
    opts = opts || {};
    const headers = Object.assign({}, opts.headers || {});
    const pin = getPin();
    if (pin) headers['X-Deck-Pin'] = pin;
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    if (res.status === 401) {
      showPinGate();
      pinError.hidden = false;
    }
    return res;
  }

  pinSubmit.addEventListener('click', () => {
    const value = pinInput.value.trim();
    if (!value) return;
    setPin(value);
    hidePinGate();
    poll();
  });
  pinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') pinSubmit.click(); });

  let toastTimer = null;
  function toast(message, isError) {
    toastEl.textContent = message;
    toastEl.classList.toggle('error', !!isError);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function setConnected(ok) {
    if (state.connected === ok) return;
    state.connected = ok;
    statusEl.textContent = ok ? 'Terhubung' : 'Terputus';
    statusEl.classList.toggle('conn-on', ok);
    statusEl.classList.toggle('conn-off', !ok);
    brandLed.classList.toggle('on', ok);
    brandLed.classList.toggle('off', !ok);
  }

  function isDarkColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function updateClocks() {
    const now = new Date();
    const time = pad(now.getHours()) + ':' + pad(now.getMinutes());
    const date = DAYS[now.getDay()] + ' ' + pad(now.getDate()) + ' ' + MONTHS[now.getMonth()];
    clockEl.textContent = time;
    document.querySelectorAll('.clock-tile').forEach((el) => {
      const t = el.querySelector('.clock-time');
      const d = el.querySelector('.clock-date');
      if (t) t.textContent = time;
      if (d) d.textContent = date;
    });
  }

  // ---------------- monitor PC ----------------
  let monitorTimer = null;

  async function pollMonitor() {
    try {
      const res = await fetch('/api/monitor', { cache: 'no-store' });
      if (!res.ok) return;
      const m = await res.json();
      document.querySelectorAll('.monitor-tile').forEach((el) => {
        const cpu = el.querySelector('.mon-cpu');
        const ram = el.querySelector('.mon-ram');
        const disk = el.querySelector('.mon-disk');
        if (cpu) cpu.textContent = (m.cpu == null ? '--' : m.cpu) + '%';
        if (ram) ram.textContent = (m.ram == null ? '--' : m.ram.percent) + '%';
        if (disk) disk.textContent = (m.disk == null ? '--' : m.disk.percent) + '%';
      });
    } catch (err) { /* diabaikan */ }
  }

  function ensureMonitorPolling() {
    const hasTile = document.querySelector('.monitor-tile');
    if (hasTile && !monitorTimer) {
      pollMonitor();
      monitorTimer = setInterval(pollMonitor, 2000);
    } else if (!hasTile && monitorTimer) {
      clearInterval(monitorTimer);
      monitorTimer = null;
    }
  }

  function currentPage() {
    if (!state.config) return null;
    return state.config.pages.find((p) => p.id === state.pageId) || state.config.pages[0] || null;
  }

  function renderTabs() {
    tabsEl.innerHTML = '';
    const pages = (state.config && state.config.pages) || [];
    if (pages.length < 2) return;
    pages.forEach((page) => {
      const btn = document.createElement('button');
      btn.className = 'page-tab' + (page.id === state.pageId ? ' active' : '');
      btn.textContent = page.name || 'Halaman';
      btn.addEventListener('click', () => {
        state.pageId = page.id;
        render();
      });
      tabsEl.appendChild(btn);
    });
  }

  function applyToggles() {
    document.querySelectorAll('.deck-btn[data-id]').forEach((el) => {
      const key = state.pageId + '/' + el.dataset.id;
      el.classList.toggle('toggled', !!state.toggles[key]);
    });
  }

  function renderGrid() {
    gridEl.innerHTML = '';
    const cols = state.config && Number(state.config.columns);
    if (cols >= 2) {
      gridEl.classList.add('fixed-cols');
      gridEl.style.setProperty('--cols', cols);
    } else {
      gridEl.classList.remove('fixed-cols');
      gridEl.style.removeProperty('--cols');
    }

    const page = currentPage();
    if (!page || !page.buttons || page.buttons.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'deck-empty';
      empty.innerHTML = 'Tidak ada tombol di halaman ini.<br>Tambahkan lewat editor di PC.';
      gridEl.appendChild(empty);
      return;
    }

    page.buttons.forEach((button) => {
      const action = button.action || {};
      const el = document.createElement('button');
      el.className = 'deck-btn'
        + (button.size && button.size !== 'normal' ? ' span-' + button.size : '')
        + (isDarkColor(button.color) ? ' on-dark' : '')
        + (button.actionHold ? ' has-hold' : '');
      el.style.setProperty('--key-color', button.color || '#3498db');
      el.dataset.id = button.id;

      const screen = document.createElement('span');
      screen.className = 'deck-screen';

      if (action.type === 'clock') {
        el.classList.add('clock-tile');
        screen.innerHTML = '<span class="clock-time">--:--</span><span class="clock-date">—</span>';
        el.appendChild(screen);
        gridEl.appendChild(el);
        return;
      }

      if (action.type === 'monitor') {
        el.classList.add('monitor-tile');
        el.style.setProperty('--key-color', '#161612');
        const show = action.show || 'all';
        let rows = '';
        if (show === 'all' || show === 'cpu') rows += '<span class="mon-row"><span class="mon-key">CPU</span><span class="mon-val mon-cpu">--%</span></span>';
        if (show === 'all' || show === 'ram') rows += '<span class="mon-row"><span class="mon-key">RAM</span><span class="mon-val mon-ram">--%</span></span>';
        if (show === 'all' || show === 'disk') rows += '<span class="mon-row"><span class="mon-key">DSK</span><span class="mon-val mon-disk">--%</span></span>';
        screen.innerHTML = rows;
        el.appendChild(screen);
        gridEl.appendChild(el);
        return;
      }

      const icon = document.createElement('span');
      icon.className = 'deck-icon';
      icon.textContent = button.icon || '⚡';

      const label = document.createElement('span');
      label.className = 'deck-label';
      label.textContent = button.label || 'Tombol';

      screen.appendChild(icon);
      screen.appendChild(label);
      el.appendChild(screen);

      let holdTimer = null;
      let holdFired = false;
      el.addEventListener('pointerdown', () => {
        if (!button.actionHold) return;
        holdFired = false;
        holdTimer = setTimeout(() => {
          holdFired = true;
          if (navigator.vibrate) navigator.vibrate(35);
          press(button, el, 'hold');
        }, 500);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
        el.addEventListener(ev, () => clearTimeout(holdTimer)));
      el.addEventListener('click', () => {
        if (holdFired) { holdFired = false; return; }
        press(button, el, 'tap');
      });

      gridEl.appendChild(el);
    });

    applyToggles();
    updateClocks();
    ensureMonitorPolling();
  }

  function render() {
    renderTabs();
    renderGrid();
    renderDots();
  }

  function renderDots() {
    dotsEl.innerHTML = '';
    const pages = (state.config && state.config.pages) || [];
    if (pages.length < 2) return;
    pages.forEach((p) => {
      const dot = document.createElement('span');
      dot.className = 'dot' + (p.id === state.pageId ? ' active' : '');
      dotsEl.appendChild(dot);
    });
  }

  async function press(button, el, mode) {
    if (button.confirm && !el.classList.contains('armed')) {
      el.classList.add('armed');
      toast('Tekan lagi untuk konfirmasi');
      clearTimeout(el._armTimer);
      el._armTimer = setTimeout(() => el.classList.remove('armed'), 2500);
      return;
    }
    el.classList.remove('armed');

    el.classList.add('pressed');
    setTimeout(() => el.classList.remove('pressed'), 170);
    if (navigator.vibrate) navigator.vibrate(15);

    try {
      const res = await api('/api/press', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageId: state.pageId, buttonId: button.id, mode: mode || 'tap' }),
      });
      if (res.status === 401) return;
      const data = await res.json();
      if (data.toggled !== undefined) {
        state.toggles[state.pageId + '/' + button.id] = data.toggled;
        el.classList.toggle('toggled', data.toggled);
      }
      if (!data.ok) toast(data.message || 'Aksi gagal', true);
    } catch (err) {
      toast('Server tidak merespons', true);
    }
  }

  async function pollStates() {
    try {
      const res = await api('/api/states', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      state.toggles = data.toggles || {};
      applyToggles();
    } catch (err) { /* diabaikan */ }
  }

  async function poll() {
    try {
      const res = await api('/api/config', { cache: 'no-store' });
      if (res.status === 401) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const cfg = await res.json();
      setConnected(true);
      const json = JSON.stringify(cfg);
      if (json !== state.lastJson) {
        state.lastJson = json;
        state.config = cfg;
        if (!state.pageId || !cfg.pages.some((p) => p.id === state.pageId)) {
          state.pageId = cfg.pages.length ? cfg.pages[0].id : null;
        }
        render();
      }
      pollStates();
    } catch (err) {
      setConnected(false);
    }
  }

  // Swipe kiri/kanan untuk ganti halaman
  let touchStartX = null;
  let touchStartY = null;
  gridEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  gridEl.addEventListener('touchend', (e) => {
    if (touchStartX === null || !state.config) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    touchStartX = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const pages = state.config.pages;
    const idx = pages.findIndex((p) => p.id === state.pageId);
    if (idx < 0) return;
    const next = dx < 0 ? Math.min(idx + 1, pages.length - 1) : Math.max(idx - 1, 0);
    if (next !== idx) {
      state.pageId = pages[next].id;
      render();
    }
  }, { passive: true });

  fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  });

  let wakeLock = null;
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (err) { /* diabaikan */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });
  document.addEventListener('pointerdown', requestWakeLock, { once: true });

  updateClocks();
  setInterval(updateClocks, 15000);
  poll();
  setInterval(poll, 3000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
