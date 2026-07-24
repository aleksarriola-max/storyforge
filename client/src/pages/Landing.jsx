import { IconLogo } from '../components/Icons.jsx';

export default function Landing({ onLaunch }) {
  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 flex flex-col">
      {/* ── Hero ────────────────────────────────────────────────── */}
      <section className="flex-1 flex flex-col items-center justify-center px-6 py-24 text-center">
        {/* Wordmark */}
        <div className="flex items-center gap-2.5 text-2xl font-extrabold text-indigo-400 tracking-tight mb-8">
          <IconLogo className="text-3xl shrink-0" />
          StoryForge
        </div>

        {/* Eyebrow */}
        <span className="inline-block mb-6 px-3 py-1 rounded-full border border-indigo-500 text-indigo-400 text-xs font-semibold tracking-widest uppercase">
          IBM AI Builders Challenge 2026 · Creative Provenance
        </span>

        {/* Headline */}
        <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-tight mb-6">
          <span className="block text-gray-100">No guessing.</span>
          <span className="block text-gray-100">No reconstructing.</span>
          <span className="block text-indigo-400">Just proof.</span>
        </h1>

        {/* Subhead */}
        <p className="max-w-2xl text-lg sm:text-xl text-gray-300 leading-relaxed mb-10">
          StoryForge logs every AI and human contribution to your creative work
          automatically, hash-chains and cryptographically signs the record, and
          lets anyone verify it themselves — offline, with zero trust required.
        </p>

        {/* CTA row */}
        <div className="flex flex-wrap items-center justify-center gap-4 mb-12">
          <button
            onClick={onLaunch}
            className="px-7 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-base transition-colors shadow-lg shadow-indigo-900/40"
          >
            Try the Live Demo
          </button>

          {/* TODO: replace href="#" with the real video URL once recorded */}
          <a
            href="#"
            className="px-7 py-3 rounded-lg border border-gray-600 hover:border-gray-400 text-gray-300 hover:text-gray-100 font-semibold text-base transition-colors"
          >
            Watch the Demo
          </a>

          <a
            href="https://github.com/aleksarriola-max/storyforge"
            target="_blank"
            rel="noopener noreferrer"
            className="px-7 py-3 rounded-lg border border-gray-600 hover:border-gray-400 text-gray-300 hover:text-gray-100 font-semibold text-base transition-colors"
          >
            View on GitHub
          </a>
        </div>

        {/* Stats bar */}
        <p className="text-sm text-gray-500 tracking-wide font-mono">
          64% asked to prove AI use&nbsp;&nbsp;·&nbsp;&nbsp;11% could&nbsp;&nbsp;·&nbsp;&nbsp;&lt;10 min to a signed certificate
        </p>
      </section>

      {/* ── Product proof ───────────────────────────────────────── */}
      <section className="px-6 py-20 bg-gray-900">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-center text-2xl font-bold text-gray-100 mb-14 tracking-tight">
            Real output from the live deployment
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {/* Screenshot 1 — Provenance Ledger */}
            <figure className="flex flex-col gap-3">
              <img
                src="/marketing/provenance-ledger-real.png"
                alt="Provenance Ledger showing a real signed, verified event from an actual IBM Granite call"
                className="w-full rounded-lg border border-gray-700"
              />
              <figcaption className="text-sm text-gray-400 text-center leading-snug">
                A real event, logged from an actual IBM Granite call — hash-chained and signed automatically.
              </figcaption>
            </figure>

            {/* Screenshot 2 — Verify Certificate */}
            <figure className="flex flex-col gap-3">
              <img
                src="/marketing/verify-certificate-real.png"
                alt="Certificate verifier showing a real verified result against a certificate the live server actually signed"
                className="w-full rounded-lg border border-gray-700"
              />
              <figcaption className="text-sm text-gray-400 text-center leading-snug">
                Verified entirely in the browser — zero network calls, zero server trust required.
              </figcaption>
            </figure>
          </div>
        </div>
      </section>
    </div>
  );
}
