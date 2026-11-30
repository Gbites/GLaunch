export const LIST_STYLE_PRESETS = [
  {
    id: 'compact',
    label: 'Compact',
    description: 'Minimal single-line rows'
  },
  {
    id: 'card',
    label: 'Stacked Card',
    description: 'Framed multi-line cards with shadows'
  },
  {
    id: 'expanded',
    label: 'Large',
    description: 'Bigger typography and generous spacing'
  },
  {
    id: 'grid',
    label: 'Grid',
    description: 'Multi-column tile layout'
  }
];

export function getListContainerClass(style) {
  switch (style) {
    case 'card':
      return 'space-y-2.5 pt-2.5 pb-4 border-t border-white/[0.06]';
    case 'expanded':
      return 'space-y-3 pt-2.5 pb-4 border-t border-white/[0.06]';
    case 'grid':
      return 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2.5 pb-4 border-t border-white/[0.06] content-start';
    case 'compact':
    default:
      return 'divide-y divide-white/[0.06] border-t border-white/[0.06] pb-2';
  }
}

export function getListItemClass(style) {
  switch (style) {
    case 'card':
      return 'flex flex-col gap-3 p-3.5 rounded-[6px] bg-[#111113] border border-white/[0.09] shadow-[0_6px_18px_rgba(0,0,0,0.45)] hover:border-white/20 transition-colors';
    case 'expanded':
      return 'flex flex-col gap-2 p-4 rounded-[6px] bg-[#111113]/75 border border-white/[0.08] hover:border-white/20 transition-colors';
    case 'grid':
      return 'flex flex-col justify-between gap-3 p-3.5 rounded-[6px] bg-[#111113] border border-white/[0.09] shadow-[0_4px_14px_rgba(0,0,0,0.35)] hover:border-white/20 transition-colors';
    case 'compact':
    default:
      return 'flex flex-col py-2.5 px-1.5 hover:bg-white/[0.03] transition-colors';
  }
}
