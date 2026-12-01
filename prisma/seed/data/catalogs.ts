export interface SeedUnit {
  code: string;
  name: string;
  allowsDecimals: boolean;
}

export interface SeedPaymentMethod {
  code: string;
  name: string;
}

export const units: SeedUnit[] = [
  { code: 'PZA', name: 'Pieza', allowsDecimals: false },
  { code: 'CAJA', name: 'Caja', allowsDecimals: false },
  { code: 'PAQ', name: 'Paquete', allowsDecimals: false },
  { code: 'KG', name: 'Kilogramo', allowsDecimals: true },
  { code: 'LB', name: 'Libra', allowsDecimals: true },
  { code: 'LT', name: 'Litro', allowsDecimals: true },
  { code: 'GAL', name: 'Galón', allowsDecimals: true },
  { code: 'M', name: 'Metro', allowsDecimals: true },
];

export const paymentMethods: SeedPaymentMethod[] = [
  { code: 'CASH', name: 'Efectivo' },
  { code: 'CARD', name: 'Tarjeta de Crédito/Débito' },
];
