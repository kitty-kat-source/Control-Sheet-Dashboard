import { useOutletContext } from 'react-router-dom';
import { ModusWcTypography } from '@trimble-oss/moduswebcomponents-react';
import ProcessAnalytics from '../components/ProcessAnalytics';

export default function ProgressRoute() {
  const { items, stats, ownerStats, onRunChecklist } = useOutletContext();
  return (
    <div className="page-section flex min-w-0 flex-col gap-4">
      <header className="page-header flex min-w-0 flex-col gap-1">
        <ModusWcTypography
          hierarchy="h1"
          size="2xl"
          weight="semibold"
          label="Progress"
        />
        <ModusWcTypography
          hierarchy="p"
          size="sm"
          customClass="text-(--modus-wc-color-base-content-low-contrast)"
          label="Completion by process, application, and owner."
        />
      </header>
      <ProcessAnalytics
        items={items}
        stats={stats}
        ownerStats={ownerStats}
        onRunChecklist={onRunChecklist}
      />
    </div>
  );
}
