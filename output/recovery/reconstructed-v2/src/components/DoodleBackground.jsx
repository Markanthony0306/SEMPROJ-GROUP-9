import { useId } from 'react'
import './DoodleBackground.css'

// Each gym doodle uses the same 64-unit canvas and has an outline-only silhouette.
const doodles = {
  dumbbells: 'M6 26 12 25 13 39 7 39ZM12 21 20 20 21 44 13 43ZM21 29l22-1m-22 8 22-1m0-14 8-1 2 24-8 1Zm9 5 6-1 1 14-6 1',
  headphones: 'M12 36v-6C12 17 21 10 32 10c12 0 20 8 20 21v5M17 30c0-10 6-15 15-15 8 0 15 6 15 15M12 35c-5 1-6 5-5 11 1 5 4 7 9 6l4-1-3-17Zm40 0c5 1 6 5 5 11-1 5-4 7-9 6l-4-1 3-17Z',
  bottle: 'M26 8c1-7 12-6 12 1m-15 1 18 1v8l-18-1Zm3 9-1 5c-4 3-7 7-7 13l1 16c0 5 3 7 7 7h13c4 0 7-3 7-7l-1-17c0-6-3-9-7-12v-5M24 39c4-2 10-1 15-2m-14 9 14-1',
  kettlebell: 'M21 27c-4-10-4-17 1-19 6-3 15-3 21 0 4 2 4 10 0 19m-16-3c-3-6-3-10 0-11 3-1 7-1 10 0 3 1 3 5 0 11M32 24c13 0 22 7 22 18 0 11-7 15-21 15-13 0-23-5-23-15 0-10 10-18 22-18Zm-14 17c0-4 3-8 7-10',
  jumpRope: 'M10 42c-2-13 1-28 12-30 7-2 12 3 8 10-3 6-11 10-10 19 0 7 7 9 13 7 13-5 8-20 15-26M8 41l5 1 1 14-6 1-2-14Zm38-21 4-3 3 4-4 4Zm4-3 8-8 4 5-9 7',
  gloves: 'M6 42l1-15c1-4 5-4 7 1l1 5V17c0-4 5-5 6 0l1 12 1-15c0-5 5-5 6 0l1 17 1-9c1-4 6-3 6 1l-2 18-4 8-19 1Zm6 8 19-1v7l-19 1Zm29-12 4-14c1-3 5-3 5 1l-1 7 4-5c3-3 6 0 4 4l-5 16-10 7-7-5',
  towel: 'M10 15c10-3 24-2 37-2 4 0 7 3 7 7l-1 25c0 5-4 7-8 6L10 50c-5-1-7-4-7-8l1-20c0-4 2-6 6-7Zm3 2c5 2 6 7 6 12l-1 15m5-23 21 1M25 28l22 1M26 39l19 1',
  sneaker: 'M8 28c3-2 7 5 13 4 4-1 7-7 11-8 5 0 9 7 14 10 5 3 12 5 13 11l-2 6c-11 2-24 1-35 0L6 49c-3-3-2-8 0-11Zm-3 15c15 4 38 5 53 3M26 32l5 3m1-7 5 4m0-2 5 5',
  shaker: 'M16 21c0-4 3-8 7-8l4-1 2-7 9 1 1 7 5 1c3 1 5 4 5 8Zm2 0 5 32c1 4 3 6 9 6s8-2 9-6l6-31M26 35l6-1m-5 6 4-1m-3 6 6-1',
  stopwatch: 'M30 15V9m-4-1 12 1m8 9 4-5m-2-2 5 4m-21 0c13 0 22 9 22 20 0 12-10 23-23 23-12 0-21-11-21-22 0-12 10-21 22-21Zm0 9-1 13 8 5m-23-6h3m25 0h3',
  pulse: 'M4 35l12-1 5-9 6 19 8-28 6 19 6-5 4 4 9-1',
  plate: 'M31 7c15-1 25 8 26 24 0 15-11 26-24 26S7 47 7 32 16 8 31 7Zm1 10c9-1 15 6 16 14 0 10-7 17-15 17-10 0-17-7-17-16 0-7 7-14 16-15Zm0 9a6 6 0 1 1 0 12 6 6 0 1 1 0-12ZM30 12h5m-5 40h5',
  band: 'M9 40C-2 21 16 11 28 23l13 13c10 9 18 0 12-9-4-6-10-5-17 1L23 41c-6 6-10 7-14-1Zm5-4c-7-12 5-15 11-9l13 13c12 11 25 3 21-10-4-12-16-14-25-7L20 37c-2 2-5 2-6-1Z',
  spark: 'M27 14c0 9-4 13-12 15 8 1 12 5 13 13 1-8 5-12 13-14-9-1-13-5-14-14Zm21 24 1 10m-5-5 10-1',
}

// Fixed coordinates give each tile a repeatable, staggered rhythm across reloads.
// Each entry places one drawing with its size, rotation and color accent.
const desktopTile = {
  width: 848,
  height: 634,
  objects: [
    ['dumbbells', 27, 23, 0.96, -19],
    ['headphones', 219, 60, 0.86, 14, true],
    ['bottle', 470, 26, 0.86, -12],
    ['kettlebell', 704, 52, 0.91, 19, true],
    ['jumpRope', 123, 171, 0.92, 23, true],
    ['gloves', 343, 154, 0.96, -15],
    ['towel', 570, 185, 0.89, 12, true],
    ['sneaker', 766, 196, 0.88, -22],
    ['shaker', 30, 325, 0.85, 11, true],
    ['stopwatch', 234, 352, 0.88, -15],
    ['pulse', 448, 310, 1, -10, true],
    ['plate', 669, 338, 0.81, 21],
    ['band', 126, 495, 0.95, -24],
    ['spark', 337, 485, 0.58, 13, true],
    ['dumbbells', 512, 500, 0.83, 20],
    ['headphones', 749, 522, 0.72, -18],
    ['spark', 313, 39, 0.47, -13],
    ['spark', 629, 128, 0.52, 22],
    ['spark', 114, 401, 0.48, -19],
    ['spark', 641, 512, 0.53, 21, true],
  ],
}

const mobileTile = {
  width: 396,
  height: 584,
  objects: [
    ['dumbbells', 20, 11, 0.6, -18],
    ['spark', 148, 46, 0.5, 9, true],
    ['bottle', 268, 18, 0.57, 18, true],
    ['headphones', 28, 147, 0.61, -12, true],
    ['pulse', 331, 150, 0.6, -14],
    ['kettlebell', 74, 298, 0.61, 19],
    ['jumpRope', 242, 341, 0.65, -20, true],
    ['shaker', 28, 479, 0.62, 12, true],
    ['band', 326, 520, 0.61, -18],
  ],
}

function DoodleTile({ id, prefix, tile }) {
  return (
    <pattern id={id} width={tile.width} height={tile.height} patternUnits="userSpaceOnUse">
      {tile.objects.map(([name, x, y, size, angle, accent = false], index) => (
        <g key={`${name}-${x}-${y}`} transform={`translate(${x} ${y}) scale(${size}) rotate(${angle} 32 32)`}>
          <use
            href={`#${prefix}-${name}`}
            className={`doodle-mark${accent ? ' doodle-mark--accent' : ''}`}
            style={{ '--float-offset': `${(index % 6) * -1.4}s`, '--float-duration': `${7 + (index % 4)}s` }}
          />
        </g>
      ))}
    </pattern>
  )
}

export default function DoodleBackground() {
  const prefix = useId()
  const desktopId = `${prefix}-desktop`
  const mobileId = `${prefix}-mobile`

  // The full-size rectangles repeat SVG tiles without loading image assets.
  return (
    <div className="login-doodle-background" aria-hidden="true">
      <svg className="login-doodle-background__art" width="100%" height="100%" focusable="false">
        <defs>
          {Object.entries(doodles).map(([name, path]) => (
            <path key={name} id={`${prefix}-${name}`} d={path} vectorEffect="non-scaling-stroke" />
          ))}
          <DoodleTile id={desktopId} prefix={prefix} tile={desktopTile} />
          <DoodleTile id={mobileId} prefix={prefix} tile={mobileTile} />
        </defs>
        <rect className="login-doodle-background__desktop" width="100%" height="100%" fill={`url(#${desktopId})`} />
        <rect className="login-doodle-background__mobile" width="100%" height="100%" fill={`url(#${mobileId})`} />
      </svg>
    </div>
  )
}
