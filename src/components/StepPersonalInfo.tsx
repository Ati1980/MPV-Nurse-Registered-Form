import { useState } from 'react';
import type { PersonalInformation, TitlePrefix, ValidationErrors } from '../types/application.ts';
import {
  calculateAgeFromDob,
  sanitizeDigitsOnly,
  sanitizeThaiOnly,
} from '../utils/applicationHelpers.ts';

interface StepPersonalInfoProps {
  personalInfo: PersonalInformation;
  errors: ValidationErrors;
  onChange: (updated: PersonalInformation) => void;
}

const TITLE_OPTIONS: TitlePrefix[] = ['นาย (Mr.)', 'นาง (Mrs.)', 'นางสาว (Ms.)'];

const THAI_ONLY_FIELDS = new Set<keyof PersonalInformation>([
  'fullNameTh',
  'nationality',
]);

const DIGITS_ONLY_FIELDS = new Set<keyof PersonalInformation>([
  'mobileNumber',
  'idCardOrPassport',
]);

export function StepPersonalInfo({
  personalInfo,
  errors,
  onChange,
}: StepPersonalInfoProps) {
  const [fieldHint, setFieldHint] = useState<{ field: string; message: string } | null>(null);
  const [idCardBlurred, setIdCardBlurred] = useState(false);

  const updateField = <K extends keyof PersonalInformation>(
    key: K,
    value: PersonalInformation[K]
  ) => {
    let nextValue = value;

    if (THAI_ONLY_FIELDS.has(key) && typeof value === 'string') {
      const sanitized = sanitizeThaiOnly(value);
      if (sanitized !== value) {
        setFieldHint({
          field: String(key),
          message: 'กรุณากรอกเป็นภาษาไทยเท่านั้น และห้ามใส่ตัวเลข',
        });
      } else if (fieldHint?.field === String(key)) {
        setFieldHint(null);
      }
      nextValue = sanitized as PersonalInformation[K];
    } else if (DIGITS_ONLY_FIELDS.has(key) && typeof value === 'string') {
      const digitsOnly = sanitizeDigitsOnly(value);
      const isIdCard = key === 'idCardOrPassport';
      const sanitized = isIdCard ? digitsOnly.slice(0, 13) : digitsOnly;
      if (digitsOnly !== value) {
        setFieldHint({
          field: String(key),
          message: isIdCard
            ? 'กรุณากรอกเป็นตัวเลข 13 หลักเท่านั้น (0-9)'
            : 'กรุณากรอกเป็นตัวเลขเท่านั้น (0-9)',
        });
      } else if (isIdCard && digitsOnly.length > 13) {
        setFieldHint({
          field: String(key),
          message: 'กรอกได้สูงสุด 13 หลักเท่านั้น',
        });
      } else if (fieldHint?.field === String(key)) {
        setFieldHint(null);
      }
      nextValue = sanitized as PersonalInformation[K];
    }

    const next: PersonalInformation = {
      ...personalInfo,
      [key]: nextValue,
    };

    if (key === 'dateOfBirth' && typeof nextValue === 'string') {
      next.age = calculateAgeFromDob(nextValue);
    }

    if (next.sameAsPermanent) {
      if (key === 'permanentAddress') {
        next.presentAddress = nextValue as string;
      }
    }

    onChange(next);
  };

  const handleToggleSameAddress = (checked: boolean) => {
    onChange({
      ...personalInfo,
      sameAsPermanent: checked,
      presentAddress: checked ? personalInfo.permanentAddress : personalInfo.presentAddress,
    });
  };

  const renderError = (key: string) => {
    if (!errors[key]) return null;
    return <p className="animate-fade-slide-down mt-1.5 text-xs font-medium text-rose-700">{errors[key]}</p>;
  };

  const renderFieldHint = (field: keyof PersonalInformation) => {
    if (fieldHint?.field !== String(field)) return null;
    return (
      <p className="animate-fade-slide-down mt-1 text-xs font-medium text-amber-800">
        {fieldHint.message}
      </p>
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-teal-900/10 pb-4">
        <h2 className="font-display text-xl font-semibold text-teal-950 sm:text-2xl">
          1. ข้อมูลส่วนตัว (Personal Information)
        </h2>
        <p className="mt-1 text-sm text-teal-900/75">
          กรุณากรอกข้อมูลส่วนตัวให้ตรงตามบัตรประจำตัวประชาชนและเอกสารราชการ ช่องที่มีเครื่องหมาย * จำเป็นต้องกรอก
        </p>
      </div>

      {/* คำนำหน้า (Title) */}
      <div>
        <label className="block text-sm font-semibold text-teal-950">
          คำนำหน้า (Title) <span className="text-rose-600">*</span>
        </label>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {TITLE_OPTIONS.map((option) => {
            const selected = personalInfo.title === option;
            return (
              <label
                key={option}
                className={`btn-lift flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium ${
                  selected
                    ? 'border-teal-700 bg-teal-800/10 text-teal-950 shadow-sm'
                    : 'border-teal-900/15 bg-white/75 text-teal-900 hover:bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="titlePrefix"
                  value={option}
                  checked={selected}
                  onChange={() => updateField('title', option)}
                  className="h-4 w-4 accent-teal-800"
                />
                <span>{option}</span>
              </label>
            );
          })}
        </div>
        {renderError('personalInfo.title')}
      </div>

      {/* Thai Name & Nickname */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label htmlFor="fullNameTh" className="block text-sm font-semibold text-teal-950">
            ชื่อ - นามสกุลภาษาไทย <span className="text-rose-600">*</span>
          </label>
          <input
            id="fullNameTh"
            type="text"
            lang="th"
            value={personalInfo.fullNameTh}
            onChange={(e) => updateField('fullNameTh', e.target.value)}
            placeholder="เช่น สุภาพร ใจดี"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
          />
          {renderFieldHint('fullNameTh')}
          {renderError('personalInfo.fullNameTh')}
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="nicknameTh" className="block text-sm font-semibold text-teal-950">
            ชื่อเล่น (Nickname) <span className="text-rose-600">*</span>
          </label>
          <input
            id="nicknameTh"
            type="text"
            value={personalInfo.nicknameTh}
            onChange={(e) => updateField('nicknameTh', e.target.value)}
            placeholder="เช่น แนน"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
          />
          {renderError('personalInfo.nicknameTh')}
        </div>
      </div>

      {/* DOB, Age, Nationality */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <label htmlFor="dateOfBirth" className="block text-sm font-semibold text-teal-950">
            วัน/เดือน/ปีเกิด (Date of Birth) <span className="text-rose-600">*</span>
          </label>
          <input
            id="dateOfBirth"
            type="date"
            value={personalInfo.dateOfBirth}
            onChange={(e) => updateField('dateOfBirth', e.target.value)}
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 tabular-nums"
          />
          {renderError('personalInfo.dateOfBirth')}
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="age" className="block text-sm font-semibold text-teal-950">
            อายุ (Age) <span className="text-rose-600">*</span>
          </label>
          <input
            id="age"
            type="number"
            min={0}
            max={120}
            value={personalInfo.age}
            onChange={(e) => updateField('age', e.target.value)}
            placeholder="อัตโนมัติ"
            className={`glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 tabular-nums transition-colors ${
              personalInfo.dateOfBirth && personalInfo.age ? 'bg-teal-50/75 font-semibold' : ''
            }`}
          />
          {renderError('personalInfo.age')}
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="nationality" className="block text-sm font-semibold text-teal-950">
            สัญชาติ (Nationality) <span className="text-rose-600">*</span>
          </label>
          <input
            id="nationality"
            type="text"
            lang="th"
            value={personalInfo.nationality}
            onChange={(e) => updateField('nationality', e.target.value)}
            placeholder="เช่น ไทย (ภาษาไทยเท่านั้น)"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
          />
          {renderFieldHint('nationality')}
          {renderError('personalInfo.nationality')}
        </div>
      </div>

      {/* Mobile, Line ID, ID Card, Current Workplace */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="mobileNumber" className="block text-sm font-semibold text-teal-950">
            เบอร์มือถือ (Mobile Number) <span className="text-rose-600">*</span>
          </label>
          <input
            id="mobileNumber"
            type="tel"
            inputMode="numeric"
            pattern="[0-9]*"
            value={personalInfo.mobileNumber}
            onChange={(e) => updateField('mobileNumber', e.target.value)}
            placeholder="0812345678"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 font-mono tabular-nums placeholder:font-sans placeholder:text-teal-900/40"
          />
          {renderFieldHint('mobileNumber')}
          {renderError('personalInfo.mobileNumber')}
        </div>

        <div>
          <label htmlFor="lineId" className="block text-sm font-semibold text-teal-950">
            ไลน์ ID (Line ID) <span className="text-xs font-normal text-teal-900/65">(Optional)</span>
          </label>
          <input
            id="lineId"
            type="text"
            value={personalInfo.lineId}
            onChange={(e) => updateField('lineId', e.target.value)}
            placeholder="เช่น nurse_nan หรือเบอร์โทรที่ผูก Line"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
          />
          {renderError('personalInfo.lineId')}
        </div>

        <div>
          <label htmlFor="idCardOrPassport" className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold text-teal-950">
            <span>
              เลขที่บัตรประชาชน (ID Card No. / Passport) <span className="text-rose-600">*</span>
            </span>
            <span
              className={`font-mono text-xs tabular-nums ${
                personalInfo.idCardOrPassport.length === 13
                  ? 'text-emerald-700'
                  : personalInfo.idCardOrPassport.length > 0
                  ? 'text-amber-700'
                  : 'text-teal-900/55'
              }`}
            >
              {personalInfo.idCardOrPassport.length}/13 หลัก
            </span>
          </label>
          <input
            id="idCardOrPassport"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{13}"
            minLength={13}
            maxLength={13}
            value={personalInfo.idCardOrPassport}
            onChange={(e) => {
              if (idCardBlurred) setIdCardBlurred(false);
              updateField('idCardOrPassport', e.target.value);
            }}
            onBlur={() => setIdCardBlurred(true)}
            onKeyDown={(e) => {
              if (e.ctrlKey || e.metaKey || e.altKey) return;
              if (
                e.key.length === 1 &&
                !/^[0-9]$/.test(e.key)
              ) {
                e.preventDefault();
                setFieldHint({
                  field: 'idCardOrPassport',
                  message: 'กรุณากรอกเป็นตัวเลข 13 หลักเท่านั้น (0-9)',
                });
              }
            }}
            placeholder="เลขประจำตัวประชาชน 13 หลัก หรือ Passport"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 font-mono tabular-nums placeholder:font-sans placeholder:text-teal-900/40"
          />
          {renderFieldHint('idCardOrPassport')}
          {!errors['personalInfo.idCardOrPassport'] &&
            idCardBlurred &&
            personalInfo.idCardOrPassport.length > 0 &&
            personalInfo.idCardOrPassport.length !== 13 && (
              <p className="animate-fade-slide-down mt-1.5 text-xs font-medium text-rose-700">
                กรุณากรอกตัวเลขให้ครบ 13 หลัก (ปัจจุบันกรอกแล้ว {personalInfo.idCardOrPassport.length} หลัก)
              </p>
            )}
          {renderError('personalInfo.idCardOrPassport')}
        </div>

        <div>
          <label htmlFor="currentWorkplace" className="block text-sm font-semibold text-teal-950">
            สถานที่ทำงานปัจจุบัน (Current Workplace) <span className="text-rose-600">*</span>
          </label>
          <input
            id="currentWorkplace"
            type="text"
            value={personalInfo.currentWorkplace || ''}
            onChange={(e) => updateField('currentWorkplace', e.target.value)}
            placeholder="เช่น โรงพยาบาลหนองเรือ / คลินิก... (หากไม่ได้ทำงานระบุ -)"
            className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
          />
          {renderError('personalInfo.currentWorkplace')}
        </div>
      </div>

      {/* Permanent Address */}
      <div className="space-y-4 border-t border-teal-900/10 pt-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-12">
            <label htmlFor="permanentAddress" className="block text-sm font-semibold text-teal-950">
              ที่อยู่ตามทะเบียนบ้าน (Permanent Address) <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="permanentAddress"
              rows={2}
              value={personalInfo.permanentAddress}
              onChange={(e) => updateField('permanentAddress', e.target.value)}
              placeholder="บ้านเลขที่ หมู่ ซอย ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์"
              className="glass-input mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40"
            />
            {renderError('personalInfo.permanentAddress')}
          </div>
        </div>

        {/* Present Address + Same as permanent checkbox */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="presentAddress" className="block text-sm font-semibold text-teal-950">
              ที่อยู่ปัจจุบัน (Present Address) <span className="text-rose-600">*</span>
            </label>

            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-teal-900 hover:bg-teal-900/5">
              <input
                type="checkbox"
                checked={personalInfo.sameAsPermanent}
                onChange={(e) => handleToggleSameAddress(e.target.checked)}
                className="h-4 w-4 rounded accent-teal-800"
              />
              <span>เหมือนที่อยู่ตามทะเบียนบ้าน (Same as permanent address)</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-12">
              <textarea
                id="presentAddress"
                rows={2}
                value={personalInfo.presentAddress}
                disabled={personalInfo.sameAsPermanent}
                onChange={(e) => updateField('presentAddress', e.target.value)}
                placeholder="บ้านเลขที่ หมู่ ซอย ถนน ตำบล/แขวง อำเภอ/เขต จังหวัด รหัสไปรษณีย์"
                className={`glass-input w-full rounded-xl px-3.5 py-2.5 text-sm text-teal-950 placeholder:text-teal-900/40 ${
                  personalInfo.sameAsPermanent ? 'opacity-70 bg-teal-50/70' : ''
                }`}
              />
              {renderError('personalInfo.presentAddress')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
