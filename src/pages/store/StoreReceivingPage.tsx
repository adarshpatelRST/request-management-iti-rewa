import React, { useState, useMemo } from 'react';
import {
  Truck,
  CheckCircle2,
  X,
  ArrowRight,
  GitCommitHorizontal,
  ClipboardCheck,
  AlertCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { FormInput } from '../../components/ui/FormFields';
import { VoiceTypeToggle } from '../../components/ui/VoiceTypeToggle';
import { ActionIconButton } from '../../components/ui/ActionIconButton';
import {
  computeFIFOAllocation,
  getPurchaseOrderAwakNumber,
  getPurchaseOrderItemType,
  getPurchaseOrderJawakNumber,
} from '../../utils/storeLogic';
import { PurchaseOrder } from '../../types';

export const StoreReceivingPage: React.FC = () => {
  const { purchaseOrders, requests, users, receiveChallanWithFIFO } = useStore();
  const { t, language } = useLanguage();

  const activePos = useMemo(
    () => purchaseOrders.filter((p) => p.status === 'PURCHASE_IN_PROGRESS'),
    [purchaseOrders]
  );

  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);
  const [challanNumber, setChallanNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [remarks, setRemarks] = useState('');
  const [receivedNowMap, setReceivedNowMap] = useState<Record<string, string>>({});
  const [challanError, setChallanError] = useState('');
  const [itemsError, setItemsError] = useState('');

  const openChallanModal = (po: PurchaseOrder) => {
    setSelectedPo(po);
    setChallanNumber(`CH-40${po.challans.length + 1}`);
    setDeliveryDate(new Date().toISOString().slice(0, 10));
    setRemarks('');
    setChallanError('');
    setItemsError('');

    const defaultMap: Record<string, string> = {};
    for (const cItem of po.consolidatedItems) {
      const balance = Math.max(0, cItem.orderedQty - cItem.receivedQty);
      defaultMap[cItem.id] = String(balance);
    }
    setReceivedNowMap(defaultMap);
  };

  // Live FIFO Allocation Preview inside the modal
  const liveFifoPreview = useMemo(() => {
    if (!selectedPo) return null;
    const incomingList = selectedPo.consolidatedItems
      .map((cItem) => ({
        itemName: cItem.itemName,
        qty: Number.parseInt(receivedNowMap[cItem.id] || '0', 10) || 0,
        specifications:
          cItem.itemType === 'NON_TENDER'
            ? cItem.specifications || ''
            : undefined,
      }))
      .filter(({ qty }) => qty > 0);

    if (incomingList.length === 0) {
      return { allocations: [], updatedRequests: [] };
    }

    return computeFIFOAllocation(
      requests,
      selectedPo.sourceRequestIds,
      incomingList,
      getPurchaseOrderItemType(selectedPo)
    );
  }, [selectedPo, receivedNowMap, requests]);

  const handleConfirmChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;
    let hasErr = false;

    if (!challanNumber.trim()) {
      setChallanError(
        language === 'hi'
          ? 'विक्रेता चालान क्रमांक रिक्त नहीं हो सकता'
          : 'Vendor Challan Number cannot be empty'
      );
      hasErr = true;
    } else {
      setChallanError('');
    }

    // Validate 0 <= qty <= Ordered Qty
    for (const cItem of selectedPo.consolidatedItems) {
      const val = Number.parseInt(receivedNowMap[cItem.id] || '0', 10);
      if (Number.isNaN(val) || val < 0 || val > cItem.orderedQty) {
        setItemsError(
          language === 'hi'
            ? `${cItem.itemName} हेतु अमान्य मात्रा (${val})। यह 0 एवं आदेशित मात्रा (${cItem.orderedQty}) के मध्य होनी चाहिए।`
            : `Invalid quantity (${val}) for ${cItem.itemName}. Must be between 0 and Ordered Qty (${cItem.orderedQty}).`
        );
        hasErr = true;
        break;
      }
    }

    const incomingItems = selectedPo.consolidatedItems
      .map((cItem) => ({
        itemName: cItem.itemName,
        qty: Number.parseInt(receivedNowMap[cItem.id] || '0', 10) || 0,
        consolidatedItemId: cItem.id,
        specifications:
          cItem.itemType === 'NON_TENDER'
            ? cItem.specifications || ''
            : undefined,
      }))
      .filter(({ qty }) => qty > 0);

    if (!hasErr && incomingItems.length === 0) {
      setItemsError(
        language === 'hi'
          ? 'कृपया कम से कम एक मद हेतु 0 से अधिक वास्तविक प्राप्त मात्रा दर्ज करें।'
          : 'Please enter an Actual Received Now quantity greater than 0 for at least one item.'
      );
      hasErr = true;
    }

    if (hasErr) return;
    setChallanError('');
    setItemsError('');

    const result = receiveChallanWithFIFO(
      selectedPo.id,
      challanNumber.trim(),
      incomingItems,
      selectedPo.vendorName,
      remarks.trim() || undefined,
      deliveryDate
    );

    if (!result.success) {
      setItemsError(result.message);
      return;
    }

    toast.success(
      language === 'hi'
        ? `चालान ${challanNumber.trim()} दर्ज एवं FIFO पद्धति से ${result.allocations?.length || 0} मांग पत्र मदों में सफलतापूर्वक आवंटित किया गया!`
        : result.message
    );
    setSelectedPo(null);
  };

  const activePoColumns: DataTableColumn<PurchaseOrder>[] = [
    {
      id: 'id',
      header: language === 'hi' ? 'क्रय आदेश क्र.' : 'PO ID',
      accessor: (p) => p.id,
      sortable: true,
      width: '125px',
      minWidth: '115px',
      wrapText: false,
      cell: (p) => (
        <span className="font-mono font-bold text-[#1e3a8a] whitespace-nowrap">
          {p.id}
        </span>
      ),
    },
    {
      id: 'jawak',
      header: language === 'hi' ? 'जावक क्र.' : 'Jawak No.',
      accessor: (p) => getPurchaseOrderJawakNumber(p),
      sortable: true,
      wrapText: false,
      cell: (p) => {
        const jawak = getPurchaseOrderJawakNumber(p);
        return (
          <span className="font-mono text-xs font-semibold text-[#1e3a8a] bg-blue-50 px-2 py-0.5 rounded border border-blue-200 whitespace-nowrap">
            {jawak || '—'}
          </span>
        );
      },
    },
    {
      id: 'challans',
      header: language === 'hi' ? 'दर्ज चालान' : 'Challans Logged',
      accessor: (p) => p.challans.length,
      cell: (p) => (
        <div className="text-xs font-mono text-slate-700">
          {p.challans.length === 0
            ? (language === 'hi' ? '0 चालान' : '0 Challans')
            : p.challans.map((c) => c.challanNumber).join(', ')}
        </div>
      ),
    },
    {
      id: 'actions',
      header: t('col.actions'),
      accessor: (p) => p.id,
      align: 'right',
      width: '76px',
      minWidth: '72px',
      wrapText: false,
      cell: (p) => (
        <ActionIconButton
          icon={<Truck className="w-4 h-4" />}
          label={language === 'hi' ? 'चालान दर्ज करें' : 'Log Challan'}
          ariaLabel={`Log Challan for ${p.id}`}
          variant="primary"
          onClick={() => openChallanModal(p)}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        badgeText={
          language === 'hi'
            ? 'चरण 8: आवक चालान प्राप्ति एवं FIFO इंजन'
            : 'STEP 8: INWARD CHALLAN RECEIVING & FIFO ENGINE'
        }
        title={
          language === 'hi'
            ? 'आवक चालान प्राप्ति एवं आंशिक प्रदाय प्रबंधन'
            : 'Inward Challan Receiving & Partial Delivery Management'
        }
        subtitle={
          language === 'hi'
            ? 'सक्रिय क्रय आदेशों के विरुद्ध विक्रेता वितरण चालान दर्ज करें। आंशिक प्रदाय सामग्री स्वतः ही सबसे पहले दर्ज मांग पत्रों को आवंटित होती है (FIFO पद्धति)।'
            : 'Record vendor delivery challans against active Purchase Orders. Partial deliveries automatically allocate stock to the earliest-submitted TO requisitions first (FIFO).'
        }
      />

      {/* Section 1: Active POs Awaiting Delivery */}
      <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#1e3a8a]" />
              <span>
                {language === 'hi'
                  ? `विक्रेता चालान प्रतीक्षारत सक्रिय क्रय आदेश (${activePos.length})`
                  : `Active Purchase Orders Awaiting Vendor Challan (${activePos.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'hi'
                ? 'सामग्री आवक दर्ज करने एवं तत्काल FIFO वितरण देखने हेतु "चालान दर्ज करें" पर क्लिक करें'
                : 'Click "Log Challan" to record partial or full material arrival and preview live FIFO distribution'}
            </p>
          </div>
        </div>

        <DataTable
          data={activePos}
          columns={activePoColumns}
          keyExtractor={(p) => p.id}
          emptyTitle={
            language === 'hi'
              ? 'चालान प्रदाय प्रतीक्षारत कोई सक्रिय PO नहीं है'
              : 'No Active POs Awaiting Challan Delivery'
          }
          emptyDescription={
            language === 'hi'
              ? 'सभी प्रेषित क्रय आदेशों की शत-प्रतिशत आपूर्ति पूर्ण हो चुकी है।'
              : 'All dispatched Purchase Orders have been completely fulfilled.'
          }
        />
      </div>

      {/* Modal: Log Challan with Live FIFO Allocation Preview */}
      {selectedPo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="challan-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-3.5 sm:py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between shrink-0 gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <ClipboardCheck className="w-5 h-5 text-[#1e3a8a] shrink-0" />
                <div className="min-w-0">
                  <h2 id="challan-modal-title" className="text-sm font-bold text-slate-900 truncate">
                    {language === 'hi'
                      ? `चालान प्रविष्टि एवं FIFO आवंटन — ${selectedPo.id}`
                      : `Log Challan & FIFO Allocation — ${selectedPo.id}`}
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono truncate hidden sm:block">
                    {language === 'hi' ? 'आवक' : 'Awak'}:{' '}
                    {getPurchaseOrderAwakNumber(selectedPo, requests, users) || '—'} •{' '}
                    {language === 'hi' ? 'जावक' : 'Jawak'}:{' '}
                    {getPurchaseOrderJawakNumber(selectedPo) || '—'} •{' '}
                    {language === 'hi' ? 'माध्यम' : 'Mode'}: {selectedPo.procurementMode}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <VoiceTypeToggle targetInputId="challan-remarks-input" size="xs" variant="light" />
                <button
                  type="button"
                  aria-label="Close Challan Modal"
                  onClick={() => setSelectedPo(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleConfirmChallan}
              noValidate
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {/* Challan Metadata Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormInput
                  id="challan-number-input"
                  label={language === 'hi' ? 'विक्रेता चालान क्रमांक' : 'Vendor Challan Number'}
                  required
                  placeholder={language === 'hi' ? 'उदा. CH-402' : 'e.g., CH-402'}
                  value={challanNumber}
                  onChange={(e) => {
                    setChallanNumber(e.target.value);
                    if (challanError) setChallanError('');
                  }}
                  error={challanError}
                />
                <FormInput
                  id="challan-date-input"
                  label={language === 'hi' ? 'चालान प्रदाय दिनांक' : 'Challan Delivery Date'}
                  type="date"
                  required
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                />
                <FormInput
                  id="challan-remarks-input"
                  label={language === 'hi' ? 'प्राप्ति टीप (वैकल्पिक)' : 'Receiving Remarks (Optional)'}
                  placeholder={
                    language === 'hi'
                      ? 'उदा. शेष 3 मल्टीमीटर प्राप्त हुए'
                      : 'e.g., Balance 3 multimeters received'
                  }
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>

              {/* Items Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {language === 'hi'
                    ? '1. इस चालान में वास्तविक प्राप्त मात्रा दर्ज करें'
                    : '1. Enter Actual Quantities Received in This Challan'}
                </h3>
                <div className="border border-slate-200 rounded-xl max-h-[212px] overflow-x-auto overflow-y-auto">
                  <table className="w-full min-w-[480px] text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-bold">
                          {language === 'hi' ? 'सामग्री का नाम' : 'Item Name'}
                        </th>
                        <th className="px-3 py-2.5 text-right font-bold">
                          {language === 'hi' ? 'आदेशित मात्रा' : 'Ordered Qty'}
                        </th>
                        <th className="px-3 py-2.5 text-right font-bold w-40">
                          {language === 'hi' ? 'इस चालान में प्राप्त' : 'Actual Received Now'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedPo.consolidatedItems.map((cItem) => {
                        const val = receivedNowMap[cItem.id] ?? '0';
                        return (
                          <tr key={cItem.id}>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <StatusBadge status={cItem.itemType} size="sm" />
                                <span className="font-semibold text-slate-900">
                                  {cItem.itemName}
                                </span>
                              </div>
                              {cItem.itemType === 'NON_TENDER' && cItem.specifications && (
                                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 break-words">
                                  {cItem.specifications}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {cItem.orderedQty} {cItem.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <input
                                type="text"
                                inputMode="numeric"
                                aria-label={`Actual Received Now for ${cItem.itemName}${
                                  cItem.itemType === 'NON_TENDER' && cItem.specifications
                                    ? ` (${cItem.specifications})`
                                    : ''
                                }`}
                                value={val}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (!/^\d*$/.test(raw)) return;
                                  const normalized = raw.replace(/^0+(?=\d)/, '');
                                  setReceivedNowMap((prev) => ({
                                    ...prev,
                                    [cItem.id]: normalized,
                                  }));
                                  if (itemsError) setItemsError('');
                                }}
                                onBlur={() => {
                                  if ((receivedNowMap[cItem.id] ?? '') === '') {
                                    setReceivedNowMap((prev) => ({
                                      ...prev,
                                      [cItem.id]: '0',
                                    }));
                                  }
                                }}
                                className="w-24 px-2.5 py-1.5 text-right font-mono font-bold text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {itemsError && (
                  <div role="alert" className="flex items-center gap-1.5 text-xs font-medium text-rose-600 mt-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{itemsError}</span>
                  </div>
                )}
              </div>

              {/* Live FIFO Allocation Preview */}
              <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1e3a8a] flex items-center gap-1.5">
                    <GitCommitHorizontal className="w-4 h-4" />
                    <span>
                      {language === 'hi'
                        ? '2. तत्काल FIFO आवंटन पूर्वावलोकन (प्राथमिक मांग पत्र सर्वप्रथम)'
                        : '2. Live FIFO Allocation Preview (Oldest Requisition First)'}
                    </span>
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    {language === 'hi' ? 'दर्ज दिनांक क्रमानुसार' : 'Sorted by createdAt ASC'}
                  </span>
                </div>

                {!liveFifoPreview || liveFifoPreview.allocations.length === 0 ? (
                  <p className="text-xs text-slate-600 italic">
                    {language === 'hi'
                      ? 'मांग पत्रों में स्वचालित FIFO वितरण देखने हेतु ऊपर शून्य से अधिक मात्रा दर्ज करें।'
                      : 'Enter a positive quantity above to preview automatic FIFO distribution across source TO requisitions.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[206px] overflow-y-auto pr-1">
                    {liveFifoPreview.allocations.map((alloc, idx) => {
                      const updatedReq = liveFifoPreview.updatedRequests.find(
                        (r) => r.id === alloc.requestId
                      );
                      return (
                        <div
                          key={`${alloc.requestId}-${alloc.itemName}-${idx}`}
                          className="p-3 rounded-lg bg-white border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#1e3a8a]">
                              {alloc.requestId}
                            </span>
                            <span className="font-semibold text-slate-800">
                              ({alloc.toName})
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                            <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              +{alloc.allocatedQty} {alloc.itemName} {language === 'hi' ? 'आवंटित' : 'Allocated'}
                            </span>
                          </div>
                          {updatedReq && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-slate-500">
                                {language === 'hi' ? 'अंतिम स्थिति:' : 'Resulting Status:'}
                              </span>
                              <StatusBadge status={updatedReq.status} size="sm" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedPo(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#0f766e] hover:bg-[#115e59] shadow-2xs transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{language === 'hi' ? 'चालान प्राप्ति की पुष्टि करें' : 'Confirm Challan Receipt'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
