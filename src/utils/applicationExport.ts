import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { SubmittedApplicationRecord, UploadedDocumentItem } from '../types/application.ts';
import { resolveApplicationFileApi } from './apiClient.ts';
import { formatBytes, formatThaiDateTime } from './applicationHelpers.ts';

const THAI_LANGUAGE = {
  value: 'th-TH',
  bidirectional: 'th-TH',
} as const;

const WORD_FONT = 'DilleniaUPC';

function buildFontAttributes(fontName: string) {
  return {
    ascii: fontName,
    hAnsi: fontName,
    cs: fontName,
    eastAsia: fontName,
    hint: 'cs' as const,
  };
}

function runText(
  text: string,
  opts?: { bold?: boolean; sizePt?: number; color?: string }
): TextRun {
  const sizeHalfPoints = (opts?.sizePt ?? 15) * 2;
  const isBold = opts?.bold ?? false;
  return new TextRun({
    text,
    font: buildFontAttributes(WORD_FONT),
    size: sizeHalfPoints,
    sizeComplexScript: sizeHalfPoints,
    bold: isBold,
    boldComplexScript: isBold,
    language: THAI_LANGUAGE,
    color: opts?.color ?? '000000',
  });
}

function kvParagraph(label: string, value: string): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 40 },
    children: [
      runText(`${label}: `, { bold: true, sizePt: 15 }),
      runText(value || '-', { sizePt: 15 }),
    ],
  });
}

function sectionHeaderParagraph(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 180, after: 80 },
    shading: { fill: 'E0F2FE' },
    border: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'BAE6FD' },
    },
    children: [runText(` ${title}`, { bold: true, sizePt: 15, color: '0F172A' })],
  });
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

async function loadImageAsPngBytes(
  src: string,
  maxWidthPx: number,
  maxHeightPx: number
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const naturalW = img.naturalWidth || 300;
      const naturalH = img.naturalHeight || 380;
      const scale = Math.min(maxWidthPx / naturalW, maxHeightPx / naturalH, 1);
      const displayW = Math.max(1, Math.round(naturalW * scale));
      const displayH = Math.max(1, Math.round(naturalH * scale));

      const canvas = document.createElement('canvas');
      const renderScale = Math.min(800 / naturalW, 1000 / naturalH, 1);
      canvas.width = Math.max(1, Math.round(naturalW * renderScale));
      canvas.height = Math.max(1, Math.round(naturalH * renderScale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        async (blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          const buffer = await blob.arrayBuffer();
          resolve({
            data: new Uint8Array(buffer),
            width: displayW,
            height: displayH,
          });
        },
        'image/png',
        0.92
      );
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function resolvePhotoBytesForWord(
  app: SubmittedApplicationRecord
): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  const photoDoc = (app.documents || []).find((d) => d.slotKey === 'photo');
  if (!photoDoc) return null;

  if (photoDoc.dataUrl && photoDoc.dataUrl.startsWith('data:')) {
    return loadImageAsPngBytes(photoDoc.dataUrl, 96, 118);
  }

  const resolved = await resolveApplicationFileApi(app.applicationId, photoDoc);
  if (!resolved) return null;
  try {
    return await loadImageAsPngBytes(resolved.objectUrl, 96, 118);
  } finally {
    URL.revokeObjectURL(resolved.objectUrl);
  }
}

export async function buildApplicationWordBlob(
  app: SubmittedApplicationRecord
): Promise<Blob> {
  const { personalInfo, workExperiences, educationBackground, nursingQualification } = app;
  const photoPng = await resolvePhotoBytesForWord(app);

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 78, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  runText('โรงงานน้ำตาลมิตรภูเวียง · กลุ่มมิตรผล', {
                    bold: true,
                    sizePt: 14,
                    color: '0F766E',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  runText('ใบสมัครงานตำแหน่ง พยาบาลวิชาชีพ ประจำปี 2570', {
                    bold: true,
                    sizePt: 18,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  runText(
                    `เลขที่ใบสมัครอ้างอิง: ${app.applicationId} · ยื่นสมัครเมื่อ ${formatThaiDateTime(app.submittedAt)}`,
                    { sizePt: 14, color: '334155' }
                  ),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  runText('สถานะใบสมัคร: ', { bold: true, sizePt: 14 }),
                  runText(app.status || 'ได้รับใบสมัครแล้ว', { sizePt: 14, color: '0F766E' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            },
            children: [
              photoPng
                ? new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 40, after: 40 },
                    children: [
                      new ImageRun({
                        data: photoPng.data,
                        transformation: { width: photoPng.width, height: photoPng.height },
                        type: 'png',
                      }),
                    ],
                  })
                : new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 280, after: 280 },
                    children: [runText('รูปถ่ายผู้สมัคร', { sizePt: 13, color: '64748B' })],
                  }),
            ],
          }),
        ],
      }),
    ],
  });

  const children: Array<Paragraph | Table> = [
    headerTable,
    sectionHeaderParagraph('1. ข้อมูลส่วนตัว (Personal Information)'),
    kvParagraph('คำนำหน้า (Title)', personalInfo.title || '-'),
    kvParagraph(
      'ชื่อ - นามสกุลภาษาไทย',
      `${personalInfo.fullNameTh || '-'}${
        personalInfo.nicknameTh ? ` (ชื่อเล่น: ${personalInfo.nicknameTh})` : ''
      }`
    ),
  ];

  if (personalInfo.fullNameEn) {
    children.push(
      kvParagraph(
        'Name-Surname (EN)',
        `${personalInfo.fullNameEn}${
          personalInfo.nicknameEn ? ` (Nickname: ${personalInfo.nicknameEn})` : ''
        }`
      )
    );
  }

  children.push(
    kvParagraph('เลขที่บัตรประชาชน / Passport', personalInfo.idCardOrPassport || '-'),
    kvParagraph(
      'วัน/เดือน/ปีเกิด (Date of Birth)',
      `${personalInfo.dateOfBirth || '-'} · อายุ ${personalInfo.age || '-'} ปี`
    ),
    kvParagraph('สัญชาติ (Nationality)', personalInfo.nationality || '-'),
    kvParagraph('เบอร์มือถือ (Mobile)', personalInfo.mobileNumber || '-'),
    kvParagraph('ไลน์ ID (Line ID)', personalInfo.lineId || '-'),
    kvParagraph('สถานที่ทำงานปัจจุบัน (Current Workplace)', personalInfo.currentWorkplace || '-'),
    kvParagraph(
      'ที่อยู่ตามทะเบียนบ้าน (Permanent Address)',
      `${personalInfo.permanentAddress || '-'}${
        personalInfo.permanentLandLine ? ` (โทรศัพท์: ${personalInfo.permanentLandLine})` : ''
      }`
    ),
    kvParagraph(
      'ที่อยู่ปัจจุบัน (Present Address)',
      `${personalInfo.presentAddress || '-'}${
        personalInfo.presentLandLine ? ` (โทรศัพท์: ${personalInfo.presentLandLine})` : ''
      }`
    )
  );

  // Include legacy sections when populated on older records
  const filledWorkRows = (workExperiences || []).filter(
    (w) => w.company.trim() || w.position.trim() || w.fromMonthYear.trim()
  );
  if (app.hasNoWorkExperience || filledWorkRows.length > 0) {
    children.push(sectionHeaderParagraph('ประวัติการทำงานที่ผ่านมา (Work Experience)'));
    if (app.hasNoWorkExperience || filledWorkRows.length === 0) {
      children.push(new Paragraph({ children: [runText('ไม่มีประสบการณ์ทำงาน', { sizePt: 15 })] }));
    } else {
      for (const row of filledWorkRows) {
        children.push(
          kvParagraph(
            `${row.fromMonthYear || '-'} – ${row.toMonthYear || '-'}`,
            `${row.position || '-'} · ${row.company || '-'}${
              row.salary ? ` (เงินเดือน ${row.salary})` : ''
            }`
          )
        );
      }
    }
  }

  const filledEdu = (educationBackground || []).filter(
    (e) => e.institute.trim() || e.degree.trim() || e.major.trim() || e.gpa.trim()
  );
  if (filledEdu.length > 0) {
    children.push(sectionHeaderParagraph('ประวัติการศึกษา (Education Background)'));
    for (const edu of filledEdu) {
      children.push(
        kvParagraph(
          edu.levelLabel,
          `${edu.institute || '-'} · วุฒิ ${edu.degree || '-'} · สาขา ${edu.major || '-'} · GPA ${
            edu.gpa || '-'
          }`
        )
      );
    }
  }

  if (
    nursingQualification?.licenseNumber?.trim() ||
    nursingQualification?.availableStartDate?.trim() ||
    nursingQualification?.expectedSalary?.trim()
  ) {
    children.push(sectionHeaderParagraph('ข้อมูลใบประกอบวิชาชีพพยาบาลและความพร้อมปฏิบัติงาน'));
    children.push(
      kvParagraph('เลขที่ใบประกอบวิชาชีพฯ (ชั้นหนึ่ง)', nursingQualification.licenseNumber || '-'),
      kvParagraph(
        'วันออกบัตร / วันหมดอายุ',
        `${nursingQualification.licenseIssueDate || '-'} ถึง ${
          nursingQualification.licenseExpiryDate || '-'
        }`
      ),
      kvParagraph('วันที่สะดวกเริ่มงาน', nursingQualification.availableStartDate || '-'),
      kvParagraph('เงินเดือนที่คาดหวัง', nursingQualification.expectedSalary || '-')
    );
  }

  const docs = app.documents || [];
  children.push(
    sectionHeaderParagraph(`2. เอกสารประกอบการสมัครที่แนบออนไลน์ (${docs.length} รายการ)`)
  );
  if (docs.length === 0) {
    children.push(new Paragraph({ children: [runText('ยังไม่มีเอกสารแนบ', { sizePt: 15 })] }));
  } else {
    for (const doc of docs) {
      children.push(
        new Paragraph({
          spacing: { before: 30, after: 30 },
          children: [
            runText(`• ${doc.slotLabel}: `, { bold: true, sizePt: 15 }),
            runText(`${doc.fileName} (${formatBytes(doc.sizeBytes)})`, { sizePt: 15 }),
          ],
        })
      );
    }
  }

  if (app.hrNote) {
    children.push(
      sectionHeaderParagraph('หมายเหตุจากเจ้าหน้าที่ HR'),
      new Paragraph({ children: [runText(app.hrNote, { sizePt: 15 })] })
    );
  }

  children.push(
    new Paragraph({
      spacing: { before: 240, after: 80 },
      children: [
        runText(
          'ข้าพเจ้าขอรับรองว่าข้อความและเอกสารหลักฐานที่ยื่นสมัครงานตำแหน่งพยาบาลวิชาชีพ ประจำปี 2570 ต่อโรงงานน้ำตาลมิตรภูเวียง เป็นความจริงทุกประการ',
          { sizePt: 14, color: '334155' }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 120, after: 20 },
      children: [
        runText(
          `ลงชื่อ  ${personalInfo.fullNameTh || '........................................'}  ผู้สมัคร (ยืนยันทางอิเล็กทรอนิกส์)`,
          { bold: true, sizePt: 15 }
        ),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 900,
              bottom: 900,
              left: 1000,
              right: 1000,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function downloadApplicationWordFile(
  app: SubmittedApplicationRecord
): Promise<void> {
  const blob = await buildApplicationWordBlob(app);
  const safeName = sanitizeFileSegment(app.personalInfo.fullNameTh || 'applicant');
  triggerBrowserDownload(blob, `ใบสมัคร_${app.applicationId}_${safeName}.docx`);
}

export async function downloadSingleAttachmentFile(
  applicationId: string,
  doc: UploadedDocumentItem
): Promise<boolean> {
  const resolved = await resolveApplicationFileApi(applicationId, doc);
  if (!resolved) {
    return false;
  }
  try {
    const link = document.createElement('a');
    link.href = resolved.objectUrl;
    link.download = doc.fileName || `${doc.slotKey || 'document'}`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(resolved.objectUrl), 4_000);
  }
}

export async function downloadApplicationAndAttachmentsZip(
  app: SubmittedApplicationRecord
): Promise<{ includedFiles: number; totalFiles: number; missingNames: string[] }> {
  const zip = new JSZip();
  const safeName = sanitizeFileSegment(app.personalInfo.fullNameTh || 'applicant');

  const appWordBlob = await buildApplicationWordBlob(app);
  zip.file(`00_ใบสมัคร_${app.applicationId}_${safeName}.docx`, appWordBlob);

  const docs = app.documents || [];
  let includedFiles = 0;
  const missingNames: string[] = [];
  const usedNames = new Set<string>();

  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const resolved = await resolveApplicationFileApi(app.applicationId, doc);
    if (!resolved) {
      missingNames.push(doc.fileName || doc.slotLabel);
      continue;
    }

    try {
      const response = await fetch(resolved.objectUrl);
      const buffer = await response.arrayBuffer();
      const prefix = String(i + 1).padStart(2, '0');
      const slotSafe = sanitizeFileSegment(doc.slotLabel || doc.slotKey);
      const rawFileName = doc.fileName || `document_${prefix}`;
      let zipEntryName = `${prefix}_${slotSafe}_${rawFileName}`;
      if (usedNames.has(zipEntryName)) {
        zipEntryName = `${prefix}_${i + 1}_${rawFileName}`;
      }
      usedNames.add(zipEntryName);
      zip.file(zipEntryName, buffer);
      includedFiles += 1;
    } finally {
      URL.revokeObjectURL(resolved.objectUrl);
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBrowserDownload(zipBlob, `ใบสมัครและไฟล์แนบ_${app.applicationId}_${safeName}.zip`);

  return {
    includedFiles,
    totalFiles: docs.length,
    missingNames,
  };
}
