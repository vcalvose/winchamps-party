/* ============================================================
   CONFIGURACIÓN DE WINCHAMPS PARTY MUSIC
   Rellena estos dos valores ANTES de subir la carpeta a GitHub.
   No compartas este archivo relleno por chat: edítalo en tu
   ordenador y súbelo directamente a tu repositorio.
   ============================================================ */

window.JUKEBOX_CONFIG = {

  /* 1) CLAVE DE YOUTUBE DATA API v3 (para el buscador de los invitados)
     - Consíguela gratis en https://console.cloud.google.com/
       (pasos detallados en el README, opción "API key de YouTube").
     - La verán tus invitados: es normal en una app sin servidor.
       Protégela restringiéndola por "Referencia HTTP" a tu dominio:
       https://TU-USUARIO.github.io/*  (en Google Cloud → Credenciales).
     - Si la dejas vacía, el buscador funciona en modo demo (canciones
       de muestra) y se pueden pegar enlaces de YouTube directamente. */
  youtubeApiKey: 'AIzaSyCT6uOhHNfIJoTM0mldQBgDD7LlZrE-2L0',

  /* 2) FIREBASE (la cola compartida en tiempo real)
     - Crea un proyecto gratis en https://console.firebase.google.com/
       (pasos detallados en el README).
     - Copia aquí el objeto de configuración web que te da Firebase.
     - Si lo dejas en null, la app funciona en MODO LOCAL: reproductor
       e invitados tienen que estar en pestañas del mismo navegador
       (solo sirve para probar). */
  // Import the functions you need from the SDKs you need
	import { initializeApp } from "firebase/app";
	// TODO: Add SDKs for Firebase products that you want to use
	// https://firebase.google.com/docs/web/setup#available-libraries

	// Your web app's Firebase configuration
	const firebaseConfig = {
	  apiKey: "AIzaSyCysAY_Qe8I0EZwjKpcvkfHTXLMlq_IuRc",
	  authDomain: "winchamps-b1bb9.firebaseapp.com",
	  databaseURL: "https://winchamps-b1bb9-default-rtdb.europe-west1.firebasedatabase.app",
	  projectId: "winchamps-b1bb9",
	  storageBucket: "winchamps-b1bb9.firebasestorage.app",
	  messagingSenderId: "1029661322325",
	  appId: "1:1029661322325:web:bdfe1206edca76a1fbb8dc"
	};

  /* 3) LAST.FM (opcional: mezcla por GÉNERO real)
     - Consigue una API key gratis en https://www.last.fm/api/account/create
     - Pégala aquí. Si la dejas vacía, la mezcla sigue funcionando por
       artista/canal y por persona, sin géneros. */
  lastFmApiKey: '9271c432c6cd09eb8d45d04f78fca99f',

  /* 4) VOTOS PARA SALTAR la canción que suena (los invitados votan ⚡) */
  votesToSkip: 3,

  /* Ejemplo relleno (sustituye por tus valores):
  firebase: {
    apiKey: 'AIza...',
    authDomain: 'tu-proyecto.firebaseapp.com',
    databaseURL: 'https://tu-proyecto-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'tu-proyecto',
    storageBucket: 'tu-proyecto.appspot.com',
    messagingSenderId: '1234567890',
    appId: '1:1234567890:web:abcdef'
  },
  */

};
