import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Printer, Search } from 'lucide-react';
import {
  trackApplicationApi,
  type TrackedApplicationResult,
} from '../utils/apiClient.ts';
import {
  RECRUITMENT_FLOW_STEPS,
  formatThaiDateTime,
  getApplicationStatusStyle,
  getRecruitmentFlowStepIndex,
} from '../utils/applicationHelpers.ts';
import { PrintableApplicationSheet } from './PrintableApplicationSheet.tsx';

interface StatusTrackerViewProps {
  initialCode?: string;
}

export function StatusTrackerView({ initialCode = '' }: StatusTrackerViewProps) {
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackedApplicationResult | null>(null);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!code.trim() || !phone.trim()) {
      setError('กรุณากรอกเลขที่ใบสมัครอ้างอิงและเบอร์โทรศัพท์มือถือที่ใช้สมัคร');
      return;
    }

    setLoading(true);
    try {
      const found = await trackApplicationApi(code, phone);
      setResult(found);
    } catch (err) {
      let msg = 'ไม่สามารถเชื่อมต่อระบบตรวจสอบสถานะได้ในขณะนี้';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          msg = parsed?.error
            ? 'ไม่สามารถเข้าถึงสถานะใบสมัครจากระบบฐานข้อมูลได้ในขณะนี้'
            : err.message;
        } catch {
          msg = err.message;
        }
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-3.5 py-5 sm:px-6 sm:py-10">
      <section className="no-print glass-panel rounded-3xl p-5 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-teal-950">
          ติดตามสถานะใบสมัครพยาบาลวิชาชีพ ประจำปี 2570
        </h1>
        <p className="mt-1.5 text-sm text-teal-900/75">
          กรอกเลขที่ใบสมัครอ้างอิง (เช่น MPV-2570-0001-XXX) และเบอร์โทรศัพท์มือถือที่ใช้ลงทะเบียนเพื่อตรวจสอบสถานะและพิมพ์ใบสมัครซ้ำ
        </p>

        <form onSubmit={handleSearch} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label htmlFor="trackCode" className="block text-sm font-semibold text-teal-950">
              เลขที่ใบสมัครอ้างอิง
            </label>
            <input
              id="trackCode"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="MPV-2570-0001-XXX"
              className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm font-mono text-teal-950 uppercase placeholder:normal-case placeholder:font-sans"
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="trackPhone" className="block text-sm font-semibold text-teal-950">
              เบอร์โทรศัพท์มือถือ
            </label>
            <input
              id="trackPhone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0812345678"
              className="glass-input mt-1.5 w-full min-h-[44px] rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums text-teal-950 placeholder:font-sans"
            />
          </div>

          <div className="flex items-end sm:col-span-3">
            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-900 disabled:opacity-60 cursor-pointer"
            >
              <Search className={`h-4 w-4 ${loading ? 'animate-pulse' : ''}`} />
              <span>{loading ? 'กำลังค้นหา...' : 'ตรวจสอบสถานะ'}</span>
            </motion.button>
          </div>
        </form>

        <AnimatePresence>
          {error && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="animate-error-shake mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <AnimatePresence mode="wait">
        {result && (
          <motion.div
            key={result.applicationId}
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 space-y-6 print:!transform-none print:!opacity-100"
          >
            <div className="no-print glass-panel rounded-3xl p-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-teal-800">
                      สถานะปัจจุบันของใบสมัคร{' '}
                      <span className="font-mono font-semibold">{result.applicationId}</span>
                    </p>
                    <p className="mt-1 text-xs text-teal-900/75 tabular-nums">
                      ยื่นสมัครเมื่อ {formatThaiDateTime(result.submittedAt)}
                    </p>
                  </div>

                  {!result.statusOnly && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="btn-lift inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-900 cursor-pointer"
                    >
                      <Printer className="h-4 w-4" />
                      <span>พิมพ์ใบสมัคร</span>
                    </button>
                  )}
                </div>

                {/* 4-Stage Recruitment Flow Progress */}
                {(() => {
                  const activeStepIndex = getRecruitmentFlowStepIndex(result.status);
                  return (
                    <div className="rounded-2xl border border-teal-900/10 bg-white/70 px-4 py-4 sm:px-6">
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-4 sm:gap-0">
                        {RECRUITMENT_FLOW_STEPS.map((stepLabel, idx) => {
                          const isCompleted = activeStepIndex > idx;
                          const isCurrent = activeStepIndex === idx;
                          const stepStyle = getApplicationStatusStyle(stepLabel);

                          return (
                            <div
                              key={stepLabel}
                              className="relative flex items-start gap-3 sm:flex-col sm:items-center sm:gap-2 sm:px-2 sm:text-center"
                            >
                              {/* Vertical connector on mobile */}
                              {idx < RECRUITMENT_FLOW_STEPS.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute top-8 left-4 h-[calc(100%-0.5rem)] w-0.5 sm:hidden ${
                                    isCompleted ? 'bg-teal-600' : 'bg-teal-900/15'
                                  }`}
                                />
                              )}

                              {/* Horizontal connector lines on sm+ */}
                              {idx > 0 && (
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute top-4 right-1/2 hidden h-0.5 w-1/2 sm:block ${
                                    activeStepIndex >= idx ? 'bg-teal-600' : 'bg-teal-900/15'
                                  }`}
                                />
                              )}
                              {idx < RECRUITMENT_FLOW_STEPS.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute top-4 left-1/2 hidden h-0.5 w-1/2 sm:block ${
                                    isCompleted ? 'bg-teal-600' : 'bg-teal-900/15'
                                  }`}
                                />
                              )}

                              <span
                                className={`relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors ${
                                  isCompleted
                                    ? 'bg-teal-700 text-white shadow-xs'
                                    : isCurrent
                                    ? `${stepStyle.dot} text-white ring-4 ring-teal-500/20 shadow-sm`
                                    : 'border border-teal-900/20 bg-white text-teal-900/60'
                                }`}
                              >
                                {isCompleted ? (
                                  <Check className="h-4 w-4" strokeWidth={2.5} />
                                ) : (
                                  idx + 1
                                )}
                              </span>

                              <div className="min-w-0 pt-0.5 sm:pt-0">
                                <p
                                  className={`text-xs leading-snug ${
                                    isCurrent
                                      ? 'font-bold text-teal-950'
                                      : isCompleted
                                      ? 'font-semibold text-teal-900'
                                      : 'font-medium text-teal-900/65'
                                  }`}
                                >
                                  {stepLabel}
                                </p>
                                {isCurrent && (
                                  <span
                                    className={`mt-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${stepStyle.badge}`}
                                  >
                                    ขั้นตอนปัจจุบัน
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {result.hrNote && (
                  <p className="rounded-xl bg-teal-900/5 px-3.5 py-2.5 text-sm text-teal-950">
                    หมายเหตุจากเจ้าหน้าที่ HR: {result.hrNote}
                  </p>
                )}
              </div>
            </div>

            {!result.statusOnly && (
              <PrintableApplicationSheet
                data={result}
                applicationId={result.applicationId}
                submittedAt={result.submittedAt}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
