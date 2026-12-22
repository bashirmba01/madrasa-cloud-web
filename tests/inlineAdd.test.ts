import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(process.cwd(), 'src', p), 'utf8');

// بشیر hard rule 2026-12-22: every record-picking dropdown gets an inline
// "+ Add New …" so the user never leaves the form.
describe('inline +Add on record dropdowns', () => {
  const cases: Array<[string, string]> = [
    ['components/students/StudentsView.tsx', 'kind="class"'],
    ['components/fees/FeesView.tsx', 'kind="student"'],
    ['components/attendance/AttendanceView.tsx', 'kind="class"'],
    ['components/classes/ClassesView.tsx', 'kind="teacher"'],
    ['components/teachers/TeachersView.tsx', 'kind="class"'],
    ['components/accounts/AccountsView.tsx', 'kind="category"'],
    ['components/salaries/SalariesView.tsx', 'kind="teacher"'],
    ['components/exams/ExamsView.tsx', 'kind="class"'],
    ['components/hifz/HifzProgressView.tsx', 'kind="student"'],
    ['components/timetable/TimetableScheduleView.tsx', 'kind="teacher"'],
    ['components/transport/TransportManagementView.tsx', 'kind="route"'],
    ['components/communications/CommunicationsCenterView.tsx', 'kind="teacher"'],
    ['components/certificates/CertificatesAndDatesheetsView.tsx', 'kind="exam"'],
    ['components/store/StorePosView.tsx', 'kind="student"'],
    ['components/advanced/AdvancedCenterView.tsx', 'kind="exam"'],
  ];
  for (const [file, needle] of cases) {
    it(`${file} has InlineAdd ${needle}`, () => {
      const src = read(file);
      expect(src).toContain("from '../common/InlineAdd'");
      expect(src).toContain(needle);
    });
  }

  it('InlineAdd saves via dataService and broadcasts refresh', () => {
    const src = read('components/common/InlineAdd.tsx');
    expect(src).toContain('madrasa_data_updated');
    expect(src).toContain('dataService.addClass');
    expect(src).toContain('dataService.addStudent');
    expect(src).toContain('dataService.addTeacher');
    expect(src).toContain('Save &amp; Select');
  });

  it('tab bars scroll instead of stacking (upar-neechay fix)', () => {
    expect(read('components/fees/FeesView.tsx')).toContain('tab-scroll');
    expect(read('components/attendance/AttendanceView.tsx')).toContain('tab-scroll');
    expect(read('index.css')).toContain('.tab-scroll');
  });
});
