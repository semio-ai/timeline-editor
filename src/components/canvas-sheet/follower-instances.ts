import { createInstances } from "@react-three/drei";

/**
 * The instanced pool for follower markers: keys whose every value is computed
 * from another level of control, drawn as a circle where a row's own keys are
 * hexagons. A pool of its own, beside the hexagons' `<Instances>`, so a marker
 * picks its shape by which `Instance` it renders.
 */
export const [FollowerInstances, FollowerInstance] = createInstances();

/**
 * The circle's radius: the hexagon's flat-to-flat half width, so the circle
 * fits within the hexagon's bounds. The hexagon is a six-sided cylinder of
 * radius 5 (centre to corner).
 */
export const FOLLOWER_RADIUS = 5 * Math.cos(Math.PI / 6);
