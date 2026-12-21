import { useOutletContext } from 'react-router-dom';
import { ModusWcTypography } from '@trimble-oss/moduswebcomponents-react';
import ChecklistView from '../components/ChecklistView';

export default function ChecklistRoute() {
  const { items, onSelectControl, onRunChecklist } = useOutletContext();
  return (
    <div className="page-section flex min-w-0 flex-col gap-4">
      <header className="page-header flex min-w-0 flex-col gap-1">
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="light"
          label="Checklist"
        />
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          customClass="text-(--modus-wc-color-base-content-low-contrast)"
          label="Assist stays open on this tab — run evidence checks or prompt by owner and quarter."
        />
      </header>
      <ChecklistView
        items={items}
        onSelectControl={onSelectControl}
        onRunChecklist={onRunChecklist}
      />
    </div>
  );
}
