import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import {identity,forget} from './components/cloudApi.mjs';
import {cloud,accountStorage,setupSync} from './cloudSync';
import {selectAccount} from './storage/schema';
import './index.css';
import { initSpotify, interceptSpotifyCallback } from './integrations/spotify/bootstrap.js';
import { requestPersistentStorage } from './storage/persist.js';
import { createStudyStore } from './storage/index.js';
import { bootStorage } from './storage/boot.js';
import { createStorageStatus } from './storage/app/status.js';
import { createIdbPersistence } from './storage/app/idbPersistence.js';
import { createLegacyPersistence } from './storage/app/legacyPersistence.js';
import { RecoveryScreen } from './components/RecoveryScreen.jsx';
import { preUpgradeCheckpoint } from './storage/backup/service.js';
import { retireLegacyKeys } from './storage/migration/retireLegacy.js';

const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

// Integración opcional con Spotify: cualquier fallo aquí se ignora y la app se renderiza igual
let bouncedToLauncherOrigin = false;
try {
  bouncedToLauncherOrigin = interceptSpotifyCallback() === 'bounced';
  if (!bouncedToLauncherOrigin) initSpotify();
} catch {
  /* la app no depende de Spotify */
}

/** Con el almacenamiento bloqueado por el navegador, hasta leer `window.localStorage` lanza. */
function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem() {}, removeItem() {} };
  }
}

/**
 * Antes de pintar se decide dónde viven los datos: IndexedDB (migrando la primera vez), localStorage como antes si
 * IndexedDB no sirve, o la pantalla de recuperación. Se hace una sola vez y fuera de React.
 */
async function start() {
  const root = ReactDOM.createRoot(document.getElementById('root'));
  const blocked=(message)=>root.render(<main className="max-w-md mx-auto p-8 text-text-primary">
    <h1 className="text-xl font-bold">Safad · Cuenta</h1><p className="my-5">{message}</p>
    <button className="bg-indigo-600 text-white rounded-xl p-3" onClick={()=>location.reload()}>Reintentar</button>
    <button className="ml-4" onClick={()=>{forget();location.reload()}}>Volver como invitado</button>
  </main>);
  try { cloud.user=await identity(); }
  catch {return blocked('No se pudo validar la sesión. Comprueba tu conexión o vuelve a iniciar sesión desde el modo invitado.')}
  if(cloud.user){
    selectAccount(cloud.user.sub);
    if(navigator.locks){
      const acquired=await new Promise(resolve=>navigator.locks.request('safad-account-'+cloud.user.sub,{ifAvailable:true},lock=>{
        resolve(!!lock);
        if(lock) return new Promise(()=>{});
      }).catch(()=>resolve(false)));
      if(!acquired) return blocked('Esta cuenta está abierta en otra pestaña de este navegador. Ciérrala antes de continuar.');
    }
    root.render(<p className="p-10 text-center text-text-primary">Sincronizando tu espacio…</p>);
  }
  const storage = cloud.user ? accountStorage(cloud.user.sub) : safeLocalStorage();
  const status = createStorageStatus();
  // Si esta versión va a actualizar el esquema, primero se guarda la base tal como está (sin bloquear el arranque)
  await Promise.race([
    preUpgradeCheckpoint({ appVersion: APP_VERSION }).catch((error) => console.warn('Sin punto previo', error)),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);
  const boot = await bootStorage({
    storage,
    createStore: () =>
      createStudyStore({
        onRecovered: () => status.report('entities', true),
        onDropped: (_op, error) => status.report('entities', false, error),
        onVersionChange: () => status.set({ outdated: true }),
      }),
  });

  if (cloud.user && boot.mode!=='idb') return blocked('No se pudo abrir la base de datos de esta cuenta.');
  if (boot.mode === 'recovery') {
    console.warn('Recuperación de datos:', boot.reason, boot.error);
    root.render(
      <React.StrictMode>
        <RecoveryScreen boot={boot} storage={storage} appVersion={APP_VERSION} />
      </React.StrictMode>
    );
    return;
  }

  let persistence;
  if (boot.mode === 'idb') {
    persistence = createIdbPersistence({
      store: boot.store,
      hydration: boot.hydration,
      storage,
      migration: boot.migration,
      status,
      appVersion: APP_VERSION,
    });
    if(cloud.user){
      try {
        setupSync(persistence,boot.store,storage);
        await cloud.sync(true);
        cloud.start();
      } catch {return blocked('No se pudo abrir la copia de AWS. Los datos locales se conservan.')}
    }
    boot.store.attachLifecycle(); // vaciar lo pendiente al ocultar o cerrar la pestaña
    scheduleDailyCheckpoint(persistence.backup);
    retireLegacyKeys({ store: boot.store, storage }).catch((error) => console.warn('Claves antiguas sin retirar', error));
    persistence.monitor.start().catch((error) => console.warn('Sin seguimiento del respaldo', error));
  } else {
    console.warn('IndexedDB no disponible: se sigue usando localStorage', boot.error);
    persistence = createLegacyPersistence({ storage, status });
  }

  cloud.persistence=persistence;
  root.render(
    <React.StrictMode>
      <App persistence={persistence} />
    </React.StrictMode>
  );

  // Almacenamiento persistente: evita que el navegador desaloje los datos cuando falta espacio.
  // La petición real espera a la primera interacción del usuario.
  try {
    requestPersistentStorage();
  } catch {
    /* sin soporte: la app funciona igual */
  }
}

/** Punto de restauración del día, cuando el navegador esté libre (la app ya está pintada). */
function scheduleDailyCheckpoint(backup) {
  const run = () => backup.maybeDailyCheckpoint().catch((error) => console.warn('Sin punto diario', error));
  setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 5000 }) : run()), 2500);
}

if (!bouncedToLauncherOrigin) start();
