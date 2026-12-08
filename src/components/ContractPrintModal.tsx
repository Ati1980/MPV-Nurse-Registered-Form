import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileDown,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import type { DocumentSlotKey, SubmittedApplicationRecord } from '../types/application.ts';
import { resolveApplicationFileApi } from '../utils/apiClient.ts';
import {
  DEFAULT_WORD_FONT,
  exportContractToWordDocx,
  WORD_FONT_OPTIONS,
  type WordFontPreset,
} from '../utils/contractWordExport.ts';
import { renderPdfBlobToImageUrls } from '../utils/pdfRenderHelper.ts';
import { toThaiBahtText } from '../utils/thaiBahtText.ts';

const CONTRACT_ATTACHMENT_SLOTS: Array<{
  slotKey: DocumentSlotKey;
  label: string;
}> = [
  { slotKey: 'idCard', label: 'สำเนาบัตรประจำตัวประชาชน' },
  { slotKey: 'houseReg', label: 'สำเนาทะเบียนบ้าน' },
  { slotKey: 'nursingLicense', label: 'สำเนาใบอนุญาตประกอบวิชาชีพการพยาบาลฯ' },
  { slotKey: 'bankBook', label: 'สำเนาสมุดบัญชีธนาคาร' },
];

interface ResolvedContractAttachment {
  slotKey: DocumentSlotKey;
  label: string;
  fileName?: string;
  status: 'loading' | 'ready' | 'missing' | 'unavailable';
  imageUrls: string[];
}

export interface ContractFields {
  location: string;
  contractDate: string;
  companyName: string;
  authorizedPerson: string;
  authorizedPosition: string;
  contractorName: string;
  contractorIdCard: string;
  contractorAddress: string;
  workplaceAddress: string;
  startDate: string;
  endDate: string;
  morningTime: string;
  morningRate: string;
  morningRateText: string;
  afternoonTime: string;
  afternoonRate: string;
  afternoonRateText: string;
  nightTime: string;
  nightRate: string;
  nightRateText: string;
  payDay: string;
  witness1: string;
  witness2: string;
}

function buildInitialContractFields(app: SubmittedApplicationRecord): ContractFields {
  const cleanTitle = app.personalInfo.title.replace(/\s*\([^)]*\)/g, '').trim();
  const fullName = `${cleanTitle}${app.personalInfo.fullNameTh}`.trim();
  const rawAddress = (app.personalInfo.permanentAddress || app.personalInfo.presentAddress || '').trim();
  const formattedAddress =
    rawAddress && !rawAddress.startsWith('บ้านเลขที่') && !rawAddress.startsWith('ที่อยู่')
      ? `บ้านเลขที่ ${rawAddress}`
      : rawAddress;

  return {
    location: 'บริษัท รวมเกษตรกรอุตสาหกรรม จำกัด สาขามิตรภูเวียง',
    contractDate: '1 มกราคม 2570',
    companyName: 'บริษัท รวมเกษตรกรอุตสาหกรรม จำกัด สาขามิตรภูเวียง',
    authorizedPerson: 'นายภิมะ วิจิตรเฉลิมพงษ์',
    authorizedPosition: 'ผู้อำนวยการด้านโรงงานน้ำตาลมิตรภูเวียง',
    contractorName: fullName || '-',
    contractorIdCard: app.personalInfo.idCardOrPassport || '-',
    contractorAddress: formattedAddress || '-',
    workplaceAddress:
      'ห้องพยาบาล โรงงานน้ำตาลมิตรภูเวียง ซึ่งตั้งอยู่เลขที่ 365 หมู่ที่ 1 ตำบลหนองเรือ อำเภอหนองเรือ จังหวัดขอนแก่น',
    startDate: '1 มกราคม 2570',
    endDate: '31 ธันวาคม 2570',
    morningTime: '08.30 - 16.30 น.',
    morningRate: '900',
    morningRateText: toThaiBahtText('900') || 'เก้าร้อยบาทถ้วน',
    afternoonTime: '16.30 - 24.30 น.',
    afternoonRate: '950',
    afternoonRateText: toThaiBahtText('950') || 'เก้าร้อยห้าสิบบาทถ้วน',
    nightTime: '24.30 - 08.30 น.',
    nightRate: '1,000',
    nightRateText: toThaiBahtText('1,000') || 'หนึ่งพันบาทถ้วน',
    payDay: '25',
    witness1: 'นางสาวพิรุณพร พุ่มไสว',
    witness2: 'นางสาวอรพรรณ เลิศธำมรงค์',
  };
}

export interface FieldTextStyle {
  bold: boolean;
  sizePt: number;
}

export type FieldStylesMap = Record<keyof ContractFields, FieldTextStyle>;

const FONT_SIZE_OPTIONS = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24] as const;

const SIZE_CLASS_MAP: Record<number, string> = {
  11: 'text-[11pt]',
  12: 'text-[12pt]',
  13: 'text-[13pt]',
  14: 'text-[14pt]',
  15: 'text-[15pt]',
  16: 'text-[16pt]',
  18: 'text-[18pt]',
  20: 'text-[20pt]',
  22: 'text-[22pt]',
  24: 'text-[24pt]',
};

const FIELD_LABELS: Record<keyof ContractFields, string> = {
  location: 'ทำที่',
  contractDate: 'วันที่ทำสัญญา',
  companyName: 'ชื่อบริษัทฯ',
  authorizedPerson: 'ผู้รับมอบอำนาจบริษัทฯ',
  authorizedPosition: 'ตำแหน่งผู้รับมอบอำนาจ',
  contractorName: 'ชื่อผู้รับจ้าง',
  contractorIdCard: 'เลขบัตรประชาชนผู้รับจ้าง',
  contractorAddress: 'ที่อยู่ผู้รับจ้าง',
  workplaceAddress: 'สถานที่ปฏิบัติงาน',
  startDate: 'สัญญาเริ่มวันที่',
  endDate: 'ถึงวันที่',
  morningTime: 'เวลาเวรเช้า',
  morningRate: 'ค่าบริการเวรเช้า',
  morningRateText: 'คำอ่านค่าบริการเวรเช้า',
  afternoonTime: 'เวลาเวรบ่าย',
  afternoonRate: 'ค่าบริการเวรบ่าย',
  afternoonRateText: 'คำอ่านค่าบริการเวรบ่าย',
  nightTime: 'เวลาเวรดึก',
  nightRate: 'ค่าบริการเวรดึก',
  nightRateText: 'คำอ่านค่าบริการเวรดึก',
  payDay: 'วันจ่ายเงิน',
  witness1: 'พยานคนที่ 1',
  witness2: 'พยานคนที่ 2',
};

function buildDefaultFieldStyles(): FieldStylesMap {
  return {
    location: { bold: false, sizePt: 16 },
    contractDate: { bold: false, sizePt: 16 },
    companyName: { bold: false, sizePt: 16 },
    authorizedPerson: { bold: false, sizePt: 16 },
    authorizedPosition: { bold: false, sizePt: 16 },
    contractorName: { bold: false, sizePt: 16 },
    contractorIdCard: { bold: false, sizePt: 16 },
    contractorAddress: { bold: false, sizePt: 16 },
    workplaceAddress: { bold: false, sizePt: 16 },
    startDate: { bold: false, sizePt: 16 },
    endDate: { bold: false, sizePt: 16 },
    morningTime: { bold: false, sizePt: 16 },
    morningRate: { bold: false, sizePt: 16 },
    morningRateText: { bold: false, sizePt: 16 },
    afternoonTime: { bold: false, sizePt: 16 },
    afternoonRate: { bold: false, sizePt: 16 },
    afternoonRateText: { bold: false, sizePt: 16 },
    nightTime: { bold: false, sizePt: 16 },
    nightRate: { bold: false, sizePt: 16 },
    nightRateText: { bold: false, sizePt: 16 },
    payDay: { bold: false, sizePt: 16 },
    witness1: { bold: false, sizePt: 16 },
    witness2: { bold: false, sizePt: 16 },
  };
}

interface ContractDocumentSetProps {
  label: 'ต้นฉบับ' | 'สำเนา';
  fields: ContractFields;
  fieldStyles: FieldStylesMap;
}

function EditableSpan({
  value,
  styleConfig,
  nowrap = false,
}: {
  value: string;
  styleConfig?: FieldTextStyle;
  nowrap?: boolean;
}) {
  const isBold = styleConfig?.bold ?? false;
  const sizeClass = SIZE_CLASS_MAP[styleConfig?.sizePt ?? 16] || 'text-[16pt]';
  return (
    <span
      className={`rounded bg-amber-100/80 px-1 py-0.5 text-slate-950 print:bg-transparent print:px-0 print:py-0 ${sizeClass} ${
        isBold ? 'font-bold' : 'font-normal'
      } ${nowrap ? 'whitespace-nowrap' : ''}`}
    >
      {value || '....................'}
    </span>
  );
}

interface FieldStyleButtonsProps {
  styleConfig: FieldTextStyle;
  onToggleBold: () => void;
  onChangeSize: (sizePt: number) => void;
}

function FieldStyleButtons({
  styleConfig,
  onToggleBold,
  onChangeSize,
}: FieldStyleButtonsProps) {
  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={onToggleBold}
        title={styleConfig.bold ? 'ยกเลิกตัวหนา (Bold)' : 'ทำตัวหนา (Bold)'}
        aria-pressed={styleConfig.bold}
        className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded border px-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
          styleConfig.bold
            ? 'border-teal-800 bg-teal-800 text-white'
            : 'border-teal-900/15 bg-white text-teal-900 hover:bg-teal-50'
        }`}
      >
        B
      </button>
      <select
        aria-label="ขนาดตัวอักษร (Size)"
        value={styleConfig.sizePt}
        onChange={(e) => onChangeSize(Number(e.target.value))}
        className="h-6 rounded border border-teal-900/15 bg-white px-1 text-[11px] font-medium text-teal-950 focus:border-teal-700 focus:outline-none cursor-pointer"
      >
        {FONT_SIZE_OPTIONS.map((sz) => (
          <option key={sz} value={sz}>
            {sz}pt
          </option>
        ))}
      </select>
    </div>
  );
}

function ContractDocumentSet({ label, fields, fieldStyles }: ContractDocumentSetProps) {
  return (
    <article className="font-contract text-[16pt] leading-[1.45] text-black">
      {/* Top-right stamp */}
      <div className="flex justify-end text-[16pt] font-bold">{label}</div>

      {/* Title */}
      <h2 className="mt-1 text-center text-[16pt] font-bold">
        หนังสือสัญญาว่าจ้างพยาบาลวิชาชีพ (Part-Time)
      </h2>

      {/* Location & Date */}
      <div className="mt-2 text-[16pt]">
        <p className="text-right">
          ทำ ที่ <EditableSpan value={fields.location} styleConfig={fieldStyles.location} />
        </p>
        <p className="mt-0.5 text-center">
          วันที่ <EditableSpan value={fields.contractDate} styleConfig={fieldStyles.contractDate} />
        </p>
      </div>

      {/* Preamble */}
      <p className="mt-3 text-justify indent-10">
        หนังสือสัญญาว่าจ้างนี้ทำขึ้นระหว่าง{' '}
        <EditableSpan value={fields.companyName} styleConfig={fieldStyles.companyName} /> โดย{' '}
        <EditableSpan
          value={fields.authorizedPerson}
          styleConfig={fieldStyles.authorizedPerson}
          nowrap
        />{' '}
        ตำแหน่ง{' '}
        <EditableSpan value={fields.authorizedPosition} styleConfig={fieldStyles.authorizedPosition} />{' '}
        เป็นผู้รับมอบอำนาจกระทำการแทน บริษัทฯ ซึ่งต่อไปนี้เรียกว่า “บริษัทฯ” ฝ่ายหนึ่ง กับ{' '}
        <EditableSpan
          value={fields.contractorName}
          styleConfig={fieldStyles.contractorName}
          nowrap
        />{' '}
        เลขบัตรประชาชน{' '}
        <EditableSpan
          value={fields.contractorIdCard}
          styleConfig={fieldStyles.contractorIdCard}
          nowrap
        />{' '}
        <EditableSpan value={fields.contractorAddress} styleConfig={fieldStyles.contractorAddress} />{' '}
        ซึ่งต่อไปนี้เรียกว่า “ผู้รับจ้าง” อีกฝ่ายหนึ่ง
        ทั้งสองฝ่ายได้ทำสัญญาต่อกันตามรายละเอียดดังต่อไปนี้
      </p>

      {/* Clause 1 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 1. บริษัทฯ ตกลงว่าจ้างผู้รับจ้าง และ “ผู้รับจ้าง” ตกลงรับจ้างที่จะปฏิบัติงานด้านวิชาชีพพยาบาล
        โดยมาปฏิบัติงาน ณ{' '}
        <EditableSpan value={fields.workplaceAddress} styleConfig={fieldStyles.workplaceAddress} />{' '}
        รวมทั้งให้คำแนะนำเกี่ยวกับเรื่องสุขภาพอนามัยและสาธารณสุขทั่วไปแก่พนักงานของ “บริษัทฯ” ตั้งแต่วันที่{' '}
        <EditableSpan value={fields.startDate} styleConfig={fieldStyles.startDate} /> ถึงวันที่{' '}
        <EditableSpan value={fields.endDate} styleConfig={fieldStyles.endDate} />{' '}
        โดยจะได้รับค่าจ้างตามตารางเวลาที่ “บริษัทฯ” กำหนดดังต่อไปนี้
      </p>

      <div className="mt-0.5 space-y-0.5 pl-14">
        <p>
          1.1 เวรเช้า ปฏิบัติงาน เวลา{' '}
          <EditableSpan value={fields.morningTime} styleConfig={fieldStyles.morningTime} />{' '}
          อัตราค่าบริการ{' '}
          <EditableSpan value={fields.morningRate} styleConfig={fieldStyles.morningRate} /> บาทต่อวัน (
          <EditableSpan value={fields.morningRateText} styleConfig={fieldStyles.morningRateText} />)
        </p>
        <p>
          1.2 เวรบ่าย ปฏิบัติงาน เวลา{' '}
          <EditableSpan value={fields.afternoonTime} styleConfig={fieldStyles.afternoonTime} />{' '}
          อัตราค่าบริการ{' '}
          <EditableSpan value={fields.afternoonRate} styleConfig={fieldStyles.afternoonRate} /> บาทต่อวัน (
          <EditableSpan value={fields.afternoonRateText} styleConfig={fieldStyles.afternoonRateText} />)
        </p>
        <p>
          1.3 เวรดึก ปฏิบัติงาน เวลา{' '}
          <EditableSpan value={fields.nightTime} styleConfig={fieldStyles.nightTime} />{' '}
          อัตราค่าบริการ{' '}
          <EditableSpan value={fields.nightRate} styleConfig={fieldStyles.nightRate} /> บาทต่อวัน (
          <EditableSpan value={fields.nightRateText} styleConfig={fieldStyles.nightRateText} />)
        </p>
      </div>

      <p className="mt-0.5 text-justify indent-10">
        บริษัทฯ จะจ่ายเงินให้แก่ “ผู้รับจ้าง” เดือนละ 1 ครั้ง โดยค่าบริการตั้งแต่วันที่ 1 ถึง สิ้นเดือน
        จะจ่ายให้ในวันที่ <EditableSpan value={fields.payDay} styleConfig={fieldStyles.payDay} /> ของเดือนถัดไป
      </p>

      {/* Clause 2 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 2. ในระหว่างสัญญา “ผู้รับจ้าง” ได้รับรองแล้วว่าตนเป็นผู้มีความรู้ความสามารถในวิชาชีพของตน
        ซึ่งได้รับรองกับบริษัทฯ แล้ว ตามเอกสารรับรองใบประกอบวิชาชีพพยาบาล ที่ได้ส่งให้กับบริษัทฯ
        เพื่อแนบไว้เป็นหลักฐานคู่กับสัญญาฉบับนี้
      </p>

      {/* Clause 3 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 3. “ผู้รับจ้าง” จะต้องปฏิบัติหน้าที่ ดูแลให้คำแนะนำการจัดสถานที่ห้องพยาบาลให้เป็นระเบียบเรียบร้อยถูกสุขลักษณะตามมาตรฐานของสถานพยาบาล
        พร้อมจัดทำบันทึกประวัติคนไข้และบันทึกในสมุดควบคุมเกี่ยวกับคุณภาพของอุปกรณ์, ตรวจสอบวันหมดอายุยา,
        การป้องกันการแพร่กระจายเชื้อและป้องกันการติดเชื้อ การนำขยะติดเชื้อที่เกิดจากการรักษาพยาบาลไปกำจัดที่โรงพยาบาล
        การจัดทำรายงานเกี่ยวกับสถิติการมาใช้บริการ ณ ห้องพยาบาลของพนักงานของบริษัทฯ ให้กับตัวแทนของบริษัทฯ
        ทราบทุกๆ เดือน โดยแยกเป็นการเจ็บป่วยอันเนื่องมาจากการทำงาน และการเจ็บป่วยอันไม่เนื่องมาจากการทำงาน
        รวมทั้งการวิเคราะห์สาเหตุและให้คำแนะนำแก่บริษัทฯ ประกอบการรายงานด้วย นอกจากนี้ บริษัทฯ
        อาจให้ผู้รับจ้างจัดอบรมให้ความรู้เกี่ยวกับการดูแลสุขภาพหรือการป้องกันโรคอันเกิดขึ้นเนื่องจากการทำงานหรือโรคที่เกิดขึ้นอันไม่เนื่องจากการทำงานให้กับพนักงานของบริษัทฯ
        ด้วย
      </p>

      {/* Clause 4 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 4. “ผู้รับจ้าง” ต้องแจ้งรายการคงเหลือของเวชภัณฑ์หรืออุปกรณ์ประจำห้องพยาบาลให้แก่ “บริษัทฯ”
        ทราบเป็นรายเดือน เพื่อให้บริษัทฯ จัดซื้ออุปกรณ์เวชภัณฑ์ให้เพียงพอแก่การใช้งาน
      </p>

      {/* Clause 5 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 5. ในระหว่างสัญญา หาก “ผู้รับจ้าง” ไม่ปฏิบัติไปตามรายละเอียดงานใน ข้อ 1. ถึงข้อ 4. หรือละเลยต่อหน้าที่ตาม ข้อ 1. ถึงข้อ 4.
        ซึ่ง “ผู้รับจ้าง” ยอมรับให้ถือว่าเป็นส่วนหนึ่งของเงื่อนไขการจ้าง และ “ผู้รับจ้าง” ได้อ่านและทำความเข้าใจแล้วก่อนเซ็นสัญญาจ้าง
        “บริษัทฯ” จะถือว่า “ผู้รับจ้าง” ขาดคุณสมบัติในการปฏิบัติหน้าที่และ “บริษัทฯ” สามารถให้สัญญาฉบับนี้สิ้นสุดลงได้โดยทันที
      </p>

      {/* Clause 6 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 6. ในกรณีที่ “ผู้รับจ้าง” ไม่สามารถมาปฏิบัติหน้าที่ตามสัญญานี้ได้ ไม่ว่ากรณีใดก็ตาม “ผู้รับจ้าง”
        ตกลงจะติดต่อกับพยาบาลในทีมที่มีสัญญากับ “บริษัทฯ” ให้มาปฏิบัติงานแทนพร้อมกับแจ้งให้บริษัทฯ ทราบก่อนล่วงหน้าอย่างน้อย 1 ชั่วโมง
      </p>

      {/* Clause 7 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 7. ในระหว่างปฏิบัติหน้าที่ “ผู้รับจ้าง” จะต้องเชื่อฟังคำสั่งและรายงานผลการทำงานต่อตัวแทนของบริษัทฯ
        ซึ่ง “บริษัทฯ” ได้กำหนดไว้แล้วว่าเป็นผู้กำกับ ควบคุม ดูแล การปฏิบัติงานของ “ผู้รับจ้าง”
      </p>

      {/* Clause 8 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 8. “ผู้รับจ้าง” จะต้องปฏิบัติตามกฎ ข้อบังคับ ระเบียบ หรือประกาศที่เกี่ยวกับการทำงาน
        ความปลอดภัยในการทำงานการเข้า-ออกพื้นที่ของบริษัทฯ และการรักษาความปลอดภัยที่ “บริษัทฯ”
        ได้กำหนดไว้แล้วและที่จะกำหนดต่อไปในภายหน้าอย่างเคร่งครัด
      </p>

      {/* Clause 9 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 9. “ผู้รับจ้าง” ตกลงยินยอมที่จะให้ “บริษัทฯ” เปลี่ยนแปลงเวลาทำงาน เวลาพักได้ตามความเหมาะสม
        โดยขึ้นอยู่กับนโยบายของ “บริษัทฯ” ซึ่งจะประกาศหรือแจ้งให้ทราบล่วงหน้า
      </p>

      {/* Clause 10 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 10. “ผู้รับจ้าง” ตกลงยินยอมในการรักษาข้อมูลอันเป็นความลับทางธุรกิจของบริษัทฯ ไม่เผยแพร่ข้อมูลใดๆ
        ทั้งด้วยวาจาหรือเอกสารให้กับบุคคลภายนอกหรือบุคคลอื่นที่ไม่เกี่ยวข้องทราบ เว้นแต่ได้รับอนุญาตจากบริษัทฯ เป็นหนังสือ
        ความลับทางธุรกิจให้หมายถึง ข้อมูลเกี่ยวกับสูตรหรือกระบวนการผลิต ข้อมูลทางการเงินและบัญชี,
        แผนการตลาด หรือการดำเนินธุรกิจ, ค่าจ้าง และปัญหาภายในองค์กรเป็นต้น ในกรณีที่ “ผู้รับจ้าง”
        ไม่แน่ใจว่าสิ่งใดเป็นข้อมูลอันเป็นความลับทางธุรกิจหรือไม่ ให้ “ผู้รับจ้าง” สอบถามและต้องได้รับอนุญาตจากบริษัทฯ ก่อน
        การรักษาความลับทางธุรกิจนี้ “ผู้รับจ้าง” สัญญาว่าจะรักษาไว้เป็นความลับไม่ว่า “ผู้รับจ้าง” จะพ้นสภาพการจ้างไปแล้วหรือไม่ก็ตาม
      </p>

      {/* Clause 11 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 11. “ผู้รับจ้าง” จะต้องไม่กระทำการใด ๆ หรือมีส่วนร่วมหรือรับรู้ในการนำสิ่งที่ขัดต่อกฎหมายอันเป็นการละเมิดลิขสิทธิ์ของผู้อื่นตามที่บัญญัติไว้ในพระราชบัญญัติลิขสิทธิ์เข้ามาใช้ในกิจการของบริษัทฯ
        หรือฝ่าฝืนพระราชบัญญัติว่าด้วยการกระทำความผิดเกี่ยวกับคอมพิวเตอร์ หรือกฎหมายใดๆ ที่เกี่ยวข้อง
        หากผู้รับจ้างละเมิดสัญญานี้และก่อให้เกิดความเสียหายแก่บริษัทฯ ผู้รับจ้างจะต้องรับผิดชอบทั้งทางแพ่งและอาญา รวมทั้งชดใช้ความเสียหายนั้นๆ
      </p>

      {/* Clause 12 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 12. งานสร้างสรรค์ใด ๆ ซึ่ง “ผู้รับจ้าง” ได้กระทำขึ้นโดยใช้เวลา สถานที่ บุคลากร วัสดุอุปกรณ์ หรือสิ่งอื่นใดของบริษัทฯ
        ให้ถือเป็นกรรมสิทธิ์ของบริษัทฯ ที่บริษัทฯ จะนำไปเผยแพร่หรือดำเนินการอย่างใดก็ได้ ไม่ว่า “ผู้รับจ้าง” จะพ้นสภาพการจ้างไปแล้วหรือไม่ก็ตาม
      </p>

      {/* Clause 13 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 13. “ผู้รับจ้าง” ทราบและเข้าใจระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ รวมถึงข้อกำหนดจริยธรรมในการทำงาน
        การตรวจสอบภายในและประกาศเรื่องแนวปฏิบัติในกรณีพบเห็นการทุจริตหรือประพฤติตนเสื่อมเสีย ซึ่งเป็นส่วนหนึ่งของสัญญาจ้างฉบับนี้
        และ “ผู้รับจ้าง” ตกลงยินยอมปฏิบัติตามระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ หรือประกาศ
        หรือคำสั่งอันชอบด้วยกฎหมายที่ใช้บังคับอยู่ของบริษัทฯ รวมทั้งที่จะได้ประกาศเพิ่มเติมในโอกาสต่อไปอย่างเคร่งครัด
      </p>

      {/* Clause 14 */}
      <p className="mt-1 text-justify indent-10">
        ข้อ 14. ในกรณีที่ “ผู้รับจ้าง” ผิดสัญญาข้อหนึ่งข้อใดหรือไม่สามารถปฏิบัติงานได้ตามที่ “บริษัทฯ” กำหนด
        หรือได้มีการว่ากล่าวตักเตือนแล้วครบ 2 ครั้งโดยขึ้นอยู่กับดุลยพินิจของ “บริษัทฯ” “บริษัทฯ” มีสิทธิบอกเลิกสัญญานี้ได้ทันที
      </p>

      {/* Closing & Signatures */}
      <div className="contract-signature-block mt-3">
        <p className="text-justify indent-10">
          สัญญาฉบับนี้ทำขึ้นเป็นสองฉบับ ข้อความถูกต้องตรงกัน โดยยึดถือไว้ฝ่ายละฉบับ
          ทั้งสองฝ่ายได้อ่านและเข้าใจข้อความของสัญญาฉบับนี้เป็นอย่างดีแล้ว จึงลงลายมือชื่อไว้เป็นหลักฐาน
        </p>

        <div className="mt-12 grid grid-cols-2 gap-x-6 gap-y-12 text-[16pt]">
          <div className="text-center">
            <p className="whitespace-nowrap">ลงชื่อ..........................ผู้รับมอบอำนาจของบริษัทฯ</p>
            <p className="mt-1">
              (
              <EditableSpan
                value={fields.authorizedPerson}
                styleConfig={fieldStyles.authorizedPerson}
                nowrap
              />
              )
            </p>
          </div>

          <div className="text-center">
            <p className="whitespace-nowrap">ลงชื่อ..............................ผู้รับจ้าง</p>
            <p className="mt-1">
              (
              <EditableSpan
                value={fields.contractorName}
                styleConfig={fieldStyles.contractorName}
                nowrap
              />
              )
            </p>
          </div>

          <div className="text-center">
            <p className="whitespace-nowrap">ลงชื่อ..............................พยาน</p>
            <p className="mt-1">
              (<EditableSpan value={fields.witness1} styleConfig={fieldStyles.witness1} nowrap />)
            </p>
          </div>

          <div className="text-center">
            <p className="whitespace-nowrap">ลงชื่อ..............................พยาน</p>
            <p className="mt-1">
              (<EditableSpan value={fields.witness2} styleConfig={fieldStyles.witness2} nowrap />)
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}

interface ContractPrintModalProps {
  open: boolean;
  applicant: SubmittedApplicationRecord;
  onClose: () => void;
}

export function ContractPrintModal({ open, applicant, onClose }: ContractPrintModalProps) {
  const [fields, setFields] = useState<ContractFields>(() => buildInitialContractFields(applicant));
  const [fieldStyles, setFieldStyles] = useState<FieldStylesMap>(() => buildDefaultFieldStyles());
  const [activeFieldKey, setActiveFieldKey] = useState<keyof ContractFields>('contractorName');
  const [includeCopy, setIncludeCopy] = useState(true);
  const [includeAttachments, setIncludeAttachments] = useState(true);
  const [wordFont, setWordFont] = useState<WordFontPreset>(DEFAULT_WORD_FONT);
  const [exportingWord, setExportingWord] = useState(false);
  const [asideCollapsed, setAsideCollapsed] = useState(false);
  const [asideExpanded, setAsideExpanded] = useState(false);
  const [asideHidden, setAsideHidden] = useState(false);
  const [attachments, setAttachments] = useState<ResolvedContractAttachment[]>(() =>
    CONTRACT_ATTACHMENT_SLOTS.map((slot) => ({
      slotKey: slot.slotKey,
      label: slot.label,
      status: 'loading',
      imageUrls: [],
    }))
  );
  const objectUrlsRef = useRef<string[]>([]);
  const lastInitAppIdRef = useRef<string | null>(null);
  const applicantRef = useRef(applicant);
  applicantRef.current = applicant;
  const docsSignature = applicant.documents.map((d) => `${d.id}:${d.fileName}`).join('|');

  useEffect(() => {
    if (!open) {
      lastInitAppIdRef.current = null;
      return;
    }
    if (lastInitAppIdRef.current !== applicant.applicationId) {
      setFields(buildInitialContractFields(applicant));
      lastInitAppIdRef.current = applicant.applicationId;
    }
  }, [open, applicant]);

  useEffect(() => {
    const revokeAll = () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };

    if (!open || !includeAttachments) {
      revokeAll();
      return;
    }

    let cancelled = false;
    revokeAll();

    setAttachments(
      CONTRACT_ATTACHMENT_SLOTS.map((slot) => ({
        slotKey: slot.slotKey,
        label: slot.label,
        status: 'loading',
        imageUrls: [],
      }))
    );

    const loadAll = async () => {
      const currentApplicant = applicantRef.current;
      const results = await Promise.all(
        CONTRACT_ATTACHMENT_SLOTS.map(async (slot): Promise<ResolvedContractAttachment> => {
          const slotDocs = currentApplicant.documents.filter((d) => d.slotKey === slot.slotKey);
          if (slotDocs.length === 0) {
            return {
              slotKey: slot.slotKey,
              label: slot.label,
              status: 'missing',
              imageUrls: [],
            };
          }

          try {
            const collectedImageUrls: string[] = [];
            for (const docItem of slotDocs) {
              const resolved = await resolveApplicationFileApi(currentApplicant.applicationId, docItem);
              if (!resolved) {
                continue;
              }

              if (cancelled) {
                URL.revokeObjectURL(resolved.objectUrl);
                return {
                  slotKey: slot.slotKey,
                  label: slot.label,
                  fileName: docItem.fileName,
                  status: 'unavailable',
                  imageUrls: [],
                };
              }

              objectUrlsRef.current.push(resolved.objectUrl);

              const isPdf =
                resolved.mimeType.includes('pdf') ||
                docItem.fileName.toLowerCase().endsWith('.pdf');

              if (isPdf) {
                const pdfPageImages = await renderPdfBlobToImageUrls(resolved.objectUrl);
                collectedImageUrls.push(...pdfPageImages);
              } else {
                collectedImageUrls.push(resolved.objectUrl);
              }
            }

            if (collectedImageUrls.length === 0) {
              return {
                slotKey: slot.slotKey,
                label: slot.label,
                fileName: slotDocs.map((d) => d.fileName).join(', '),
                status: 'unavailable',
                imageUrls: [],
              };
            }

            return {
              slotKey: slot.slotKey,
              label: slot.label,
              fileName: slotDocs.map((d) => d.fileName).join(', '),
              status: 'ready',
              imageUrls: collectedImageUrls,
            };
          } catch {
            return {
              slotKey: slot.slotKey,
              label: slot.label,
              fileName: slotDocs.map((d) => d.fileName).join(', '),
              status: 'unavailable',
              imageUrls: [],
            };
          }
        })
      );

      if (!cancelled) {
        setAttachments(results);
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
      revokeAll();
    };
  }, [open, includeAttachments, applicant.applicationId, docsSignature]);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('contract-modal-open');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('contract-modal-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const loadingAttachments =
    includeAttachments && attachments.some((item) => item.status === 'loading');

  const updateField = <K extends keyof ContractFields>(key: K, value: ContractFields[K]) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const updateRateWithBahtText = (
    rateKey: 'morningRate' | 'afternoonRate' | 'nightRate',
    textKey: 'morningRateText' | 'afternoonRateText' | 'nightRateText',
    rawValue: string
  ) => {
    const converted = toThaiBahtText(rawValue);
    setFields((prev) => ({
      ...prev,
      [rateKey]: rawValue,
      ...(converted !== null ? { [textKey]: converted } : {}),
    }));
  };

  const toggleFieldBold = (key: keyof ContractFields, mirrorKey?: keyof ContractFields) => {
    setFieldStyles((prev) => {
      const nextBold = !prev[key].bold;
      return {
        ...prev,
        [key]: { ...prev[key], bold: nextBold },
        ...(mirrorKey ? { [mirrorKey]: { ...prev[mirrorKey], bold: nextBold } } : {}),
      };
    });
  };

  const updateFieldSize = (
    key: keyof ContractFields,
    sizePt: number,
    mirrorKey?: keyof ContractFields
  ) => {
    setFieldStyles((prev) => ({
      ...prev,
      [key]: { ...prev[key], sizePt },
      ...(mirrorKey ? { [mirrorKey]: { ...prev[mirrorKey], sizePt } } : {}),
    }));
  };

  const toggleGroupBold = (keys: Array<keyof ContractFields>) => {
    setFieldStyles((prev) => {
      const allBold = keys.every((k) => prev[k].bold);
      const next = { ...prev };
      for (const k of keys) {
        next[k] = { ...prev[k], bold: !allBold };
      }
      return next;
    });
  };

  const updateGroupSize = (keys: Array<keyof ContractFields>, sizePt: number) => {
    setFieldStyles((prev) => {
      const next = { ...prev };
      for (const k of keys) {
        next[k] = { ...prev[k], sizePt };
      }
      return next;
    });
  };

  const resetAll = () => {
    setFields(buildInitialContractFields(applicant));
    setFieldStyles(buildDefaultFieldStyles());
    setWordFont(DEFAULT_WORD_FONT);
  };

  const handleExportWord = async () => {
    setExportingWord(true);
    try {
      await exportContractToWordDocx({
        fields,
        fieldStyles,
        applicationId: applicant.applicationId,
        includeCopy,
        includeAttachments,
        attachments,
        fontName: wordFont,
      });
    } finally {
      setExportingWord(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contract-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex flex-col bg-teal-950/60 backdrop-blur-sm print:static print:inset-auto print:block print:h-auto print:overflow-visible print:bg-white print:p-0 print:backdrop-blur-none print:!opacity-100"
        >
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-white/20 bg-white/95 px-4 py-3 shadow-sm sm:px-6">
        <div>
          <h2 id="contract-modal-title" className="font-display text-base font-bold text-teal-950 sm:text-lg">
            หนังสือสัญญาว่าจ้างพยาบาลวิชาชีพ (Part-Time) — แก้ไขและพิมพ์สัญญา
          </h2>
          <p className="text-xs text-teal-900/75">
            แก้ไขข้อมูลและปรับตัวหนา (Bold) / ขนาดตัวอักษร (Size) ได้ทันที อัปเดตทั้งต้นฉบับและสำเนาอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {asideHidden && (
            <button
              type="button"
              onClick={() => {
                setAsideHidden(false);
                setAsideCollapsed(false);
              }}
              className="btn-lift inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-teal-700/25 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
              <span>แสดงแถบแก้ไข</span>
            </button>
          )}

          <button
            type="button"
            onClick={resetAll}
            className="btn-lift inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-teal-900/15 bg-white px-3.5 py-2 text-xs font-medium text-teal-950 hover:bg-teal-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>รีเซ็ตค่าเริ่มต้น</span>
          </button>

          {loadingAttachments && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>กำลังเตรียมไฟล์เอกสารแนบ...</span>
            </span>
          )}

          <div className="inline-flex min-h-[40px] items-center overflow-hidden rounded-xl border border-sky-700/25 bg-sky-50 shadow-sm">
            <select
              aria-label="เลือกฟอนต์สำหรับไฟล์ Word"
              title="เลือกฟอนต์สำหรับไฟล์ Word (.docx)"
              value={wordFont}
              onChange={(e) => setWordFont(e.target.value as WordFontPreset)}
              disabled={exportingWord}
              className="h-full border-r border-sky-700/20 bg-white/80 px-2.5 py-2 text-xs font-medium text-sky-950 focus:outline-none cursor-pointer disabled:opacity-60"
            >
              {WORD_FONT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  ฟอนต์: {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleExportWord()}
              disabled={loadingAttachments || exportingWord}
              className="inline-flex h-full items-center gap-2 px-3.5 py-2 text-xs font-semibold text-sky-950 transition-colors hover:bg-sky-100 disabled:opacity-60 cursor-pointer"
            >
              {exportingWord ? (
                <Loader2 className="h-4 w-4 animate-spin text-sky-800" />
              ) : (
                <FileDown className="h-4 w-4 text-sky-800" />
              )}
              <span>{exportingWord ? 'กำลังสร้างไฟล์ Word...' : 'Save เป็น Word'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={loadingAttachments}
            className="btn-lift inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-900 disabled:opacity-60 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>พิมพ์สัญญา / บันทึก PDF</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างพิมพ์สัญญา"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-teal-900/15 bg-white text-teal-950 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-6 print:overflow-visible print:p-0">
        <div className="mx-auto flex w-full max-w-[1480px] flex-col items-start gap-5 lg:flex-row print:block">
          {/* Left Editable Controls */}
          {!asideHidden && (
            <aside
              className={`no-print glass-panel h-fit rounded-2xl bg-white/95 lg:sticky lg:top-0 lg:max-h-[calc(100vh-7.5rem)] overflow-x-hidden transition-[width,padding] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 ${
                asideCollapsed
                  ? 'w-full p-2.5 lg:w-14 lg:px-2 lg:py-3'
                  : asideExpanded
                  ? 'w-full p-4 sm:p-5 lg:w-[540px] xl:w-[580px] lg:overflow-y-auto'
                  : 'w-full p-4 sm:p-5 lg:w-[390px] xl:w-[420px] lg:overflow-y-auto'
              }`}
            >
              {asideCollapsed ? (
                <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-center lg:gap-3">
                  <button
                    type="button"
                    onClick={() => setAsideCollapsed(false)}
                    aria-expanded={false}
                    title="กางแผงแก้ไข (ซ้ายไปขวา)"
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-teal-800/20 bg-teal-50 px-2 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100 lg:h-10 lg:w-10 lg:px-0 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4 shrink-0" />
                    <span className="lg:hidden">กางแถบแก้ไข</span>
                  </button>

                  <span className="hidden select-none text-[11px] font-bold tracking-wide text-teal-900/75 lg:block [writing-mode:vertical-rl]">
                    ตำแหน่งที่แก้ไขได้
                  </span>

                  <button
                    type="button"
                    onClick={() => setAsideHidden(true)}
                    title="ซ่อนแผงแก้ไข"
                    aria-label="ซ่อนแผงแก้ไข"
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-xl border border-teal-900/15 bg-white px-2.5 text-[11px] font-medium text-teal-900 transition-colors hover:bg-rose-50 hover:text-rose-700 lg:h-9 lg:w-10 lg:px-0 cursor-pointer"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    <span className="lg:hidden">ซ่อน</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-teal-950">
                      ตำแหน่งที่สามารถแก้ไขได้
                    </h3>

                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setAsideExpanded((prev) => !prev)}
                        title={asideExpanded ? 'ย่อความกว้างแผง' : 'ขยายความกว้างแผง'}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-900/15 bg-white px-2 text-[11px] font-medium text-teal-900 transition-colors hover:bg-teal-50 cursor-pointer"
                      >
                        {asideExpanded ? (
                          <Minimize2 className="h-3 w-3" />
                        ) : (
                          <Maximize2 className="h-3 w-3" />
                        )}
                        <span>{asideExpanded ? 'ปกติ' : 'ขยาย'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAsideCollapsed(true)}
                        aria-expanded={true}
                        title="พับเก็บด้านข้าง (ขวาไปซ้าย)"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-900/15 bg-white px-2 text-[11px] font-medium text-teal-900 transition-colors hover:bg-teal-50 cursor-pointer"
                      >
                        <PanelLeftClose className="h-3.5 w-3.5 hidden lg:inline" />
                        <ChevronLeft className="h-3.5 w-3.5 lg:hidden" />
                        <span>พับ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAsideHidden(true)}
                        title="ซ่อนแผงแก้ไข"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-900/15 bg-white px-2 text-[11px] font-medium text-teal-900 transition-colors hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                      >
                        <EyeOff className="h-3 w-3" />
                        <span>ซ่อน</span>
                      </button>
                    </div>
                  </div>

                  <motion.div
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {/* Active Field Bold & Size Toolbar */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-800/15 bg-teal-50/80 px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="text-[11px] text-teal-800">ช่องที่เลือก: </span>
                <span className="font-semibold text-teal-950">
                  {FIELD_LABELS[activeFieldKey]}
                </span>
              </div>
              <FieldStyleButtons
                styleConfig={fieldStyles[activeFieldKey]}
                onToggleBold={() =>
                  toggleFieldBold(
                    activeFieldKey,
                    activeFieldKey === 'location' ? 'companyName' : undefined
                  )
                }
                onChangeSize={(sz) =>
                  updateFieldSize(
                    activeFieldKey,
                    sz,
                    activeFieldKey === 'location' ? 'companyName' : undefined
                  )
                }
              />
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">วันที่ทำสัญญา</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.contractDate}
                      onToggleBold={() => toggleFieldBold('contractDate')}
                      onChangeSize={(sz) => updateFieldSize('contractDate', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.contractDate}
                    onFocus={() => setActiveFieldKey('contractDate')}
                    onChange={(e) => updateField('contractDate', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">วันจ่ายเงิน</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.payDay}
                      onToggleBold={() => toggleFieldBold('payDay')}
                      onChangeSize={(sz) => updateFieldSize('payDay', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.payDay}
                    onFocus={() => setActiveFieldKey('payDay')}
                    onChange={(e) => updateField('payDay', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="font-semibold text-teal-950">ทำที่ / ชื่อบริษัทฯ</label>
                  <FieldStyleButtons
                    styleConfig={fieldStyles.location}
                    onToggleBold={() => toggleFieldBold('location', 'companyName')}
                    onChangeSize={(sz) => updateFieldSize('location', sz, 'companyName')}
                  />
                </div>
                <input
                  type="text"
                  value={fields.location}
                  onFocus={() => setActiveFieldKey('location')}
                  onChange={(e) => {
                    updateField('location', e.target.value);
                    updateField('companyName', e.target.value);
                  }}
                  className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">ผู้รับมอบอำนาจ</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.authorizedPerson}
                      onToggleBold={() => toggleFieldBold('authorizedPerson')}
                      onChangeSize={(sz) => updateFieldSize('authorizedPerson', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.authorizedPerson}
                    onFocus={() => setActiveFieldKey('authorizedPerson')}
                    onChange={(e) => updateField('authorizedPerson', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">ตำแหน่งผู้รับมอบฯ</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.authorizedPosition}
                      onToggleBold={() => toggleFieldBold('authorizedPosition')}
                      onChangeSize={(sz) => updateFieldSize('authorizedPosition', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.authorizedPosition}
                    onFocus={() => setActiveFieldKey('authorizedPosition')}
                    onChange={(e) => updateField('authorizedPosition', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
              </div>

              <div className="border-t border-teal-900/10 pt-3">
                <div className="flex items-center justify-between gap-1">
                  <label className="font-semibold text-teal-950">ชื่อผู้รับจ้าง</label>
                  <FieldStyleButtons
                    styleConfig={fieldStyles.contractorName}
                    onToggleBold={() => toggleFieldBold('contractorName')}
                    onChangeSize={(sz) => updateFieldSize('contractorName', sz)}
                  />
                </div>
                <input
                  type="text"
                  value={fields.contractorName}
                  onFocus={() => setActiveFieldKey('contractorName')}
                  onChange={(e) => updateField('contractorName', e.target.value)}
                  className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="font-semibold text-teal-950">เลขบัตรประชาชนผู้รับจ้าง</label>
                  <FieldStyleButtons
                    styleConfig={fieldStyles.contractorIdCard}
                    onToggleBold={() => toggleFieldBold('contractorIdCard')}
                    onChangeSize={(sz) => updateFieldSize('contractorIdCard', sz)}
                  />
                </div>
                <input
                  type="text"
                  value={fields.contractorIdCard}
                  onFocus={() => setActiveFieldKey('contractorIdCard')}
                  onChange={(e) => updateField('contractorIdCard', e.target.value)}
                  className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 font-mono text-xs text-teal-950"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <label className="font-semibold text-teal-950">ที่อยู่ผู้รับจ้าง</label>
                  <FieldStyleButtons
                    styleConfig={fieldStyles.contractorAddress}
                    onToggleBold={() => toggleFieldBold('contractorAddress')}
                    onChangeSize={(sz) => updateFieldSize('contractorAddress', sz)}
                  />
                </div>
                <textarea
                  rows={2}
                  value={fields.contractorAddress}
                  onFocus={() => setActiveFieldKey('contractorAddress')}
                  onChange={(e) => updateField('contractorAddress', e.target.value)}
                  className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 border-t border-teal-900/10 pt-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">สัญญาเริ่มวันที่</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.startDate}
                      onToggleBold={() => toggleFieldBold('startDate')}
                      onChangeSize={(sz) => updateFieldSize('startDate', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.startDate}
                    onFocus={() => setActiveFieldKey('startDate')}
                    onChange={(e) => updateField('startDate', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">ถึงวันที่</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.endDate}
                      onToggleBold={() => toggleFieldBold('endDate')}
                      onChangeSize={(sz) => updateFieldSize('endDate', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.endDate}
                    onFocus={() => setActiveFieldKey('endDate')}
                    onChange={(e) => updateField('endDate', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-teal-900/10 pt-3">
                <div className="flex items-center justify-between gap-1">
                  <p className="font-semibold text-teal-950">อัตราค่าบริการ (บาท/วัน & คำอ่าน)</p>
                  <FieldStyleButtons
                    styleConfig={fieldStyles.morningRate}
                    onToggleBold={() =>
                      toggleGroupBold([
                        'morningTime',
                        'morningRate',
                        'morningRateText',
                        'afternoonTime',
                        'afternoonRate',
                        'afternoonRateText',
                        'nightTime',
                        'nightRate',
                        'nightRateText',
                      ])
                    }
                    onChangeSize={(sz) =>
                      updateGroupSize(
                        [
                          'morningTime',
                          'morningRate',
                          'morningRateText',
                          'afternoonTime',
                          'afternoonRate',
                          'afternoonRateText',
                          'nightTime',
                          'nightRate',
                          'nightRateText',
                        ],
                        sz
                      )
                    }
                  />
                </div>
                <div className="grid grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    aria-label="เวลาเวรเช้า"
                    value={fields.morningTime}
                    onFocus={() => setActiveFieldKey('morningTime')}
                    onChange={(e) => updateField('morningTime', e.target.value)}
                    className="glass-input col-span-5 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="ค่าบริการเวรเช้า"
                    value={fields.morningRate}
                    onFocus={() => setActiveFieldKey('morningRate')}
                    onChange={(e) =>
                      updateRateWithBahtText('morningRate', 'morningRateText', e.target.value)
                    }
                    className="glass-input col-span-3 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="คำอ่านค่าบริการเวรเช้า"
                    value={fields.morningRateText}
                    onFocus={() => setActiveFieldKey('morningRateText')}
                    onChange={(e) => updateField('morningRateText', e.target.value)}
                    className="glass-input col-span-4 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    aria-label="เวลาเวรบ่าย"
                    value={fields.afternoonTime}
                    onFocus={() => setActiveFieldKey('afternoonTime')}
                    onChange={(e) => updateField('afternoonTime', e.target.value)}
                    className="glass-input col-span-5 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="ค่าบริการเวรบ่าย"
                    value={fields.afternoonRate}
                    onFocus={() => setActiveFieldKey('afternoonRate')}
                    onChange={(e) =>
                      updateRateWithBahtText('afternoonRate', 'afternoonRateText', e.target.value)
                    }
                    className="glass-input col-span-3 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="คำอ่านค่าบริการเวรบ่าย"
                    value={fields.afternoonRateText}
                    onFocus={() => setActiveFieldKey('afternoonRateText')}
                    onChange={(e) => updateField('afternoonRateText', e.target.value)}
                    className="glass-input col-span-4 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    aria-label="เวลาเวรดึก"
                    value={fields.nightTime}
                    onFocus={() => setActiveFieldKey('nightTime')}
                    onChange={(e) => updateField('nightTime', e.target.value)}
                    className="glass-input col-span-5 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="ค่าบริการเวรดึก"
                    value={fields.nightRate}
                    onFocus={() => setActiveFieldKey('nightRate')}
                    onChange={(e) =>
                      updateRateWithBahtText('nightRate', 'nightRateText', e.target.value)
                    }
                    className="glass-input col-span-3 rounded-lg px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="คำอ่านค่าบริการเวรดึก"
                    value={fields.nightRateText}
                    onFocus={() => setActiveFieldKey('nightRateText')}
                    onChange={(e) => updateField('nightRateText', e.target.value)}
                    className="glass-input col-span-4 rounded-lg px-2 py-1 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 border-t border-teal-900/10 pt-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">พยานคนที่ 1</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.witness1}
                      onToggleBold={() => toggleFieldBold('witness1')}
                      onChangeSize={(sz) => updateFieldSize('witness1', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.witness1}
                    onFocus={() => setActiveFieldKey('witness1')}
                    onChange={(e) => updateField('witness1', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-semibold text-teal-950">พยานคนที่ 2</label>
                    <FieldStyleButtons
                      styleConfig={fieldStyles.witness2}
                      onToggleBold={() => toggleFieldBold('witness2')}
                      onChangeSize={(sz) => updateFieldSize('witness2', sz)}
                    />
                  </div>
                  <input
                    type="text"
                    value={fields.witness2}
                    onFocus={() => setActiveFieldKey('witness2')}
                    onChange={(e) => updateField('witness2', e.target.value)}
                    className="glass-input mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs text-teal-950"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 border-t border-teal-900/10 pt-3 font-semibold text-teal-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCopy}
                  onChange={(e) => setIncludeCopy(e.target.checked)}
                  className="h-4 w-4 rounded border-teal-700 text-teal-800"
                />
                <span>พิมพ์ทั้งชุด “ต้นฉบับ” และ “สำเนา”</span>
              </label>

              <label className="flex items-center gap-2 font-semibold text-teal-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAttachments}
                  onChange={(e) => setIncludeAttachments(e.target.checked)}
                  className="h-4 w-4 rounded border-teal-700 text-teal-800"
                />
                <span>ต่อท้ายเอกสารแนบ 4 ชุด (A4 ต่อแผ่น · PDF หลายหน้าแสดงเรียงต่อกัน)</span>
              </label>
            </div>
                  </motion.div>
                </>
              )}
            </aside>
          )}

          {/* Right Live A4 Contract Preview */}
          <div className="min-w-0 w-full flex-1 print:w-full transition-all duration-300">
            <div
              className={`contract-sheet mx-auto w-full rounded-2xl bg-white p-6 shadow-xl sm:p-12 transition-[max-width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] print:max-w-full print:rounded-none print:p-0 print:shadow-none ${
                asideCollapsed || asideHidden ? 'max-w-[1160px]' : 'max-w-[210mm]'
              }`}
            >
              <ContractDocumentSet label="ต้นฉบับ" fields={fields} fieldStyles={fieldStyles} />

              {includeCopy && (
                <div className="contract-page-break mt-14 border-t-2 border-dashed border-slate-300 pt-10 print:mt-0 print:border-none print:pt-0">
                  <ContractDocumentSet label="สำเนา" fields={fields} fieldStyles={fieldStyles} />
                </div>
              )}

              {includeAttachments &&
                attachments.flatMap((item, idx) => {
                  if (item.status === 'ready' && item.imageUrls.length > 0) {
                    return item.imageUrls.map((imgUrl, pageIdx) => (
                      <section
                        key={`${item.slotKey}-p${pageIdx}`}
                        className="contract-page-break contract-attachment-page mt-14 border-t-2 border-dashed border-slate-300 pt-10 print:mt-0 print:border-none print:pt-0"
                      >
                        <div className="font-contract flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5 text-black">
                          <h3 className="text-[20px] font-bold">
                            เอกสารแนบแผ่นที่ {idx + 1} : {item.label}
                            {item.imageUrls.length > 1
                              ? ` (หน้า ${pageIdx + 1}/${item.imageUrls.length})`
                              : ''}
                          </h3>
                          <span className="text-[16px]">
                            ผู้รับจ้าง: {fields.contractorName} ({applicant.applicationId})
                          </span>
                        </div>

                        <div className="mt-4 flex h-[230mm] flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 p-3 print:mt-3 print:h-[230mm] print:rounded-none print:border-none print:bg-transparent print:p-0">
                          <img
                            src={imgUrl}
                            alt={`${item.label} หน้า ${pageIdx + 1}`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      </section>
                    ));
                  }

                  return (
                    <section
                      key={item.slotKey}
                      className="contract-page-break contract-attachment-page mt-14 border-t-2 border-dashed border-slate-300 pt-10 print:mt-0 print:border-none print:pt-0"
                    >
                      <div className="font-contract flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-1.5 text-black">
                        <h3 className="text-[20px] font-bold">
                          เอกสารแนบแผ่นที่ {idx + 1} : {item.label}
                        </h3>
                        <span className="text-[16px]">
                          ผู้รับจ้าง: {fields.contractorName} ({applicant.applicationId})
                        </span>
                      </div>

                      <div className="mt-4 flex h-[230mm] flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 p-3 print:mt-3 print:h-[230mm] print:rounded-none print:border-none print:bg-transparent print:p-0">
                        {item.status === 'loading' ? (
                          <div className="no-print flex flex-col items-center gap-2 text-sm text-teal-900/70">
                            <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
                            <span>กำลังโหลดเอกสาร {item.label}...</span>
                          </div>
                        ) : (
                          <div className="font-contract max-w-md rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center text-[18px] text-slate-700">
                            <p className="font-bold">{item.label}</p>
                            <p className="mt-1 text-[16px] text-slate-500">
                              {item.status === 'missing'
                                ? 'ผู้สมัครยังไม่ได้แนบเอกสารรายการนี้'
                                : `ไม่พบไฟล์เอกสารต้นฉบับในระบบ${item.fileName ? ` (${item.fileName})` : ''}`}
                            </p>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
