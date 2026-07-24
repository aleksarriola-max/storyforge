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
      <nav className="w-52 bg-gray-900 border-r border-gray-800 p-5 flex flex-col gap-1">
        <div className="text-base font-extrabold text-indigo-400 mb-5 tracking-tight">StoryForge</div>
        {Object.keys(PAGES).map((key) => (
          <button
            key={key}
            className={`block text-left w-full px-3 py-2 rounded text-sm font-medium transition-colors ${
              page === key
                ? 'bg-indigo-950 text-indigo-400'
                : 'text-gray-400 hover:bg-gray-800 hover:text-gray-100'
            }`}
            onClick={() => setPage(key)}
          >
            {key}
          </button>
        ))}
      </nav>
      <main className="flex-1 overflow-auto">
        <Page />
      </main>
    </div>
  );
}
