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

const PAGES = "https://carlesjfontanillas-beep.github.io/ZonaOK/";
const AGENDA = [
  ["HC", "zonaok-agenda-setmanes.json", "matches"],
  ["HE", "esp/agenda.json", "rows"],
  ["WS", "ws/agenda.json", "rows"],
];
const STOP = /AJORN|APLAZ|SUSP|CANCEL|ANUL|HORARI PENDENT|POSTPON|TIME PENDING/i;
const FINAL = /\b(FINAL|FINALITZAT|FINALIZADO|ACABAT|ACABADO|FINISHED|FULL TIME)\b/i;
const WALL = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
function wallTime(now) {
  return Date.parse(WALL.format(now).replace(" ", "T") + "Z");
}

function inMatchWindow(doc, sport, field, now) {
  const local = wallTime(now);
  if (!Number.isFinite(local)) throw new Error("invalid Madrid time");
  const civilDay = ms => new Date(ms).toISOString().slice(0, 10);
  if (!Array.isArray(doc[field]) || !doc[field].length ||
      (sport === "HC" && (doc.schema !== "zonaok-partits-total-v1" ||
          typeof doc.coverage?.start !== "string" || typeof doc.coverage?.end !== "string" ||
          doc.coverage.start > civilDay(local - 864e5) || doc.coverage.end < civilDay(local + 864e5))) ||
      (sport === "HE" && doc.source !== "RFEP") ||
      (sport === "WS" && doc.source !== "WSE")) throw new Error("invalid or incomplete " + sport + " agenda");
  const byDay = new Map();
  for (const row of doc[field]) {
    if (!row || typeof row !== "object") throw new Error("invalid agenda row");
    if (row.scheduleConfirmed === false || row.dateProvisional || row.timeProvisional || STOP.test(row.status || "")) continue;
    if (sport === "HE" && ["3571", "3572", "3573"].includes(String(row.leagueId))) continue;
    if (sport === "WS" && (row.federation !== "WS" || row.scheduleConfirmed !== true)) continue;
    const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time || "");
    const start = sport === "WS" && row.startAt
      ? wallTime(Date.parse(row.startAt))
      : validTime && row.time !== "00:00" ? Date.parse(row.iso + "T" + row.time + ":00Z") : NaN;
    if (!Number.isFinite(start) || Math.abs(start - local) > 2 * 864e5) continue;
    let end = start + 180 * MINUTE;
    if (sport !== "WS" && FINAL.test(row.status || "")) {
      let observed = NaN;
      for (const field of ["finalDetectedAt", "scoreUpdatedAt", "capturedAt", "lastDirecteAt"]) {
        const value = Date.parse(row[field] || "");
        if (!Number.isFinite(value)) continue;
        const seen = wallTime(value);
        if (start <= seen && seen <= local && seen - start <= 360 * MINUTE) {
          observed = seen;
          break;
        }
      }
      end = Math.max(end, (Number.isFinite(observed) ? observed : start + 105 * MINUTE) + 120 * MINUTE);
    }
    if (sport === "WS") {
      if (start - 60 * MINUTE <= local && local < end) return true;
    } else {
      const day = civilDay(start), interval = byDay.get(day) || [start, end];
      byDay.set(day, [Math.min(interval[0], start), Math.max(interval[1], end)]);
    }
  }
  return [...byDay.values()].some(([start, end]) => start - 60 * MINUTE <= local && local < end);
}

async function liveWindow(now) {
  const results = await Promise.allSettled(AGENDA.map(async ([sport, file, field]) => {
    const response = await fetch(PAGES + file, {
      redirect: "manual", signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(sport + " agenda HTTP " + response.status);
    return inMatchWindow(await response.json(), sport, field, now);
  }));
  const failed = results.filter(result => result.status === "rejected");
  if (failed.length) {
    console.warn("Agenda unavailable; retaining supervisor fallback:", failed.map(result => result.reason.message).join(" | "));
    return true;
  }
  return results.some(result => result.value === true);
}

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
    const targets = [];
    const hour = Number(MADRID_HOUR.format(now));
    const night = hour >= 2 && hour < 6;
    // Keep an hourly safety check for late changes, post-match recovery and other edge cases.
    const hourly = new Date(event.scheduledTime).getUTCMinutes() < 10;
    if (night || hourly || await liveWindow(now)) {
      targets.push([LIVE, { imports_only: "true" }, 7 * MINUTE]);
    } else {
      console.log("Outside match and night windows; no GitHub dispatch");
    }
    if (night) {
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
