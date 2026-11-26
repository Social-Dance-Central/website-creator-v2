/**
 * @file PointBubbles.tsx
 * @description The pedestal fill for the podium reveal: instead of a solid bar, a pile of
 * "+1" point-bubbles that drop in and settle with real physics (matter.js), so they pack
 * naturally and jostle rather than sit in a grid. `count` bubbles pour in over the reveal
 * and come to rest at the bottom of the tube, leaving headroom at the top. matter.js is
 * imported dynamically, so it only loads inside the big-screen reveal chunk (never on the
 * normal app/site). The bubbles are plain DOM nodes positioned imperatively each frame
 * (no React churn), and the whole simulation is torn down when the reveal is replayed or
 * the stage unmounts. Export-safe.
 */
import { useEffect, useRef } from "react";
import type { Body } from "matter-js";

/** How long the bubbles take to pour in (matches the number count-up). */
const POUR_MS = 1600;
/** Keep simulating this long after the last bubble lands, then freeze to save the CPU. */
const SETTLE_MS = 2600;

/**
 * How many bubbles to drop, relative to the tube's area / one bubble's area. Above 1 on
 * purpose: random settling packs loosely and leaves gaps, so we overfill past the top (the
 * surplus piles above the tube and is clipped) to guarantee the pile reaches the brim.
 */
const FILL_DENSITY = 1.35;

export function PointBubbles({ color, active }: { color: string; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    const host = hostRef.current;
    if (!host) return;
    // A plain flag gets narrowed to `false` by flow analysis (the reset lives in a
    // closure); an object property is not, and survives the async boundary.
    const live = { on: true };
    let raf = 0;
    let teardown = () => {};

    void (async () => {
      const Matter = (await import("matter-js")).default;
      if (!live.on || !host.isConnected) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w < 12 || h < 12) return;
      const r = Math.max(10, Math.min(15, w / 14));
      // Enough bubbles to fill the whole tube to the top (settled packing ≈ FILL_DENSITY),
      // capped so a very tall screen can't spawn a runaway number of bodies.
      const count = Math.min(460, Math.max(8, Math.ceil(((w * h) / (Math.PI * r * r)) * FILL_DENSITY)));

      const engine = Matter.Engine.create();
      engine.gravity.y = 1.1;
      const wall = { isStatic: true };
      Matter.World.add(engine.world, [
        Matter.Bodies.rectangle(w / 2, h + 40, w + 240, 80, wall), // floor
        Matter.Bodies.rectangle(-40, h / 2, 80, h * 3, wall), // left wall
        Matter.Bodies.rectangle(w + 40, h / 2, 80, h * 3, wall), // right wall
      ]);

      // One DOM "+1" chip per bubble, driven imperatively (not through React).
      const nodes: HTMLSpanElement[] = [];
      const bodies: Body[] = [];
      for (let i = 0; i < count; i++) {
        const el = document.createElement("span");
        el.textContent = "+1";
        el.style.cssText =
          `position:absolute;left:0;top:0;display:flex;align-items:center;justify-content:center;` +
          `width:${String(r * 2)}px;height:${String(r * 2)}px;border-radius:9999px;` +
          `font-weight:900;line-height:1;color:#fff;font-size:${String(Math.round(r * 0.78))}px;` +
          `background:radial-gradient(circle at 35% 28%, ${color}, ${color}cc);` +
          `box-shadow:inset 0 0 0 1px rgba(255,255,255,.35),0 2px 6px rgba(0,0,0,.45);` +
          `visibility:hidden;will-change:transform;`;
        host.appendChild(el);
        nodes.push(el);
        bodies.push(
          Matter.Bodies.circle(r + Math.random() * Math.max(1, w - 2 * r), -r - Math.random() * 80, r, {
            restitution: 0.2,
            friction: 0.06,
            frictionStatic: 0.4,
          }),
        );
      }

      const startedAt = performance.now();
      let added = 0;
      const tick = () => {
        if (!live.on) return;
        const now = performance.now();
        // Pour the bubbles in over POUR_MS.
        const shouldHave = Math.min(count, Math.ceil(((now - startedAt) / POUR_MS) * count));
        while (added < shouldHave) {
          const body = bodies[added];
          const node = nodes[added];
          if (body && node) {
            Matter.World.add(engine.world, body);
            node.style.visibility = "visible";
          }
          added += 1;
        }
        Matter.Engine.update(engine, 1000 / 60);
        for (let i = 0; i < added; i++) {
          const b = bodies[i];
          const n = nodes[i];
          if (!b || !n) continue;
          n.style.transform = `translate(${String(b.position.x - r)}px, ${String(b.position.y - r)}px) rotate(${String(b.angle)}rad)`;
        }
        if (added < count || now - startedAt < POUR_MS + SETTLE_MS) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      teardown = () => {
        cancelAnimationFrame(raf);
        Matter.World.clear(engine.world, false);
        Matter.Engine.clear(engine);
        for (const el of nodes) el.remove();
      };
    })();

    return () => {
      live.on = false;
      cancelAnimationFrame(raf);
      teardown();
    };
  }, [active, color]);

  return <div ref={hostRef} className="absolute inset-0 overflow-hidden" aria-hidden />;
}
