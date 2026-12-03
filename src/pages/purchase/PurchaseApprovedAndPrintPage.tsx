import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  CheckSquare,
  Square,
  Calendar,
  RotateCcw,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, RequestItemsSummaryCell } from '../../components/ui/StatusBadge';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { ForwardingLetterModal } from '../../components/ui/ForwardingLetterModal';
import {
  generateFifteenDayCycles,
  isDateInDateRange,
  getPendingPurchaseItemTypesForRequest,
  consolidatePendingItemsForPreviewLetter,
} from '../../utils/storeLogic';
import { ItemType, MaterialRequest } from '../../types';

export const PurchaseApprovedAndPrintPage: React.FC = () => {
  const { requests, purchaseOrders, users, createPrintedPurchaseBatch } =
    useStore();
  const { t, language } = useLanguage();
  const navigate = useNavigate();

  const purchaseOfficerName =
    users.find((u) => u.role === 'PURCHASE')?.name || 'Vikram Singh';
  const principalName =
    users.find((u) => u.role === 'PRINCIPAL')?.name || 'Dr. A.K. Mishra';

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const approvedRequests = useMemo(
    () =>
      requests.filter(
        (r) => getPendingPurchaseItemTypesForRequest(r, purchaseOrders).length > 0
      ),
    [requests, purchaseOrders]
  );

  const cyclePresets = useMemo(
    () => generateFifteenDayCycles(approvedRequests.map((r) => r.createdAt)),
    [approvedRequests]
  );

  const filteredApprovedRequests = useMemo(
    () =>
      approvedRequests.filter((r) =>
        isDateInDateRange(r.createdAt, startDate, endDate)
      ),
    [approvedRequests, startDate, endDate]
  );

  const hasDateFilter = startDate !== '' || endDate !== '';

  const formatCycleYmd = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // All visible rows selected by default
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    requests
      .filter(
        (r) => getPendingPurchaseItemTypesForRequest(r, purchaseOrders).length > 0
      )
      .map((r) => r.id)
  );

  const [printModalOpen, setPrintModalOpen] = useState(false);

  useEffect(() => {
    setSelectedIds(filteredApprovedRequests.map((r) => r.id));
  }, [filteredApprovedRequests]);

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredApprovedRequests.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredApprovedRequests.map((r) => r.id));
    }
  };

  const consolidatedItems = useMemo(
    () =>
      consolidatePendingItemsForPreviewLetter(
        requests,
        selectedIds,
        purchaseOrders
      ),
    [requests, selectedIds, purchaseOrders]
  );

  const handleConfirmPrintedAndMove = (
    itemType: ItemType,
    eligibleRequestIds: string[]
  ) => {
    if (eligibleRequestIds.length === 0) {
      toast.error(
        language === 'hi'
          ? 'चयनित श्रेणी के लिए कोई लंबित मांग पत्र उपलब्ध नहीं है।'
          : 'No pending requisitions found for the selected order type.'
      );
      return;
    }

    const createdPo = createPrintedPurchaseBatch(
      eligibleRequestIds,
      undefined,
      undefined,
      itemType
    );
    setPrintModalOpen(false);
    const typeLabelEn = itemType === 'TENDER' ? 'Tender' : 'Non-Tender';
    const typeLabelHi = itemType === 'TENDER' ? 'निविदा' : 'गैर-निविदा';
    toast.success(
      language === 'hi'
        ? `${typeLabelHi} अग्रसारण पत्र प्रिंट किया गया! बैच ${createdPo.id} 'प्रिंट (आवक/जावक प्रतीक्षारत)' स्थिति में निर्मित हुआ।`
        : `${typeLabelEn} Forwarding Letter printed! Batch ${createdPo.id} created in 'Printed (Awaiting Avak/Javak)' state.`
    );
    navigate('/purchase/orders');
  };

  const columns: DataTableColumn<MaterialRequest>[] = [
    {
      id: 'select',
      header: (
        <button
          type="button"
          aria-label="Select All Approved Requisitions"
          onClick={toggleSelectAll}
          className="inline-flex items-center justify-center text-[#1e3a8a] cursor-pointer"
        >
          {filteredApprovedRequests.length > 0 &&
          selectedIds.length === filteredApprovedRequests.length ? (
            <CheckSquare className="w-4 h-4" />
          ) : (
            <Square className="w-4 h-4 text-slate-400" />
          )}
        </button>
      ),
      accessor: (r) => r.id,
      cell: (r) => {
        const isChecked = selectedIds.includes(r.id);
        return (
          <input
            type="checkbox"
            aria-label={`Select requisition ${r.id}`}
            checked={isChecked}
            onChange={() => toggleSelectOne(r.id)}
            className="w-4 h-4 rounded border-slate-300 text-[#1e3a8a] focus:ring-[#1e3a8a] cursor-pointer"
          />
        );
      },
    },
    {
      id: 'id',
      header: 'Requisition ID',
      accessor: (r) => r.id,
      sortable: true,
      cell: (r) => (
        <div>
          <span className="font-mono font-bold text-[#1e3a8a]">{r.id}</span>
          <p className="text-[11px] font-mono text-slate-500">
            {format(new Date(r.createdAt), 'dd MMM yyyy')}
          </p>
        </div>
      ),
    },
    {
      id: 'toName',
      header: language === 'hi' ? 'मांगकर्ता टी.ओ. एवं व्यवसाय' : 'Requesting TO & Trade',
      accessor: (r) => r.toName,
      sortable: true,
      cell: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.toName}</p>
          <p className="text-xs text-slate-500">
            {t(`trade.${r.department}`) !== `trade.${r.department}`
              ? t(`trade.${r.department}`)
              : r.department}
          </p>
        </div>
      ),
    },
    {
      id: 'items',
      header: language === 'hi' ? 'स्वीकृत सामग्री एवं प्रगति' : 'Approved Materials & Progress',
      width: '210px',
      cell: (r) => {
        const pendingTypes = getPendingPurchaseItemTypesForRequest(
          r,
          purchaseOrders
        );
        const pendingItems = r.items.filter((i) =>
          pendingTypes.includes(i.itemType)
        );
        const hasAlreadyBatchedPart = pendingItems.length < r.items.length;
        return (
          <div className="space-y-1">
            <RequestItemsSummaryCell items={pendingItems} />
            {hasAlreadyBatchedPart && r.linkedPoId && (
              <p className="text-[10px] font-mono text-slate-500">
                {language === 'hi'
                  ? `अन्य प्रकार बैच: ${r.linkedPoId}`
                  : `Other type batched: ${r.linkedPoId}`}
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: 'purpose',
      header: t('col.purposeJustification'),
      accessor: (r) => r.purpose,
      cell: (r) => (
        <p className="text-xs text-slate-600 max-w-xs line-clamp-2">{r.purpose}</p>
      ),
    },
    {
      id: 'status',
      header: language === 'hi' ? 'स्वीकृति स्थिति' : 'Approval Status',
      accessor: (r) => r.status,
      cell: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <PageHeader
          badgeText={
            language === 'hi'
              ? 'समेकन एवं अग्रसारण पत्र'
              : 'CONSOLIDATION & FORWARDING LETTER'
          }
          title={
            language === 'hi'
              ? 'स्वीकृत मांग पत्र एवं प्रिंट'
              : 'Approved Requests & Print'
          }
          actions={
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setPrintModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#0f766e] hover:bg-[#115e59] disabled:opacity-50 disabled:pointer-events-none shadow-2xs transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>
                {language === 'hi' ? 'पत्र पूर्वावलोकन' : 'Preview Letter'}
              </span>
            </button>
          }
        />

        {/* Interactive Date Range Picker Filter Bar */}
        <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-[#0f766e]" />
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  {language === 'hi'
                    ? 'दिनांक सीमा फ़िल्टर (Date Range Picker)'
                    : 'Date Range Picker Filter'}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="approved-start-date"
                  className="text-[11px] font-semibold text-slate-600"
                >
                  {language === 'hi' ? 'प्रारंभ दिनांक' : 'Start Date'}
                </label>
                <input
                  id="approved-start-date"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="approved-end-date"
                  className="text-[11px] font-semibold text-slate-600"
                >
                  {language === 'hi' ? 'समाप्ति दिनांक' : 'End Date'}
                </label>
                <input
                  id="approved-end-date"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
                />
              </div>

              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{language === 'hi' ? 'साफ़ करें' : 'Clear / Reset'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick 15-Day Cycle Preset Pills */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">
              {language === 'hi' ? 'त्वरित चक्र:' : 'Quick Presets:'}
            </span>
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                !hasDateFilter
                  ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {language === 'hi'
                ? `सभी तिथियां (${approvedRequests.length})`
                : `All Dates (${approvedRequests.length})`}
            </button>
            {cyclePresets.map((cycle) => {
              const sYmd = formatCycleYmd(cycle.startDate);
              const eYmd = formatCycleYmd(cycle.endDate);
              const isActive = startDate === sYmd && endDate === eYmd;
              const countInCycle = approvedRequests.filter((r) =>
                isDateInDateRange(r.createdAt, sYmd, eYmd)
              ).length;
              return (
                <button
                  key={cycle.key}
                  type="button"
                  onClick={() => {
                    setStartDate(sYmd);
                    setEndDate(eYmd);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0f766e] text-white border-[#0f766e]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {language === 'hi' ? cycle.labelHi : cycle.labelEn} ({countInCycle})
                </button>
              );
            })}
          </div>
        </div>

        {/* Approved Requests DataTable */}
        <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5">
          <DataTable
            data={filteredApprovedRequests}
            columns={columns}
            keyExtractor={(r) => r.id}
            emptyTitle={
              hasDateFilter
                ? language === 'hi'
                  ? 'चयनित दिनांक सीमा में कोई स्वीकृत मांग पत्र नहीं है'
                  : 'No Approved Requisitions in Selected Date Range'
                : language === 'hi'
                ? 'समेकन हेतु कोई मांग पत्र प्रतीक्षारत नहीं है'
                : 'No Requisitions Currently Awaiting Consolidation'
            }
            emptyDescription={
              hasDateFilter
                ? language === 'hi'
                  ? 'सभी स्वीकृत मांग पत्र देखने के लिए दिनांक सीमा साफ़ करें।'
                  : 'Clear or adjust the start/end dates above to view all approved requisitions.'
                : language === 'hi'
                ? 'प्राचार्य द्वारा स्वीकृत सभी मांग पत्र प्रिंट बैचों में समेकित किए जा चुके हैं। आवक/जावक क्रमांक दर्ज करने हेतु क्रय आदेश स्क्रीन देखें।'
                : 'All Principal-sanctioned purchase indents have been consolidated into printed batches. Check the Purchase Orders screen to record Avak/Javak numbers.'
            }
          />
        </div>
      </div>

      {/* Hybrid Hindi/English Official Print Letter Modal (@media print ready) */}
      <ForwardingLetterModal
        isOpen={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        requisitionIds={selectedIds}
        items={consolidatedItems}
        purchaseOfficerName={purchaseOfficerName}
        principalName={principalName}
        onConfirmPrintedAndMove={handleConfirmPrintedAndMove}
      />
    </div>
  );
};
