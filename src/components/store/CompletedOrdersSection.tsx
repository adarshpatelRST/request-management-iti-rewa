import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  PackageCheck,
  Truck,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { ModuleFilterBar } from '../ui/ModuleFilterBar';
import { StatusBadge, RequestItemsSummaryCell } from '../ui/StatusBadge';
import { RequestDetailsModal } from '../ui/RequestDetailsModal';
import { ActionIconButton } from '../ui/ActionIconButton';
import {
  getPurchaseOrderAwakNumber,
  getPurchaseOrderItemType,
  getPurchaseOrderJawakNumber,
  getRequestAwakNumber,
} from '../../utils/storeLogic';
import { CatalogItem, MaterialRequest, PurchaseOrder, RequestItem } from '../../types';

type CompletedSource = 'INWARD_RECEIVING' | 'DIRECT_ISSUE';

interface CompletedOrderRow {
  uid: string;
  id: string;
  source: CompletedSource;
  orderType: 'TENDER' | 'NON_TENDER' | 'MIXED';
  itemsForSummary: RequestItem[];
  awakNumber: string;
  jawakNumber: string;
  partyOrSource: string;
  dateStr: string;
  status: PurchaseOrder['status'] | MaterialRequest['status'];
  searchBlob: string;
  po?: PurchaseOrder;
  request?: MaterialRequest;
}

const formatDisplayDate = (iso?: string): string => {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return format(parsed, 'dd MMM yyyy');
};

export const CompletedOrdersSection: React.FC = () => {
  const { purchaseOrders, requests, users } = useStore();
  const { t, language } = useLanguage();

  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | CompletedSource>('ALL');
  const [selectedRow, setSelectedRow] = useState<CompletedOrderRow | null>(null);

  const completedRows = useMemo<CompletedOrderRow[]>(() => {
    const poRows: CompletedOrderRow[] = purchaseOrders
      .filter((po) => po.status === 'COMPLETED')
      .map((po) => {
        const awakNumber = getPurchaseOrderAwakNumber(po, requests, users);
        const jawakNumber = getPurchaseOrderJawakNumber(po);
        const orderType = getPurchaseOrderItemType(po) ?? 'MIXED';
        const itemsForSummary: RequestItem[] = po.consolidatedItems.map((ci) => ({
          id: ci.id,
          catalogItemId: '',
          itemType: ci.itemType,
          itemName: ci.itemName,
          category: 'General' as CatalogItem['category'],
          unit: ci.unit,
          requestedQty: ci.orderedQty,
          receivedQty: ci.receivedQty,
          allocatedQty: ci.receivedQty,
        }));
        const latestChallanDate =
          po.challans.length > 0
            ? po.challans[po.challans.length - 1].receivedDate
            : po.createdAt;
        const partyOrSource = po.sourceRequestIds.join(', ');
        const challanNums = po.challans.map((c) => c.challanNumber).join(' ');
        const itemNames = po.consolidatedItems.map((i) => i.itemName).join(' ');

        return {
          uid: `PO-${po.id}`,
          id: po.id,
          source: 'INWARD_RECEIVING',
          orderType,
          itemsForSummary,
          awakNumber,
          jawakNumber,
          partyOrSource,
          dateStr: latestChallanDate || po.createdAt,
          status: po.status,
          searchBlob: [
            po.id,
            awakNumber,
            jawakNumber,
            partyOrSource,
            challanNums,
            itemNames,
            'inward receiving',
          ]
            .join(' ')
            .toLowerCase(),
          po,
        };
      });

    const directIssueRows: CompletedOrderRow[] = requests
      .filter(
        (r) =>
          r.routingDestination === 'STORE' &&
          (r.status === 'ITEM_RECEIVED_AT_STORE' || r.status === 'CLOSED')
      )
      .map((req) => {
        const hasTender = req.items.some((i) => i.itemType === 'TENDER');
        const hasNonTender = req.items.some((i) => i.itemType === 'NON_TENDER');
        const orderType =
          hasTender && !hasNonTender
            ? 'TENDER'
            : !hasTender && hasNonTender
            ? 'NON_TENDER'
            : 'MIXED';
        const awakNumber = getRequestAwakNumber(req, users);
        const partyOrSource = `${req.toName} (${req.department})`;
        const itemNames = req.items.map((i) => i.itemName).join(' ');

        return {
          uid: `DIR-${req.id}`,
          id: req.id,
          source: 'DIRECT_ISSUE',
          orderType,
          itemsForSummary: req.items,
          awakNumber,
          jawakNumber: '',
          partyOrSource,
          dateStr: req.createdAt,
          status: req.status,
          searchBlob: [
            req.id,
            awakNumber,
            req.toName,
            req.department,
            itemNames,
            'direct store issues',
          ]
            .join(' ')
            .toLowerCase(),
          request: req,
        };
      });

    return [...poRows, ...directIssueRows].sort(
      (a, b) => new Date(b.dateStr).getTime() - new Date(a.dateStr).getTime()
    );
  }, [purchaseOrders, requests, users]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return completedRows.filter((row) => {
      if (sourceFilter !== 'ALL' && row.source !== sourceFilter) return false;
      if (q && !row.searchBlob.includes(q)) return false;
      return true;
    });
  }, [completedRows, searchQuery, sourceFilter]);

  const inwardCount = useMemo(
    () => completedRows.filter((r) => r.source === 'INWARD_RECEIVING').length,
    [completedRows]
  );
  const directCount = useMemo(
    () => completedRows.filter((r) => r.source === 'DIRECT_ISSUE').length,
    [completedRows]
  );

  const columns: DataTableColumn<CompletedOrderRow>[] = [
    {
      id: 'id',
      header: language === 'hi' ? 'आदेश / मांग क्र.' : 'Order / Req ID',
      accessor: (row) => row.id,
      sortable: true,
      width: '130px',
      minWidth: '120px',
      wrapText: false,
      cell: (row) => (
        <span className="font-mono font-bold text-[#1e3a8a] whitespace-nowrap">
          {row.id}
        </span>
      ),
    },
    {
      id: 'source',
      header: language === 'hi' ? 'स्रोत मॉड्यूल' : 'Order Source',
      accessor: (row) => row.source,
      sortable: true,
      width: '185px',
      minWidth: '170px',
      wrapText: false,
      cell: (row) =>
        row.source === 'INWARD_RECEIVING' ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-[#1e3a8a] border border-blue-200 whitespace-nowrap shrink-0">
            <Truck className="w-3 h-3" />
            <span>
              {language === 'hi' ? 'आवक प्राप्ति' : 'Inward Receiving'}
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap shrink-0">
            <PackageCheck className="w-3 h-3" />
            <span>
              {language === 'hi' ? 'सीधा भंडार प्रदाय' : 'Direct Store Issues'}
            </span>
          </span>
        ),
    },
    {
      id: 'jawak',
      header: language === 'hi' ? 'जावक क्र.' : 'Jawak No.',
      accessor: (row) => row.jawakNumber,
      wrapText: false,
      cell: (row) =>
        row.jawakNumber ? (
          <span className="font-mono text-xs font-semibold text-[#1e3a8a] bg-blue-50 px-2 py-0.5 rounded border border-blue-200 whitespace-nowrap">
            {row.jawakNumber}
          </span>
        ) : (
          <span className="text-xs font-mono text-slate-400">—</span>
        ),
    },
    {
      id: 'materials',
      header: t('col.requestedMaterials'),
      accessor: (row) => row.itemsForSummary.length,
      width: '205px',
      minWidth: '185px',
      wrapText: false,
      cell: (row) => <RequestItemsSummaryCell items={row.itemsForSummary} />,
    },
    {
      id: 'date',
      header: t('col.date'),
      accessor: (row) => row.dateStr,
      sortable: true,
      cell: (row) => (
        <span className="text-xs font-mono text-slate-600 whitespace-nowrap">
          {formatDisplayDate(row.dateStr)}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('col.status'),
      accessor: (row) => row.status,
      wrapText: false,
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      id: 'actions',
      header: t('col.actions'),
      accessor: (row) => row.id,
      align: 'right',
      width: '72px',
      minWidth: '68px',
      wrapText: false,
      cell: (row) => (
        <ActionIconButton
          icon={<Eye className="w-4 h-4" />}
          label={language === 'hi' ? 'आदेश विवरण देखें' : 'View Order'}
          ariaLabel={
            language === 'hi'
              ? `${row.id} का विवरण देखें`
              : `View Order ${row.id}`
          }
          variant="indigo"
          onClick={() => setSelectedRow(row)}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <ModuleFilterBar
        title={
          language === 'hi' ? 'पूर्ण आदेश खोज एवं फ़िल्टर' : 'Filter Completed Orders'
        }
        searchPlaceholder={
          language === 'hi'
            ? 'PO/मांग क्र., आवक/जावक, सामग्री या TO से खोजें...'
            : 'Search by ID, Awak/Jawak, item, TO, or challan...'
        }
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        categoryLabel={language === 'hi' ? 'आदेश स्रोत' : 'Order Source'}
        categoryValue={sourceFilter}
        onCategoryChange={(v) => setSourceFilter(v as 'ALL' | CompletedSource)}
        categoryOptions={[
          {
            value: 'ALL',
            label:
              language === 'hi'
                ? `सभी स्रोत (${completedRows.length})`
                : `All Sources (${completedRows.length})`,
          },
          {
            value: 'INWARD_RECEIVING',
            label:
              language === 'hi'
                ? `आवक प्राप्ति (${inwardCount})`
                : `Inward Receiving (${inwardCount})`,
          },
          {
            value: 'DIRECT_ISSUE',
            label:
              language === 'hi'
                ? `सीधा भंडार प्रदाय (${directCount})`
                : `Direct Store Issues (${directCount})`,
          },
        ]}
        hasActiveFilters={searchQuery !== '' || sourceFilter !== 'ALL'}
        onReset={() => {
          setSearchQuery('');
          setSourceFilter('ALL');
        }}
      />

      <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>
                {language === 'hi'
                  ? 'पूर्ण हो चुके आदेश (आवक एवं सीधा भंडार प्रदाय)'
                  : 'Completed Orders'}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {language === 'hi'
                ? 'आवक प्राप्ति एवं सीधे भंडार प्रदाय से पूर्ण हुए आदेश। पठन-मात्र विवरण देखने हेतु View Order आइकन पर क्लिक करें।'
                : 'Completed orders from both Inward Receiving and Direct Store Issues. Click View Order to inspect read-only details.'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#1e3a8a] font-semibold border border-blue-200">
              {language === 'hi' ? 'आवक प्राप्ति' : 'Inward Receiving'}: {inwardCount}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 font-semibold border border-teal-200">
              {language === 'hi' ? 'सीधा प्रदाय' : 'Direct Issues'}: {directCount}
            </span>
          </div>
        </div>

        <DataTable
          data={filteredRows}
          columns={columns}
          keyExtractor={(row) => row.uid}
          emptyTitle={
            language === 'hi'
              ? 'कोई पूर्ण आदेश उपलब्ध नहीं है'
              : 'No Completed Orders Found'
          }
          emptyDescription={
            language === 'hi'
              ? 'आवक प्राप्ति या सीधे भंडार प्रदाय से पूर्ण हुए आदेश यहाँ प्रदर्शित होंगे।'
              : 'Orders fulfilled via Inward Receiving or Direct Store Issues will appear here.'
          }
        />
      </div>

      {/* Read-only modal for Direct Store Issues */}
      {selectedRow?.source === 'DIRECT_ISSUE' && selectedRow.request && (
        <RequestDetailsModal
          request={selectedRow.request}
          onClose={() => setSelectedRow(null)}
        />
      )}

      {/* Read-only modal for Inward Receiving (Purchase Order) */}
      {selectedRow?.source === 'INWARD_RECEIVING' && selectedRow.po && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="completed-po-modal-title"
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 text-slate-900 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-emerald-700" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2
                      id="completed-po-modal-title"
                      className="text-sm font-bold font-mono text-slate-900 truncate"
                    >
                      {selectedRow.po.id} —{' '}
                      {language === 'hi'
                        ? 'पूर्ण क्रय आदेश विवरण'
                        : 'Completed Purchase Order Details'}
                    </h2>
                    <StatusBadge status={selectedRow.po.status} size="sm" />
                    <StatusBadge status={selectedRow.orderType} size="sm" />
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                    {language === 'hi' ? 'पठन-मात्र दृश्य' : 'Read-Only View'} •{' '}
                    {language === 'hi' ? 'आवक प्राप्ति' : 'Inward Receiving'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {language === 'hi' ? 'आवक क्र. (Awak No.)' : 'Awak No.'}
                  </p>
                  <p className="text-xs font-mono font-bold text-slate-900 mt-1">
                    {selectedRow.awakNumber || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    {language === 'hi' ? 'जावक क्र. (Jawak No.)' : 'Jawak No.'}
                  </p>
                  <p className="text-xs font-mono font-bold text-[#1e3a8a] mt-1">
                    {selectedRow.jawakNumber || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {language === 'hi' ? 'क्रय माध्यम एवं दिनांक' : 'Mode & Created'}
                  </p>
                  <p className="text-xs font-semibold text-slate-800 mt-1">
                    {selectedRow.po.procurementMode} •{' '}
                    <span className="font-mono">
                      {formatDisplayDate(selectedRow.po.createdAt)}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {language === 'hi' ? 'मूल मांग पत्र' : 'Linked Requisitions'}
                  </p>
                  <p className="text-xs font-mono font-semibold text-slate-800 mt-1">
                    {selectedRow.po.sourceRequestIds.join(', ') || '—'}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#1e3a8a]" />
                  <span>
                    {language === 'hi'
                      ? 'समेकित आदेशित एवं प्राप्त सामग्री'
                      : 'Consolidated Ordered & Received Items'}
                  </span>
                </h3>
                <div className="border border-slate-200 rounded-xl overflow-hidden overflow-x-auto">
                  <table className="w-full min-w-[500px] text-xs text-left">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5 font-bold w-12">
                          {language === 'hi' ? 'क्र.' : 'S.No.'}
                        </th>
                        <th className="px-3 py-2.5 font-bold">
                          {language === 'hi' ? 'सामग्री विवरण' : 'Material Name'}
                        </th>
                        <th className="px-3 py-2.5 font-bold text-right">
                          {language === 'hi' ? 'आदेशित' : 'Ordered'}
                        </th>
                        <th className="px-3 py-2.5 font-bold text-right">
                          {language === 'hi' ? 'कुल प्राप्त' : 'Received'}
                        </th>
                        <th className="px-3 py-2.5 font-bold text-right">
                          {language === 'hi' ? 'शेष' : 'Balance'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedRow.po.consolidatedItems.map((cItem, idx) => {
                        const balance = Math.max(
                          0,
                          cItem.orderedQty - cItem.receivedQty
                        );
                        return (
                          <tr key={cItem.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 font-mono text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <StatusBadge status={cItem.itemType} size="sm" />
                                <span className="font-semibold text-slate-900">
                                  {cItem.itemName}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-800">
                              {cItem.orderedQty} {cItem.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                              {cItem.receivedQty} {cItem.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                              {balance} {cItem.unit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {language === 'hi'
                      ? `दर्ज चालान (${selectedRow.po.challans.length})`
                      : `Recorded Challans (${selectedRow.po.challans.length})`}
                  </span>
                </h3>
                {selectedRow.po.challans.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">
                    {language === 'hi'
                      ? 'कोई चालान विवरण उपलब्ध नहीं है।'
                      : 'No challan records found.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedRow.po.challans.map((challan) => (
                      <div
                        key={challan.id}
                        className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-emerald-900 bg-white px-2.5 py-0.5 rounded border border-emerald-200">
                            {challan.challanNumber}
                          </span>
                          <span className="text-xs font-mono text-slate-600">
                            {formatDisplayDate(challan.receivedDate)}
                          </span>
                        </div>
                        {challan.remarks && (
                          <span className="text-xs text-slate-600 italic">
                            {challan.remarks}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end px-6 py-3.5 bg-slate-50 border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                {t('action.close') !== 'action.close'
                  ? t('action.close')
                  : language === 'hi'
                  ? 'बंद करें'
                  : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
