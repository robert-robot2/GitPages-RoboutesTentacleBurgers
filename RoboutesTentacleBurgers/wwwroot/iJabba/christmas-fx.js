/* ═══════════════════════════════════════════════════════════════
   ChristmasFX — string lights on the top bar + blue mouse trail
   Roboutes Tentacle Burgers

   Put this file in:   wwwroot/js/christmas-fx.js
   Reference it from:  wwwroot/index.html (after blazor.webassembly.js)

   Optional controls from Blazor / console:
     ChristmasFX.toggleLights()   ChristmasFX.toggleLights(true|false)
     ChristmasFX.toggleTrail()    ChristmasFX.toggleTrail(true|false)
   ═══════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    // ─── Tweak these ───────────────────────────────────────────────
    const CONFIG = {
        barSelector: '.top-row',   // element the lights hang from
        bulbSpacing: 44,           // px between bulbs
        bulbsPerSwag: 5,           // bulbs between each hook point
        sag: 9,                    // px the wire droops between hooks
        wireInset: 3,              // px the wire sits up inside the bar's bottom edge
        colors: ['#ff3030', '#22e05a', '#2f86ff', '#ffc824', '#ff5ad1', '#fff6d8'],
        lightsZ: 60,               // z-index of the lights layer
        trailZ: 9999,              // z-index of the mouse trail layer
        trailColor: '0, 170, 255', // RGB of the trail glow (your default theme blue)
        trailCore: '200, 240, 255',// RGB of the bright centre of each spark
        trailLifeMs: 650,          // how long sparks last
        ribbonMs: 220,             // how long the thin streak behind the cursor lasts
        particlesPerPx: 0.35,      // spark density
        maxParticles: 600
    };
    // ───────────────────────────────────────────────────────────────

    if (window.ChristmasFX) return; // already loaded

    const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    const store = {
        get(key, fallback) {
            try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; }
            catch (e) { return fallback; }
        },
        set(key, val) {
            try { localStorage.setItem(key, val ? '1' : '0'); } catch (e) { /* storage blocked */ }
        }
    };

    // ─── Styles ────────────────────────────────────────────────────
    const css = `
.xfx-lights{position:fixed;left:0;top:0;height:0;pointer-events:none;z-index:${CONFIG.lightsZ};overflow:visible;will-change:transform}
.xfx-lights svg{position:absolute;left:0;top:0;overflow:visible}
.xfx-bulb{position:absolute;width:10px;height:18px;margin-left:-5px;transform-origin:50% 0}
.xfx-bulb::before{content:'';position:absolute;left:2px;top:0;width:6px;height:5px;border-radius:1px;
  background:linear-gradient(#2e4d2e,#0f220f)}
.xfx-bulb::after{content:'';position:absolute;left:0;top:4px;width:10px;height:14px;
  border-radius:50% 50% 50% 50% / 38% 38% 62% 62%;
  background:radial-gradient(circle at 35% 28%,rgba(255,255,255,.95) 0 9%,var(--c) 38%,var(--c) 68%,rgba(0,0,0,.4) 100%);
  box-shadow:0 0 6px 1px var(--c),0 0 18px 5px var(--c);
  animation:xfx-twinkle var(--d) ease-in-out var(--delay) infinite alternate}
@keyframes xfx-twinkle{from{opacity:1;filter:brightness(1.2)}to{opacity:.3;filter:brightness(.55)}}
@media (prefers-reduced-motion: reduce){.xfx-bulb::after{animation:none}}
.xfx-trail{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:${CONFIG.trailZ}}
`;

    // ═══════════════════════ LIGHTS ═══════════════════════════════
    let bar = null, lightsEl = null, svg = null, lastW = -1;
    let lightsOn = store.get('xfx-lights', true);
    const ro = window.ResizeObserver ? new ResizeObserver(() => queuePlace()) : null;

    function buildLights(width) {
        lightsEl.querySelectorAll('.xfx-bulb').forEach(b => b.remove());

        const swagTarget = CONFIG.bulbSpacing * CONFIG.bulbsPerSwag;
        const swags = Math.max(1, Math.round(width / swagTarget));
        const swagW = width / swags;
        const s = CONFIG.sag;

        // Wire: one quadratic curve per swag, dipping by `sag` in the middle
        let d = 'M0 0';
        for (let i = 0; i < swags; i++) {
            const x0 = i * swagW, x1 = x0 + swagW;
            d += ` Q${((x0 + x1) / 2).toFixed(1)} ${2 * s} ${x1.toFixed(1)} 0`;
        }
        svg.setAttribute('width', width);
        svg.setAttribute('height', 2 * s + 4);
        svg.innerHTML =
            `<path d="${d}" fill="none" stroke="#0b2410" stroke-width="2.2" stroke-linecap="round"/>` +
            `<path d="${d}" fill="none" stroke="rgba(120,255,150,.18)" stroke-width="0.8" transform="translate(0,-0.6)"/>`;

        // Bulbs, sitting exactly on the curve: y(t) = 4·sag·t·(1−t)
        const frag = document.createDocumentFragment();
        let n = 0;
        for (let i = 0; i < swags; i++) {
            const x0 = i * swagW;
            for (let k = 0; k < CONFIG.bulbsPerSwag; k++) {
                const t = (k + 0.5) / CONFIG.bulbsPerSwag;
                const x = x0 + t * swagW;
                const y = 4 * s * t * (1 - t);
                const slope = (4 * s * (1 - 2 * t)) / swagW;
                const tilt = Math.atan(slope) * 180 / Math.PI * 0.6 + (Math.random() - 0.5) * 16;

                const b = document.createElement('span');
                b.className = 'xfx-bulb';
                b.style.left = x.toFixed(1) + 'px';
                b.style.top = (y - 1).toFixed(1) + 'px';
                b.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
                b.style.setProperty('--c', CONFIG.colors[n % CONFIG.colors.length]);
                b.style.setProperty('--d', (0.9 + Math.random() * 1.7).toFixed(2) + 's');
                b.style.setProperty('--delay', (-Math.random() * 3).toFixed(2) + 's');
                frag.appendChild(b);
                n++;
            }
        }
        lightsEl.appendChild(frag);
    }

    function place() {
        if (!bar || !lightsEl || !lightsOn) return;
        const r = bar.getBoundingClientRect();
        lightsEl.style.transform = `translate(${r.left}px, ${r.bottom - CONFIG.wireInset}px)`;
        lightsEl.style.width = r.width + 'px';
        const w = Math.round(r.width);
        if (w !== lastW && w > 0) { lastW = w; buildLights(w); }
    }

    let placeQueued = false;
    function queuePlace() {
        if (placeQueued) return;
        placeQueued = true;
        requestAnimationFrame(() => { placeQueued = false; place(); });
    }

    function attach(el) {
        bar = el;
        lastW = -1;
        if (!lightsEl) {
            lightsEl = document.createElement('div');
            lightsEl.className = 'xfx-lights';
            lightsEl.setAttribute('aria-hidden', 'true');
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            lightsEl.appendChild(svg);
            document.body.appendChild(lightsEl); // lives outside Blazor's DOM so re-renders can't break it
        }
        lightsEl.style.display = lightsOn ? '' : 'none';
        if (ro) { ro.disconnect(); ro.observe(bar); }
        place();
    }

    function findBar() {
        const el = document.querySelector(CONFIG.barSelector);
        if (el) { attach(el); return; }
        // Blazor hasn't rendered the layout yet — wait for it
        const mo = new MutationObserver(() => {
            const e = document.querySelector(CONFIG.barSelector);
            if (e) { mo.disconnect(); attach(e); }
        });
        mo.observe(document.body, { childList: true, subtree: true });
    }

    // If Blazor swaps the layout (e.g. login pages), re-find the bar
    setInterval(() => {
        if (bar && !bar.isConnected) {
            bar = null;
            if (lightsEl) lightsEl.style.display = 'none';
            findBar();
        }
    }, 1000);

    // ═══════════════════════ MOUSE TRAIL ══════════════════════════
    let canvas = null, ctx = null, sprite = null;
    let particles = [], points = [], last = null, running = false;
    let trailOn = !reduceMotion && store.get('xfx-trail', true);

    function makeSprite() {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, `rgba(${CONFIG.trailCore},1)`);
        grd.addColorStop(0.25, `rgba(${CONFIG.trailColor},0.9)`);
        grd.addColorStop(1, `rgba(${CONFIG.trailColor},0)`);
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return c;
    }

    function sizeCanvas() {
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(innerWidth * dpr);
        canvas.height = Math.round(innerHeight * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function onMove(e) {
        if (!trailOn || !ctx) return;
        const x = e.clientX, y = e.clientY, now = performance.now();

        if (last) {
            const dx = x - last.x, dy = y - last.y, dist = Math.hypot(dx, dy);
            if (dist > 300) {           // pointer jumped (left & re-entered window) — don't draw a streak across
                points.length = 0;
            } else {
                const count = Math.min(40, Math.ceil(dist * CONFIG.particlesPerPx));
                for (let i = 0; i < count; i++) {
                    const t = Math.random();
                    particles.push({
                        x: last.x + dx * t + (Math.random() - 0.5) * 4,
                        y: last.y + dy * t + (Math.random() - 0.5) * 4,
                        vx: (Math.random() - 0.5) * 0.6,
                        vy: (Math.random() - 0.5) * 0.6 + 0.15,   // slight drift downward
                        born: now,
                        life: CONFIG.trailLifeMs * (0.6 + Math.random() * 0.6),
                        size: 6 + Math.random() * 12
                    });
                }
                if (particles.length > CONFIG.maxParticles) {
                    particles.splice(0, particles.length - CONFIG.maxParticles);
                }
            }
        }
        points.push({ x, y, t: now });
        last = { x, y };

        if (!running) { running = true; requestAnimationFrame(frame); }
    }

    function frame(now) {
        const W = innerWidth, H = innerHeight;
        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';

        // Thin streak right behind the cursor
        while (points.length && now - points[0].t > CONFIG.ribbonMs) points.shift();
        ctx.lineCap = 'round';
        for (let i = 1; i < points.length; i++) {
            const a = Math.max(0, 1 - (now - points[i].t) / CONFIG.ribbonMs);
            ctx.strokeStyle = `rgba(${CONFIG.trailColor},${(a * 0.8).toFixed(3)})`;
            ctx.lineWidth = 1 + a * 3;
            ctx.beginPath();
            ctx.moveTo(points[i - 1].x, points[i - 1].y);
            ctx.lineTo(points[i].x, points[i].y);
            ctx.stroke();
        }

        // Glowing sparks
        let j = 0;
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const age = (now - p.born) / p.life;
            if (age >= 1) continue;
            p.x += p.vx;
            p.y += p.vy;
            const sz = p.size * (1 - age * 0.6);
            ctx.globalAlpha = (1 - age) * (1 - age);
            ctx.drawImage(sprite, p.x - sz / 2, p.y - sz / 2, sz, sz);
            particles[j++] = p;
        }
        particles.length = j;

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';

        if (particles.length || points.length > 1) {
            requestAnimationFrame(frame);
        } else {
            running = false;            // idle — stop the loop to save battery
            ctx.clearRect(0, 0, W, H);
        }
    }

    function initTrail() {
        if (canvas) return;
        canvas = document.createElement('canvas');
        canvas.className = 'xfx-trail';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.appendChild(canvas);
        ctx = canvas.getContext('2d');
        sprite = makeSprite();
        sizeCanvas();
        document.addEventListener('pointermove', onMove, { passive: true });
    }

    // ═══════════════════════ PUBLIC API ═══════════════════════════
    window.ChristmasFX = {
        toggleLights(on) {
            lightsOn = typeof on === 'boolean' ? on : !lightsOn;
            store.set('xfx-lights', lightsOn);
            if (lightsEl) lightsEl.style.display = lightsOn ? '' : 'none';
            if (lightsOn) { lastW = -1; queuePlace(); }
            return lightsOn;
        },
        toggleTrail(on) {
            trailOn = typeof on === 'boolean' ? on : !trailOn;
            store.set('xfx-trail', trailOn);
            if (!trailOn) { particles.length = 0; points.length = 0; last = null; }
            return trailOn;
        }
    };

    // ═══════════════════════ BOOT ═════════════════════════════════
    function boot() {
        const style = document.createElement('style');
        style.id = 'xfx-styles';
        style.textContent = css;
        document.head.appendChild(style);

        findBar();
        initTrail();

        window.addEventListener('resize', () => { sizeCanvas(); queuePlace(); }, { passive: true });
        // capture: true catches scrolling inside <main>/<article>, not just the window
        document.addEventListener('scroll', queuePlace, { passive: true, capture: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();