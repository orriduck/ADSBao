export const MECHANISM_ITEMS = [
  {
    id: "realtimeBackbone",
    groupKey: "mechanism.groups.architecture",
    titleKey: "mechanism.items.realtimeBackbone.title",
    bodyKey: "mechanism.items.realtimeBackbone.body",
    signalKey: "mechanism.items.realtimeBackbone.signal",
    detailKeys: [
      "mechanism.items.realtimeBackbone.details.failover",
      "mechanism.items.realtimeBackbone.details.lifecycle",
    ],
    flowKeys: [
      "mechanism.items.realtimeBackbone.flow.providers",
      "mechanism.items.realtimeBackbone.flow.edge",
      "mechanism.items.realtimeBackbone.flow.stream",
      "mechanism.items.realtimeBackbone.flow.map",
    ],
  },
  {
    id: "parallelPipelines",
    groupKey: "mechanism.groups.architecture",
    titleKey: "mechanism.items.parallelPipelines.title",
    bodyKey: "mechanism.items.parallelPipelines.body",
    signalKey: "mechanism.items.parallelPipelines.signal",
    detailKeys: [
      "mechanism.items.parallelPipelines.details.independent",
      "mechanism.items.parallelPipelines.details.anchor",
    ],
    flowKeys: [
      "mechanism.items.parallelPipelines.flow.anchor",
      "mechanism.items.parallelPipelines.flow.positions",
      "mechanism.items.parallelPipelines.flow.context",
      "mechanism.items.parallelPipelines.flow.ui",
    ],
  },
  {
    id: "canvasAircraftRendering",
    groupKey: "mechanism.groups.mechanisms",
    titleKey: "mechanism.items.canvasAircraftRendering.title",
    bodyKey: "mechanism.items.canvasAircraftRendering.body",
    signalKey: "mechanism.items.canvasAircraftRendering.signal",
    detailKeys: [
      "mechanism.items.canvasAircraftRendering.details.singleLayer",
      "mechanism.items.canvasAircraftRendering.details.throttle",
    ],
    flowKeys: [
      "mechanism.items.canvasAircraftRendering.flow.motion",
      "mechanism.items.canvasAircraftRendering.flow.project",
      "mechanism.items.canvasAircraftRendering.flow.sprite",
      "mechanism.items.canvasAircraftRendering.flow.paint",
    ],
  },
  {
    id: "hereMode",
    groupKey: "mechanism.groups.mechanisms",
    titleKey: "mechanism.items.hereMode.title",
    bodyKey: "mechanism.items.hereMode.body",
    signalKey: "mechanism.items.hereMode.signal",
    detailKeys: [
      "mechanism.items.hereMode.details.device",
      "mechanism.items.hereMode.details.nearby",
    ],
    flowKeys: [
      "mechanism.items.hereMode.flow.device",
      "mechanism.items.hereMode.flow.threshold",
      "mechanism.items.hereMode.flow.distance",
      "mechanism.items.hereMode.flow.list",
    ],
  },
] as const;
