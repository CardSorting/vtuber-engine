import { Dashboard } from './components/Dashboard';
import { OverlayView } from './components/OverlayView';

function App() {
  const isOverlay = typeof window !== 'undefined' && window.location.search.includes('mode=overlay');
  return isOverlay ? <OverlayView /> : <Dashboard />;
}

export default App;
