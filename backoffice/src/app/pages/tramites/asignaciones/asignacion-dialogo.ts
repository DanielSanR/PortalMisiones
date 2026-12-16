import { map, of } from 'rxjs';
import { FieldConfig } from '@core/models/field.interface';
import { NO_DISPONIBLE } from '@core/constants/textos.constants';
import { hoy } from '@core/utils/fecha.utils';
import { AsignacionOpcion, AsignacionVM, AsignacionesFacade, SinPermisoDeOrganismosError } from '@features/asignaciones';
import { FormDialogData } from '@shared/components/form-dialog';
import { cambiosDeVigencia, camposDeVigencia, rangoDeVigencia, vigenciaInicial } from '@shared/utils/vigencia-campos';
import { errorDeGuardarAsignacion } from './asignacion-save-error';
import { MOTIVO_SIN_ORGANISMOS } from './asignacion-textos';

/** Select obligatorio de un catálogo ya leído; si vino vacío, lo dice en el hint y en la lista. */
function campoDeCatalogo(name: string, label: string, elegi: string, opciones: AsignacionOpcion[], vacio: string): FieldConfig {
  return {
    name,
    label,
    type: 'select',
    placeholder: elegi,
    ...(opciones.length ? {} : { hint: vacio }),
    options: opciones.map((o) => ({ id: o.id, name: o.nombre })),
    optionsLoaded: true,
    emptyOptionsMessage: vacio,
    validations: { required: true, mensajes: { required: elegi } },
  };
}

/** Diálogo "Asignar plantilla": plantilla y organismo activos, y el período en el que se puede adoptar. */
function dialogoDeAlta(facade: AsignacionesFacade): FormDialogData<AsignacionVM> {
  return {
    titulo: 'Asignar plantilla',
    subtitulo: 'El organismo la va a poder adoptar y ofrecer como trámite durante el período que elijas.',
    textoGuardar: 'Asignar',
    textoGuardando: 'Asignando…',
    textoCargando: 'Cargando plantillas y organismos…',
    tituloDeError: 'No se pudo asignar',
    mensajeDescartar: 'Hay datos sin guardar. Si cerrás ahora no se asigna la plantilla.',
    formId: 'asignacion-dialog-form',
    cargar: () => facade.getOpciones().pipe(
      map(({ plantillas, organismos }) => ({
        fields: [
          campoDeCatalogo('plantillaId', 'Plantilla provincial', 'Elegí una plantilla', plantillas, 'No hay plantillas activas para asignar.'),
          campoDeCatalogo('organismoId', 'Organismo', 'Elegí un organismo', organismos, 'No hay organismos activos disponibles.'),
          ...camposDeVigencia(),
        ],
        initialData: { vigenteDesde: hoy() },
      })),
    ),
    errorDeCarga: (err) => (err instanceof SinPermisoDeOrganismosError
      ? { titulo: 'Todavía no podés asignar', texto: MOTIVO_SIN_ORGANISMOS, reintentable: false }
      : {
        titulo: 'No pudimos cargar el formulario',
        texto: 'Faltan las plantillas o los organismos. Revisá tu conexión e intentá de nuevo.',
        reintentable: true,
      }),
    guardar: (valor) => facade.asignar({
      plantillaId: String(valor['plantillaId'] ?? ''),
      organismoId: String(valor['organismoId'] ?? ''),
      ...rangoDeVigencia(valor),
    }),
    errorDeGuardado: errorDeGuardarAsignacion,
  };
}

/** Diálogo "Cambiar vigencia". Plantilla y organismo son de solo lectura: para otros se hace otra asignación. */
function dialogoDeVigencia(facade: AsignacionesFacade, asignacion: AsignacionVM): FormDialogData<AsignacionVM> {
  const adoptada = asignacion.estado === 'adoptada' || !!asignacion.tramiteId;
  return {
    titulo: 'Cambiar vigencia',
    subtitulo: adoptada
      ? 'Las fechas del trámite que ya adoptó el organismo no cambian: se editan en el detalle de ese trámite.'
      : 'Es el período en el que el organismo la puede adoptar. El trámite que cree va a heredar estas fechas.',
    textoGuardar: 'Guardar cambios',
    requiereCambios: true,
    formId: 'asignacion-dialog-form',
    cargar: () => of({
      fields: [
        { name: 'plantilla', label: 'Plantilla provincial', type: 'text', readonly: true, hint: 'No se puede cambiar: para otra plantilla, hacé otra asignación.' },
        { name: 'organismo', label: 'Organismo', type: 'text', readonly: true, hint: 'No se puede cambiar: para otro organismo, hacé otra asignación.' },
        ...camposDeVigencia(),
      ],
      initialData: {
        plantilla: asignacion.plantillaTitulo ?? NO_DISPONIBLE,
        organismo: asignacion.organismoNombre ?? NO_DISPONIBLE,
        ...vigenciaInicial(asignacion),
      },
    }),
    guardar: (valor, form) => facade.cambiarVigencia(asignacion.id, cambiosDeVigencia(valor, form)),
    errorDeGuardado: errorDeGuardarAsignacion,
  };
}

/** Configuración del diálogo de asignación (`FormDialogComponent`). `asignacion` null = alta. */
export function dialogoDeAsignacion(facade: AsignacionesFacade, asignacion: AsignacionVM | null): FormDialogData<AsignacionVM> {
  return asignacion ? dialogoDeVigencia(facade, asignacion) : dialogoDeAlta(facade);
}
