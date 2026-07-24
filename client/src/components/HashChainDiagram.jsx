export default function HashChainDiagram({ events, brokenAt }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto py-4" data-testid="hash-chain-diagram">
      {events.map((e, i) => {
        const isBroken = brokenAt === e.id;
        return (
          <div key={e.id} className="flex items-center gap-1 shrink-0">
            {i > 0 && (
              <div
                data-testid={isBroken ? 'chain-link-broken' : 'chain-link'}
                className={`w-6 h-0.5 ${isBroken ? 'bg-red-500' : 'bg-gray-700'}`}
              />
            )}
            <div
              data-testid="chain-node"
              className={`flex flex-col items-center justify-center w-20 h-16 rounded-lg border px-2 shrink-0 ${
                isBroken
                  ? 'bg-red-950 border-red-700'
                  : e.actorType === 'ai'
                    ? 'bg-indigo-950 border-indigo-800'
                    : 'bg-gray-900 border-gray-800'
              }`}
            >
              <span className={`text-[10px] font-bold uppercase tracking-wide ${isBroken ? 'text-red-400' : e.actorType === 'ai' ? 'text-indigo-400' : 'text-gray-400'}`}>
                {e.actorType}
              </span>
              <span className="text-[10px] font-mono text-gray-500 mt-1 truncate w-full text-center">
                {e.entryHash ? e.entryHash.slice(0, 8) : '········'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
