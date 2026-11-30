import { DialogoTym } from './PresentacionTym';

const boton = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50';

export default function EliminarTym({ tipo, nombre, impedimento, error, pendiente, onCerrar, onConfirmar, onReintentar }: {
  tipo: 'entregable' | 'actividad' | 'etapa'; nombre: string; impedimento: string; error: string; pendiente: boolean;
  onCerrar: () => void; onConfirmar: () => void; onReintentar: () => void;
}) {
  return <DialogoTym titulo={`Eliminar ${tipo}`} onCerrar={onCerrar}>
    <p className="m-0 text-sm leading-relaxed [overflow-wrap:anywhere]">
      ¿Eliminar <strong>{nombre}</strong>? Dejará de aparecer en las vistas, reportes e indicadores,
      pero sus datos, historial, comentarios y enlaces se conservarán.
      {tipo !== 'etapa' && ' También se ocultarán todos sus elementos anidados.'}
      {tipo === 'etapa' && ' Los pesos restantes no se redistribuirán.'}
      {' '}No hay opción de restauración.
    </p>
    {impedimento && <p role="alert" className="m-0 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{impedimento}</p>}
    {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={boton} onClick={onCerrar}>Cancelar</button>
      {pendiente && error && <button type="button" className={boton} onClick={onReintentar}>Reintentar guardado</button>}
      <button type="button" disabled={pendiente || !!impedimento}
        className={`${boton} border-red-700 bg-red-700 text-white`} onClick={onConfirmar}>Eliminar {tipo}</button>
    </div>
  </DialogoTym>;
}
