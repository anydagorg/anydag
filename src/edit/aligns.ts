import { AlignCenter, AlignLeft, AlignRight, type LucideIcon } from "lucide-react";

import type { Align } from "@/dsl/ir";

/** The three places a shape's words can stand, as every control that offers them says it. */
export const ALIGN_CHOICES: readonly { to: Align; label: string; Icon: LucideIcon }[] = [
  { to: "left", label: "Align left", Icon: AlignLeft },
  { to: "center", label: "Align centre", Icon: AlignCenter },
  { to: "right", label: "Align right", Icon: AlignRight },
];
