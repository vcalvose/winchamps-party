WINCHAMPS PARTY MUSIC · jukebox colaborativa sobre YouTube
====================================================

QUÉ ES
- player.html : la página del REPRODUCTOR. La abre el dispositivo
  conectado al altavoz (portátil, Raspberry Pi con pantalla, una tele
  con navegador...). Muestra el QR y reproduce la cola con UN reproductor
  oficial de YouTube. El protagonista es el panel Winamp con el
  ecualizador; el vídeo suena en una mini pantalla siempre visible
  (356x200, el mínimo que exige YouTube) y el botón "Ver vídeo" lo
  amplía. Entre canciones hace una transición suave de volumen y mezcla
  para no repetir géneros, artistas ni que una persona enlace dos
  seguidas.
- index.html  : la página de los INVITADOS. Se abre escaneando el QR.
  Buscan canciones y las añaden a la cola común. Sin apps ni registros.
- shared.js   : lógica compartida (no lo toques).
- config.js   : AQUÍ van tus claves y tu config de Firebase.
- database.rules.json : copia de las reglas de seguridad de Firebase
  (el mismo texto que aparece en el PASO 2, por comodidad).

CÓMO SE MONTA (todo gratis)

PASO 1 · API key de YouTube (buscador, ~5 min)
1. Entra en https://console.cloud.google.com/ con tu cuenta de Google.
2. Crea un proyecto nuevo (el nombre da igual).
3. Menú → "APIs y servicios" → "Biblioteca" → busca
   "YouTube Data API v3" → Habilitar.
4. "APIs y servicios" → "Credenciales" → "Crear credenciales" →
   "Clave de API". Cópiala.
5. Pégala en config.js, en youtubeApiKey.
6. MUY RECOMENDADO (la clave va a verse en tu web pública): edita la
   clave en "Credenciales" y ponle DOS restricciones:
   a) "Restricciones de aplicación" → "Referentes HTTP" → añade
      https://TU-USUARIO.github.io/*  (y http://localhost:8000/* si
      quieres probar en local).
   b) "Restricciones de API" → "Restringir clave" → marca SOLO
      "YouTube Data API v3".
   Así, aunque alguien copie tu clave, no le servirá fuera de tu web
   ni para otras APIs de Google.

PASO 2 · Firebase (cola en tiempo real, ~5 min)
1. Entra en https://console.firebase.google.com/ con la misma cuenta.
2. "Añadir proyecto" (puedes reutilizar el de Google Cloud del paso 1).
3. En el menú: "Compilación" → "Realtime Database" → "Crear base de
   datos" → elige ubicación europea → empieza en "modo de prueba".
4. En la portada del proyecto: icono </> ("Añadir app web"), ponle un
   nombre y copia el objeto firebaseConfig que te muestra.
5. Pégalo en config.js, en firebase: { ... }.
6. CIERRA EL ACCESO (muy recomendado), en este orden:
   a) "Compilación" → "Authentication" → "Sign-in method" → activa el
      proveedor "Anónimo" (la app firma sola, nadie nota nada).
   b) "Realtime Database" → "Reglas", pega ESTO y publica:

{
  "rules": {
    "rooms": {
      "$room": {
        ".read": "auth != null",
        "queue": {
          ".indexOn": "ts",
          "$key": {
            ".write": "auth != null && root.child('rooms/'+$room+'/meta/createdBy').exists() && ((!data.exists() && newData.exists()) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || root.child('rooms/'+$room+'/meta/createdBy').val() === auth.uid)))",
            ".validate": "newData.hasChildren(['id','title','channel','addedBy','uid','ts']) && newData.child('id').isString() && newData.child('id').val().length > 0 && newData.child('id').val().length <= 20 && newData.child('title').isString() && newData.child('title').val().length > 0 && newData.child('title').val().length <= 200 && newData.child('channel').isString() && newData.child('channel').val().length <= 100 && (!newData.hasChild('thumb') || (newData.child('thumb').isString() && newData.child('thumb').val().length <= 300)) && (!newData.hasChild('dur') || (newData.child('dur').isNumber() && newData.child('dur').val() >= 0 && newData.child('dur').val() <= 43200)) && (!newData.hasChild('genre') || (newData.child('genre').isString() && newData.child('genre').val().length <= 60)) && newData.child('addedBy').isString() && newData.child('addedBy').val().length > 0 && newData.child('addedBy').val().length <= 30 && newData.child('uid').val() === auth.uid && newData.child('ts').isNumber() && newData.child('ts').val() <= now + 10000 && newData.child('ts').val() >= now - 600000 && (!root.child('rooms/'+$room+'/meta/count').exists() || root.child('rooms/'+$room+'/meta/count').val() < 300) && root.child('rooms/'+$room+'/ratelimit/'+auth.uid+'/ts').val() === newData.child('ts').val()"
          }
        },
        "ratelimit": {
          "$uid": {
            ".write": "auth != null && auth.uid === $uid",
            ".validate": "newData.hasChildren(['ts']) && newData.child('ts').isNumber() && newData.child('ts').val() <= now + 10000 && (!data.child('ts').exists() || newData.child('ts').val() >= data.child('ts').val() + 3000)"
          }
        },
        "skipvotes": {
          ".write": "auth != null && root.child('rooms/'+$room+'/meta/createdBy').val() === auth.uid",
          "$uid": {
            ".write": "auth != null && auth.uid === $uid && root.child('rooms/'+$room+'/meta/createdBy').exists()",
            ".validate": "newData.val() === true"
          }
        },
        "now": {
          ".write": "auth != null && root.child('rooms/'+$room+'/meta/createdBy').val() === auth.uid",
          ".validate": "newData.hasChildren(['id','title']) && newData.child('id').isString() && newData.child('id').val().length <= 20 && newData.child('title').isString() && newData.child('title').val().length <= 200"
        },
        "meta": {
          "createdBy": {
            ".write": "auth != null && !data.exists() && newData.val() === auth.uid",
            ".validate": "newData.isString() && newData.val().length <= 40"
          },
          "count": {
            ".write": "auth != null",
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 300"
          },
          "$other": { ".write": false }
        },
        "$other": { ".write": false }
      }
    },
    "$other": { ".read": false, ".write": false }
  }
}

   Lo que garantizan (verificado con el emulador local de Firebase):
   - Solo escriben clientes autenticados (la app firma anónimamente).
   - Cada canción guarda el uid de quien la pidió: cada uno solo puede
     borrar las suyas; el reproductor puede borrar cualquiera.
   - Ritmo: máximo 1 canción cada 3 segundos por persona.
   - Tope de 300 canciones en cola por sala.
   - Campos con tamaño y tipo validados; nodos desconocidos rechazados.
   - Solo el dispositivo reproductor marca lo que suena y limpia votos.
   La barrera principal sigue siendo el código de sala: no lo publiques
   fuera de la fiesta.
   IMPORTANTE: la sala la crea el PRIMER dispositivo que abre player.html.
   Abre siempre primero el reproductor y luego reparte el QR. Si cambias
   de dispositivo reproductor, borra la sala en la consola de Firebase
   (Realtime Database → rooms → TU-SALA → X) y recarga player.html.

PASO 3 · Last.fm (opcional, géneros reales para la mezcla, ~3 min)
1. Entra en https://www.last.fm/api/account/create (cuenta gratuita).
2. Rellena el formulario de "API account" y copia la API Key.
3. Pégala en config.js, en lastFmApiKey.
Con ella, al añadir una canción se busca su género y la mezcla alterna
de verdad entre estilos (pop, rock, reggaeton...). Sin ella, la mezcla
usa artista/canal y persona, que también queda bien.

PASO 4 · GitHub Pages (alojar la web, ~5 min, sin instalar nada)
1. Entra en https://github.com/ e inicia sesión (o crea cuenta gratis).
2. Botón "+" arriba a la derecha → "New repository".
   Nombre: por ejemplo winchamps-party. Público. "Create repository".
3. En la página del repo: "Add file" → "Upload files" y sube los
   6 archivos: index.html, player.html, shared.js, config.js
   (ya relleno), README.txt y database.rules.json. "Commit changes".
4. Settings → Pages → "Source": Deploy from a branch → Branch: main,
   carpeta /(root) → Save.
5. En un par de minutos tu web estará en:
   https://TU-USUARIO.github.io/winchamps-party/
   La página del reproductor es:
   https://TU-USUARIO.github.io/winchamps-party/player.html

LA FIESTA
1. Abre player.html en el dispositivo del altavoz y pulsa "Empezar"
   (hace falta ese toque para que el navegador permita el sonido).
2. Los invitados escanean el QR que aparece (apunta a index.html con
   tu sala) y piden canciones. Cada uno puede tener 3 en cola a la vez
   y solo puede quitar las suyas.
3. El reproductor va solo: entre canciones baja el volumen, carga la
   siguiente y lo sube, sin cortes bruscos, alternando géneros,
   artistas y personas. El vídeo suena en la mini pantalla; si quieres
   verlo a lo grande, pulsa "Ver vídeo".
4. Los invitados pueden votar ⚡ para saltar la canción que suena: con
   3 votos salta (se cambia en config.js, votesToSkip).

MODO DEMO (sin configurar nada)
Abre player.html y, en OTRA pestaña del MISMO navegador, index.html
escribiendo la sala que muestra el reproductor. Funciona la cola
compartida entre pestañas y el buscador con canciones de muestra.
Sirve para ver cómo va antes de montar nada.

LÍMITES HONESTOS
- El vídeo NO se puede ocultar del todo mientras suena: YouTube exige
  que el reproductor que está sonando sea visible (mínimo 200x200, sin
  nada tapándolo). Por eso va en una mini pantalla de 356x200 y
  "Ver vídeo" lo amplía; es lo máximo que se puede minimizar sin
  saltarse las normas.
- La transición es un fundido de volumen SECUENCIAL en un único
  reproductor (baja, carga, sube), no una mezcla de DJ con dos
  canciones solapadas. YouTube no permite más de un reproductor
  sonando a la vez.
- Por eso entre canción y canción hay un par de segundos de pausa
  mientras carga el vídeo siguiente.
- La mezcla por género depende de las etiquetas de Last.fm, que a veces
  son genéricas o no encuentran al artista; en ese caso manda el
  artista/canal. Los votos de saltar se reinician en cada canción.
- La cuota gratis del buscador son unas 100 búsquedas/día compartidas
  entre todos los invitados. De sobra para una fiesta.
- El dispositivo reproductor tiene que mantener el navegador abierto y
  la pantalla encendida. En una Pi: modo kiosco de Chromium.
- YouTube no permite extraer el audio: todo suena por su reproductor
  oficial, y los vídeos que no permiten embed se saltan solos.
- Las reglas de Firebase frenan el abuso casual (ritmo, tope de cola,
  campos válidos, suplantación), pero el código de sala es la puerta:
  compártelo solo con la gente de la fiesta.

CAMBIOS EN ESTA VERSIÓN (v4.1, correcciones)
- Corregido un fallo por el que, si config.js tenía un error de sintaxis,
  la app caía en modo local y el reproductor se colgaba al darle a
  "Empezar" (error "Maximum call stack size exceeded" en la consola).
- Ahora, si config.js no carga o Firebase está a medias, verás un AVISO
  ROJO fijo en la parte baja de la pantalla (reproductor e invitados)
  explicando qué revisar. Mientras el aviso salga, la cola NO se
  comparte: corrige config.js, súbelo y recarga.
- Corregido el nombre del invitado: antes, si entrabas sin poner nombre
  en la URL, la app no llegaba a preguntarlo y todos salían como
  "undefined" (y sus votos para saltar no contaban bien).
- Añadido un icono ⚡ a la pestaña del navegador (adiós al 404 de
  favicon) y el parámetro "origin" del reproductor de YouTube (adiós al
  aviso amarillo de postMessage en la consola). Ese aviso y el de
  "powerPreference" eran inofensivos, pero ya no ensucian la consola.

SI ALGO FALLA
- Aviso rojo sobre config.js -> casi seguro una comilla o una coma al
  pegar las claves. Cada valor va ENTRE COMILLAS SIMPLES y cada línea
  termina en coma (menos la última). Compara con el ejemplo comentado
  que hay al final de config.js.
- "La API key de YouTube no es válida" al buscar -> revisa que la has
  copiado entera y que la restricción por referencia HTTP incluye tu
  dominio de GitHub Pages (https://TU-USUARIO.github.io/*).
- Los invitados no ven la cola -> el reproductor está en modo local
  (aviso rojo) o la sala no coincide: el código de 4 letras tiene que
  ser el mismo en el QR y en el móvil del invitado.

TEMAS VISUALES (v4.2)
El aspecto se elige con una línea de config.js (tu config sigue siendo
tuyo: solo añades la línea si quieres cambiar de tema):
  theme: '',         el neón Winamp de siempre (por defecto)
  theme: 'spotify',  oscuro con verde Spotify
  theme: 'jukebox',  wurlitzer de los 50: madera, ámbar y serif
  theme: 'arcade',   neón agresivo amarillo y magenta, bordes duros
  theme: 'blanco',   claro y minimal, para pantallas con mucha luz
Sube la carpeta "themes" junto a las páginas una sola vez. Para probar
un tema SIN tocar config.js, añade ?theme=spotify (o el que sea) a la
URL del reproductor o de la página de invitados. El tema solo cambia el
aspecto: la cola, los votos, la mezcla, el vídeo compacto con "Ver
vídeo" y el aviso rojo de configuración funcionan igual en todos.


=====================================================
NOVEDADES v5 (28 nov 2026)
=====================================================

1) MODOS DEL REPRODUCTOR: Party / Local
   - Botón "Modo" arriba en player.html. Se guarda solo (localStorage).
   - PARTY: como siempre. QR para invitados, cola colaborativa, votos.
   - LOCAL: el QR se oculta y aparecen dos paneles nuevos:
       · "Buscar y añadir": el anfitrión busca y añade a la cola.
       · "Mis listas": guarda la cola actual con nombre y recupérala
         cuando quieras. Las listas se guardan en ESTE navegador
         (localStorage), no en Firebase: nadie más las ve.

2) BÚSQUEDA SIN API KEY (experimental)
   - Si youtubeApiKey está vacía en config.js, el buscador usa
     instancias Invidious públicas (config.js, opción searchInstances).
   - Funciona hoy, pero es FRÁGIL: las instancias públicas van y
     vienen. Si un día no busca, mira https://api.invidious.io/
     y cambia la instancia en config.js. Con tu API key de YouTube,
     la búsqueda es la de siempre y no depende de nadie.

3) Detalles
   - Al cargar una lista en modo Firebase, las canciones entran
     espaciadas ~3 segundos (límite de tus reglas de seguridad).
     Es normal que tarden en aparecer todas.
   - Tu config.js NO se toca: el zip trae un config.js vacío de plantilla; si ya tienes el tuyo relleno, NO subas este (o copia tus valores dentro antes).

4) REINICIAR LA SALA (v5.1)
   - Botón "Reiniciar" junto a "A continuación": pide confirmación,
     para la música, vacía la cola y limpia los votos. La sala queda
     como nueva sin tocar el QR ni el enlace de invitados.

5) IMPORTAR LISTAS DE YOUTUBE (v5.1, modo Local)
   - En "Mis listas" pega el enlace de una lista de YouTube (la URL
     que lleva "list=...") y pulsa "Importar". Si escribes un nombre
     en "Nombre de la lista" se usa ese; si no, el título de YouTube.
   - Se guarda como una lista más: luego "A cola" la carga.
     OJO: con Firebase las canciones entran de una en una, una cada
     ~3 segundos (límite de seguridad de la sala). Verás el contador
     "Cargando lista en la cola: X/Y…" en "Mis listas": es normal.
     Una lista de 100 canciones tarda unos 5-6 minutos en entrar.
   - Con tu API key: hasta 200 canciones por lista (usa cuota de la
     API, unas 10 unidades por lista; el límite diario es 10.000).
   - Sin clave (Invidious): funciona hoy, pero depende de que la
     instancia pública siga en pie; si falla, prueba otra vez luego
     o cambia la instancia en config.js.
   - Solo se importan listas PÚBLICAS o "no listadas" (las privadas
     no se pueden leer sin tu cuenta de Google).
