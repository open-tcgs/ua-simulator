import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ActionButton, AppDialog } from './components/ui';
import { ActionRail } from './components/actionRail';
import { BoardSurface } from './board/BoardSurface';
import { ReplayBoardLayout } from './board/replay/ReplayBoardLayout';
import './styles.css';

function Seat({ label, cards }: { label: string; cards: string[] }) {
  return (
    <section aria-label={label} className="min-h-0 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900/90 p-2">
      <h2 className="mb-1 text-center text-sm font-semibold">{label}</h2>
      <div className="flex flex-wrap justify-center gap-2">
        {cards.map((card) => <span key={card} data-card-id={card} className="rounded border border-cyan-700 p-2 text-xs">{card}</span>)}
      </div>
    </section>
  );
}

function Workshop() {
  const [open, setOpen] = useState(false);
  const [replay, setReplay] = useState(false);
  const [played, setPlayed] = useState(false);
  const [flip, setFlip] = useState(0);
  const opponentHand = <div data-testid="opponent-hand" className="flex justify-center gap-1" aria-hidden>{[0, 1, 2].map(n => <div key={n} className="h-20 w-10 rounded border border-slate-500 bg-slate-700" />)}</div>;
  const hand = <div className="pointer-events-auto flex justify-center gap-2 p-2"><ActionButton onClick={() => setOpen(true)}>Open example dialog</ActionButton></div>;
  const opponentField = <Seat label="Opponent field" cards={['Opponent front', 'Opponent resource']} />;
  const playerField = <Seat label="Your field" cards={played ? ['Friendly front', 'Practice card'] : ['Friendly front']} />;
  return (
    <>
      {replay ? (
        <ReplayBoardLayout
          header={<ActionButton onClick={() => setReplay(false)}>Resume live view</ActionButton>}
          opponentHand={opponentHand}
          hand={<p className="text-center">Replay hand</p>}
        >
          {opponentField}
          {playerField}
        </ReplayBoardLayout>
      ) : (
        <BoardSurface
          opponentHandLength={3}
          opponentHand={opponentHand}
          hand={hand}
          tableFlipToken={flip}
          commandDock={<p role="status" className="text-center">{played ? 'Example choice confirmed' : 'No choice yet'}</p>}
        >
          {opponentField}
          <div className="flex justify-center gap-2">
            <ActionButton onClick={() => setReplay(true)}>Show replay layout</ActionButton>
            <ActionButton onClick={() => setFlip(value => value + 1)}>Flip table</ActionButton>
          </div>
          {playerField}
        </BoardSurface>
      )}
      <AppDialog open={open} onClose={() => setOpen(false)} title="Choose an option">
        <ActionRail
          title="Example action"
          instruction="Choose an option to close the dialog."
          actions={[{ id: 'choose', intent: 'play', label: 'Confirm choice', tone: 'primary', enabled: true }]}
          onAction={() => { setPlayed(true); setOpen(false); }}
        />
      </AppDialog>
    </>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('UI workshop root not found');
createRoot(root).render(<Workshop />);
