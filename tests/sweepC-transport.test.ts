import { describe, it, expect } from 'vitest';
import {
  nextRouteId,
  parseStops,
  validateRouteForm,
  validateEnrollment,
  routeOccupancy,
  fleetSummary,
} from '../src/components/transport/transportLogic';
import { TransportEnrollment, TransportRoute } from '../src/types';

const route = (over: Partial<TransportRoute> = {}): TransportRoute => ({
  id: 'TR-01',
  routeName: 'Route A',
  vehicleNo: 'BUS-1',
  driverName: 'Driver',
  driverPhone: '0300-1234567',
  monthlyFee: 2000,
  capacity: 20,
  stops: ['Main Stop'],
  isActive: true,
  ...over,
});

const enrollment = (over: Partial<TransportEnrollment> = {}): TransportEnrollment => ({
  id: 'enr-1',
  studentId: 1,
  routeId: 'TR-01',
  stopName: 'Main Stop',
  monthlyFee: 2000,
  startDate: '2026-12-01',
  isActive: true,
  ...over,
});

describe('nextRouteId', () => {
  it('does not collide after a deletion (old length+1 bug)', () => {
    const routes = [route({ id: 'TR-01' }), route({ id: 'TR-03' })];
    expect(nextRouteId(routes)).toBe('TR-04');
  });
  it('starts at TR-01 for an empty fleet', () => {
    expect(nextRouteId([])).toBe('TR-01');
  });
});

describe('parseStops', () => {
  it('splits, trims and dedupes', () => {
    expect(parseStops('Main Stop, Campus Gate\nmain stop,, ')).toEqual(['Main Stop', 'Campus Gate']);
  });
});

describe('validateRouteForm', () => {
  const base = {
    routeName: 'Route A',
    vehicleNo: 'BUS-1',
    driverName: 'Driver',
    driverPhone: '0300-1234567',
    monthlyFee: '2000',
    capacity: '20',
    stopsText: 'Main Stop, Campus Gate',
  };
  it('accepts a valid route and parses stops', () => {
    const r = validateRouteForm(base);
    expect(r.ok).toBe(true);
    expect(r.value?.stops).toEqual(['Main Stop', 'Campus Gate']);
    expect(r.value?.monthlyFee).toBe(2000);
  });
  it('rejects blank fee instead of inventing 2000', () => {
    expect(validateRouteForm({ ...base, monthlyFee: '' }).ok).toBe(false);
  });
  it('allows an explicit 0 fee (free route)', () => {
    const r = validateRouteForm({ ...base, monthlyFee: '0' });
    expect(r.ok).toBe(true);
    expect(r.value?.monthlyFee).toBe(0);
  });
  it('rejects negative fee and zero capacity', () => {
    expect(validateRouteForm({ ...base, monthlyFee: '-5' }).ok).toBe(false);
    expect(validateRouteForm({ ...base, capacity: '0' }).ok).toBe(false);
  });
  it('requires a real driver phone (no 0300-1234567 placeholder)', () => {
    expect(validateRouteForm({ ...base, driverPhone: '' }).ok).toBe(false);
  });
});

describe('validateEnrollment', () => {
  const ctx = {
    routes: [route()],
    enrollments: [] as TransportEnrollment[],
    studentExists: (id: number) => id === 1 || id === 2,
  };
  const base = { studentId: 1, routeId: 'TR-01', stopName: 'Main Stop', monthlyFee: '', startDate: '2026-12-01' };

  it('blank fee falls back to the route fee', () => {
    const r = validateEnrollment(base, ctx);
    expect(r.ok).toBe(true);
    expect(r.value?.monthlyFee).toBe(2000);
  });
  it('explicit 0 fee stays 0 (waiver is not silently charged)', () => {
    const r = validateEnrollment({ ...base, monthlyFee: '0' }, ctx);
    expect(r.ok).toBe(true);
    expect(r.value?.monthlyFee).toBe(0);
  });
  it('blocks a duplicate active enrollment for the same student', () => {
    const r = validateEnrollment(base, { ...ctx, enrollments: [enrollment()] });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/already has an active/);
  });
  it('blocks enrollment when the route is full (20/20)', () => {
    const full = Array.from({ length: 20 }, (_, i) => enrollment({ id: `e${i}`, studentId: 100 + i }));
    const r = validateEnrollment({ ...base, studentId: 2 }, { ...ctx, enrollments: full });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/full/);
  });
  it('blocks unknown students and routes instead of phantom defaults', () => {
    expect(validateEnrollment({ ...base, studentId: 99 }, ctx).ok).toBe(false);
    expect(validateEnrollment({ ...base, routeId: 'TR-99' }, ctx).ok).toBe(false);
  });
  it('rejects negative fee', () => {
    expect(validateEnrollment({ ...base, monthlyFee: '-100' }, ctx).ok).toBe(false);
  });
});

describe('routeOccupancy + fleetSummary', () => {
  it('counts active enrollments only and flags over-capacity', () => {
    const occ = routeOccupancy(route({ capacity: 2 }), [
      enrollment({ id: 'a', studentId: 1 }),
      enrollment({ id: 'b', studentId: 2 }),
      enrollment({ id: 'c', studentId: 3 }),
      enrollment({ id: 'd', studentId: 4, isActive: false }),
    ]);
    expect(occ.enrolled).toBe(3);
    expect(occ.seatsFree).toBe(0);
    expect(occ.overCapacity).toBe(true);
  });

  it('revenue counts active routes only; orphans reported separately', () => {
    const s = fleetSummary(
      [route(), route({ id: 'TR-02', isActive: false, capacity: 10 })],
      [
        enrollment({ id: 'a', studentId: 1, monthlyFee: 2000 }),
        enrollment({ id: 'b', studentId: 2, routeId: 'TR-02', monthlyFee: 1500 }),
        enrollment({ id: 'c', studentId: 3, routeId: 'TR-DELETED', monthlyFee: 999 }),
      ]
    );
    expect(s.activeRoutes).toBe(1);
    expect(s.totalCapacity).toBe(20);
    expect(s.enrolledStudents).toBe(1);
    expect(s.monthlyRevenue).toBe(2000);
    expect(s.orphanEnrollments).toBe(1);
  });
});
