import { DialogoTym } from './PresentacionTym';

const botonBase = 'rounded-lg border px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2';
const botonSecundario = `${botonBase} border-slate-300 bg-white text-slate-700 focus-visible:ring-slate-500`;
const botonDestructivo = `${botonBase} border-red-700 bg-red-700 text-white focus-visible:ring-red-700`;

export default function EliminarTym({ tipo, nombre, error, pendiente, onCerrar, onConfirmar, onReintentar }: {
  tipo: 'entregable' | 'actividad' | 'etapa'; nombre: string; error: string; pendiente: boolean;
  onCerrar: () => void; onConfirmar: () => void; onReintentar: () => void;
}) {
  return <DialogoTym titulo={`Eliminar ${tipo}`} onCerrar={onCerrar}>
    <p className="m-0 text-sm leading-relaxed [overflow-wrap:anywhere]">
      ¿Quieres eliminar <strong>{nombre}</strong>?
    </p>
    {error && <p role="alert" className="m-0 text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={botonSecundario} onClick={onCerrar}>Cancelar</button>
      {pendiente && error && <button type="button" className={botonSecundario} onClick={onReintentar}>Reintentar guardado</button>}
      <button type="button" disabled={pendiente}
        className={botonDestructivo} onClick={onConfirmar}>Eliminar {tipo}</button>
    </div>
  </DialogoTym>;
}
