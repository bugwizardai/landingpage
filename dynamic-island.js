/*
 * BugWizard AI — Dynamic Island activity feed
 *
 * An Apple-style Dynamic Island pinned under the navigation bar. It rests as a
 * compact capsule showing the waitlist count and, every 4–5 minutes, expands
 * once to show a trial-license request or a plan purchase.
 *
 * Smoothness: the island never animates width, height or box-shadow (those
 * force layout and repaint on every frame). The black shape is a fixed-size
 * layer whose clip-path morphs between the compact and expanded capsule;
 * shadows cross-fade; content moves with transform and opacity only. The
 * motion uses spring curves generated below, close to iOS's island springs.
 *
 * The events are simulated client-side, like the earlier bottom-left social
 * proof notifier this replaces. They are anonymous: role or team plus country,
 * never a name or email. To show real activity, replace nextEvent() with data
 * from a backend that returns only anonymized fields.
 */
(() => {
    'use strict';
    if (window.__bwIslandMounted) return;
    window.__bwIslandMounted = true;

    // ── Timing ────────────────────────────────────────────────────────
    const GAP_MIN_MS = 4 * 60 * 1000;   // quiet time between notifications
    const GAP_MAX_MS = 5 * 60 * 1000;
    const FIRST_DELAY_MS = 8000;        // first notification of a visit
    const RESUME_DELAY_MS = 3000;       // when an overdue one is due on tab focus
    const SHOW_MS = 6500;               // how long one notification stays open
    const STORAGE_KEY = 'bw_island_next_at';

    const randomGap = () => GAP_MIN_MS + Math.random() * (GAP_MAX_MS - GAP_MIN_MS);
    const readNextAt = () => { try { return Number(localStorage.getItem(STORAGE_KEY)) || 0; } catch { return 0; } };
    const writeNextAt = (ts) => { try { localStorage.setItem(STORAGE_KEY, String(Math.round(ts))); } catch { /* private mode */ } };

    // ── Content ───────────────────────────────────────────────────────
    const COUNTRIES = [
        'India', 'United States', 'United Kingdom', 'Germany', 'Canada', 'Australia',
        'France', 'Brazil', 'Japan', 'the Netherlands', 'Singapore', 'the UAE',
        'South Korea', 'Sweden', 'Spain', 'Poland', 'Indonesia', 'Nigeria',
        'South Africa', 'Mexico', 'Italy', 'the Philippines', 'Vietnam', 'Turkey',
        'Pakistan', 'Bangladesh', 'Ireland', 'Switzerland', 'Portugal', 'Egypt'
    ];
    const ROLES = [
        'QA Engineer', 'SDET', 'QA Lead', 'QA Manager', 'Test Architect',
        'Automation Engineer', 'Software Developer', 'Engineering Manager'
    ];
    const TEAMS = ['QA team', 'testing team', 'product team', 'startup', 'dev agency', 'SaaS team'];
    const PLANS = [
        { name: 'Monthly plan', weight: 5 },
        { name: 'Yearly plan', weight: 3 },
        { name: 'Unlimited plan', weight: 1 }
    ];
    const TIMES = ['Just now', 'Just now', '1 min ago', '2 min ago', '3 min ago'];

    const ICONS = {
        trial: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
        purchase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>'
    };

    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const pickWeighted = (list) => {
        let roll = Math.random() * list.reduce((sum, item) => sum + item.weight, 0);
        for (const item of list) { roll -= item.weight; if (roll <= 0) return item; }
        return list[list.length - 1];
    };
    // "An SDET", "An Automation Engineer", "A QA Lead"
    const article = (word) => (/^(SDET|[AEIOU])/.test(word) ? 'An' : 'A');

    let lastCountryIndex = -1;
    function nextEvent(forceKind) {
        let index = Math.floor(Math.random() * COUNTRIES.length);
        if (index === lastCountryIndex) index = (index + 1) % COUNTRIES.length;
        lastCountryIndex = index;
        const country = COUNTRIES[index];

        const kind = forceKind || (Math.random() < 0.64 ? 'trial' : 'purchase');
        if (kind === 'trial') {
            const role = pick(ROLES);
            return {
                kind,
                title: `${article(role)} ${role} from ${country}`,
                action: 'requested a trial license',
                time: pick(TIMES),
                cta: { label: 'Get trial', href: 'request-access.html' }
            };
        }
        return {
            kind,
            title: `A ${pick(TEAMS)} in ${country}`,
            action: `bought the ${pickWeighted(PLANS).name}`,
            time: pick(TIMES),
            cta: { label: 'See plans', href: '#pricing' }
        };
    }

    // ── Spring curves (CSS linear() sampled from a damped spring) ─────
    function spring(dampingRatio, response, samples = 56) {
        const omega = (2 * Math.PI) / response;
        const decay = dampingRatio * omega;
        const damped = omega * Math.sqrt(1 - dampingRatio * dampingRatio);
        const duration = Math.log(250) / decay; // until within 0.4% of rest
        const points = [];
        for (let i = 0; i <= samples; i++) {
            const t = (duration * i) / samples;
            const x = 1 - Math.exp(-decay * t) * (Math.cos(damped * t) + (decay / damped) * Math.sin(damped * t));
            points.push(Number(x.toFixed(4)));
        }
        points[points.length - 1] = 1;
        return { easing: `linear(${points.join(', ')})`, ms: Math.round(duration * 1000) };
    }

    // ── Waitlist counter (shared with the hero and waitlist section) ──
    const parseCount = (el) => parseInt(String(el?.textContent || '').replace(/[^0-9]/g, ''), 10) || 0;
    function bumpWaitlist() {
        ['waitlist-count', 'waitlist-count-large'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = (parseCount(el) + 1).toLocaleString('en-US');
        });
    }

    // ── DOM ───────────────────────────────────────────────────────────
    const island = document.createElement('div');
    island.className = 'bw-island';
    island.dataset.state = 'idle';
    island.setAttribute('role', 'region');
    island.setAttribute('aria-label', 'Recent BugWizard AI activity');
    island.innerHTML = `
        <div class="bw-island-shadow bw-island-shadow--idle" aria-hidden="true"></div>
        <div class="bw-island-shadow bw-island-shadow--open" aria-hidden="true"></div>
        <div class="bw-island-ring" aria-hidden="true"></div>
        <div class="bw-island-shape">
            <div class="bw-island-idle">
                <img class="bw-island-logo" src="Logo.png" alt="" width="22" height="22">
                <span class="bw-island-idle-text"><strong class="bw-island-idle-count">7,000+</strong> on the waitlist</span>
                <span class="bw-island-live" aria-hidden="true"></span>
            </div>
            <div class="bw-island-content" aria-live="polite">
                <span class="bw-island-icon"></span>
                <div class="bw-island-text">
                    <p class="bw-island-title"></p>
                    <p class="bw-island-meta"><span class="bw-island-action"></span><span class="bw-island-time"></span></p>
                </div>
                <a class="bw-island-cta" tabindex="-1"></a>
            </div>
        </div>`;
    document.body.appendChild(island);

    const $ = (sel) => island.querySelector(sel);
    const shape = $('.bw-island-shape');
    const content = $('.bw-island-content');
    const icon = $('.bw-island-icon');
    const title = $('.bw-island-title');
    const action = $('.bw-island-action');
    const time = $('.bw-island-time');
    const cta = $('.bw-island-cta');
    const idleCount = $('.bw-island-idle-count');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const springsSupported = !!(window.CSS && CSS.supports('transition-timing-function', 'linear(0, 1)'));
    function applyMotionCurves() {
        const set = (name, value) => island.style.setProperty(name, value);
        if (reducedMotion.matches || !springsSupported) {
            // Calm morph, no overshoot.
            set('--island-open', 'cubic-bezier(0.25, 1, 0.5, 1)');
            set('--island-open-ms', '460ms');
            set('--island-close', 'cubic-bezier(0.25, 1, 0.5, 1)');
            set('--island-close-ms', '380ms');
            return;
        }
        const open = spring(0.74, 0.5);   // gentle, slightly springy expansion
        const close = spring(0.9, 0.42);  // settles without a visible bounce
        set('--island-open', open.easing);
        set('--island-open-ms', `${open.ms}ms`);
        set('--island-close', close.easing);
        set('--island-close-ms', `${close.ms}ms`);
    }
    applyMotionCurves();
    reducedMotion.addEventListener?.('change', applyMotionCurves);

    function syncIdleCount() {
        const value = parseCount(document.getElementById('waitlist-count'));
        if (value) idleCount.textContent = value.toLocaleString('en-US');
    }
    const countSource = document.getElementById('waitlist-count');
    if (countSource) new MutationObserver(syncIdleCount).observe(countSource, { childList: true, characterData: true, subtree: true });
    syncIdleCount();

    function render(event) {
        island.dataset.kind = event.kind;
        icon.innerHTML = ICONS[event.kind];
        title.textContent = event.title;
        action.textContent = event.action;
        time.textContent = event.time;
        cta.textContent = event.cta.label;
        cta.href = event.cta.href;
    }

    // ── Scheduling: one notification, then 4–5 minutes of rest ────────
    // The next due time is stored in localStorage so the gap holds across
    // page loads and across tabs on the same site.
    let timer = null;
    let hovering = false;

    function scheduleAt(timestamp, minDelay = 0) {
        clearTimeout(timer);
        const delay = Math.max(minDelay, timestamp - Date.now());
        timer = setTimeout(fire, delay);
    }

    function fire() {
        if (document.hidden) return; // resumes on visibilitychange
        const due = readNextAt();
        if (due > Date.now() + 1000) { scheduleAt(due); return; } // another tab already showed one
        expand();
    }

    // Flipping the state lets the CSS transitions morph the shape.
    const setState = (next) => { island.dataset.state = next; };

    function expand(forceKind, { manual = false } = {}) {
        const event = nextEvent(typeof forceKind === 'string' ? forceKind : undefined);
        render(event); // content is invisible while compact, so swapping it is seamless
        setState('expanded');
        cta.tabIndex = 0;
        if (event.kind === 'trial') bumpWaitlist();
        if (!manual) writeNextAt(Date.now() + SHOW_MS + randomGap());
        clearTimeout(timer);
        timer = setTimeout(collapse, SHOW_MS);
    }

    function collapse() {
        if (hovering) { clearTimeout(timer); timer = setTimeout(collapse, 1500); return; }
        setState('idle');
        cta.tabIndex = -1;
        if (content.contains(document.activeElement)) document.activeElement.blur();
        scheduleAt(readNextAt() || Date.now() + randomGap());
    }

    shape.addEventListener('mouseenter', () => { hovering = true; });
    shape.addEventListener('mouseleave', () => { hovering = false; });
    content.addEventListener('focusin', () => { hovering = true; });
    content.addEventListener('focusout', () => { hovering = false; });

    // In-page "See plans" link, offset for the fixed header.
    cta.addEventListener('click', (e) => {
        const href = cta.getAttribute('href') || '';
        if (!href.startsWith('#')) return;
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        window.scrollTo({
            top: target.getBoundingClientRect().top + window.scrollY - 96,
            behavior: reducedMotion.matches ? 'auto' : 'smooth'
        });
    });

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            clearTimeout(timer);
            if (island.dataset.state === 'expanded') {
                island.dataset.state = 'idle';
                cta.tabIndex = -1;
            }
        } else {
            scheduleAt(readNextAt() || Date.now() + randomGap(), RESUME_DELAY_MS);
        }
    });

    // ── Start ─────────────────────────────────────────────────────────
    requestAnimationFrame(() => requestAnimationFrame(() => island.classList.add('is-ready')));

    const stored = readNextAt();
    const now = Date.now();
    if (!stored || stored <= now) {
        // First visit, or the previous gap has already passed.
        writeNextAt(now + FIRST_DELAY_MS);
        scheduleAt(now + FIRST_DELAY_MS);
    } else {
        scheduleAt(stored);
    }

    // Preview hook for QA: BWIsland.show('trial' | 'purchase'), BWIsland.hide().
    // Manual previews do not change the 4–5 minute schedule.
    window.BWIsland = Object.freeze({
        show: (kind) => expand(kind, { manual: true }),
        hide: () => { hovering = false; collapse(); }
    });
})();
