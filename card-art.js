/* =====================================================================
   АРТЫ КАРТ — единое место, где имя файла превращается в путь

   Зачем. Бот и cards.json могут называть один и тот же арт по-разному:
   в базе бота до сих пор встречается «exclusive_card_1.png», а в images/
   картинка давно пережата в .webp. Раньше каждый экран угадывал путь
   сам, и там, где не угадал, карта просто пропадала (так было в тирлисте).

   Теперь путь ищется по порядку:
     1. карта из каталога (cards.json) — по id, по имени файла, по названию;
     2. то же имя файла, но .webp — все арты в репозитории в этом формате;
     3. файл ровно так, как его назвал бот;
     4. заглушка images/default.webp — дырок на экране не бывает.

   Подключать до script.js.
   ===================================================================== */
(function (global) {
    'use strict';

    var DIR = 'images/';
    var THUMBS = 'images/thumbs/';
    var PLACEHOLDER = 'images/default.webp';

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // «папка/yu.PNG» → «yu»
    function stem(file) {
        return String(file || '').replace(/^.*[\/\\]/, '').replace(/\.[a-z0-9]+$/i, '').trim();
    }

    // Любая картинка → .webp. Видео и пустые имена не трогаем.
    function webp(file) {
        return String(file || '').replace(/\.(jpe?g|png)$/i, '.webp');
    }

    /* ---------- Поиск карты в каталоге ---------- */

    var index = null, indexedFrom = null;

    function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }

    function getIndex() {
        var cards = global.allCards;
        if (!cards || !cards.length) return null;
        if (index && indexedFrom === cards) return index;
        index = { id: Object.create(null), stem: Object.create(null), name: Object.create(null) };
        indexedFrom = cards;
        cards.forEach(function (c) {
            var s = stem(c.file).toLowerCase(), n = norm(c.name);
            index.id[c.id] = c;
            if (s && !index.stem[s]) index.stem[s] = c;
            // Одно имя у нескольких карт — по имени уже не угадать, какая нужна
            if (n) index.name[n] = index.name[n] === undefined ? c : null;
        });
        return index;
    }

    // ref — карта ({id, file, name}) или просто имя файла
    function find(ref) {
        var ix = getIndex();
        if (!ix || !ref) return null;
        if (typeof ref === 'string') return ix.stem[stem(ref).toLowerCase()] || null;
        return ix.id[ref.id] || ix.stem[stem(ref.file).toLowerCase()] || ix.name[norm(ref.name)] || null;
    }

    /* ---------- Пути ---------- */

    // Все варианты полного арта — от самого вероятного к запасным
    function variants(ref) {
        var file = typeof ref === 'string' ? ref : (ref && ref.file) || '';
        var known = find(ref);
        var out = [];
        function add(f) {
            if (f && out.indexOf(DIR + f) === -1) out.push(DIR + f);
        }
        if (known) add(webp(known.file));
        add(webp(file));
        add(file);
        out.push(PLACEHOLDER);
        return out;
    }

    function full(ref) { return variants(ref)[0]; }

    function thumb(ref) {
        var s = stem(full(ref));
        return s === 'default' ? PLACEHOLDER : THUMBS + s + '.webp';
    }

    // Готовые атрибуты для <img>: src, запасные пути и обработчик ошибки.
    // opts.thumb — начать с миниатюры; opts.lazy — путь кладём в data-src.
    function attrs(ref, opts) {
        opts = opts || {};
        var list = variants(ref);
        if (opts.thumb) list.unshift(thumb(ref));
        return (opts.lazy ? 'data-src' : 'src') + '="' + esc(list[0]) + '" ' +
               'data-fb="' + esc(list.slice(1).join('|')) + '" onerror="mcImgFallback(this)"';
    }

    // Поставить арт на уже существующий <img>
    function apply(img, ref) {
        if (!img) return;
        var list = variants(ref);
        img.setAttribute('data-fb', list.slice(1).join('|'));
        img.onerror = function () { mcImgFallback(img); };
        img.src = list[0];
    }

    // Не загрузилось — берём следующий путь из data-fb («a|b|c»)
    global.mcImgFallback = function (img) {
        if (!img) return;
        var rest = (img.getAttribute('data-fb') || '').split('|').filter(Boolean);
        var next = rest.shift();
        if (next) {
            if (rest.length) img.setAttribute('data-fb', rest.join('|'));
            else img.removeAttribute('data-fb');
            if (next === PLACEHOLDER) img.classList.add('is-placeholder');
            img.src = next;
            return;
        }
        img.onerror = null;
        if (typeof global.cardImageLoaded === 'function') global.cardImageLoaded(img);
    };

    global.MCArt = {
        PLACEHOLDER: PLACEHOLDER,
        webp: webp, stem: stem, find: find,
        full: full, thumb: thumb, attrs: attrs, apply: apply
    };
})(window);
