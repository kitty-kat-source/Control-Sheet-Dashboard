import { useOutletContext } from 'react-router-dom';
import { ModusWcTypography } from '@trimble-oss/moduswebcomponents-react';
import TwoColumnOwners from '../components/TwoColumnOwners';

export default function OverviewRoute() {
  const { ownerStats, onSelectControl, onRunChecklist, showToast, onSendIncompleteMail } =
    useOutletContext();
  return (
    <div className="page-section flex min-w-0 flex-col gap-4">
      <header className="page-header flex min-w-0 flex-col gap-1">
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="semibold"
          label="Overview"
        />
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          customClass="text-(--modus-wc-color-base-content-low-contrast)"
          label="Owners with ticketed and missing controls."
        />
      </header>
      <TwoColumnOwners
        ownerStats={ownerStats}
        onSelectControl={onSelectControl}
        onRunChecklist={onRunChecklist}
        showToast={showToast}
        onSendIncompleteMail={onSendIncompleteMail}
      />
    </div>
  );
}
