import React from 'react';
import { List, Rows3, Maximize2, LayoutGrid } from 'lucide-react';
import { useAppearance } from '../utils/appearance';

const ICONS = [
  { id: 'compact', label: 'Compact', Icon: List },
  { id: 'card', label: 'Stacked Card', Icon: Rows3 },
  { id: 'expanded', label: 'Large', Icon: Maximize2 },
  { id: 'grid', label: 'Grid', Icon: LayoutGrid }
];

export default function ListLayoutSwitcher() {
  const { appearance, updateAppearance } = useAppearance();

  return (
    <div
      className="flex items-center gap-0.5 bg-[#111113] p-0.5 rounded-[4px] border border-white/[0.08] shrink-0"
      role="group"
      aria-label="List layout style"
    >
      {ICONS.map(({ id, label, Icon }) => {
        const active = appearance.listStyle === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            onClick={() => updateAppearance({ listStyle: id })}
            className={`p-1.5 rounded-[3px] transition-colors ${
              active ? 'accent-bg' : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}
    </div>
  );
}
