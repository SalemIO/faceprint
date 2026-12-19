/* All three models are embedded. No remote scripts, model downloads or telemetry. */
window.FaceEngine = (() => {
  let preparing;
  const prepare = () => {
    if (preparing) return preparing;
    preparing = (async () => {
      const tf = faceapi.tf;
      try {
        await tf.ready();
      } catch {
        await tf.setBackend('cpu');
        await tf.ready();
      }
      const models = window.FaceprintWeights;
      for (const {
        net,
        specs,
        bytes
      } of models) {
        if (faceapi.nets[net].isLoaded) continue;
        const raw = atob(bytes),
          data = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
        faceapi.nets[net].loadFromWeightMap(tf.io.decodeWeights(data.buffer, specs));
      }
      delete window.FaceprintWeights;
    })().catch(e => {
      preparing = null;
      throw e;
    });
    return preparing;
  };
  function snapshot(source, limit) {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    if (!w || !h) throw new Error('Empty image');
    const c = document.createElement('canvas'),
      k = Math.min(1, limit / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext('2d', {
      willReadFrequently: true
    });
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(source, 0, 0, c.width, c.height);
    return c;
  }
  function crop(c, b) {
    const face = document.createElement('canvas');
    face.width = face.height = 168;
    const ctx = face.getContext('2d');
    ctx.fillStyle = '#19171f';
    ctx.fillRect(0, 0, 168, 168);
    const side = Math.max(b.width, b.height) * 1.17;
    ctx.drawImage(c, b.x + (b.width - side) / 2, b.y + (b.height - side) / 2 - b.height * .04, side, side, 0, 0, 168, 168);
    return face.toDataURL('image/jpeg', .86);
  }
  async function analyze(c, live = false) {
    await prepare();
    const detect = size => faceapi.detectAllFaces(c, new faceapi.TinyFaceDetectorOptions({
      inputSize: size,
      scoreThreshold: live ? .52 : .43
    })).withFaceLandmarks().withFaceDescriptors();
    const run = async () => {
      let found = await detect(512);
      if (!found.length && !live) found = await detect(704);
      return found;
    };
    let output;
    try {
      output = await run();
    } catch (e) {
      if (faceapi.tf.getBackend() === 'cpu') throw e;
      await faceapi.tf.setBackend('cpu');
      await faceapi.tf.ready();
      output = await run();
    }
    return output.filter(f => f.descriptor.length === 128 && f.descriptor.every(Number.isFinite)).map(f => {
      const {
        x,
        y,
        width,
        height
      } = f.detection.box;
      const box = {
        x,
        y,
        width,
        height
      };
      const appearance = window.measureAppearance(c, f.landmarks.positions);
      return {
        descriptor: Array.from(f.descriptor),
        appearance,
        quality: f.detection.score + (appearance.color ? .25 : 0) + (appearance.caution ? 0 : .15) + Math.min(.15, width / 2000),
        box: {
          x: x / c.width,
          y: y / c.height,
          w: width / c.width,
          h: height / c.height
        },
        thumb: () => crop(c, box)
      };
    }).sort((a, b) => a.box.x - b.box.x);
  }
  function distance(a, b) {
    if (!a || !b || a.length !== 128 || b.length !== 128) return Infinity;
    let sum = 0;
    for (let i = 0; i < 128; i++) sum += (a[i] - b[i]) ** 2;
    return Number.isFinite(sum) ? Math.sqrt(sum) : Infinity;
  }
  // No color, name, notes or visible measurements enter the comparison.
  // Reject ambiguous nearest neighbours instead of guessing between profiles.
  function closest(descriptor, profiles, strict = false) {
    let best = null,
      first = Infinity,
      second = Infinity;
    for (const p of profiles) {
      const d = distance(descriptor, p.descriptor);
      if (d < first) {
        second = first;
        first = d;
        best = p;
      } else if (d < second) second = d;
    }
    return first <= (strict ? .39 : .46) && second - first >= (strict ? .085 : .065) ? best : null;
  }
  return {
    snapshot,
    prepare,
    analyze,
    closest,
    distance
  };
})();

// Store only profiles explicitly saved in the current browser.
window.ProfileStore = (() => {
  let db,
    mode = 'none';
  const key = 'faceprint.profiles.v1';
  const records = () => JSON.parse(localStorage.getItem(key) || '[]');
  async function init() {
    // Keep using the fallback if it already holds profiles.
    try {
      if (records().length > 0) {
        mode = 'local';
        return all();
      }
    } catch {}
    try {
      db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('FaceprintOffline', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('profiles', {
          keyPath: 'id'
        });
        req.onerror = () => reject(req.error || Error('Storage blocked'));
        req.onblocked = () => reject(Error('Storage blocked'));
        req.onsuccess = () => resolve(req.result);
      });
      mode = 'db';
    } catch {
      try {
        localStorage.setItem(key + '.probe', '1');
        localStorage.removeItem(key + '.probe');
        mode = 'local';
      } catch {
        mode = 'none';
      }
    }
    if (mode === 'none') throw Error('Storage unavailable');
    return all();
  }
  function transaction(action, item) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('profiles', action === 'getAll' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('profiles');
      const op = item === undefined ? store[action]() : store[action](item);
      tx.oncomplete = () => resolve(op.result);
      tx.onerror = tx.onabort = () => reject(tx.error || Error('Storage unavailable'));
    });
  }
  async function all() {
    return mode === 'db' ? transaction('getAll') : mode === 'local' ? records() : [];
  }
  async function change(action, data) {
    if (mode === 'db') return transaction(action, data);
    if (mode !== 'local') throw Error('Storage unavailable');
    let items = action === 'clear' ? [] : records().filter(p => p.id !== (action === 'put' ? data.id : data));
    if (action === 'put') items.push(data);
    localStorage.setItem(key, JSON.stringify(items));
  }
  return {
    init,
    all,
    save: p => change('put', p),
    remove: id => change('delete', id),
    clear: () => change('clear')
  };
})();
