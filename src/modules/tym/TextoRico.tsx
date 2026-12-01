// ─── Texto con formato ───────────────────────────────────────────────────────
// Markdown, no un editor WYSIWYG. La razón es la misma por la que las notas lo
// usan: pintar HTML escrito por otra persona es XSS, y la forma barata de
// sanear no es filtrar después sino no dejar entrar HTML nunca. `markdownMini`
// escapa primero y aplica las reglas después.
//
// La barra no es decorativa: casi nadie del equipo escribe markdown de memoria,
// así que los botones envuelven la selección y quien sepa puede teclearlo igual.

import React, { useRef, useState } from 'react';
import { Bold, Italic, List, Link2, Eye, PenLine } from 'lucide-react';
import { markdownAHtml } from '../../lib/markdownMini';

export function VistaTextoRico({ texto, vacio = '—', style }: {
  texto?: string; vacio?: string; style?: React.CSSProperties;
}) {
  if (!texto?.trim()) return <span style={{ color: '#94a3b8', ...style }}>{vacio}</span>;
  return (
    <div style={{ fontSize: 13.5, lineHeight: 1.6, color: '#334155', ...style }}
      dangerouslySetInnerHTML={{ __html: markdownAHtml(texto) }}/>
  );
}

export default function TextoRico({ valor, onCambio, filas = 4, id, disabled, placeholder }: {
  valor: string;
  onCambio: (v: string) => void;
  filas?: number;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [previa, setPrevia] = useState(false);

  /** Envuelve lo seleccionado, o deja el cursor entre las marcas si no hay nada. */
  function envolver(antes: string, despues = antes) {
    const el = ref.current;
    if (!el || disabled) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = valor.slice(a, b);
    const nuevo = valor.slice(0, a) + antes + sel + despues + valor.slice(b);
    onCambio(nuevo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + antes.length, a + antes.length + sel.length);
    });
  }

  /** Antepone una marca a cada línea de la selección. */
  function porLinea(marca: string) {
    const el = ref.current;
    if (!el || disabled) return;
    const a = valor.lastIndexOf('\n', el.selectionStart - 1) + 1;
    const b = valor.indexOf('\n', el.selectionEnd);
    const fin = b === -1 ? valor.length : b;
    const bloque = valor.slice(a, fin).split('\n').map(l => (l.startsWith(marca) ? l : marca + l)).join('\n');
    onCambio(valor.slice(0, a) + bloque + valor.slice(fin));
    requestAnimationFrame(() => el.focus());
  }

  const btn: React.CSSProperties = {
    width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    border: '1px solid #e2e8f0', background: '#fff', borderRadius: 7,
    cursor: disabled ? 'default' : 'pointer', color: disabled ? '#cbd5e1' : '#475569',
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 5, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" style={btn} disabled={disabled} title="Negrita" onClick={() => envolver('**')}><Bold size={13}/></button>
        <button type="button" style={btn} disabled={disabled} title="Cursiva" onClick={() => envolver('*')}><Italic size={13}/></button>
        <button type="button" style={btn} disabled={disabled} title="Lista" onClick={() => porLinea('- ')}><List size={13}/></button>
        <button type="button" style={btn} disabled={disabled} title="Enlace" onClick={() => envolver('[', '](https://)')}><Link2 size={13}/></button>
        <button type="button" onClick={() => setPrevia(p => !p)} title={previa ? 'Volver a escribir' : 'Ver cómo queda'}
          style={{ ...btn, width: 'auto', padding: '0 10px', gap: 5, marginLeft: 'auto', cursor: 'pointer', color: '#475569' }}>
          {previa ? <><PenLine size={12}/> Escribir</> : <><Eye size={12}/> Vista previa</>}
        </button>
      </div>

      {previa ? (
        <div style={{ minHeight: filas * 22, padding: '10px 12px', border: '1px solid #cbd5e1',
                      borderRadius: 9, background: '#f8fafc' }}>
          <VistaTextoRico texto={valor} vacio="Nada escrito todavía."/>
        </div>
      ) : (
        <textarea id={id} ref={ref} rows={filas} value={valor} disabled={disabled} placeholder={placeholder}
          onChange={e => onCambio(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #cbd5e1',
                   borderRadius: 9, fontSize: 13.5, color: '#0f172a', resize: 'vertical', fontFamily: 'inherit' }}/>
      )}
    </div>
  );
}
