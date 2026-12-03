import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Edit3,
  X,
  CheckCircle2,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../context/StoreContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { DataTable, DataTableColumn } from '../../components/ui/DataTable';
import { ModuleFilterBar, FilterField } from '../../components/ui/ModuleFilterBar';
import { DropSearch, ComboboxItem } from '../../components/ui/DropSearch';
import { FormInput } from '../../components/ui/FormFields';
import { VoiceTypeToggle } from '../../components/ui/VoiceTypeToggle';
import { ActionIconButton } from '../../components/ui/ActionIconButton';
import { findDuplicateAwakHolder } from '../../utils/storeLogic';
import { User } from '../../types';

export const AdminToAwakMappingPage: React.FC = () => {
  const { users, updateToAwakNumber } = useStore();
  const { t, language } = useLanguage();

  const [searchQuery, setSearchQuery] = useState('');
  const [tradeFilter, setTradeFilter] = useState('ALL');

  const [editingTo, setEditingTo] = useState<User | null>(null);
  const [awakInput, setAwakInput] = useState('');
  const [awakError, setAwakError] = useState('');

  const toUsers = useMemo(
    () => users.filter((u) => u.role === 'TO'),
    [users]
  );

  const tradeOptions: ComboboxItem[] = useMemo(() => {
    const depts = Array.from(new Set(toUsers.map((u) => u.department))).sort();
    return depts.map((d) => ({
      id: d,
      label: t(`trade.${d}`) !== `trade.${d}` ? t(`trade.${d}`) : d,
    }));
  }, [toUsers, t]);

  const filteredTos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return toUsers.filter((u) => {
      const matchesTrade = tradeFilter === 'ALL' || u.department === tradeFilter;
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        (u.awakNumber || '').toLowerCase().includes(q);
      return matchesTrade && matchesSearch;
    });
  }, [toUsers, tradeFilter, searchQuery]);

  const openEditAwakModal = (toUser: User) => {
    setEditingTo(toUser);
    setAwakInput(toUser.awakNumber || '');
    setAwakError('');
  };

  const handleSaveAwak = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTo) return;

    const trimmed = awakInput.trim();
    if (!trimmed) {
      setAwakError(
        language === 'hi'
          ? 'आवक (इनवर्ड) क्रमांक दर्ज करना अनिवार्य है।'
          : 'Awak (Inward) Number is required.'
      );
      return;
    }

    const duplicateHolder = findDuplicateAwakHolder(users, trimmed, editingTo.id);
    if (duplicateHolder) {
      setAwakError(
        language === 'hi'
          ? `आवक क्रमांक "${trimmed}" पहले से ${duplicateHolder.name} (${duplicateHolder.department}) को आवंटित है। आवक क्रमांक अद्वितीय होना अनिवार्य है।`
          : `Awak (Inward) Number "${trimmed}" is already assigned to ${duplicateHolder.name} (${duplicateHolder.department}). Awak numbers must be unique.`
      );
      return;
    }

    const result = updateToAwakNumber(editingTo.id, trimmed);
    if (!result.success) {
      setAwakError(
        result.error ||
          (language === 'hi'
            ? 'आवक क्रमांक अद्यतन करने में त्रुटि।'
            : 'Failed to update Awak number.')
      );
      return;
    }

    toast.success(
      language === 'hi'
        ? `${editingTo.name} के लिए आवक क्रमांक ${trimmed} सफलतापूर्वक अद्यतन किया गया!`
        : `Awak Number updated to ${trimmed} for ${editingTo.name}!`
    );
    setEditingTo(null);
  };

  const columns: DataTableColumn<User>[] = [
    {
      id: 'name',
      header: language === 'hi' ? 'प्रशिक्षण अधिकारी (TO)' : 'Training Officer (TO)',
      accessor: (u) => u.name,
      sortable: true,
      cell: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.name}</p>
          <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      id: 'department',
      header: language === 'hi' ? 'व्यवसाय / ट्रेड' : 'Trade / Department',
      accessor: (u) => u.department,
      sortable: true,
      cell: (u) => (
        <span className="text-xs font-semibold text-slate-700">
          {t(`trade.${u.department}`) !== `trade.${u.department}`
            ? t(`trade.${u.department}`)
            : u.department}
        </span>
      ),
    },
    {
      id: 'supervisor',
      header: language === 'hi' ? 'पर्यवेक्षक टी.एस.' : 'Supervising TS',
      accessor: (u) => u.assignedTsId || '',
      cell: (u) => {
        const ts = users.find((tUser) => tUser.id === u.assignedTsId);
        return ts ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 text-[#0f766e] border border-teal-200">
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>TS: {ts.name}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400 italic">
            {language === 'hi' ? 'आवंटित नहीं' : 'Not Assigned'}
          </span>
        );
      },
    },
    {
      id: 'awakNumber',
      header: language === 'hi' ? 'आवक (इनवर्ड) क्रमांक' : 'Awak (Inward) No.',
      accessor: (u) => u.awakNumber || '',
      sortable: true,
      cell: (u) =>
        u.awakNumber?.trim() ? (
          <span className="font-mono text-xs font-bold text-[#1e3a8a] bg-indigo-50 px-2.5 py-1 rounded border border-indigo-200 whitespace-nowrap">
            {u.awakNumber}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <AlertCircle className="w-3 h-3" />
            <span>{language === 'hi' ? 'निर्धारित नहीं' : 'Not Configured'}</span>
          </span>
        ),
    },
    {
      id: 'actions',
      header: t('col.actions'),
      align: 'right',
      width: '76px',
      minWidth: '72px',
      wrapText: false,
      cell: (u) => (
        <ActionIconButton
          icon={<Edit3 className="w-4 h-4" />}
          label={language === 'hi' ? 'आवक क्रमांक अद्यतन करें' : 'Update Awak No.'}
          ariaLabel={`Update Awak Number for ${u.name}`}
          variant="indigo"
          onClick={() => openEditAwakModal(u)}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        badgeText={
          language === 'hi'
            ? 'आवक क्रमांक विन्यास'
            : 'INWARD REGISTER CONFIGURATION'
        }
        title={
          language === 'hi'
            ? 'टी.ओ. एवं आवक क्रमांक मैपिंग'
            : 'TO & Awak Mapping'
        }
        subtitle={
          language === 'hi'
            ? 'प्रत्येक प्रशिक्षण अधिकारी (TO) के लिए स्थायी आवक (इनवर्ड) पंजी क्रमांक निर्धारित एवं अद्यतन करें।'
            : 'Configure and update the TO-specific Awak (Inward) register number mapped to each Training Officer.'
        }
      />

      <ModuleFilterBar
        title={
          language === 'hi'
            ? 'टी.ओ. एवं आवक मैपिंग फ़िल्टर करें'
            : 'Filter TO & Awak Mappings'
        }
        onReset={() => {
          setSearchQuery('');
          setTradeFilter('ALL');
        }}
        hasActiveFilters={searchQuery.trim() !== '' || tradeFilter !== 'ALL'}
      >
        <FilterField
          label={
            language === 'hi'
              ? 'नाम / ईमेल / आवक क्रमांक खोजें'
              : 'Search TO Name / Email / Awak No.'
          }
          htmlFor="admin-awak-search"
        >
          <input
            id="admin-awak-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'नाम, ईमेल या आवक क्रमांक दर्ज करें...'
                : 'Search TO name, email, or Awak number...'
            }
            className="w-full h-10 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 bg-white focus:outline-none focus:border-[#1e3a8a]"
          />
        </FilterField>

        <FilterField
          label={language === 'hi' ? 'व्यवसाय / ट्रेड' : 'Trade / Department'}
          htmlFor="admin-awak-trade"
        >
          <DropSearch
            placeholder={language === 'hi' ? 'सभी व्यवसाय' : 'All Trades'}
            searchPlaceholder={
              language === 'hi' ? 'व्यवसाय खोजें...' : 'Search trade...'
            }
            allOption={{
              id: 'ALL',
              label: language === 'hi' ? 'सभी व्यवसाय' : 'All Trades',
            }}
            value={tradeFilter === 'ALL' ? null : tradeFilter}
            onChange={(val) => setTradeFilter(val ?? 'ALL')}
            items={tradeOptions}
            width="w-full"
          />
        </FilterField>
      </ModuleFilterBar>

      <div className="bg-white rounded-xl border border-[#e2e8f0] shadow-2xs p-5">
        <DataTable
          data={filteredTos}
          columns={columns}
          keyExtractor={(u) => u.id}
          emptyTitle={
            language === 'hi'
              ? 'कोई प्रशिक्षण अधिकारी (TO) नहीं मिला'
              : 'No Training Officers Found'
          }
          emptyDescription={
            language === 'hi'
              ? 'सभी टी.ओ. देखने हेतु खोज फ़िल्टर साफ़ करें।'
              : 'Reset active filters to view all Training Officer Awak mappings.'
          }
        />
      </div>

      {/* Modal: Update TO Awak Number */}
      {editingTo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-awak-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 md:p-6 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg my-auto overflow-hidden flex flex-col">
            <div className="px-5 sm:px-6 py-3.5 sm:py-4 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FileSpreadsheet className="w-5 h-5 text-[#0f766e] shrink-0" />
                <div className="min-w-0">
                  <h2 id="edit-awak-modal-title" className="text-sm font-bold text-slate-900 truncate">
                    {language === 'hi'
                      ? `आवक क्रमांक अद्यतन करें — ${editingTo.name}`
                      : `Update Awak Number — ${editingTo.name}`}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {t(`trade.${editingTo.department}`) !== `trade.${editingTo.department}`
                      ? t(`trade.${editingTo.department}`)
                      : editingTo.department}{' '}
                    • {editingTo.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <VoiceTypeToggle targetInputId="to-awak-number-input" size="xs" variant="light" />
                <button
                  type="button"
                  aria-label="Close Update Awak Modal"
                  onClick={() => setEditingTo(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveAwak} noValidate className="p-6 space-y-4">
              <FormInput
                id="to-awak-number-input"
                label={language === 'hi' ? 'आवक (इनवर्ड) क्रमांक' : 'Awak (Inward) Number'}
                required
                placeholder="e.g., ITI/REWA/AVK/2026/101"
                value={awakInput}
                onChange={(e) => {
                  setAwakInput(e.target.value);
                  if (awakError) setAwakError('');
                }}
                error={awakError}
                helperText={
                  language === 'hi'
                    ? 'यह आवक क्रमांक इस टी.ओ. से संबंधित क्रय आदेशों में स्वतः लागू होगा।'
                    : 'This Awak number automatically applies to Purchase Orders linked to this Training Officer.'
                }
              />

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingTo(null)}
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
                    {language === 'hi' ? 'आवक क्रमांक सहेजें' : 'Save Awak Number'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
