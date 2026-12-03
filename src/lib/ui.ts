// ─── Tokens visuales compartidos ─────────────────────────────────────────────
//
// Por qué existe este archivo: T&M se construyó aparte del resto de la
// plataforma y acabó con su propia escala de títulos (32, 28, 26, 24 px, casi
// todos en peso 900), sus propias tarjetas (radio 16, borde de 1px) y hasta
// tres ámbares distintos conviviendo en el producto. Saltar de Plan de Trabajo
// a T&M obligaba al ojo a recalibrar, que es justo lo que pidió arreglar Omar.
//
// La referencia es lo que el equipo ya lee todos los días —Plan de Trabajo,
// Tablero y el panel de PM—, así que T&M se alinea a ellos y no al revés:
// cambiar las pantallas en uso diario sería el movimiento arriesgado.
//
// Regla para lo que venga: un módulo nuevo importa de aquí. Si algo necesita
// un valor que no está, se añade aquí con su motivo, no suelto en el componente.

import type React from 'react';

// ─── Paleta de estado ────────────────────────────────────────────────────────
// Un color significa lo mismo en toda la plataforma. Los nombres son por lo que
// el estado SIGNIFICA, no por el color: así un módulo nuevo elige bien aunque
// llame "Revisión" a lo que otro llama "En espera".
//
// La rampa es la de Tailwind (50 de fondo, 800 de texto, 200 de borde), que es
// la que ya usaban el Tablero y la mitad de T&M. El ámbar de las alertas del
// Plan (#fef9c3/#a16207) era el tercero en discordia y se alinea a este.

export interface ColorEstado {
  /** Fondo de la pastilla. */
  fondo: string;
  /** Texto sobre ese fondo: todos pasan contraste AA a 11.5px en negrita. */
  texto: string;
  /** Borde de 1px de la pastilla. */
  borde: string;
  /** Color sólido, para puntos, barras y acentos de 2–4px. */
  solido: string;
}

export const ESTADO_UI = {
  /** Sin empezar, archivado, no aplica. */
  neutro:  { fondo: '#f1f5f9', texto: '#475569', borde: '#cbd5e1', solido: '#94a3b8' },
  /** En marcha ahora mismo. */
  curso:   { fondo: '#eff6ff', texto: '#1e40af', borde: '#bfdbfe', solido: '#3b82f6' },
  /** Esperando algo: revisión, un tercero, una validación. */
  espera:  { fondo: '#fffbeb', texto: '#92400e', borde: '#fde68a', solido: '#f59e0b' },
  /** Terminado y aceptado. */
  hecho:   { fondo: '#ecfdf5', texto: '#065f46', borde: '#a7f3d0', solido: '#10b981' },
  /** Algo va mal pero se puede seguir trabajando. */
  alerta:  { fondo: '#fffbeb', texto: '#92400e', borde: '#fde68a', solido: '#f59e0b' },
  /** Parado: no se puede avanzar hasta que se resuelva. */
  bloqueo: { fondo: '#fef2f2', texto: '#b91c1c', borde: '#fecaca', solido: '#dc2626' },
} as const satisfies Record<string, ColorEstado>;

export type ClaveEstado = keyof typeof ESTADO_UI;

/** La pastilla de estado, idéntica en los tres módulos. */
export function pastilla(c: ColorEstado): React.CSSProperties {
  return {
    background: c.fondo, color: c.texto, border: `1px solid ${c.borde}`,
    borderRadius: 999, padding: '3px 10px', fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap',
  };
}

// ─── Superficies ─────────────────────────────────────────────────────────────
// El borde de 0.5px es deliberado y viene del panel de PM: a 1px la rejilla de
// tarjetas se ve pesada cuando hay muchas en pantalla.

export const RADIO = 12;
export const BORDE = '0.5px solid #e2e8f0';
/** La línea que separa filas dentro de una tarjeta o una tabla. Más clara que
 *  el borde exterior a propósito: dentro de una lista, un borde del mismo peso
 *  que el del contenedor convierte la tarjeta en una rejilla. */
export const SEPARADOR = '1px solid #f1f5f9';

export const TARJETA: React.CSSProperties = {
  background: '#fff', border: BORDE, borderRadius: RADIO, padding: '14px 16px',
};

/** Para secciones que contienen una tabla o una lista: el padding lo pone dentro. */
export const PANEL: React.CSSProperties = {
  background: '#fff', border: BORDE, borderRadius: RADIO, overflow: 'hidden',
};

// ─── Texto ───────────────────────────────────────────────────────────────────
// Un solo peso por nivel. El título de página no va en negrita: es grande, y
// con 900 encima competía con las cifras, que es lo que de verdad hay que leer.

export const TITULO_PAGINA: React.CSSProperties = {
  margin: 0, fontSize: 22, fontWeight: 500, color: '#111', letterSpacing: 0,
};

export const SUBTITULO_PAGINA: React.CSSProperties = {
  margin: '4px 0 0', fontSize: 12, color: '#64748b',
};

/** El rótulo que encabeza un bloque dentro de la página. */
export const TITULO_SECCION: React.CSSProperties = {
  margin: 0, fontSize: 12, fontWeight: 700, color: '#334155',
  textTransform: 'uppercase', letterSpacing: 1,
};

export const TITULO_TARJETA: React.CSSProperties = {
  margin: 0, fontSize: 14, fontWeight: 700, color: '#111',
};

/** La cifra grande de un KPI, y su rótulo debajo. */
export const CIFRA: React.CSSProperties = {
  fontSize: 22, fontWeight: 700, color: '#111', lineHeight: 1,
};

export const ETIQUETA_CIFRA: React.CSSProperties = {
  fontSize: 11, color: '#374151', marginTop: 3,
};

// ─── Tablas ──────────────────────────────────────────────────────────────────
// Una sola altura de fila en toda la plataforma. Quien quiera más información
// en pantalla usa el control de densidad de Preferencias, que escala la app
// entera: una tabla más apretada que las demás solo rompe la simetría.

export const TH: React.CSSProperties = {
  padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#475569',
  textTransform: 'uppercase', letterSpacing: .6, textAlign: 'left',
};

export const TD: React.CSSProperties = {
  padding: '10px 14px', fontSize: 13, color: '#0f172a', textAlign: 'left',
};

/** Números, porcentajes y fechas: a la derecha y con cifras de ancho fijo, que
 *  es lo que deja los dígitos en columna cuando la fila de arriba dice 9% y la
 *  de abajo 100%. */
export const TD_NUM: React.CSSProperties = {
  ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums',
};

// ─── Botones ─────────────────────────────────────────────────────────────────
// La acción primaria de una vista va siempre arriba a la derecha de su sección.
// El alto de 44px no se baja: es el mínimo cómodo para tocar en una tablet, y
// la plataforma se usa en comité.

const BOTON_BASE: React.CSSProperties = {
  minHeight: 44, padding: '0 16px', borderRadius: 8, fontSize: 13, fontWeight: 600,
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7,
  lineHeight: 1, whiteSpace: 'nowrap',
};

export const BOTON_PRIMARIO: React.CSSProperties = {
  ...BOTON_BASE, border: 0, background: '#dc2626', color: '#fff',
};

export const BOTON_SECUNDARIO: React.CSSProperties = {
  ...BOTON_BASE, border: '1px solid #cbd5e1', background: '#fff', color: '#334155',
};

/** Borrar y nada más. Se distingue del primario por el borde, no solo por el
 *  tono: dos rojos planos uno al lado del otro no se distinguen. */
export const BOTON_DESTRUCTIVO: React.CSSProperties = {
  ...BOTON_BASE, border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c',
};

// ─── Estado vacío ────────────────────────────────────────────────────────────
// Mismo patrón en los tres módulos: recuadro punteado, una línea que dice qué
// iría ahí y, cuando se puede, cómo crearlo. Un vacío sin salida deja al
// usuario mirando una pantalla en blanco sin saber si está roto.

export const VACIO: React.CSSProperties = {
  background: '#fff', border: '0.5px dashed #e2e8f0', borderRadius: RADIO,
  padding: 40, textAlign: 'center', fontSize: 12, color: '#94a3b8', margin: 0,
};

// ─── Lo mismo, en clases de Tailwind ─────────────────────────────────────────
// Medio T&M se escribió con clases y la otra mitad con estilos en línea. No
// merece la pena reescribir el que funciona, pero sí que las dos mitades digan
// lo mismo: estas clases son la traducción exacta de los tokens de arriba.

export const CLASES_ESTADO = {
  neutro:  'border-slate-300 bg-slate-100 text-slate-600',
  curso:   'border-blue-200 bg-blue-50 text-blue-800',
  espera:  'border-amber-200 bg-amber-50 text-amber-800',
  hecho:   'border-emerald-200 bg-emerald-50 text-emerald-800',
  alerta:  'border-amber-200 bg-amber-50 text-amber-800',
  bloqueo: 'border-red-200 bg-red-50 text-red-700',
} as const satisfies Record<ClaveEstado, string>;

/** El estado vacío de VACIO, para los componentes escritos con clases. */
export const CLASES_VACIO = 'rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-400';

// ─── Iconos ──────────────────────────────────────────────────────────────────
// Tres tamaños y ninguno más. Si hace falta otro, es que el bloque no encaja
// con el resto de la plataforma.

export const ICONO = {
  /** Dentro de una pastilla o de una fila de tabla. */
  linea: 14,
  /** Acompañando un botón o un título de sección. */
  accion: 16,
  /** La cabecera de una página. */
  cabecera: 20,
} as const;

/** El cuadrado de color que lleva el icono en la cabecera de una página. */
export function cajaIcono(color: string): React.CSSProperties {
  return {
    width: 38, height: 38, borderRadius: 10, background: `${color}15`, color,
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  };
}
