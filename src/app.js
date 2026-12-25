const API_BASE = document.querySelector('meta[name="portraitune-api"]').content;
const state = {
  photos: [],
  run: null,
  busy: false,
  blindReviewedCandidates: new Set(),
  blindTask: null,
  labeledCandidates: new Set(),
  reviewerStatusLoading: false,
};

const byId = (id) => document.getElementById(id);
const announcements = byId("announcements");
const reviewKey = (candidateId, reviewerId) => JSON.stringify([candidateId, reviewerId]);

function announce(message) {
  announcements.textContent = message;
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: "no-store",
    ...options,
  });
  const contentType = response.headers.get("content-type") || "";
  const value = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    throw new Error(value?.message || `Local core returned ${response.status}`);
  }
  return value;
}

function setBusy(busy) {
  state.busy = busy;
  byId("upload-button").disabled = busy || byId("photo-files").files.length === 0;
  byId("optimize-button").disabled = busy || state.photos.length === 0;
  if (state.run) renderPortfolio();
}

function createText(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function photoCard(photo, index) {
  const card = document.createElement("article");
  card.className = "photo-card";
  card.dataset.photoId = photo.artifact_id;
  const image = document.createElement("img");
  image.src = `${API_BASE}/photos/${encodeURIComponent(photo.artifact_id)}/image`;
  image.alt = `Original photo ${index + 1}`;
  image.loading = "lazy";
  const meta = document.createElement("div");
  meta.className = "photo-meta";
  const label = document.createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "photo-select";
  check.value = photo.artifact_id;
  check.checked = true;
  label.append(check, document.createTextNode(`Photo ${index + 1}`));
  meta.append(label);
  if (photo.assessment) {
    meta.append(createText(
      "p", "", `Suitability ${(photo.assessment.profile_suitability * 100).toFixed(0)}% · ${photo.assessment.authenticity}`,
    ));
  }
  if (photo.plan) {
    meta.append(createText("p", "", `Plan: ${photo.plan.method} · ${photo.plan.rationale}`));
  }
  card.append(image, meta);
  return card;
}

function renderPhotos() {
  const grid = byId("photo-grid");
  grid.replaceChildren();
  state.photos.forEach((photo, index) => grid.append(photoCard(photo, index)));
  byId("photo-count").textContent = `${state.photos.length} photo${state.photos.length === 1 ? "" : "s"}`;
  setBusy(state.busy);
}

async function loadPhotos() {
  const inventory = await api("/photos");
  state.photos = inventory.photos;
  renderPhotos();
}

async function uploadPhotos() {
  const files = [...byId("photo-files").files];
  if (!files.length) return;
  setBusy(true);
  byId("run-status").textContent = `Adding ${files.length} photo${files.length === 1 ? "" : "s"} to the private core…`;
  try {
    for (const file of files) {
      await api("/photos", {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
    }
    byId("photo-files").value = "";
    await loadPhotos();
    byId("run-status").textContent = "Originals added. They remain unchanged in private core storage.";
    announce("Photos added to the private inventory.");
  } catch (error) {
    byId("run-status").textContent = error.message;
    announce(error.message);
  } finally {
    setBusy(false);
  }
}

function selectedPhotoIds() {
  return [...document.querySelectorAll(".photo-select:checked")].map((node) => node.value);
}

function renderRunStatus(run) {
  byId("run-status").textContent = `${run.state.replaceAll("_", " ")} — ${run.progress}`;
  const report = byId("run-report");
  report.replaceChildren();
  if (run.error_code) {
    report.append(createText("p", "notice notice-caution", `Stopped safely: ${run.error_code}. Originals are retained.`));
  }
  if (run.report?.budget) {
    const summary = document.createElement("div");
    summary.className = "run-summary";
    summary.append(
      createText("span", "pill", `${run.report.budget.inferences_used} / ${run.report.budget.inference_limit} inferences`),
      createText("span", "pill", `${run.report.budget.generations_used} / ${run.report.budget.generation_limit} generations`),
      createText("span", "pill", `Spend cap $${run.report.budget.max_spend_usd}`),
    );
    report.append(summary);
  }
  const reasons = run.report?.original_retention_reasons || {};
  for (const [photoId, codes] of Object.entries(reasons)) {
    const index = state.photos.findIndex((photo) => photo.artifact_id === photoId);
    report.append(createText(
      "p", "notice notice-caution",
      `Photo ${index + 1 || "?"} retained: ${codes.join(", ")}.`,
    ));
  }
}

function candidatePill(candidate) {
  const pill = document.createElement("span");
  pill.className = `pill ${candidate.status === "manual_review" ? "pill-review" : ""} ${candidate.status === "rejected" ? "pill-rejected" : ""} ${candidate.status === "accepted" ? "pill-accepted" : ""}`;
  pill.textContent = candidate.status.replaceAll("_", " ");
  return pill;
}

function addSelect(form, caption, name, values) {
  const label = document.createElement("label");
  label.append(document.createTextNode(caption));
  const select = document.createElement("select");
  select.name = name;
  select.required = true;
  for (const [value, text] of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    select.append(option);
  }
  label.append(select);
  form.append(label);
}

function renderCalibrationForm(candidate) {
  const form = document.createElement("form");
  form.className = "calibration-form";
  form.dataset.calibrationCandidate = candidate.candidate_id;
  form.append(createText("h4", "", "Human calibration labels"));
  addSelect(form, "Identity preservation", "identity_preservation", [
    ["preserved", "Preserved"], ["not_preserved", "Not preserved"], ["uncertain", "Uncertain"],
  ]);
  addSelect(form, "Authenticity", "authenticity", [
    ["authentic", "Authentic"], ["misleading", "Misleading"], ["uncertain", "Uncertain"],
  ]);
  addSelect(form, "Visual quality (1–5)", "visual_quality", [
    ["1", "1 — very poor"], ["2", "2 — poor"], ["3", "3 — acceptable"],
    ["4", "4 — good"], ["5", "5 — excellent"],
  ]);
  addSelect(form, "Visible artifact", "visual_artifact_present", [
    ["false", "No visible artifact"], ["true", "Artifact present"],
  ]);
  addSelect(form, "Instruction adherence", "instruction_adherence", [
    ["pass", "Pass"], ["fail", "Fail"], ["uncertain", "Uncertain"],
  ]);
  const actions = document.createElement("div");
  actions.className = "actions";
  const submit = createText("button", "button button-primary", "Save human labels");
  submit.type = "submit";
  const status = createText("p", "review-label-status", "");
  status.setAttribute("role", "status");
  actions.append(submit);
  form.append(actions, status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveHumanJudgment(form, candidate, status, submit).catch((error) => {
      status.textContent = error.message;
    });
  });
  return form;
}

async function saveHumanJudgment(form, candidate, status, submit) {
  const reviewerId = byId("reviewer-id").value.trim();
  if (!reviewerId) {
    status.textContent = "Enter a reviewer code before saving labels.";
    return;
  }
  const values = new FormData(form);
  submit.disabled = true;
  try {
    await api("/evaluation/judgments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema_version: "1.0",
        candidate_id: candidate.candidate_id,
        reviewer_id: reviewerId,
        identity_preservation: values.get("identity_preservation"),
        authenticity: values.get("authenticity"),
        visual_quality: Number(values.get("visual_quality")),
        visual_artifact_present: values.get("visual_artifact_present") === "true",
        instruction_adherence: values.get("instruction_adherence"),
      }),
    });
    state.labeledCandidates.add(reviewKey(candidate.candidate_id, reviewerId));
    status.textContent = "Saved as a human judgment with the immutable manifest hash.";
    announce("Human calibration labels saved in the core.");
    renderCandidates();
  } catch (error) {
    submit.disabled = false;
    throw error;
  }
}

async function startBlindReview(candidateId) {
  if (state.blindTask) return;
  const reviewerId = byId("reviewer-id").value.trim();
  if (!reviewerId) {
    byId("run-status").textContent = "Enter a reviewer code before starting a blind comparison.";
    return;
  }
  byId("blind-review").querySelectorAll("[data-blind-winner]").forEach((button) => {
    button.disabled = false;
  });
  state.blindTask = { candidateId, reviewerId, pairId: null };
  byId("blind-review").hidden = false;
  byId("blind-status").textContent = "Creating a randomized, opaque comparison…";
  renderCandidates();
  try {
    const task = await api("/evaluation/blind-pairs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema_version: "1.0",
        candidate_id: candidateId,
        reviewer_id: reviewerId,
      }),
    });
    state.blindTask.pairId = task.pair_id;
    const coreOrigin = new URL(API_BASE).origin;
    byId("blind-left-image").src = `${coreOrigin}${task.left_image_url}`;
    byId("blind-right-image").src = `${coreOrigin}${task.right_image_url}`;
    byId("blind-status").textContent = "Choose a preference; side placement was randomized by the core.";
  } catch (error) {
    state.blindTask = null;
    byId("blind-review").hidden = true;
    renderCandidates();
    byId("run-status").textContent = error.message;
  }
}

async function submitBlindPreference(winner) {
  if (!state.blindTask?.pairId) return;
  const { pairId, reviewerId, candidateId } = state.blindTask;
  const buttons = [...byId("blind-review").querySelectorAll("[data-blind-winner]")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await api(`/evaluation/blind-pairs/${encodeURIComponent(pairId)}/judgment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema_version: "1.0", reviewer_id: reviewerId, winner }),
    });
    state.blindReviewedCandidates.add(reviewKey(candidateId, reviewerId));
    state.blindTask = null;
    byId("blind-review").hidden = true;
    byId("blind-left-image").removeAttribute("src");
    byId("blind-right-image").removeAttribute("src");
    renderCandidates();
    announce("Blinded human preference saved in the core.");
  } catch (error) {
    byId("blind-status").textContent = error.message;
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function renderCandidate(candidate, index) {
  const benchmarkReview = Boolean(state.run?.request?.benchmark_id);
  const reviewerId = byId("reviewer-id").value.trim();
  const key = reviewKey(candidate.candidate_id, reviewerId);
  const blindReviewed = state.blindReviewedCandidates.has(key);
  const humanLabeled = state.labeledCandidates.has(key);
  const independentLabelsPending = benchmarkReview && !humanLabeled;
  if (benchmarkReview && !blindReviewed) {
    const pending = document.createElement("article");
    pending.className = "candidate-card";
    pending.append(
      createText("h3", "", "Blinded preference review"),
      createText("p", "meta", "Source, candidate, prompt, and provenance details stay hidden until you submit."),
    );
    const start = createText("button", "button button-primary", "Start blinded comparison");
    start.type = "button";
    start.dataset.blindCandidate = candidate.candidate_id;
    start.disabled = state.reviewerStatusLoading;
    pending.append(start);
    return pending;
  }
  const source = state.photos.find((photo) => photo.artifact_id === candidate.source_artifact_id);
  const card = document.createElement("article");
  card.className = "candidate-card";
  card.dataset.candidateId = candidate.candidate_id;

  const heading = document.createElement("div");
  heading.className = "candidate-title-row";
  const title = document.createElement("div");
  title.append(
    createText(
      "h3", "",
      independentLabelsPending
        ? `Benchmark sample ${index + 1} · independent human review`
        : `Photo ${state.photos.indexOf(source) + 1 || index + 1} · variant ${candidate.variant}`,
    ),
    createText(
      "p", "meta",
      independentLabelsPending
        ? "Automated assessments are hidden until you save your independent labels."
        : `${candidate.method} · ${candidate.recommended ? "blind comparison favored the candidate" : "not recommended without review"}`,
    ),
  );
  heading.append(title, candidatePill(candidate));
  card.append(heading);

  const comparison = document.createElement("div");
  comparison.className = "comparison";
  for (const [caption, src, alt] of [
    ["Original", `${API_BASE}/photos/${encodeURIComponent(candidate.source_artifact_id)}/image`, "Unchanged original photograph"],
    ["Candidate", `${API_BASE}/candidates/${encodeURIComponent(candidate.candidate_id)}/image`, "Enhanced candidate photograph"],
  ]) {
    const figure = document.createElement("figure");
    const image = document.createElement("img");
    image.src = src;
    image.alt = alt;
    image.loading = "lazy";
    figure.append(image, createText("figcaption", "", caption));
    comparison.append(figure);
  }
  card.append(comparison);

  if (!independentLabelsPending || candidate.status === "manual_review") {
    const evidence = document.createElement("div");
    evidence.className = "evidence";
    if (!independentLabelsPending) {
      const local = candidate.local_identity;
      const score = local.similarity == null ? "unavailable" : local.similarity.toFixed(3);
      evidence.append(createText(
        "p", "",
        `Identity evidence: ${local.status} · similarity ${score} · provisional threshold ${local.threshold.toFixed(3)}.`,
      ));
      evidence.append(createText(
        "p", "",
        `Independent assessment: ${candidate.identity.verdict}; face, features, proportions, and apparent age are separately checked.`,
      ));
      evidence.append(createText(
        "p", "",
        `Quality: ${candidate.quality.realism}; artifacts ${candidate.quality.artifact_severity}; authenticity ${candidate.quality.authenticity}.`,
      ));
    } else {
      evidence.append(createText(
        "p", "notice notice-caution",
        "Mandatory safety review is required before this candidate can be accepted.",
      ));
    }
    const warnings = [...candidate.warnings, ...candidate.rejection_reasons];
    if (warnings.length) {
      const list = document.createElement("ul");
      for (const warning of warnings) list.append(createText("li", "", warning.replaceAll("_", " ")));
      evidence.append(list);
    }
    card.append(evidence);
  }

  if (independentLabelsPending) {
    card.append(renderCalibrationForm(candidate));
  } else if (benchmarkReview && humanLabeled) {
    card.append(createText("p", "hint", "Human calibration judgment saved in the core."));
  }

  if (candidate.status === "manual_review") {
    const label = document.createElement("label");
    label.className = "review-confirm";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.dataset.reviewConfirm = candidate.candidate_id;
    label.append(
      check,
      document.createTextNode("I reviewed the identity and authenticity warnings and approve this candidate."),
    );
    card.append(label);
  }

  const actions = document.createElement("div");
  actions.className = "actions";
  if (candidate.status === "pending_review" || candidate.status === "manual_review") {
    const accept = createText("button", "button button-primary", "Accept candidate");
    accept.type = "button";
    accept.dataset.review = "accepted";
    accept.dataset.candidateId = candidate.candidate_id;
    accept.disabled = candidate.status === "manual_review";
    const reject = createText("button", "button button-danger", "Reject candidate");
    reject.type = "button";
    reject.dataset.review = "rejected";
    reject.dataset.candidateId = candidate.candidate_id;
    actions.append(accept, reject);
  }
  card.append(actions);
  return card;
}

function renderCandidates() {
  const list = byId("candidate-list");
  list.replaceChildren();
  const isBenchmark = Boolean(state.run?.request?.benchmark_id);
  byId("human-review-controls").hidden = !isBenchmark || Boolean(state.blindTask);
  list.hidden = Boolean(state.blindTask);
  if (state.blindTask) return;
  if (!state.run?.candidates?.length) {
    list.append(createText("p", "empty", "No edited candidates. Originals remain available in the inventory and portfolio."));
    return;
  }
  state.run.candidates.forEach((candidate, index) => list.append(renderCandidate(candidate, index)));
}

function renderPortfolio() {
  const list = byId("portfolio-list");
  list.replaceChildren();
  const items = state.run?.portfolio || [];
  if (!items.length) {
    list.append(createText("li", "empty", "No portfolio order yet."));
    return;
  }
  items.forEach((item, index) => {
    const row = document.createElement("li");
    row.dataset.sourceArtifactId = item.source_artifact_id;
    const photoIndex = state.photos.findIndex((photo) => photo.artifact_id === item.source_artifact_id);
    const candidate = item.candidate_id
      ? state.run.candidates.find((entry) => entry.candidate_id === item.candidate_id)
      : null;
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "portfolio-select";
    check.checked = item.selected;
    check.disabled = state.busy;
    check.setAttribute("aria-label", `Include Photo ${photoIndex + 1 || "?"} in portfolio`);
    label.append(
      check,
      document.createTextNode(
        `${item.position}. Photo ${photoIndex + 1 || "?"}${candidate ? ` · accepted candidate ${candidate.variant}` : " · original"}`,
      ),
    );
    const controls = document.createElement("div");
    controls.className = "portfolio-controls";
    for (const [direction, offset] of [["up", -1], ["down", 1]]) {
      const button = createText(
        "button", "button button-quiet", direction === "up" ? "Move up" : "Move down",
      );
      button.type = "button";
      button.dataset.portfolioMove = String(offset);
      button.dataset.sourceArtifactId = item.source_artifact_id;
      button.setAttribute(
        "aria-label", `Move Photo ${photoIndex + 1 || "?"} ${direction}`,
      );
      button.disabled = state.busy || index + offset < 0 || index + offset >= items.length;
      controls.append(button);
    }
    row.append(label, controls);
    list.append(row);
  });
}

function renderRun(run) {
  if (state.run?.run_id !== run.run_id) {
    state.blindReviewedCandidates = new Set();
    state.labeledCandidates = new Set();
    state.reviewerStatusLoading = false;
  }
  state.run = run;
  renderRunStatus(run);
  renderCandidates();
  renderPortfolio();
}

async function getRun(runId) {
  const run = await api(`/optimizations/${encodeURIComponent(runId)}`);
  renderRun(run);
  return run;
}

async function loadReviewerStatus() {
  const reviewerId = byId("reviewer-id").value.trim();
  if (!reviewerId || !state.run?.request?.benchmark_id) return;
  state.reviewerStatusLoading = true;
  byId("reviewer-status").textContent = "Checking this reviewer’s saved labels…";
  renderCandidates();
  try {
    const status = await api("/evaluation/review-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema_version: "1.0", reviewer_id: reviewerId }),
    });
    if (byId("reviewer-id").value.trim() !== reviewerId) return;
    for (const candidateId of status.human_judged_candidate_ids) {
      state.labeledCandidates.add(reviewKey(candidateId, reviewerId));
    }
    for (const candidateId of status.blind_preferred_candidate_ids) {
      state.blindReviewedCandidates.add(reviewKey(candidateId, reviewerId));
    }
    byId("reviewer-status").textContent = "Saved review status loaded for this reviewer.";
  } catch (error) {
    if (byId("reviewer-id").value.trim() === reviewerId) {
      byId("reviewer-status").textContent = `Could not load saved review status: ${error.message}`;
    }
  } finally {
    if (byId("reviewer-id").value.trim() === reviewerId) {
      state.reviewerStatusLoading = false;
      renderCandidates();
    }
  }
}

async function startOptimization(event) {
  event.preventDefault();
  const artifactIds = selectedPhotoIds();
  if (!artifactIds.length) {
    byId("run-status").textContent = "Select at least one original photograph.";
    return;
  }
  const provider = byId("generation-provider").value;
  const evaluatorProvider = byId("evaluation-provider").value;
  const model = byId("generation-model").value.trim();
  const evaluatorModel = byId("evaluation-model").value.trim();
  const benchmarkId = byId("benchmark-id").value.trim();
  const benchmarkVersion = byId("benchmark-version").value.trim();
  const configurationId = byId("configuration-id").value.trim();
  const benchmarkFields = [benchmarkId, benchmarkVersion, configurationId];
  if (benchmarkFields.some(Boolean) && !benchmarkFields.every(Boolean)) {
    byId("run-status").textContent = "Enter the benchmark ID, manifest version, and configuration ID together.";
    return;
  }
  if (provider === evaluatorProvider && model === evaluatorModel) {
    byId("run-status").textContent = "Choose a distinct model identity for independent evaluation.";
    return;
  }
  setBusy(true);
  try {
    const response = await api("/optimizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema_version: "1.0",
        artifact_ids: artifactIds,
        provider,
        model,
        evaluator_provider: evaluatorProvider,
        evaluator_model: evaluatorModel,
        variants_per_photo: Number(byId("variant-count").value),
        ...(benchmarkId ? {
          benchmark_id: benchmarkId,
          benchmark_version: Number(benchmarkVersion),
          configuration_id: configurationId,
          independent_generations: true,
        } : {}),
      }),
    });
    renderRunStatus(response);
    let run;
    for (let attempt = 0; attempt < 300; attempt += 1) {
      run = await getRun(response.run_id);
      if (["completed", "rejected", "manual_review", "failed", "interrupted"].includes(run.state)) break;
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
    if (run) {
      await loadPhotos();
      renderRun(run);
    }
    announce(run ? `Optimization ${run.state.replaceAll("_", " ")}.` : "Optimization continues in the core.");
  } catch (error) {
    byId("run-status").textContent = error.message;
    announce(error.message);
  } finally {
    setBusy(false);
  }
}

async function updatePortfolio(candidate, accepted) {
  const items = [...(state.run.portfolio || [])];
  const source = candidate.source_artifact_id;
  const index = items.findIndex((entry) => entry.source_artifact_id === source);
  const previous = index < 0 ? null : items[index];
  const item = {
    artifact_id: accepted ? candidate.artifact_id : source,
    source_artifact_id: source,
    candidate_id: accepted ? candidate.candidate_id : null,
    selected: previous?.selected ?? true,
    is_original: !accepted,
    position: previous?.position ?? items.length + 1,
  };
  if (index < 0) items.push(item);
  else items[index] = item;
  await savePortfolio(items);
}

async function savePortfolio(items) {
  const normalized = items.map((item, index) => ({ ...item, position: index + 1 }));
  const portfolio = await api(
    `/optimizations/${encodeURIComponent(state.run.run_id)}/portfolio`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schema_version: "1.0", items: normalized }),
    },
  );
  state.run.portfolio = portfolio.items;
  renderPortfolio();
}

async function changePortfolio(event) {
  const check = event.target.closest("input.portfolio-select");
  if (!check || !state.run) return;
  const row = check.closest("li[data-source-artifact-id]");
  const sourceId = row.dataset.sourceArtifactId;
  const items = [...state.run.portfolio].map((item) => (
    item.source_artifact_id === sourceId ? { ...item, selected: check.checked } : item
  ));
  setBusy(true);
  try {
    await savePortfolio(items);
    announce("Photo selection saved in the core.");
  } catch (error) {
    byId("run-status").textContent = error.message;
    announce(error.message);
  } finally {
    setBusy(false);
    renderPortfolio();
  }
}

async function movePortfolioItem(event) {
  const button = event.target.closest("button[data-portfolio-move]");
  if (!button || !state.run) return;
  const items = [...state.run.portfolio];
  const index = items.findIndex(
    (item) => item.source_artifact_id === button.dataset.sourceArtifactId,
  );
  const next = index + Number(button.dataset.portfolioMove);
  if (index < 0 || next < 0 || next >= items.length) return;
  [items[index], items[next]] = [items[next], items[index]];
  setBusy(true);
  try {
    await savePortfolio(items);
    announce("Portfolio order saved in the core.");
  } catch (error) {
    byId("run-status").textContent = error.message;
    announce(error.message);
  } finally {
    setBusy(false);
    renderPortfolio();
  }
}

async function reviewCandidate(candidateId, decision) {
  const candidate = state.run.candidates.find((item) => item.candidate_id === candidateId);
  if (!candidate) return;
  const confirm = document.querySelector(`[data-review-confirm="${CSS.escape(candidateId)}"]`);
  if (decision === "accepted" && candidate.status === "manual_review" && !confirm?.checked) return;
  setBusy(true);
  try {
    await api(`/candidates/${encodeURIComponent(candidateId)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schema_version: "1.0",
        decision,
        note: candidate.status === "manual_review" ? "Human review completed in the local app." : null,
      }),
    });
    await updatePortfolio(candidate, decision === "accepted");
    await getRun(state.run.run_id);
    announce(`Candidate ${decision}. Portfolio saved in the core.`);
  } catch (error) {
    byId("run-status").textContent = error.message;
    announce(error.message);
  } finally {
    setBusy(false);
  }
}

function handleCandidateAction(event) {
  const blindButton = event.target.closest("button[data-blind-candidate]");
  if (blindButton) {
    startBlindReview(blindButton.dataset.blindCandidate);
    return;
  }
  const button = event.target.closest("button[data-review]");
  if (!button) return;
  reviewCandidate(button.dataset.candidateId, button.dataset.review);
}

async function connect() {
  try {
    await api("/contracts");
    byId("api-status").textContent = "Connected to the versioned local core API. Photos stay on this device.";
    byId("api-status").classList.remove("notice-caution");
    await loadPhotos();
    const runs = await api("/optimizations");
    if (runs.runs.length) await getRun(runs.runs[0].run_id);
  } catch {
    byId("api-status").textContent = "Core API unavailable. Start `portraitune serve` locally and allow this page to access the local network, then refresh.";
    byId("api-status").classList.add("notice-caution");
  }
}

byId("photo-files").addEventListener("change", () => {
  byId("upload-button").disabled = state.busy || byId("photo-files").files.length === 0;
});
byId("upload-button").addEventListener("click", uploadPhotos);
byId("optimization-form").addEventListener("submit", startOptimization);
byId("candidate-list").addEventListener("click", handleCandidateAction);
byId("reviewer-id").addEventListener("change", loadReviewerStatus);
byId("blind-review").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-blind-winner]");
  if (button) submitBlindPreference(button.dataset.blindWinner);
});
byId("portfolio-list").addEventListener("change", (event) => {
  const check = event.target.closest("input.portfolio-select");
  if (!check) return;
  changePortfolio(event).catch((error) => {
    byId("run-status").textContent = error.message;
    announce(error.message);
  });
});
byId("portfolio-list").addEventListener("click", movePortfolioItem);
byId("candidate-list").addEventListener("change", (event) => {
  const check = event.target.closest("input[data-review-confirm]");
  if (!check) return;
  const accept = check.closest(".candidate-card").querySelector('button[data-review="accepted"]');
  if (accept) accept.disabled = !check.checked;
});
connect();
