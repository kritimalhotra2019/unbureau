"use strict";

const byId = (id) => document.getElementById(id);
const sfEvidence = [
  {source_id: "SF-001", kind: "document", title: "San Francisco Building Code, Chapter 1A, section 106A on permits"},
  {source_id: "SF-008", kind: "document", title: "Permit Services at the Department of Building Inspection"},
  {source_id: "SF-076", kind: "dataset", title: "Building Permits", fields: ["permit_number", "filed_date", "issued_date"], custodian: "San Francisco Department of Building Inspection"},
  {source_id: "SF-079", kind: "dataset", title: "Building Permit Addenda with Routing", fields: ["application_number", "arrive", "finish_date"], custodian: "San Francisco Department of Building Inspection"}
];
const issueInterval = {touchpoint: "Formal filing to permit issuance", start_field: "filed_date", end_field: "issued_date", case_key: "permit_number", source_ids: ["SF-076"], custodian: "DBI Permit Services"};
const revisionInterval = {touchpoint: "Applicant resubmission to Fire Department receipt", start_field: "applicant_resubmitted_at", end_field: "arrive", case_key: "application_number", source_ids: ["SF-079"], custodian: "DBI electronic plan review and San Francisco Fire Department"};
const permitQuestions = {
  journey: {datasets: ["SF-076", "SF-079"], measures: [issueInterval, revisionInterval]},
  revision: {datasets: ["SF-079"], measures: [revisionInterval]},
  issue: {datasets: ["SF-076"], measures: [issueInterval]}
};
const sourceKind = {document:"document", participatory:"stakeholder_account", operational:"dataset"};
const statusLabels = {check_records:"Check the dates in the records", validate_link:"Verify the link between sources", request_case_link:"Request a way to link the records", request_fields:"Request missing data"};
const fieldNames = {filed_date:"Filing date", issued_date:"Issue date", permit_number:"Permit number", applicant_resubmitted_at:"Date the applicant sent the revised drawings", arrive:"Date the review office received the plans", application_number:"Application number"};

const form = byId("planner-form");
const motionButton = byId("motion-toggle");
const civicMosaic = document.querySelector(".logo-stage .civic-mosaic");
motionButton.addEventListener("click", () => {
  const paused = civicMosaic.toggleAttribute("data-paused");
  const label = paused ? "Play logo animation" : "Pause logo animation";
  motionButton.setAttribute("aria-label", label);
  motionButton.title = label;
  motionButton.firstElementChild.textContent = paused ? "▶" : "Ⅱ";
});
const question = byId("research-question");
// Keep the native picker and let the selected question wrap at narrow widths.
const questionDisplay = document.createElement("span");
questionDisplay.className = "question-display";
const questionText = document.createElement("span");
questionText.setAttribute("aria-hidden", "true");
question.before(questionDisplay);
questionDisplay.append(question, questionText);
const showQuestion = () => { questionText.textContent = question.selectedOptions[0].text; };
question.addEventListener("input", showQuestion);
question.addEventListener("change", showQuestion);
window.addEventListener("pageshow", showQuestion);
showQuestion();
const pathwayBoxes = Array.from(form.querySelectorAll("[name=pathway]"));
let currentPlan = null;
let version = 0;
let busy = false;
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
function selectedPathways() {
  return pathwayBoxes.filter(input => input.checked).map(input => input.value);
}
function buildBrief() {
  const selected = permitQuestions[question.value];
  const objective = question.selectedOptions[0].text;
  const pathways = selectedPathways();
  const kinds = new Set(pathways.map(path => sourceKind[path]));
  const evidence = sfEvidence.filter(source => kinds.has(source.kind) &&
    (source.kind !== "dataset" || selected.datasets.includes(source.source_id)));
  return {
    objective, research_questions: [objective], deliverable: "service_journey",
    jurisdiction: "City and County of San Francisco",
    observation_period: "2024–25 filings, records observed through 9 December 2026",
    pathways, evidence, measures: kinds.has("dataset") ? selected.measures : []
  };
}
function describeRow(label, text) {
  const row = element("div");
  row.append(element("dt", label), element("dd", text));
  return row;
}
function renderAvailable() {
  const brief = buildBrief();
  const list = byId("source-summary");
  list.replaceChildren();
  byId("summary-intro").textContent = "The planner uses these sources for the selected question.";
  for (const source of brief.evidence) {
    list.append(describeRow(source.kind === "document" ? "City document" : "City dataset", source.title));
  }
  if (brief.pathways.includes("participatory")) list.append(describeRow("Interviews to arrange", "Ask permit applicants and review staff to describe a recent application. The pilot has no interview responses."));
  if (!brief.pathways.length) list.append(describeRow("Evidence inventory", "The planner will start by identifying which records to request."));
}
function resetView() {
  version++;
  currentPlan = null;
  byId("plan-results").hidden = true;
  byId("case-summary").hidden = false;
  byId("run-status").textContent = "";
  byId("run-status").removeAttribute("data-error");
  renderAvailable();
}
form.addEventListener("input", resetView);

function makeDetails(title, id) {
  const block = element("details");
  if (id) block.id = id;
  block.append(element("summary", title));
  return block;
}
function addList(block, values) {
  if (!values?.length) return;
  const list = element("ul");
  for (const value of values) list.append(element("li", value));
  block.append(list);
}
function fieldLabel(name) {
  return fieldNames[name] || name;
}
function renderPlan(plan) {
  byId("result-question").textContent = plan.objective;
  const stages = byId("stage-list");
  stages.replaceChildren();
  for (const stage of plan.stages) {
    const details = makeDetails(stage.title, `stage-${stage.id}`);
    addList(details, stage.actions);
    if (stage.outputs?.length) {
      details.append(element("strong", "Planned outputs"));
      addList(details, stage.outputs);
    }
    stages.append(details);
  }
  const checks = byId("measure-list");
  checks.replaceChildren();
  byId("measures").hidden = !plan.timing_checks?.length;
  for (const [i, check] of (plan.timing_checks || []).entries()) {
    const details = makeDetails(check.touchpoint, `measure-${i+1}`);
    const status = element("span", statusLabels[check.status] || check.status);
    status.className = "row-status";
    details.querySelector("summary").append(status);
    details.append(element("p", `Start: ${fieldLabel(check.start_field)}. Finish: ${fieldLabel(check.end_field)}. Link the records by ${fieldLabel(check.case_key).toLowerCase()}.`));
    if (check.missing_fields?.length) {
      const missing = element("p");
      missing.append(element("strong","Missing from the listed fields: "),document.createTextNode(check.missing_fields.map(fieldLabel).join(", ")));
      details.append(missing);
      details.open = true;
    }
    details.append(element("p", check.next_action));
    checks.append(details);
  }
  const requests = byId("request-list");
  requests.replaceChildren();
  byId("requests").hidden = !plan.evidence_requests?.length;
  for (const request of plan.evidence_requests || []) {
    const details = makeDetails(request.purpose);
    details.append(element("p", request.custodian),element("p",request.request));
    requests.append(details);
  }
  byId("case-summary").hidden = true;
  byId("plan-results").hidden = false;
  const heading = byId("result-title");
  heading.focus({preventScroll:true});
  if (window.matchMedia("(max-width: 640px)").matches) heading.scrollIntoView({block:"start"});
}
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy) return;
  if (!question.value.trim()) {
    question.setCustomValidity("Enter a research question.");
    question.reportValidity();
    question.setCustomValidity("");
    return;
  }
  const brief = buildBrief();
  const runVersion = ++version;
  busy = true;
  const button = byId("run-plan");
  const status = byId("run-status");
  button.disabled = true;
  status.removeAttribute("data-error");
  status.textContent = "Running the planning tool. The first run may take a moment.";
  try {
    if (typeof window.planInvestigation !== "function") throw new Error("Planning tool unavailable");
    const plan = await window.planInvestigation(brief);
    if (!plan || !Array.isArray(plan.stages) || plan.status !== "planned") throw new Error("Incomplete result");
    if (version !== runVersion) return;
    currentPlan = plan;
    renderPlan(plan);
    status.textContent = `Plan ready. ${plan.stages.length} stages.`;
  } catch {
    if (version === runVersion) {
      status.dataset.error = "true";
      status.textContent = "The planning tool could not complete this run. Check your connection and try again. The completed pilot is available below.";
    }
  } finally {
    busy = false;
    button.disabled = false;
  }
});
byId("download-plan").addEventListener("click", () => {
  if (!currentPlan) return;
  const file = new Blob([JSON.stringify(currentPlan, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(file);
  const anchor = element("a");
  anchor.href = url;
  anchor.download = "UnBureau-investigation-plan.json";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
renderAvailable();
const canvas = document.querySelector(".journey-canvas");
const phaseLinks = Array.from(canvas.querySelectorAll("[data-open-phase]"));
const panels = Array.from(canvas.querySelectorAll("[data-route-panel]"));
const stepLinks = Array.from(canvas.querySelectorAll("[data-home-step]"));
const inspector = byId("journey-step-inspector");
const previousStep = new Map([["review", "J29"]]);
const overviewLinks = Array.from(document.querySelectorAll("[data-overview-step]"));

function selectTouchpoint(link) {
  const id = link.dataset.homeStep;
  const template = document.querySelector(`template[data-step-template="${id}"]`);
  if (!template) return;
  inspector.replaceChildren(template.content.cloneNode(true));
  inspector.dataset.selected = id;
  for (const milestone of overviewLinks) {
    if (milestone.dataset.overviewStep === id) milestone.setAttribute("aria-current", "step");
    else milestone.removeAttribute("aria-current");
  }
  previousStep.set(link.closest("[data-route-panel]").dataset.routePanel, id);
  for (const step of stepLinks) {
    if (step === link) step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  }
}

function selectPhase(group) {
  const active = byId(`home-phase-${group}`);
  for (const panel of panels) panel.open = panel === active;
  for (const phase of phaseLinks) {
    if (phase.dataset.openPhase === group) phase.setAttribute("aria-current", "step");
    else phase.removeAttribute("aria-current");
  }
  const choice = previousStep.get(group);
  selectTouchpoint(active.querySelector(`[data-home-step="${choice}"]`) || active.querySelector("[data-home-step]"));
}

for (const link of phaseLinks) {
  link.setAttribute("aria-controls", link.hash.slice(1));
  link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectPhase(link.dataset.openPhase);
    if (matchMedia("(max-width: 730px)").matches) {
      byId(`home-phase-${link.dataset.openPhase}`).scrollIntoView({block:"start"});
    }
  });
}
for (const link of stepLinks) {
  link.setAttribute("aria-controls", inspector.id);
  link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectTouchpoint(link);
    const heading = byId("journey-step-title");
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    if (matchMedia("(max-width: 730px)").matches) inspector.scrollIntoView({block:"start"});
  });
}
canvas.classList.add("interactive");
selectPhase("review");

// Overview milestones open the same records as the full touchpoint explorer.
for (const milestone of overviewLinks) {
  milestone.setAttribute("aria-controls", inspector.id);
  milestone.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const record = stepLinks.find(link => link.dataset.homeStep === milestone.dataset.overviewStep);
    if (!record) return;
    event.preventDefault();
    const group = record.closest("[data-route-panel]").dataset.routePanel;
    previousStep.set(group, record.dataset.homeStep);
    selectPhase(group);
    const back = element("a", "Back to the route map");
    back.className = "route-atlas-back";
    back.href = "#permit-journey-overview";
    back.addEventListener("click", goBack => {
      if (goBack.metaKey || goBack.ctrlKey || goBack.shiftKey || goBack.altKey) return;
      goBack.preventDefault();
      milestone.focus({preventScroll:true});
      milestone.scrollIntoView({block:"center"});
    });
    inspector.append(back);
    const heading = byId("journey-step-title");
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    inspector.scrollIntoView({block:"start"});
  });
}

// Route lines join the measured edges of each milestone, including after text
// enlargement, a font change, or the switch to the small-screen vertical map.
const routePlot = document.querySelector(".route-atlas-plot");
const routeLineGroup = routePlot.querySelector(".route-atlas-lines > g");
const verticalRouteMap = matchMedia("(max-width: 1090px)");
const routeEdges = [
  ["J02", "J17", "full"], ["J02", "J18", "site"],
  ["J17", "J22", "full"], ["J18", "J22", "site"],
  ["J22", "J28", "shared"], ["J28", "J29", "return"], ["J29", "J28", "return"],
  ["J28", "J32", "full"], ["J28", "J33", "site"],
  ["J32", "J41", "full"], ["J33", "J38", "site"], ["J38", "J41", "site"]
];
const routeSvgNamespace = "http://www.w3.org/2000/svg";

function routeLineGeometry(source, target, alongRows, sourcePort, targetPort) {
  // Work in the direction of travel (u), then rotate for a vertical layout.
  const u = alongRows ? "x" : "y";
  const v = alongRows ? "y" : "x";
  const length = alongRows ? "width" : "height";
  const cross = alongRows ? "height" : "width";
  const forward = Math.sign(target[u] + target[length] / 2 - source[u] - source[length] / 2);
  const u0 = (forward > 0 ? source[u] + source[length] : source[u]) + forward * 2;
  const u1 = (forward > 0 ? target[u] : target[u] + target[length]) - forward * 3;
  const v0 = source[v] + source[cross] * sourcePort;
  const v1 = target[v] + target[cross] * targetPort;
  const turn = (u0 + u1) / 2;
  const radius = Math.min(9, Math.abs(u1 - u0) / 4, Math.abs(v1 - v0) / 2);
  const bend = Math.sign(v1 - v0);
  const point = (a, b) => alongRows ? a + " " + b : b + " " + a;
  if (radius < 1) return "M" + point(u0, v0) + " L" + point(u1, v1);
  return [
    "M" + point(u0, v0), "L" + point(turn - forward * radius, v0),
    "Q" + point(turn, v0) + " " + point(turn, v0 + bend * radius),
    "L" + point(turn, v1 - bend * radius),
    "Q" + point(turn, v1) + " " + point(turn + forward * radius, v1),
    "L" + point(u1, v1)
  ].join(" ");
}

function drawPermitRoutes() {
  const bounds = routePlot.getBoundingClientRect();
  const nodes = new Map(overviewLinks.map(link => {
    const box = link.getBoundingClientRect();
    return [link.dataset.overviewStep, {x:box.x - bounds.x, y:box.y - bounds.y, width:box.width, height:box.height}];
  }));
  const links = document.createDocumentFragment();
  for (const [from, to, lane] of routeEdges) {
    const revision = lane === "return";
    const horizontal = verticalRouteMap.matches ? revision : !revision && from !== "J38";
    // Separate the two revision arrows and the entry and exit at each fork.
    const feedbackPort = from === "J28" ? .34 : .68;
    const port = revision ? feedbackPort : lane === "full" ? .38 : lane === "site" ? .62 : .5;
    const geometry = routeLineGeometry(nodes.get(from), nodes.get(to), horizontal, port, port);
    const path = document.createElementNS(routeSvgNamespace, "path");
    path.setAttribute("d", geometry);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "var(--atlas-" + lane + ")");
    path.setAttribute("stroke-width", lane === "site" ? "3.2" : "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("marker-end", "url(#atlas-arrow-" + lane + ")");
    if (revision) path.setAttribute("stroke-dasharray", "3 4");
    links.append(path);
    if (lane === "site") {
      const inside = path.cloneNode();
      inside.removeAttribute("marker-end");
      inside.setAttribute("stroke", "#f9f8ff");
      inside.setAttribute("stroke-width", ".9");
      links.append(inside);
    }
  }
  routeLineGroup.replaceChildren(links);
}
drawPermitRoutes();
if ("ResizeObserver" in window) {
  const routeResizeObserver = new ResizeObserver(drawPermitRoutes);
  routeResizeObserver.observe(routePlot);
  for (const node of overviewLinks) routeResizeObserver.observe(node);
} else {
  window.addEventListener("resize", drawPermitRoutes);
}
