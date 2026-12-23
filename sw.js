// Название хранилища (при обновлении версий картинок меняй v2 на v3 и т.д.)
const CACHE_NAME = 'manhwcard-cache-v2';

// Основные файлы для мгновенной предзагрузки
const STATIC_ASSETS = [
    './',
    './index.html',
    './cards.json',
    './images/default.webp'
];

// Через сколько картинку пора тихо перепроверить на сервере
const IMAGE_TTL = 24 * 60 * 60 * 1000;

// 1. Установка Service Worker и предзагрузка базы
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('[SW] Предварительное кэширование ресурсов');
            // Каждый файл отдельно: cache.addAll отменяет установку целиком,
            // если не нашёлся хоть один (так кэш и не работал без default.webp)
            return Promise.all(STATIC_ASSETS.map((asset) =>
                cache.add(asset).catch(() => console.warn('[SW] Не удалось сохранить', asset))
            ));
        })
    );
    self.skipWaiting();
});

// 2. Активация и очистка устаревшего кэша при обновлении версии
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME) {
                        console.log('[SW] Удаление старого кэша:', key);
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// Скачать и положить в кэш
function fetchAndStore(cache, request) {
    return fetch(request).then((response) => {
        if (response && response.status === 200) {
            cache.put(request, response.clone()).catch(() => {});   // место кончилось — не беда
        }
        return response;
    });
}

function isStale(response) {
    const date = Date.parse(response.headers.get('date') || '');
    return !date || Date.now() - date > IMAGE_TTL;
}

// 3. Перехват запросов
self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    // API, шрифты, аватарки и всё чужое идёт мимо нас
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    // Видео браузер качает кусками (Range), из кэша оно на iPhone не играет
    if (request.headers.has('range') || /\.(mp4|webm)$/i.test(url.pathname)) return;

    // JSON с данными (карты, навыки, фоны) меняется при обновлениях.
    // Отдаём из кэша мгновенно, но тут же тихо скачиваем свежую версию —
    // со следующего открытия игрок видит новые карты. Раньше JSON
    // кэшировался навсегда и обновления до вернувшихся игроков не доходили.
    if (url.pathname.endsWith('.json')) {
        event.respondWith(
            caches.open(CACHE_NAME).then((cache) =>
                cache.match(request).then((cached) => {
                    const fresh = fetchAndStore(cache, request);
                    if (cached) {
                        event.waitUntil(fresh.catch(() => {}));
                        return cached;
                    }
                    return fresh;
                })
            )
        );
        return;
    }

    // Картинки: из кэша сразу, но раз в сутки тихо перепроверяем — арт,
    // заменённый под тем же именем, иначе не обновился бы у игрока никогда
    if (url.pathname.includes('/images/') || /\.(webp|png|jpe?g|gif|svg)$/i.test(url.pathname)) {
        event.respondWith(
            caches.open(CACHE_NAME).then((cache) =>
                cache.match(request).then((cached) => {
                    if (cached) {
                        if (isStale(cached)) event.waitUntil(fetchAndStore(cache, request).catch(() => {}));
                        return cached;
                    }
                    return fetchAndStore(cache, request).catch(() =>
                        // Пропал интернет — отдаём заглушку
                        cache.match('./images/default.webp').then((stub) => stub || Response.error())
                    );
                })
            )
        );
        return;
    }

    // Страница, стили и скрипты — всегда с сервера, кэш только без интернета
    event.respondWith(
        fetch(request).catch(() =>
            caches.match(request, { ignoreSearch: request.mode === 'navigate' })
                .then((cached) => cached || Response.error())
        )
    );
});
