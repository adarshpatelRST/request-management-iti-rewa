import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  AlertTriangle,
  Truck,
  CheckSquare,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { CompletedOrdersSection } from '../../components/store/CompletedOrdersSection';

export const StoreDashboardPage: React.FC = () => {
  const { catalogItems, purchaseOrders, requests } = useStore();
  const { language } = useLanguage();
  const navigate = useNavigate();

  const lowStockItems = catalogItems.filter(
    (c) => c.currentStock <= c.minThreshold
  );
  const activePosAwaitingDelivery = purchaseOrders.filter(
    (p) => p.status === 'PURCHASE_IN_PROGRESS'
  );
  const pendingDirectIssues = requests.filter(
    (r) => r.status === 'APPROVED_FOR_STORE'
  );

  const kpis = [
    {
      label: language === 'hi' ? 'कुल कैटलॉग सामग्री' : 'Total Catalog SKUs',
      value: catalogItems.length,
      sub:
        language === 'hi'
          ? 'मानकीकृत निविदा उपभोग्य सामग्री एवं उपकरण'
          : 'Standardized Tender consumables & instruments',
      icon: Package,
      color: 'text-[#1e3a8a]',
      bg: 'bg-indigo-50 border-indigo-200',
    },
    {
      label: language === 'hi' ? 'कम स्टॉक चेतावनियां' : 'Low Stock Alerts',
      value: lowStockItems.length,
      sub:
        language === 'hi'
          ? 'न्यूनतम सीमा पर अथवा उससे कम सामग्री'
          : 'SKUs at or below minimum threshold',
      icon: AlertTriangle,
      color: 'text-rose-700',
      bg: 'bg-rose-50 border-rose-200',
    },
    {
      label:
        language === 'hi'
          ? 'प्रदाय प्रतीक्षारत सक्रिय PO'
          : 'Active POs Awaiting Delivery',
      value: activePosAwaitingDelivery.length,
      sub:
        language === 'hi'
          ? 'विक्रेता चालान आवक एवं FIFO आवंटन लंबित'
          : 'Vendor challan inward & FIFO allocation pending',
      icon: Truck,
      color: 'text-[#0f766e]',
      bg: 'bg-teal-50 border-teal-200',
    },
    {
      label:
        language === 'hi' ? 'लंबित भंडार प्रदाय' : 'Pending Direct Store Issues',
      value: pendingDirectIssues.length,
      sub:
        language === 'hi'
          ? 'प्राचार्य द्वारा स्वीकृत सीधे स्टॉक आवंटन'
          : 'Principal-sanctioned direct shelf allocations',
      icon: CheckSquare,
      color: 'text-amber-700',
      bg: 'bg-amber-50 border-amber-200',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        badgeText={
          language === 'hi'
            ? 'केंद्रीय भंडार कार्यसंचालन'
            : 'CENTRAL STORE OPERATIONS'
        }
        title={
          language === 'hi'
            ? 'केंद्रीय भंडार — सामग्री स्टॉक, चालान आवक एवं प्रदाय'
            : 'Central Store — Inventory, Challan Receiving & Direct Issue'
        }
        subtitle={
          language === 'hi'
            ? 'विक्रेता चालान आवक का प्रबंधन करें'
            : 'Manage inward vendor challans'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/store/receiving')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-[#1e3a8a] hover:bg-[#172554] shadow-2xs transition-colors cursor-pointer"
            >
              <Truck className="w-4 h-4" />
              <span>
                {language === 'hi'
                  ? `आवक चालान प्राप्ति (${activePosAwaitingDelivery.length})`
                  : `Inward Challan Receiving (${activePosAwaitingDelivery.length})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/store/issues')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-[#0f766e] bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
            >
              <CheckSquare className="w-4 h-4" />
              <span>
                {language === 'hi'
                  ? `सीधा भंडार प्रदाय (${pendingDirectIssues.length})`
                  : `Direct Store Issues (${pendingDirectIssues.length})`}
              </span>
            </button>
          </div>
        }
      />

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-xl border border-[#e2e8f0] p-5 shadow-2xs flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {kpi.label}
                  </p>
                  <p className="mt-2 text-3xl font-extrabold font-mono text-slate-900 tabular-nums">
                    {kpi.value}
                  </p>
                </div>
                <div
                  className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${kpi.bg} ${kpi.color}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] text-slate-500 leading-relaxed">{kpi.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Completed Orders Table (Inward Receiving & Direct Store Issues) */}
      <CompletedOrdersSection />
    </div>
  );
};
