/** Pure backup-file validation (restore feedback + tests). */
export function validateBackupData(
  backupData: any,
  knownKeys: Iterable<string>
): { ok: boolean; error?: string; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  if (!backupData || typeof backupData !== 'object' || Array.isArray(backupData)) {
    return { ok: false, error: 'Backup file is not a valid school backup (expected a JSON object).', counts };
  }
  let recognized = 0;
  for (const key of knownKeys) {
    const v = backupData[key];
    if (v === undefined) continue;
    recognized++;
    if (Array.isArray(v)) counts[key] = v.length;
    else if (v && typeof v === 'object') counts[key] = 1;
  }
  if (recognized === 0) {
    return { ok: false, error: 'No recognizable school data found in this file.', counts };
  }
  if (backupData.students !== undefined && !Array.isArray(backupData.students)) {
    return { ok: false, error: 'Backup file is corrupted (students section is not a list).', counts };
  }
  return { ok: true, counts };
}

export function backupSummaryText(counts: Record<string, number>): string {
  return `Backup restored: ${counts.students || 0} students, ${counts.teachers || 0} teachers, ${counts.fees || 0} fee records, ${counts.attendance || 0} attendance records, ${counts.transactions || 0} ledger entries.`;
}
