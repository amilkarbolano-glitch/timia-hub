// La vista de un proyecto abierto en marcha: sus tareas y su avance.
// Deliberadamente no hay avance esperado, diferencia ni semáforo: el contrato
// no compromete fechas, así que no hay contra qué comparar y un semáforo aquí
// mentiría.
import React, { useEffect, useState } from 'react';
import EquipoTym from './EquipoTym';
import { Users } from 'lucide-react';
import { DialogoTym } from './PresentacionTym';
import { useAuth } from '../../contexts/AuthContext';
import { adminStore } from '../../lib/adminStore';
import { ChipTym } from './PasosTym';
import { leerPlan, guardarPlan } from './almacen';
import DetalleTym from './DetalleTym';
import { planVacio, type PlanTym } from './tipos';
import { accesoTym, developersDelProyecto, consultaAmpliadaTym, useCambiosTym } from './responsables';
import { puedeTym } from './permisosTym';
import { CAMBIO_TYM, reconciliarProyectoTym } from './tablero';
import { configuracionSeguimiento } from './etapas';
import { puedeVerTrabajoTym } from './permisosTym';
import { SUBTITULO_PAGINA, TITULO_PAGINA, VACIO } from '../../lib/ui';

export default function ProyectoTym({ projectId }: { projectId: string }) {
  const { user, isLoading } = useAuth();
  useCambiosTym();
  if (isLoading) return <p role="status">Cargando proyecto…</p>;
  if (!accesoTym(user, projectId)) return <p role="alert">No tienes acceso a este proyecto T&amp;M.</p>;
  if (!puedeVerTrabajoTym(user, projectId)) return <p role="alert">No tienes permiso para consultar este proyecto T&amp;M.</p>;
  return <React.Fragment key={`${projectId}:${user?.id}`}><ProyectoTymContenido projectId={projectId}/></React.Fragment>;
}

function ProyectoTymContenido({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const proyecto = adminStore.getProjects().find(p => p.id === projectId);
  const umbral = configuracionSeguimiento(proyecto?.diasSinCambioTym);
  const [carga] = useState(() => {
    try { return { plan: leerPlan(projectId), error: '' }; }
    catch (error) { return { plan: planVacio(projectId), error: error instanceof Error ? error.message : 'No se pudo leer el proyecto.' }; }
  });
  const [plan, setPlan] = useState<PlanTym>(carga.plan);
  const [verEquipo, setVerEquipo] = useState(false);
  const [cargado, setCargado] = useState(!carga.error);
  const [version, setVersion] = useState(0);
  const [errorSincronizacion, setErrorSincronizacion] = useState(carga.error);
  function sincronizar() {
    try {
      reconciliarProyectoTym(projectId);
      setPlan(leerPlan(projectId));
      setCargado(true);
      setVersion(actual => actual + 1);
      setErrorSincronizacion('');
    } catch (error) { setErrorSincronizacion(error instanceof Error ? error.message : 'No se pudo sincronizar el tablero T&M.'); }
  }
  useEffect(() => {
    sincronizar();
    function actualizar() {
      try {
        const siguiente = leerPlan(projectId);
        setPlan(actual => JSON.stringify(actual) === JSON.stringify(siguiente) ? actual : siguiente);
      } catch (error) { setErrorSincronizacion(error instanceof Error ? error.message : 'No se pudo leer el seguimiento.'); }
    }
    window.addEventListener(CAMBIO_TYM, actualizar);
    window.addEventListener('storage', actualizar);
    return () => {
      window.removeEventListener(CAMBIO_TYM, actualizar);
      window.removeEventListener('storage', actualizar);
    };
  }, [projectId]);
  const consultaAmpliada = consultaAmpliadaTym(user, projectId);
  const equipo = developersDelProyecto(projectId);
  const personal = equipo.some(integrante => integrante.id === user?.id);
  // Al entrar, por defecto queda seleccionada la vista propia ("Mi trabajo"),
  // también para quien puede ver a todo el equipo: puede cambiar a Panorama
  // General o a otro integrante desde el selector.
  // Al entrar, por defecto queda seleccionada la vista propia ("Mi trabajo"),
  // siempre que el usuario sea integrante del proyecto (si no, esa opción no
  // existe y se arranca en Panorama General). Puede cambiarla en el selector.
  const inicioSeleccion = consultaAmpliada && personal ? '__mio' : '';
  const [seleccion, setSeleccion] = useState({ valor: inicioSeleccion, habilitada: consultaAmpliada });
  useEffect(() => {
    setSeleccion(actual => actual.habilitada === consultaAmpliada ? actual : { valor: inicioSeleccion, habilitada: consultaAmpliada });
  }, [consultaAmpliada, inicioSeleccion]);
  const valorSeleccion = seleccion.habilitada === consultaAmpliada ? seleccion.valor : inicioSeleccion;
  // Quien puede ver a todo el equipo arranca en Panorama General, aunque él
  // mismo sea integrante del proyecto. Antes se distinguía por el permiso de
  // participación; al desaparecer ese permiso, un PM o un líder quedaban
  // mirando "Mi trabajo" vacío al entrar. "Mi trabajo" ahora es un valor
  // propio ('__mio') en vez de la ausencia de selección.
  const personaId = !consultaAmpliada ? user!.id
    : valorSeleccion === '__mio' ? user!.id
    : equipo.some(u => u.id === valorSeleccion) ? valorSeleccion : null;
  const [bloqueado, setBloqueado] = useState(false);
  // Repartir el equipo del frente: del líder T&M, no del desarrollador.
  const puedeRepartirEquipo = puedeTym(user, projectId, 'tym.team.assign');

  function aplicar(siguiente: PlanTym) {
    guardarPlan(siguiente);
    setPlan(siguiente);
  }

  return (
    <div style={{ minHeight: '100%', background: '#f8fafc', padding: '34px 24px 56px' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 5 }}>
          <h1 style={TITULO_PAGINA}>{proyecto?.name ?? projectId}</h1>
          <ChipTym/>
        </div>
        <p style={{ ...SUBTITULO_PAGINA, margin: '4px 0 24px' }}>
          {proyecto?.client ?? '—'}
        </p>

        {umbral.invalida && <p role="alert" className="mb-4 text-sm text-amber-800">La configuración de días sin cambio no es válida. Se utiliza el valor predeterminado de 7 días.</p>}

        {consultaAmpliada ? <label style={{ display: 'block', marginBottom: 20, fontSize: 13, color: '#334155' }}>
          Visualizar trabajo de
          <select aria-label="Visualizar trabajo de" value={personaId === null ? '' : personal && personaId === user!.id ? '__mio' : personaId} disabled={bloqueado}
            onChange={ev => {
              if (!bloqueado && (!ev.target.value || ev.target.value === '__mio' || equipo.some(u => u.id === ev.target.value))) {
                setSeleccion({ valor: ev.target.value, habilitada: consultaAmpliada });
              }
            }}
            style={{ display: 'block', width: '100%', maxWidth: 400, minHeight: 44, marginTop: 6, padding: 10, border: '1px solid #cbd5e1', borderRadius: 8 }}>
            <option value="">Panorama General</option>
            {personal && <option value="__mio">Mi trabajo</option>}
            {equipo.filter(u => !personal || u.id !== user!.id).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label> : <p style={{ fontSize: 14, fontWeight: 600 }}>Mi trabajo · {user?.name}</p>}
        {puedeRepartirEquipo
          ? <div style={{ marginBottom: 20 }}>
              <button type="button" onClick={() => setVerEquipo(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 14px', border: '1px solid #cbd5e1', borderRadius: 9, background: '#fff', color: '#334155', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
                <Users size={16}/> Equipo del frente
              </button>
              {verEquipo && <DialogoTym titulo="Equipo del frente" onCerrar={() => setVerEquipo(false)}>
                <EquipoTym projectId={projectId} enModal/>
              </DialogoTym>}
            </div>
          : !equipo.length && <p role="status" style={VACIO}>No hay integrantes T&amp;M activos asociados a este proyecto. Pide que te asocien el equipo desde el panel de administración.</p>}
        {errorSincronizacion && <p role="alert" style={{ color: '#b91c1c' }}>
          No se pudo cargar o sincronizar el proyecto: {errorSincronizacion}{' '}
          <button type="button" onClick={sincronizar}>Reintentar sincronización</button>
        </p>}
        {cargado && <React.Fragment key={version}><DetalleTym plan={plan} onGuardarPlan={aplicar} equipo={equipo} personaId={personaId}
          personal={personal} usuario={user!} onPendiente={setBloqueado} bloqueado={!!errorSincronizacion} umbralDias={umbral.dias}/></React.Fragment>
        }
      </div>

    </div>
  );
}
