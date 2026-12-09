import React from 'react';
import { persist } from '../lib/persist';

/**
 * Pantalla para cuando esta instalación declara una API y la API no responde.
 *
 * Reemplaza a lo que ocurría antes en ese caso: el app se quedaba en modo
 * local —sin servidor, sin validación— y el login mostraba las cuentas de
 * ejemplo como un selector sin contraseña. Un fallo de red no puede abrir una
 * puerta; se dice que el servidor no contestó y se ofrece reintentar.
 */
export default function SinApi() {
  const [reintentando, setReintentando] = React.useState(false);

  const reintentar = () => {
    setReintentando(true);
    window.location.reload();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
      <div className="w-full max-w-md text-center flex flex-col items-center gap-5">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center"
          style={{ background: '#DC2626' }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
            <ellipse cx="12" cy="5" rx="9" ry="3" />
            <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
            <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
          </svg>
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-lg font-semibold text-slate-800">
            No se pudo contactar el servidor
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Timia Hub no pudo conectarse con su API, así que no hay forma de
            verificar quién eres. No se abre una sesión local: vuelve a
            intentarlo en un momento y, si sigue igual, avisa al equipo.
          </p>
        </div>

        <button
          onClick={reintentar}
          disabled={reintentando}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity disabled:opacity-60"
          style={{ background: '#DC2626' }}
        >
          {reintentando ? 'Reintentando…' : 'Reintentar'}
        </button>

        {persist.apiBase ? (
          <p className="text-[11px] text-slate-400 break-all">
            API configurada: {persist.apiBase}
          </p>
        ) : null}
      </div>
    </div>
  );
}
