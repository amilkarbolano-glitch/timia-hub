// ─── Roles y permisos T&M — capa aparte de la matriz de la plataforma ────────
import React, { useMemo, useState } from 'react';
import { Shield, RotateCcw, Save, Check, Info } from 'lucide-react';
import { useAuth, canAccess } from '../contexts/AuthContext';
import { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, ROLE_META, currentMatrix,
  saveMatrizTym, ROLES_TYM } from '../lib/permissions';
import { adminStore } from '../lib/adminStore';
import { BOTON_PRIMARIO, BOTON_SECUNDARIO, PANEL, SEPARADOR, TH, TD,
  TITULO_PAGINA, SUBTITULO_PAGINA } from '../lib/ui';

/**
 * Los roles de T&M, en su propia pantalla.
 *
 * La matriz de la plataforma y la de T&M son la misma por debajo —un solo sitio
 * donde el servidor decide quién puede qué— pero se administran por separado:
 * aquí solo salen los dos roles del módulo y sus permisos, y lo que se guarda
 * no toca ni un bit del resto. Quien administra la plataforma entra por el
 * permiso de siempre; el líder T&M, por tym.roles.manage.
 */
export default function RolesPermissionsTym() {
  const { user } = useAuth();
  const puedeEditar = !!user && (canAccess(user.role, 'roles.manage') || canAccess(user.role, 'tym.roles.manage'));
  const [matriz, setMatriz] = useState<Record<string, string[]>>(() => {
    const actual = currentMatrix();
    return Object.fromEntries(ROLES_TYM.map(r => [r, [...(actual[r] ?? [])]]));
  });
  const [guardado, setGuardado] = useState(false);
  const [sucio, setSucio] = useState(false);

  const permisos = useMemo(() => PERMISSIONS.filter(p => p.module === 'Proyectos T&M'), []);
  const usuarios = useMemo(() => adminStore.getUsers().filter(u => u.active), []);
  const cuantos = (rol: string) => usuarios.filter(u => u.role === rol).length;

  function alternar(rol: string, permiso: string) {
    if (!puedeEditar) return;
    setMatriz(m => {
      const tiene = m[rol]?.includes(permiso);
      return { ...m, [rol]: tiene ? m[rol].filter(p => p !== permiso) : [...(m[rol] ?? []), permiso] };
    });
    setSucio(true); setGuardado(false);
  }

  function guardar() {
    saveMatrizTym(matriz);
    setSucio(false); setGuardado(true);
    setTimeout(() => setGuardado(false), 2600);
  }

  function restaurar() {
    setMatriz(Object.fromEntries(ROLES_TYM.map(r => [r, [...(DEFAULT_ROLE_PERMISSIONS[r] ?? [])]])));
    setSucio(true); setGuardado(false);
  }

  return (
    <div style={{ padding: 28, maxWidth: 980 }}>
      <h1 style={TITULO_PAGINA}>Roles y permisos T&amp;M</h1>
      <p style={SUBTITULO_PAGINA}>
        Los dos roles del módulo de tiempo y materiales. Lo que se cambie aquí no
        afecta a ningún otro rol de la plataforma.
      </p>

      <div style={{ ...PANEL, display: 'flex', gap: 10, alignItems: 'flex-start', margin: '18px 0' }}>
        <Info size={16} style={{ flexShrink: 0, marginTop: 1, color: '#64748b' }}/>
        <p style={{ fontSize: 12.5, color: '#475569', margin: 0, lineHeight: 1.5 }}>
          Un rol T&amp;M solo puede llevar permisos de este módulo: no hay forma de
          darle acceso al plan, al inventario ni al TR desde aquí. El servidor
          aplica la misma regla por su cuenta, así que esconder una casilla no es
          lo único que impide la acción.
        </p>
      </div>

      <div style={{ ...PANEL, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...TH, width: '52%' }}>Permiso</th>
              {ROLES_TYM.map(rol => (
                <th key={rol} style={{ ...TH, textAlign: 'center' }}>
                  <span style={{ display: 'block', color: ROLE_META[rol]?.color }}>{ROLE_META[rol]?.name ?? rol}</span>
                  <span style={{ display: 'block', fontWeight: 400, fontSize: 10, color: '#94a3b8' }}>
                    {cuantos(rol)} {cuantos(rol) === 1 ? 'persona' : 'personas'}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permisos.map(p => (
              <tr key={p.id} style={{ borderTop: SEPARADOR }}>
                <td style={TD}>
                  <span style={{ display: 'block' }}>{p.label}</span>
                  <code style={{ fontSize: 10.5, color: '#94a3b8' }}>{p.id}</code>
                </td>
                {ROLES_TYM.map(rol => (
                  <td key={rol} style={{ ...TD, textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={matriz[rol]?.includes(p.id) ?? false}
                      onChange={() => alternar(rol, p.id)}
                      disabled={!puedeEditar}
                      aria-label={`${p.label} — ${ROLE_META[rol]?.name ?? rol}`}
                      style={{ width: 15, height: 15, cursor: puedeEditar ? 'pointer' : 'not-allowed' }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {puedeEditar && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 18 }}>
          <button type="button" onClick={guardar} disabled={!sucio} style={{ ...BOTON_PRIMARIO, opacity: sucio ? 1 : 0.45 }}>
            <Save size={14}/> Guardar
          </button>
          <button type="button" onClick={restaurar} style={BOTON_SECUNDARIO}>
            <RotateCcw size={14}/> Volver a los valores por defecto
          </button>
          {guardado && <span role="status" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: '#065f46' }}>
            <Check size={14}/> Guardado
          </span>}
        </div>
      )}
      {!puedeEditar && (
        <p role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 16, fontSize: 12.5, color: '#64748b' }}>
          <Shield size={14}/> Solo de lectura: hace falta el permiso «Editar los permisos de los roles T&amp;M».
        </p>
      )}
    </div>
  );
}
