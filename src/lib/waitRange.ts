/**
 * Radio para marcar «Estoy aquí». En la demo es 1 km (el público no está en la parada); en el
 * piloto, 50 m. El servidor lo vuelve a validar con operators.wait_range_m (migración 0023).
 */
export const WAIT_RANGE_M = process.env.NEXT_PUBLIC_DEMO === '1' ? 1000 : 50;
export const WAIT_RANGE_LABEL = WAIT_RANGE_M % 1000 === 0 ? `${WAIT_RANGE_M / 1000} km` : `${WAIT_RANGE_M} m`;

/**
 * Si «Estoy aquí» pide el GPS. Para el evento (pedido de Ray, 2026-12-03) la demo no lo pide: marca
 * la parada elegida con sus propias coordenadas, así cualquiera elige cualquier parada. Para volver
 * a validar la ubicación en la demo, cambiar esto a `true`. Fuera de la demo siempre se valida.
 */
export const CHECK_GPS = process.env.NEXT_PUBLIC_DEMO !== '1';
