import AuroraGame from "@/game/AuroraGame";

export default function Home() {
  return (
    <main className="relative flex min-h-full flex-1 flex-col items-center gap-8 overflow-hidden bg-[#04060d] px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[460px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(52,211,153,0.16),transparent_72%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute right-0 top-24 h-[360px] w-[360px] rounded-full bg-[radial-gradient(circle,rgba(167,139,250,0.16),transparent_70%)]"
      />

      <header className="relative z-10 flex w-full max-w-[400px] flex-col items-center gap-2 text-center lg:max-w-[760px] lg:items-start lg:text-left">
        <p className="font-mono text-[10px] tracking-[0.4em] text-cyan-300/50">
          PINBALL ENTRY · TABLE 25
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          <span className="bg-gradient-to-r from-emerald-200 via-cyan-200 to-fuchsia-200 bg-clip-text text-transparent">
            AURORA
          </span>
        </h1>
        <p className="max-w-[520px] text-sm leading-relaxed text-cyan-100/55">
          Three balls under a moving sky. Keep the silver alive, feed the bumpers, wake the
          targets, and climb the five-tier ladder from Glimmer to Aurora.
        </p>
      </header>

      <div className="relative z-10 flex w-full justify-center">
        <AuroraGame />
      </div>

      <footer className="relative z-10 font-mono text-[10px] tracking-[0.2em] text-cyan-200/25">
        AURORA · a pinball table built in one canvas
      </footer>
    </main>
  );
}
