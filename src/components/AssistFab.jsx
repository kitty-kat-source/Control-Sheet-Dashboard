import React from 'react';
import { ModusWcButton, ModusWcIcon } from '@trimble-oss/moduswebcomponents-react';
import '../styles/assist-fab.css';

/**
 * Floating Assist launcher (bottom-right), like a site chat widget.
 * Opens the shared Assist panel from any tab; hidden while the panel is open.
 */
export default function AssistFab({ open, onOpen }) {
  if (open) return null;

  return (
    <div className="assist-fab">
      <ModusWcButton
        variant="filled"
        color="primary"
        size="lg"
        shape="square"
        customClass="assist-fab-button"
        aria-label="Open Trimble Assist"
        onButtonClick={() => onOpen?.()}
      >
        <ModusWcIcon name="chat" version="2.0" size="md" decorative />
      </ModusWcButton>
    </div>
  );
}
