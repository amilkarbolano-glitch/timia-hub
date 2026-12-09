import React, { useEffect, useRef, useState } from 'react';
import { Rocket, ArrowRight, Database, Cloud, Cpu, Layout as LayoutIcon, Building2, CheckCircle2, X, Check } from 'lucide-react';
import { ProjectTemplate } from '../types';
import { adminStore, AdminProject } from '../lib/adminStore';
import { PasosTym } from '../modules/tym';
import { diasSinCambioValidos } from '../modules/tym/etapas';
import { useAuth } from '../contexts/AuthContext';
import { hasPermission } from '../lib/permissions';

// ─── Flow Stepper ─────────────────────────────────────────────────────────────
const FLOW_STEPS = [
  { n: 1, label: 'Configurar proyecto' },
  { n: 2, label: 'Estimar plan' },
  { n: 3, label: 'Plan de trabajo' },
];

export function FlowStepper({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0, marginBottom: 32 }}>
      {FLOW_STEPS.map((step, idx) => {
        const done   = step.n < current;
        const active = step.n === current;
        return (
          <React.Fragment key={step.n}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: done ? '#15803d' : active ? '#dc2626' : '#f1f5f9',
                border: `2px solid ${done ? '#15803d' : active ? '#dc2626' : '#e2e8f0'}`,
                transition: 'all .2s',
              }}>
                {done
                  ? <CheckCircle2 size={16} color="#fff" fill="#15803d" strokeWidth={0}/>
                  : <span style={{ fontSize: 12, fontWeight: 700, color: active ? '#fff' : '#94a3b8' }}>{step.n}</span>
                }
              </div>
              <span style={{ fontSize: 10, fontWeight: active ? 600 : 400, color: active ? '#dc2626' : done ? '#15803d' : '#94a3b8', whiteSpace: 'nowrap' }}>
                {step.label}
              </span>
            </div>
            {idx < FLOW_STEPS.length - 1 && (
              <div style={{ width: 64, height: 2, background: done ? '#86efac' : '#e2e8f0', margin: '0 4px', marginBottom: 20, transition: 'background .2s' }}/>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

const BANCOS = [
  { id: 'bbva-co',   label: 'BBVA CO',    color: '#004481' },
  { id: 'bbva-ar',   label: 'BBVA AR',    color: '#00437d' },
  { id: 'credicorp', label: 'Credicorp',  color: '#e8242d' },
];

interface SetupProjectProps {
  /** El tipo decide a dónde va el flujo: cerrado sigue a estimar, abierto a crear tareas. */
  onNext: (tipo: 'cerrado' | 'tym', projectId: string) => void;
  templates: ProjectTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (id: string) => void;
}

export default function SetupProject({ onNext, templates, selectedTemplateId, onSelectTemplate }: SetupProjectProps) {
  const { user } = useAuth();
  // Crear proyectos cerrados es del permiso general; crear frentes T&M tiene
  // el suyo, para que un líder T&M pueda montar los suyos sin que eso le
  // abra la creación de proyectos cerrados ni las plantillas.
  const puedeCrearCerrado = !!user && hasPermission(user.role, 'projects.create');
  const puedeCrearTym = !!user && (hasPermission(user.role, 'tym.projects.create')
    || (puedeCrearCerrado && hasPermission(user.role, 'tym.access')));
  // tym.project.configure dejó de existir: quien puede crear el proyecto T&M
  // configura sus parámetros de seguimiento.
  const puedeConfigurarTym = puedeCrearTym;
  const [banco, setBanco] = useState('bbva-co');
  const [name, setName]   = useState(() => localStorage.getItem('timia_setup_draft_name') ?? '');
  const [desc, setDesc]   = useState(() => localStorage.getItem('timia_setup_draft_desc') ?? '');
  // Quien solo puede crear frentes T&M entra directamente en ese tipo: ofrecer
  // "Cerrado" para después rechazarlo sería enseñarle una puerta cerrada.
  const [tipo, setTipo]   = useState<'cerrado' | 'tym'>(puedeCrearCerrado ? 'cerrado' : 'tym');
  // Si al montar la sesión todavía no estaba resuelta, `puedeCrearCerrado` era
  // false y el tipo arrancó en T&M: el valor inicial de un useState no se
  // vuelve a leer. Quien sí puede crear proyectos cerrados se encontraba el
  // formulario de T&M sin haberlo pedido. Se corrige al llegar el usuario,
  // salvo que ya haya elegido a mano: su elección manda.
  const eligioTipo = useRef(false);
  useEffect(() => {
    if (!eligioTipo.current) setTipo(puedeCrearCerrado ? 'cerrado' : 'tym');
  }, [puedeCrearCerrado]);
  const elegirTipo = (id: 'cerrado' | 'tym') => { eligioTipo.current = true; setTipo(id); };
  const abierto = tipo === 'tym';
  const [diasSinCambio, setDiasSinCambio] = useState('7');
  const [error, setError] = useState('');

  function handleNext() {
    if (abierto && !puedeCrearTym) {
      setError('Tu rol no puede crear proyectos T&M. Hace falta el permiso «Crear proyectos T&M».'); return;
    }
    if (!abierto && !puedeCrearCerrado) {
      setError('Tu rol no puede crear proyectos cerrados. Hace falta el permiso «Crear proyectos».'); return;
    }
    if (abierto && puedeConfigurarTym && (!diasSinCambio.trim() || !diasSinCambioValidos(Number(diasSinCambio)))) {
      setError('Los días sin cambio deben ser un número entero positivo.'); return;
    }
    setError('');
    // Persist form state so Back → Next doesn't lose it
    localStorage.setItem('timia_setup_draft_name', name);
    localStorage.setItem('timia_setup_draft_desc', desc);

    // Generate a clean project ID from the name
    const rawId = name.trim()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')  // strip accents
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim().replace(/\s+/g, '-').toUpperCase()
      .slice(0, 10) || ('PROJ' + Date.now().toString().slice(-4));

    const today = new Date().toISOString().slice(0, 10);
    const clientLabel = banco === 'bbva-co' ? 'BBVA CO' : banco === 'bbva-ar' ? 'BBVA AR' : 'Credicorp';

    // Colors cycle: pick one based on existing project count
    const palette = ['#dc2626','#7c3aed','#2563eb','#0891b2','#059669','#d97706','#be185d'];
    const existing = adminStore.getProjects();
    const projectColor = palette[existing.length % palette.length];

    const newProject: AdminProject = {
      id: rawId,
      name: name.trim() || 'Nuevo Proyecto',
      area: '',
      color: projectColor,
      priority: 'Media',
      client: clientLabel,
      startDate: today,
      active: true,
      tipo,
      ...(abierto ? { diasSinCambioTym: puedeConfigurarTym ? Number(diasSinCambio) : 7 } : {}),
      // Quién lo creó: el servidor lo necesita para dejar que un líder T&M se
      // sume al frente que acaba de montar, antes de pertenecer a él.
      ...(user ? { createdBy: user.id } : {}),
    };

    // Only add if not already saved (idempotent if user clicks Next twice)
    if (!existing.find(p => p.id === rawId)) {
      adminStore.saveProjects([...existing, newProject]);
    }

    // Limpiar borradores — evita que el formulario aparezca prerelleno en futuras visitas
    localStorage.removeItem('timia_setup_draft_name');
    localStorage.removeItem('timia_setup_draft_desc');

    // Signal Estimaciones to auto-select this project and use the right plan template.
    // Guardamos { projectId, type } para que solo este proyecto reciba la plantilla.
    localStorage.setItem('timia_setup_draft_id', rawId);
    // Un proyecto abierto no se estima, así que no arrastra plantilla ni entra
    // en el flujo de tres pasos: de crearlo se va directo a crear sus tareas.
    if (!abierto) {
      localStorage.setItem('timia_setup_template_type', JSON.stringify({ projectId: rawId, type: selectedTemplateId }));
      localStorage.setItem('timia_setup_flow', '2');
    }
    onNext(tipo, rawId);
  }

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'Cloud': return <Cloud size={20} />;
      case 'Cpu': return <Cpu size={20} />;
      case 'Database': return <Database size={20} />;
      default: return <LayoutIcon size={20} />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      {abierto ? <PasosTym current={1}/> : <FlowStepper current={1} />}
      <div className="text-center mb-12 space-y-4">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 text-primary mb-4">
          <Rocket size={32} />
        </div>
        <h1 className="text-4xl font-black text-slate-900 tracking-tight">Nuevo Proyecto</h1>
        <p className="text-slate-500 text-lg">Define los parámetros básicos del nuevo proyecto de datos.</p>
      </div>

      {!puedeCrearCerrado && !puedeCrearTym && (
        <div role="alert" className="mb-8 rounded-xl border-2 p-4" style={{ borderColor: '#fde68a', background: '#fffbeb' }}>
          <p className="text-sm font-bold text-amber-800">Tu rol no puede crear proyectos.</p>
          <p className="mt-1 text-xs text-amber-800">
            Para montar un frente T&amp;M hace falta el permiso «Crear proyectos T&amp;M»;
            para uno cerrado, «Crear proyectos». Pídeselos a quien administra la plataforma.
          </p>
        </div>
      )}

      {/* El tipo va antes que nada porque decide qué se pide debajo. */}
      <div className="space-y-2 mb-8">
        <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Tipo de proyecto</label>
        <div className="flex flex-wrap gap-3">
          {([
            ...(puedeCrearCerrado ? [{ id: 'cerrado' as const, titulo: 'Cerrado', pie: 'Alcance y fechas comprometidos. Se estima y genera plan.' }] : []),
            ...(puedeCrearTym ? [{ id: 'tym' as const, titulo: 'Abierto · T&M', pie: 'Por tiempo y materiales. Sin estimación: se crean tareas.' }] : []),
          ] as const).map(op => (
            <button
              key={op.id}
              onClick={() => elegirTipo(op.id)}
              aria-pressed={tipo === op.id}
              className="flex-1 min-w-[260px] text-left rounded-xl border-2 p-4 transition-all"
              style={{
                borderColor: tipo === op.id ? '#dc2626' : '#e2e8f0',
                background: tipo === op.id ? '#fef2f2' : '#fff',
              }}
            >
              <span className="block text-sm font-bold text-slate-900">{op.titulo}</span>
              <span className="block mt-1 text-xs text-slate-500">{op.pie}</span>
            </button>
          ))}
        </div>
        {abierto && (
          <p className="text-xs text-slate-500 pt-1">
            El tipo queda fijo al crear: pasar un abierto a cerrado obligaría a inventarle un cronograma a lo ya cargado.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="space-y-6">

          {/* Banco / Organización */}
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Building2 size={14} className="text-slate-400" />
              Banco / Organización
            </label>
            <div className="flex gap-3">
              {BANCOS.map((b) => (
                <button
                  key={b.id}
                  onClick={() => setBanco(b.id)}
                  className="flex-1 py-2.5 rounded-xl border-2 text-sm font-bold transition-all"
                  style={{
                    borderColor: banco === b.id ? b.color : '#e2e8f0',
                    background:  banco === b.id ? b.color + '12' : '#fff',
                    color:       banco === b.id ? b.color : '#64748b',
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Nombre del Proyecto</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Ej: Campaña pre-aprobados FICO"
              className="w-full h-12 px-4 rounded-xl border border-slate-200 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Descripción</label>
            <textarea
              rows={4}
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="Describe el objetivo principal..."
              className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-primary/20 outline-none transition-all resize-none"
            />
          </div>
          {abierto && puedeConfigurarTym && <label className="block space-y-2 text-sm font-bold text-slate-700">
            Días sin cambio de estado
            <input aria-label="Días sin cambio de estado" type="number" min="1" step="1" value={diasSinCambio}
              onChange={ev => setDiasSinCambio(ev.target.value)}
              className="block h-12 w-full rounded-xl border border-slate-200 px-4 font-normal"/>
            <span className="block text-xs font-normal text-slate-500">Se avisará cuando una etapa no finalizada supere estos días sin cambiar de estado.</span>
          </label>}
          {abierto && !puedeConfigurarTym && <p className="text-xs text-slate-500">
            El seguimiento usará el umbral predeterminado de 7 días.
          </p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>

        {abierto ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6">
            <p className="text-sm font-bold text-slate-700 uppercase tracking-wider">Sin plantilla</p>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Un proyecto abierto no se estima, así que no se pide plantilla de pipeline y no se genera plan de trabajo.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-slate-600">
              <li className="flex gap-2 border-t border-slate-100 pt-2"><X size={15} className="shrink-0 mt-0.5 text-slate-400"/>No se elige plantilla de pipeline</li>
              <li className="flex gap-2 border-t border-slate-100 pt-2"><X size={15} className="shrink-0 mt-0.5 text-slate-400"/>No pasa por <em>Estimar plan</em></li>
              <li className="flex gap-2 border-t border-slate-100 pt-2"><Check size={15} className="shrink-0 mt-0.5 text-green-700"/>Al crear, se va directo a <strong>Crear tareas</strong></li>
            </ul>
          </div>
        ) : (
        <div className="space-y-6">
          <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Tipo de Pipeline / Plantilla</label>
          <div className="grid gap-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
            {templates.map((template) => (
              <TypeOption
                key={template.id}
                icon={getIcon(template.icon)}
                title={template.name}
                description={template.description}
                selected={selectedTemplateId === template.id}
                onClick={() => onSelectTemplate(template.id)}
              />
            ))}
          </div>
        </div>
        )}
      </div>

      <div className="mt-12 flex justify-end">
        <button
          onClick={handleNext}
          disabled={!name.trim()}
          className="flex items-center gap-2 px-8 h-14 bg-primary text-white rounded-2xl font-bold text-lg shadow-lg shadow-primary/20 hover:opacity-90 transition-all group disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {abierto ? 'Crear proyecto' : 'Siguiente: Estimar plan'}
          <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
        </button>
      </div>
    </div>
  );
}

function TypeOption({ icon, title, description, selected, onClick }: any) {
  return (
    <div
      onClick={onClick}
      className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
        selected ? 'border-primary bg-primary/5' : 'border-slate-100 hover:border-slate-200'
      }`}
    >
      <div className="flex gap-4">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
          selected ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500'
        }`}>
          {icon}
        </div>
        <div>
          <p className="font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500 leading-tight">{description}</p>
        </div>
      </div>
    </div>
  );
}
