import React, { useState, useMemo, useEffect } from 'react';
import { Printer, CheckCircle2, X, Layers } from 'lucide-react';
import { format } from 'date-fns';
import { useLanguage } from '../../i18n/LanguageContext';
import { useStore } from '../../context/StoreContext';
import {
  PreviewLetterConsolidatedItem,
  calculateTenderTableTotals,
  resolveAwakNumbersForRequests,
} from '../../utils/storeLogic';
import { printElementById } from '../../utils/printUtility';
import { ItemType } from '../../types';

function formatRupees(amount: number): string {
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export interface ForwardingLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  requisitionIds: string[];
  items: PreviewLetterConsolidatedItem[];
  purchaseOfficerName: string;
  principalName: string;
  awakNumber?: string;
  jawakNumber?: string;
  avakJavakNumber?: string;
  letterDate?: string;
  poId?: string;
  lockedOrderType?: ItemType;
  onConfirmPrintedAndMove?: (
    itemType: ItemType,
    eligibleRequestIds: string[]
  ) => void;
}

/**
 * Reusable Official Hindi/English Consolidated Forwarding Letter Preview & Print Modal.
 * Supports toggling strictly between Tender and Non-Tender order tables so each Purchase Order
 * contains only a single ItemType.
 */
export const ForwardingLetterModal: React.FC<ForwardingLetterModalProps> = ({
  isOpen,
  onClose,
  requisitionIds,
  items,
  purchaseOfficerName,
  principalName,
  awakNumber,
  jawakNumber,
  avakJavakNumber,
  letterDate,
  poId,
  lockedOrderType,
  onConfirmPrintedAndMove,
}) => {
  const { language } = useLanguage();
  const { requests, users } = useStore();
  const [isPrinting, setIsPrinting] = useState(false);

  const tenderConsolidated = useMemo(
    () => items.filter((i) => i.itemType === 'TENDER'),
    [items]
  );

  const nonTenderConsolidated = useMemo(
    () => items.filter((i) => i.itemType === 'NON_TENDER'),
    [items]
  );

  const defaultTab: ItemType = useMemo(() => {
    if (lockedOrderType) return lockedOrderType;
    if (tenderConsolidated.length > 0) return 'TENDER';
    if (nonTenderConsolidated.length > 0) return 'NON_TENDER';
    return 'TENDER';
  }, [lockedOrderType, tenderConsolidated.length, nonTenderConsolidated.length]);

  const [activeType, setActiveType] = useState<ItemType>(defaultTab);

  useEffect(() => {
    if (isOpen) {
      setActiveType(defaultTab);
    }
  }, [isOpen, defaultTab, poId]);

  const { lineTotals: tenderLineTotals, grandTotal: tenderGrandTotal } = useMemo(
    () => calculateTenderTableTotals(tenderConsolidated),
    [tenderConsolidated]
  );

  const activeItems =
    activeType === 'TENDER' ? tenderConsolidated : nonTenderConsolidated;

  const activeRequisitionIds = useMemo(() => {
    if (activeItems.length === 0) return [];
    const set = new Set<string>();
    for (const item of activeItems) {
      for (const src of item.sourceBreakdown || []) {
        set.add(src.requestId);
      }
    }
    return set.size > 0 ? Array.from(set) : requisitionIds;
  }, [activeItems, requisitionIds]);

  if (!isOpen) return null;

  const parsedDate = letterDate ? new Date(letterDate) : new Date();
  const displayDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const resolvedAwak =
    awakNumber?.trim() ||
    resolveAwakNumbersForRequests(activeRequisitionIds, requests, users);
  const trimmedJawak = jawakNumber?.trim() || avakJavakNumber?.trim() || '';
  const requisitionsLabel =
    activeRequisitionIds.length > 0
      ? activeRequisitionIds.join(', ')
      : poId || '—';

  const handlePrintLetter = async () => {
    if (activeItems.length === 0) return;
    setIsPrinting(true);
    try {
      await printElementById('printable-forwarding-letter', '');
    } catch (err) {
      console.error('Print failure, falling back to window.print', err);
      window.print();
    } finally {
      setIsPrinting(false);
    }
  };

  const tenderDisabled = Boolean(
    lockedOrderType && lockedOrderType !== 'TENDER' && tenderConsolidated.length === 0
  );
  const nonTenderDisabled = Boolean(
    lockedOrderType &&
      lockedOrderType !== 'NON_TENDER' &&
      nonTenderConsolidated.length === 0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hindi-print-letter-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-6 overflow-y-auto"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden">
        {/* Modal Top Bar (Hidden when printing) */}
        <div className="px-6 py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between no-print">
          <div className="flex items-center gap-2.5">
            <Printer className="w-5 h-5 text-[#1e3a8a]" />
            <div>
              <h2 id="hindi-print-letter-title" className="text-sm font-bold text-slate-900">
                {language === 'hi'
                  ? `शासकीय समेकित अग्रसारण पत्र पूर्वावलोकन${
                      poId ? ` — ${poId}` : ''
                    }`
                  : `Official Consolidated Forwarding Letter Preview${
                      poId ? ` — ${poId}` : ''
                    }`}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Print Preview Modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tender / Non-Tender Segmented Toggle Bar (Hidden when printing) */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <Layers className="w-3.5 h-3.5 text-[#1e3a8a]" />
              <span>{language === 'hi' ? 'क्रय आदेश श्रेणी:' : 'Order Type:'}</span>
            </span>

            <div
              role="tablist"
              aria-label={language === 'hi' ? 'सामग्री श्रेणी चुनें' : 'Select Order Item Type'}
              className="inline-flex items-center p-1 rounded-xl bg-slate-200/80 border border-slate-300/70 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeType === 'TENDER'}
                disabled={tenderDisabled}
                onClick={() => setActiveType('TENDER')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeType === 'TENDER'
                    ? 'bg-[#1e3a8a] text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {language === 'hi' ? 'निविदा (Tender)' : 'Tender'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeType === 'NON_TENDER'}
                disabled={nonTenderDisabled}
                onClick={() => setActiveType('NON_TENDER')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  activeType === 'NON_TENDER'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {language === 'hi' ? 'गैर-निविदा (Non-Tender)' : 'Non-Tender'}
              </button>
            </div>
          </div>
        </div>

        {/* Printable A4 Document Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-8 bg-slate-100">
          <div
            id="printable-forwarding-letter"
            className="bg-white mx-auto max-w-[210mm] border border-slate-300 shadow-sm p-4 sm:p-10 text-slate-950 space-y-6"
          >
            {/* Official Hindi Institutional Header */}
            <div className="text-center border-b-2 border-slate-900 pb-4 space-y-1 hindi-header avoid-break">
              <p className="text-xs font-semibold uppercase tracking-widest text-slate-600">
                मध्यप्रदेश शासन, कौशल विकास संचालनालय
              </p>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-950">
                कार्यालय प्राचार्य, शासकीय औद्योगिक प्रशिक्षण संस्था (ITI), रीवा (म.प्र.)
              </h1>
              <p className="text-xs text-slate-700">
                रीवा-सतना मार्ग, रीवा (म.प्र.) - 486001 | संस्था कोड: ITI-RW-04
              </p>
            </div>

            {/* Dispatch Numbers (TO-mapped Awak + Outward Jawak) & Date */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs sm:text-sm font-semibold border-b border-slate-200 pb-3 avoid-break">
              <div className="space-y-1">
                {resolvedAwak && (
                  <div>
                    <span>आवक क्रमांक: </span>
                    <span className="font-mono">{resolvedAwak}</span>
                  </div>
                )}
                <div>
                  {trimmedJawak ? (
                    <span>
                      जावक क्रमांक: <span className="font-mono">{trimmedJawak}</span>
                    </span>
                  ) : (
                    <>
                      <span>जावक क्रमांक / क्रय / 2026 / ................</span>
                      <span className="ml-2 text-[11px] font-normal text-slate-500">
                        (जावक सील हेतु रिक्त)
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div>
                <span>दिनांक: {format(displayDate, 'dd/MM/yyyy')}</span>
              </div>
            </div>

            {/* Recipient & Subject in Hindi */}
            <div className="space-y-3 text-xs sm:text-sm leading-relaxed avoid-break">
              <div>
                <p className="font-bold">प्रति,</p>
                <p className="pl-4 font-semibold">
                  प्राचार्य महोदय / क्रय समिति,
                </p>
                <p className="pl-4">शासकीय आई.टी.आई. रीवा (म.प्र.)</p>
              </div>

              <div className="bg-slate-50 p-3 rounded border border-slate-200">
                <p className="font-bold">
                  विषय: प्रशिक्षण अधिकारियों (TO) से प्राप्त एवं प्रशिक्षण अधीक्षक (TS)
                  व प्राचार्य द्वारा अनुमोदित सामग्री की समेकित क्रय स्वीकृति एवं आदेश
                  जारी करने बाबत्।
                </p>
              </div>

              <p>
                <strong>महोदय,</strong>
                <br />
                उपरोक्त विषयान्तर्गत संस्था के विभिन्न व्यवसायों (Trades) से प्राप्त
                अनुमोदित मांग पत्रों (Requisitions:{' '}
                <span className="font-mono font-bold">{requisitionsLabel}</span>) का
                समेकित विवरण निम्नानुसार है:
              </p>
            </div>

            {/* Single Specific Table Based on Active Toggle (Tender OR Non-Tender) */}
            {activeType === 'TENDER' ? (
              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wide">
                  {language === 'hi'
                    ? 'निविदा सामग्री (अनुमोदित कैटलॉग सामग्री)'
                    : 'Tender Order Items (Approved Catalog Material)'}
                </h3>
                {tenderConsolidated.length === 0 ? (
                  <p className="text-xs italic text-slate-500 border border-slate-200 p-3 rounded">
                    {language === 'hi'
                      ? 'चयनित मांग पत्रों में कोई लंबित मानक निविदा सामग्री नहीं है।'
                      : 'No pending standard Tender catalog items in selected requisitions.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full table-fixed border-collapse border border-slate-800 text-xs box-border letter-preview-table">
                      <colgroup>
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '42%' }} />
                        <col style={{ width: '16%' }} />
                        <col style={{ width: '17%' }} />
                        <col style={{ width: '17%' }} />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-100 text-slate-900">
                          <th className="border border-slate-800 px-2.5 py-2 text-center font-bold">
                            {language === 'hi' ? 'क्र.सं.' : 'S.No.'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-left font-bold">
                            {language === 'hi' ? 'सामग्री का नाम' : 'Item Name'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-right font-bold">
                            {language === 'hi' ? 'मात्रा (इकाई)' : 'Quantity (Unit)'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-right font-bold">
                            {language === 'hi'
                              ? 'दर प्रति इकाई (₹)'
                              : 'Rate per Unit (₹)'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-right font-bold">
                            {language === 'hi' ? 'कुल राशि (₹)' : 'Total Amount (₹)'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {tenderConsolidated.map((item, idx) => (
                          <tr key={item.id} className="align-top avoid-break">
                            <td className="border border-slate-800 px-2.5 py-2 text-center font-mono">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 font-semibold text-slate-900 break-words [overflow-wrap:anywhere] [word-break:break-word]">
                              {item.itemName}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 text-right font-mono font-extrabold text-slate-950 whitespace-nowrap">
                              {item.orderedQty} {item.unit}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 text-right font-mono text-slate-900 whitespace-nowrap">
                              ₹{formatRupees(item.ratePerUnit)}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 text-right font-mono font-bold text-slate-950 whitespace-nowrap">
                              ₹{formatRupees(tenderLineTotals[idx] ?? 0)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-100 font-bold text-slate-950 avoid-break">
                          <td
                            colSpan={4}
                            className="border border-slate-800 px-2.5 py-2 text-right font-bold"
                          >
                            {language === 'hi' ? 'कुल योग (Total)' : 'Total'}
                          </td>
                          <td className="border border-slate-800 px-2.5 py-2 text-right font-mono font-extrabold whitespace-nowrap">
                            ₹{formatRupees(tenderGrandTotal)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wide">
                  {language === 'hi'
                    ? 'गैर-निविदा सामग्री (विशेष / तदर्थ आवश्यकता)'
                    : 'Non-Tender Order Items (Special / Ad-hoc Requirement)'}
                </h3>
                {nonTenderConsolidated.length === 0 ? (
                  <p className="text-xs italic text-slate-500 border border-slate-200 p-3 rounded">
                    {language === 'hi'
                      ? 'चयनित मांग पत्रों में कोई लंबित गैर-निविदा सामग्री नहीं है।'
                      : 'No pending Non-Tender / ad-hoc items in selected requisitions.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full table-fixed border-collapse border border-slate-800 text-xs box-border letter-preview-table">
                      <colgroup>
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '44%' }} />
                        <col style={{ width: '18%' }} />
                        <col style={{ width: '30%' }} />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-100 text-slate-900">
                          <th className="border border-slate-800 px-2.5 py-2 text-center font-bold">
                            {language === 'hi' ? 'क्र.सं.' : 'S.No.'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-left font-bold">
                            {language === 'hi' ? 'सामग्री का नाम' : 'Item Name'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-right font-bold">
                            {language === 'hi' ? 'मात्रा (इकाई)' : 'Quantity (Unit)'}
                          </th>
                          <th className="border border-slate-800 px-2.5 py-2 text-left font-bold">
                            {language === 'hi'
                              ? 'तकनीकी विशिष्टताएं'
                              : 'Technical Specifications'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {nonTenderConsolidated.map((item, idx) => (
                          <tr key={item.id} className="align-top avoid-break">
                            <td className="border border-slate-800 px-2.5 py-2 text-center font-mono">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 font-semibold text-slate-900 break-words [overflow-wrap:anywhere] [word-break:break-word]">
                              {item.itemName}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 text-right font-mono font-extrabold text-slate-950 whitespace-nowrap">
                              {item.orderedQty} {item.unit}
                            </td>
                            <td className="border border-slate-800 px-2.5 py-2 text-slate-700 text-[11px] break-words [overflow-wrap:anywhere] [word-break:break-word] whitespace-pre-wrap">
                              {item.specifications ||
                                (language === 'hi'
                                  ? 'गैर-निविदा / तदर्थ कार्यशाला आवश्यकता'
                                  : 'Non-Tender / Ad-hoc Workshop Requirement')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Hindi Closing & Official Signature Block */}
            <div className="pt-4 space-y-6 text-xs sm:text-sm signature-block avoid-break">
              <p className="leading-relaxed">
                उपरोक्त समेकित सामग्री के क्रय हेतु आगामी कार्यवाही एवं आवक/जावक क्रमांक
                दर्ज कर क्रय आदेश जारी करने हेतु सादर प्रस्तुत।
              </p>

              <div className="grid grid-cols-2 gap-8 pt-6 border-t border-slate-300">
                <div className="text-center space-y-1">
                  <div className="h-12"></div>
                  <p className="font-bold text-slate-950 text-xs sm:text-sm">
                    ({purchaseOfficerName})
                  </p>
                  <p className="font-semibold text-slate-800 text-xs">
                    प्रभारी क्रय शाखा (Purchase Officer)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    शासकीय औद्योगिक प्रशिक्षण संस्था (ITI), रीवा (म.प्र.)
                  </p>
                </div>
                <div className="text-center space-y-1">
                  <div className="h-12"></div>
                  <p className="font-bold text-slate-950 text-xs sm:text-sm">
                    ({principalName})
                  </p>
                  <p className="font-semibold text-slate-800 text-xs">
                    प्राचार्य (Principal)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    शासकीय औद्योगिक प्रशिक्षण संस्था (ITI), रीवा (म.प्र.)
                  </p>
                </div>
              </div>

              {/* Page Footer / Number (Shown in on-screen modal preview, suppressed during print in favor of @bottom-right counter) */}
              <div className="flex items-center justify-end pt-4 border-t border-slate-200 text-[11px] font-mono text-slate-500 no-print">
                <span className="print-page-footer">पृष्ठ / Page 1</span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer Actions (Hidden during print) */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
          >
            {onConfirmPrintedAndMove
              ? language === 'hi'
                ? 'रद्द करें'
                : 'Cancel'
              : language === 'hi'
              ? 'बंद करें'
              : 'Close'}
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isPrinting || activeItems.length === 0}
              onClick={handlePrintLetter}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-[#1e3a8a] bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Printer className="w-4 h-4" />
              <span>
                {isPrinting
                  ? language === 'hi'
                    ? 'प्रिंट तैयार हो रहा है...'
                    : 'Preparing Print...'
                  : language === 'hi'
                  ? 'शासकीय पत्र प्रिंट करें'
                  : 'Print Official Letter'}
              </span>
            </button>

            {onConfirmPrintedAndMove && (
              <button
                type="button"
                disabled={activeItems.length === 0}
                onClick={() =>
                  onConfirmPrintedAndMove(activeType, activeRequisitionIds)
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#0f766e] hover:bg-[#115e59] shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {language === 'hi' ? 'आदेश जनरेट करें' : 'Generate Order'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
