/*
 * Filename: fy.util.ts
 * Project: Invoice Application
 * Author: Mahipal Singh
 * Website: https://www.mahipal.tech/
 * Purpose: Frontend utilities for Indian states, Apr-Mar financial years, quarters, and CSV downloads.
 */

export const INDIAN_STATES: Array<{ code: string; name: string }> = [
  { code: '01', name: '01 - Jammu & Kashmir' },
  { code: '02', name: '02 - Himachal Pradesh' },
  { code: '03', name: '03 - Punjab' },
  { code: '04', name: '04 - Chandigarh' },
  { code: '05', name: '05 - Uttarakhand' },
  { code: '06', name: '06 - Haryana' },
  { code: '07', name: '07 - Delhi' },
  { code: '08', name: '08 - Rajasthan' },
  { code: '09', name: '09 - Uttar Pradesh' },
  { code: '10', name: '10 - Bihar' },
  { code: '11', name: '11 - Sikkim' },
  { code: '12', name: '12 - Arunachal Pradesh' },
  { code: '13', name: '13 - Nagaland' },
  { code: '14', name: '14 - Manipur' },
  { code: '15', name: '15 - Mizoram' },
  { code: '16', name: '16 - Tripura' },
  { code: '17', name: '17 - Meghalaya' },
  { code: '18', name: '18 - Assam' },
  { code: '19', name: '19 - West Bengal' },
  { code: '20', name: '20 - Jharkhand' },
  { code: '21', name: '21 - Odisha' },
  { code: '22', name: '22 - Chhattisgarh' },
  { code: '23', name: '23 - Madhya Pradesh' },
  { code: '24', name: '24 - Gujarat' },
  { code: '26', name: '26 - Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: '27 - Maharashtra' },
  { code: '29', name: '29 - Karnataka' },
  { code: '30', name: '30 - Goa' },
  { code: '31', name: '31 - Lakshadweep' },
  { code: '32', name: '32 - Kerala' },
  { code: '33', name: '33 - Tamil Nadu' },
  { code: '34', name: '34 - Puducherry' },
  { code: '35', name: '35 - Andaman & Nicobar Islands' },
  { code: '36', name: '36 - Telangana' },
  { code: '37', name: '37 - Andhra Pradesh' },
  { code: '38', name: '38 - Ladakh' },
];

export function getCurrentFinancialYear(d = new Date()): string {
  const m = d.getMonth() + 1;
  const y = d.getFullYear();
  if (m >= 4) {
    return `${y}-${String(y + 1).slice(-2)}`;
  }
  return `${y - 1}-${String(y).slice(-2)}`;
}

export function getFinancialYearOptions(count = 4): string[] {
  const currentStart = parseInt(getCurrentFinancialYear().split('-')[0], 10);
  const options: string[] = [];
  for (let i = 0; i < count; i++) {
    const start = currentStart - i;
    options.push(`${start}-${String(start + 1).slice(-2)}`);
  }
  return options;
}

export function getCurrentQuarter(d = new Date()): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const m = d.getMonth() + 1;
  if (m >= 4 && m <= 6) return 'Q1';
  if (m >= 7 && m <= 9) return 'Q2';
  if (m >= 10 && m <= 12) return 'Q3';
  return 'Q4';
}

export const MONTHS_LIST = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export const QUARTERS_LIST = [
  { value: 'Q1', label: 'Q1 (Apr - Jun)' },
  { value: 'Q2', label: 'Q2 (Jul - Sep)' },
  { value: 'Q3', label: 'Q3 (Oct - Dec)' },
  { value: 'Q4', label: 'Q4 (Jan - Mar)' },
];

export function stateNameByCode(code: string): string {
  const match = INDIAN_STATES.find((s) => s.code === code);
  return match ? match.name : code;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
