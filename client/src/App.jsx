import { useState } from 'react';
import Home from './pages/Home.jsx';
import BriefBuilder from './pages/BriefBuilder.jsx';
import ProvenanceLedger from './pages/ProvenanceLedger.jsx';
import VerifyCertificate from './pages/VerifyCertificate.jsx';

const PAGES = { home: Home, brief: BriefBuilder, provenance: ProvenanceLedger, verify: VerifyCertificate };

export default function App() {
  const [page, setPage] = useState('home');
  const Page = PAGES[page];

  return (
    <div className="flex">
      <nav className="w-48 border-r p-4 space-y-2">
        <div className="font-bold mb-4">StoryForge</div>
        {Object.keys(PAGES).map((key) => (
          <button key={key} className="block text-left w-full" onClick={() => setPage(key)}>
            {key}
          </button>
        ))}
      </nav>
      <main className="flex-1">
        <Page />
      </main>
    </div>
  );
}