// ─── Responsables del proyecto ───────────────────────────────────────────────
// Quién responde por el proyecto de cada lado: el de Timia y el del banco. Se
// escribían solo dentro de Generar correo, así que la cabecera del plan podía
// decir "Por definir" cuando ya estaban escritos desde hacía semanas, y para
// corregirlos había que abrir el correo. Esto es el mismo cambio, hecho desde
// donde se ve que están mal.
//
// Se guardan en `correo_config`, la misma clave que escribe Generar correo, por
// dos razones. La primera es que así las dos pantallas no pueden contradecirse:
// hay un solo dato. La segunda está documentada allá y se respeta aquí —
// escribir en el registro del proyecto exige projects.manage, el permiso de
// crear y renombrar, y por teclear un responsable el servidor le rechazaba el
// cambio a un líder técnico.

import React, { useState } from 'react';
import { X, Pencil } from 'lucide-react';
import { adminStore } from '../lib/adminStore';

/** Lo que se enseña hoy: lo guardado manda, y si no hay nada, lo que traiga el
 *  plan. Un plan generado desde Estimaciones nace con "Por definir" en ambos. */
export function responsablesDe(
  projectId: string,
  respaldo: { respTimia?: string; respBBVA?: string } = {},
): { respTimia: string; respBBVA: string } {
  const cfg = adminStore.getCorreoConfig()[projectId] ?? {};
  return {
    respTimia: cfg.respTimia?.trim() || respaldo.respTimia?.trim() || 'Por definir',
    respBBVA: cfg.respBBVA?.trim() || respaldo.respBBVA?.trim() || 'Por definir',
  };
}

export function ResponsablesProyecto({ projectId, respaldo, onCerrar, onGuardado }: {
  projectId: string;
  respaldo?: { respTimia?: string; respBBVA?: string };
  onCerrar: () => void;
  onGuardado?: (valores: { respTimia: string; respBBVA: string }) => void;
}) {
  const actuales = responsablesDe(projectId, respaldo);
  // "Por definir" es el hueco, no un nombre: el campo arranca vacío para que se
  // escriba encima en vez de tener que borrarlo primero.
  const sinRelleno = (valor: string) => valor === 'Por definir' ? '' : valor;
  const [timia, setTimia] = useState(sinRelleno(actuales.respTimia));
  const [bbva, setBbva] = useState(sinRelleno(actuales.respBBVA));
  const limpios = { respTimia: timia.trim(), respBBVA: bbva.trim() };
  const cambio = limpios.respTimia !== sinRelleno(actuales.respTimia)
    || limpios.respBBVA !== sinRelleno(actuales.respBBVA);

  function guardar() {
    if (!cambio) return;
    const todas = adminStore.getCorreoConfig();
    const previa = todas[projectId] ?? {};
    // Se conservan sda y asuntoAlcance: son del mismo registro y los escribe
    // Generar correo. Reescribir el objeto entero los borraría.
    adminStore.saveCorreoConfig({
      ...todas,
      [projectId]: {
        ...previa,
        respTimia: limpios.respTimia || undefined,
        respBBVA: limpios.respBBVA || undefined,
      },
    });
    onGuardado?.(responsablesDe(projectId, respaldo));
    onCerrar();
  }

  const campo: React.CSSProperties = {
    width: '100%', padding: '9px 11px', fontSize: 13, color: '#111', boxSizing: 'border-box',
    border: '0.5px solid #e2e8f0', borderRadius: 9, outline: 'none',
  };
  const etiqueta: React.CSSProperties = {
    display: 'block', fontSize: 10, fontWeight: 700, color: '#94a3b8',
    textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 5,
  };

  return (
    <div onClick={onCerrar} role="dialog" aria-modal="true" aria-label="Responsables del proyecto"
      style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', zIndex:1000,
               display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div onClick={e => e.stopPropagation()}
        style={{ background:'#fff', borderRadius:14, width:'min(460px, 96vw)', overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', gap:9, padding:'13px 17px', borderBottom:'0.5px solid #e2e8f0' }}>
          <Pencil size={14} color="#111"/>
          <strong style={{ fontSize:13, color:'#111', flex:1 }}>Responsables del proyecto</strong>
          <button onClick={onCerrar} title="Cerrar" aria-label="Cerrar"
            style={{ border:'none', background:'none', cursor:'pointer', color:'#94a3b8', display:'flex' }}><X size={16}/></button>
        </div>

        <div style={{ padding:'15px 17px', display:'grid', gap:13 }}>
          <label>
            <span style={etiqueta}>Responsable Timia</span>
            <input value={timia} autoFocus aria-label="Responsable Timia" placeholder="Nombre y apellido"
              onChange={e => setTimia(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && cambio) guardar(); if (e.key === 'Escape') onCerrar(); }}
              style={campo}/>
          </label>
          <label>
            <span style={etiqueta}>Responsable BBVA</span>
            <input value={bbva} aria-label="Responsable BBVA" placeholder="Nombre y apellido"
              onChange={e => setBbva(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && cambio) guardar(); if (e.key === 'Escape') onCerrar(); }}
              style={campo}/>
          </label>
          <p style={{ margin:0, fontSize:10.5, color:'#94a3b8', lineHeight:1.6 }}>
            Son los mismos que usa el correo de status: lo que escribas aquí sale allá, y al revés.
            Dejar uno en blanco lo devuelve a <strong style={{ color:'#64748b' }}>Por definir</strong>.
          </p>
        </div>

        <div style={{ display:'flex', justifyContent:'flex-end', gap:7, padding:'0 17px 15px' }}>
          <button onClick={onCerrar}
            style={{ padding:'8px 13px', fontSize:12, fontWeight:600, borderRadius:8,
                     border:'0.5px solid #e2e8f0', background:'#fff', color:'#475569', cursor:'pointer' }}>
            Cancelar</button>
          <button onClick={guardar} disabled={!cambio}
            style={{ padding:'8px 15px', fontSize:12, fontWeight:600, borderRadius:8, border:'none',
                     background: cambio ? '#111' : '#e2e8f0',
                     color: cambio ? '#fff' : '#94a3b8',
                     cursor: cambio ? 'pointer' : 'default' }}>
            Guardar</button>
        </div>
      </div>
    </div>
  );
}
