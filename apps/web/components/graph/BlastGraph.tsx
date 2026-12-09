"use client";

import { useEffect, useMemo } from "react";
import dagre from "@dagrejs/dagre";
import {
  Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow,
  ReactFlowProvider, useReactFlow,
} from "@xyflow/react";
import type { Edge, Node, NodeProps } from "@xyflow/react";
import { FileCode2, Globe2 } from "lucide-react";
import type { Analysis, GraphNodeData, NodeStatus } from "../../lib/types.ts";

const statusLabel = { modified: "Modified", impacted: "Impacted", pending: "Pending", verified: "Verified", crashed: "Crash caught" };
type ImpactNode = Node<GraphNodeData & { active: boolean }, "impact">;

function Impact({ data, selected }: NodeProps<ImpactNode>) {
  const Icon = data.kind === "route" ? Globe2 : FileCode2;
  return <div className={"impact " + data.status + (selected ? " selected" : "")} title={data.id}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <div className="node-main"><span className="node-icon"><Icon size={18} /></span><div><strong>{data.label}</strong>
      <small>{data.kind === "route" ? data.template ? "Route template" : "Browser route" : data.id}</small></div></div>
    <div className="node-meta"><span><i className={data.active ? "pulse" : ""} />{data.active ? "Running" : statusLabel[data.status]}</span>
      {data.additions !== undefined && <code><b>+{data.additions}</b> <em>−{data.deletions ?? 0}</em></code>}</div>
    {data.kind === "file" && <Handle type="source" position={Position.Right} isConnectable={false} />}
  </div>;
}

const nodeTypes = { impact: Impact };

type Props = {
  analysis: Analysis;
  statuses: Record<string, NodeStatus>;
  selected: string | null;
  activeRoute?: string;
  onSelect: (node: string | null) => void;
};
function Graph({ analysis, statuses, selected, activeRoute, onSelect }: Props) {
  const flow = useReactFlow<ImpactNode>();
  const layout = useMemo(() => {
    const graph = new dagre.graphlib.Graph().setGraph({ rankdir: "LR", nodesep: 42, ranksep: 75, marginx: 24, marginy: 24 })
      .setDefaultEdgeLabel(() => ({}));
    for (const node of analysis.nodes) graph.setNode(node.id, { width: 220, height: 98 });
    for (const edge of analysis.edges) graph.setEdge(edge.source, edge.target);
    dagre.layout(graph);
    return graph;
  }, [analysis]);
  const nodes: ImpactNode[] = analysis.nodes.map(data => {
    const { x, y } = layout.node(data.id);
    return { id: data.id, type: "impact", data: { ...data, status: statuses[data.id] ?? data.status,
      active: data.kind === "route" && data.label === activeRoute },
      position: { x: x - 110, y: y - 49 }, selected: selected === data.id };
  });
  const edges: Edge[] = analysis.edges.map(edge => ({ ...edge, type: "smoothstep",
    style: { stroke: selected === edge.source || selected === edge.target ? "#0071e3" : "#aebbd0", strokeWidth: 1.7 },
    markerEnd: { type: MarkerType.ArrowClosed, color: selected === edge.source || selected === edge.target ? "#0071e3" : "#aebbd0" },
  }));
  useEffect(() => {
    if (selected && layout.hasNode(selected)) {
      const { x, y } = layout.node(selected);
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      void flow.setCenter(x, y, { zoom: Math.max(flow.getZoom(), 0.85), duration: reduced ? 0 : 220 });
    }
  }, [selected, layout, flow]);
  useEffect(() => {
    const fit = (event: KeyboardEvent) => {
      if (event.code === "Space" && event.target instanceof HTMLElement &&
        !event.target.closest("input, textarea, button, a, [contenteditable], [role=button]")) {
        event.preventDefault();
        void flow.fitView({ padding: 0.2, maxZoom: 1 });
      }
    };
    window.addEventListener("keydown", fit);
    return () => window.removeEventListener("keydown", fit);
  }, [flow]);
  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
    minZoom={0.2} maxZoom={1.85} nodesDraggable={false} nodesConnectable={false}
    onNodeClick={(_, node) => onSelect(node.id)} onPaneClick={() => onSelect(null)} proOptions={{ hideAttribution: true }}>
    <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#c9cfda" />
    <Controls showInteractive={false} position="bottom-left" />
  </ReactFlow>;
}

export default function BlastGraph(props: Props) {
  return <ReactFlowProvider><Graph {...props} /></ReactFlowProvider>;
}
