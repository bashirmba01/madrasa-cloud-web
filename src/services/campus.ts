/**
 * Multi-campus helpers (Lifetime multi-branch claim made real).
 * Records without a campusId belong to the main campus, so a
 * single-campus school behaves exactly as before.
 */
import type { Campus } from '../types';

export const MAIN_CAMPUS_ID = 'main';
export const ALL_CAMPUSES = 'all';

export function recordCampusId(rec: { campusId?: string } | null | undefined): string {
  const id = String(rec?.campusId || '').trim();
  return id || MAIN_CAMPUS_ID;
}

export function filterByCampus<T extends { campusId?: string }>(list: T[], selectedCampusId: string): T[] {
  if (!selectedCampusId || selectedCampusId === ALL_CAMPUSES) return list;
  return list.filter((r) => recordCampusId(r) === selectedCampusId);
}

export function campusNameFor(campuses: Campus[], campusId?: string): string {
  const id = recordCampusId({ campusId });
  return campuses.find((c) => c.id === id)?.name || (id === MAIN_CAMPUS_ID ? 'Main Campus' : id);
}

export function activeCampuses(campuses: Campus[]): Campus[] {
  return campuses.filter((c) => c.isActive !== false);
}

/** Show campus labels only when the school actually runs >1 campus. */
export function showCampusLabels(campuses: Campus[]): boolean {
  return activeCampuses(campuses).length > 1;
}

export function defaultCampuses(schoolName?: string): Campus[] {
  return [{ id: MAIN_CAMPUS_ID, name: schoolName?.trim() || 'Main Campus', isActive: true }];
}
