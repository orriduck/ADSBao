// Zero-JS pure CSS architectural ambient stage for Discovery & Editorial pages.
// Eliminates the 28-image pointermove GSAP repaint storm behind Liquid Glass
// while giving both dark obsidian and light ivory modes quiet spatial depth.
export default function PageMotionGrid() {
  return (
    <div aria-hidden="true" className="page-ambient-stage">
      <div className="page-ambient-stage__glow" />
      <div className="page-ambient-stage__grid" />
    </div>
  );
}
