// ============================================================
// Art kit — your sprites, loaded on demand from the art/ folder.
// Files are found by name (see the sprite checklist): WebP is tried first,
// then PNG. Only the images currently on screen are fetched; anything that
// isn't there yet is skipped and the scene falls back to what does exist
// (older pieces, then the drawn pixel ranger).
// ============================================================

// ?artbase=... lets me test with placeholder sprites from another folder
const ART_BASE = new URLSearchParams(location.search).get('artbase') || 'art/';

// The first six sprites, kept as fallbacks until their replacements arrive.
const ART_LEGACY = {
  legacyRanger: 'art/ranger.png',
  legacyRangerOff: 'art/ranger-off.png',
  legacyPower: 'art/power.webp',
  legacyBeast: 'art/beast.webp',
  legacySword: 'art/sword.png',
};

// Where overlay sprites sit on the 5:6 scene (percent of the scene).
// First guesses; tune these once the real weapon/holster sprites are in.
const WEAPON_PLACE = {
  default: { left: 61, bottom: 29, width: 34, rot: -34, origin: '30% 68%' },
  gun: { left: 54, bottom: 41, width: 22, rot: 0, origin: '50% 50%' },
};
const HOLSTER_PLACE = { left: 55, bottom: 42, width: 16 };

// The aura choices in Customize that have their own art (file art/<name>.webp).
// Backgrounds that are full pictures (file art/<name>.webp), drawn behind everything else.
const BG_ART = {
  city: 'bg-command-outside', 'city-inside': 'bg-command-inside',
  stars: 'bg-stars', metro: 'bg-metro', arena: 'bg-arena', villain: 'bg-villain',
};
const AURA_ART = { glow: 'aura-glow', bolt: 'aura-bolt', legend: 'aura-legend', legend2: 'aura-legend2' };

// Images that decide whether art mode is available at all.
const PRIMARY = ['ranger-tiger-noshield-helmet-on', 'legacyRanger'];

const ArtKit = (() => {
  const imgs = {};   // key -> { im, url }
  const status = {}; // key -> 'loading' | 'missing'
  const recolorCache = {};
  let timer = null;

  function candidates(key) {
    return ART_LEGACY[key] ? [ART_LEGACY[key]] : [`${ART_BASE}${key}.webp`, `${ART_BASE}${key}.png`];
  }

  function tryLoad(urls) {
    return urls.reduce((p, u) => p.then((found) => found || new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve({ im, url: u });
      im.onerror = () => resolve(null);
      im.src = u;
    })), Promise.resolve(null));
  }

  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (typeof render === 'function' && typeof state !== 'undefined' && state.activeTab === 'quest') render();
    }, 60);
  }

  function request(key) {
    if (imgs[key] || status[key]) return;
    status[key] = 'loading';
    tryLoad(candidates(key)).then((found) => {
      if (found) { imgs[key] = found; delete status[key]; } else status[key] = 'missing';
      scheduleRender();
    });
  }

  // First loaded key wins. 'wait' = a better candidate is still loading; null = none exist.
  function pick(keys) {
    for (const k of keys) {
      if (imgs[k]) return k;
      request(k);
      if (status[k] === 'loading') return 'wait';
    }
    return null;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  // keep the art's shading: scale the target color by the pixel's lightness
  function tint(target, l, ref) {
    const f = l / ref;
    return target.map((c) => {
      const v = f <= 1 ? c * f : c + (255 - c) * Math.min(1, (f - 1) * 0.7);
      return Math.max(0, Math.min(255, Math.round(v)));
    });
  }

  // Metallic finish (a polished-metal light ramp) for gold and silver suits and every trim except graphite and onyx, which stay matte (gunmetal is metallic).
  const METAL_SUIT = new Set(['#b9c2c8', '#cc9a1a']);
  const METAL_TRIM = new Set(['#f2c14e', '#f4f6f7', '#cfd6dc', '#4b5864', '#111417', '#b08040', '#c8603c', '#e3ebf2',
    '#e0902a', '#2fb5a8', '#ffd84a', '#8fd8f0', '#3fd08a', '#ff7a1a', '#e0a48a', '#2e8bff', '#b3122a']);
  const CHROME = '#e3ebf2'; // mirror metal: deeper cool shadows, harder bands, pure white highlights

  // Recolors one picture's pixels in place (ImageData holding a single sprite).
  function recolorPixels(data, key, suitHex, trimHex, accentHex) {
    const keepSuit = suitHex === '#14a85f';
    const keepTrim = trimHex === '#f2c14e';
    const metalSuit = METAL_SUIT.has(suitHex), metalTrim = METAL_TRIM.has(trimHex), metalAccent = !!accentHex && METAL_TRIM.has(accentHex);
    const d = data.data;
    const suit = hexToRgb(suitHex), trim = hexToRgb(trimHex), accent = accentHex ? hexToRgb(accentHex) : null;
    const W = data.width;
    // trim 2 leaves some white alone: with the helmet off the face area (skin, eyes, teeth),
    // with the helmet on the white mouthpiece
    // Poses holding a weapon (and the Battlizers) carry their own head position in SHEET_GEO (fractions of the cell).
    const geo = typeof SHEET_GEO !== 'undefined' ? SHEET_GEO[key] : null;
    const box = (f) => f ? { x0: f[0] * W, y0: f[1] * data.height, x1: f[2] * W, y1: f[3] * data.height } : null;
    const faceBox = geo ? box(geo.face) : null;
    const faceRows = !geo && /helmet-off$|^legacyRangerOff$/.test(key) ? Math.round(data.height * 0.21) : 0;
    const inFace = (x, y) => faceBox ? x >= faceBox.x0 && x <= faceBox.x1 && y >= faceBox.y0 && y <= faceBox.y1 : y < faceRows;
    const mouth = geo ? box(geo.mouth) : /helmet-on$|^legacyRanger$/.test(key)
      ? { x0: W * 0.44, x1: W * 0.58, y0: data.height * 0.125, y1: data.height * 0.17 } : null;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    // Metal finish: the art's own light and shade is pushed through a steep dark -> color -> bright ramp
    // (deep shadows, a hot near-white highlight, a slight diagonal banding), which reads as polished metal.
    // `shade` = the pixel's lightness relative to the lightness that should come out as the plain color
    // White and black are glossy rather than metallic: soft shadows, a broad body, a crisp highlight, no banding.
    const metalize = (base, shade, x, y) => {
      const white = base[0] > 235 && base[1] > 235 && base[2] > 235;
      if (white || base[0] + base[1] + base[2] < 90) { // white or black gloss
        let g = white ? clamp01(0.62 + (shade - 1) * 1.1) : clamp01(0.4 + (shade - 0.85) * 1.7);
        g = g * g * (3 - 2 * g);
        const shadow = base.map((v) => v * (white ? 0.6 : 0.5));
        const [gf, gt, gk] = g < 0.5 ? [shadow, base, g * 2] : [base, white ? [255, 255, 255] : [205, 212, 220], (g - 0.5) * 2];
        return gf.map((v, k) => Math.round(v + (gt[k] - v) * gk));
      }
      if (base[0] === 227 && base[1] === 235 && base[2] === 242) { // chrome
        let c = clamp01(0.5 + (shade - 1) * 0.85);
        c = c * c * (3 - 2 * c);
        c = c * c * (3 - 2 * c);
        c = clamp01(c + Math.sin((x + y * 0.7) / W * 30) * 0.1);
        const [cf, ct, ck] = c < 0.5 ? [[22, 32, 46], base, c * 2] : [base, [255, 255, 255], (c - 0.5) * 2];
        return cf.map((v, k) => Math.round(v + (ct[k] - v) * ck));
      }
      let t = clamp01(0.5 + (shade - 1) * 0.6);
      t = t * t * (3 - 2 * t);
      t = t * t * (3 - 2 * t); // twice: more contrast between the dark and bright bands
      t = clamp01(t + Math.sin((x + y * 0.7) / W * 22) * 0.05);
      const dark = base.map((v) => v * 0.3);
      const hi = base.map((v) => v + (255 - v) * 0.82);
      const [from, to, f] = t < 0.5 ? [dark, base, t * 2] : [base, hi, (t - 0.5) * 2];
      return from.map((v, k) => Math.round(v + (to[k] - v) * f));
    };
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);
      let out = null;
      if (!keepSuit && h >= 75 && h <= 175 && s > 0.25 && l < 0.7) {
        out = tint(suit, l, 0.27);
        if (metalSuit) out = metalize(suit, l / 0.27, (i / 4) % W, Math.floor(i / 4 / W));
      } else {
        // Gold trim vs white: judged by how colorful the pixel is (HSL saturation is unreliable near white),
        // and blended across the in-between pixels so the two recolors never leave blotchy edges.
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const px = i / 4, y = Math.floor(px / W), x = px % W;
        // hue 26+ catches the dark orange-ish shading of the gold; skin-orange hues (below 36) are skipped in the face area
        const face = inFace(x, y);
        const wGold = h >= 26 && h <= 58 && l > 0.2 && (h >= 36 || !face) ? clamp01((chroma - 30) / 40) : 0;
        const inMouth = mouth && x >= mouth.x0 && x <= mouth.x1 && y >= mouth.y0 && y <= mouth.y1;
        const canAccent = accent && l > 0.58 && chroma < 70 && !face && !inMouth;
        let tOut = wGold > 0 ? (keepTrim ? [r, g, b] : tint(trim, l, 0.5)) : null;
        let aOut = canAccent ? tint(accent, l, 0.92) : [r, g, b];
        if (tOut && metalTrim) tOut = metalize(trim, l / 0.5, x, y);
        if (canAccent && metalAccent) aOut = metalize(accent, l / 0.92, x, y);
        if (wGold >= 1) out = tOut;
        else if (wGold > 0) out = aOut.map((v, k) => Math.round(v + (tOut[k] - v) * wGold));
        else if (canAccent) out = aOut;
      }
      if (out) { d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; }
    }
  }

  function recolored(key, suitHex, trimHex, accentHex = null) {
    const rec = imgs[key];
    if (!rec) return '';
    const ck = `${key}|${suitHex}|${trimHex}|${accentHex || ""}`;
    if (recolorCache[ck]) return recolorCache[ck];
    const im = rec.im;
    // big sprites are only shown a few hundred pixels tall, so recolor a smaller copy (faster on phones)
    const scale = Math.min(1, 900 / im.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    recolorPixels(data, key, suitHex, trimHex, accentHex);
    ctx.putImageData(data, 0, 0);
    const url = c.toDataURL('image/png');
    recolorCache[ck] = url;
    return url;
  }

  // ---- animated rangers: a sprite sheet of the GIF's frames (SHEET.cols x SHEET.rows cells, played in order) ----
  // The standing rangers are 360x540 cells; weapon poses and Battlizers have their own cell size and window (see js/sheetgeo.js).
  const SHEET = { cols: 8, rows: 5, cw: 360, ch: 540 };
  const sheetGeo = (key) => (typeof SHEET_GEO !== 'undefined' ? SHEET_GEO[key] : null) || null;
  const isSheet = (rec, key) => !!rec && (sheetGeo(key)
    ? rec.im.naturalWidth % SHEET.cols === 0 && rec.im.naturalHeight % SHEET.rows === 0
    : rec.im.naturalWidth === SHEET.cols * SHEET.cw && rec.im.naturalHeight === SHEET.rows * SHEET.ch);
  const cellOf = (rec) => ({ cw: rec.im.naturalWidth / SHEET.cols, ch: rec.im.naturalHeight / SHEET.rows });
  // Where a pose's window sits inside the standing ranger's box (640x960 world, feet midpoint at 324,950),
  // shrunk about the feet if it would not fit the scene (wide lances, wings, tall swords).
  function sheetBox(geo) {
    const w = geo.win, AX = 324, FY = 950;
    // geo.fit overrides the shrink-to-fit for a pose that should be bigger and let its edges run off the scene
    const f = geo.fit || Math.min(1, (0.97 * 444) / Math.max(AX - w[0], w[0] + w[2] - AX, 1), 1035 / Math.max(FY - w[1], 1));
    const p = (v) => `${(v * 100).toFixed(3)}%`;
    return `inset:auto;left:${p((AX + (w[0] - AX) * f) / 640)};top:${p((FY + (w[1] - FY) * f) / 960)};width:${p(w[2] * f / 640)};height:${p(w[3] * f / 960)};`;
  }
  const sheetUrls = {}; // recolor key -> blob url once every frame is recolored
  const sheetBusy = {};
  const sheetOrder = [];

  function sheetFor(key, suitHex, trimHex, accentHex) {
    const ck = `${key}|${suitHex}|${trimHex}|${accentHex || ""}|sheet`;
    if (sheetUrls[ck] || sheetBusy[ck]) return sheetUrls[ck] || '';
    sheetBusy[ck] = true;
    // recolor all the frames off the render path, then swap the animated version in
    setTimeout(() => {
      const rec = imgs[key];
      if (!rec) { delete sheetBusy[ck]; return; }
      const c = document.createElement('canvas');
      c.width = rec.im.naturalWidth; c.height = rec.im.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(rec.im, 0, 0);
      const { cw, ch } = cellOf(rec);
      for (let r = 0; r < SHEET.rows; r++) {
        for (let q = 0; q < SHEET.cols; q++) {
          const cell = ctx.getImageData(q * cw, r * ch, cw, ch);
          recolorPixels(cell, key, suitHex, trimHex, accentHex);
          ctx.putImageData(cell, q * cw, r * ch);
        }
      }
      c.toBlob((blob) => {
        delete sheetBusy[ck];
        if (!blob) return;
        sheetUrls[ck] = URL.createObjectURL(blob);
        sheetOrder.push(ck);
        while (sheetOrder.length > 3) { const old = sheetOrder.shift(); URL.revokeObjectURL(sheetUrls[old]); delete sheetUrls[old]; }
        scheduleRender();
      }, 'image/png');
    }, 0);
    return '';
  }

  // The ranger picture: a plain image, or (for animated sheets) the first frame until the full animation is ready.
  function rangerHTML(key, extraClass, suitHex, trimHex, accentHex) {
    const rec = imgs[key];
    if (!isSheet(rec, key)) return `<img class="art-ranger${extraClass}" alt="" src="${recolored(key, suitHex, trimHex, accentHex)}">`;
    const geo = sheetGeo(key);
    const box = geo ? sheetBox(geo) : '';
    const sheet = sheetFor(key, suitHex, trimHex, accentHex);
    const inner = sheet
      ? `<div class="art-sheet" style="${box}${geo ? `animation-duration:${geo.dur}s;` : ''}background-image:url(${sheet})"></div>`
      : `<img class="art-still" alt="" style="${box}" src="${stillOfSheet(key, suitHex, trimHex, accentHex)}">`;
    return `<div class="art-ranger${extraClass}" style="aspect-ratio:${SHEET.cw}/${SHEET.ch}">${inner}</div>`;
  }

  function stillOfSheet(key, suitHex, trimHex, accentHex) {
    const ck = `${key}|${suitHex}|${trimHex}|${accentHex || ""}|still`;
    if (recolorCache[ck]) return recolorCache[ck];
    const { cw, ch } = cellOf(imgs[key]);
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const ctx = c.getContext('2d');
    ctx.drawImage(imgs[key].im, 0, 0, cw, ch, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch);
    recolorPixels(data, key, suitHex, trimHex, accentHex);
    ctx.putImageData(data, 0, 0);
    return (recolorCache[ck] = c.toDataURL('image/png'));
  }

  function hslToRgb(h, s, l) {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  }

  // Whole-image recolor for effects: swaps the hue to `rgb` and keeps the art's light and shade.
  function tinted(key, rgb) {
    const rec = imgs[key];
    if (!rec) return '';
    const ck = `${key}|all|${rgb.join(',')}`;
    if (recolorCache[ck]) return recolorCache[ck];
    const im = rec.im;
    const scale = Math.min(1, 900 / im.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    const [th, ts] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    const satScale = Math.min(1, ts / 0.7); // pale targets (white, silver) give a pale aura
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 4) continue;
      const [, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      const out = hslToRgb(th, Math.min(1, s * satScale), l);
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
    }
    ctx.putImageData(data, 0, 0);
    const url = c.toDataURL('image/png');
    recolorCache[ck] = url;
    return url;
  }

  // Battlizer aura: only its greens take the suit color; the gold and white stay as drawn.
  function greenTinted(key, rgb) {
    const rec = imgs[key];
    if (!rec) return '';
    const ck = `${key}|green|${rgb.join(',')}`;
    if (recolorCache[ck]) return recolorCache[ck];
    const im = rec.im;
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    const [th, ts] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    const satScale = Math.min(1, ts / 0.7);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 4) continue;
      const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      if (h < 75 || h > 175 || s < 0.2) continue;
      const out = hslToRgb(th, Math.min(1, s * satScale), l);
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
    }
    ctx.putImageData(data, 0, 0);
    return (recolorCache[ck] = c.toDataURL('image/png'));
  }

  const place = (p) => `left:${p.left}%;bottom:${p.bottom}%;width:${p.width}%`
    + (p.rot ? `;transform:rotate(${p.rot}deg);transform-origin:${p.origin}` : '');

  return {
    ready: true,
    init(done) { if (done) done(); },

    // loaded image url for a key (starts loading it if needed); '' until available
    url(key) { request(key); return imgs[key] ? imgs[key].url : ''; },
    has(key) { request(key); return !!imgs[key]; },
    // is any ranger art present at all? (otherwise the drawn ranger is used)
    hasAny() {
      PRIMARY.forEach(request);
      request('aura-powerup'); // warm up the aura bursts so they're ready on first use
      request('aura-super');
      request('aura-battlizer');
      request('aura-superbattlizer');
      return PRIMARY.some((k) => !!imgs[k]);
    },
    // true once we know whether the primary ranger images exist (loaded or confirmed missing)
    settled() {
      PRIMARY.forEach(request);
      return PRIMARY.every((k) => imgs[k] || status[k] === 'missing');
    },

    active(avatar) { return avatar.useArt !== false && this.hasAny(); },

    // Compose the scene. Returns null when no art exists at all (caller falls back
    // to the drawn ranger); returns the frame without a ranger while it is loading.
    // `fx` ('powerup' | 'morph' | 'power' | 'pop') plays a one-shot effect on this render.
    sceneHTML(a, q, fx) {
      const L = q.loadout;
      const suitHex = (SUITS.find((s) => s.id === a.suit) || SUITS[0]).color;
      const trimHex = (TRIMS.find((t) => t.id === a.trim) || TRIMS[0]).color;
      const accentOpt = TRIMS2.find((t) => t.id === a.trim2) || TRIMS2[0];
      const accentHex = accentOpt.color;
      const superOk = L.superOn && modesAvailable(q).includes(L.superMode);
      const helmet = a.morphed !== false ? 'on' : 'off';
      const weapon = L.weaponHeld && L.weapon ? L.weapon : null;
      // warm up this emblem's Battlizer so switching it on isn't interrupted by the picture arriving mid-flash
      if (modesAvailable(q).length && L.superMode) { // same for the chosen super mode and its stand-in picture
        request(`super-${L.superMode}-${weapon || 'unarmed'}`); request(`super-${L.superMode}-unarmed`); request('legacyPower');
        const own = (FORMS.find((f) => f.mode === L.superMode) || {}).weapon;
        if (own) request(`super-${L.superMode}-${own}`);
      }
      if (modesAvailable(q).includes('battlizer')) request(`battlizer-${L.emblem}`);
      if (modesAvailable(q).includes('superbattlizer')) {
        request(`superbattlizer-${L.emblem}`); request(`sbpose-${L.emblem}`); request('aura-sbpose');
      }

      const holsterWanted = !superOk && !!(L.holster && q.owned.blaster);
      // Regular form: a ready-made photo that already holds the weapon / holster is best
      // (nothing floats on top); if it doesn't exist the plain ranger + overlays are used.
      // name = ranger-<emblem>[-noshield][-<weapon>][-holster]-helmet-<on|off>   (no shield: the chest roundel still shows the emblem)
      const baked = {}; // key -> what that image already includes
      let mainKeys;
      const ownWeapon = (typeof FORMS !== 'undefined' && (FORMS.find((f) => f.mode === L.superMode) || {}).weapon) || null;
      // Super Battlizer on: first the pose (hand out, bracer on) with its own aura, then it flashes into the Super Battlizer
      const poseKey = `sbpose-${L.emblem}`;
      const poseOn = fx === 'sbpose' && superOk && L.superMode === 'superbattlizer' && !!imgs[poseKey];
      if (poseOn) {
        mainKeys = [poseKey];
      } else if (superOk) {
        // Battlizer: one armored pose per emblem (it carries that emblem's own weapon)
        // Super Battlizer: superbattlizer-<emblem> (its own pose) until that art exists, the Battlizer pose stands in
        mainKeys = [L.superMode === 'superbattlizer' ? `superbattlizer-${L.emblem}` : null,
          L.superMode === 'battlizer' || L.superMode === 'superbattlizer' ? `battlizer-${L.emblem}` : null,
          `super-${L.superMode}-${weapon || 'unarmed'}`, `super-${L.superMode}-unarmed`,
          // no weapon in hand: the pose with the emblem's own weapon beats the old stand-in
          ownWeapon ? `super-${L.superMode}-${ownWeapon}` : null, 'legacyPower'].filter(Boolean);
      } else {
        mainKeys = [];
        const add = (b, w, h) => {
          const key = ['ranger', b, w, h ? 'holster' : null, `helmet-${helmet}`].filter(Boolean).join('-');
          if (!baked[key]) { baked[key] = { weapon: !!w, holster: !!h }; mainKeys.push(key); }
        };
        const bases = L.shieldOn && q.owned.shield ? [L.emblem, `${L.emblem}-noshield`, 'noshield'] : [`${L.emblem}-noshield`, 'noshield'];
        bases.forEach((b) => {
          if (weapon && holsterWanted) add(b, weapon, true);
          if (weapon) add(b, weapon, false);
          if (holsterWanted) add(b, null, true);
          add(b, null, false);
        });
        mainKeys.push(helmet === 'on' ? 'legacyRanger' : 'legacyRangerOff', 'legacyRanger');
      }
      // ask for the candidates at once instead of one after another, but stop at the first one already loaded
      // (asking for pictures that don't exist yet would re-render the scene and cut a one-shot effect short)
      for (const k of mainKeys) { request(k); if (imgs[k]) break; }
      const main = pick(mainKeys);
      if (main === null) return null;
      const has = (main && baked[main]) || { weapon: false, holster: false };

      const slice = (inner) => `viewBox="0 0 ${GW} ${GH}" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges">${inner}`;
      // power-up aura: the suit color, brightened enough to show on a dark scene, with a pale core
      const mix = (rgb, to, t) => rgb.map((c, i) => Math.round(c + (to[i] - c) * t));
      const suitRgb = hexToRgb(suitHex);
      const lum = (0.299 * suitRgb[0] + 0.587 * suitRgb[1] + 0.114 * suitRgb[2]) / 255;
      const auraRgb = lum < 0.35 ? mix(suitRgb, [255, 255, 255], 0.4) : suitRgb;
      const coreRgb = mix(auraRgb, [255, 255, 255], 0.65);
      const auraVars = `--aura:rgb(${auraRgb});--aura-core:rgb(${coreRgb})`;
      // super mode reuses the power-up flash + charge, with its own wider aura art
      const fxClass = fx ? ' fx-' + fx + (fx === 'superup' || fx === 'battlizerup' || fx === 'superbattlizerup' || fx === 'sbpose' ? ' fx-powerup' : '') : '';
      let html = `<div class="art-scene${fxClass}" style="${auraVars}" role="img" aria-label="Your ranger">`;
      const bgKey = BG_ART[a.background];
      if (bgKey) request(bgKey);
      if (bgKey && imgs[bgKey]) html += `<img class="art-bgimg" alt="" src="${imgs[bgKey].url}">`;
      else html += `<svg class="art-bg" ${slice(pxBackground(bgKey && status[bgKey] === 'loading' ? 'plain' : a.background).svg())}</svg>`;
      // chosen aura: your art (tinted to the suit color) when it exists, the drawn one until then
      const auraKey = AURA_ART[a.aura];
      if (auraKey) request(auraKey);
      if (auraKey && imgs[auraKey]) {
        html += `<img class="art-auraimg aura-img-${a.aura}" alt="" src="${tinted(auraKey, auraRgb)}">`;
      } else if (a.aura && a.aura !== 'none' && a.aura !== 'blaze' && !(auraKey && status[auraKey] === 'loading')) {
        const aura = pxAura(a.aura, suitHex);
        if (aura) html += `<svg class="art-aura aura-pulse" ${slice(aura.svg())}</svg>`;
      }

      // guardian beast / megazord behind
      if (L.beast) {
        const bk = L.beast === 'megazord' ? 'megazord' : L.beast === 'ultra' ? 'ultra-megazord' : `beast-${L.beast}`;
        const bp = pick([bk, L.beast === 'tiger' ? 'legacyBeast' : null].filter(Boolean));
        // beasts and zords wear your suit + trim colors too
        if (bp && bp !== 'wait') html += `<img class="art-beast${L.beast === 'megazord' || L.beast === 'ultra' ? ' art-mega' : ''}" alt="" src="${recolored(bp, suitHex, trimHex)}">`;
      }
      // motorcycle with Battlizer (the emblem's own Battlizer pose stands on its own)
      if (superOk && L.superMode === 'battlizer' && !(imgs[`battlizer-${L.emblem}`] && main === `battlizer-${L.emblem}`)) {
        const bike = pick(['motorcycle']);
        if (bike && bike !== 'wait') html += `<img class="art-bike" alt="" src="${imgs.motorcycle.url}">`;
      }

      // Back to Action: your aura art bursts up behind the ranger (only rendered for that one-shot effect)
      if (fx === 'powerup' && imgs['aura-powerup']) {
        html += `<img class="art-powerup" alt="" src="${tinted('aura-powerup', auraRgb)}">`;
      }
      // Battlizer on: its own ring of green and gold
      if (fx === 'battlizerup' && imgs['aura-battlizer']) {
        html += `<img class="art-superaura" alt="" src="${greenTinted('aura-battlizer', auraRgb)}">`;
      }
      // Super Mode: a ring of green flame (the greens follow the suit color, the gold stays)
      if (fx === 'superup' && imgs['aura-super']) {
        html += `<img class="art-superaura" alt="" src="${greenTinted('aura-super', auraRgb)}">`;
      }
      // the pose's own aura (green flame and lightning), held until the Super Battlizer takes over
      if (poseOn && imgs['aura-sbpose']) {
        html += `<img class="art-superaura art-sbposeaura" alt="" src="${greenTinted('aura-sbpose', auraRgb)}">`;
      }
      // Super Battlizer on: flame and lightning around an emerald
      if (fx === 'superbattlizerup' && imgs['aura-superbattlizer']) {
        html += `<img class="art-superaura" alt="" src="${greenTinted('aura-superbattlizer', auraRgb)}">`;
      }

      // the ranger and what he holds move together (effects on art-figure; the ranger's own idle motion is the GIF frames)
      html += '<div class="art-figure"><div class="art-bob">';
      if (main !== 'wait') {
        const isPower = main === 'legacyPower' || main.startsWith('super-') || main.startsWith('battlizer-') || main.startsWith('superbattlizer-');
        // the super-mode paintings carry their own flames, so they are fitted to the frame's width
        html += rangerHTML(main, (isPower ? ' art-power' : '') + (/^(super-|superbattlizer-)/.test(main) ? ' art-superstill' : ''), suitHex, trimHex, accentHex);
      }

      // holstered blaster + held weapon, only when the ranger photo doesn't already include them
      if (!superOk) {
        if (holsterWanted && !has.holster) {
          const hp = pick(['holster-gun']);
          if (hp && hp !== 'wait') html += `<img class="art-holster" alt="" style="${place(HOLSTER_PLACE)}" src="${imgs['holster-gun'].url}">`;
        }
        if (weapon && !has.weapon) {
          const wp = pick([`weapon-${weapon}`, weapon === 'guardian-blade' ? 'legacySword' : null].filter(Boolean));
          if (wp && wp !== 'wait') html += `<img class="art-weapon" alt="" style="${place(WEAPON_PLACE[weapon] || WEAPON_PLACE.default)}" src="${imgs[wp].url}">`;
        }
      }
      html += '</div></div></div>';
      return html;
    },
  };
})();
