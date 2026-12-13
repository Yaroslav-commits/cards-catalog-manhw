/* =====================================================================
   УНИВЕРСАЛЬНЫЙ ПРОГРУЗЧИК КАРТИНОК (стили — img-loader.css)

   Неоновая спираль, как у карт в каталоге, теперь на ВСЕХ картинках
   и видео-скинах приложения: аватарки, топы, владельцы, тирлисты,
   мастерская, призыв, окно карты, коллекция и т.д.

   Как работает: следим за страницей (MutationObserver). Появилась
   картинка, которая ещё не загрузилась, — вешаем ей класс .mc-ld
   (спираль рисуется её же фоном). Пришло событие load / error —
   снимаем. Поменяли src — спираль появляется снова, пока грузится
   новая. Разметку и другие скрипты трогать не нужно: всё, что
   нарисуется в будущем, подхватится само.

   Без спирали (список SKIP ниже):
   • карты каталога и любимых — у них своя спираль (.img-wrap);
   • фоны профиля (images/backgrounds/...);
   • рамки аватарок — прозрачные PNG поверх аватарки, у которой
     спираль и так есть;
   • любой элемент с атрибутом data-no-spin (и всё внутри него).
   ===================================================================== */
(function () {
    'use strict';
    if (window.MCImgLoader) return;

    var CLS = 'mc-ld';

    var SKIP = [
        // своя спираль
        '.img-wrap img', '.img-wrap video',
        // фоны профиля
        '#profileBgMedia img', '#profileBgMedia video',
        '#pubBgMedia img', '#pubBgMedia video',
        '.profile-bg-container img', '.profile-bg-container video',
        '.bg-item img', '.bg-item video',
        // рамки аватарок
        '.avatar-frame', '.lb-ava-frame', '.ws-ava-frame', '.pf-frame', '.preview-frame-img',
        // крошечные значки наград (20px)
        '.ach-rw img',
        // ручное отключение
        '[data-no-spin]', '[data-no-spin] img', '[data-no-spin] video'
    ].join(',');
    var SKIP_SRC = /\/backgrounds\//i;

    // Видео-скин на iPhone в режиме энергосбережения может вообще не начать
    // грузиться (автоплей запрещён) — тогда через 15 секунд спираль убираем,
    // чтобы не крутилась вечно.
    var VIDEO_TIMEOUT = 15000;

    function isMedia(el) {
        return el && (el.tagName === 'IMG' || el.tagName === 'VIDEO');
    }

    function skip(el, src) {
        if (SKIP_SRC.test(src)) return true;
        try { return el.matches(SKIP); } catch (e) { return false; }
    }

    // img.complete === true, если картинка уже загружена ИЛИ уже точно
    // не загрузится (ошибка) — в обоих случаях спираль не нужна.
    function isReady(el) {
        if (el.tagName === 'IMG') return el.complete;
        return el.readyState >= 2 || !!el.error;
    }

    function done(el) {
        if (el.classList.contains(CLS)) el.classList.remove(CLS);
        if (el._mcLdTimer) { clearTimeout(el._mcLdTimer); el._mcLdTimer = 0; }
    }

    function check(el) {
        var src = el.getAttribute('src');
        if (!src || skip(el, src) || isReady(el)) { done(el); return; }
        if (!el.classList.contains(CLS)) el.classList.add(CLS);
        if (el.tagName === 'VIDEO') {
            if (el._mcLdTimer) clearTimeout(el._mcLdTimer);
            el._mcLdTimer = setTimeout(function () { done(el); }, VIDEO_TIMEOUT);
        }
    }

    function scan(node) {
        if (!node || node.nodeType !== 1) return;
        if (isMedia(node)) { check(node); return; }
        if (!node.firstElementChild) return;
        var list = node.querySelectorAll('img, video');
        for (var i = 0; i < list.length; i++) check(list[i]);
    }

    // ---- Новые элементы и смена src ----
    var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
            var r = records[i];
            if (r.type === 'attributes') {
                if (isMedia(r.target) && r.target.isConnected) check(r.target);
                continue;
            }
            var added = r.addedNodes;
            for (var j = 0; j < added.length; j++) {
                // innerHTML += в цикле добавляет и тут же выкидывает узлы —
                // смотрим только те, что остались на странице
                if (added[j].nodeType === 1 && added[j].isConnected) scan(added[j]);
            }
        }
    });
    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src']
    });

    // ---- Загрузилось / не загрузилось ----
    // load и error не всплывают, но ловятся на погружении (capture).
    // Если в разметке есть onerror с запасной картинкой, он сработает
    // уже после нас, сменит src — и наблюдатель снова покажет спираль,
    // пока грузится запасная. Между этими шагами кадр не рисуется,
    // так что спираль не мигает.
    function onFinish(e) {
        var t = e.target;
        if (isMedia(t)) done(t);
    }
    ['load', 'error', 'loadeddata', 'canplay', 'playing'].forEach(function (type) {
        document.addEventListener(type, onFinish, true);
    });

    // ---- Всё, что уже есть на странице ----
    function scanAll() { scan(document.documentElement); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scanAll);
    else scanAll();

    window.MCImgLoader = {
        // Перепроверить вручную (например, после нестандартной вставки)
        refresh: function (root) { scan(root || document.documentElement); },
        className: CLS
    };
})();
