import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArchiveRestore,
  Check,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderDown,
  Loader2,
  LogOut,
  Printer,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../supabase.ts';
import type {
  ApplicationStatus,
  SubmittedApplicationRecord,
  UploadedDocumentItem,
} from '../types/application.ts';
import {
  attachMissingApplicationFileApi,
  backupApplicationBeforeDeleteApi,
  deleteApplicationApi,
  fetchCloudApplicationsApi,
  getStoredHrPin,
  listApplicationsApi,
  listDeletedBackupsApi,
  removeDeletedBackupApi,
  resolveApplicationFileApi,
  restoreDeletedApplicationApi,
  syncLocalApplicationToCloudApi,
  updateApplicationStatusApi,
  type DeletedApplicationBackup,
} from '../utils/apiClient.ts';
import {
  RECRUITMENT_FLOW_STEPS,
  formatBytes,
  formatThaiDateTime,
  getApplicationStatusStyle,
  getRecruitmentFlowStepIndex,
} from '../utils/applicationHelpers.ts';
import {
  downloadApplicationAndAttachmentsZip,
  downloadSingleAttachmentFile,
} from '../utils/applicationExport.ts';
import { exportApplicantsListToExcel } from '../utils/applicantsExcelExport.ts';
import { renderPdfBlobToImageUrls } from '../utils/pdfRenderHelper.ts';
import { ContractPrintModal } from './ContractPrintModal.tsx';
import { PrintableApplicationSheet } from './PrintableApplicationSheet.tsx';

const HR_SELECTED_ID_STORAGE_KEY = 'mpv_hr_selected_id_v1';

const STATUS_OPTIONS: ApplicationStatus[] = [
  'ได้รับใบสมัครแล้ว',
  'อยู่ระหว่างตรวจสอบเอกสาร',
  'ผ่านการคัดกรองเบื้องต้น',
  'นัดหมายทำสัญญาจ้าง',
];

interface HrReviewViewProps {
  onLogout: () => void;
}

export function HrReviewView({ onLogout }: HrReviewViewProps) {
  const [localApplications, setLocalApplications] = useState<SubmittedApplicationRecord[]>([]);
  const [cloudApplications, setCloudApplications] = useState<SubmittedApplicationRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(HR_SELECTED_ID_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [contractModalOpen, setContractModalOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SubmittedApplicationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [deletedBackups, setDeletedBackups] = useState<DeletedApplicationBackup[]>([]);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [previewState, setPreviewState] = useState<{
    doc: UploadedDocumentItem;
    loading: boolean;
    uploadingRecovery?: boolean;
    objectUrl: string | null;
    pdfPageUrls: string[];
    mimeType: string;
    error: string | null;
  } | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const [syncingLocal, setSyncingLocal] = useState(false);
  const [cloudSyncedOnce, setCloudSyncedOnce] = useState(false);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    const hrPin = getStoredHrPin();
    try {
      const [localList, cloudList, backupsList] = await Promise.all([
        listApplicationsApi(),
        isSupabaseConfigured && hrPin ? fetchCloudApplicationsApi(hrPin) : Promise.resolve(null),
        listDeletedBackupsApi(),
      ]);
      setLocalApplications(localList);
      setDeletedBackups(backupsList);
      if (cloudList !== null) {
        setCloudApplications(cloudList);
        setCloudSyncedOnce(true);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_HR_PIN') {
        onLogout();
        return;
      }
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการโหลดข้อมูล');
    } finally {
      setLoading(false);
    }
  }, [onLogout]);

  useEffect(() => {
    void fetchApplications();
  }, [fetchApplications]);

  // Periodically refresh Supabase cloud records so submissions from other devices appear automatically
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const intervalId = window.setInterval(() => {
      const hrPin = getStoredHrPin();
      if (!hrPin) return;
      void fetchCloudApplicationsApi(hrPin)
        .then((cloudList) => {
          setCloudApplications(cloudList);
          setCloudSyncedOnce(true);
        })
        .catch(() => {
          // Ignore background poll error
        });
    }, 20_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const cloudIdSet = useMemo(
    () => new Set(cloudApplications.map((c) => c.applicationId)),
    [cloudApplications]
  );

  const localOnlyApplications = useMemo(
    () =>
      isSupabaseConfigured && cloudSyncedOnce
        ? localApplications.filter((local) => !cloudIdSet.has(local.applicationId))
        : [],
    [cloudSyncedOnce, localApplications, cloudIdSet]
  );

  const handleSyncLocalToCloud = async () => {
    if (localOnlyApplications.length === 0) return;
    setSyncingLocal(true);
    setError(null);
    try {
      for (const rec of localOnlyApplications) {
        await syncLocalApplicationToCloudApi(rec);
      }
      const freshCloud = await fetchCloudApplicationsApi();
      setCloudApplications(freshCloud);
    } catch {
      setError('ไม่สามารถซิงค์ข้อมูลบางรายการขึ้น Supabase ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSyncingLocal(false);
    }
  };

  const applications = useMemo(() => {
    const byId = new Map<string, SubmittedApplicationRecord>();
    for (const local of localApplications) {
      byId.set(local.applicationId, local);
    }
    for (const cloud of cloudApplications) {
      const existing = byId.get(cloud.applicationId);
      if (existing) {
        const mergedDocs = cloud.documents.map((cd) => {
          const matched = existing.documents.find((ld) => ld.id === cd.id);
          return matched
            ? { ...cd, fileUrl: cd.fileUrl || matched.fileUrl, dataUrl: matched.dataUrl }
            : cd;
        });
        byId.set(cloud.applicationId, { ...cloud, documents: mergedDocs });
      } else {
        byId.set(cloud.applicationId, cloud);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );
  }, [localApplications, cloudApplications]);

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of applications) {
      const normalized = (app.personalInfo.fullNameTh || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
      if (!normalized) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [name, count] of counts.entries()) {
      if (count > 1) dups.add(name);
    }
    return dups;
  }, [applications]);

  const lastSyncedNoteAppIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (applications.length === 0) {
      lastSyncedNoteAppIdRef.current = null;
      setNoteDraft('');
      return;
    }
    const existingSelected = selectedId
      ? applications.find((a) => a.applicationId === selectedId)
      : null;
    if (existingSelected) {
      if (lastSyncedNoteAppIdRef.current !== existingSelected.applicationId) {
        lastSyncedNoteAppIdRef.current = existingSelected.applicationId;
        setNoteDraft(existingSelected.hrNote || '');
      }
      return;
    }
    const first = applications[0];
    lastSyncedNoteAppIdRef.current = first.applicationId;
    setSelectedId(first.applicationId);
    setNoteDraft(first.hrNote || '');
    try {
      sessionStorage.setItem(HR_SELECTED_ID_STORAGE_KEY, first.applicationId);
    } catch {
      // Ignore storage error
    }
  }, [applications, selectedId]);

  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  const selectedApp =
    applications.find((a) => a.applicationId === selectedId) ?? applications[0] ?? null;

  const stageCounts = useMemo(() => {
    const counts = [0, 0, 0, 0];
    for (const app of applications) {
      const idx = getRecruitmentFlowStepIndex(app.status);
      counts[idx] += 1;
    }
    return counts;
  }, [applications]);

  const selectedStageIndex = selectedApp
    ? getRecruitmentFlowStepIndex(selectedApp.status)
    : -1;

  const handleSelectApp = (app: SubmittedApplicationRecord) => {
    setSelectedId(app.applicationId);
    setNoteDraft(app.hrNote || '');
    try {
      sessionStorage.setItem(HR_SELECTED_ID_STORAGE_KEY, app.applicationId);
    } catch {
      // Ignore storage error
    }
  };

  const closePreviewModal = () => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPreviewState(null);
  };

  const handleOpenAttachment = async (appId: string, docItem: UploadedDocumentItem) => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPreviewState({
      doc: docItem,
      loading: true,
      objectUrl: null,
      pdfPageUrls: [],
      mimeType: docItem.mimeType,
      error: null,
    });

    try {
      const resolved = await resolveApplicationFileApi(appId, docItem);
      if (!resolved) {
        setPreviewState({
          doc: docItem,
          loading: false,
          objectUrl: null,
          pdfPageUrls: [],
          mimeType: docItem.mimeType,
          error:
            'ไม่พบไฟล์เอกสารต้นฉบับในระบบ (อาจเป็นใบสมัครที่ส่งก่อนเชื่อมต่อคลาวด์ หรือไฟล์ถูกล้างจากเซิร์ฟเวอร์ชั่วคราว)',
        });
        return;
      }
      activeObjectUrlRef.current = resolved.objectUrl;
      const isPdf =
        resolved.mimeType.includes('pdf') || docItem.fileName.toLowerCase().endsWith('.pdf');
      let pdfPageUrls: string[] = [];
      if (isPdf) {
        try {
          pdfPageUrls = await renderPdfBlobToImageUrls(resolved.objectUrl);
        } catch {
          pdfPageUrls = [];
        }
      }
      setPreviewState({
        doc: docItem,
        loading: false,
        objectUrl: resolved.objectUrl,
        pdfPageUrls,
        mimeType: resolved.mimeType,
        error: null,
      });
    } catch {
      setPreviewState({
        doc: docItem,
        loading: false,
        objectUrl: null,
        pdfPageUrls: [],
        mimeType: docItem.mimeType,
        error: 'ไม่สามารถโหลดไฟล์เอกสารได้ กรุณาลองใหม่อีกครั้ง',
      });
    }
  };

  const handleRecoverMissingFile = async (
    appId: string,
    docItem: UploadedDocumentItem,
    file: File | undefined
  ) => {
    if (!file) return;
    setPreviewState((prev) =>
      prev ? { ...prev, uploadingRecovery: true, error: null } : prev
    );
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
        reader.readAsDataURL(file);
      });
      await attachMissingApplicationFileApi(
        appId,
        docItem,
        dataUrl,
        file.type || docItem.mimeType,
        file.size
      );
      await handleOpenAttachment(appId, docItem);
    } catch (err) {
      setPreviewState({
        doc: docItem,
        loading: false,
        uploadingRecovery: false,
        objectUrl: null,
        pdfPageUrls: [],
        mimeType: docItem.mimeType,
        error:
          err instanceof Error && err.message
            ? err.message
            : 'ไม่สามารถอัปโหลดไฟล์เข้า Supabase ได้ กรุณาลองใหม่อีกครั้ง',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    const targetRecord = deleteTarget;
    const targetId = targetRecord.applicationId;
    try {
      const backup = await backupApplicationBeforeDeleteApi(targetRecord);
      setDeletedBackups((prev) => [
        backup,
        ...prev.filter((item) => item.applicationId !== backup.applicationId),
      ]);

      await deleteApplicationApi(
        targetId,
        (targetRecord.documents || []).map((d) => d.id)
      );

      const remaining = applications.filter((item) => item.applicationId !== targetId);
      setLocalApplications((prev) => prev.filter((item) => item.applicationId !== targetId));
      setCloudApplications((prev) => prev.filter((item) => item.applicationId !== targetId));

      if (selectedId === targetId || !remaining.some((item) => item.applicationId === selectedId)) {
        const nextSelected = remaining[0] ?? null;
        lastSyncedNoteAppIdRef.current = nextSelected?.applicationId ?? null;
        setSelectedId(nextSelected?.applicationId ?? null);
        setNoteDraft(nextSelected?.hrNote || '');
        try {
          if (nextSelected) {
            sessionStorage.setItem(HR_SELECTED_ID_STORAGE_KEY, nextSelected.applicationId);
          } else {
            sessionStorage.removeItem(HR_SELECTED_ID_STORAGE_KEY);
          }
        } catch {
          // Ignore storage error
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_HR_PIN') {
        onLogout();
        return;
      }
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบใบสมัครได้ กรุณาลองใหม่อีกครั้ง');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleRestoreBackup = async (backup: DeletedApplicationBackup) => {
    setRestoringId(backup.applicationId);
    setError(null);
    try {
      const restored = await restoreDeletedApplicationApi(backup);
      setLocalApplications((prev) => [
        restored,
        ...prev.filter((item) => item.applicationId !== restored.applicationId),
      ]);
      if (isSupabaseConfigured) {
        setCloudApplications((prev) => [
          restored,
          ...prev.filter((item) => item.applicationId !== restored.applicationId),
        ]);
      }

      const nextBackups = deletedBackups.filter(
        (b) => b.applicationId !== backup.applicationId
      );
      setDeletedBackups(nextBackups);

      lastSyncedNoteAppIdRef.current = restored.applicationId;
      setSelectedId(restored.applicationId);
      setNoteDraft(restored.hrNote || '');
      try {
        sessionStorage.setItem(HR_SELECTED_ID_STORAGE_KEY, restored.applicationId);
      } catch {
        // Ignore storage error
      }

      if (nextBackups.length === 0) {
        setRestoreModalOpen(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถกู้คืนข้อมูลใบสมัครได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handlePurgeBackup = async (applicationId: string) => {
    await removeDeletedBackupApi(applicationId);
    setDeletedBackups((prev) => prev.filter((b) => b.applicationId !== applicationId));
  };

  const handleDownloadAllZip = async () => {
    if (!selectedApp || downloadingZip) return;
    setDownloadingZip(true);
    setDownloadNotice(null);
    try {
      const summary = await downloadApplicationAndAttachmentsZip(selectedApp);
      if (summary.missingNames.length > 0) {
        setDownloadNotice(
          `ดาวน์โหลดใบสมัครและไฟล์แนบแล้ว ${summary.includedFiles}/${summary.totalFiles} ไฟล์ (ไม่พบต้นฉบับ: ${summary.missingNames.join(', ')})`
        );
      }
    } catch {
      setDownloadNotice('ไม่สามารถดาวน์โหลดไฟล์รวม (.zip) ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadSingleDoc = async (appId: string, docItem: UploadedDocumentItem) => {
    if (downloadingDocId) return;
    setDownloadingDocId(docItem.id);
    setDownloadNotice(null);
    try {
      const ok = await downloadSingleAttachmentFile(appId, docItem);
      if (!ok) {
        setDownloadNotice(`ไม่พบไฟล์ต้นฉบับ "${docItem.fileName}" สำหรับดาวน์โหลด`);
      }
    } catch {
      setDownloadNotice(`ไม่สามารถดาวน์โหลดไฟล์ "${docItem.fileName}" ได้`);
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleExportApplicantsExcel = async () => {
    if (applications.length === 0 || exportingExcel) return;
    setExportingExcel(true);
    setError(null);
    try {
      await exportApplicantsListToExcel(applications);
    } catch {
      setError('ไม่สามารถส่งออกรายชื่อผู้สมัครเป็นไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleUpdateStatus = async (status: ApplicationStatus) => {
    if (!selectedApp) return;
    setSavingStatus(true);
    setError(null);
    try {
      const updated = await updateApplicationStatusApi(
        selectedApp.applicationId,
        status,
        noteDraft
      );
      const nextNote = noteDraft.trim();
      setLocalApplications((prev) =>
        prev.map((item) =>
          item.applicationId === selectedApp.applicationId
            ? updated ?? { ...item, status, hrNote: nextNote }
            : item
        )
      );
      setCloudApplications((prev) =>
        prev.map((item) =>
          item.applicationId === selectedApp.applicationId
            ? { ...item, status, hrNote: nextNote }
            : item
        )
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_HR_PIN') {
        onLogout();
        return;
      }
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-10">
      <div className="no-print glass-panel rounded-3xl p-4 sm:p-8">
        <div className="space-y-4 border-b border-teal-900/10 pb-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-teal-950">
                ระบบตรวจสอบใบสมัครสำหรับเจ้าหน้าที่ HR
              </h1>
              <p className="mt-1 text-sm text-teal-900/75">
                ตำแหน่งพยาบาลวิชาชีพ โรงงานน้ำตาลมิตรภูเวียง ประจำปี 2570 · จำนวนผู้สมัครทั้งหมด{' '}
                <span className="font-mono font-semibold tabular-nums">{applications.length}</span> ราย
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {localOnlyApplications.length > 0 && (
                <button
                  type="button"
                  disabled={syncingLocal}
                  onClick={() => void handleSyncLocalToCloud()}
                  className="btn-lift inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-sky-700/25 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-950 hover:bg-sky-100 disabled:opacity-60 cursor-pointer"
                >
                  {syncingLocal ? (
                    <Loader2 className="h-4 w-4 animate-spin text-sky-800" />
                  ) : (
                    <Cloud className="h-4 w-4 text-sky-800" />
                  )}
                  <span>
                    {syncingLocal
                      ? 'กำลังซิงค์ขึ้น Supabase...'
                      : `ซิงค์ข้อมูลขึ้น Supabase (${localOnlyApplications.length} รายการ)`}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={applications.length === 0 || exportingExcel}
                onClick={() => void handleExportApplicantsExcel()}
                title="ดาวน์โหลดรายชื่อและข้อมูลผู้สมัครทั้งหมดเป็นไฟล์ Excel"
                className="btn-lift inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-700/25 bg-emerald-50/95 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
              >
                {exportingExcel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                )}
                <span>{exportingExcel ? 'กำลังสร้าง Excel...' : 'รายชื่อผู้สมัคร (Excel)'}</span>
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums leading-none">
                  {applications.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRestoreModalOpen(true)}
                title="ดูและกู้คืนข้อมูลใบสมัครที่ลบไว้"
                className="btn-lift inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-700/20 bg-amber-50/90 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <ArchiveRestore className="h-3.5 w-3.5 text-amber-700" />
                <span>กู้คืน</span>
                {deletedBackups.length > 0 && (
                  <span className="inline-flex min-w-[18px] items-center justify-center rounded-md bg-amber-700 px-1 py-0.5 text-[10px] font-bold text-white tabular-nums leading-none">
                    {deletedBackups.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => void fetchApplications()}
                className="btn-lift inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-teal-900/15 bg-white/80 px-4 py-2 text-sm font-medium text-teal-950 hover:bg-white cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>รีเฟรชรายการ</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="btn-lift inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-2 text-sm font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>

          {/* 4-Stage Recruitment Flow Progress (Full Width across all viewports) */}
          <div className="w-full rounded-2xl border border-teal-900/10 bg-white/65 px-4 py-3.5 sm:px-6">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-0">
              {RECRUITMENT_FLOW_STEPS.map((stepLabel, idx) => {
                const isCompleted = selectedStageIndex > idx;
                const isCurrent = selectedStageIndex === idx;
                const stepStyle = getApplicationStatusStyle(stepLabel);
                const count = stageCounts[idx] ?? 0;

                return (
                  <div
                    key={stepLabel}
                    className="relative flex items-start gap-2.5 md:flex-col md:items-center md:gap-1.5 md:px-2 md:text-center"
                  >
                    {/* Horizontal connector lines between steps on md+ */}
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute top-3.5 right-1/2 hidden h-0.5 w-1/2 md:block ${
                          selectedStageIndex >= idx ? 'bg-teal-600' : 'bg-teal-900/15'
                        }`}
                      />
                    )}
                    {idx < RECRUITMENT_FLOW_STEPS.length - 1 && (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute top-3.5 left-1/2 hidden h-0.5 w-1/2 md:block ${
                          selectedStageIndex > idx ? 'bg-teal-600' : 'bg-teal-900/15'
                        }`}
                      />
                    )}

                    {/* Step Node */}
                    <span
                      className={`relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors ${
                        isCompleted
                          ? 'bg-teal-700 text-white shadow-xs'
                          : isCurrent
                          ? `${stepStyle.dot} text-white ring-4 ring-teal-500/20 shadow-sm`
                          : 'border border-teal-900/20 bg-white text-teal-900/65'
                      }`}
                    >
                      {isCompleted ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : idx + 1}
                    </span>

                    <div className="min-w-0">
                      <p
                        className={`text-[11px] leading-snug sm:text-xs ${
                          isCurrent
                            ? 'font-bold text-teal-950'
                            : isCompleted
                            ? 'font-semibold text-teal-900'
                            : 'font-medium text-teal-900/70'
                        }`}
                      >
                        {stepLabel}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] font-semibold text-teal-800/80 tabular-nums">
                        {count} ราย
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {!isSupabaseConfigured && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-sm text-amber-950">
            <p className="font-bold">ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase คลาวด์</p>
            <p className="mt-1 text-xs text-amber-900/85">
              เพื่อดึงข้อมูลผู้สมัครข้ามเครื่องและข้ามเบราว์เซอร์โดยไม่ต้องล็อกอิน Gmail กรุณารันสคริปต์{' '}
              <span className="font-mono font-semibold">supabase/schema.sql</span> ใน Supabase SQL Editor แล้วตั้งค่า{' '}
              <span className="font-mono font-semibold">VITE_SUPABASE_URL</span> และ{' '}
              <span className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</span> ใน Environment Variables ของระบบ/Vercel จากนั้น Redeploy
            </p>
          </div>
        )}

        {loading && applications.length === 0 && (
          <p className="py-12 text-center text-sm text-teal-900/75">กำลังโหลดข้อมูลใบสมัคร...</p>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {!loading && applications.length === 0 && (
          <div className="py-12 text-center">
            <p className="text-base font-medium text-teal-950">ยังไม่มีใบสมัครที่ส่งเข้ามาในระบบ</p>
            <p className="mt-1 text-sm text-teal-900/70">
              เมื่อผู้สมัครยื่นใบสมัครออนไลน์ ข้อมูลและไฟล์เอกสารแนบจะแสดงที่นี่โดยอัตโนมัติ
            </p>
            {deletedBackups.length > 0 && (
              <button
                type="button"
                onClick={() => setRestoreModalOpen(true)}
                className="btn-lift mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-amber-700/25 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
              >
                <ArchiveRestore className="h-4 w-4 text-amber-700" />
                <span>กู้คืนข้อมูลใบสมัครที่ลบไว้ ({deletedBackups.length} รายการ)</span>
              </button>
            )}
          </div>
        )}

        {applications.length > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Applicant List (Scrollable when many cards) */}
            <div className="lg:col-span-4">
              <div className="custom-scrollbar max-h-[380px] space-y-2 overflow-y-auto overscroll-contain p-1 pr-2 lg:max-h-[540px]">
                {applications.map((app, index) => {
                  const active = selectedApp?.applicationId === app.applicationId;
                  const statusStyle = getApplicationStatusStyle(app.status);
                  const normalizedName = (app.personalInfo.fullNameTh || '')
                    .trim()
                    .replace(/\s+/g, ' ')
                    .toLowerCase();
                  const isDuplicate = Boolean(normalizedName && duplicateNameSet.has(normalizedName));

                  const cardToneClass = isDuplicate
                    ? active
                      ? 'border-rose-600 bg-rose-100 shadow-sm ring-1 ring-rose-500/40'
                      : 'border-rose-300 bg-rose-50/90 hover:bg-rose-100/80'
                    : active
                    ? 'border-teal-700 bg-white shadow-sm'
                    : 'border-teal-900/10 bg-white/65 hover:bg-white/95';

                  return (
                    <div
                      key={app.applicationId}
                      className={`interactive-card relative rounded-xl border transition-colors ${cardToneClass}`}
                    >
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(app)}
                        title="ลบใบสมัครนี้ (สำรองข้อมูลอัตโนมัติ)"
                        aria-label={`ลบใบสมัคร ${app.applicationId}`}
                        className="absolute top-2.5 left-2.5 z-10 inline-flex h-5 w-5 items-center justify-center rounded-md border border-rose-200 bg-rose-50/95 text-rose-600 transition-colors hover:border-rose-500 hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectApp(app)}
                        className="w-full rounded-xl py-2.5 pr-3 pl-9 text-left cursor-pointer"
                      >
                        {/* Row 1: Sequence + Application ID + Duplicate tag + Status */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md px-1 font-mono text-[11px] font-bold tabular-nums ${
                                isDuplicate
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-teal-900/10 text-teal-950'
                              }`}
                            >
                              {index + 1}
                            </span>
                            <span
                              className={`truncate font-mono text-[11px] font-semibold tabular-nums ${
                                isDuplicate ? 'text-rose-800' : 'text-teal-800'
                              }`}
                            >
                              {app.applicationId}
                            </span>
                            {isDuplicate && (
                              <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                                ชื่อซ้ำ
                              </span>
                            )}
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${statusStyle.badge}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                            <span>{app.status}</span>
                          </span>
                        </div>

                        {/* Row 2: Full Name + Nickname */}
                        <p
                          className={`font-display mt-1 truncate text-sm font-semibold leading-snug ${
                            isDuplicate ? 'text-rose-950' : 'text-teal-950'
                          }`}
                        >
                          {(app.personalInfo.title || '').replace(/\s*\([^)]*\)/g, '').trim()}{' '}
                          {app.personalInfo.fullNameTh}
                          {app.personalInfo.nicknameTh ? ` (${app.personalInfo.nicknameTh})` : ''}
                        </p>

                        {/* Row 3: Phone + Workplace */}
                        <p
                          className={`mt-0.5 truncate text-[11px] tabular-nums ${
                            isDuplicate ? 'text-rose-900/80' : 'text-teal-900/75'
                          }`}
                        >
                          โทร {app.personalInfo.mobileNumber}
                          {app.personalInfo.currentWorkplace
                            ? ` · ${app.personalInfo.currentWorkplace}`
                            : ''}
                        </p>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Selected Applicant Details & Status Controls */}
            {selectedApp && (
              <div
                key={selectedApp.applicationId}
                className="space-y-6 lg:col-span-8"
              >
                <div className="rounded-2xl border border-teal-900/12 bg-white/80 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-teal-800">อัปเดตผลการพิจารณาใบสมัคร</p>
                        <h2 className="font-display text-lg font-semibold text-teal-950">
                          {(selectedApp.personalInfo.title || '').replace(/\s*\([^)]*\)/g, '').trim()}{' '}
                          {selectedApp.personalInfo.fullNameTh}
                        </h2>
                        <p className="text-xs text-teal-900/70 tabular-nums">
                          ยื่นเมื่อ {formatThaiDateTime(selectedApp.submittedAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setContractModalOpen(true)}
                          className="btn-lift inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-teal-700/25 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer"
                        >
                          <ScrollText className="h-4 w-4 text-teal-800" />
                          <span>พิมพ์สัญญา</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="btn-lift inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-teal-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-teal-950 hover:bg-teal-50 cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                          <span>พิมพ์ใบสมัคร</span>
                        </button>

                        <button
                          type="button"
                          disabled={downloadingZip}
                          onClick={() => void handleDownloadAllZip()}
                          className="btn-lift inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-teal-800 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-900 disabled:opacity-60 cursor-pointer"
                        >
                          {downloadingZip ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <FolderDown className="h-4 w-4" />
                          )}
                          <span>
                            {downloadingZip ? 'กำลังบีบอัดไฟล์...' : 'ดาวน์โหลดใบสมัคร + ไฟล์แนบ'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {downloadNotice && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <span>{downloadNotice}</span>
                        <button
                          type="button"
                          onClick={() => setDownloadNotice(null)}
                          className="rounded-lg p-0.5 text-amber-800 hover:bg-amber-100 cursor-pointer"
                          aria-label="ปิดการแจ้งเตือนดาวน์โหลด"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="mt-4">
                      <label htmlFor="hrNoteInput" className="block text-xs font-semibold text-teal-950">
                        หมายเหตุสำหรับผู้สมัคร / บันทึกนัดสัมภาษณ์
                      </label>
                      <input
                        id="hrNoteInput"
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="เช่น นัดสัมภาษณ์วันที่ 15 ม.ค. 2570 เวลา 09.30 น. ณ อาคารอำนวยการ"
                        className="glass-input mt-1 w-full min-h-[42px] rounded-xl px-3 py-2 text-sm text-teal-950"
                      />
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {STATUS_OPTIONS.map((statusOption) => {
                        const isCurrent = selectedApp.status === statusOption;
                        const optionStyle = getApplicationStatusStyle(statusOption);
                        return (
                          <button
                            key={statusOption}
                            type="button"
                            disabled={savingStatus}
                            onClick={() => void handleUpdateStatus(statusOption)}
                            className={`btn-lift inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                              isCurrent ? optionStyle.activeBtn : optionStyle.inactiveBtn
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isCurrent ? 'bg-white' : optionStyle.dot
                              }`}
                            />
                            <span>{statusOption}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Uploaded Document Files */}
                    <div className="mt-5 border-t border-teal-900/10 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-teal-950">
                          เอกสารแนบที่อัปโหลดเข้าระบบ ({selectedApp.documents.length} ไฟล์)
                        </h3>
                        <span className="text-[11px] text-teal-900/65">
                          คลิกชื่อไฟล์เพื่อดูตัวอย่าง หรือกดไอคอนดาวน์โหลด
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {selectedApp.documents.map((doc) => {
                          const isDownloadingThis = downloadingDocId === doc.id;
                          return (
                            <div
                              key={doc.id}
                              className="flex w-full items-center justify-between gap-2 rounded-xl border border-teal-900/10 bg-white px-3 py-2 text-xs transition-colors hover:border-teal-700/40 hover:bg-teal-50/40"
                            >
                              <button
                                type="button"
                                onClick={() => void handleOpenAttachment(selectedApp.applicationId, doc)}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                              >
                                <FileText className="h-4 w-4 shrink-0 text-teal-700" />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-teal-950">{doc.fileName}</p>
                                  <p className="truncate text-[11px] text-teal-900/65">
                                    {doc.slotLabel} · {formatBytes(doc.sizeBytes)}
                                  </p>
                                </div>
                                <Eye className="h-4 w-4 shrink-0 text-teal-700" />
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(downloadingDocId)}
                                onClick={() =>
                                  void handleDownloadSingleDoc(selectedApp.applicationId, doc)
                                }
                                title={`ดาวน์โหลด ${doc.fileName}`}
                                aria-label={`ดาวน์โหลด ${doc.fileName}`}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-teal-900/12 bg-teal-50/70 text-teal-800 transition-colors hover:bg-teal-800 hover:text-white disabled:opacity-50 cursor-pointer"
                              >
                                {isDownloadingThis ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
          </div>
        )}
      </div>

      {/* Printable Preview when HR clicks Print */}
      {selectedApp && (
        <div className={contractModalOpen ? 'no-print mt-6' : 'mt-6'}>
          <PrintableApplicationSheet
            data={selectedApp}
            applicationId={selectedApp.applicationId}
            submittedAt={selectedApp.submittedAt}
          />
        </div>
      )}

      {selectedApp && (
        <ContractPrintModal
          open={contractModalOpen}
          applicant={selectedApp}
          onClose={() => setContractModalOpen(false)}
        />
      )}

      {/* Confirm Delete Application Modal */}
      {deleteTarget &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-confirm-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !deleting) {
                setDeleteTarget(null);
              }
            }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-teal-950/60 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="delete-confirm-title" className="font-display text-lg font-bold text-teal-950">
                    ยืนยันการลบใบสมัคร
                  </h3>
                  <p className="mt-1 text-sm text-teal-900/80">
                    ต้องการลบข้อมูลใบสมัครของ{' '}
                    <span className="font-semibold text-teal-950">
                      {deleteTarget.personalInfo.title} {deleteTarget.personalInfo.fullNameTh}
                    </span>{' '}
                    (<span className="font-mono font-semibold">{deleteTarget.applicationId}</span>) ใช่หรือไม่?
                  </p>
                  <p className="mt-2 text-xs text-amber-800">
                    ระบบจะสำรองข้อมูลและไฟล์แนบของใบสมัครนี้เก็บไว้ให้อัตโนมัติ สามารถกดปุ่ม &ldquo;กู้คืน&rdquo; เพื่อนำกลับมาได้ภายหลัง
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="btn-lift inline-flex min-h-[42px] items-center justify-center rounded-xl border border-teal-900/15 bg-white px-4 py-2 text-sm font-medium text-teal-950 hover:bg-teal-50 disabled:opacity-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="btn-lift inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  <span>{deleting ? 'กำลังสำรองและลบ...' : 'ยืนยันลบใบสมัคร'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Restore Deleted Applications Modal */}
      {restoreModalOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-backup-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !restoringId) {
                setRestoreModalOpen(false);
              }
            }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-teal-950/60 p-4 backdrop-blur-sm"
          >
            <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-teal-900/10 px-6 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <ArchiveRestore className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 id="restore-backup-title" className="font-display text-base font-bold text-teal-950">
                      ข้อมูลใบสมัครที่สำรองไว้ ({deletedBackups.length} รายการ)
                    </h3>
                    <p className="text-xs text-teal-900/70">
                      กด &ldquo;กู้คืน&rdquo; เพื่อนำใบสมัครและไฟล์เอกสารกลับเข้าสู่ระบบ
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(restoringId)}
                  onClick={() => setRestoreModalOpen(false)}
                  aria-label="ปิดหน้าต่างกู้คืนข้อมูล"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-teal-900/15 bg-white text-teal-900 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="custom-scrollbar flex-1 space-y-2.5 overflow-y-auto p-5">
                {deletedBackups.length === 0 ? (
                  <p className="py-8 text-center text-sm text-teal-900/70">
                    ยังไม่มีข้อมูลสำรองจากการลบในเครื่องนี้
                  </p>
                ) : (
                  deletedBackups.map((backup) => {
                    const isRestoring = restoringId === backup.applicationId;
                    const rec = backup.record;
                    return (
                      <div
                        key={backup.applicationId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-900/10 bg-slate-50/80 p-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                              {rec.applicationId}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              ลบเมื่อ {formatThaiDateTime(backup.deletedAt)}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold text-teal-950">
                            {rec.personalInfo.title} {rec.personalInfo.fullNameTh}
                          </p>
                          <p className="text-xs text-teal-900/75 tabular-nums">
                            โทร {rec.personalInfo.mobileNumber} · เอกสาร {(rec.documents || []).length} ไฟล์
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(restoringId)}
                            onClick={() => void handleRestoreBackup(backup)}
                            className="btn-lift inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
                          >
                            {isRestoring ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            <span>{isRestoring ? 'กำลังกู้คืน...' : 'กู้คืน'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(restoringId)}
                            onClick={() => void handlePurgeBackup(backup.applicationId)}
                            title="ลบข้อมูลสำรองนี้ออกถาวร"
                            aria-label={`ลบข้อมูลสำรอง ${backup.applicationId}`}
                            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Attachment Preview Modal */}
      {previewState &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`เอกสารแนบ ${previewState.doc.fileName}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                closePreviewModal();
              }
            }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-teal-950/65 p-3 sm:p-6 backdrop-blur-sm"
          >
            <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-900/10 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-teal-950">
                      {previewState.doc.fileName}
                    </p>
                    <p className="text-xs text-teal-900/65">
                      {previewState.doc.slotLabel} · {formatBytes(previewState.doc.sizeBytes)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {previewState.objectUrl && (
                      <>
                        <a
                          href={previewState.objectUrl}
                          download={previewState.doc.fileName}
                          className="btn-lift inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-teal-900/15 bg-white px-3 py-1.5 text-xs font-semibold text-teal-950 hover:bg-teal-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>ดาวน์โหลด</span>
                        </a>
                        <a
                          href={previewState.objectUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-lift inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-900"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>เปิดในแท็บใหม่</span>
                        </a>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={closePreviewModal}
                      aria-label="ปิดหน้าต่างเอกสาร"
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-teal-900/15 bg-white text-teal-900 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex min-h-[340px] flex-1 flex-col items-center overflow-auto bg-slate-100 p-4">
                  {previewState.loading ? (
                    <div className="my-auto flex flex-col items-center gap-2 text-sm text-teal-900/75">
                      <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
                      <span>กำลังเปิดไฟล์เอกสาร...</span>
                    </div>
                  ) : previewState.error ? (
                    <div className="my-auto max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-900">
                      <p>{previewState.error}</p>
                      {selectedApp && (
                        <label className="btn-lift mt-4 inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-teal-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-900">
                          {previewState.uploadingRecovery ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <UploadCloud className="h-4 w-4" />
                          )}
                          <span>
                            {previewState.uploadingRecovery
                              ? 'กำลังอัปโหลดไฟล์เข้าระบบ...'
                              : 'เลือกไฟล์นี้เพื่ออัปโหลดเข้าใบสมัคร'}
                          </span>
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            disabled={previewState.uploadingRecovery}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              void handleRecoverMissingFile(
                                selectedApp.applicationId,
                                previewState.doc,
                                f
                              );
                            }}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  ) : previewState.objectUrl && previewState.mimeType.startsWith('image/') ? (
                    <img
                      src={previewState.objectUrl}
                      alt={previewState.doc.fileName}
                      className="my-auto max-h-[74vh] w-auto rounded-xl object-contain shadow"
                    />
                  ) : previewState.pdfPageUrls.length > 0 ? (
                    <div className="flex w-full flex-col items-center gap-4">
                      {previewState.pdfPageUrls.map((pageUrl, pageIdx) => (
                        <div key={pageIdx} className="w-full max-w-3xl">
                          {previewState.pdfPageUrls.length > 1 && (
                            <p className="mb-1 text-center text-xs font-medium text-teal-900/70">
                              หน้า {pageIdx + 1} / {previewState.pdfPageUrls.length}
                            </p>
                          )}
                          <img
                            src={pageUrl}
                            alt={`${previewState.doc.fileName} หน้า ${pageIdx + 1}`}
                            className="mx-auto w-full rounded-xl border border-slate-200 bg-white shadow"
                          />
                        </div>
                      ))}
                    </div>
                  ) : previewState.objectUrl ? (
                    <iframe
                      src={previewState.objectUrl}
                      title={previewState.doc.fileName}
                      className="h-[74vh] w-full rounded-xl border border-slate-200 bg-white"
                    />
                  ) : null}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
