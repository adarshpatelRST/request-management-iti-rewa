import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Truck,
  CheckCircle2,
  X,
  Eye,
  Stamp,
  Layers,
  ChevronLeft,
  ChevronRight,
  Printer,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, RequestItemsSummaryCell } from '../../components/ui/StatusBadge';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { FormInput } from '../../components/ui/FormFields';
import { VoiceTypeToggle } from '../../components/ui/VoiceTypeToggle';
import { ForwardingLetterModal } from '../../components/ui/ForwardingLetterModal';
import { ActionIconButton } from '../../components/ui/ActionIconButton';
import {
  getConsolidatedItemAwakNumbers,
  getPreviewLetterItemsForPurchaseOrder,
  getPurchaseOrderItemType,
  getPurchaseOrderAwakNumber,
  getPurchaseOrderJawakNumber,
} from '../../utils/storeLogic';
import { PurchaseOrder } from '../../types';

export const PurchaseOrdersPage: React.FC = () => {
  const {
    purchaseOrders,
    requests,
    users,
    recordAvakJavakAndGenerateOrder,
  } = useStore();
  const { t, language } = useLanguage();

  const purchaseOfficerName =
    users.find((u) => u.role === 'PURCHASE')?.name || 'Vikram Singh';
  const principalName =
    users.find((u) => u.role === 'PRINCIPAL')?.name || 'Dr. A.K. Mishra';

  const awaitingJawakOrders = purchaseOrders.filter(
    (p) => p.status === 'AWAITING_AVAK_JAVAK'
  );
  const activeAndCompletedPos = purchaseOrders.filter(
    (p) => p.status === 'PURCHASE_IN_PROGRESS' || p.status === 'COMPLETED'
  );

  // Modal state for entering Jawak & confirming order
  const [selectedOrderForJawak, setSelectedOrderForJawak] =
    useState<PurchaseOrder | null>(null);
  const [jawakNumber, setJawakNumber] = useState('');
  const [procurementMode, setProcurementMode] =
    useState<PurchaseOrder['procurementMode']>('GeM Portal');
  const [tenderRef, setTenderRef] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [jawakError, setJawakError] = useState('');

  // Modal state for inspecting an active/completed PO
  const [inspectPo, setInspectPo] = useState<PurchaseOrder | null>(null);
  const [inspectPage, setInspectPage] = useState(1);

  // Modal state for printing/re-printing Official Forwarding Letter
  const [printLetterPo, setPrintLetterPo] = useState<PurchaseOrder | null>(null);

  const printLetterItems = useMemo(
    () =>
      printLetterPo
        ? getPreviewLetterItemsForPurchaseOrder(printLetterPo, requests)
        : [],
    [printLetterPo, requests]
  );

  const openJawakModal = (po: PurchaseOrder) => {
    setSelectedOrderForJawak(po);
    setJawakNumber('');
    setProcurementMode('GeM Portal');
    setTenderRef('');
    setVendorName('Vindhya Industrial & Lab Supplies, Rewa');
    setJawakError('');
  };

  const handleGenerateOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderForJawak) return;

    if (!jawakNumber.trim()) {
      setJawakError(
        language === 'hi'
          ? 'जावक प्रेषण क्रमांक अनिवार्य है।'
          : 'Jawak Dispatch Number is required.'
      );
      return;
    }

    recordAvakJavakAndGenerateOrder(
      selectedOrderForJawak.id,
      jawakNumber.trim(),
      procurementMode,
      tenderRef.trim() || undefined,
      vendorName.trim() || undefined
    );

    toast.success(
      language === 'hi'
        ? `क्रय आदेश ${selectedOrderForJawak.id} जावक क्रमांक ${jawakNumber.trim()} सहित पुष्टि एवं प्रेषित किया गया!`
        : `Order ${selectedOrderForJawak.id} confirmed & dispatched with Jawak No. ${jawakNumber.trim()}!`
    );
    setSelectedOrderForJawak(null);
  };

  const awaitingColumns: DataTableColumn<PurchaseOrder>[] = [
    {
      id: 'id',
      header: language === 'hi' ? 'क्रय आदेश क्रमांक' : 'PO ID',
      width: '125px',
      minWidth: '115px',
      wrapText: false,
      accessor: (p) => p.id,
      sortable: true,
      cell: (p) => (
        <span className="font-mono font-bold text-xs text-[#1e3a8a] whitespace-nowrap">
          {p.id}
        </span>
      ),
    },
    {
      id: 'items',
      header: t('col.requestedMaterials'),
      width: '210px',
      minWidth: '185px',
      wrapText: false,
      accessor: (p) => p.consolidatedItems.map((i) => i.itemName).join(', '),
      cell: (p) => <RequestItemsSummaryCell items={p.consolidatedItems} />,
    },
    {
      id: 'status',
      header: t('col.status'),
      width: '175px',
      wrapText: false,
      accessor: (p) => p.status,
      cell: (p) => <StatusBadge status={p.status} />,
    },
    {
      id: 'actions',
      header: t('col.actions'),
      accessor: (p) => p.id,
      align: 'right',
      width: '100px',
      minWidth: '96px',
      wrapText: false,
      cell: (p) => (
        <div className="flex items-center justify-end gap-1.5">
          <ActionIconButton
            icon={<Printer className="w-4 h-4" />}
            label={
              language === 'hi'
                ? 'शासकीय पत्र प्रिंट करें'
                : 'Print Official Letter'
            }
            ariaLabel={`Print Official Letter for ${p.id}`}
            variant="indigo"
            onClick={() => setPrintLetterPo(p)}
          />
          <ActionIconButton
            icon={<Stamp className="w-4 h-4" />}
            label={language === 'hi' ? 'जावक दर्ज करें' : 'Enter Jawak'}
            ariaLabel={`Enter Jawak for ${p.id}`}
            variant="primary"
            onClick={() => openJawakModal(p)}
          />
        </div>
      ),
    },
  ];

  const activePoColumns: DataTableColumn<PurchaseOrder>[] = [
    {
      id: 'id',
      header: language === 'hi' ? 'क्रय आदेश क्रमांक' : 'PO ID',
      width: '125px',
      minWidth: '115px',
      wrapText: false,
      accessor: (p) => p.id,
      sortable: true,
      cell: (p) => (
        <span className="font-mono font-bold text-xs text-[#1e3a8a] whitespace-nowrap">
          {p.id}
        </span>
      ),
    },
    {
      id: 'jawakNumber',
      header: language === 'hi' ? 'जावक क्र.' : 'Jawak No.',
      width: '190px',
      wrapText: false,
      accessor: (p) => getPurchaseOrderJawakNumber(p),
      sortable: true,
      cell: (p) => {
        const jawak = getPurchaseOrderJawakNumber(p);
        return (
          <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 whitespace-nowrap">
            {jawak || '—'}
          </span>
        );
      },
    },
    {
      id: 'challans',
      header: language === 'hi' ? 'कुल चालान' : 'Challan Count',
      align: 'center',
      width: '130px',
      wrapText: false,
      accessor: (p) => p.challans.length,
      sortable: true,
      cell: (p) => (
        <span className="font-mono text-xs font-bold text-slate-800">
          {p.challans.length}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('col.status'),
      width: '180px',
      accessor: (p) => p.status,
      cell: (p) => <StatusBadge status={p.status} />,
    },
    {
      id: 'date',
      header: t('col.date'),
      width: '120px',
      accessor: (p) => p.avakDate || p.createdAt,
      sortable: true,
      cell: (p) => (
        <span className="text-xs font-mono text-slate-600 whitespace-nowrap">
          {p.avakDate ? format(new Date(p.avakDate), 'dd MMM yyyy') : format(new Date(p.createdAt), 'dd MMM yyyy')}
        </span>
      ),
    },
    {
      id: 'actions',
      header: t('col.actions'),
      accessor: (p) => p.id,
      align: 'right',
      width: '100px',
      minWidth: '96px',
      wrapText: false,
      cell: (p) => (
        <div className="flex items-center justify-end gap-1.5">
          <ActionIconButton
            icon={<Printer className="w-4 h-4" />}
            label={
              language === 'hi'
                ? 'शासकीय पत्र प्रिंट करें'
                : 'Print Official Letter'
            }
            ariaLabel={`Print Official Letter for ${p.id}`}
            variant="indigo"
            onClick={() => setPrintLetterPo(p)}
          />
          <ActionIconButton
            icon={<Eye className="w-4 h-4" />}
            label={t('action.view')}
            ariaLabel={`Inspect Purchase Order ${p.id}`}
            variant="neutral"
            onClick={() => {
              setInspectPo(p);
              setInspectPage(1);
            }}
          />
        </div>
      ),
    },
  ];

  const modalMappedAwak = selectedOrderForJawak
    ? getPurchaseOrderAwakNumber(selectedOrderForJawak, requests, users)
    : '';

  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <PageHeader
          badgeText={
            language === 'hi'
              ? 'चरण 7: जावक प्रविष्टि एवं आदेश पंजी'
              : 'STEP 7: JAWAK ENTRY & ORDER REGISTER'
          }
          title={
            language === 'hi'
              ? 'क्रय आदेश एवं ऑफलाइन जावक प्रेषण'
              : 'Purchase Orders & Offline Jawak Dispatch'
          }
        />

        {/* Section 1: Orders Awaiting Jawak Dispatch (Shown only when pending) */}
        {awaitingJawakOrders.length > 0 && (
          <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-amber-600" />
                  <span>
                    {language === 'hi'
                      ? 'प्रेषण प्रतीक्षारत आदेश'
                      : 'Orders Awaiting Dispatch'}
                  </span>
                </h2>
              </div>
            </div>

            <DataTable
              data={awaitingJawakOrders}
              columns={awaitingColumns}
              keyExtractor={(p) => p.id}
            />
          </div>
        )}

        {/* Section 2: Purchase Orders */}
        <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#0f766e]" />
                <span>{language === 'hi' ? 'क्रय आदेश' : 'Purchase Orders'}</span>
              </h2>
            </div>
          </div>

          <DataTable
            data={activeAndCompletedPos}
            columns={activePoColumns}
            keyExtractor={(p) => p.id}
            emptyTitle={
              language === 'hi'
                ? 'कोई सक्रिय अथवा पूर्ण क्रय आदेश नहीं है'
                : 'No Active or Completed Purchase Orders'
            }
            emptyDescription={
              language === 'hi'
                ? 'सक्रिय क्रय आदेश जनरेट करने हेतु ऊपर प्रतीक्षारत आदेश पर जावक क्रमांक दर्ज करें।'
                : 'Enter a Jawak number on a pending order above to confirm and generate an active Purchase Order.'
            }
          />
        </div>
      </div>

      {/* Modal: Enter Jawak */}
      {selectedOrderForJawak && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="jawak-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-6 overflow-y-auto no-print"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-3.5 sm:py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between shrink-0 gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Stamp className="w-5 h-5 text-[#0f766e] shrink-0" />
                <div className="min-w-0">
                  <h2 id="jawak-modal-title" className="text-sm font-bold text-slate-900 truncate">
                    {language === 'hi'
                      ? `जावक दर्ज करें — ${selectedOrderForJawak.id}`
                      : `Enter Jawak — ${selectedOrderForJawak.id}`}
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <VoiceTypeToggle targetInputId="jawak-dispatch-input" size="xs" variant="light" />
                <button
                  type="button"
                  aria-label="Close Jawak Modal"
                  onClick={() => setSelectedOrderForJawak(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleGenerateOrderSubmit} noValidate className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-600">
                  {language === 'hi'
                    ? 'टी.ओ. से आवक (इनवर्ड) क्र.:'
                    : 'Mapped TO Awak No.:'}
                </span>
                <span className="font-mono font-bold text-[#1e3a8a]">
                  {modalMappedAwak || (language === 'hi' ? 'निर्धारित नहीं' : 'Not Configured')}
                </span>
              </div>

              <FormInput
                id="jawak-dispatch-input"
                label={language === 'hi' ? 'जावक प्रेषण क्रमांक' : 'Jawak Dispatch Number'}
                required
                placeholder="e.g., ITI/REWA/JWK/2026/114"
                value={jawakNumber}
                onChange={(e) => {
                  setJawakNumber(e.target.value);
                  setJawakError('');
                }}
                error={jawakError}
                helperText={
                  language === 'hi'
                    ? 'आदेश की पुष्टि एवं जारी करने हेतु आधिकारिक जावक (आउटवर्ड) पंजी क्रमांक दर्ज करें'
                    : 'Enter the official outward (Jawak) dispatch register number to confirm this order'
                }
              />

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedOrderForJawak(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#0f766e] hover:bg-[#115e59] shadow-2xs transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {language === 'hi'
                      ? 'जावक पुष्टि करें एवं आदेश जारी करें'
                      : 'Confirm Jawak & Dispatch Order'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Inspect PO & Line Items */}
      {inspectPo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-po-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-6 overflow-y-auto no-print"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl my-auto max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#1e3a8a]" />
                <div>
                  <h2 id="inspect-po-title" className="text-sm font-bold text-slate-900">
                    {language === 'hi'
                      ? `क्रय आदेश विवरण — ${inspectPo.id}`
                      : `Purchase Order Dossier — ${inspectPo.id}`}
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {language === 'hi' ? 'जावक:' : 'Jawak:'}{' '}
                    {getPurchaseOrderJawakNumber(inspectPo) || (language === 'hi' ? 'प्रतीक्षारत' : 'Pending')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close PO Details Modal"
                onClick={() => setInspectPo(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {language === 'hi'
                      ? `समेकित सामग्री (${inspectPo.consolidatedItems.length})`
                      : `Consolidated Line Items (${inspectPo.consolidatedItems.length})`}
                  </h3>
                  {inspectPo.consolidatedItems.length > 5 && (
                    <span className="text-xs text-slate-500 font-medium">
                      {language === 'hi'
                        ? `पृष्ठ ${inspectPage} कुल ${Math.ceil(inspectPo.consolidatedItems.length / 5)}`
                        : `Page ${inspectPage} of ${Math.ceil(inspectPo.consolidatedItems.length / 5)}`}
                    </span>
                  )}
                </div>
                <div className="border border-slate-200 rounded-xl overflow-x-auto overflow-y-auto max-h-[380px]">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-bold min-w-[240px]">
                          {language === 'hi' ? 'सामग्री का नाम' : 'Item Name'}
                        </th>
                        <th className="px-4 py-2.5 text-left font-bold min-w-[420px]">
                          {language === 'hi' ? 'आवक क्र.' : 'Awak No.'}
                        </th>
                        <th className="px-4 py-2.5 text-right font-bold w-[140px] whitespace-nowrap">
                          {language === 'hi' ? 'आदेशित मात्रा' : 'Ordered Quantity'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inspectPo.consolidatedItems
                        .slice((inspectPage - 1) * 5, inspectPage * 5)
                        .map((item) => {
                          const itemAwakList = getConsolidatedItemAwakNumbers(
                            item,
                            inspectPo,
                            requests,
                            users
                          );
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="px-4 py-3 font-semibold text-slate-900 min-w-[240px]">
                                {item.itemName}
                              </td>
                              <td className="px-4 py-3 min-w-[420px]">
                                {itemAwakList.length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5 max-h-[60px] overflow-y-auto pr-1">
                                    {itemAwakList.map((awak) => (
                                      <span
                                        key={awak}
                                        className="font-mono text-xs font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 whitespace-nowrap"
                                      >
                                        {awak}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-xs font-mono text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-slate-800 w-[140px] whitespace-nowrap">
                                {item.orderedQty} {item.unit}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {inspectPo.consolidatedItems.length > 5 && (
                  <div className="flex items-center justify-between pt-2.5 px-1 text-xs text-slate-500">
                    <span>
                      {language === 'hi'
                        ? `प्रदर्शित ${(inspectPage - 1) * 5 + 1} - ${Math.min(
                            inspectPage * 5,
                            inspectPo.consolidatedItems.length
                          )} (कुल ${inspectPo.consolidatedItems.length} सामग्री)`
                        : `Showing ${(inspectPage - 1) * 5 + 1} - ${Math.min(
                            inspectPage * 5,
                            inspectPo.consolidatedItems.length
                          )} of ${inspectPo.consolidatedItems.length} items`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous items page"
                        disabled={inspectPage <= 1}
                        onClick={() => setInspectPage((p) => Math.max(1, p - 1))}
                        className="p-1 rounded border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="font-mono text-xs px-1">
                        {inspectPage} / {Math.ceil(inspectPo.consolidatedItems.length / 5)}
                      </span>
                      <button
                        type="button"
                        aria-label="Next items page"
                        disabled={inspectPage >= Math.ceil(inspectPo.consolidatedItems.length / 5)}
                        onClick={() =>
                          setInspectPage((p) =>
                            Math.min(Math.ceil(inspectPo.consolidatedItems.length / 5), p + 1)
                          )
                        }
                        className="p-1 rounded border border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const targetPo = inspectPo;
                  setInspectPo(null);
                  setPrintLetterPo(targetPo);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#1e3a8a] bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>
                  {language === 'hi'
                    ? 'शासकीय पत्र प्रिंट करें'
                    : 'Print Official Letter'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setInspectPo(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                {language === 'hi' ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Official Forwarding Letter Preview & Print for any PO */}
      <ForwardingLetterModal
        isOpen={Boolean(printLetterPo)}
        onClose={() => setPrintLetterPo(null)}
        requisitionIds={printLetterPo?.sourceRequestIds ?? []}
        items={printLetterItems}
        purchaseOfficerName={purchaseOfficerName}
        principalName={principalName}
        awakNumber={
          printLetterPo
            ? getPurchaseOrderAwakNumber(printLetterPo, requests, users)
            : ''
        }
        jawakNumber={
          printLetterPo ? getPurchaseOrderJawakNumber(printLetterPo) : ''
        }
        letterDate={printLetterPo?.letterPrintedAt || printLetterPo?.createdAt}
        poId={printLetterPo?.id}
        lockedOrderType={
          printLetterPo ? getPurchaseOrderItemType(printLetterPo) : undefined
        }
      />
    </div>
  );
};
