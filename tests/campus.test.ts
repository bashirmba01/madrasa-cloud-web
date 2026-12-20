import { describe, it, expect } from 'vitest';
import {
  MAIN_CAMPUS_ID,
  ALL_CAMPUSES,
  recordCampusId,
  filterByCampus,
  campusNameFor,
  showCampusLabels,
  defaultCampuses,
} from '../src/services/campus';
import { readFileSync } from 'node:fs';

const campuses = [
  { id: 'main', name: 'Main Campus', isActive: true },
  { id: 'sat', name: 'Satellite Town Campus', isActive: true },
  { id: 'old', name: 'Closed Campus', isActive: false },
];

describe('multi-campus', () => {
  it('records without campusId belong to main (single-campus behavior unchanged)', () => {
    expect(recordCampusId({})).toBe(MAIN_CAMPUS_ID);
    expect(recordCampusId({ campusId: 'sat' })).toBe('sat');
    expect(recordCampusId(null)).toBe(MAIN_CAMPUS_ID);
  });

  it('filters students/classes/faculty per campus; all = everything', () => {
    const students = [{ id: 1 }, { id: 2, campusId: 'sat' }, { id: 3, campusId: 'main' }];
    expect(filterByCampus(students, ALL_CAMPUSES)).toHaveLength(3);
    expect(filterByCampus(students, 'main').map((s) => s.id)).toEqual([1, 3]);
    expect(filterByCampus(students, 'sat').map((s) => s.id)).toEqual([2]);
  });

  it('campus labels show only with >1 active campus', () => {
    expect(showCampusLabels(campuses)).toBe(true);
    expect(showCampusLabels(defaultCampuses('MBA School'))).toBe(false);
    expect(campusNameFor(campuses, 'sat')).toBe('Satellite Town Campus');
    expect(campusNameFor(campuses, undefined)).toBe('Main Campus');
    expect(defaultCampuses('MBA School')[0]).toEqual({ id: 'main', name: 'MBA School', isActive: true });
  });

  it('App scopes Students/Attendance/Fees/Dashboard by campus and Topbar switches', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('filterByCampus(classes, selectedCampusId)');
    expect(app).toContain('filterByCampus(students, selectedCampusId)');
    expect(app).toContain('onSelectCampus={handleSelectCampus}');
    const topbar = readFileSync('src/components/layout/Topbar.tsx', 'utf8');
    expect(topbar).toContain('All Campuses');
    const fees = readFileSync('src/components/fees/FeesView.tsx', 'utf8');
    expect(fees).toContain('campusNameFor(dataService.getCampuses(), challanModalStudent.student.campusId)');
  });
});
