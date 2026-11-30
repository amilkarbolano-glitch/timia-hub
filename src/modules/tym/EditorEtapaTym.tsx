import React, { useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, Underline, List, ListOrdered } from 'lucide-react';
import { sanearNombre } from './etapas';

export default function EditorEtapaTym({ value, onChange, disabled = false, label = 'Nombre de la etapa' }: {
  value: string; onChange: (html: string) => void; disabled?: boolean; label?: string;
}) {
  const [enlace, setEnlace] = useState<string | null>(null);
  const [error, setError] = useState('');
  const editor = useEditor({
    extensions: [StarterKit.configure({
      heading: false, blockquote: false, code: false, codeBlock: false, horizontalRule: false, strike: false,
      link: { openOnClick: false, protocols: ['http', 'https'], autolink: false, defaultProtocol: 'https' },
    })],
    content: sanearNombre(value),
    editable: !disabled,
    editorProps: { attributes: {
      role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', tabindex: '0',
      class: 'tym-rich min-h-32 px-3 py-3 text-sm focus:outline-2 focus:outline-teal-700',
    } },
    onUpdate: ({ editor: actual }) => onChange(actual.getHTML()),
  });
  useEditorState({ editor, selector: ({ editor: actual }) => actual?.state });
  React.useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);
  if (!editor) return <p role="status">Cargando editor…</p>;
  const herramientas = [
    { label: 'Negrita', icon: Bold, active: editor.isActive('bold'), run: () => editor.chain().focus().toggleBold().run() },
    { label: 'Cursiva', icon: Italic, active: editor.isActive('italic'), run: () => editor.chain().focus().toggleItalic().run() },
    { label: 'Subrayado', icon: Underline, active: editor.isActive('underline'), run: () => editor.chain().focus().toggleUnderline().run() },
    { label: 'Lista con viñetas', icon: List, active: editor.isActive('bulletList'), run: () => editor.chain().focus().toggleBulletList().run() },
    { label: 'Lista numerada', icon: ListOrdered, active: editor.isActive('orderedList'), run: () => editor.chain().focus().toggleOrderedList().run() },
  ];
  const boton = 'rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50';
  return <div className="min-w-0 overflow-hidden rounded-lg border border-slate-300">
    <div role="group" aria-label={`Formato: ${label}`} className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 p-2">
      {herramientas.map(h => <button key={h.label} type="button" className={boton} disabled={disabled}
        aria-label={h.label} title={h.label} aria-pressed={h.active} onClick={h.run}
        style={h.active ? { background: '#ccfbf1', borderColor: '#0f766e', color: '#115e59' } : undefined}><h.icon size={16} aria-hidden="true"/></button>)}
      <button type="button" className={boton} disabled={disabled} onClick={() => { setError(''); setEnlace(editor.getAttributes('link').href ?? 'https://'); }}>Enlace</button>
      {editor.isActive('link') && <button type="button" className={boton} disabled={disabled} onClick={() => editor.chain().focus().unsetLink().run()}>Quitar enlace</button>}
      <button type="button" className={boton} disabled={disabled || !editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>Deshacer</button>
      <button type="button" className={boton} disabled={disabled || !editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>Rehacer</button>
    </div>
    {enlace !== null && <div className="grid gap-2 border-b border-slate-200 p-3">
      <label className="text-xs">URL del enlace
        <input aria-label="URL del enlace" type="url" value={enlace} onChange={ev => setEnlace(ev.target.value)}
          className="mt-1 w-full min-w-0 rounded border border-slate-300 p-2"/>
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={boton} onClick={() => {
          if (!/^https?:\/\/[^\s<>"]+$/i.test(enlace.trim())) { setError('Usa un enlace HTTP o HTTPS válido.'); return; }
          editor.chain().focus().extendMarkRange('link').setLink({ href: enlace.trim() }).run(); setEnlace(null);
        }}>Aplicar enlace</button>
        <button type="button" className={boton} onClick={() => { setEnlace(null); editor.commands.focus(); }}>Cancelar enlace</button>
      </div>
    </div>}
    <EditorContent editor={editor}/>
  </div>;
}
