import { useOutletContext } from 'react-router-dom';
import { ModusWcTypography } from '@trimble-oss/moduswebcomponents-react';
import ChecklistView from '../components/ChecklistView';

export default function ChecklistRoute() {
  const {
    items,
    onSelectControl,
    checklistFocusControl,
    onChecklistFocusHandled,
    onChecklistResult,
  } = useOutletContext();
  return (
    <div className="page-section flex min-w-0 flex-col gap-4">
      <header className="page-header flex min-w-0 flex-col gap-1">
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="semibold"
          label="Checklist"
        />
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          customClass="text-(--modus-wc-color-base-content-low-contrast)"
          label="Run evidence checks and review assist results."
        />
      </header>
      <ChecklistView
        items={items}
        onSelectControl={onSelectControl}
        focusControl={checklistFocusControl}
        onFocusControlHandled={onChecklistFocusHandled}
        onChecklistResult={onChecklistResult}
      />
    </div>
  );
}
