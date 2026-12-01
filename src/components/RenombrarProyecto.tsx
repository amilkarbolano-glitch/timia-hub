// ─── Renombrar un proyecto ───────────────────────────────────────────────────
// Cambiar el nombre estaba solo en el Panel Admin, a tres clics de donde se
// mira el proyecto. Esto es el mismo cambio, hecho desde donde se nota que el
// nombre está mal.
//
// Solo el nombre: el identificador no se toca. Es lo que enlaza el plan, las
// alertas, los correos, las tareas del tablero y el histórico de avance; si
// cambiara, todo eso quedaría colgando de una clave que ya no existe.

import React, { useState } from 'react';
import { X, Pencil } from 'lucide-react';
import { adminStore, type AdminProject } from '../lib/adminStore';

export function RenombrarProyecto({ proyecto, onCerrar, onGuardado }: {
  proyecto: AdminProject;
  onCerrar: () => void;
  onGuardado?: (nombre: string) => void;
}) {
  const [nombre, setNombre] = useState(proyecto.name);
  const limpio = nombre.trim();
  const puedeGuardar = limpio.length > 0 && limpio !== proyecto.name;

  function guardar() {
    if (!puedeGuardar) return;
    const todos = adminStore.getProjects();
    adminStore.saveProjects(todos.map(p => p.id === proyecto.id ? { ...p, name: limpio } : p));
    onGuardado?.(limpio);
    onCerrar();
  }

  return (
    <div onClick={onCerrar}
      style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', zIndex:1000,
               display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div onClick={e => e.stopPropagation()}
        style={{ background:'#fff', borderRadius:14, width:'min(460px, 96vw)', overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', gap:9, padding:'13px 17px', borderBottom:'0.5px solid #e2e8f0' }}>
          <Pencil size={14} color="#111"/>
          <strong style={{ fontSize:13, color:'#111', flex:1 }}>Renombrar proyecto</strong>
          <button onClick={onCerrar} title="Cerrar"
            style={{ border:'none', background:'none', cursor:'pointer', color:'#94a3b8', display:'flex' }}><X size={16}/></button>
        </div>

        <div style={{ padding:'15px 17px' }}>
          <label style={{ display:'block', fontSize:10, fontWeight:700, color:'#94a3b8',
                          textTransform:'uppercase', letterSpacing:'.05em', marginBottom:5 }}>
            Nombre</label>
          <input value={nombre} autoFocus
            onChange={e => setNombre(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && puedeGuardar) guardar();
                              if (e.key === 'Escape') onCerrar(); }}
            style={{ width:'100%', padding:'9px 11px', fontSize:13, color:'#111', boxSizing:'border-box',
                     border:'0.5px solid #e2e8f0', borderRadius:9, outline:'none' }}/>
          <p style={{ margin:'9px 0 0', fontSize:10.5, color:'#94a3b8', lineHeight:1.6 }}>
            El identificador sigue siendo <strong style={{ color:'#64748b' }}>{proyecto.id}</strong> y no
            cambia: es lo que enlaza el plan, las alertas, los correos y el histórico.
          </p>
        </div>

        <div style={{ display:'flex', justifyContent:'flex-end', gap:7, padding:'0 17px 15px' }}>
          <button onClick={onCerrar}
            style={{ padding:'8px 13px', fontSize:12, fontWeight:600, borderRadius:8,
                     border:'0.5px solid #e2e8f0', background:'#fff', color:'#475569', cursor:'pointer' }}>
            Cancelar</button>
          <button onClick={guardar} disabled={!puedeGuardar}
            style={{ padding:'8px 15px', fontSize:12, fontWeight:600, borderRadius:8, border:'none',
                     background: puedeGuardar ? '#111' : '#e2e8f0',
                     color: puedeGuardar ? '#fff' : '#94a3b8',
                     cursor: puedeGuardar ? 'pointer' : 'default' }}>
            Guardar</button>
        </div>
      </div>
    </div>
  );
}

/** El lápiz que abre el diálogo. Se enseña solo a quien puede renombrar. */
export function BotonRenombrar({ onClick, titulo = 'Renombrar proyecto', size = 12 }: {
  onClick: () => void; titulo?: string; size?: number;
}) {
  return (
    <button onClick={e => { e.stopPropagation(); onClick(); }} title={titulo}
      style={{ border:'none', background:'none', padding:3, cursor:'pointer', color:'#94a3b8',
               display:'inline-flex', alignItems:'center', borderRadius:5 }}
      onMouseEnter={e => { e.currentTarget.style.color = '#111'; e.currentTarget.style.background = '#f1f5f9'; }}
      onMouseLeave={e => { e.currentTarget.style.color = '#94a3b8'; e.currentTarget.style.background = 'none'; }}>
      <Pencil size={size}/>
    </button>
  );
}
