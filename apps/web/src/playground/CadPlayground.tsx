import Workshop from "../labs/cad/Workshop.tsx";

/** The CAD lab's free workshop, opened from the Playground. three.js and Manifold load with it. */
export default function CadPlayground({ onClose }: { onClose: () => void }) {
  return <Workshop onClose={onClose} closeLabel="All playgrounds" />;
}
