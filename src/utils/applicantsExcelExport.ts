import type { SubmittedApplicationRecord } from '../types/application.ts';
import { formatThaiDateTime } from './applicationHelpers.ts';

function cleanTitlePrefix(title: string): string {
  const cleaned = title.replace(/\s*\([^)]*\)/g, '').trim();
  return cleaned;
}

function formatApplicantFullName(app: SubmittedApplicationRecord): string {
  const prefix = cleanTitlePrefix(app.personalInfo.title || '');
  const fullName = (app.personalInfo.fullNameTh || '').trim();
  if (!prefix) return fullName || '-';
  if (!fullName) return prefix;
  // Standard Thai formatting: นาย/นาง/นางสาว + ชื่อ-นามสกุล
  return `${prefix}${fullName}`;
}

function formatThaiDob(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate || '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const yearNum = Number(parts[0]);
  const month = parts[1];
  const day = parts[2];
  if (!Number.isFinite(yearNum)) return isoDate;
  const beYear = yearNum < 2400 ? yearNum + 543 : yearNum;
  return `${day}/${month}/${beYear}`;
}

function getStatusColors(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'อยู่ระหว่างตรวจสอบเอกสาร':
      return { bg: 'FEF3C7', fg: '92400E' };
    case 'ผ่านการคัดกรองเบื้องต้น':
      return { bg: 'E0F2FE', fg: '075985' };
    case 'นัดหมายทำสัญญาจ้าง':
    case 'นัดหมายเซ็นต์สัญญา':
    case 'นัดหมายสัมภาษณ์':
      return { bg: 'EDE9FE', fg: '5B21B6' };
    default:
      return { bg: 'CCFBF1', fg: '115E59' };
  }
}

export async function exportApplicantsListToExcel(
  applications: SubmittedApplicationRecord[]
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'โรงงานน้ำตาลมิตรภูเวียง';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('รายชื่อผู้สมัคร (2570)', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const columns: Array<{
    key: string;
    header: string;
    minWidth: number;
    maxWidth: number;
    align: 'center' | 'left';
    isText?: boolean;
  }> = [
    { key: 'no', header: 'ลำดับ', minWidth: 8, maxWidth: 10, align: 'center' },
    { key: 'fullName', header: 'ชื่อ - นามสกุล', minWidth: 26, maxWidth: 36, align: 'left' },
    { key: 'nickname', header: 'ชื่อเล่น', minWidth: 12, maxWidth: 18, align: 'center' },
    { key: 'dob', header: 'วัน/เดือน/ปีเกิด', minWidth: 16, maxWidth: 18, align: 'center', isText: true },
    { key: 'age', header: 'อายุ (ปี)', minWidth: 10, maxWidth: 12, align: 'center' },
    { key: 'nationality', header: 'สัญชาติ', minWidth: 12, maxWidth: 16, align: 'center' },
    { key: 'mobile', header: 'เบอร์มือถือ', minWidth: 15, maxWidth: 18, align: 'center', isText: true },
    { key: 'lineId', header: 'ไลน์ ID', minWidth: 16, maxWidth: 24, align: 'left', isText: true },
    {
      key: 'idCard',
      header: 'เลขที่บัตรประชาชน / Passport',
      minWidth: 22,
      maxWidth: 26,
      align: 'center',
      isText: true,
    },
    { key: 'workplace', header: 'สถานที่ทำงานปัจจุบัน', minWidth: 24, maxWidth: 38, align: 'left' },
    { key: 'permanentAddress', header: 'ที่อยู่ตามทะเบียนบ้าน', minWidth: 30, maxWidth: 46, align: 'left' },
    { key: 'presentAddress', header: 'ที่อยู่ปัจจุบัน', minWidth: 30, maxWidth: 46, align: 'left' },
    { key: 'applicationId', header: 'เลขที่ใบสมัครอ้างอิง', minWidth: 24, maxWidth: 28, align: 'center', isText: true },
    { key: 'submittedAt', header: 'วันที่ยื่นสมัคร', minWidth: 20, maxWidth: 24, align: 'center', isText: true },
    { key: 'status', header: 'สถานะใบสมัคร', minWidth: 24, maxWidth: 28, align: 'center' },
    { key: 'hrNote', header: 'หมายเหตุ HR', minWidth: 22, maxWidth: 38, align: 'left' },
  ];

  const lastColLetter = sheet.getColumn(columns.length).letter;

  // Row 1: Title Banner
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'รายชื่อผู้สมัครงานตำแหน่งพยาบาลวิชาชีพ โรงงานน้ำตาลมิตรภูเวียง ประจำปี 2570';
  titleCell.font = { name: 'Sarabun', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 34;

  // Row 2: Subtitle / Count & Timestamp
  sheet.mergeCells(`A2:${lastColLetter}2`);
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = `จำนวนผู้สมัครทั้งหมด ${applications.length} ราย  ·  ส่งออกข้อมูลเมื่อ ${formatThaiDateTime(new Date().toISOString())}`;
  subtitleCell.font = { name: 'Sarabun', size: 11, bold: true, color: { argb: 'FF115E59' } };
  subtitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFBF1' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 24;

  // Row 3: Spacer
  sheet.getRow(3).height = 8;

  // Row 4: Column Headers
  const headerRow = sheet.getRow(4);
  headerRow.height = 32;
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: 'Sarabun', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0D9488' } },
      bottom: { style: 'medium', color: { argb: 'FF0F766E' } },
      left: { style: 'thin', color: { argb: 'FF14B8A6' } },
      right: { style: 'thin', color: { argb: 'FF14B8A6' } },
    };
  });

  // Track max text lengths for crisp column width fitting
  const maxCharWidth = columns.map((c) => c.header.length + 4);

  // Data Rows (starting at row 5)
  applications.forEach((app, index) => {
    const rowNumber = 5 + index;
    const row = sheet.getRow(rowNumber);
    const p = app.personalInfo;

    const ageNum = Number(p.age);
    const values: Array<string | number> = [
      index + 1,
      formatApplicantFullName(app),
      (p.nicknameTh || '').trim() || '-',
      formatThaiDob(p.dateOfBirth || ''),
      Number.isFinite(ageNum) && p.age.trim() !== '' ? ageNum : p.age || '-',
      (p.nationality || '').trim() || '-',
      (p.mobileNumber || '').trim() || '-',
      (p.lineId || '').trim() || '-',
      (p.idCardOrPassport || '').trim() || '-',
      (p.currentWorkplace || '').trim() || '-',
      (p.permanentAddress || '').trim() || '-',
      (p.presentAddress || '').trim() || '-',
      app.applicationId || '-',
      formatThaiDateTime(app.submittedAt),
      app.status || 'ได้รับใบสมัครแล้ว',
      (app.hrNote || '').trim() || '-',
    ];

    const isEven = index % 2 === 1;
    const rowBg = isEven ? 'FFF0FDFA' : 'FFFFFFFF';
    let maxLinesInRow = 1;

    values.forEach((val, colIdx) => {
      const col = columns[colIdx];
      const cell = row.getCell(colIdx + 1);
      cell.value = val;

      if (col.isText) {
        cell.numFmt = '@';
      }

      const strVal = String(val);
      const longestLine = Math.max(...strVal.split(/\r?\n/).map((line) => line.length), 1);
      if (longestLine + 3 > maxCharWidth[colIdx]) {
        maxCharWidth[colIdx] = longestLine + 3;
      }

      const approxWidth = Math.min(col.maxWidth, Math.max(col.minWidth, maxCharWidth[colIdx]));
      const estimatedLines = Math.max(
        strVal.split(/\r?\n/).length,
        Math.ceil(strVal.length / Math.max(approxWidth - 3, 10))
      );
      if (estimatedLines > maxLinesInRow) {
        maxLinesInRow = estimatedLines;
      }

      cell.font = {
        name: 'Sarabun',
        size: 11,
        bold: col.key === 'fullName' || col.key === 'no',
        color: { argb: 'FF0F172A' },
      };

      if (col.key === 'status') {
        const badge = getStatusColors(app.status);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${badge.bg}` } };
        cell.font = { name: 'Sarabun', size: 11, bold: true, color: { argb: `FF${badge.fg}` } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
      }

      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align,
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });

    row.height = Math.max(24, Math.min(84, maxLinesInRow * 18 + 8));
  });

  // Summary Footer Row
  const summaryRowNum = 5 + applications.length;
  sheet.mergeCells(`A${summaryRowNum}:${lastColLetter}${summaryRowNum}`);
  const summaryCell = sheet.getCell(`A${summaryRowNum}`);
  summaryCell.value = `รวมจำนวนผู้สมัครทั้งสิ้น ${applications.length} ราย`;
  summaryCell.font = { name: 'Sarabun', size: 11, bold: true, color: { argb: 'FF115E59' } };
  summaryCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6FFFA' } };
  summaryCell.alignment = { vertical: 'middle', horizontal: 'right', indent: 1 };
  summaryCell.border = {
    top: { style: 'medium', color: { argb: 'FF0F766E' } },
    bottom: { style: 'medium', color: { argb: 'FF0F766E' } },
    left: { style: 'thin', color: { argb: 'FF0F766E' } },
    right: { style: 'thin', color: { argb: 'FF0F766E' } },
  };
  sheet.getRow(summaryRowNum).height = 26;

  // Apply balanced column widths
  columns.forEach((col, idx) => {
    const fitted = Math.min(col.maxWidth, Math.max(col.minWidth, Math.ceil(maxCharWidth[idx] * 1.08)));
    sheet.getColumn(idx + 1).width = fitted;
  });

  // Enable Excel AutoFilter on table header + data rows
  if (applications.length > 0) {
    sheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + applications.length, column: columns.length },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const now = new Date();
  const dateStamp = `${now.getFullYear() + 543}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `รายชื่อผู้สมัครพยาบาลวิชาชีพ_2570_${dateStamp}.xlsx`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}
