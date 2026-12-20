/** Look of a small choice button on the pet's cards. */
export const petChip = (active: boolean, on = true) =>
  `rounded-lg border px-2 py-0.5 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
    active
      ? 'border-accent-400 bg-accent-600/80 text-white'
      : on
        ? 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-accent-500/60'
        : 'border-slate-800 bg-slate-900/60 text-slate-500'
  }`;
