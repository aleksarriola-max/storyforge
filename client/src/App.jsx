import { useState } from 'react';
import Landing from './pages/Landing.jsx';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';
import VerifyCertificate from './pages/VerifyCertificate.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger, verify: VerifyCertificate };

export default function App() {
  const [view, setView] = useState('landing');
  const [page, setPage] = useState('home');

  if (view === 'landing') {
    return <Landing onLaunch={() => setView('app')} />;
  }

  const Page = PAGES[page];
  return (
    <div className="flex min-h-screen bg-gray-950">
      <nav className="w-56 bg-gray-900 border-r border-gray-800 p-5 flex flex-col gap-1 shrink-0">
        <div className="text-base font-extrabold text-indigo-400 mb-6 tracking-tight">StoryForge</div>
        {Object.keys(PAGES).map((key) => (
          <button
            key={key}
            className={`block text-left w-full px-3 py-2 rounded text-sm font-medium capitalize transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-900 ${
              page === key
                ? 'bg-indigo-950 text-indigo-400 shadow-sm shadow-indigo-900/40'
                : 'text-gray-400 hover:bg-gray-800 hover:text-gray-100 hover:translate-x-0.5'
            }`}
            onClick={() => setPage(key)}
          >
            {key}
          </button>
        ))}
      </nav>
      <main
        className="flex-1 overflow-auto"
        style={{ background: 'radial-gradient(ellipse 80% 50% at 50% -10%, rgba(99,102,241,0.08) 0%, transparent 70%), #030712' }}
      >
        <Page />
      </main>
    </div>
  );
}
