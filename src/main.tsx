import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { seedFromRemote } from './lib/adminStore.ts';
import { aplicarDensidad, densidadActual } from './lib/densidad.ts';
import './index.css';

// El tamaño elegido se aplica antes del primer render para que no haya salto visual.
aplicarDensidad(densidadActual());

/**
 * Restaura la ruta que guardó el 404 de GitHub Pages.
 *
 * Pages solo usa el `404.html` de la raíz del repositorio, así que una ruta
 * profunda de un sitio publicado en subcarpeta cae en el 404 del sitio
 * principal, que carga otro bundle con otra base. Ese 404 reenvía a la
 * subcarpeta con la ruta original en `?ruta=`, y aquí se devuelve a la barra
 * de direcciones antes de montar, para que la SPA la lea como siempre.
 */
(() => {
  const q = new URLSearchParams(window.location.search);
  const ruta = q.get('ruta');
  if (!ruta || !ruta.startsWith('/')) return;    // solo rutas internas
  q.delete('ruta');
  const resto = q.toString();
  history.replaceState({}, '', ruta + (resto ? `?${resto}` : '') + window.location.hash);
})();

const root = createRoot(document.getElementById('root')!);

// Carga public/db.json y puebla localStorage ANTES de renderizar.
// Si el fetch falla (offline, red corporativa, etc.) el app arranca
// con los defaults del código — nunca se queda en blanco.
seedFromRemote().finally(() => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
