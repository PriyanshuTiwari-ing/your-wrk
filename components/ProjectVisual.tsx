import Image from "next/image";
import type { Project } from "@/data/portfolio";
import { cn } from "@/lib/utils";

/**
 * Diagrammatic stand-ins drawn with theme tokens, used until a real capture
 * exists. Arrowheads are plain paths (no <marker>), so a copy of the SVG that
 * sits inside a display:none ancestor can never break its twin.
 */

const W = 640;
const H = 400;

function ArrowRight({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return (
    <g className="stroke-ink" fill="none" strokeWidth={1.5}>
      <path d={`M${x1} ${y}H${x2}`} />
      <path d={`M${x2 - 6} ${y - 4}L${x2} ${y}L${x2 - 6} ${y + 4}`} />
    </g>
  );
}

type NodeProps = { x: number; y: number; w: number; h: number; title: string; sub: string; accent?: boolean };

function Node({ x, y, w, h, title, sub, accent = false }: NodeProps) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={4}
        className={cn("stroke-strong", accent ? "fill-accent" : "fill-elevated")}
        strokeWidth={1}
      />
      <text
        x={x + w / 2}
        y={y + h / 2 - 2}
        textAnchor="middle"
        className={cn("font-display", accent ? "fill-accent-ink" : "fill-ink")}
        fontSize={15}
        fontWeight={500}
      >
        {title}
      </text>
      <text
        x={x + w / 2}
        y={y + h / 2 + 16}
        textAnchor="middle"
        className={cn("font-mono", accent ? "fill-accent-ink" : "fill-muted")}
        fontSize={12}
      >
        {sub}
      </text>
    </g>
  );
}

function Storefront() {
  return (
    <>
      <rect x={24} y={24} width={592} height={352} rx={4} className="fill-elevated stroke-strong" strokeWidth={1} />
      {/* header */}
      <rect x={44} y={42} width={76} height={9} className="fill-ink" />
      <rect x={440} y={43} width={36} height={7} className="fill-strong" />
      <rect x={490} y={43} width={36} height={7} className="fill-strong" />
      <rect x={540} y={43} width={36} height={7} className="fill-strong" />
      <path d="M24 70H616" className="stroke-hairline" strokeWidth={1} />
      {/* headline */}
      <rect x={44} y={94} width={284} height={20} className="fill-ink" />
      <rect x={44} y={122} width={196} height={20} className="fill-ink" />
      <rect x={44} y={156} width={252} height={7} className="fill-hairline" />
      <rect x={44} y={170} width={216} height={7} className="fill-hairline" />
      <rect x={44} y={192} width={92} height={26} rx={4} className="fill-accent" />
      {/* asymmetric 4 / 8 hint */}
      <path d="M352 94V218" className="stroke-hairline" strokeWidth={1} />
      <rect x={372} y={94} width={224} height={124} className="fill-subtle stroke-hairline" strokeWidth={1} />
      <text x={384} y={114} className="fill-muted font-mono" fontSize={12}>
        01
      </text>
      {/* product row */}
      {[44, 236, 428].map((x, i) => (
        <g key={x}>
          <rect x={x} y={244} width={168} height={92} className="fill-subtle stroke-hairline" strokeWidth={1} />
          <text x={x + 10} y={262} className="fill-muted font-mono" fontSize={12}>
            {`0${i + 1}`}
          </text>
          <rect x={x} y={344} width={72} height={7} className="fill-ink" />
          <rect x={x + 120} y={344} width={48} height={7} className="fill-hairline" />
        </g>
      ))}
    </>
  );
}

function Dashboard() {
  const nodes = [
    { x: 24, title: "Browser", sub: "React 19" },
    { x: 188, title: "Server", sub: "Next.js" },
    { x: 352, title: "Typed API", sub: "Zod" },
    { x: 516, title: "Postgres", sub: "row-level security", accent: true },
  ];
  return (
    <>
      <text x={24} y={52} className="fill-muted font-mono" fontSize={12}>
        Request path
      </text>
      {nodes.map((node) => (
        <Node key={node.title} x={node.x} y={72} w={100} h={64} title={node.title} sub={node.sub} accent={node.accent} />
      ))}
      <ArrowRight x1={128} x2={186} y={104} />
      <ArrowRight x1={292} x2={350} y={104} />
      <ArrowRight x1={456} x2={514} y={104} />
      {/* shipment table */}
      <rect x={24} y={176} width={592} height={200} rx={4} className="fill-elevated stroke-strong" strokeWidth={1} />
      <path d="M24 212H616" className="stroke-hairline" strokeWidth={1} />
      {["Shipment", "Owner", "Updated", "Status"].map((label, i) => (
        <text key={label} x={44 + i * 144} y={199} className="fill-muted font-mono" fontSize={12}>
          {label}
        </text>
      ))}
      {[0, 1, 2, 3].map((row) => (
        <g key={row}>
          {row > 0 ? <path d={`M24 ${212 + row * 40}H616`} className="stroke-hairline" strokeWidth={1} /> : null}
          <rect x={44} y={228 + row * 40} width={72} height={8} className="fill-ink" />
          <rect x={188} y={228 + row * 40} width={56} height={8} className="fill-strong" />
          <rect x={332} y={228 + row * 40} width={80} height={8} className="fill-hairline" />
          <rect
            x={476}
            y={225 + row * 40}
            width={row === 1 ? 64 : 48}
            height={14}
            rx={2}
            className={row === 1 ? "fill-accent" : "fill-subtle stroke-strong"}
            strokeWidth={1}
          />
        </g>
      ))}
    </>
  );
}

function Pipeline() {
  const nodes = [
    { x: 24, title: "Inbox", sub: "email" },
    { x: 148, title: "Classify", sub: "structured" },
    { x: 272, title: "Route", sub: "queue" },
    { x: 396, title: "Draft", sub: "grounded" },
    { x: 520, title: "Review", sub: "a person", accent: true },
  ];
  return (
    <>
      <text x={24} y={64} className="fill-muted font-mono" fontSize={12}>
        Nothing sends without review
      </text>
      {nodes.map((node) => (
        <Node key={node.title} x={node.x} y={88} w={96} h={64} title={node.title} sub={node.sub} accent={node.accent} />
      ))}
      {[120, 244, 368, 492].map((x) => (
        <ArrowRight key={x} x1={x} x2={x + 26} y={120} />
      ))}
      {/* low-confidence branch */}
      <g className="stroke-ink" fill="none" strokeWidth={1.5}>
        <path d="M196 152V232H568V158" strokeDasharray="5 4" />
        <path d="M564 164L568 158L572 164" />
      </g>
      <text x={212} y={222} className="fill-muted font-mono" fontSize={12}>
        low confidence
      </text>
      {/* evaluation strip */}
      <rect x={24} y={272} width={592} height={104} rx={4} className="fill-elevated stroke-strong" strokeWidth={1} />
      {[0, 1, 2].map((row) => (
        <g key={row}>
          {row > 0 ? <path d={`M24 ${272 + row * 34.6}H616`} className="stroke-hairline" strokeWidth={1} /> : null}
          <rect x={44} y={288 + row * 34.6} width={64 + row * 24} height={8} className="fill-ink" />
          <rect x={360} y={288 + row * 34.6} width={88} height={8} className="fill-hairline" />
          <rect x={540} y={285 + row * 34.6} width={56} height={14} rx={2} className="fill-subtle stroke-strong" strokeWidth={1} />
        </g>
      ))}
    </>
  );
}

const visuals = { storefront: Storefront, dashboard: Dashboard, pipeline: Pipeline } as const;

type ProjectVisualProps = {
  project: Pick<Project, "title" | "visual" | "cover">;
  priority?: boolean;
  className?: string;
};

/** Fixed 16:10 frame: a real capture when `cover` is set, otherwise the diagram. */
export function ProjectVisual({ project, priority = false, className }: ProjectVisualProps) {
  const Diagram = visuals[project.visual];

  return (
    <div
      className={cn(
        "relative aspect-[16/10] w-full overflow-hidden rounded-panel border border-hairline bg-subtle",
        className,
      )}
    >
      {project.cover ? (
        <Image
          src={project.cover.src}
          alt={project.cover.alt}
          fill
          sizes="(min-width: 1024px) 780px, 100vw"
          priority={priority}
          className="object-cover"
        />
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${project.title}: simplified diagram, not a screenshot`}
          className="absolute inset-0 size-full"
        >
          <Diagram />
        </svg>
      )}
    </div>
  );
}
