(() => {
  'use strict';

  const $ = id => document.getElementById(id),
    engine = window.FaceEngine,
    store = window.ProfileStore;
  const svg = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
  const show = (id, value = true) => $(id).hidden = !value;
  const on = (id, fn) => $(id).onclick = fn;
  const state = {
    mode: 'idle',
    profiles: [],
    items: [],
    sequence: 0,
    epoch: 0,
    storage: false,
    strict: false,
    rear: false,
    mirror: true
  };
  const storageNotice = location.hostname === 'salemio.github.io'
    ? ' Other pages on salemio.github.io can access saved profiles. Use the fictional sample for this demo.'
    : '';
  const byId = id => state.profiles.find(p => p.id === id);
  const profileFor = item => item.profileId && byId(item.profileId);
  const titleFor = item => profileFor(item)?.name || 'Face ' + item.n;
  const uid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  let media = null,
    timer,
    toastTimer,
    visibleBoxes = [],
    loaded = false;
  const live = () => state.mode === 'live' || state.mode === 'starting';
  const dialog = $('dialog');
  function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    show('toast');
    toastTimer = setTimeout(() => show('toast', false), 4300);
  }
  function modal(title, html) {
    $('dialogTitle').textContent = title;
    $('dialogBody').innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    $('dialogBody').querySelector('[data-focus]')?.focus();
  }
  function close() {
    dialog.close();
  }
  on('closeDialog', close);
  dialog.addEventListener('click', e => {
    if (e.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
    }
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) $('dialogBody').replaceChildren();
  });
  function msg(message = '') {
    $('stageMessage').textContent = message;
    show('stageMessage', !!message);
  }
  function status(text, mode = '') {
    $('status').textContent = text;
    $('status').dataset.state = mode;
  }
  function setView(mode) {
    state.mode = mode;
    const camera = live(),
      photo = mode === 'photo' || mode === 'sample';
    const loading = mode === 'starting' || mode === 'processing';
    show('standby', mode !== 'live' && !photo);
    show('video', mode === 'live');
    show('photo', photo);
    $('start').innerHTML = camera ? svg('stop') + (mode === 'starting' ? 'Cancel' : 'Stop camera') : svg('video') + 'Start camera';
    $('start').className = camera ? 'danger' : 'primary';
    $('start').disabled = mode === 'processing';
    $('upload').disabled = camera || loading;
    $('sample').disabled = camera || loading;
    show('repeatSample', mode === 'sample');
    show('reset', !camera && !loading && (photo || state.items.length || mode === 'error' || mode === 'stopped'));
    $('waiting').classList.toggle('busy', loading);
    if (mode === 'idle' || mode === 'error' || mode === 'stopped') status('Camera off');else if (mode === 'starting') status('Starting camera', 'busy');else if (mode === 'processing') status('Scanning photo', 'busy');else if (mode === 'live') status('Live camera', 'live');else status(mode === 'sample' ? 'Sample photo' : 'Photo', 'image');
    waiting();
  }
  function waiting() {
    const [title, text] = {
      idle: ['Waiting for a face', 'Start the camera or upload a photo to see face details here.'],
      starting: ['Starting the camera', 'Allow camera access in your browser to begin.'],
      live: ['Looking for faces', 'Face the camera in even light. Keep your whole face in view.'],
      processing: ['Scanning photo', 'Finding faces and comparing them with your saved profiles.'],
      photo: ['No faces found', 'Try a brighter, closer photo with faces looking forward.'],
      sample: ['No faces found', 'Try a different photo with clear, front-facing faces.'],
      stopped: ['Camera stopped', 'Start the camera again or choose a photo.'],
      error: ['Scan unavailable', 'Check the message in the preview, then try again.']
    }[state.mode];
    $('waitTitle').textContent = title;
    $('waitText').textContent = text;
    show('sample', !live() && state.mode !== 'processing' && state.mode !== 'sample');
  }
  function showPreview(large) {
    $('monitor').classList.toggle('large', large);
    $('expand').innerHTML = svg(large ? 'min' : 'max');
    $('expand').title = large ? 'Collapse preview' : 'Expand preview';
    $('expand').setAttribute('aria-label', $('expand').title);
    requestAnimationFrame(drawBoxes);
  }
  on('expand', () => showPreview(!$('monitor').classList.contains('large')));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !dialog.open && $('monitor').classList.contains('large')) showPreview(false);
  });
  function mapBoxes(boxes) {
    visibleBoxes = boxes;
    drawBoxes();
  }
  function drawBoxes() {
    const layer = $('boxes'),
      w = layer.clientWidth,
      h = layer.clientHeight;
    layer.replaceChildren();
    if (!visibleBoxes.length || !w || !h) return;
    const cam = state.mode === 'live',
      sw = cam ? $('video').videoWidth : $('photo').width,
      sh = cam ? $('video').videoHeight : $('photo').height;
    if (!sw || !sh) return;
    const scale = Math.min(w / sw, h / sh),
      dx = (w - sw * scale) / 2,
      dy = (h - sh * scale) / 2;
    const mirror = cam && $('video').classList.contains('mirror');
    for (const {
      item,
      box: b
    } of visibleBoxes) {
      const node = document.createElement('button'),
        tag = document.createElement('b');
      node.className = 'box' + (profileFor(item) ? ' matched' : '');
      const x = mirror ? 1 - b.x - b.w : b.x;
      Object.assign(node.style, {
        left: dx + x * sw * scale + 'px',
        top: dy + b.y * sh * scale + 'px',
        width: b.w * sw * scale + 'px',
        height: b.h * sh * scale + 'px'
      });
      tag.textContent = titleFor(item);
      tag.dir = 'auto';
      if (b.y + b.h > .95) tag.style.bottom = '2px';
      node.append(tag);
      node.setAttribute('aria-label', 'Review ' + titleFor(item));
      node.onclick = () => {
        showPreview(false);
        openItem(item);
      };
      layer.append(node);
    }
  }
  new ResizeObserver(drawBoxes).observe($('stage'));
  function props(a) {
    const color = a.color && /^#[0-9a-f]{6}$/i.test(a.color) ? '<i class="swatch" style="background:' + a.color + '"></i>' + a.color.toUpperCase() : 'Unavailable';
    return '<dl class="props"><div><dt>Skin sample</dt><dd>' + color + '</dd></div><div><dt>Jaw width</dt><dd>' + esc(a.shape.replace(/^Jaw /, '').replace('of width', 'of face width')) + '</dd></div><div><dt>Eye spacing</dt><dd>' + esc(a.eyes) + '</dd></div><div><dt>Mouth width</dt><dd>' + esc(a.mouth) + '</dd></div></dl>' + (a.caution ? '<p class="hint">' + esc(a.caution) + '</p>' : '');
  }
  function picture(src) {
    return typeof src === 'string' && src.startsWith('data:image/jpeg;base64,') ? '<img alt="" class="portrait" src="' + esc(src) + '">' : '';
  }
  function row(src, name, sub, kind = '') {
    return '<div class="row">' + picture(src) + '<div><strong dir="auto">' + esc(name) + '</strong><small class="' + kind + '">' + esc(sub) + '</small></div></div>';
  }
  function renderResults() {
    const count = state.items.length;
    show('waiting', !count);
    show('results', count);
    show('resultFoot', count);
    const label = count + ' ' + (count === 1 ? 'face' : 'faces');
    if ($('faceCount').textContent !== label) $('faceCount').textContent = label;
    const root = $('results'),
      y = root.scrollTop;
    const focused = root.contains(document.activeElement) ? document.activeElement.id : null;
    root.innerHTML = state.items.map(item => {
      const p = profileFor(item),
        matched = !!p;
      const subtitle = matched ? item.saved ? 'Profile saved' : 'Possible match' : item.pending ? 'Check possible match' : 'New face';
      const detail = matched ? p : item;
      return '<article class="result" id="card' + item.n + '">' + row(item.thumb, titleFor(item), subtitle, matched ? 'positive' : 'lilac') + (p?.notes ? '<p class="notes" dir="auto">' + esc(p.notes) + '</p>' : '') + props(detail.appearance) + '<button class="secondary" id="action' + item.n + '">' + (matched ? svg('id') + 'View profile' : item.pending ? svg('results') + 'Review match' : svg('plus') + 'Save profile') + '</button>' + (matched && !item.saved ? '<button class="link recheck" id="different' + item.n + '">Wrong person?</button>' : '') + '</article>';
    }).join('');
    for (const item of state.items) {
      on('action' + item.n, () => openItem(item));
      if ($('different' + item.n)) on('different' + item.n, () => correct(item));
    }
    if (focused) $(focused)?.focus({
      preventScroll: true
    });
    root.scrollTop = y;
    $('resultFoot').textContent = state.items.some(profileFor) ? 'Check suggested matches. Measurements shown for matches come from the saved profile.' : 'Skin color is sampled from the cheeks. Light and camera angle can change these estimates.';
    waiting();
    drawBoxes();
  }
  function openItem(item) {
    if (item.pending && byId(item.candidate)) {
      correct(item);
      return;
    }
    const p = profileFor(item);
    edit(p || null, item);
  }
  function correct(item) {
    const p = profileFor(item) || byId(item.candidate);
    if (!p) return;
    modal('Review match', '<div class="explain">' + row(item.thumb, 'Current scan', 'Detected face') + row(p.thumb, p.name, 'Saved profile') + '<p>If these are different people, separate this scan. The saved profile will stay unchanged.</p></div><div class="actions"><button class="secondary" id="keep">Keep match</button><button class="primary" id="separate">Separate</button></div>');
    on('keep', () => {
      item.pending = false;
      item.profileId = p.id;
      item.repeat = 2;
      close();
      renderResults();
    });
    on('separate', () => {
      item.pending = false;
      item.rejected = true;
      item.profileId = null;
      item.saved = false;
      close();
      renderResults();
      edit(null, item);
    });
  }
  function review(matches, cam) {
    const used = new Set(),
      next = [],
      newly = [];
    let changed = false;
    for (const f of matches) {
      const hit = engine.closest(f.descriptor, state.profiles, state.strict);
      const id = hit?.id || null;
      let old = null,
        best = state.strict ? .39 : .45;
      if (cam) for (const entry of state.items) {
        if (used.has(entry)) continue;
        // Never carry a name over to an unmatched face through session tracking.
        if (entry.profileId && entry.profileId !== id) continue;
        if (entry.saved && entry.candidate !== id) continue;
        if (entry.pending && entry.candidate !== id) continue;
        const d = engine.distance(entry.anchor, f.descriptor);
        if (d < best) {
          best = d;
          old = entry;
        }
      }
      if (!old && cam && hit) old = state.items.find(i => !used.has(i) && !i.rejected && i.profileId === id);
      if (!old) {
        old = {
          n: ++state.sequence,
          profileId: null,
          quality: -Infinity,
          anchor: f.descriptor
        };
        newly.push(old);
        changed = true;
      }
      used.add(old);
      if (!old.descriptor || !old.saved && !dialog.open && f.quality > old.quality + .025) {
        old.quality = f.quality;
        old.thumb = f.thumb();
        old.descriptor = f.descriptor;
        old.appearance = f.appearance;
        changed = true;
      }
      if (!old.rejected) {
        old.repeat = id && id === old.candidate ? (old.repeat || 0) + 1 : 1;
        old.candidate = id;
        const pending = !!(cam && id && old.repeat < 2);
        const nextId = pending ? null : id;
        if (old.profileId !== nextId || old.pending !== pending) {
          old.profileId = nextId;
          old.pending = pending;
          changed = true;
        }
      }
      next.push({
        item: old,
        box: f.box
      });
    }
    for (const entry of state.items) if (!used.has(entry)) entry.repeat = 0;
    if (newly.length) state.items.unshift(...newly);
    if (changed) renderResults();
    mapBoxes(next);
  }
  function stopMedia() {
    ++state.epoch;
    clearTimeout(timer);
    if (media) {
      const prior = media;
      media = null;
      prior.getTracks().forEach(t => t.stop());
    }
    $('video').srcObject = null;
    mapBoxes([]);
  }
  function stop(message = '') {
    stopMedia();
    setView('stopped');
    msg(message);
    renderResults();
  }
  function clearScan() {
    stopMedia();
    state.items = [];
    state.sequence = 0;
    $('photo').width = $('photo').height = 0;
    msg();
    setView('idle');
    renderResults();
  }
  function failure(message) {
    stopMedia();
    setView('error');
    msg(message);
    renderResults();
  }
  on('reset', clearScan);
  const ready = store.init().then(records => {
    state.profiles = records;
    state.storage = true;
  }).catch(() => {
    $('storageError').textContent = 'Your browser blocked local storage. You can scan, but profiles cannot be saved. Try opening this page directly in a regular Chrome window.';
    show('storageError');
  }).finally(() => {
    loaded = true;
    renderProfiles();
  });
  async function frame(token) {
    if (token !== state.epoch || !media) return;
    if (dialog.open || $('video').readyState < 2) {
      timer = setTimeout(() => frame(token), 250);
      return;
    }
    const start = performance.now();
    try {
      const c = engine.snapshot($('video'), 1120);
      const found = await engine.analyze(c, true);
      if (token !== state.epoch) return;
      if (!dialog.open) review(found, true);
    } catch (e) {
      if (token === state.epoch) failure('The scanner could not process this frame. Restart the camera or try a photo.');
      return;
    }
    if (token === state.epoch) timer = setTimeout(() => frame(token), Math.max(110, 510 - (performance.now() - start)));
  }
  function mirror() {
    $('video').classList.toggle('mirror', state.mirror && !state.rear);
    drawBoxes();
  }
  async function start() {
    if (live()) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      failure('Camera access is unavailable here. Open Faceprint directly in Chrome or use Upload photo.');
      return;
    }
    const token = ++state.epoch;
    setView('starting');
    msg('Allow camera access to scan.');
    mapBoxes([]);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: {
            ideal: 1280
          },
          height: {
            ideal: 800
          },
          facingMode: {
            ideal: state.rear ? 'environment' : 'user'
          }
        }
      });
      if (token !== state.epoch) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      media = stream;
      stream.getVideoTracks()[0].onended = () => {
        if (token === state.epoch) stop('Camera disconnected.');
      };
      $('video').srcObject = stream;
      mirror();
      msg('Preparing the scanner…');
      await Promise.all([$('video').play(), ready, engine.prepare()]);
      if (token !== state.epoch) return;
      state.items = [];
      state.sequence = 0;
      $('photo').width = $('photo').height = 0;
      msg();
      setView('live');
      renderResults();
      frame(token);
    } catch (e) {
      if (token !== state.epoch) return;
      const text = {
        NotAllowedError: 'Camera access was blocked. Allow it in the browser settings or upload a photo.',
        NotFoundError: 'No camera found. Connect a camera or upload a photo.',
        NotReadableError: 'The camera may be in use. Close other camera apps and try again.'
      };
      failure(text[e.name] || 'Could not start the camera. Try opening this page directly in Chrome or upload a photo.');
    }
  }
  on('start', start);
  async function scanPhoto(file) {
    if (live() || state.mode === 'processing') return;
    if (file && (file.size > 32 * 1024 * 1024 || !/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type) && !(/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name) && !file.type))) {
      notify('Use a JPG, PNG, WebP, AVIF or supported HEIC photo under 32 MB.');
      return;
    }
    clearScan();
    const token = state.epoch;
    setView('processing');
    msg('Finding faces…');
    let uri,
      image = $('demoPhoto'),
      decoded = false;
    try {
      if (file) {
        image = new Image();
        uri = URL.createObjectURL(file);
        image.src = uri;
      }
      await image.decode();
      decoded = true;
      if (token !== state.epoch) return;
      const c = engine.snapshot(image, 1440);
      await ready;
      const found = await engine.analyze(c);
      if (token !== state.epoch) return;
      $('photo').width = c.width;
      $('photo').height = c.height;
      $('photo').getContext('2d').drawImage(c, 0, 0);
      setView(file ? 'photo' : 'sample');
      msg();
      review(found, false);
      if (!found.length) renderResults();
      if (found.length && $('monitor').classList.contains('large')) showPreview(false);
    } catch (e) {
      if (token === state.epoch) failure(decoded ? 'The scanner could not run. Try a recent version of Chrome.' : 'Cannot open this photo. Try a JPG or PNG file.');
    } finally {
      if (uri) URL.revokeObjectURL(uri);
    }
  }
  on('sample', () => scanPhoto(null));
  on('repeatSample', () => scanPhoto(null));
  on('upload', () => $('file').click());
  $('file').onchange = e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) scanPhoto(f);
  };
  $('stage').addEventListener('dragover', e => e.preventDefault());
  $('stage').addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) scanPhoto(file);
  });
  window.addEventListener('pagehide', () => clearScan());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && live()) stop('Camera stopped while the page was hidden.');
  });
  function renderProfiles() {
    const n = state.profiles.length;
    $('profileCount').textContent = n;
    show('profileCount', n > 0);
    $('byline').textContent = n ? n + ' ' + (n === 1 ? 'person' : 'people') + ' saved in this browser.' : 'Manage the people saved in this browser.';
    show('noPeople', !n);
    show('searchBox', n > 0);
    if (!n) $('search').value = '';
    const q = $('search').value.toLocaleLowerCase().trim();
    const list = state.profiles.filter(p => (p.name + ' ' + p.notes).toLocaleLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    show('noMatch', n && !list.length);
    const grid = $('people');
    grid.replaceChildren();
    for (const p of list) {
      const card = document.createElement('button');
      card.className = 'profile row';
      card.innerHTML = picture(p.thumb) + '<div><strong dir="auto">' + esc(p.name) + '</strong><small>Added ' + esc(new Date(p.created).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })) + '</small></div>' + svg('edit');
      card.onclick = () => edit(p);
      grid.append(card);
    }
  }
  function changeTab(profiles) {
    if (profiles && live()) stop();
    if (profiles && state.mode === 'processing') clearScan();
    showPreview(false);
    show('scanner', !profiles);
    show('directory', profiles);
    for (const [id, active] of [['scanTab', !profiles], ['profilesTab', profiles]]) {
      $(id).classList.toggle('selected', active);
      if (active) $(id).setAttribute('aria-current', 'page');else $(id).removeAttribute('aria-current');
    }
    document.title = profiles ? 'Faceprint · Profiles' : 'Faceprint · Face scanner';
    if (profiles) {
      $('search').value = '';
      renderProfiles();
    } else requestAnimationFrame(drawBoxes);
    window.scrollTo(0, 0);
  }
  on('scanTab', () => changeTab(false));
  on('profilesTab', () => changeTab(true));
  $('search').oninput = renderProfiles;
  function add() {
    changeTab(false);
    $('start').focus({
      preventScroll: true
    });
  }
  on('goScan', add);
  on('newScan', add);
  function resync() {
    for (const i of state.items) {
      if (i.profileId && !byId(i.profileId) || i.pending && !byId(i.candidate)) {
        i.pending = false;
        i.saved = false;
        i.profileId = null;
        i.candidate = null;
        i.repeat = 0;
      }
    }
    renderResults();
    renderProfiles();
  }
  function edit(profile, item) {
    const p = profile || item,
      current = !!profile;
    if (!p) return;
    const sample = !!(item && state.mode === 'sample');
    const subtitle = current ? 'Saved in this browser' : sample ? 'Fictional sample face' : 'New face';
    const currentName = current ? p.name : 'Face ' + item.n;
    modal(current ? 'Profile details' : 'Save profile', row(p.thumb, currentName, subtitle) + props(p.appearance) + '<form id="editForm" autocomplete="off"><label for="nameInput">Name <span>· Optional</span></label><input id="nameInput" dir="auto" autocomplete="off" maxlength="70" placeholder="Enter a name or add it later" value="' + esc(current ? p.name : '') + '" ' + (current ? '' : 'data-focus') + '>' + '<label for="notesInput">Notes <span>· Optional</span></label><textarea id="notesInput" dir="auto" rows="2" maxlength="500" placeholder="Add details to remember">' + esc(current ? p.notes : '') + '</textarea>' + (!current && !sample ? '<label class="check"><input type="checkbox" required id="consent">I have permission to save this person’s face and details.</label>' : '') + '<p class="hint">The face sample, matching data and details are stored in this browser.' + storageNotice + ' Measurements are approximate.</p>' + '<p role="alert" class="warn" id="saveError"></p><div class="actions">' + (current ? '<button class="square" type="button" id="remove" aria-label="Delete profile" title="Delete profile">' + svg('bin') + '</button>' : '') + '<button type="button" class="secondary" id="cancel">Cancel</button><button type="submit" id="save" class="primary">' + (current ? 'Save changes' : 'Save profile') + '</button></div></form>');
    if (current) on('remove', () => deletion(p));
    on('cancel', close);
    if (!state.storage) {
      $('saveError').textContent = 'Saving is unavailable. Open this page directly in a regular browser window.';
      $('save').disabled = true;
    }
    $('editForm').onsubmit = async e => {
      e.preventDefault();
      let name = $('nameInput').value.trim();
      if (!name) {
        let index = 1;
        while (state.profiles.some(person => person.id !== profile?.id && person.name === 'Unnamed ' + index)) index++;
        name = 'Unnamed ' + index;
      }
      const record = {
        id: current ? p.id : uid(),
        created: current ? p.created : Date.now(),
        thumb: p.thumb,
        descriptor: p.descriptor,
        appearance: p.appearance,
        name,
        notes: $('notesInput').value.trim()
      };
      const save = $('save');
      save.disabled = true;
      try {
        await store.save(record);
        state.profiles = state.profiles.filter(q => q.id !== record.id).concat(record);
        if (!current && item) {
          item.profileId = record.id;
          item.candidate = record.id;
          item.repeat = 2;
          item.pending = false;
          item.saved = true;
          item.rejected = false;
        }
        if ($('save') === save) close();
        resync();
        notify(current ? 'Profile updated.' : name + ' saved in this browser.');
      } catch {
        if ($('save') === save) {
          $('saveError').textContent = 'Could not save. Check available space and browser storage permissions.';
          save.disabled = false;
        }
      }
    };
  }
  function deletion(profile) {
    const all = !profile;
    modal(all ? 'Delete all profiles?' : 'Delete profile?', '<p>' + (all ? 'This removes all ' + state.profiles.length + ' saved profiles' : 'This removes the name, notes, face sample and matching data for <strong dir="auto">' + esc(profile.name) + '</strong>') + ' from this browser. The current scan will also be cleared. You can’t undo this.</p>' + '<p class="warn" id="deleteError" role="alert"></p><div class="actions"><button id="cancel" class="secondary">Cancel</button><button id="confirmDelete" class="danger">' + (all ? 'Delete all' : 'Delete profile') + '</button></div>');
    on('cancel', close);
    on('confirmDelete', async () => {
      $('confirmDelete').disabled = true;
      try {
        if (all) await store.clear();else await store.remove(profile.id);
        state.profiles = all ? [] : state.profiles.filter(p => p.id !== profile.id);
        clearScan();
        renderProfiles();
        close();
        notify(all ? 'All profiles deleted.' : 'Profile deleted.');
      } catch {
        if ($('deleteError')) {
          $('deleteError').textContent = 'Could not delete. Check browser storage permissions.';
          $('confirmDelete').disabled = false;
        }
      }
    });
  }
  function infoBlock(icon, title, body) {
    return '<div class="row">' + svg(icon) + '<div><h3>' + title + '</h3><p>' + body + '</p></div></div>';
  }
  function instructions() {
    modal('How it works', '<div class="explain">' + infoBlock('video', 'Scan with permission', 'Start your camera or choose a photo. Use even light and keep each face in view. Click a face to review it.') + infoBlock('plus', 'Save a name', 'Select Save profile and enter a name now or later in Profiles. You can stop the camera first. Starting another scan clears temporary faces.') + infoBlock('results', 'Recognize them next time', 'Return to this page in the same browser. Matching profiles appear automatically. Check the photo and choose Wrong person if needed.') + (live() || state.mode === 'processing' ? '<button class="primary" id="done">Got it</button>' : '<button class="primary" id="test">' + svg('picture') + 'Try a sample photo</button>') + '</div>');
    if ($('test')) on('test', () => {
      close();
      scanPhoto(null);
    });else on('done', close);
  }
  function privacy() {
    modal('On-device privacy', '<div class="explain">' + infoBlock('shield', 'Works offline', 'The recognition models are built into Faceprint. Your photos, live video and profile data stay on this device. The camera stops when you leave the scanner.') + infoBlock('lock', 'Your browser stores profiles', 'A saved profile includes a face crop, a numerical face template, measurements, name and notes. Anyone with access to this browser profile may see them. Clearing browser data can erase them.' + storageNotice) + infoBlock('id', 'You control what stays', 'Scan only with permission. Unsaved results disappear when cleared, replaced or closed. Delete one profile in Profiles or remove all in Settings.') + '<button class="secondary" id="done">Close</button></div>');
    on('done', close);
  }
  function settings() {
    modal('Settings', '<form id="options" class="settings">' + '<label for="direction">Preferred camera</label><div class="select"><select id="direction"><option value="front">Front camera</option><option value="rear">Rear camera</option></select>' + svg('chevron') + '</div>' + '<label class="check"><input type="checkbox" id="mirror">Mirror front camera preview</label>' + '<label for="tolerance">Match sensitivity</label><div class="select"><select id="tolerance"><option value="normal">Balanced</option><option value="strict">Strict</option></select>' + svg('chevron') + '</div>' + '<p class="hint">Strict reduces uncertain matches but can miss familiar faces. New settings apply to the next scan.</p>' + '<p class="hint">Check suggested matches yourself. Photos can fool this scanner. Don’t use it for access control or proof of identity.</p>' + '<button type="button" class="link" id="about">About the scanner</button>' + (state.profiles.length ? '<div><button type="button" id="allDelete" class="link warn">Delete all profiles</button></div>' : '') + '<div class="actions"><button type="button" id="cancel" class="secondary">Cancel</button><button class="primary" type="submit">Save settings</button></div></form>');
    $('mirror').checked = state.mirror;
    $('direction').value = state.rear ? 'rear' : 'front';
    $('tolerance').value = state.strict ? 'strict' : 'normal';
    if ($('allDelete')) on('allDelete', () => deletion(null));
    on('about', about);
    on('cancel', close);
    $('options').onsubmit = e => {
      e.preventDefault();
      const config = {
        rear: $('direction').value === 'rear',
        mirror: $('mirror').checked,
        strict: $('tolerance').value === 'strict'
      };
      if (live()) stop('Settings changed. Restart the camera when ready.');
      Object.assign(state, config);
      try {
        localStorage.setItem('faceprint.settings', JSON.stringify(config));
        notify('Settings saved.');
      } catch {
        notify('Settings applied for this session.');
      }
      close();
    };
  }
  function about() {
    modal('About Faceprint', '<div class="explain">' + infoBlock('scan', 'Local recognition', 'Faceprint uses the Tiny Face Detector, 68 landmarks and a 128-value face descriptor from FaceAPI. Close or ambiguous matches can be wrong.') + infoBlock('results', 'Measurements', 'The swatch shows the median colors of two cheek patches, averaged under the current lighting. Jaw width, eye spacing and mouth width are relative to face width. These values vary with pose, light and expression. They are separate from matching.') + infoBlock('picture', 'Sample photo', 'The two adults in the example are fictional. Saving their profiles lets you try a repeat scan.') + '<p class="hint">Built with <a href="https://github.com/vladmandic/face-api" target="_blank" rel="noreferrer">FaceAPI 1.7.15</a> and <a href="https://www.tensorflow.org/js" target="_blank" rel="noreferrer">TensorFlow.js</a>. These links open external websites.</p>' + '<button class="secondary" id="done">Close</button></div>');
    on('done', close);
  }
  on('help', instructions);
  on('privacy', privacy);
  on('settings', settings);
  try {
    const config = JSON.parse(localStorage.getItem('faceprint.settings') || '{}');
    for (const k of ['rear', 'strict', 'mirror']) if (typeof config[k] === 'boolean') state[k] = config[k];
  } catch {}
  window.addEventListener('focus', async () => {
    if (!loaded || !state.storage || dialog.open) return;
    try {
      state.profiles = await store.all();
      resync();
    } catch {}
  });
  setView('idle');
  renderResults();
  window.faceprintReady = ready;
})();
