import { Play } from "../../src/components/drill/Play";
import type { Props } from "./[id].server";

export default function DrillPage({ id, spec, ready }: Props) {
  return <Play key={id} id={id} spec={spec} ready={ready} />;
}
