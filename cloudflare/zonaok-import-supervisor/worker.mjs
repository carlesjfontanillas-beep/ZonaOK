const REPO = "https://api.github.com/repos/carlesjfontanillas-beep/ZonaOK";
const LIVE = "zonaok-supervisor-cicle-partits.yml";
const NIGHT = [
  "zonaok-nocturn-hc-rescat.yml",
  "zonaok-nocturn-he-rescat.yml",
  "zonaok-nocturn-ws-rescat.yml",
];
const WORKFLOW_IDS = {
  [LIVE]: 443023735,
  [NIGHT[0]]: 446564275,
  [NIGHT[1]]: 446564297,
  [NIGHT[2]]: 451026495,
};
const MINUTE = 60_000;
const MADRID_HOUR = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  hourCycle: "h23",
});

async function github(path, token, body) {
  const response = await fetch(REPO + path, {
    method: body ? "POST" : "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "User-Agent": "ZonaOK-Import-Supervisor",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: body && JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error((body ? "dispatch" : "list runs") + " returned GitHub HTTP " + response.status);
  }
  return response.status === 204 ? undefined : response.json();
}

async function recover(workflow, token, now, inputs, grace) {
  const path = "/actions/workflows/" + WORKFLOW_IDS[workflow];
  const { workflow_runs: runs } = await github(path + "/runs?branch=main&per_page=30", token);
  if (runs.some((run) => run.status !== "completed")) {
    console.log(workflow, "already active");
    return;
  }
  const latest = runs[0];
  if (latest) {
    const age = now - Date.parse(latest.run_started_at || latest.created_at);
    if (age < grace || latest.conclusion === "action_required" || latest.conclusion === "startup_failure") {
      console.log(workflow, "recent run or intervention required");
      return;
    }
  }
  // The next tick checks GitHub again before retrying an ambiguous POST.
  await github(path + "/dispatches", token, { ref: "main", inputs });
  console.log(workflow, "recovery requested");
}

export default {
  fetch() {
    return new Response(null, { status: 404 });
  },

  async scheduled(event, env) {
    const now = Date.now();
    if (now - event.scheduledTime >= 5 * MINUTE) {
      console.log("Skipping an obsolete tick");
      return;
    }
    if (!env.ZONAOK_ACTIONS_TOKEN) {
      throw new Error("Missing ZONAOK_ACTIONS_TOKEN");
    }
    /** @type {Array<[string, Record<string, string>, number]>} */
    const targets = [[LIVE, { imports_only: "true" }, 7 * MINUTE]];
    const hour = Number(MADRID_HOUR.format(now));
    if (hour >= 2 && hour < 6) {
      for (const workflow of NIGHT) {
        targets.push([workflow, {}, 4.5 * MINUTE]);
      }
    }
    const results = await Promise.allSettled(targets.map(async ([workflow, inputs, grace]) => {
      try {
        await recover(workflow, env.ZONAOK_ACTIONS_TOKEN, now, inputs, grace);
      } catch (error) {
        throw new Error(workflow + ": " + error.message);
      }
    }));
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length) {
      throw new Error(failures.map((result) => result.reason.message).join(" | "));
    }
  },
};
