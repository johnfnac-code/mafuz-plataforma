/** Bússola: a agulha aponta o norte real enquanto a câmera gira. */

import { Panel } from "./primitives";

export const Compass = ({ heading }: { heading: number }) => (
  <Panel className="flex h-11 w-11 items-center justify-center">
    <span
      title="Norte"
      className="text-[15px] font-bold text-[#8c8a85]"
      style={{ transform: `rotate(${-heading}deg)` }}
    >
      N
    </span>
  </Panel>
);
