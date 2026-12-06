/* Phone Stream Deck - editor konfigurasi */
(function () {
  'use strict';

  // ---------- Konstanta ----------
  const PALETTE = ['#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#1abc9c', '#3498db', '#9b59b6', '#e84393', '#7f8c8d', '#2c3e50'];
  const ICONS = ['🎤', '🔇', '🔊', '🔉', '▶️', '⏸️', '⏭️', '⏮️', '⏺️', '🎬', '📷', '💡', '🔒', '🖥️', '🌐', '⚡', '🎯', '🔔', '📝', '🎵', '🖱️', '⌨️', '🚀', '❤️'];
  const HOTKEY_CHIPS = ['win+d', 'ctrl+c', 'ctrl+v', 'alt+tab', 'playpause', 'nexttrack', 'volumemute'];

  const SIZES = [
    { id: 'normal', label: 'Normal (1×1)' },
    { id: 'wide', label: 'Lebar (2×1)' },
    { id: 'tall', label: 'Tinggi (1×2)' },
    { id: 'big', label: 'Besar (2×2)' },
  ];

  const ACTION_TYPES = [
    { id: 'hotkey', label: 'Shortcut Keyboard', short: 'KEY' },
    { id: 'text', label: 'Ketik Teks', short: 'TEXT' },
    { id: 'app', label: 'Buka Aplikasi / URL', short: 'APP' },
    { id: 'command', label: 'Perintah PowerShell', short: 'CMD' },
    { id: 'http', label: 'HTTP Request', short: 'HTTP' },
    { id: 'obs', label: 'OBS WebSocket', short: 'OBS' },
    { id: 'iot', label: 'IOT Hub (lampu / relay)', short: 'IOT' },
    { id: 'toggle', label: 'Toggle (ON / OFF)', short: 'TOGGLE' },
    { id: 'monitor', label: 'Widget Monitor PC', short: 'MON' },
    { id: 'sequence', label: 'Sequence (multi-aksi)', short: 'SEQ' },
    { id: 'clock', label: 'Jam (widget)', short: 'CLOCK' },
  ];

  const STEP_TYPES = ACTION_TYPES.filter((t) => !['sequence', 'toggle', 'clock', 'monitor'].includes(t.id)).concat([
    { id: 'delay', label: 'Jeda (delay)', short: 'WAIT' },
  ]);

  const ACTION_DEFAULTS = {
    hotkey: { type: 'hotkey', keys: '', focusWindow: '' },
    text: { type: 'text', text: '', focusWindow: '' },
    app: { type: 'app', target: '', arguments: '' },
    command: { type: 'command', command: '' },
    http: { type: 'http', url: '', method: 'GET', headers: '', body: '', ignoreSsl: false },
    obs: { type: 'obs', host: '127.0.0.1', port: 4455, password: '', requestType: 'ToggleRecord', requestData: '' },
    iot: { type: 'iot', url: 'http://192.168.1.36:8745', deviceId: '', state: 'toggle' },
    toggle: { type: 'toggle', on: { type: 'hotkey', keys: '', focusWindow: '' }, off: { type: 'hotkey', keys: '', focusWindow: '' } },
    sequence: { type: 'sequence', steps: [] },
    clock: { type: 'clock' },
    monitor: { type: 'monitor', show: 'all' },
    delay: { type: 'delay', ms: 400 },
  };

  const OBS_REQUESTS = [
    'SetCurrentProgramScene', 'SetCurrentPreviewScene', 'ToggleStream', 'StartStream', 'StopStream',
    'ToggleRecord', 'StartRecord', 'StopRecord', 'ToggleReplayBuffer', 'SaveReplayBuffer',
    'ToggleVirtualCam', 'ToggleInputMute', 'SetInputMute', 'SetSceneItemEnabled',
    'TriggerHotkeyByName', 'GetSceneList',
  ];

  // ---------- State ----------
  const state = {
    config: null,
    pageId: null,
    buttonId: null,
    saveTimer: null,
    history: [],
    future: [],
    lastSnapshot: '',
    previewOpen: false,
    tileDragIndex: -1,
    pageDragIndex: -1,
    clipboard: null,
  };

  // ---------- Elemen ----------
  const $ = (sel) => document.querySelector(sel);
  const pageList = $('#pageList');
  const editorGrid = $('#editorGrid');
  const inspector = $('#inspector');
  const saveStatus = $('#saveStatus');
  const toastEl = $('#toast');
  const gridTitle = $('#gridTitle');
  const gridSubtitle = $('#gridSubtitle');
  const phoneUrl = $('#phoneUrl');
  const previewDrawer = $('#previewDrawer');
  const previewContent = $('#previewContent');
  const pinGate = $('#pinGate');
  const pinGateInput = $('#pinGateInput');
  const pinGateSubmit = $('#pinGateSubmit');
  const pinGateError = $('#pinGateError');
  const pinField = $('#pinInput');

  // ---------- PIN ----------
  const PIN_KEY = 'deckPin';
  let pendingPin = null;
  function getPin() { try { return localStorage.getItem(PIN_KEY) || ''; } catch (e) { return ''; } }
  function setPin(value) { try { localStorage.setItem(PIN_KEY, value); } catch (e) { /* diabaikan */ } }

  async function api(url, opts) {
    opts = opts || {};
    const headers = Object.assign({}, opts.headers || {});
    const pin = getPin();
    if (pin) headers['X-Deck-Pin'] = pin;
    const res = await fetch(url, Object.assign({}, opts, { headers }));
    if (res.status === 401) {
      pinGate.hidden = false;
      pinGateError.hidden = true;
      setTimeout(() => pinGateInput.focus(), 60);
    }
    return res;
  }

  pinGateSubmit.addEventListener('click', () => {
    const value = pinGateInput.value.trim();
    if (!value) return;
    setPin(value);
    pinGate.hidden = true;
    pinGateInput.value = '';
    boot();
  });
  pinGateInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') pinGateSubmit.click(); });

  // ---------- Helper ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 9);

  const pad2 = (n) => String(n).padStart(2, '0');

  function isDarkColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
  }

  function setPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]]) cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  let toastTimer = null;
  function toast(message, isError) {
    toastEl.textContent = message;
    toastEl.classList.toggle('error', !!isError);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function setSaveStatus(text, mode) {
    saveStatus.textContent = text;
    saveStatus.className = 'save-status' + (mode === 'saving' ? ' saving' : mode === 'error' ? ' error' : '');
  }

  function currentPage() {
    if (!state.config) return null;
    return state.config.pages.find((p) => p.id === state.pageId) || state.config.pages[0] || null;
  }

  function selected() {
    const page = currentPage();
    if (!page) return { page: null, button: null };
    const button = (page.buttons || []).find((b) => b.id === state.buttonId) || null;
    return { page, button };
  }

  function typeShort(action) {
    const all = ACTION_TYPES.concat(STEP_TYPES);
    const t = all.find((a) => a.id === (action && action.type));
    return t ? t.short : '?';
  }

  // ---------- Normalisasi ----------
  function normalizeConfig() {
    const cfg = state.config = state.config || {};
    cfg.port = Number(cfg.port) || 8735;
    if (cfg.columns != null) {
      cfg.columns = Number(cfg.columns) || 0;
      if (cfg.columns < 2) delete cfg.columns;
    }
    cfg.pages = Array.isArray(cfg.pages) ? cfg.pages : [];
    cfg.pages.forEach((page) => {
      page.id = page.id || uid('page');
      page.name = page.name || 'Halaman';
      page.buttons = Array.isArray(page.buttons) ? page.buttons : [];
      page.buttons.forEach((button) => {
        button.id = button.id || uid('btn');
        button.label = button.label || 'Tombol';
        button.icon = button.icon || '⚡';
        button.color = button.color || '#3498db';
        button.size = button.size || 'normal';
        if (!button.action || !button.action.type) button.action = { ...ACTION_DEFAULTS.hotkey };
        if (button.action.type === 'sequence' && !Array.isArray(button.action.steps)) button.action.steps = [];
        if (button.action.type === 'toggle') {
          if (!button.action.on || !button.action.on.type) button.action.on = { ...ACTION_DEFAULTS.hotkey };
          if (!button.action.off || !button.action.off.type) button.action.off = { ...ACTION_DEFAULTS.hotkey };
        }
        if (button.actionHold && !button.actionHold.type) button.actionHold = { ...ACTION_DEFAULTS.hotkey };
        button.confirm = !!button.confirm;
      });
    });
    if (cfg.pages.length === 0) {
      cfg.pages.push({ id: uid('page'), name: 'Halaman 1', buttons: [] });
    }
  }

  function newButton() {
    return { id: uid('btn'), label: 'Tombol Baru', icon: '⚡', color: '#3498db', size: 'normal', action: { ...ACTION_DEFAULTS.hotkey } };
  }

  // ---------- Undo / redo ----------
  function snapshot() {
    const json = JSON.stringify(state.config);
    if (json !== state.lastSnapshot) {
      state.history.push(state.lastSnapshot);
      if (state.history.length > 60) state.history.shift();
      state.lastSnapshot = json;
      state.future = [];
    }
  }

  function applySnapshot(json) {
    clearTimeout(state.saveTimer);
    state.config = JSON.parse(json);
    normalizeConfig();
    if (!state.config.pages.some((p) => p.id === state.pageId)) {
      state.pageId = state.config.pages[0].id;
      state.buttonId = null;
    }
    if (!selected().button) {
      const page = currentPage();
      state.buttonId = page && page.buttons[0] ? page.buttons[0].id : null;
    }
    renderAll();
    setSaveStatus('Menyimpan…', 'saving');
    saveNow();
  }

  function undo() {
    if (!state.history.length) return;
    state.future.push(state.lastSnapshot);
    state.lastSnapshot = state.history.pop();
    applySnapshot(state.lastSnapshot);
  }

  function redo() {
    if (!state.future.length) return;
    state.history.push(state.lastSnapshot);
    state.lastSnapshot = state.future.pop();
    applySnapshot(state.lastSnapshot);
  }

  // ---------- Render: halaman ----------
  function renderPages() {
    pageList.innerHTML = '';
    state.config.pages.forEach((page, index) => {
      const item = document.createElement('div');
      item.className = 'page-item' + (page.id === state.pageId ? ' active' : '');
      item.draggable = true;

      item.addEventListener('dragstart', (e) => {
        state.pageDragIndex = index;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        item.classList.add('dragover');
      });
      item.addEventListener('dragleave', () => item.classList.remove('dragover'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        item.classList.remove('dragover');
        const from = state.pageDragIndex;
        if (from < 0 || from === index) return;
        const [moved] = state.config.pages.splice(from, 1);
        state.config.pages.splice(index, 0, moved);
        state.pageDragIndex = -1;
        renderAll();
        scheduleSave();
      });

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.textContent = '⋮⋮';

      const input = document.createElement('input');
      input.value = page.name;
      input.setAttribute('aria-label', 'Nama halaman');
      input.addEventListener('input', () => {
        page.name = input.value;
        scheduleSave();
      });
      input.addEventListener('click', (e) => e.stopPropagation());

      const count = document.createElement('span');
      count.className = 'page-count';
      count.textContent = page.buttons.length;

      const dup = document.createElement('button');
      dup.className = 'mini-btn';
      dup.textContent = '⧉';
      dup.title = 'Duplikat halaman';
      dup.addEventListener('click', (e) => {
        e.stopPropagation();
        const copy = JSON.parse(JSON.stringify(page));
        copy.id = uid('page');
        copy.name = page.name + ' (copy)';
        copy.buttons.forEach((b) => { b.id = uid('btn'); });
        state.config.pages.splice(index + 1, 0, copy);
        state.pageId = copy.id;
        state.buttonId = copy.buttons[0] ? copy.buttons[0].id : null;
        renderAll();
        scheduleSave();
      });

      const del = document.createElement('button');
      del.className = 'mini-btn danger';
      del.textContent = '✕';
      del.title = 'Hapus halaman';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.config.pages.length <= 1) { toast('Minimal satu halaman', true); return; }
        if (!confirm(`Hapus halaman "${page.name}" beserta tombolnya?`)) return;
        state.config.pages = state.config.pages.filter((p) => p.id !== page.id);
        if (state.pageId === page.id) {
          state.pageId = state.config.pages[0].id;
          state.buttonId = state.config.pages[0].buttons[0] ? state.config.pages[0].buttons[0].id : null;
        }
        renderAll();
        scheduleSave();
      });

      item.appendChild(handle);
      item.appendChild(input);
      item.appendChild(count);
      item.appendChild(dup);
      item.appendChild(del);
      item.addEventListener('click', () => {
        state.pageId = page.id;
        state.buttonId = page.buttons[0] ? page.buttons[0].id : null;
        renderAll();
      });
      pageList.appendChild(item);
    });
  }

  // ---------- Render: grid tombol ----------
  function renderGrid() {
    const page = currentPage();
    editorGrid.innerHTML = '';
    if (!page) return;

    page.buttons.forEach((button, index) => {
      const tile = document.createElement('div');
      tile.className = 'editor-tile'
        + (button.id === state.buttonId ? ' selected' : '')
        + (button.size && button.size !== 'normal' ? ' span-' + button.size : '')
        + (isDarkColor(button.color) ? ' on-dark' : '');
      tile.style.setProperty('--key-color', button.color);
      tile.draggable = true;

      tile.addEventListener('dragstart', (e) => {
        state.tileDragIndex = index;
        tile.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      });
      tile.addEventListener('dragend', () => tile.classList.remove('dragging'));
      tile.addEventListener('dragover', (e) => {
        e.preventDefault();
        tile.classList.add('dragover');
      });
      tile.addEventListener('dragleave', () => tile.classList.remove('dragover'));
      tile.addEventListener('drop', (e) => {
        e.preventDefault();
        tile.classList.remove('dragover');
        const from = state.tileDragIndex;
        if (from < 0 || from === index) return;
        const [moved] = page.buttons.splice(from, 1);
        page.buttons.splice(index, 0, moved);
        state.tileDragIndex = -1;
        renderPages();
        renderGrid();
        renderInspector();
        scheduleSave();
      });

      tile.innerHTML =
        `<span class="tile-type">${esc(typeShort(button.action))}</span>` +
        `<span class="tile-screen">` +
        (button.action && button.action.type === 'clock'
          ? `<span class="clock-time">${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}</span>`
          : `<span class="deck-icon">${esc(button.icon)}</span>` +
            `<span class="deck-label">${esc(button.label)}</span>`) +
        `</span>`;
      tile.addEventListener('click', () => {
        state.buttonId = button.id;
        renderGrid();
        renderInspector();
      });
      editorGrid.appendChild(tile);
    });

    const add = document.createElement('button');
    add.className = 'add-tile';
    add.textContent = '+';
    add.title = 'Tambah tombol';
    add.addEventListener('click', () => {
      const button = newButton();
      page.buttons.push(button);
      state.buttonId = button.id;
      renderPages();
      renderGrid();
      renderInspector();
      scheduleSave();
    });
    editorGrid.appendChild(add);

    gridTitle.textContent = page.name;
    gridSubtitle.textContent = `${page.buttons.length} tombol`;
    renderPreview();
  }

  // ---------- Preview HP ----------
  function renderPreview() {
    if (!state.previewOpen) return;
    const page = currentPage();
    const now = new Date();
    const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

    let html = `<div class="pv-header"><span class="led on"></span>DECK/HP<span class="pv-clock">${time}</span></div>`;
    if (state.config.pages.length > 1) {
      html += '<div class="pv-tabs">' + state.config.pages.map((p) =>
        `<span class="pv-tab${p.id === page.id ? ' active' : ''}">${esc(p.name)}</span>`).join('') + '</div>';
    }
    html += '<div class="pv-grid">';
    if (!page || page.buttons.length === 0) {
      html += '<div class="pv-empty">Tidak ada tombol</div>';
    } else {
      page.buttons.forEach((b) => {
        const sizeCls = b.size && b.size !== 'normal' ? ' span-' + b.size : '';
        const darkCls = isDarkColor(b.color) ? ' on-dark' : '';
        if (b.action && b.action.type === 'clock') {
          const now = new Date();
          html += `<span class="deck-btn clock-tile${sizeCls}">` +
            `<span class="deck-screen"><span class="clock-time">${pad2(now.getHours())}:${pad2(now.getMinutes())}</span>` +
            `<span class="clock-date">widget</span></span></span>`;
          return;
        }
        if (b.action && b.action.type === 'monitor') {
          html += `<span class="deck-btn monitor-tile${sizeCls}" style="--key-color:#161612">` +
            `<span class="deck-screen">` +
            `<span class="mon-row"><span class="mon-key">CPU</span><span class="mon-val">--%</span></span>` +
            `<span class="mon-row"><span class="mon-key">RAM</span><span class="mon-val">--%</span></span>` +
            `</span></span>`;
          return;
        }
        html += `<span class="deck-btn${sizeCls}${darkCls}" style="--key-color:${esc(b.color)}">` +
          `<span class="deck-screen"><span class="deck-icon">${esc(b.icon)}</span>` +
          `<span class="deck-label">${esc(b.label)}</span></span></span>`;
      });
    }
    html += '</div>';
    html += `<div class="pv-footer"><span>● TERHUBUNG</span><span>${time}</span></div>`;
    previewContent.innerHTML = html;
  }

  // ---------- Render: inspector ----------
  function fieldHtml(label, control, hint) {
    return `<div class="field"><label>${label}</label>${control}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  }

  function inputHtml(field, value, opts) {
    opts = opts || {};
    const attrs = [`data-field="${field}"`, `value="${esc(value)}"`];
    if (opts.placeholder) attrs.push(`placeholder="${esc(opts.placeholder)}"`);
    if (opts.type) attrs.push(`type="${opts.type}"`);
    if (opts.list) attrs.push(`list="${opts.list}"`);
    return `<input ${attrs.join(' ')}>`;
  }

  function textareaHtml(field, value, placeholder) {
    return `<textarea data-field="${field}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
  }

  function selectHtml(field, value, options) {
    return `<select data-field="${field}">` + options.map((o) =>
      `<option value="${esc(o.id)}"${o.id === value ? ' selected' : ''}>${esc(o.label)}</option>`).join('') + '</select>';
  }

  function checkboxHtml(field, checked, label) {
    return `<label class="check-row"><input type="checkbox" data-field="${field}"${checked ? ' checked' : ''}> <span>${esc(label)}</span></label>`;
  }

  function actionFieldsHtml(action, prefix) {
    const a = action || {};
    const p = prefix || 'action.';
    switch (a.type) {
      case 'hotkey':
        return fieldHtml('Shortcut', inputHtml(p + 'keys', a.keys, { placeholder: 'ctrl+shift+m' }),
          'Gabungkan tombol dengan +. Contoh: <b>ctrl+alt+t</b>, <b>win+d</b>, <b>playpause</b>, <b>volumeup</b>.' +
          '<div class="chips">' + HOTKEY_CHIPS.map((k) => `<button type="button" class="chip" data-keys="${esc(k)}" data-target="${p}keys">${esc(k)}</button>`).join('') + '</div>') +
          fieldHtml('Fokus jendela (opsional)', inputHtml(p + 'focusWindow', a.focusWindow, { placeholder: 'contoh: Discord' }),
            'Aktifkan jendela dengan judul ini sebelum shortcut dikirim.');

      case 'text':
        return fieldHtml('Teks', textareaHtml(p + 'text', a.text, 'Teks yang akan diketik…')) +
          fieldHtml('Fokus jendela (opsional)', inputHtml(p + 'focusWindow', a.focusWindow, { placeholder: 'contoh: Notepad' }));

      case 'app':
        return fieldHtml('Target', inputHtml(p + 'target', a.target, { placeholder: 'notepad.exe / C:\\app\\app.exe / https://…' }),
          'Bisa nama aplikasi, path lengkap, atau URL.') +
          fieldHtml('Argumen (opsional)', inputHtml(p + 'arguments', a.arguments, { placeholder: '--flag nilai' }));

      case 'command':
        return fieldHtml('Perintah', textareaHtml(p + 'command', a.command, 'rundll32.exe user32.dll,LockWorkStation'),
          'Dijalankan sebagai PowerShell tersembunyi di PC.');

      case 'http':
        return fieldHtml('URL', inputHtml(p + 'url', a.url, { placeholder: 'http://192.168.1.10/api/lamp' })) +
          fieldHtml('Method', selectHtml(p + 'method', a.method || 'GET', [
            { id: 'GET', label: 'GET' }, { id: 'POST', label: 'POST' },
            { id: 'PUT', label: 'PUT' }, { id: 'DELETE', label: 'DELETE' },
          ])) +
          fieldHtml('Headers (JSON, opsional)', textareaHtml(p + 'headers', a.headers, '{"Authorization": "Bearer …"}')) +
          fieldHtml('Body (opsional)', textareaHtml(p + 'body', a.body, '{"on": true}')) +
          fieldHtml('Opsi', checkboxHtml(p + 'ignoreSsl', a.ignoreSsl, 'Abaikan sertifikat SSL (perangkat lokal)'));

      case 'obs':
        return '<div class="field-row">' +
          fieldHtml('Host', inputHtml(p + 'host', a.host || '127.0.0.1')) +
          fieldHtml('Port', inputHtml(p + 'port', a.port || 4455, { type: 'number' })) +
          '</div>' +
          fieldHtml('Password', inputHtml(p + 'password', a.password, { type: 'password' }), 'Diisi jika WebSocket OBS memakai password.') +
          fieldHtml('Request', inputHtml(p + 'requestType', a.requestType, { placeholder: 'ToggleRecord', list: 'obsRequests' }),
            '<datalist id="obsRequests">' + OBS_REQUESTS.map((r) => `<option value="${r}">`).join('') + '</datalist>' +
            'Contoh: ToggleRecord, ToggleStream, SetCurrentProgramScene.') +
          fieldHtml('Request data (JSON, opsional)', textareaHtml(p + 'requestData', a.requestData, '{"sceneName": "Main"}'),
            'Beberapa request butuh data, mis. SetCurrentProgramScene → {"sceneName":"…"}.');

      case 'iot':
        return fieldHtml('URL IOT Hub', inputHtml(p + 'url', a.url, { placeholder: 'http://192.168.1.36:8745' }),
            'Alamat server iot-hub di PC.') +
          fieldHtml('Device ID', inputHtml(p + 'deviceId', a.deviceId, { placeholder: 'lampu-kamar' }),
            'Nama perangkat seperti di <b>config/hub.json</b> milik iot-hub.') +
          fieldHtml('Aksi perangkat', selectHtml(p + 'state', a.state || 'toggle', [
            { id: 'toggle', label: 'Toggle (balik)' },
            { id: 'on', label: 'Nyalakan (on)' },
            { id: 'off', label: 'Matikan (off)' },
          ]));

      case 'delay':
        return fieldHtml('Jeda (ms)', inputHtml(p + 'ms', a.ms || 400, { type: 'number' }), 'Berhenti sejenak sebelum langkah berikutnya.');

      case 'clock':
        return '<div class="hint">Widget jam: menampilkan waktu & tanggal di HP. Tidak bisa ditekan dan tidak memakai ikon.</div>';

      case 'monitor':
        return fieldHtml('Tampilkan', selectHtml(p + 'show', a.show || 'all', [
            { id: 'all', label: 'Semua (CPU, RAM, Disk)' },
            { id: 'cpu', label: 'CPU saja' },
            { id: 'ram', label: 'RAM saja' },
            { id: 'disk', label: 'Disk C: saja' },
          ]),
          'Nilai diambil langsung dari PC yang menjalankan server (diperbarui tiap 2 detik).');

      case 'toggle':
        return '<div class="field"><label>Aksi saat ON</label>' + nestedActionHtml(a.on, p + 'on.', 'ON') + '</div>' +
          '<div class="field"><label>Aksi saat OFF</label>' + nestedActionHtml(a.off, p + 'off.', 'OFF') + '</div>' +
          '<div class="hint">Tekan pertama → ON, tekan lagi → OFF. Indikator hijau tampil di tombol saat ON.</div>';

      case 'sequence':
        return sequenceFieldsHtml(a, p);

      default:
        return '';
    }
  }

  function nestedActionHtml(action, prefix, label) {
    const a = action || { type: 'hotkey' };
    return `<div class="step-card">
      <div class="step-head">
        <span class="step-index">${esc(label)}</span>
        <select class="nested-type" data-prefix="${prefix}">${STEP_TYPES.map((t) =>
          `<option value="${t.id}"${t.id === a.type ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
      </div>
      ${actionFieldsHtml(a, prefix)}
    </div>`;
  }

  function holdActionHtml(button) {
    if (!button.actionHold) {
      return '<div class="field"><button type="button" class="add-hold-btn" id="addHoldBtn">+ Aksi saat ditahan (hold)</button></div>';
    }
    const h = button.actionHold;
    return `<div class="field"><label>Aksi saat ditahan</label>
      <div class="hold-card">
        <div class="hold-head">
          <span class="hold-label">HOLD</span>
          <select class="nested-type" data-prefix="actionHold.">${STEP_TYPES.map((t) =>
            `<option value="${t.id}"${t.id === h.type ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
          <button type="button" class="mini-btn danger" id="removeHoldBtn" title="Hapus">✕</button>
        </div>
        ${actionFieldsHtml(h, 'actionHold.')}
      </div></div>`;
  }

  function sequenceFieldsHtml(action, prefix) {
    const steps = Array.isArray(action.steps) ? action.steps : [];
    let html = '<div class="field"><label>Langkah</label><div class="step-list">';
    steps.forEach((step, i) => {
      const stepPrefix = prefix + 'steps.' + i + '.';
      html += `<div class="step-card">
        <div class="step-head">
          <span class="step-index">${String(i + 1).padStart(2, '0')}</span>
          <select class="step-type" data-index="${i}">${STEP_TYPES.map((t) =>
            `<option value="${t.id}"${t.id === step.type ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
          <button type="button" class="mini-btn" data-step-up="${i}" title="Naik"${i === 0 ? ' disabled' : ''}>↑</button>
          <button type="button" class="mini-btn" data-step-down="${i}" title="Turun"${i === steps.length - 1 ? ' disabled' : ''}>↓</button>
          <button type="button" class="mini-btn danger" data-step-remove="${i}" title="Hapus">✕</button>
        </div>
        ${actionFieldsHtml(step, stepPrefix)}
      </div>`;
    });
    html += '</div>';
    html += '<button type="button" class="add-step-btn" id="addStepBtn">+ Tambah Langkah</button></div>';
    return html;
  }

  function renderInspector() {
    const { button } = selected();
    if (!button) {
      inspector.innerHTML = '<p class="inspector-empty">Pilih tombol di grid, atau tekan + untuk menambah tombol baru.</p>';
      return;
    }

    const action = button.action || { type: 'hotkey' };

    let html = '';
    html += fieldHtml('Label', inputHtml('label', button.label, { placeholder: 'Nama tombol' }));
    html += fieldHtml('Ikon', inputHtml('icon', button.icon, { placeholder: '🎤' }) +
      '<div class="icon-picks">' + ICONS.map((i) =>
        `<button type="button" class="icon-pick" data-icon="${i}">${i}</button>`).join('') + '</div>');
    html += fieldHtml('Ukuran', selectHtml('size', button.size || 'normal', SIZES));
    html += fieldHtml('Warna',
      '<div class="swatches">' + PALETTE.map((c) =>
        `<button type="button" class="swatch${c === button.color ? ' active' : ''}" style="background:${c}" data-color="${c}" aria-label="${c}"></button>`).join('') + '</div>' +
      `<div class="color-input-row"><input type="color" id="colorPicker" value="${esc(button.color)}"><input type="text" data-field="color" value="${esc(button.color)}"></div>`);

    html += fieldHtml('Tipe aksi',
      `<select id="actionType">` + ACTION_TYPES.map((t) =>
        `<option value="${t.id}"${t.id === action.type ? ' selected' : ''}>${esc(t.label)}</option>`).join('') + '</select>');

    html += actionFieldsHtml(action);

    html += fieldHtml('Konfirmasi', checkboxHtml('confirm', button.confirm, 'Tekan dua kali sebelum dijalankan'));
    html += holdActionHtml(button);

    html += `<div class="inspector-actions">
      <button class="btn btn-amber btn-small" id="testBtn">▶ Tes</button>
      <button class="btn btn-ghost btn-small" id="dupBtn">Duplikat</button>
      <button class="btn btn-danger btn-small" id="delBtn">Hapus</button>
    </div>`;

    inspector.innerHTML = html;
    attachInspectorEvents(button);
  }

  function attachInspectorEvents(button) {
    const page = currentPage();

    const typeSel = $('#actionType');
    if (typeSel) {
      typeSel.addEventListener('change', () => {
        button.action = { ...ACTION_DEFAULTS[typeSel.value] };
        if (button.action.type === 'sequence') button.action.steps = [];
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    }

    inspector.querySelectorAll('[data-icon]').forEach((el) => {
      el.addEventListener('click', () => {
        button.icon = el.dataset.icon;
        const input = inspector.querySelector('[data-field="icon"]');
        if (input) input.value = button.icon;
        renderGrid();
        scheduleSave();
      });
    });

    inspector.querySelectorAll('[data-color]').forEach((el) => {
      el.addEventListener('click', () => {
        button.color = el.dataset.color;
        inspector.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === el));
        const picker = $('#colorPicker');
        if (picker) picker.value = button.color;
        const text = inspector.querySelector('[data-field="color"]');
        if (text) text.value = button.color;
        renderGrid();
        scheduleSave();
      });
    });

    const picker = $('#colorPicker');
    if (picker) {
      picker.addEventListener('input', () => {
        button.color = picker.value;
        const text = inspector.querySelector('[data-field="color"]');
        if (text) text.value = picker.value;
        renderGrid();
        scheduleSave();
      });
    }

    inspector.querySelectorAll('[data-keys]').forEach((el) => {
      el.addEventListener('click', () => {
        const target = el.dataset.target;
        setPath(button, target, el.dataset.keys);
        const input = inspector.querySelector(`[data-field="${target}"]`);
        if (input) input.value = el.dataset.keys;
        scheduleSave();
      });
    });

    // Sequence step controls
    inspector.querySelectorAll('.step-type').forEach((el) => {
      el.addEventListener('change', () => {
        const i = Number(el.dataset.index);
        button.action.steps[i] = { ...ACTION_DEFAULTS[el.value] };
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    });

    inspector.querySelectorAll('[data-step-up]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.dataset.stepUp);
        if (i <= 0) return;
        const steps = button.action.steps;
        [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
        renderInspector();
        scheduleSave();
      });
    });

    inspector.querySelectorAll('[data-step-down]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.dataset.stepDown);
        const steps = button.action.steps;
        if (i >= steps.length - 1) return;
        [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
        renderInspector();
        scheduleSave();
      });
    });

    inspector.querySelectorAll('[data-step-remove]').forEach((el) => {
      el.addEventListener('click', () => {
        const i = Number(el.dataset.stepRemove);
        button.action.steps.splice(i, 1);
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    });

    const addStep = $('#addStepBtn');
    if (addStep) {
      addStep.addEventListener('click', () => {
        button.action.steps.push({ ...ACTION_DEFAULTS.hotkey });
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    }

    // Nested action type selects (toggle ON/OFF, hold)
    inspector.querySelectorAll('.nested-type').forEach((el) => {
      el.addEventListener('change', () => {
        const prefix = el.dataset.prefix;
        setPath(button, prefix.slice(0, -1), { ...ACTION_DEFAULTS[el.value] });
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    });

    const addHold = $('#addHoldBtn');
    if (addHold) {
      addHold.addEventListener('click', () => {
        button.actionHold = { ...ACTION_DEFAULTS.hotkey };
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    }

    const removeHold = $('#removeHoldBtn');
    if (removeHold) {
      removeHold.addEventListener('click', () => {
        delete button.actionHold;
        renderInspector();
        renderGrid();
        scheduleSave();
      });
    }

    const testBtn = $('#testBtn');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        testBtn.textContent = '…';
        try {
          const res = await api('/api/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(button.action),
          });
          if (res.status === 401) return;
          const data = await res.json();
          toast(data.message || (data.ok ? 'Aksi berhasil' : 'Aksi gagal'), !data.ok);
        } catch (err) {
          toast('Gagal mengetes aksi', true);
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = '▶ Tes';
        }
      });
    }

    const dupBtn = $('#dupBtn');
    if (dupBtn) {
      dupBtn.addEventListener('click', () => {
        const copy = JSON.parse(JSON.stringify(button));
        copy.id = uid('btn');
        copy.label = button.label + ' (copy)';
        page.buttons.push(copy);
        state.buttonId = copy.id;
        renderPages();
        renderGrid();
        renderInspector();
        scheduleSave();
      });
    }

    const delBtn = $('#delBtn');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        if (!confirm(`Hapus tombol "${button.label}"?`)) return;
        page.buttons = page.buttons.filter((b) => b.id !== button.id);
        state.buttonId = page.buttons[0] ? page.buttons[0].id : null;
        renderPages();
        renderGrid();
        renderInspector();
        scheduleSave();
      });
    }
  }

  // Delegasi input untuk field di inspector
  inspector.addEventListener('input', (e) => {
    const el = e.target;
    const field = el.dataset.field;
    if (!field) return;
    const { button } = selected();
    if (!button) return;
    const value = el.type === 'checkbox' ? el.checked : el.value;
    setPath(button, field, value);
    renderGrid();
    scheduleSave();
  });

  // ---------- Render semua ----------
  function renderAll() {
    renderPages();
    renderGrid();
    renderInspector();
    renderPreview();
  }

  // ---------- Simpan ----------
  function scheduleSave() {
    snapshot();
    setSaveStatus('Menyimpan…', 'saving');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveNow, 500);
  }

  async function saveNow() {
    try {
      const res = await api('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.config),
      });
      if (res.status === 401) { setSaveStatus('Terkunci', 'error'); return; }
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'HTTP ' + res.status);
      if (pendingPin !== null) { setPin(pendingPin); pendingPin = null; }
      setSaveStatus('Tersimpan', 'ok');
    } catch (err) {
      setSaveStatus('Gagal menyimpan', 'error');
      toast('Gagal menyimpan: ' + err.message, true);
    }
  }

  // ---------- Info koneksi ----------
  async function loadInfo() {
    try {
      const res = await fetch('/api/info');
      const info = await res.json();
      const url = `http://${info.ip}:${info.port}/`;
      phoneUrl.textContent = url;
      const link = $('#openPhoneLink');
      if (link) link.href = url;

      const qr = $('#qrImg');
      if (qr) {
        qr.onload = () => { qr.hidden = false; };
        qr.onerror = () => { qr.hidden = true; };
        qr.src = 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(url);
      }
    } catch (err) { /* diam */ }
  }

  // ---------- Header actions ----------
  $('#addPageBtn').addEventListener('click', () => {
    const page = { id: uid('page'), name: 'Halaman ' + (state.config.pages.length + 1), buttons: [] };
    state.config.pages.push(page);
    state.pageId = page.id;
    state.buttonId = null;
    renderAll();
    scheduleSave();
  });

  $('#columnsSelect').addEventListener('change', (e) => {
    const value = Number(e.target.value);
    if (value >= 2) state.config.columns = value;
    else delete state.config.columns;
    renderPreview();
    scheduleSave();
  });

  $('#copyUrlBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(phoneUrl.textContent);
      toast('URL disalin');
    } catch (err) {
      toast('Gagal menyalin', true);
    }
  });

  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);

  $('#previewBtn').addEventListener('click', () => {
    state.previewOpen = !state.previewOpen;
    previewDrawer.hidden = !state.previewOpen;
    renderPreview();
  });
  $('#closePreviewBtn').addEventListener('click', () => {
    state.previewOpen = false;
    previewDrawer.hidden = true;
  });

  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'deck.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  const importFile = $('#importFile');
  $('#importBtn').addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.pages)) throw new Error('Format tidak valid: "pages" tidak ditemukan');
      state.config = data;
      normalizeConfig();
      state.pageId = state.config.pages[0].id;
      state.buttonId = state.config.pages[0].buttons[0] ? state.config.pages[0].buttons[0].id : null;
      renderAll();
      scheduleSave();
      toast('Config diimpor');
    } catch (err) {
      toast('Gagal impor: ' + err.message, true);
    } finally {
      importFile.value = '';
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (!typing && key === 'c' && state.buttonId) {
      const { button } = selected();
      if (button) {
        state.clipboard = JSON.parse(JSON.stringify(button));
        toast('Tombol disalin');
      }
      return;
    }
    if (!typing && key === 'v' && state.clipboard) {
      const page = currentPage();
      if (page) {
        const copy = JSON.parse(JSON.stringify(state.clipboard));
        copy.id = uid('btn');
        copy.label = copy.label + ' (paste)';
        page.buttons.push(copy);
        state.buttonId = copy.id;
        renderPages();
        renderGrid();
        renderInspector();
        scheduleSave();
        toast('Tombol ditempel');
      }
      return;
    }

    if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    else if (key === 's') { e.preventDefault(); clearTimeout(state.saveTimer); saveNow(); }
  });

  // ---------- Init ----------
  async function boot() {
    try {
      const res = await api('/api/config');
      if (res.status === 401) return; // gate PIN tampil
      state.config = await res.json();
    } catch (err) {
      state.config = { port: 8735, pages: [] };
      toast('Tidak bisa memuat config dari server', true);
    }
    normalizeConfig();
    state.pageId = state.config.pages[0].id;
    state.buttonId = state.config.pages[0].buttons[0] ? state.config.pages[0].buttons[0].id : null;
    state.lastSnapshot = JSON.stringify(state.config);
    const cols = $('#columnsSelect');
    cols.value = String(state.config.columns || 0);
    pinField.value = state.config.pin || '';
    renderAll();
    loadInfo();
  }

  pinField.addEventListener('input', () => {
    state.config.pin = pinField.value.trim();
    pendingPin = state.config.pin;
    scheduleSave();
  });

  boot();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
