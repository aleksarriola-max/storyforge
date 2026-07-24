// A small colored-initial avatar built from real event data (actorType,
// actorId) -- no fabricated names or images, just a visual treatment of
// fields that already exist on every provenance event.
export default function Avatar({ actorType, actorId, size = 28 }) {
  const isAI = actorType === 'ai';
  const label = isAI ? 'AI' : (actorId ? actorId.charAt(0).toUpperCase() : '?');
  return (
    <div
      data-testid="avatar"
      title={actorId || actorType}
      style={{ width: size, height: size, fontSize: isAI ? size * 0.32 : size * 0.4 }}
      className={`rounded-full flex items-center justify-center font-bold shrink-0 border ${
        isAI
          ? 'bg-indigo-950 text-indigo-400 border-indigo-800'
          : 'bg-gray-800 text-gray-300 border-gray-700'
      }`}
    >
      {label}
    </div>
  );
}
