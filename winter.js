/* =====================================================================
   ❄ НОВОГОДНЕЕ ОФОРМЛЕНИЕ — логика и музыка (стили — winter.css)

   КАК УБРАТЬ: в index.html удалить блок из двух строк, помеченный ❄
   (winter.css + winter.js), и сами файлы. Больше в проекте под зиму
   ничего не менялось. Выключить на время, не удаляя: ENABLED: false
   в CONFIG ниже. Можно задать дату, после которой всё выключится само.

   Что делает:
   1. Снегопад — один <canvas> поверх всего приложения, клики проходят
      насквозь. Снежинки — заранее нарисованные «спрайты», не чаще
      60 кадров/с, пауза, когда приложение свёрнуто. В «Лёгкой графике»
      снег реже и 30 кадров/с, а если устройство всё равно не тянет —
      снегопад сам становится реже.
   2. Гирлянда сверху экрана (вид — в winter.css).
   3. Переключатели «Новогодняя музыка» и «Снегопад» на главной, сразу
      под «Звуками интерфейса» и «Лёгкой графикой». Выбор запоминается.
   4. Музыка — синтез через Web Audio, без mp3-файлов: музыкальная
      шкатулка, мягкие аккорды, бубенцы. По кругу: Jingle Bells,
      We Wish You a Merry Christmas, Carol of the Bells и спокойные
      «зимние колыбельные» между ними. Браузеры не дают играть звук без
      касания, поэтому музыка начинается с первого тапа — тихо, плавно.
      Замолкает, когда приложение свёрнуто, и приглушается, пока
      играет видео со звуком.
   5. «Сторож»: раз в пару секунд проверяет, что снег, гирлянда и
      переключатели на месте, и возвращает их, если их что-то удалило.

   Из консоли: MCWinter.snow(false), MCWinter.music(true),
   MCWinter.destroy() — убрать всё до перезагрузки страницы.
   ===================================================================== */
(function () {
    'use strict';
    if (window.MCWinter) return;

    var CONFIG = {
        ENABLED: true,
        UNTIL: '',            // 'ГГГГ-ММ-ДД' — после этого дня оформление выключится само. '' — без срока
        SNOW: true,           // снегопад по умолчанию
        GARLAND: true,        // гирлянда сверху
        MUSIC: true,          // музыка по умолчанию (если игрок не выключил «Звуки интерфейса»)
        MUSIC_VOLUME: 0.6     // общая громкость музыки, 0…1
    };

    if (!CONFIG.ENABLED) return;
    if (CONFIG.UNTIL) {
        var until = new Date(CONFIG.UNTIL + 'T23:59:59');
        if (!isNaN(until) && new Date() > until) return;
    }

    var root = document.documentElement;
    var tg = window.Telegram && window.Telegram.WebApp;

    var KEY_SNOW = 'mc_winter_snow';
    var KEY_MUSIC = 'mc_winter_music';
    var KEY_HINT = 'mc_winter_hint';

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
    function safe(fn) { try { fn(); } catch (e) {} }
    function isLite() { return root.classList.contains('perf-lite'); }

    function greeting() {
        var d = new Date(), m = d.getMonth(), y = d.getFullYear();
        if (m === 11) return 'С наступающим ' + (y + 1) + '!';
        if (m === 0 && d.getDate() <= 14) return 'С Новым ' + y + ' годом!';
        return 'Зимний сезон';
    }

    // Класс и текст заставки ставим сразу — до того, как нарисуется страница
    root.classList.add('wn-on');
    root.style.setProperty('--wn-greet', JSON.stringify(greeting()));

    var state = {
        snow: lsGet(KEY_SNOW) !== null ? lsGet(KEY_SNOW) === '1' : CONFIG.SNOW,
        music: lsGet(KEY_MUSIC) !== null ? lsGet(KEY_MUSIC) === '1' : (CONFIG.MUSIC && lsGet('mc_sound') !== '0')
    };

    /* =================================================================
       1. СНЕГОПАД
       ================================================================= */
    var Snow = (function () {
        var canvas = null, ctx = null, W = 0, H = 0, dpr = 1;
        var flakes = [], dot = null, star = null;
        var raf = 0, running = false, wanted = false, lastT = 0;
        var wind = 0, windTo = 0, windAt = 0;
        var lastScroll = 0, scrollDelta = 0;
        var perfT0 = 0, perfPrev = 0, perfFrames = 0, perfSlow = 0, density = 1;

        function sprite(size, draw) {
            var c = document.createElement('canvas');
            c.width = c.height = size;
            draw(c.getContext('2d'), size);
            return c;
        }
        function makeSprites() {
            // Мягкая круглая снежинка
            dot = sprite(32, function (g, s) {
                var r = s / 2, grd = g.createRadialGradient(r, r, 0, r, r, r);
                grd.addColorStop(0, 'rgba(255,255,255,1)');
                grd.addColorStop(0.35, 'rgba(255,255,255,0.85)');
                grd.addColorStop(0.7, 'rgba(224,242,254,0.22)');
                grd.addColorStop(1, 'rgba(224,242,254,0)');
                g.fillStyle = grd;
                g.fillRect(0, 0, s, s);
            });
            // Резная снежинка для ближних хлопьев
            star = sprite(48, function (g, s) {
                var r = s / 2;
                g.translate(r, r);
                g.strokeStyle = 'rgba(240,249,255,0.95)';
                g.lineCap = 'round';
                g.lineWidth = 2.2;
                g.shadowColor = 'rgba(186,230,253,0.9)';
                g.shadowBlur = 4;
                for (var i = 0; i < 6; i++) {
                    g.beginPath();
                    g.moveTo(0, 0); g.lineTo(0, -r * 0.8);
                    g.moveTo(0, -r * 0.42); g.lineTo(-r * 0.2, -r * 0.6);
                    g.moveTo(0, -r * 0.42); g.lineTo(r * 0.2, -r * 0.6);
                    g.stroke();
                    g.rotate(Math.PI / 3);
                }
            });
        }

        function newFlake(anywhere) {
            var u = Math.random();
            var z = u * u;                       // 0 — далеко и мелко, 1 — близко и крупно
            var f = {
                z: z,
                x: Math.random() * W,
                y: anywhere ? Math.random() * H : -12 - Math.random() * 40,
                r: 1 + z * 3,                     // радиус, px
                vy: 16 + z * 44 + Math.random() * 8,
                amp: 5 + z * 16,                  // покачивание из стороны в сторону
                freq: 0.4 + Math.random() * 0.9,
                ph: Math.random() * 6.283,
                a: 0.32 + z * 0.55,
                star: z > 0.55 && Math.random() < 0.4,
                rot: Math.random() * 6.283,
                vr: (Math.random() - 0.5) * 1.2
            };
            if (f.star) f.r *= 2.3;
            return f;
        }

        function targetCount() {
            var lite = isLite();
            var n = (W * H) / (lite ? 15000 : 5200);
            n = Math.min(n, lite ? 60 : 150);
            return Math.max(12, Math.round(n * density));
        }
        function fit() {
            var n = targetCount();
            while (flakes.length < n) flakes.push(newFlake(true));
            if (flakes.length > n) flakes.length = n;
        }

        function resize() {
            if (!canvas) return;
            W = Math.max(1, canvas.clientWidth || window.innerWidth);
            H = Math.max(1, canvas.clientHeight || window.innerHeight);
            dpr = Math.min(window.devicePixelRatio || 1, isLite() ? 1 : 1.5);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            fit();
        }

        function update(dt, t) {
            if (t > windAt) {
                windTo = (Math.random() - 0.5) * 36;
                windAt = t + 5000 + Math.random() * 4000;
            }
            wind += (windTo - wind) * Math.min(1, dt * 0.5);

            // Прокрутка: ближние снежинки чуть «отстают» — объём, как за окном
            var sd = scrollDelta;
            scrollDelta = 0;
            if (sd > 60) sd = 60; else if (sd < -60) sd = -60;

            for (var i = 0; i < flakes.length; i++) {
                var f = flakes[i];
                f.y += f.vy * dt - sd * (0.06 + f.z * 0.3);
                f.x += wind * (0.4 + f.z * 0.6) * dt;
                f.rot += f.vr * dt;
                if (f.y > H + 24) { f.y = -16 - Math.random() * 24; f.x = Math.random() * W; }
                else if (f.y < -48) { f.y = H + 12; f.x = Math.random() * W; }
                if (f.x < -40) f.x += W + 80;
                else if (f.x > W + 40) f.x -= W + 80;
            }
        }

        function draw(t) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            var ts = t / 1000;
            for (var i = 0; i < flakes.length; i++) {
                var f = flakes[i];
                var x = f.x + Math.sin(ts * f.freq + f.ph) * f.amp;
                ctx.globalAlpha = f.a;
                if (f.star) {
                    var c = Math.cos(f.rot), s = Math.sin(f.rot);
                    ctx.setTransform(c * dpr, s * dpr, -s * dpr, c * dpr, x * dpr, f.y * dpr);
                    ctx.drawImage(star, -f.r, -f.r, f.r * 2, f.r * 2);
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                } else {
                    var d = f.r * 3.2; // у спрайта мягкие края — рисуем чуть крупнее
                    ctx.drawImage(dot, x - d / 2, f.y - d / 2, d, d);
                }
            }
            ctx.globalAlpha = 1;
        }

        // Если кадров стабильно меньше 40 в секунду — снега становится меньше
        function watchPerf(t) {
            if (!perfT0 || t - perfPrev > 400) { perfT0 = t; perfPrev = t; perfFrames = 0; return; }
            perfPrev = t;
            perfFrames++;
            if (t - perfT0 < 2000) return;
            var fps = perfFrames * 1000 / (t - perfT0);
            perfT0 = t;
            perfFrames = 0;
            if (fps < 40 && density > 0.35) {
                if (++perfSlow >= 2) { density = Math.max(0.35, density * 0.7); perfSlow = 0; fit(); }
            } else {
                perfSlow = 0;
            }
        }

        function frame(t) {
            raf = 0;
            if (!running) return;
            raf = requestAnimationFrame(frame);
            watchPerf(t);
            var gap = isLite() ? 31 : 15;   // не чаще 30 / 60 кадров в секунду
            if (lastT && t - lastT < gap) return;
            var dt = lastT ? (t - lastT) / 1000 : 0.016;
            if (dt > 0.1) dt = 0.1;         // после паузы — без рывка
            lastT = t;
            update(dt, t);
            draw(t);
        }

        function create() {
            canvas = document.createElement('canvas');
            canvas.className = 'wn-snow';
            canvas.setAttribute('aria-hidden', 'true');
            // Стили прямо тут: снег не зависит от того, подключён ли winter.css
            canvas.style.cssText =
                'position:fixed;left:0;top:0;width:100%;height:100%;display:block;' +
                'pointer-events:none;z-index:2147483000;opacity:0;transition:opacity 1.2s ease;';
            ctx = canvas.getContext('2d');
            if (!ctx) { canvas = null; return false; }
            canvas.addEventListener('contextrestored', resize);
            if (!dot) makeSprites();
            return true;
        }

        function attach() {
            if (canvas && !canvas.isConnected && document.body) {
                document.body.appendChild(canvas);
                resize();
            }
        }

        function resume() {
            if (!wanted || running || !canvas || document.hidden) return;
            running = true;
            lastT = 0;
            perfT0 = 0;
            raf = requestAnimationFrame(frame);
        }
        function pause() {
            running = false;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        }

        var stopTimer = 0;
        function start() {
            wanted = true;
            clearTimeout(stopTimer);
            if (!document.body) return;
            if (!canvas && !create()) return;
            attach();
            resize();
            resume();
            requestAnimationFrame(function () { if (wanted && canvas) canvas.style.opacity = '1'; });
        }
        // Снег плавно тает, потом холст убирается со страницы совсем
        function stop() {
            wanted = false;
            if (!canvas) return;
            canvas.style.opacity = '0';
            clearTimeout(stopTimer);
            stopTimer = setTimeout(function () {
                if (wanted) return;
                pause();
                if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
            }, 1300);
        }

        window.addEventListener('scroll', function () {
            var y = window.pageYOffset || 0;
            var d = y - lastScroll;
            lastScroll = y;
            // Резкий скачок (смена вкладки, scrollTo) — не двигаем снег
            if (running && Math.abs(d) < 250) scrollDelta += d;
        }, { passive: true });

        return {
            start: start,
            stop: stop,
            pause: pause,
            resume: resume,
            resize: function () { if (canvas && wanted) resize(); },
            ensure: function () { if (wanted) { attach(); resume(); } },
            el: function () { return canvas; }
        };
    })();

    /* =================================================================
       2. ГИРЛЯНДА
       ================================================================= */
    var Garland = (function () {
        var el = null, count = 0;
        var STEP = 56; // ширина одного «провиса» провода — как в winter.css

        function build() {
            var n = Math.ceil((window.innerWidth || 400) / STEP) + 1;
            if (n === count && el) return;
            count = n;
            if (!el) {
                el = document.createElement('div');
                el.className = 'wn-garland';
                el.setAttribute('aria-hidden', 'true');
            }
            var html = '';
            for (var i = 0; i < n; i++) {
                var rot = (i % 2 ? 8 : -8) + Math.round(Math.random() * 6 - 3);
                // Бегущая волна + немного случайности, чтобы не было «механики»
                var delay = -((i % 5) * 0.56 + Math.random() * 0.35);
                var dur = 2.6 + (i % 3) * 0.45;
                html += '<i class="wn-bulb" style="--i:' + i + ';--r:' + rot + 'deg;--d:' +
                        delay.toFixed(2) + 's;--t:' + dur.toFixed(2) + 's"></i>';
            }
            el.innerHTML = html;
        }
        function ensure() {
            if (!document.body) return;
            if (!el) build();
            if (!el.isConnected) document.body.appendChild(el);
        }
        function remove() {
            if (el && el.parentNode) el.parentNode.removeChild(el);
        }
        return { ensure: ensure, remove: remove, fit: function () { if (el) build(); } };
    })();

    /* =================================================================
       3. МУЗЫКА (Web Audio)
       ================================================================= */
    var Music = (function () {
        var AC = window.AudioContext || window.webkitAudioContext;
        var ctx = null, out = null, duckNode = null, bus = null, noiseBuf = null;
        var wanted = false, hidden = false, ducked = false;
        var timer = 0, suspendTimer = 0;
        var song = null, songIdx = -1, evIdx = 0, songT0 = 0;
        var listeners = [];

        var LOOKAHEAD = 0.5;   // на сколько секунд вперёд расставляем ноты
        var TICK_MS = 120;

        // ---------- Ноты и аккорды ----------
        var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
        function acc(s) { return s === '#' ? 1 : s === 'b' ? -1 : 0; }
        function noteMidi(s) {
            var m = /^([A-G])(#|b)?(\d)$/.exec(s);
            return m ? 12 * (parseInt(m[3], 10) + 1) + PC[m[1]] + acc(m[2]) : null;
        }
        function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

        // «E5:1 G5:0.5 -:1» → ноты с долями; «-» — пауза, «|» — просто черта такта
        function parseLine(str) {
            var notes = [], t = 0;
            String(str || '').split(/\s+/).forEach(function (tok) {
                if (!tok || tok === '|') return;
                var p = tok.split(':'), d = parseFloat(p[1]) || 1;
                if (p[0] !== '-') notes.push({ t: t, m: noteMidi(p[0]) });
                t += d;
            });
            return { notes: notes, len: t };
        }

        var QUAL = { '': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'm7': [0, 3, 7, 10],
                     'maj7': [0, 4, 7, 11], '6': [0, 4, 7, 9] };
        function chord(sym) {
            var m = /^([A-G])(#|b)?(maj7|m7|m|7|6)?(?:\/([A-G])(#|b)?)?$/.exec(sym);
            if (!m) return null;
            var rootPc = (PC[m[1]] + acc(m[2]) + 12) % 12;
            return {
                root: rootPc,
                ints: QUAL[m[3] || ''],
                bass: m[4] ? (PC[m[4]] + acc(m[5]) + 12) % 12 : rootPc
            };
        }
        function padVoicing(ch) {
            var r = 48 + ch.root;
            if (r < 53) r += 12; // от фа малой до ми первой октавы
            return ch.ints.map(function (i) { return r + i; });
        }
        function bassNote(ch) {
            var b = 36 + ch.bass;
            if (b < 38) b += 12; // ре большой … до-диез малой
            return b;
        }

        var VEL = { mel: 0.16, mel2: 0.075, arp: 0.042, bass: 0.1, pad: 0.016, jingle: 0.028, echo: 0.035 };

        // Аккомпанемент: какие партии звучат в каждом такте
        var STYLE = {
            intro:      { bass: 1 },
            calm:       { pad: 1, bass: 1 },
            soft:       { pad: 1, bass: 2 },
            bells:      { pad: 1, bass: 2, arp: 1, jingle: 1 },
            waltz:      { pad: 1, bass: 1, arp: 1 },
            waltzBells: { pad: 1, bass: 1, arp: 1, jingle: 1 }
        };

        function accompany(ev, ch, t0, len, st) {
            var pad = padVoicing(ch), b = bassNote(ch);
            if (st.pad) ev.push({ t: t0, k: 'pad', ms: pad, d: len, v: VEL.pad });
            if (st.bass) {
                ev.push({ t: t0, k: 'bass', m: b, v: VEL.bass });
                if (st.bass === 2 && len >= 4) ev.push({ t: t0 + 2, k: 'bass', m: b + 7, v: VEL.bass * 0.8 });
            }
            if (st.arp) {
                for (var i = 1; i < len; i++) ev.push({ t: t0 + i, k: 'box', m: pad[i % pad.length], v: VEL.arp });
            }
            if (st.jingle) {
                for (var j = 0; j < len; j++) ev.push({ t: t0 + j, k: 'jingle', v: VEL.jingle * (j % 2 ? 1 : 0.7) });
            }
        }

        function compile(def) {
            var ev = [], t = 0, meter = def.meter;
            if (def.pickup) {
                var pk = parseLine(def.pickup);
                pk.notes.forEach(function (n) { ev.push({ t: n.t, k: 'box', m: n.m, v: VEL.mel }); });
                t = pk.len;
            }
            def.parts.forEach(function (p) {
                var st = STYLE[p.style] || STYLE.calm;
                var vel = p.vel || 1;
                var mel = parseLine(p.mel);
                mel.notes.forEach(function (n) { ev.push({ t: t + n.t, k: 'box', m: n.m, v: VEL.mel * vel }); });
                if (p.mel2) {
                    parseLine(p.mel2).notes.forEach(function (n) { ev.push({ t: t + n.t, k: 'box', m: n.m, v: VEL.mel2 * vel }); });
                }
                var bars = p.chords.split(/\s+/).filter(Boolean);
                bars.forEach(function (sym, bi) {
                    var bt = t + bi * meter;
                    var segs = sym.split('+');            // «Am7+D7» — два аккорда в такте
                    var half = Math.ceil(meter / 2);
                    segs.forEach(function (s, si) {
                        var ch = chord(s);
                        if (!ch) return;
                        var off = segs.length === 1 || si === 0 ? 0 : half;
                        var len = segs.length === 1 ? meter : (si === 0 ? half : meter - half);
                        accompany(ev, ch, bt + off, len, st);
                    });
                });
                t += Math.max(mel.len, bars.length * meter);
            });
            ev.sort(function (a, b) { return a.t - b.t; });
            return { name: def.name, bpm: def.bpm, len: t, events: ev };
        }

        function rep(s, n) { var r = ''; for (var i = 0; i < n; i++) r += s + ' | '; return r; }

        // ---------- Мелодии (народные / общественное достояние) ----------
        var JINGLE_MEL =
            'E5:1 E5:1 E5:2 | E5:1 E5:1 E5:2 | E5:1 G5:1 C5:1.5 D5:0.5 | E5:4 | ' +
            'F5:1 F5:1 F5:1.5 F5:0.5 | F5:1 E5:1 E5:1 E5:0.5 E5:0.5 | E5:1 D5:1 D5:1 E5:1 | D5:2 G5:2 | ' +
            'E5:1 E5:1 E5:2 | E5:1 E5:1 E5:2 | E5:1 G5:1 C5:1.5 D5:0.5 | E5:4 | ' +
            'F5:1 F5:1 F5:1.5 F5:0.5 | F5:1 E5:1 E5:1 E5:0.5 E5:0.5 | G5:1 G5:1 F5:1 D5:1 | C5:4';
        var JINGLE_CH = 'C C C C F C D7 G7 C C C C F C G7 C';

        var WISH_MEL =
            'G5:1 G5:0.5 A5:0.5 G5:0.5 F#5:0.5 | E5:1 E5:1 E5:1 | A5:1 A5:0.5 B5:0.5 A5:0.5 G5:0.5 | F#5:1 D5:1 D5:1 | ' +
            'B5:1 B5:0.5 C6:0.5 B5:0.5 A5:0.5 | G5:1 E5:1 D5:0.5 D5:0.5 | E5:1 A5:1 F#5:1 | ';
        var WISH_CH = 'G C A7 D B7 Em Am7+D7 G';

        var OSTINATO = 'Bb5:1 A5:0.5 Bb5:0.5 G5:1';
        var CAROL_CH = 'Gm Bb/F Eb Gm/D Gm Bb/F Eb Gm/D';

        var SONGS = {
            jingle: {
                name: 'Jingle Bells', bpm: 112, meter: 4,
                parts: [
                    { mel: JINGLE_MEL, chords: JINGLE_CH, style: 'soft' },
                    { mel: JINGLE_MEL, chords: JINGLE_CH, style: 'bells' }
                ]
            },
            wish: {
                name: 'We Wish You a Merry Christmas', bpm: 132, meter: 3, pickup: 'D5:1',
                parts: [
                    { mel: WISH_MEL + 'G5:2 D5:1', chords: WISH_CH, style: 'waltz' },
                    { mel: WISH_MEL + 'G5:2 D5:1', chords: WISH_CH, style: 'waltzBells' },
                    { mel: WISH_MEL + 'G5:3', chords: WISH_CH, style: 'waltz', vel: 0.9 }
                ]
            },
            carol: {
                name: 'Carol of the Bells', bpm: 150, meter: 3,
                parts: [
                    { mel: rep(OSTINATO, 4), chords: 'Gm Gm Gm Gm', style: 'intro', vel: 0.85 },
                    { mel: rep(OSTINATO, 8), chords: CAROL_CH, style: 'calm' },
                    { mel: rep(OSTINATO, 8), mel2: rep('D6:1 C6:0.5 D6:0.5 Bb5:1', 8), chords: CAROL_CH, style: 'calm' },
                    { mel: rep(OSTINATO, 3) + 'G5:3', chords: 'Gm Bb/F Eb Gm', style: 'calm', vel: 0.75 }
                ]
            }
        };

        // ---------- «Зимняя колыбельная»: спокойная связка между песнями ----------
        // Каждый раз немного другая: ноты пентатоники падают, как снежинки.
        function lullaby(tonicName, minor, chords) {
            var tonic = PC[tonicName[0]] + acc(tonicName[1]);
            var steps = minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
            var scale = [];
            for (var m = 70; m <= 88; m++) {
                if (steps.indexOf(((m - tonic) % 12 + 12) % 12) !== -1) scale.push(m);
            }
            var idx = Math.floor(scale.length / 2);
            var slots = [0, 1, 1.5, 2, 2.5, 3];
            var bars = chords.split(' ');
            var song = compile({
                name: 'Зимняя колыбельная', bpm: 72, meter: 4,
                parts: [{ mel: '-:' + bars.length * 4, chords: chords, style: 'calm' }]
            });
            bars.forEach(function (c, bi) {
                var picks = slots.filter(function () { return Math.random() < 0.42; });
                if (!picks.length) picks = [0];
                picks.forEach(function (s) {
                    var jump = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
                    idx = Math.max(0, Math.min(scale.length - 1, idx + jump));
                    var at = bi * 4 + s, m = scale[idx];
                    song.events.push({ t: at, k: 'box', m: m, v: VEL.mel * (0.6 + Math.random() * 0.2) });
                    song.events.push({ t: at + 0.75, k: 'box', m: m + 12, v: VEL.echo }); // эхо октавой выше
                });
            });
            song.events.sort(function (a, b) { return a.t - b.t; });
            return song;
        }

        var PLAYLIST = [
            function () { return compile(SONGS.jingle); },
            function () { return lullaby('G', false, 'Gmaj7 Em7 Cmaj7 D6'); },
            function () { return compile(SONGS.wish); },
            function () { return lullaby('G', true, 'Ebmaj7 Cm7 Gm7 Gm7'); },
            function () { return compile(SONGS.carol); },
            function () { return lullaby('C', false, 'Cmaj7 Am7 Fmaj7 G6'); }
        ];

        // ---------- Инструменты ----------
        function boxNote(at, m, vel) {
            var f = hz(m);
            var len = Math.min(2.6, Math.max(0.7, 2.3 * Math.pow(520 / f, 0.4)));
            var g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(vel, at + 0.005);
            g.gain.exponentialRampToValueAtTime(0.0001, at + len);
            g.connect(bus);

            var o1 = ctx.createOscillator();
            o1.type = 'sine';
            o1.frequency.value = f;
            o1.connect(g);

            // Октавный обертон — «металл» шкатулки, гаснет быстрее основного тона
            var o2 = ctx.createOscillator(), g2 = ctx.createGain();
            o2.type = 'sine';
            o2.frequency.value = f * 2;
            g2.gain.setValueAtTime(0.32, at);
            g2.gain.exponentialRampToValueAtTime(0.02, at + len * 0.5);
            o2.connect(g2); g2.connect(g);

            // Короткий звон в начале ноты
            var o3 = ctx.createOscillator(), g3 = ctx.createGain();
            o3.type = 'sine';
            o3.frequency.value = f * 4.07;
            g3.gain.setValueAtTime(0.0001, at);
            g3.gain.exponentialRampToValueAtTime(0.16, at + 0.003);
            g3.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
            o3.connect(g3); g3.connect(g);

            o1.start(at); o2.start(at); o3.start(at);
            o1.stop(at + len + 0.05); o2.stop(at + len + 0.05); o3.stop(at + 0.12);
            o1.onended = function () { safe(function () { g.disconnect(); }); };
        }

        function padChord(at, mids, dur, vel) {
            var lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 1200;
            lp.Q.value = 0.4;
            var g = ctx.createGain();
            var attack = Math.min(0.9, dur * 0.4), rel = 1.4;
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(vel, at + attack);
            g.gain.setValueAtTime(vel, at + dur);
            g.gain.exponentialRampToValueAtTime(0.0001, at + dur + rel);
            lp.connect(g);
            g.connect(bus);
            var end = at + dur + rel + 0.05, first = null;
            mids.forEach(function (m) {
                [0, 7].forEach(function (cents) {
                    var o = ctx.createOscillator();
                    o.type = 'triangle';
                    o.frequency.value = hz(m);
                    o.detune.value = cents;
                    o.connect(lp);
                    o.start(at);
                    o.stop(end);
                    if (!first) first = o;
                });
            });
            if (first) first.onended = function () { safe(function () { g.disconnect(); lp.disconnect(); }); };
        }

        function bassNote2(at, m, vel) {
            var f = hz(m), len = 1.5;
            var g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(vel, at + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, at + len);
            g.connect(bus);
            var o = ctx.createOscillator();
            o.type = 'triangle';
            o.frequency.value = f;
            o.connect(g);
            // Октава выше — чтобы бас было слышно и в динамике телефона
            var o2 = ctx.createOscillator(), g2 = ctx.createGain();
            o2.type = 'sine';
            o2.frequency.value = f * 2;
            g2.gain.value = 0.5;
            o2.connect(g2); g2.connect(g);
            o.start(at); o2.start(at);
            o.stop(at + len + 0.05); o2.stop(at + len + 0.05);
            o.onended = function () { safe(function () { g.disconnect(); }); };
        }

        function jingle(at, vel) {
            if (!noiseBuf) {
                noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
                var d = noiseBuf.getChannelData(0);
                for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            }
            var src = ctx.createBufferSource();
            src.buffer = noiseBuf;
            var bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 8800;
            bp.Q.value = 0.9;
            var g = ctx.createGain();
            // Два коротких «встряха» бубенцов
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(vel * 0.7, at + 0.004);
            g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
            g.gain.setValueAtTime(0.0001, at + 0.055);
            g.gain.exponentialRampToValueAtTime(vel, at + 0.059);
            g.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
            src.connect(bp); bp.connect(g); g.connect(bus);
            src.start(at, Math.random() * 0.5);
            src.stop(at + 0.2);
            src.onended = function () { safe(function () { g.disconnect(); }); };
        }

        function playEvent(ev, at, spb) {
            if (ev.k === 'box') boxNote(at, ev.m, ev.v);
            else if (ev.k === 'pad') padChord(at, ev.ms, ev.d * spb, ev.v);
            else if (ev.k === 'bass') bassNote2(at, ev.m, ev.v);
            else if (ev.k === 'jingle') jingle(at, ev.v);
        }

        // ---------- Звуковой движок ----------
        function impulse(sec) {
            var rate = ctx.sampleRate, len = Math.floor(rate * sec);
            var buf = ctx.createBuffer(2, len, rate);
            for (var ch = 0; ch < 2; ch++) {
                var d = buf.getChannelData(ch);
                for (var i = 0; i < len; i++) {
                    var k = 1 - i / len;
                    d[i] = (Math.random() * 2 - 1) * k * k * k;
                }
            }
            return buf;
        }

        function ensureCtx() {
            if (ctx) return ctx;
            if (!AC) return null;
            try { ctx = new AC({ latencyHint: 'playback' }); }
            catch (e) { try { ctx = new AC(); } catch (e2) { return null; } }

            out = ctx.createGain();
            out.gain.value = 0.0001;
            duckNode = ctx.createGain();
            duckNode.gain.value = 1;
            bus = ctx.createGain();

            var tone = ctx.createBiquadFilter();
            tone.type = 'lowpass';
            tone.frequency.value = 7000;

            var comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.ratio.value = 3;
            comp.attack.value = 0.01;
            comp.release.value = 0.25;

            // «Зал» — свёртка с искусственным эхом
            var verb = ctx.createConvolver();
            verb.buffer = impulse(2.4);
            var wet = ctx.createGain();
            wet.gain.value = 0.32;

            bus.connect(tone);
            tone.connect(duckNode);
            bus.connect(verb);
            verb.connect(wet);
            wet.connect(duckNode);
            duckNode.connect(out);
            out.connect(comp);
            comp.connect(ctx.destination);

            ctx.onstatechange = notify;
            return ctx;
        }

        function nextSong(at) {
            songIdx = (songIdx + 1) % PLAYLIST.length;
            song = PLAYLIST[songIdx]();
            evIdx = 0;
            songT0 = at;
            notify();
        }

        function tick() {
            if (!ctx || !wanted || hidden || ctx.state !== 'running') return;
            var now = ctx.currentTime;
            if (!song) nextSong(now + 0.15);
            var guard = 0;
            while (song && guard++ < 5000) {
                var spb = 60 / song.bpm;
                if (evIdx >= song.events.length) {
                    var end = songT0 + (song.len + 1) * spb; // +1 доля тишины между песнями
                    if (end < now + LOOKAHEAD) { nextSong(Math.max(end, now + 0.05)); continue; }
                    break;
                }
                var ev = song.events[evIdx];
                var at = songT0 + ev.t * spb;
                if (at > now + LOOKAHEAD) break;
                evIdx++;
                if (at < now - 0.05) continue; // приложение «спало» — пропущенное пачкой не играем
                safe(function () { playEvent(ev, at, spb); });
            }
        }

        // Плавно к громкости v примерно за sec секунд (звук слышен сразу, без «мёртвой» паузы)
        function fadeTo(v, sec) {
            if (!ctx) return;
            var g = out.gain, now = ctx.currentTime;
            safe(function () {
                g.cancelScheduledValues(now);
                g.setValueAtTime(g.value, now);
                g.setTargetAtTime(v, now, sec / 3);
            });
        }

        function start() {
            wanted = true;
            clearTimeout(suspendTimer);
            if (!ensureCtx()) return false;
            if (!timer) timer = setInterval(tick, TICK_MS);
            if (hidden) return true;
            if (ctx.state !== 'running') {
                safe(function () {
                    var p = ctx.resume();
                    if (p && p.then) p.then(function () { tick(); notify(); }, function () {});
                });
            }
            fadeTo(CONFIG.MUSIC_VOLUME, 3);
            tick();
            notify();
            return true;
        }

        function stop() {
            wanted = false;
            notify();
            if (!ctx) return;
            fadeTo(0.0001, 0.6);
            clearTimeout(suspendTimer);
            suspendTimer = setTimeout(function () {
                if (wanted || !ctx) return;
                clearInterval(timer);
                timer = 0;
                safe(function () { ctx.suspend(); });
            }, 700);
        }

        function setHidden(h) {
            if (hidden === h) return;
            hidden = h;
            if (!ctx) return;
            if (h) safe(function () { ctx.suspend(); });
            else if (wanted) start();
        }

        function duck(on) {
            on = !!on;
            if (ducked === on) return;
            ducked = on;
            if (!ctx) return;
            safe(function () { duckNode.gain.setTargetAtTime(on ? 0.0001 : 1, ctx.currentTime, on ? 0.12 : 0.6); });
        }

        function running() { return !!(ctx && ctx.state === 'running' && wanted && !hidden); }

        function notify() { listeners.forEach(function (fn) { safe(fn); }); }

        return {
            start: start,
            stop: stop,
            setHidden: setHidden,
            duck: duck,
            isDucked: function () { return ducked; },
            isWanted: function () { return wanted; },
            isRunning: running,
            songName: function () { return song ? song.name : ''; },
            onChange: function (fn) { listeners.push(fn); },
            supported: !!AC
        };
    })();

    /* =================================================================
       4. ПЕРЕКЛЮЧАТЕЛИ НА ГЛАВНОЙ
       ================================================================= */
    var ICON_NOTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>';
    var ICON_FLAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12L12 2M9.7 4.5L12 6.8L14.3 4.5M12 12L20.7 7M17.3 6.3L16.5 9.4L19.6 10.2M12 12L20.7 17M19.6 13.8L16.5 14.6L17.3 17.7M12 12L12 22M14.3 19.5L12 17.2L9.7 19.5M12 12L3.3 17M6.7 17.7L7.5 14.6L4.4 13.8M12 12L3.3 7M4.4 10.2L7.5 9.4L6.7 6.3"/></svg>';

    function haptic() {
        safe(function () { if (tg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged(); });
    }

    function makeCard(id, icon, title, extraAttr) {
        var el = document.createElement('div');
        el.className = 'snd-toggle-card wn-toggle';
        el.id = id;
        if (extraAttr) el.setAttribute(extraAttr[0], extraAttr[1]);
        el.innerHTML =
            '<div class="snd-ico">' + icon + '</div>' +
            '<div class="snd-texts">' +
                '<div class="module-title">' + title + '</div>' +
                '<div class="module-sub"></div>' +
            '</div>' +
            '<div class="mc-switch"><i></i></div>';
        return el;
    }

    var UI = {
        ensure: function () {
            var anchor = document.getElementById('liteToggleCard') || document.getElementById('sndToggleCard');
            if (!anchor || !anchor.parentNode) return;
            var music = document.getElementById('wnMusicCard');
            if (!music) {
                // data-snd="off" — без щелчка интерфейса поверх музыки
                music = makeCard('wnMusicCard', ICON_NOTE, 'Новогодняя музыка', ['data-snd', 'off']);
                music.addEventListener('click', function () { setMusic(!state.music); haptic(); });
                anchor.parentNode.insertBefore(music, anchor.nextSibling);
            }
            if (!document.getElementById('wnSnowCard')) {
                var snow = makeCard('wnSnowCard', ICON_FLAKE, 'Снегопад');
                snow.addEventListener('click', function () {
                    setSnow(!state.snow);
                    haptic();
                    // Щелчок интерфейса, как у соседних переключателей (MCSound из script.js)
                    safe(function () { if (window.MCSound) window.MCSound.play('tap'); });
                });
                music.parentNode.insertBefore(snow, music.nextSibling);
            }
            UI.render();
        },
        render: function () {
            var m = document.getElementById('wnMusicCard');
            if (m) {
                var playing = Music.isRunning();
                m.classList.toggle('on', state.music);
                m.classList.toggle('playing', playing);
                var sub = m.querySelector('.module-sub');
                var text = !Music.supported ? 'Не поддерживается на этом устройстве'
                    : !state.music ? 'Выключена'
                    : playing && Music.songName() ? 'Сейчас: ' + Music.songName()
                    : 'Заиграет от первого касания';
                if (sub && sub.textContent !== text) sub.textContent = text;
            }
            var s = document.getElementById('wnSnowCard');
            if (s) {
                s.classList.toggle('on', state.snow);
                var ss = s.querySelector('.module-sub');
                var st = state.snow ? 'Падает поверх всего приложения' : 'Выключен';
                if (ss && ss.textContent !== st) ss.textContent = st;
            }
        },
        remove: function () {
            ['wnMusicCard', 'wnSnowCard'].forEach(function (id) {
                var el = document.getElementById(id);
                if (el && el.parentNode) el.parentNode.removeChild(el);
            });
        }
    };

    function setSnow(on) {
        state.snow = !!on;
        lsSet(KEY_SNOW, state.snow ? '1' : '0');
        if (state.snow) Snow.start(); else Snow.stop();
        UI.render();
    }
    function setMusic(on) {
        state.music = !!on;
        lsSet(KEY_MUSIC, state.music ? '1' : '0');
        if (state.music) Music.start(); else Music.stop();
        UI.render();
    }

    // Один раз подсказываем, где выключить музыку
    var hinted = lsGet(KEY_HINT) === '1';
    Music.onChange(function () {
        UI.render();
        if (!hinted && Music.isRunning()) {
            hinted = true;
            lsSet(KEY_HINT, '1');
            setTimeout(function () {
                if (typeof window.showToast === 'function') {
                    safe(function () { window.showToast('🎄 Новогодняя музыка', 'Выключить можно на главной — «Новогодняя музыка»'); });
                }
            }, 1200);
        }
    });

    /* =================================================================
       5. ЗАПУСК, ПАУЗЫ, «СТОРОЖ»
       ================================================================= */
    // Музыке нужен тап: браузеры не дают играть звук без действия игрока.
    // Слушатель остаётся навсегда — если iOS прервёт звук (звонок,
    // сворачивание), следующий тап его вернёт.
    function onGesture(e) {
        if (!state.music || Music.isRunning()) return;
        var t = e && e.target;
        if (t && t.closest && t.closest('#wnMusicCard')) return; // тап по самому переключателю решит он
        Music.start();
    }
    ['touchend', 'click', 'keydown'].forEach(function (type) {
        document.addEventListener(type, onGesture, { capture: true, passive: true });
    });

    // Видео со звуком (скины, просмотр) — музыку приглушаем, пока оно играет
    function loudVideoPlaying() {
        var vs = document.getElementsByTagName('video');
        for (var i = 0; i < vs.length; i++) {
            var v = vs[i];
            if (!v.paused && !v.ended && !v.muted && v.volume > 0) return true;
        }
        return false;
    }
    ['play', 'playing', 'pause', 'ended', 'volumechange', 'emptied'].forEach(function (type) {
        document.addEventListener(type, function (e) {
            if (e.target && e.target.tagName === 'VIDEO') Music.duck(loudVideoPlaying());
        }, true);
    });

    // Свернули приложение — снег и музыка на паузе
    var tgActive = true;
    function applyVisibility() {
        var hidden = document.hidden || !tgActive;
        if (hidden) Snow.pause(); else Snow.resume();
        Music.setHidden(hidden);
        UI.render();
    }
    document.addEventListener('visibilitychange', applyVisibility);
    window.addEventListener('pagehide', function () { Snow.pause(); Music.setHidden(true); });
    window.addEventListener('pageshow', applyVisibility);
    if (tg && tg.onEvent) {
        safe(function () {
            tg.onEvent('deactivated', function () { tgActive = false; applyVisibility(); });
            tg.onEvent('activated', function () { tgActive = true; applyVisibility(); });
        });
    }

    // Размер экрана
    var resizeTimer = 0;
    function onResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () { Snow.resize(); Garland.fit(); }, 150);
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (tg && tg.onEvent) safe(function () { tg.onEvent('viewportChanged', onResize); });

    // Включили / выключили «Лёгкую графику» — снег перестраивается
    window.addEventListener('mc:perfmode', function () { Snow.resize(); });

    var watchdog = 0;
    function boot() {
        if (state.snow) Snow.start();
        if (CONFIG.GARLAND) Garland.ensure();
        UI.ensure();
        watchdog = setInterval(function () {
            if (!root.classList.contains('wn-on')) root.classList.add('wn-on');
            if (state.snow) Snow.ensure();
            if (CONFIG.GARLAND) Garland.ensure();
            UI.ensure();
            // Видео могли убрать со страницы прямо во время игры — снимаем приглушение
            if (Music.isDucked()) Music.duck(loudVideoPlaying());
        }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    window.MCWinter = {
        snow: function (on) { setSnow(on === undefined ? !state.snow : on); return state.snow; },
        music: function (on) { setMusic(on === undefined ? !state.music : on); return state.music; },
        destroy: function () {
            clearInterval(watchdog);
            Snow.stop();
            Music.stop();
            Garland.remove();
            UI.remove();
            root.classList.remove('wn-on');
            state.snow = false;
            state.music = false;
        }
    };
})();
