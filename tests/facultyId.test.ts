import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('faculty ID card uses the actual teacher record', () => {
  const settings = readFileSync('src/components/settings/SettingsView.tsx', 'utf8');
  const teachers = readFileSync('src/components/teachers/TeachersView.tsx', 'utf8');

  it('preview has a faculty selector and renders the selected teacher', () => {
    expect(settings).toContain('selectedCardTeacher');
    expect(settings).toContain('Faculty Member:');
    expect(settings).not.toContain('const activeT = allT[0]');
  });

  it('photo comes from the record (initials fallback), never a stock person', () => {
    expect(settings).toContain('selectedCardTeacher?.photoPath');
    const photoBlock = settings.slice(settings.indexOf('Faculty Photo: actual record photo'), settings.indexOf('Faculty Photo: actual record photo') + 900);
    expect(photoBlock).not.toContain('👨‍🏫');
    expect(photoBlock).toContain('object-cover');
  });

  it('card back QR encodes the faculty employee number, not a student', () => {
    expect(settings).toContain('FACULTY:${emp}');
    expect(settings).toContain('teacherCardQrUrl');
  });

  it('blood group defaults blank in the teacher form (no prefilled B+)', () => {
    expect(teachers).toContain("bloodGroup: '',");
    expect(teachers).toContain('— Not specified —');
    expect(teachers).toContain('bloodGroup: teacher.bloodGroup ||');
    expect(teachers).toContain('bloodGroup: formData.bloodGroup || undefined');
  });

  it('certificate student select never carries a stale blood group/photo', () => {
    const certs = readFileSync('src/components/certificates/CertificatesAndDatesheetsView.tsx', 'utf8');
    expect(certs).toContain("bloodGroup: st.bloodGroup || '',");
    expect(certs).not.toContain('st.bloodGroup || prev.bloodGroup');
  });
});
