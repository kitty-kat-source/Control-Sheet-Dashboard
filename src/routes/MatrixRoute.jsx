import { useOutletContext } from 'react-router-dom';
import { ModusWcTypography } from '@trimble-oss/moduswebcomponents-react';
import ControlSheetTable from '../components/ControlSheetTable';

export default function MatrixRoute() {
  const { items, onSelectControl, onRunChecklist, showToast } =
    useOutletContext();
  return (
    <div className="page-section flex min-w-0 flex-col gap-4">
      <header className="page-header flex min-w-0 flex-col gap-1">
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="semibold"
          label="Matrix"
        />
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          customClass="text-(--modus-wc-color-base-content-low-contrast)"
          label="Search and filter the full control sheet."
        />
      </header>
      <ControlSheetTable
        items={items}
        onSelectControl={onSelectControl}
        onRunChecklist={onRunChecklist}
        showToast={showToast}
      />
    </div>
  );
}
