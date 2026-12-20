const heights = [1.55, -0.1, -1.55, 0.65, -0.85, 1.05, -1.85, 0.15, -0.55, 1.85, -1.2, 0.45, -1.72, 0.92, -0.32, 1.32, -1.02, 0.32, -1.4, -0.68];
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

// Stable, staggered anchors cover the full circumference as new photos are added.
export function getPhotoAnchor(index: number) {
  const y = heights[index % heights.length]!;
  const theta = -Math.PI / 2 - 0.28 + index * goldenAngle;
  const radius = 0.24 + (2.65 - y) / 5.2 * 1.95;
  const position: [number, number, number] = [Math.cos(theta) * radius, y, Math.sin(theta) * radius];
  return { position, theta };
}
