// Joins the modules into the site. The only place that may import all of them.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DocumentScreen, ReceiptsScreen } from '../modules/docscreens';
import { recording, startEngine } from '../modules/engine';
import { Site } from '../modules/site';
import '../ui/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');
createRoot(root).render(
  <StrictMode>
    <Site engine={startEngine()} receipts={ReceiptsScreen} documents={DocumentScreen} recording={recording()} />
  </StrictMode>,
);
