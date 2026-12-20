import { TransportEnrollment, TransportRoute } from '../../types';

/**
 * Pure transport math/validation (Group C sweep).
 *
 * Defects this module exists to prevent:
 * - Route IDs were `TR-${routes.length + 1}` — after a deletion the next ID
 *   collided with a live route and saveTransportRoute (upsert by ID)
 *   silently overwrote it.
 * - `Number(fee) || 2000` / `Number(capacity) || 20` turned blank/0 into
 *   invented money/seats, and negative values were stored as-is.
 * - Enrollments had no capacity, duplicate-student, or existence checks, so
 *   a student could be enrolled twice (KPI revenue counted both, fee
 *   billing used only the first) and a route could exceed 100% occupancy.
 */

export interface RouteFormInput {
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  monthlyFee: string | number;
  capacity: string | number;
  stopsText?: string;
  isActive?: boolean;
}

export interface RouteValidation {
  ok: boolean;
  errors: string[];
  value?: {
    routeName: string;
    vehicleNo: string;
    driverName: string;
    driverPhone: string;
    monthlyFee: number;
    capacity: number;
    stops: string[];
    isActive: boolean;
  };
}

/** Next collision-free route ID: max numeric suffix + 1 (never length+1). */
export function nextRouteId(routes: Pick<TransportRoute, 'id'>[]): string {
  let max = 0;
  for (const r of routes || []) {
    const m = /^TR-(\d+)$/i.exec(String(r?.id || '').trim());
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `TR-${String(max + 1).padStart(2, '0')}`;
}

/** Parse comma/newline separated stops; blanks dropped, duplicates removed. */
export function parseStops(text: string | undefined | null): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of String(text).split(/[,\n]/)) {
    const s = raw.trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

export function validateRouteForm(input: RouteFormInput): RouteValidation {
  const errors: string[] = [];
  const routeName = String(input.routeName || '').trim();
  const vehicleNo = String(input.vehicleNo || '').trim();
  const driverName = String(input.driverName || '').trim();
  const driverPhone = String(input.driverPhone || '').trim();

  if (!routeName) errors.push('Route name is required.');
  if (!vehicleNo) errors.push('Vehicle number is required.');
  if (!driverName) errors.push('Driver name is required.');
  if (!driverPhone) {
    errors.push('Driver phone is required (printed on the driver sheet).');
  } else if (driverPhone.replace(/[^0-9]/g, '').length < 7) {
    errors.push('Driver phone looks too short.');
  }

  const feeRaw = String(input.monthlyFee ?? '').trim();
  const monthlyFee = feeRaw === '' ? NaN : Number(feeRaw);
  if (!Number.isFinite(monthlyFee)) errors.push('Monthly fee must be a number.');
  else if (monthlyFee < 0) errors.push('Monthly fee cannot be negative.');

  const capRaw = String(input.capacity ?? '').trim();
  const capacity = capRaw === '' ? NaN : Number(capRaw);
  if (!Number.isFinite(capacity)) errors.push('Seat capacity must be a number.');
  else if (!Number.isInteger(capacity) || capacity < 1) {
    errors.push('Seat capacity must be a whole number of at least 1.');
  }

  const stops = parseStops(input.stopsText);
  if (stops.length === 0) errors.push('Add at least one stop (comma separated).');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: {
      routeName,
      vehicleNo,
      driverName,
      driverPhone,
      monthlyFee: Math.round(monthlyFee * 100) / 100,
      capacity,
      stops,
      isActive: input.isActive !== false,
    },
  };
}

export interface EnrollmentFormInput {
  studentId: number;
  routeId: string;
  stopName: string;
  monthlyFee: string | number;
  startDate: string;
  /** When editing an existing enrollment, exclude it from duplicate/capacity checks. */
  editingEnrollmentId?: string;
}

export interface EnrollmentValidation {
  ok: boolean;
  errors: string[];
  value?: { studentId: number; routeId: string; stopName: string; monthlyFee: number; startDate: string };
}

export function activeEnrollmentsForRoute(
  enrollments: TransportEnrollment[],
  routeId: string,
  excludeId?: string
): TransportEnrollment[] {
  return (enrollments || []).filter(
    (e) => e && e.routeId === routeId && e.isActive && e.id !== excludeId
  );
}

export function routeOccupancy(
  route: Pick<TransportRoute, 'id' | 'capacity'>,
  enrollments: TransportEnrollment[]
): { enrolled: number; capacity: number; seatsFree: number; pct: number; overCapacity: boolean } {
  const enrolled = activeEnrollmentsForRoute(enrollments, route.id).length;
  const capacity = Number(route.capacity) || 0;
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
  return {
    enrolled,
    capacity,
    seatsFree: Math.max(0, capacity - enrolled),
    pct,
    overCapacity: capacity > 0 && enrolled > capacity,
  };
}

/**
 * Validate an enrollment against live data. Fee rule: a blank fee means
 * "use the route fee"; an explicit 0 is a real waiver and must stay 0
 * (the old `Number(fee) || routeFee` silently charged waived students).
 */
export function validateEnrollment(
  input: EnrollmentFormInput,
  ctx: {
    routes: TransportRoute[];
    enrollments: TransportEnrollment[];
    studentExists: (studentId: number) => boolean;
  }
): EnrollmentValidation {
  const errors: string[] = [];

  const studentId = Number(input.studentId);
  if (!Number.isFinite(studentId) || studentId <= 0) {
    errors.push('Select a student.');
  } else if (!ctx.studentExists(studentId)) {
    errors.push('Selected student no longer exists.');
  }

  const route = (ctx.routes || []).find((r) => r.id === input.routeId);
  if (!route) errors.push('Select a route.');
  else if (!route.isActive) errors.push('This route is inactive. Reactivate it before enrolling.');

  const stopName = String(input.stopName || '').trim();
  if (!stopName) errors.push('Select or enter the pickup stop.');

  const feeRaw = String(input.monthlyFee ?? '').trim();
  let monthlyFee: number | undefined;
  if (feeRaw === '') {
    monthlyFee = route ? Number(route.monthlyFee) || 0 : undefined;
  } else {
    const n = Number(feeRaw);
    if (!Number.isFinite(n)) errors.push('Monthly fee must be a number.');
    else if (n < 0) errors.push('Monthly fee cannot be negative.');
    else monthlyFee = Math.round(n * 100) / 100;
  }

  if (!String(input.startDate || '').trim()) errors.push('Start date is required.');

  if (route && Number.isFinite(studentId) && studentId > 0) {
    const duplicate = (ctx.enrollments || []).some(
      (e) => e.isActive && e.studentId === studentId && e.id !== input.editingEnrollmentId
    );
    if (duplicate) {
      errors.push('This student already has an active transport enrollment. Remove it before enrolling again.');
    }
    const occ = routeOccupancy(route, (ctx.enrollments || []).filter((e) => e.id !== input.editingEnrollmentId));
    if (occ.capacity > 0 && occ.enrolled >= occ.capacity) {
      errors.push(`Route is full (${occ.enrolled}/${occ.capacity} seats). Increase capacity or pick another route.`);
    }
  }

  if (errors.length > 0 || monthlyFee === undefined || !route) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: { studentId, routeId: route.id, stopName, monthlyFee, startDate: String(input.startDate) },
  };
}

export interface FleetSummary {
  activeRoutes: number;
  totalRoutes: number;
  totalCapacity: number; // active routes only
  enrolledStudents: number; // active enrollments on active routes
  orphanEnrollments: number; // active enrollments pointing at a deleted route
  monthlyRevenue: number; // active enrollments on active routes (matches fee billing)
}

export function fleetSummary(
  routes: TransportRoute[],
  enrollments: TransportEnrollment[]
): FleetSummary {
  const activeRouteIds = new Set((routes || []).filter((r) => r.isActive).map((r) => r.id));
  const allRouteIds = new Set((routes || []).map((r) => r.id));
  const totalCapacity = (routes || [])
    .filter((r) => r.isActive)
    .reduce((s, r) => s + (Number(r.capacity) || 0), 0);

  let enrolledStudents = 0;
  let orphanEnrollments = 0;
  let monthlyRevenue = 0;
  for (const e of enrollments || []) {
    if (!e || !e.isActive) continue;
    if (!allRouteIds.has(e.routeId)) {
      orphanEnrollments += 1;
      continue;
    }
    if (activeRouteIds.has(e.routeId)) {
      enrolledStudents += 1;
      monthlyRevenue += Number(e.monthlyFee) || 0;
    }
  }
  return {
    activeRoutes: activeRouteIds.size,
    totalRoutes: (routes || []).length,
    totalCapacity,
    enrolledStudents,
    orphanEnrollments,
    monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
  };
}
