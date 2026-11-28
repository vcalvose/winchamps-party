/* WinChampS Party Music · lógica compartida (invitados + reproductor)
   Funciona en el navegador y en Node (para pruebas). */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.JukeboxShared = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- mezcla: elegir la siguiente canción ----------
     Sin metadatos de género (eso pediría otra API tipo Last.fm),
     mezclamos por canal/artista y por persona: penaliza repetir
     el canal de la última canción, repetir canales recientes y
     que la misma persona enlace dos seguidas. A igualdad, FIFO. */
  function pickNext(queue, lastChannel, lastGuest, recentChannels, lastGenre, recentGenres) {
    if (!queue || !queue.length) return -1;
    let best = 0, bestScore = -Infinity;
    queue.forEach(function (t, i) {
      let score = 1000 - i; // base: respeta el orden de llegada
      // género (Last.fm): la señal más fuerte cuando existe
      if (lastGenre && t.genre && t.genre === lastGenre) score -= 500;
      if (t.genre) (recentGenres || []).forEach(function (g, k) {
        if (g === t.genre) score -= (100 - k * 30);
      });
      // canal/artista: siempre pesa, menos que el género
      if (lastChannel && t.channel === lastChannel) score -= 300;
      (recentChannels || []).forEach(function (c, k) {
        if (c === t.channel) score -= (60 - k * 20);
      });
      // la misma persona no enlaza dos seguidas
      if (lastGuest && t.addedBy === lastGuest) score -= 150;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    return best;
  }

  /* ---------- utilidades ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDur(sec) {
    if (!sec || !isFinite(sec)) return '';
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function isoToSec(iso) {
    var m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }
  function parseVideoId(text) {
    var m = /(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(text || '');
    if (m) return m[1];
    if (/^[\w-]{11}$/.test((text || '').trim())) return text.trim();
    return null;
  }
  // clave válida para Firebase (sin . $ # [ ] /)
  function fbKey(name) { return String(name || 'Invitado').replace(/[.#$\[\]\/]/g, '_').slice(0, 30); }

  // artista aproximado a partir del título de YouTube o del canal
  function parseArtist(title, channel) {
    var t = (title || '').split(' - ')[0]
      .replace(/\((official|video|audio|lyric|music|visualiser|visualizer)[^)]*\)/ig, '')
      .replace(/\[[^\]]*\]/g, '').trim();
    if (t && t.length > 1 && !/^\d/.test(t)) return t;
    return (channel || '').replace(/\s*(VEVO|Official|TV|Music|- Topic)\s*$/ig, '').trim();
  }

  // género principal desde Last.fm (null si no hay clave o falla)
  function fetchGenre(artist, apiKey) {
    var url = 'https://ws.audioscrobbler.com/2.0/?method=artist.gettoptags&artist='
      + encodeURIComponent(artist) + '&api_key=' + encodeURIComponent(apiKey) + '&format=json';
    return fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var tags = d && d.toptags && d.toptags.tag;
        if (!tags || !tags.length || !tags[0].name) return null;
        return String(tags[0].name).toLowerCase();
      })
      .catch(function () { return null; });
  }

  function roomCode() {
    var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', out = '';
    for (var i = 0; i < 4; i++) out += abc[Math.floor(Math.random() * abc.length)];
    return out;
  }

  /* ---------- bus compartido ----------
     Misma API en los dos modos:
       bus.onState(cb)      estado completo {queue:[...], now:key, playing:{...}}
       bus.add(track)       añadir a la cola
       bus.remove(key)      quitar (el reproductor o quien la añadió)
       bus.setNow(entry)    solo reproductor: marca la que suena
       bus.advanceDone(key) solo reproductor: quita la que terminó
       bus.voteSkip(name)   voto para saltar (por uid en Firebase)
       bus.myVoteKey(name)  clave propia en skipvotes
     Modo Firebase si JUKEBOX_CONFIG.firebase está relleno; si no,
     modo local por BroadcastChannel (reproductor e invitados en el
     MISMO navegador, para probar sin configurar nada). */

  /* Firebase bien configurado = objeto con apiKey y databaseURL reales.
     Si está a medias (o con los valores de ejemplo), mejor caer al modo
     local con aviso en pantalla que fallar con un error críptico. */
  function firebaseCfgOk(fb) {
    return !!(fb && fb.apiKey && fb.databaseURL
      && String(fb.apiKey).indexOf('AIza') === 0
      && String(fb.databaseURL).indexOf('tu-proyecto') === -1);
  }

  function createBus(room, role, config) {
    if (config && config.firebase && firebaseCfgOk(config.firebase))
      return createFirebaseBus(room, role, config.firebase);
    return createLocalBus(room, role);
  }

  /* Firebase rechaza cualquier valor undefined dentro de un update/set
     ("values argument contains undefined"). Las canciones importadas no
     traen género y las de búsqueda pueden no traer duración, así que se
     limpia todo campo undefined/null ANTES de cada escritura. */
  function cleanTrack(t) {
    var out = {};
    Object.keys(t || {}).forEach(function (k) {
      if (t[k] !== undefined && t[k] !== null) out[k] = t[k];
    });
    return out;
  }

  function createFirebaseBus(room, role, fbConfig) {
    var listeners = [], db = null, ref = null, uid = null;
    function loadScript(src) {
      return new Promise(function (res, rej) {
        var s = document.createElement('script');
        s.src = src; s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    var init = Promise.resolve()
      .then(function () {
        if (window.firebase) return;
        return loadScript('https://www.gstatic.com/firebasejs/8.10.1/firebase-app.js')
          .then(function () { return loadScript('https://www.gstatic.com/firebasejs/8.10.1/firebase-database.js'); })
          .then(function () { return loadScript('https://www.gstatic.com/firebasejs/8.10.1/firebase-auth.js'); });
      })
      .then(function () {
        if (!firebase.apps.length) firebase.initializeApp(fbConfig);
        db = firebase.database();
        ref = db.ref('rooms/' + room);
        ref.on('value', function (snap) {
          var v = snap.val() || {};
          var q = v.queue || {};
          var queue = Object.keys(q).map(function (k) { q[k].key = k; return q[k]; })
            .sort(function (a, b) { return a.ts - b.ts; });
          emit({ queue: queue, now: v.now || null, skipVotes: v.skipvotes || {} });
        });
      });
    function emit(state) { listeners.forEach(function (cb) { cb(state); }); }
    // Autenticación anónima antes de cualquier escritura: las reglas
    // cerradas del README la exigen (cada entrada lleva el uid de quien
    // la pidió y hay límite de ritmo por persona).
    var authP = init.then(function () {
      return firebase.auth().signInAnonymously()
        .then(function (cred) { uid = cred.user.uid; })
        .catch(function () {
          throw new Error('No se pudo firmar anónimamente en Firebase. Activa el proveedor "Anónimo" en Authentication (README, paso 2).');
        });
    });
    // El reproductor reclama la sala (meta/createdBy): solo ese dispositivo
    // puede marcar lo que suena, limpiar votos y quitar canciones ajenas.
    authP.then(function () {
      if (role !== 'player') return;
      return ref.child('meta/createdBy').transaction(function (cur) {
        return cur === null ? uid : undefined; // undefined = abortar: ya tiene dueño
      });
    }).catch(function () {});
    function decCount() {
      return ref.child('meta/count').transaction(function (c) {
        return (typeof c === 'number' && c > 0) ? c - 1 : undefined;
      }).catch(function () {});
    }
    return {
      mode: 'firebase',
      onState: function (cb) { listeners.push(cb); },
      myVoteKey: function (name) { return uid || fbKey(name); },
      add: function (t) {
        return authP.then(function () {
          t = cleanTrack(t);
          t.ts = Date.now();
          t.uid = uid;
          // Límite de ritmo: primero se sella la marca de tiempo personal y
          // DESPUÉS la canción con ese mismo ts; las reglas exigen que
          // coincidan y que hayan pasado 3 s desde la anterior.
          return ref.child('ratelimit/' + uid + '/ts').set(t.ts)
            .catch(function () { throw new Error('Espera unos segundos entre canción y canción.'); })
            .then(function () {
              var upd = {};
              var key = ref.child('queue').push().key;
              upd['queue/' + key] = t;
              upd['meta/count'] = firebase.database.ServerValue.increment(1);
              return ref.update(upd).catch(function () {
                throw new Error('No se pudo añadir: la cola está llena o la sala no admite más ahora.');
              });
            });
        });
      },
      remove: function (key) {
        return authP.then(function () { return ref.child('queue/' + key).remove(); }).then(decCount);
      },
      setNow: function (entry) { return authP.then(function () { return ref.child('now').set(entry ? cleanTrack(entry) : null); }); },
      advanceDone: function (key) {
        return authP.then(function () { return ref.child('queue/' + key).remove(); }).then(decCount);
      },
      voteSkip: function (name) {
        return authP.then(function () { return ref.child('skipvotes/' + (uid || fbKey(name))).set(true); });
      },
      clearVotes: function () { return authP.then(function () { return ref.child('skipvotes').remove(); }); },
      error: init.catch.bind(init)
    };
  }

  function createLocalBus(room, role) {
    var chan = new BroadcastChannel('winchamps-' + room);
    var listeners = [];
    var state = { queue: [], now: null, skipVotes: {} };
    function emit() { listeners.forEach(function (cb) { cb(state); }); }
    function broadcast(msg) { msg._room = room; chan.postMessage(msg); }
    chan.onmessage = function (e) {
      var m = e.data || {};
      if (role === 'player') {
        if (m.type === 'hello') broadcast({ type: 'state', state: state });
        else if (m.type === 'add') {
          m.track.key = 'k' + Date.now() + Math.floor(Math.random() * 1e4);
          m.track.ts = Date.now();
          state.queue.push(m.track);
          broadcast({ type: 'state', state: state }); emit();
        }
        else if (m.type === 'remove') {
          state.queue = state.queue.filter(function (t) { return t.key !== m.key; });
          broadcast({ type: 'state', state: state }); emit();
        }
        else if (m.type === 'vote') {
          state.skipVotes[fbKey(m.name)] = true;
          broadcast({ type: 'state', state: state }); emit();
        }
      } else {
        if (m.type === 'state') { state = m.state; emit(); }
      }
    };
    if (role !== 'player') {
      broadcast({ type: 'hello' });
      setTimeout(function () { broadcast({ type: 'hello' }); }, 800);
    }
    return {
      mode: 'local',
      onState: function (cb) { listeners.push(cb); cb(state); },
      myVoteKey: function (name) { return fbKey(name); },
      add: function (t) {
        if (role === 'player') {
          t.key = 'k' + Date.now() + Math.floor(Math.random() * 1e4);
          t.ts = Date.now();
          state.queue.push(t);
          broadcast({ type: 'state', state: state }); emit();
          return Promise.resolve();
        }
        broadcast({ type: 'add', track: t });
        return Promise.resolve();
      },
      remove: function (key) {
        if (role === 'player') {
          state.queue = state.queue.filter(function (t) { return t.key !== key; });
          broadcast({ type: 'state', state: state }); emit();
        } else broadcast({ type: 'remove', key: key });
        return Promise.resolve();
      },
      setNow: function (entry) {
        state.now = entry;
        broadcast({ type: 'state', state: state }); emit();
        return Promise.resolve();
      },
      advanceDone: function (key) {
        state.queue = state.queue.filter(function (t) { return t.key !== key; });
        broadcast({ type: 'state', state: state }); emit();
        return Promise.resolve();
      },
      voteSkip: function (name) {
        if (role === 'player') {
          state.skipVotes[fbKey(name)] = true;
          broadcast({ type: 'state', state: state }); emit();
        } else broadcast({ type: 'vote', name: name });
        return Promise.resolve();
      },
      clearVotes: function () {
        // Idempotente: si no hay votos no emitimos. Los emit() del modo
        // local son síncronos y los oyentes pueden llamar a clearVotes()
        // otra vez; sin esta guarda la llamada se repetía sin fin.
        if (Object.keys(state.skipVotes).length) {
          state.skipVotes = {};
          broadcast({ type: 'state', state: state }); emit();
        }
        return Promise.resolve();
      },
      _state: function () { return state; }
    };
  }

  /* ---------- búsqueda SIN CLAVE vía instancias Invidious públicas ----------
     YouTube no manda cabeceras CORS, así que el scraping directo de
     music.youtube.com (lo que hace Meulify dentro de su WebView nativo)
     NO es posible desde una página web. El equivalente sin clave son las
     instancias Invidious públicas con CORS abierto (verificado 28/11/2026
     con yt.chocolatemoo53.com, access-control-allow-origin: *). Frágil:
     las instancias van y vienen; la lista es configurable en config.js. */
  function fetchJson(url, ms) {
    return new Promise(function (res, rej) {
      var to = setTimeout(function () { rej(new Error('tiempo de espera agotado')); }, ms || 8000);
      fetch(url).then(function (r) {
        clearTimeout(to);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(res, rej);
    });
  }
  var DEFAULT_INVIDIOUS = ['https://yt.chocolatemoo53.com'];
  function invidiousSearch(q, instances) {
    var list = (instances && instances.length ? instances : DEFAULT_INVIDIOUS).slice();
    function tryNext() {
      if (!list.length) {
        throw new Error('La búsqueda sin clave no responde ahora (las instancias públicas van y vienen). Inténtalo de nuevo en un rato o pon tu API key de YouTube en config.js.');
      }
      var base = String(list.shift()).replace(/\/+$/, '');
      return fetchJson(base + '/api/v1/search?q=' + encodeURIComponent(q) + '&type=video&page=1', 8000)
        .then(function (items) {
          var out = (items || []).filter(function (it) { return it && it.type === 'video' && it.videoId; })
            .map(function (it) {
              // portada siempre de i.ytimg.com (directa y sin clave): si la
              // instancia cae mañana, las miniaturas no se rompen con ella
              return { id: it.videoId, title: it.title || '', channel: it.author || '', dur: it.lengthSeconds || 0,
                       thumb: 'https://i.ytimg.com/vi/' + it.videoId + '/mqdefault.jpg' };
            });
          if (!out.length) throw new Error('sin vídeos');
          return out;
        })
        .catch(function () { return tryNext(); });
    }
    return tryNext();
  }

  /* Buscador único: con API key usa YouTube Data API (fiable, ~100/día);
     sin clave, instancias Invidious (gratis, frágil). */
  function searchMusic(q, cfg) {
    cfg = cfg || {};
    if (cfg.youtubeApiKey) return ytSearch(q, cfg.youtubeApiKey);
    return invidiousSearch(q, cfg.searchInstances);
  }

  /* ---------- importar listas de YouTube ----------
     parsePlaylistId acepta un enlace (watch?...&list=..., playlist?list=...,
     youtu.be/...?list=...) o el ID de la lista a pelo. */
  function parsePlaylistId(text) {
    if (!text) return null;
    text = String(text).trim();
    var m = text.match(/[?&]list=([A-Za-z0-9_-]{5,})/);
    if (m) return m[1];
    if (/^(PL|UU|LL|RD|OLAK5uy|FL|WL)[A-Za-z0-9_-]{3,}$/.test(text)) return text;
    return null;
  }

  /* Con API key: playlistItems (hasta 200, páginas de 50) + duraciones en
     lote + título de la lista. Cuota aproximada: 6-10 unidades por lista. */
  function ytPlaylist(pid, apiKey) {
    var tracks = [], pageToken = '', pages = 0, listTitle = '';
    function page() {
      var url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50'
        + '&playlistId=' + encodeURIComponent(pid) + '&key=' + encodeURIComponent(apiKey)
        + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      return fetch(url).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) {
            var reason = data && data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
            if (reason === 'quotaExceeded') throw new Error('Cuota diaria de la API agotada (se renueva cada día).');
            if (r.status === 404 || reason === 'playlistNotFound') throw new Error('YouTube no encuentra esa lista. ¿Es pública?');
            if (r.status === 400) throw new Error('La API key de YouTube no es válida.');
            throw new Error('Error de la API de YouTube (' + r.status + ').');
          }
          (data.items || []).forEach(function (it) {
            var sn = it.snippet || {};
            var vid = sn.resourceId && sn.resourceId.videoId;
            if (!vid || sn.title === 'Deleted video' || sn.title === 'Private video') return;
            tracks.push({ id: vid, title: sn.title || '', channel: sn.videoOwnerChannelTitle || '',
                          thumb: 'https://i.ytimg.com/vi/' + vid + '/mqdefault.jpg', dur: 0 });
          });
          pageToken = data.nextPageToken || '';
          pages++;
          if (pageToken && pages < 4) return page(); // máx. 200 canciones
        });
      });
    }
    return page().then(function () {
      if (!tracks.length) throw new Error('Esa lista no tiene vídeos que se puedan importar.');
      // duraciones en lotes de 50 (opcional: si falla, se quedan a 0)
      var lots = [];
      for (var i = 0; i < tracks.length; i += 50) lots.push(tracks.slice(i, i + 50));
      return Promise.all(lots.map(function (lot) {
        var ids = lot.map(function (t) { return t.id; }).join(',');
        return fetch('https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=' + ids + '&key=' + encodeURIComponent(apiKey))
          .then(function (r2) { return r2.ok ? r2.json() : { items: [] }; })
          .catch(function () { return { items: [] }; })
          .then(function (d2) {
            (d2.items || []).forEach(function (v) {
              lot.forEach(function (t) { if (t.id === v.id) t.dur = isoToSec(v.contentDetails.duration); });
            });
          });
      }));
    }).then(function () {
      return fetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=' + encodeURIComponent(pid) + '&key=' + encodeURIComponent(apiKey))
        .then(function (r3) { return r3.ok ? r3.json() : { items: [] }; })
        .catch(function () { return { items: [] }; })
        .then(function (d3) {
          if (d3.items && d3.items[0] && d3.items[0].snippet) listTitle = d3.items[0].snippet.title || '';
          return { title: listTitle, tracks: tracks };
        });
    });
  }

  /* Sin clave: la instancia Invidious lo devuelve todo en una llamada. */
  function invidiousPlaylist(pid, instances) {
    var list = (instances && instances.length ? instances : DEFAULT_INVIDIOUS).slice();
    function tryNext() {
      if (!list.length) {
        throw new Error('La importación sin clave no responde ahora (las instancias públicas van y vienen). Inténtalo luego o pon tu API key de YouTube en config.js.');
      }
      var base = String(list.shift()).replace(/\/+$/, '');
      return fetchJson(base + '/api/v1/playlists/' + encodeURIComponent(pid), 12000)
        .then(function (pl) {
          var vids = (pl && pl.videos) || [];
          var tracks = vids.filter(function (v) { return v && v.videoId; })
            .map(function (v) {
              return { id: v.videoId, title: v.title || '', channel: v.author || '', dur: v.lengthSeconds || 0,
                       thumb: 'https://i.ytimg.com/vi/' + v.videoId + '/mqdefault.jpg' };
            });
          if (!tracks.length) throw new Error('sin vídeos');
          return { title: (pl && pl.title) || '', tracks: tracks.slice(0, 200) };
        })
        .catch(function () { return tryNext(); });
    }
    return tryNext();
  }

  /* Importador único: con API key usa YouTube Data API (fiable);
     sin clave, instancias Invidious (gratis, frágil). */
  function importPlaylist(text, cfg) {
    cfg = cfg || {};
    var pid = parsePlaylistId(text);
    if (!pid) return Promise.reject(new Error('Eso no parece un enlace de lista de YouTube. Copia la dirección de la lista completa (la que tiene "list=" en la URL).'));
    if (cfg.youtubeApiKey) return ytPlaylist(pid, cfg.youtubeApiKey);
    return invidiousPlaylist(pid, cfg.searchInstances);
  }

  /* ---------- búsqueda en YouTube Data API v3 ---------- */
  function ytSearch(q, apiKey) {
    var url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=15'
      + '&q=' + encodeURIComponent(q) + '&key=' + encodeURIComponent(apiKey);
    return fetch(url).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) {
          var reason = data && data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
          if (reason === 'quotaExceeded') throw new Error('Cuota diaria de búsqueda agotada (se renueva cada día).');
          if (r.status === 400) throw new Error('La API key de YouTube no es válida.');
          throw new Error('Error de la API de YouTube (' + r.status + ').');
        }
        var items = (data.items || []).filter(function (it) { return it.id && it.id.videoId; });
        if (!items.length) return [];
        var ids = items.map(function (it) { return it.id.videoId; }).join(',');
        return fetch('https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=' + ids + '&key=' + encodeURIComponent(apiKey))
          .then(function (r2) { return r2.ok ? r2.json() : { items: [] }; })
          .catch(function () { return { items: [] }; })
          .then(function (d2) {
            var durs = {};
            (d2.items || []).forEach(function (v) { durs[v.id] = isoToSec(v.contentDetails.duration); });
            return items.map(function (it) {
              return {
                id: it.id.videoId,
                title: it.snippet.title,
                channel: it.snippet.channelTitle,
                thumb: (it.snippet.thumbnails.medium || it.snippet.thumbnails.default || {}).url,
                dur: durs[it.id.videoId] || 0
              };
            });
          });
      });
    });
  }

  var DEMO_TRACKS = [
    { id: 'dQw4w9WgXcQ', title: 'Rick Astley - Never Gonna Give You Up (Official Video)', channel: 'Rick Astley', genre: 'pop', thumb: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg', dur: 213 },
    { id: '60ItHLz5WEA', title: 'Alan Walker - Faded', channel: 'Alan Walker', genre: 'edm', thumb: 'https://i.ytimg.com/vi/60ItHLz5WEA/mqdefault.jpg', dur: 212 },
    { id: 'kJQP7kiw5Fk', title: 'Luis Fonsi - Despacito ft. Daddy Yankee', channel: 'Luis Fonsi', genre: 'reggaeton', thumb: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/mqdefault.jpg', dur: 282 },
    { id: 'JGwWNGJdvx8', title: 'Ed Sheeran - Shape of You (Official Music Video)', channel: 'Ed Sheeran', genre: 'pop', thumb: 'https://i.ytimg.com/vi/JGwWNGJdvx8/mqdefault.jpg', dur: 263 },
    { id: '09R8_2nJtjg', title: 'Maroon 5 - Sugar (Official Music Video)', channel: 'Maroon 5', genre: 'pop', thumb: 'https://i.ytimg.com/vi/09R8_2nJtjg/mqdefault.jpg', dur: 302 }
  ];

  return {
    pickNext: pickNext,
    fbKey: fbKey, parseArtist: parseArtist, fetchGenre: fetchGenre,
    esc: esc, fmtDur: fmtDur, isoToSec: isoToSec, parseVideoId: parseVideoId,
    roomCode: roomCode, createBus: createBus, ytSearch: ytSearch,
    firebaseCfgOk: firebaseCfgOk,
    invidiousSearch: invidiousSearch,
    searchMusic: searchMusic,
    cleanTrack: cleanTrack,
    parsePlaylistId: parsePlaylistId,
    importPlaylist: importPlaylist,
    DEMO_TRACKS: DEMO_TRACKS
  };
});
