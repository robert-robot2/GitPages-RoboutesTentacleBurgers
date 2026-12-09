/* ═══════════════════════════════════════════════════════════════
   StarSystemFX — a translucent, animated star system overlay
   that generates a brand-new system every day.
   Roboutes Tentacle Burgers

   Same date = same system for everyone, all day. At midnight
   (visitor's local time) it fades into the next one.

   Put this file in:   wwwroot/js/star-system.js
   Reference it from:  wwwroot/index.html (after blazor.webassembly.js)

   Console / Blazor controls:
     StarSystemFX.toggle()               show / hide everything
     StarSystemFX.toggleInfo()           show / hide the readout panel
     StarSystemFX.setOpacity(0.4)        0 – 1
     StarSystemFX.preview('2026-12-25')  see any day's system
     StarSystemFX.today()                back to today's system
   ═══════════════════════════════════════════════════════════════ */
(function () {
    'use strict';
    if (window.StarSystemFX) return;
    /*
        const cv = document.getElementById('nova');
        if (!cv) return;
    const ctx = cv.getContext('2d');
    */
    // ─── Tweak these ───────────────────────────────────────────────
    const CONFIG = {
        opacity: 0.6,             // overall see-through-ness of the overlay
        blend: 'screen',          // 'screen' = dark parts vanish, only light shows. 'normal' to disable
        zIndex: 1,                // under your Christmas lights (60) and mouse trail (9999)
        showInfo: true,           // the little readout panel, bottom-right
        themeTint: true,          // tint one nebula cloud with your --primary-color theme
        centerWide: [0.64, 0.55], // system centre on desktop (fraction of screen width, height)
        centerNarrow: [0.5, 0.5], // system centre on phones
        innerPeriodSec: [18, 40], // seconds for the innermost planet to orbit once
        bgStars: 380,             // background stars (per 1080p screen)
        twinkleStars: 60,
        maxDpr: 1.5               // caps resolution on high-DPI screens to save GPU
    };
    // ───────────────────────────────────────────────────────────────

    const TAU = Math.PI * 2;
    const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    const store = {
        get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) { /* storage blocked */ } }
    };

    // ═══════════════════ SEEDED RANDOM ════════════════════════════
    function hash(str) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    function rng(key) {
        let a = hash(key);
        const f = () => {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        return {
            f,
            range: (lo, hi) => lo + f() * (hi - lo),
            int: (lo, hi) => Math.floor(lo + f() * (hi - lo + 1)),
            pick: arr => arr[Math.floor(f() * arr.length)],
            chance: p => f() < p,
            weighted(list) {
                let tot = 0; for (const x of list) tot += x.w;
                let r = f() * tot;
                for (const x of list) { r -= x.w; if (r < 0) return x; }
                return list[list.length - 1];
            }
        };
    }

    function dateKey(d = new Date()) {
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }

    // ═══════════════════ COLOUR HELPERS ═══════════════════════════
    function hexRgb(hex) {
        let h = String(hex).trim().replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        if (!/^[0-9a-f]{6}$/i.test(h)) return null;
        const n = parseInt(h, 16);
        return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    }
    function hexA(hex, a) { return `rgba(${hexRgb(hex) || '255,255,255'},${a})`; }
    function hslRgb(h, s, l) {
        h = ((h % 360) + 360) % 360 / 360;
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        const c = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
        return [c(h + 1 / 3), c(h), c(h - 1 / 3)].map(v => Math.round(v * 255)).join(',');
    }
    function themeRgb() {
        try {
            const v = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim();
            if (!v) return null;
            if (v.startsWith('#')) return hexRgb(v);
            const m = v.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
            return m ? `${m[1]},${m[2]},${m[3]}` : null;
        } catch (e) { return null; }
    }

    // ═══════════════════ THE UNIVERSE'S PARTS LIST ════════════════
    // hz = where the habitable zone sits (0 = star, 1 = outermost orbit)
    const CLASSES = [
        { c: 'O', w: 1, rgb: '155,176,255', r: 2.0, t: [30000, 45000], hz: 0.80 },
        { c: 'B', w: 3, rgb: '170,191,255', r: 1.7, t: [10000, 30000], hz: 0.70 },
        { c: 'A', w: 6, rgb: '202,215,255', r: 1.4, t: [7500, 10000], hz: 0.58 },
        { c: 'F', w: 10, rgb: '248,247,255', r: 1.2, t: [6000, 7500], hz: 0.48 },
        { c: 'G', w: 16, rgb: '255,236,180', r: 1.05, t: [5200, 6000], hz: 0.40 },
        { c: 'K', w: 22, rgb: '255,200,140', r: 0.9, t: [3700, 5200], hz: 0.32 },
        { c: 'M', w: 30, rgb: '255,150,90', r: 0.72, t: [2400, 3700], hz: 0.24 }
    ];

    const PT = {
        lava: { name: 'Lava world', cols: ['#ff6a3d', '#c43b16', '#ff9350'], size: [5, 9] },
        rocky: { name: 'Rocky', cols: ['#a08b7a', '#8f8a86', '#b8a27f'], size: [5, 9] },
        desert: { name: 'Desert', cols: ['#e0b36a', '#c9904c', '#ecc98a'], size: [6, 10] },
        ocean: { name: 'Ocean world', cols: ['#3a8dff', '#2a6fd6', '#45b0ff'], size: [6, 11] },
        ice: { name: 'Ice world', cols: ['#d8f3ff', '#a9d8f0', '#c4e4ff'], size: [5, 9] },
        gas: { name: 'Gas giant', cols: ['#e8b27a', '#c98b5a', '#f2d4a8', '#d9a066'], size: [15, 24], giant: true, bands: true },
        icegiant: { name: 'Ice giant', cols: ['#7fd3e8', '#4aa3c8', '#9ee6f0'], size: [12, 17], giant: true, bands: true }
    };

    const SYL = ['vor', 'tal', 'kes', 'ar', 'on', 'ix', 'dra', 'mel', 'zan', 'qua', 'thu', 'rin',
        'sol', 'vex', 'ka', 'lu', 'nor', 'phe', 'ry', 'os', 'ae', 'gal', 'tor', 'yss', 'cy', 'bel'];

    function makeName(R) {
        let s = '';
        const n = R.int(2, 3);
        for (let i = 0; i < n; i++) s += R.pick(SYL);
        s = s[0].toUpperCase() + s.slice(1);
        const suffix = R.weighted([
            { w: 3, v: '' }, { w: 2, v: ' Prime' }, { w: 3, v: ' ' + R.int(2, 99) },
            { w: 2, v: '-' + String.fromCharCode(65 + R.int(0, 25)) + R.int(1, 9) }
        ]).v;
        return s + suffix;
    }

    // ═══════════════════ GENERATE A SYSTEM FROM A DATE ════════════
    function generate(key) {
        const R = rng('RTB-' + key);
        const cls = R.weighted(CLASSES);
        const sub = R.int(0, 9);
        const temp = Math.round(R.range(cls.t[0], cls.t[1]) / 10) * 10;
        const name = makeName(R);

        // Where it is in the sky + how far away (log-spread 1.5 – 600 parsecs)
        const distPc = Math.exp(R.range(Math.log(1.5), Math.log(600)));
        const raH = R.range(0, 24);
        const decDeg = Math.asin(R.range(-1, 1)) * 180 / Math.PI;   // uniform over the sphere
        const rv = R.range(-90, 90);                                  // radial velocity, km/s
        const ra = raH * 15 * Math.PI / 180, de = decDeg * Math.PI / 180;
        const xyz = [distPc * Math.cos(de) * Math.cos(ra), distPc * Math.cos(de) * Math.sin(ra), distPc * Math.sin(de)];

        // Binary companion (a smaller G/K/M star)
        const binary = R.chance(0.18) ? {
            cls: R.weighted(CLASSES.slice(4)), sub: R.int(0, 9),
            sep: R.range(0.05, 0.07), per: R.range(10, 18), ph: R.range(0, TAU), m1: R.range(0.55, 0.7)
        } : null;

        const tilt = R.range(0.28, 0.48);
        const rot = R.range(-0.3, 0.3);

        // Orbits: roughly geometric spacing like real systems
        const n = R.int(2, 9);
        const k = R.range(1.3, 1.7);
        const raw = []; let v = 1;
        for (let i = 0; i < n; i++) { raw.push(v); v *= k * R.range(0.9, 1.1); }
        const first = binary ? R.range(0.18, 0.24) : R.range(0.12, 0.2);
        const last = raw[n - 1];
        const orbits = raw.map(x => first + (1 - first) * (x - 1) / (last - 1));

        const innerPer = R.range(CONFIG.innerPeriodSec[0], CONFIG.innerPeriodSec[1]);
        const hz = cls.hz, hzW = 0.09;

        const planets = orbits.map((o, i) => {
            let type;
            if (o < hz - hzW) type = R.chance(0.08) ? PT.gas : R.pick([PT.lava, PT.rocky, PT.desert]);
            else if (o <= hz + hzW) type = R.pick([PT.ocean, PT.rocky, PT.desert, PT.ocean]);
            else type = R.weighted([{ w: 4, t: PT.gas }, { w: 3, t: PT.icegiant }, { w: 2, t: PT.ice }, { w: 1, t: PT.rocky }]).t;

            const habitable = !type.giant && o >= hz - hzW && o <= hz + hzW;
            const moonCount = type.giant ? R.int(0, 4) : (R.chance(0.3) ? R.int(1, 2) : 0);
            return {
                letter: String.fromCharCode(98 + i),      // b, c, d …
                o, type, habitable,
                size: R.range(type.size[0], type.size[1]),
                col: R.pick(type.cols), col2: R.pick(type.cols),
                ph: R.range(0, TAU),
                per: innerPer * Math.pow(o / orbits[0], 1.5),   // Kepler's third law
                ring: type.giant && R.chance(0.45), ringTilt: R.range(0.22, 0.42), ringAng: R.range(-0.4, 0.4),
                bands: type.bands ? Array.from({ length: R.int(4, 8) }, () => ({ y: R.range(-1, 0.9), h: R.range(0.08, 0.25), a: R.range(0.12, 0.38) })) : null,
                moons: Array.from({ length: moonCount }, () => ({ d: R.range(1.8, 3.2), per: R.range(4, 12) * (R.chance(0.5) ? 1 : -1), ph: R.range(0, TAU), r: R.range(0.8, 1.6) }))
            };
        });

        // Asteroid belt in the widest gap
        let belt = null;
        if (n >= 3 && R.chance(0.45)) {
            let gi = 0, best = 0;
            for (let i = 0; i < n - 1; i++) { const g = orbits[i + 1] - orbits[i]; if (g > best) { best = g; gi = i; } }
            const mid = (orbits[gi] + orbits[gi + 1]) / 2, w = best * 0.35;
            belt = Array.from({ length: 260 }, () => {
                const o = mid + (R.f() - 0.5) * w;
                return { o, ph: R.range(0, TAU), per: innerPer * Math.pow(o / orbits[0], 1.5), s: R.range(0.6, 1.6), a: R.range(0.3, 0.75) };
            });
        }

        // Comet on an eccentric orbit (speeds up near the star — Kepler's second law)
        let comet = null;
        if (R.chance(0.35)) {
            const e = R.range(0.55, 0.8);
            const qMax = 1.2 * (1 - e) / (1 + e);
            const q = R.range(0.1, Math.max(0.11, qMax));
            const a = q / (1 - e);
            const T = innerPer * Math.pow(a / orbits[0], 1.5);
            comet = {
                e, q, a, p: a * (1 - e * e), argP: R.range(0, TAU), th: R.range(0, TAU),
                C: TAU / (T * Math.pow(1 - e * e, 1.5))
            };
        }

        return {
            key, name, cls, sub, temp, distPc, raH, decDeg, rv, xyz, binary, tilt, rot,
            planets, belt, comet, hz, hzW, nebulaHue: R.range(0, 360),
            catalog: 'RTB-' + key.replace(/-/g, '')
        };
    }

    // ═══════════════════ RENDERING ════════════════════════════════
    let canvas, ctx, bg, info, sys;
    let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, maxR = 0, unit = 1;
    let twinkles = [];
    let on = store.get('ssfx-on', true);
    let infoOn = store.get('ssfx-info', CONFIG.showInfo);
    let opacity = CONFIG.opacity;
    let previewing = false, running = false, lastTs = 0, lastTheme = null;

    function layout() {
        W = innerWidth; H = innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const wide = W > 900;
        const c = wide ? CONFIG.centerWide : CONFIG.centerNarrow;
        cx = W * c[0]; cy = H * c[1];
        const halfW = Math.min(cx, W - cx);
        maxR = Math.max(60, Math.min(halfW * 0.92, (H * 0.45) / sys.tilt));
        unit = maxR / 600;
        renderBg();
    }

    function renderBg() {
        bg.width = canvas.width; bg.height = canvas.height;
        const g = bg.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        const R = rng('bg-' + sys.key);
        g.globalCompositeOperation = 'lighter';

        // Nebula clouds
        lastTheme = CONFIG.themeTint ? themeRgb() : null;
        const blobs = R.int(2, 4);
        for (let i = 0; i < blobs; i++) {
            const x = R.range(0.05, 0.95) * W, y = R.range(0.05, 0.95) * H;
            const rad = R.range(0.25, 0.55) * Math.max(W, H);
            const rgb = (lastTheme && i === 0) ? lastTheme : hslRgb(sys.nebulaHue + R.range(-40, 40), 0.7, 0.5);
            const gr = g.createRadialGradient(x, y, 0, x, y, rad);
            gr.addColorStop(0, `rgba(${rgb},0.16)`);
            gr.addColorStop(0.5, `rgba(${rgb},0.06)`);
            gr.addColorStop(1, `rgba(${rgb},0)`);
            g.fillStyle = gr;
            g.fillRect(0, 0, W, H);
        }

        // Static background stars
        const tints = ['255,255,255', '200,220,255', '255,240,220', '170,200,255', '255,215,190'];
        const count = Math.round(CONFIG.bgStars * (W * H) / (1920 * 1080));
        for (let i = 0; i < count; i++) {
            const x = R.f() * W, y = R.f() * H;
            const s = R.f() < 0.92 ? R.range(0.4, 1.1) : R.range(1.2, 2.0);
            g.fillStyle = `rgba(${R.pick(tints)},${R.range(0.25, 0.9).toFixed(2)})`;
            g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
        }

        twinkles = Array.from({ length: CONFIG.twinkleStars }, () => ({
            x: R.f() * W, y: R.f() * H, s: R.range(0.8, 1.8), sp: R.range(0.5, 2.2), ph: R.range(0, TAU)
        }));
    }

    function drawStar(x, y, r, rgb, t) {
        ctx.globalCompositeOperation = 'lighter';
        const pr = r * (1 + 0.025 * Math.sin(t * 1.3));
        const glow = ctx.createRadialGradient(x, y, 0, x, y, pr * 7);
        glow.addColorStop(0, `rgba(${rgb},0.9)`);
        glow.addColorStop(0.12, `rgba(${rgb},0.5)`);
        glow.addColorStop(0.35, `rgba(${rgb},0.12)`);
        glow.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, pr * 7, 0, TAU); ctx.fill();

        // Lens-flare spikes
        for (const [dx, dy, len] of [[1, 0, 5.5], [0, 1, 3.5]]) {
            const lg = ctx.createLinearGradient(x - dx * pr * len, y - dy * pr * len, x + dx * pr * len, y + dy * pr * len);
            lg.addColorStop(0, `rgba(${rgb},0)`); lg.addColorStop(0.5, `rgba(${rgb},0.55)`); lg.addColorStop(1, `rgba(${rgb},0)`);
            ctx.strokeStyle = lg; ctx.lineWidth = Math.max(1, pr * 0.12);
            ctx.beginPath(); ctx.moveTo(x - dx * pr * len, y - dy * pr * len); ctx.lineTo(x + dx * pr * len, y + dy * pr * len); ctx.stroke();
        }

        ctx.globalCompositeOperation = 'source-over';
        const core = ctx.createRadialGradient(x, y, 0, x, y, pr);
        core.addColorStop(0, '#ffffff');
        core.addColorStop(0.55, `rgba(${rgb},1)`);
        core.addColorStop(1, `rgba(${rgb},0.85)`);
        ctx.fillStyle = core;
        ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.fill();
    }

    function drawRing(p, x, y, s, back) {
        ctx.globalCompositeOperation = 'source-over';
        const a0 = back ? Math.PI : 0, a1 = back ? TAU : Math.PI;
        ctx.strokeStyle = hexA(p.col2, 0.55); ctx.lineWidth = Math.max(1, s * 0.28);
        ctx.beginPath(); ctx.ellipse(x, y, s * 2.1, s * 2.1 * p.ringTilt, p.ringAng, a0, a1); ctx.stroke();
        ctx.strokeStyle = hexA(p.col, 0.4); ctx.lineWidth = Math.max(0.6, s * 0.1);
        ctx.beginPath(); ctx.ellipse(x, y, s * 2.55, s * 2.55 * p.ringTilt, p.ringAng, a0, a1); ctx.stroke();
    }

    function drawMoon(m) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(200,205,215,0.9)';
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, TAU); ctx.fill();
    }

    function drawPlanet(p, x, y, s, t) {
        const moons = p.moons.map(m => {
            const a = m.ph + TAU * t / m.per;
            return { x: x + Math.cos(a) * m.d * s, y: y + Math.sin(a) * m.d * s * 0.45, z: Math.sin(a), r: Math.max(1, m.r * s * 0.18) };
        });
        for (const m of moons) if (m.z < 0) drawMoon(m);
        if (p.ring) drawRing(p, x, y, s, true);

        // Atmosphere halo on habitable worlds
        if (p.habitable) {
            ctx.globalCompositeOperation = 'lighter';
            const h = ctx.createRadialGradient(x, y, s * 0.9, x, y, s * 1.7);
            h.addColorStop(0, 'rgba(120,220,255,0.4)'); h.addColorStop(1, 'rgba(120,220,255,0)');
            ctx.fillStyle = h;
            ctx.beginPath(); ctx.arc(x, y, s * 1.7, 0, TAU); ctx.fill();
        }

        // Body + bands + day/night shading (lit from the star's direction)
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y, s, 0, TAU);
        ctx.fillStyle = p.col; ctx.fill();
        ctx.clip();
        if (p.bands) for (const b of p.bands) { ctx.fillStyle = hexA(p.col2, b.a); ctx.fillRect(x - s, y + b.y * s, 2 * s, b.h * s); }
        const len = Math.hypot(x, y) || 1, lx = -x / len, ly = -y / len;
        const sh = ctx.createRadialGradient(x + lx * s * 0.5, y + ly * s * 0.5, s * 0.05, x + lx * s * 0.2, y + ly * s * 0.2, s * 1.5);
        sh.addColorStop(0, 'rgba(255,255,255,0.35)');
        sh.addColorStop(0.35, 'rgba(0,0,0,0)');
        sh.addColorStop(0.75, 'rgba(0,0,0,0.65)');
        sh.addColorStop(1, 'rgba(0,0,0,0.9)');
        ctx.fillStyle = sh;
        ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
        ctx.restore();

        if (p.ring) drawRing(p, x, y, s, false);
        for (const m of moons) if (m.z >= 0) drawMoon(m);
    }

    function drawComet(c) {
        const r = c.p / (1 + c.e * Math.cos(c.th));
        const ang = c.th + c.argP;
        const x = Math.cos(ang) * r * maxR, y = Math.sin(ang) * r * maxR * sys.tilt;
        const d = Math.hypot(x, y) || 1, dx = x / d, dy = y / d;      // tail points away from the star
        const tail = maxR * 0.22 * Math.min(1, (c.q / r) * 1.2);
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(x, y, x + dx * tail, y + dy * tail);
        g.addColorStop(0, 'rgba(190,235,255,0.75)'); g.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.strokeStyle = g; ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(1.5, 3.5 * unit * 2);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * tail, y + dy * tail); ctx.stroke();
        const hg = ctx.createRadialGradient(x, y, 0, x, y, 6);
        hg.addColorStop(0, 'rgba(255,255,255,1)'); hg.addColorStop(1, 'rgba(160,220,255,0)');
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill();
    }

    function draw(ts) {
        const t = Date.now() / 1000;                       // real clock → planets are in the same spot for everyone
        const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
        lastTs = ts;
        const M = maxR, T = sys.tilt, U = unit;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(bg, 0, 0, W, H);

        ctx.globalCompositeOperation = 'lighter';
        for (const s of twinkles) {
            const a = 0.25 + 0.75 * Math.abs(Math.sin(t * s.sp + s.ph));
            ctx.fillStyle = `rgba(220,235,255,${(a * 0.85).toFixed(3)})`;
            ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, TAU); ctx.fill();
        }

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(sys.rot);

        // Habitable zone band
        ctx.save();
        ctx.scale(1, T);
        ctx.beginPath();
        ctx.arc(0, 0, (sys.hz + sys.hzW) * M, 0, TAU);
        ctx.arc(0, 0, Math.max(0.01, sys.hz - sys.hzW) * M, 0, TAU, true);
        ctx.fillStyle = 'rgba(80,255,170,0.045)';
        ctx.fill();
        ctx.restore();

        // Orbit lines
        ctx.lineWidth = 1;
        for (const p of sys.planets) {
            ctx.strokeStyle = p.habitable ? 'rgba(120,255,190,0.25)' : 'rgba(170,200,255,0.15)';
            ctx.beginPath(); ctx.ellipse(0, 0, p.o * M, p.o * M * T, 0, 0, TAU); ctx.stroke();
        }

        // Asteroid belt
        if (sys.belt) {
            for (const r of sys.belt) {
                const a = r.ph + TAU * t / r.per;
                ctx.fillStyle = `rgba(205,192,170,${r.a})`;
                ctx.fillRect(Math.cos(a) * r.o * M, Math.sin(a) * r.o * M * T, r.s, r.s);
            }
        }

        // Depth-sort star(s) and planets so things pass in front of / behind each other
        const items = [];
        const starR = M * 0.04 * sys.cls.r;
        if (sys.binary) {
            const b = sys.binary, a = b.ph + TAU * t / b.per, sep = b.sep * M;
            const ca = Math.cos(a), sa = Math.sin(a), m2 = 1 - b.m1;
            items.push({ z: sa * sep * m2 * T, f: () => drawStar(ca * sep * m2, sa * sep * m2 * T, starR, sys.cls.rgb, t) });
            items.push({ z: -sa * sep * b.m1 * T, f: () => drawStar(-ca * sep * b.m1, -sa * sep * b.m1 * T, M * 0.04 * b.cls.r * 0.8, b.cls.rgb, t + 2) });
        } else {
            items.push({ z: 0, f: () => drawStar(0, 0, starR, sys.cls.rgb, t) });
        }
        for (const p of sys.planets) {
            const a = p.ph + TAU * t / p.per, sa = Math.sin(a);
            const x = Math.cos(a) * p.o * M, y = sa * p.o * M * T;
            const s = Math.max(2, p.size * U * (1 + 0.12 * sa));
            items.push({ z: y, f: () => drawPlanet(p, x, y, s, t) });
        }
        items.sort((a, b) => a.z - b.z);
        for (const it of items) it.f();

        if (sys.comet) {
            const c = sys.comet;
            c.th += dt * c.C * Math.pow(1 + c.e * Math.cos(c.th), 2);
            drawComet(c);
        }

        ctx.restore();
    }

    function loop(ts) {
        if (!on) { running = false; return; }
        draw(ts);
        requestAnimationFrame(loop);
    }
    function start() {
        if (running || !on) return;
        if (reduceMotion) { draw(performance.now()); return; }
        running = true;
        lastTs = 0;
        requestAnimationFrame(loop);
    }

    // ═══════════════════ INFO PANEL ═══════════════════════════════
    function fmtRA(h) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `${hh}h ${String(mm).padStart(2, '0')}m`; }
    function fmtDec(d) { const s = d < 0 ? '−' : '+', a = Math.abs(d), dd = Math.floor(a), mm = Math.floor((a - dd) * 60); return `${s}${dd}° ${String(mm).padStart(2, '0')}′`; }
    function sgn(v, digits) { return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(digits); }

    function renderInfo() {
        if (!info) return;
        const s = sys;
        const hab = s.planets.filter(p => p.habitable).length;
        const spec = `${s.cls.c}${s.sub} V`;
        const comp = s.binary ? ` + ${s.binary.cls.c}${s.binary.sub} V` : '';
        const extras = [hab ? `${hab} habitable ★` : '', s.belt ? 'belt' : '', s.comet ? 'comet' : ''].filter(Boolean).join(' · ');
        info.innerHTML =
            `<div class="t">✦ ${s.name}</div>` +
            `<div class="dim">${s.catalog}${previewing ? ' · PREVIEW' : ''}</div>` +
            `<div><span class="l">Star</span>${spec}${comp} · ${s.temp.toLocaleString()} K</div>` +
            `<div><span class="l">Distance</span>${s.distPc.toFixed(1)} pc · ${(s.distPc * 3.2616).toFixed(1)} ly</div>` +
            `<div><span class="l">RA / Dec</span>${fmtRA(s.raH)} · ${fmtDec(s.decDeg)}</div>` +
            `<div><span class="l">XYZ (pc)</span>${sgn(s.xyz[0], 1)}, ${sgn(s.xyz[1], 1)}, ${sgn(s.xyz[2], 1)}</div>` +
            `<div><span class="l">Radial v</span>${sgn(s.rv, 1)} km/s ${s.rv < 0 ? 'approaching' : 'receding'}</div>` +
            `<div><span class="l">Planets</span>${s.planets.length}${extras ? ' · ' + extras : ''}</div>` +
            `<div class="dim next">Next system in <span id="ssfx-cd">--:--:--</span></div>`;
        tickCountdown();
    }

    function tickCountdown() {
        const el = document.getElementById('ssfx-cd');
        if (!el) return;
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        let sec = Math.max(0, Math.floor((next - now) / 1000));
        const h = Math.floor(sec / 3600); sec -= h * 3600;
        const m = Math.floor(sec / 60); sec -= m * 60;
        el.textContent = [h, m, sec].map(v => String(v).padStart(2, '0')).join(':');
    }

    function applyVisibility() {
        canvas.style.display = on ? '' : 'none';
        canvas.style.opacity = String(opacity);
        info.style.display = on && infoOn ? '' : 'none';
    }

    // ═══════════════════ LOAD / DAY CHANGE ════════════════════════
    function load(key) {
        sys = generate(key);
        layout();
        renderInfo();
        if (reduceMotion && on) draw(performance.now());
    }

    function fadeTo(key) {
        canvas.style.opacity = '0';
        info.style.opacity = '0';
        setTimeout(() => {
            load(key);
            canvas.style.opacity = String(opacity);
            info.style.opacity = '1';
        }, 1200);
    }

    // ═══════════════════ PUBLIC API ═══════════════════════════════
    window.StarSystemFX = {
        toggle(v) {
            on = typeof v === 'boolean' ? v : !on;
            store.set('ssfx-on', on);
            applyVisibility();
            if (on) start();
            return on;
        },
        toggleInfo(v) {
            infoOn = typeof v === 'boolean' ? v : !infoOn;
            store.set('ssfx-info', infoOn);
            applyVisibility();
            return infoOn;
        },
        setOpacity(v) {
            opacity = Math.max(0, Math.min(1, Number(v) || 0));
            canvas.style.opacity = String(opacity);
            return opacity;
        },
        preview(key) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) { console.warn('StarSystemFX.preview: use "YYYY-MM-DD"'); return null; }
            previewing = true;
            fadeTo(key);
            return key;
        },
        today() {
            previewing = false;
            fadeTo(dateKey());
            return dateKey();
        },
        get system() { return sys; }
    };

    // ═══════════════════ BOOT ═════════════════════════════════════
    function boot() {
        const style = document.createElement('style');
        style.id = 'ssfx-styles';
        style.textContent = `
.ssfx-canvas{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:${CONFIG.zIndex};
  mix-blend-mode:${CONFIG.blend};transition:opacity 1.2s ease}
.ssfx-info{position:fixed;right:12px;bottom:12px;z-index:0;pointer-events:none;
  font:11px/1.5 Consolas,'Courier New',monospace;color:#cfe6ff;background:rgba(4,6,30,.5);
  border:1px solid rgba(120,180,255,.3);border-radius:6px;padding:8px 10px;max-width:290px;
  backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);text-shadow:0 0 6px rgba(0,170,255,.45);transition:opacity 1.2s ease}
.ssfx-info .t{font-size:13px;color:#fff;letter-spacing:.04em}
.ssfx-info .l{color:#7fa8d8;display:inline-block;width:6.2em}
.ssfx-info .dim{color:#7fa8d8;font-size:10px}
.ssfx-info .next{margin-top:3px}
@media (max-width:600px){.ssfx-info{font-size:10px;right:8px;bottom:8px;max-width:230px;padding:6px 8px}.ssfx-info .l{width:5.6em}}`;
        document.head.appendChild(style);

        canvas = document.createElement('canvas');
        canvas.className = 'ssfx-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        ctx = canvas.getContext('2d');
        bg = document.createElement('canvas');

        info = document.createElement('div');
        info.className = 'ssfx-info';
        info.setAttribute('aria-hidden', 'true');

        document.body.appendChild(canvas);
        document.body.appendChild(info);

        let currentKey = dateKey();
        load(currentKey);
        applyVisibility();
        start();

        // Countdown + midnight rollover
        setInterval(() => {
            tickCountdown();
            const k = dateKey();
            if (k !== currentKey) { currentKey = k; if (!previewing) fadeTo(k); }
        }, 1000);

        let rz = 0;
        window.addEventListener('resize', () => {
            clearTimeout(rz);
            rz = setTimeout(() => { layout(); if (reduceMotion && on) draw(performance.now()); }, 120);
        }, { passive: true });

        // Re-tint the nebula when the theme picker changes --primary-color
        if (CONFIG.themeTint && window.MutationObserver) {
            let mt = 0;
            new MutationObserver(() => {
                clearTimeout(mt);
                mt = setTimeout(() => { if (themeRgb() !== lastTheme) { renderBg(); if (reduceMotion && on) draw(performance.now()); } }, 150);
            }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();