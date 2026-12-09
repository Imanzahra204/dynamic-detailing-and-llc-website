import React, { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { SmartImage } from './SmartImage';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  title: string;
}

export function BeforeAfterSlider({ beforeUrl, afterUrl, title }: BeforeAfterSliderProps) {
  const [position, setPosition] = useState(50);

  return (
    <div className="relative w-full aspect-[4/3] overflow-hidden rounded-xl bg-[#101114] border border-[#292C34] select-none">
      {/* After image (full base) */}
      <SmartImage
        src={afterUrl}
        alt={`${title} — After detailing`}
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Before image (clipped left side) */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <SmartImage
          src={beforeUrl}
          alt={`${title} — Before detailing`}
          className="absolute inset-0 w-full h-full object-cover"
        />
      </div>

      {/* Labels */}
      <span className="absolute top-3 left-3 px-2.5 py-1 text-xs font-medium tracking-wide bg-black/75 text-white rounded">
        Before
      </span>
      <span className="absolute top-3 right-3 px-2.5 py-1 text-xs font-medium tracking-wide bg-[#0755FF]/90 text-white rounded">
        After
      </span>

      {/* Divider line & handle */}
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none"
        style={{ left: `${position}%` }}
      >
        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#0755FF] border-2 border-white flex items-center justify-center shadow-lg">
          <MoveHorizontal className="w-4 h-4 text-white" />
        </div>
      </div>

      {/* Accessible range input */}
      <input
        type="range"
        min={5}
        max={95}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        aria-label={`Compare before and after for ${title}`}
        className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
      />
    </div>
  );
}
