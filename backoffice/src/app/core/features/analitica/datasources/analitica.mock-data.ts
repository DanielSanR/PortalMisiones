import { FrequentSearchMetricDTO, SatisfactionMetricDTO, TopProcedureMetricDTO } from '../models/analitica.dto';

const A = { organismId: 'org-ejemplo-1', organismName: 'Organismo de ejemplo A' };
const B = { organismId: 'org-ejemplo-2', organismName: 'Organismo de ejemplo B' };
const C = { organismId: 'org-ejemplo-3', organismName: 'Organismo de ejemplo C' };
const D = { organismId: 'org-ejemplo-4', organismName: 'Organismo de ejemplo D' };

/** Números inventados, con la forma y el orden del contrato. */
export const MOCK_TRAMITES_CONSULTADOS: TopProcedureMetricDTO[] = [
  { procedureId: 'tr-1', title: 'Renovar la licencia de conducir', ...A, views: 8420 },
  { procedureId: 'tr-2', title: 'Obtener el certificado de antecedentes', ...B, views: 6210 },
  { procedureId: 'tr-3', title: 'Solicitar una beca provincial', ...C, views: 5100 },
  { procedureId: 'tr-4', title: 'Inscribirse en la escuela', ...C, views: 3980 },
  { procedureId: 'tr-5', title: 'Pedir un turno médico', ...D, views: 2870 },
];

export const MOCK_BUSQUEDAS: FrequentSearchMetricDTO[] = [
  { searchTerm: 'licencia', searches: 2140 },
  { searchTerm: 'turno hospital', searches: 1632 },
  { searchTerm: 'becas', searches: 1208 },
  { searchTerm: 'antecedentes', searches: 977 },
  { searchTerm: 'boleto estudiantil', searches: 398 },
];

export const MOCK_SATISFACCION: SatisfactionMetricDTO[] = [
  { procedureId: 'tr-1', title: 'Renovar la licencia de conducir', ...A, totalResponses: 120, usefulResponses: 96, notUsefulResponses: 24, satisfactionRate: 80 },
  { procedureId: 'tr-5', title: 'Pedir un turno médico', ...D, totalResponses: 87, usefulResponses: 32, notUsefulResponses: 55, satisfactionRate: (32 * 100) / 87 },
  { procedureId: 'tr-3', title: 'Solicitar una beca provincial', ...C, totalResponses: 44, usefulResponses: 33, notUsefulResponses: 11, satisfactionRate: 75 },
];
