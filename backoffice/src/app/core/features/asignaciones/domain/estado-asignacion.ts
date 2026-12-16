import { AdoptionStatus } from '../models/asignacion.dto';
import { EstadoAsignacion } from '../models/asignacion.vm';

/** El backend dice `PENDIENTE` también para una que todavía no empezó, y esa no se puede adoptar: acá se separa. */
export function estadoDeAsignacion(informado: AdoptionStatus, desde: Date, ahora: Date): EstadoAsignacion {
  switch (informado) {
    case 'REVOCADA': return 'revocada';
    case 'VENCIDA': return 'vencida';
    case 'ADOPTADA': return 'adoptada';
    default: return desde.getTime() > ahora.getTime() ? 'programada' : 'pendiente';
  }
}
