const OX = 380;
const OY = 250;
const SX = 1.9;
const SY = 1.1;
const SZ = 2.2;

const INK = "#4a4a4a";
const PLINTH = { top: "#151515", left: "#0d0d0d", right: "#111111" };
const BODY = { top: "#2e2e2e", left: "#1e1e1e", right: "#262626" };
const BODY_DIM = { top: "#282828", left: "#1b1b1b", right: "#222222" };
const PAPER = { top: "#d9d4c6", left: "#b8b2a3", right: "#c8c2b3" };
const SCREEN = { top: "#1b2a4a", left: "#15213a", right: "#182542" };
const BLUE = "#4a86ff";
const FLOW = "#3f7cf4";
const RESULT = "#cfc9bb";

type Point = [number, number];

function project(x: number, y: number, z = 0): Point {
  return [OX + (x - y) * SX, OY + (x + y) * SY - z * SZ];
}

function poly(points: Array<[number, number, number]>): string {
  return points.map(([x, y, z]) => project(x, y, z).join(",")).join(" ");
}

function Box({
  x,
  y,
  w,
  d,
  h,
  z = 0,
  top,
  left,
  right,
  stroke = INK,
}: {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  z?: number;
  top: string;
  left: string;
  right: string;
  stroke?: string;
}) {
  return (
    <g stroke={stroke} strokeWidth={0.9} strokeLinejoin="round">
      <polygon
        points={poly([
          [x, y, z + h],
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x, y + d, z + h],
        ])}
        fill={top}
      />
      <polygon
        points={poly([
          [x + w, y, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x + w, y, z],
        ])}
        fill={right}
      />
      <polygon
        points={poly([
          [x, y + d, z + h],
          [x + w, y + d, z + h],
          [x + w, y + d, z],
          [x, y + d, z],
        ])}
        fill={left}
      />
    </g>
  );
}

function FaceBar({
  x,
  y,
  w,
  z,
  h,
  fill,
}: {
  x: number;
  y: number;
  w: number;
  z: number;
  h: number;
  fill: string;
}) {
  return (
    <polygon
      points={poly([
        [x, y, z],
        [x + w, y, z],
        [x + w, y, z + h],
        [x, y, z + h],
      ])}
      fill={fill}
    />
  );
}

function Path({ points, color }: { points: Array<[number, number]>; color: string }) {
  const screen = points.map(([x, y]) => project(x, y, 7.6));
  const last = screen[screen.length - 1];
  const prev = screen[screen.length - 2] ?? last;
  const dx = last[0] - prev[0];
  const dy = last[1] - prev[1];
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const size = 6;

  return (
    <g>
      <polyline
        points={screen.map((point) => point.join(",")).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polygon
        points={`${last[0]},${last[1]} ${last[0] - ux * size - uy * size * 0.55},${last[1] - uy * size + ux * size * 0.55} ${last[0] - ux * size + uy * size * 0.55},${last[1] - uy * size - ux * size * 0.55}`}
        fill={color}
      />
      {screen.slice(1, -1).map(([x, y], index) => (
        <circle key={index} cx={x} cy={y} r={2.1} fill="#171717" stroke={color} strokeWidth={1} />
      ))}
    </g>
  );
}

function Packet({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <Box
      x={x - 2}
      y={y - 2}
      w={4}
      d={4}
      h={3.4}
      z={7.8}
      top={color}
      left="#1a1a1a"
      right="#222222"
      stroke={INK}
    />
  );
}

function DatasetStack({ x, y }: { x: number; y: number }) {
  return (
    <g>
      {[0, 1, 2].map((index) => (
        <Box
          key={index}
          x={x + index * 1.4}
          y={y - index * 1.4}
          w={34}
          d={22}
          h={3.4}
          z={7 + index * 3.6}
          top={PAPER.top}
          left={PAPER.left}
          right={PAPER.right}
          stroke="#8b8578"
        />
      ))}
      <FaceBar x={x + 4} y={y + 22.2} w={10} z={7.4} h={2} fill={BLUE} />
      {[10, 15, 20].map((z, index) => (
        <line
          key={index}
          x1={project(x + 3, y + 6, z)[0]}
          y1={project(x + 3, y + 6, z)[1]}
          x2={project(x + 23, y + 6, z)[0]}
          y2={project(x + 23, y + 6, z)[1]}
          stroke="#7d776a"
          strokeWidth={0.8}
        />
      ))}
    </g>
  );
}

function Workstation({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <Box
        x={x}
        y={y}
        w={36}
        d={24}
        h={5}
        z={7}
        top={BODY.top}
        left={BODY.left}
        right={BODY.right}
      />
      <Box
        x={x + 3}
        y={y + 3}
        w={12}
        d={9}
        h={0.8}
        z={12}
        top="#303030"
        left="#202020"
        right="#262626"
      />
      <Box
        x={x + 21}
        y={y + 2}
        w={10}
        d={8}
        h={9}
        z={12}
        top={BODY_DIM.top}
        left={BODY_DIM.left}
        right={BODY_DIM.right}
      />
      <Box
        x={x + 5}
        y={y + 1}
        w={22}
        d={3}
        h={14}
        z={12}
        top={SCREEN.top}
        left={SCREEN.left}
        right={SCREEN.right}
      />
      {[0, 1, 2].map((index) => (
        <FaceBar
          key={index}
          x={x + 8}
          y={y + 4.1}
          w={index === 0 ? 12 : index === 1 ? 9 : 14}
          z={15 + index * 3}
          h={1.2}
          fill={index === 0 ? BLUE : "#8f8f8f"}
        />
      ))}
      <circle
        cx={project(x + 18, y + 5, 26)[0]}
        cy={project(x + 18, y + 5, 26)[1]}
        r={1.4}
        fill={BLUE}
      />
    </g>
  );
}

function Engine({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <Box
        x={x}
        y={y}
        w={46}
        d={36}
        h={6}
        z={7}
        top={BODY.top}
        left={BODY.left}
        right={BODY.right}
      />
      <Box
        x={x + 6}
        y={y + 6}
        w={34}
        d={24}
        h={14}
        z={13}
        top={BODY_DIM.top}
        left={BODY_DIM.left}
        right={BODY_DIM.right}
      />
      <Box
        x={x + 12}
        y={y + 12}
        w={22}
        d={12}
        h={8}
        z={27}
        top="#1e2c4a"
        left="#17233b"
        right="#1a2741"
      />
      <FaceBar x={x + 10} y={y + 26.2} w={26} z={34} h={2} fill={BLUE} />
      <FaceBar x={x + 9} y={y + 30.4} w={24} z={16} h={8} fill="#101418" />
      {[3.5, 5.5, 6.5].map((height, index) => (
        <FaceBar
          key={index}
          x={x + 11 + index * 6}
          y={y + 30.5}
          w={3}
          z={17}
          h={height}
          fill={index === 2 ? "#8fb4ff" : BLUE}
        />
      ))}
      {[0, 1, 2, 3, 4].map((index) => (
        <circle
          key={index}
          cx={project(x + 13 + index * 5, y + 12, 36.4)[0]}
          cy={project(x + 13 + index * 5, y + 12, 36.4)[1]}
          r={1.5}
          fill={index < 3 ? "#e8e8e8" : "#9a9a9a"}
        />
      ))}
    </g>
  );
}

function ScoringPanel({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <Box
        x={x}
        y={y}
        w={30}
        d={13}
        h={4}
        z={7}
        top={BODY_DIM.top}
        left={BODY_DIM.left}
        right={BODY_DIM.right}
      />
      <Box
        x={x + 2}
        y={y + 4}
        w={26}
        d={4}
        h={21}
        z={11}
        top={BODY.top}
        left={BODY.left}
        right={BODY.right}
      />
      <FaceBar x={x + 2} y={y + 8.2} w={26} z={29} h={3} fill={BLUE} />
      {[6, 9, 4, 7].map((height, index) => (
        <FaceBar
          key={index}
          x={x + 4 + index * 5.5}
          y={y + 8.2}
          w={4}
          z={13}
          h={height}
          fill={index === 1 ? BLUE : "#8a8a8a"}
        />
      ))}
    </g>
  );
}

function AnalyticsPanel({ x, y }: { x: number; y: number }) {
  const chart = [
    [0, 2],
    [6, 6],
    [12, 4],
    [18, 9],
    [24, 13],
  ];

  return (
    <g>
      <Box
        x={x}
        y={y}
        w={38}
        d={13}
        h={4}
        z={7}
        top={BODY_DIM.top}
        left={BODY_DIM.left}
        right={BODY_DIM.right}
      />
      <Box
        x={x + 2}
        y={y + 4}
        w={34}
        d={4}
        h={18}
        z={11}
        top={BODY.top}
        left={BODY.left}
        right={BODY.right}
      />
      <polyline
        points={chart
          .map(([offset, z]) => {
            const [px, py] = project(x + 7 + offset, y + 8.2, 13 + z);
            return `${px},${py}`;
          })
          .join(" ")}
        fill="none"
        stroke={BLUE}
        strokeWidth={1.3}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {chart.map(([offset, z], index) => {
        const [px, py] = project(x + 7 + offset, y + 8.2, 13 + z);
        return (
          <circle
            key={index}
            cx={px}
            cy={py}
            r={1.4}
            fill={index === chart.length - 1 ? BLUE : "#171717"}
            stroke={BLUE}
            strokeWidth={1}
          />
        );
      })}
    </g>
  );
}

export function EvalSystem() {
  return (
    <div className="border border-white/10 bg-[#171717]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
          Fig. 01
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
          Evaluation system
        </span>
      </div>

      <svg
        viewBox="24 46 712 412"
        className="block h-auto w-full"
        role="img"
        aria-label="An isometric system map: datasets feed three agent workstations, their responses feed a central evaluation engine, and scores flow to scoring and analytics dashboards."
      >
        <Box
          x={-100}
          y={-65}
          w={200}
          d={145}
          h={7}
          top={PLINTH.top}
          left={PLINTH.left}
          right={PLINTH.right}
          stroke="#2e2e2e"
        />
        <polygon
          points={poly([
            [-93, -58, 7.2],
            [93, -58, 7.2],
            [93, 73, 7.2],
            [-93, 73, 7.2],
          ])}
          fill="none"
          stroke="#252525"
          strokeWidth={0.9}
        />

        <Path
          points={[
            [-60, -30],
            [-60, -12],
            [-69, -12],
            [-69, 16],
          ]}
          color={FLOW}
        />
        <Path
          points={[
            [-16, -32],
            [-16, 52],
            [-19, 52],
            [-19, 62],
          ]}
          color={FLOW}
        />
        <Path
          points={[
            [-69, 44],
            [-46, 44],
            [-46, 16],
            [-12, 16],
          ]}
          color={FLOW}
        />
        <Path
          points={[
            [-19, 72],
            [-19, 46],
            [2, 46],
            [2, 42],
          ]}
          color={FLOW}
        />
        <Path
          points={[
            [33, 70],
            [33, 46],
            [-4, 46],
            [-4, 42],
          ]}
          color={FLOW}
        />
        <Path
          points={[
            [34, 10],
            [48, 10],
            [48, -36],
          ]}
          color={RESULT}
        />
        <Path
          points={[
            [34, 26],
            [57, 26],
            [57, 18],
          ]}
          color={RESULT}
        />

        <Packet x={-60} y={-20} color={BLUE} />
        <Packet x={-16} y={14} color={BLUE} />
        <Packet x={-46} y={30} color={BLUE} />
        <Packet x={48} y={-14} color={RESULT} />
        <Packet x={45} y={26} color={RESULT} />

        <DatasetStack x={-76} y={-46} />
        <DatasetStack x={-34} y={-48} />
        <Workstation x={-86} y={12} />
        <ScoringPanel x={42} y={-48} />
        <Engine x={-12} y={-2} />
        <Workstation x={-37} y={54} />
        <AnalyticsPanel x={48} y={12} />
        <Workstation x={15} y={54} />

        {[
          [-96, -61],
          [96, -61],
          [96, 76],
          [-96, 76],
        ].map(([x, y], index) => {
          const [px, py] = project(x, y, 7);
          return <circle key={index} cx={px} cy={py} r={1.7} fill="#2e2e2e" />;
        })}
      </svg>

      <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
        <span className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
          <span className="flex items-center gap-1.5">
            <span className="size-2 bg-[#3f7cf4]" aria-hidden />
            Tasks
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 bg-[#cfc9bb]" aria-hidden />
            Scores
          </span>
        </span>
        <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-white/45 sm:block">
          Data in · scores out
        </span>
      </div>
    </div>
  );
}
