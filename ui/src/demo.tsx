import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ActionButton, AppDialog } from './components/ui';
import { ActionRail } from './components/actionRail';
import './styles.css';

function Workshop() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('No choice yet');
  return (
    <main className="min-h-screen space-y-4 bg-slate-950 p-4 text-white">
      <h1 className="text-2xl font-semibold">Simulator UI workshop</h1>
      <ActionButton onClick={() => setOpen(true)}>Open example dialog</ActionButton>
      <p role="status" className="text-white">{status}</p>
      <AppDialog open={open} onClose={() => setOpen(false)} title="Choose an option">
        <ActionRail
          title="Example action"
          instruction="Choose an option to close the dialog."
          actions={[{ id: 'choose', intent: 'Example choice confirmed', label: 'Confirm choice', tone: 'primary', enabled: true }]}
          onAction={(intent) => { setStatus(intent); setOpen(false); }}
        />
      </AppDialog>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('UI workshop root not found');
createRoot(root).render(<Workshop />);
