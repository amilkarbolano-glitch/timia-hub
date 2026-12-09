import React, { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, ShieldAlert } from 'lucide-react';
import { adminStore } from '../lib/adminStore';
import { apiAuditoria, persist, type EntradaAuditoria } from '../lib/persist';

/**
 * Registro de Auditoría.
 *
 * Esta pantalla mostraba datos escritos a mano: cinco movimientos inventados,
 * con fechas de junio, que nunca cambiaban. Parecía una bitácora y no lo era,
 * que es peor que no tenerla — el día que hubo que preguntar quién había leído
 * qué, la respuesta fue que no había registro de nada.
 *
 * Ahora lee la bitácora real del servidor, que anota cada lectura, escritura,
 * borrado e intento rechazado del estado.
 */

const ETIQUETA_ACCION: Record<string, string> = {
  leer_estado: 'Leyó el estado completo',
  leer_key: 'Leyó una colección',
  escribir_key: 'Escribió',
  borrar_key: 'Eliminó una colección',
  sesion: 'Sesión',
};

const ESTILO_RESULTADO: Record<string, { bg: string; text: string; label: string }> = {
  ok: { bg: '#dcfce7', text: '#166534', label: 'PERMITIDO' },
  denegado: { bg: '#fee2e2', text: '#991b1b', label: 'RECHAZADO' },
};

const fechaLegible = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'medium' });
};

export default function AuditLog() {
  const [search, setSearch] = useState('');
  const [entradas, setEntradas] = useState<EntradaAuditoria[] | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  // El correo viene en cada entrada; el nombre se resuelve contra el equipo
  // para que la tabla se lea como una lista de personas y no de identificadores.
  const nombrePorId = useMemo(() => {
    const m = new Map<string, string>();
    adminStore.getUsers().forEach(u => m.set(u.id, u.name));
    return m;
  }, []);

  const cargar = React.useCallback(async () => {
    setCargando(true); setError('');
    try {
      const datos = await apiAuditoria({ limite: 500 });
      setEntradas(datos);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la bitácora.');
      setEntradas(null);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  const filtered = (entradas ?? []).filter(l => {
    if (!search) return true;
    const t = search.toLowerCase();
    return [nombrePorId.get(l.actorId) ?? '', l.actorEmail, l.key ?? '', ETIQUETA_ACCION[l.accion] ?? l.accion,
      l.motivo, l.ip].some(v => v.toLowerCase().includes(t));
  });

  const sinApi = !cargando && !error && entradas === null;

  return (
    <div className="p-8 max-w-[1400px] mx-auto space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Registro de Auditoría</h1>
          <p className="text-sm text-slate-500">Cada lectura, escritura e intento rechazado sobre los datos.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-72">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"/>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por persona, colección, motivo…"
              className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40"
            />
          </div>
          <button
            onClick={() => void cargar()}
            disabled={cargando}
            aria-label="Actualizar bitácora"
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-primary disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={15} className={cargando ? 'animate-spin' : ''}/>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <ShieldAlert size={16} className="mt-0.5 shrink-0"/>
          <span>{error}</span>
        </div>
      )}

      {sinApi ? (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          La bitácora vive en el servidor y esta sesión está trabajando sin él
          {persist.apiConfigurada ? ', porque la API no respondió al arrancar' : ''}.
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-400">
            {cargando ? 'Cargando…' : `${filtered.length} registro${filtered.length !== 1 ? 's' : ''}`}
            {search && !cargando && <button onClick={() => setSearch('')} className="ml-2 text-primary hover:underline">Limpiar</button>}
          </p>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Fecha y hora</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Persona</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Acción</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Colección</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Motivo</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Origen</th>
                    <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider text-center">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                        {cargando ? 'Cargando la bitácora…'
                          : search ? 'No hay registros que coincidan con la búsqueda.'
                            : 'Todavía no hay accesos registrados.'}
                      </td>
                    </tr>
                  ) : filtered.map((log, i) => {
                    const ss = ESTILO_RESULTADO[log.resultado] ?? ESTILO_RESULTADO.ok;
                    return (
                      <tr key={`${log.at}-${i}`} className="hover:bg-slate-50 transition-colors">
                        <td className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-400 font-mono">{fechaLegible(log.at)}</td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-sm text-slate-700 font-medium">
                          {nombrePorId.get(log.actorId) ?? (log.actorEmail || log.actorId)}
                          {log.actorRole && <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-400">{log.actorRole}</span>}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-sm text-slate-600">{ETIQUETA_ACCION[log.accion] ?? log.accion}</td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {log.key && <span className="text-xs font-mono text-primary font-semibold">{log.key}</span>}
                        </td>
                        <td className="px-5 py-3.5 text-sm text-slate-500 max-w-xs truncate" title={log.motivo}>{log.motivo}</td>
                        <td className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-400 font-mono">{log.ip}</td>
                        <td className="px-5 py-3.5 text-center">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{ background: ss.bg, color: ss.text }}>
                            {ss.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
