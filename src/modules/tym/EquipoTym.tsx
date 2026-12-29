import React, { useState } from 'react';
import { UserPlus, UserMinus } from 'lucide-react';
import { adminStore, type AdminUser } from '../../lib/adminStore';
import { esRolSoloTym } from '../../contexts/AuthContext';
import { BOTON_SECUNDARIO, PANEL, TITULO_TARJETA, VACIO, SEPARADOR } from '../../lib/ui';

/**
 * Quién trabaja en este frente T&M.
 *
 * Hasta ahora el único sitio para asociar a alguien a un proyecto era el Panel
 * Admin, que un líder T&M no ve ni debe ver: ahí se crean usuarios, se cambian
 * roles y se tocan todos los proyectos. Esto hace lo único que le hace falta —
 * mover gente YA REGISTRADA dentro de su propio frente— y nada más. No da de
 * alta a nadie, no cambia ningún rol y no toca otro proyecto.
 *
 * El servidor comprueba lo mismo por su cuenta (tym.team.assign): aquí se
 * ofrece, allá se permite.
 */
export default function EquipoTym({ projectId, enModal = false }: { projectId: string; enModal?: boolean }) {
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const usuarios = adminStore.getUsers().filter(u => u.active);
  const dentro = usuarios.filter(u => u.projectIds.includes(projectId));
  // Disponibles: solo gente de T&M. El resto trabaja en proyectos cerrados y
  // ofrecerla aquí no tiene sentido — quien esté ya en el frente sí se sigue
  // viendo arriba, con su rol sea el que sea, para poder quitarlo.
  const fuera = usuarios.filter(u => !u.projectIds.includes(projectId) && esRolSoloTym(u.role));

  function alternar(persona: AdminUser) {
    const todos = adminStore.getUsers();
    const siguiente = todos.map(u => u.id !== persona.id ? u : {
      ...u,
      projectIds: u.projectIds.includes(projectId)
        ? u.projectIds.filter(x => x !== projectId)
        : [...u.projectIds, projectId],
    });
    try {
      adminStore.saveUsers(siguiente);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el cambio.');
    }
    setVersion(v => v + 1);
  }

  const fila = (persona: AdminUser, estaDentro: boolean, ultima: boolean) => (
    <li key={persona.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0',
      borderBottom: ultima ? 'none' : SEPARADOR }}>
      <span style={{
        width: 26, height: 26, borderRadius: '50%', flexShrink: 0, color: '#fff',
        background: persona.avatarColor, fontSize: 10, fontWeight: 600,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>{persona.initials}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{persona.name}</span>
      <button type="button" onClick={() => alternar(persona)} style={BOTON_SECUNDARIO}
        aria-label={`${estaDentro ? 'Quitar a' : 'Añadir a'} ${persona.name}`}>
        {estaDentro ? <UserMinus size={14}/> : <UserPlus size={14}/>}
        {estaDentro ? 'Quitar' : 'Añadir'}
      </button>
    </li>
  );

  return (
    <section style={enModal ? { minWidth: 0 } : { ...PANEL, padding: '18px 20px 20px', marginBottom: 20 }} key={version}>
      {!enModal && <h2 style={TITULO_TARJETA}>Equipo del frente</h2>}
      <p style={{ fontSize: 12, color: '#64748b', margin: '4px 0 12px' }}>
        Solo personas ya registradas con un rol T&amp;M. Añadir a alguien aquí no le
        cambia el rol ni le abre ningún otro proyecto.
      </p>
      {error && <p role="alert" style={{ color: '#b91c1c', fontSize: 12, marginBottom: 10 }}>{error}</p>}

      <h3 style={{ fontSize: 12, fontWeight: 600, color: '#334155', margin: '0 0 2px' }}>En el frente</h3>
      {dentro.length
        ? <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{dentro.map((u, i) => fila(u, true, i === dentro.length - 1))}</ul>
        : <p role="status" style={{ ...VACIO, padding: '14px 0' }}>Todavía no hay nadie en este frente.</p>}

      <h3 style={{ fontSize: 12, fontWeight: 600, color: '#334155', margin: '16px 0 2px' }}>Disponibles</h3>
      {fuera.length
        ? <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{fuera.map((u, i) => fila(u, false, i === fuera.length - 1))}</ul>
        : <p role="status" style={{ ...VACIO, padding: '14px 0' }}>No hay nadie con rol T&amp;M fuera del frente. Quien no tenga un rol T&amp;M se asocia desde el panel de administración.</p>}
    </section>
  );
}
