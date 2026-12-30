(() => {
  const db = window.hcClient,
    dash = document.getElementById("dashboard");
  if (!db || !dash) return;
  function make(tag, text) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  const panel = make("section"),
    heading = make("h2"),
    note = make("p"),
    controls = make("div"),
    list = make("div");
  panel.id = "hc-duties";
  panel.hidden = true;
  note.setAttribute("role", "status");
  panel.append(heading, note, controls, list);
  (
    document.querySelector(".hc-services") ||
    document.getElementById("dashboard-message")
  ).after(panel);
  let role = "",
    version = 0,
    filter = "Open",
    roster = [],
    tasks = [],
    busy = false;
  const current = () =>
    dash.classList.contains("active")
      ? document.body.dataset.hcDashboardRole
      : "";
  async function rpc(n, a = {}) {
    const r = await db.rpc("hc_v7_" + n, a);
    if (r.error) throw Error(r.error.message);
    return r.data;
  }
  function button(text, action) {
    const b = make("button", text);
    b.type = "button";
    b.className = "secondary";
    b.onclick = async () => {
      if (busy) return;
      busy = true;
      b.disabled = true;
      const v = version;
      try {
        await action();
      } catch (e) {
        if (version === v) note.textContent = e.message;
      } finally {
        busy = false;
        b.disabled = false;
      }
    };
    return b;
  }
  async function change(n, args) {
    const v = version;
    await rpc(n, args);
    if (version === v) await load();
  }
  function field(text, input) {
    const label = make("label", text);
    label.append(input);
    return label;
  }
  function admin() {
    const more = make("details");
    more.append(make("summary", "Manage Worker access"));
    for (const w of roster) {
      const row = make("div");
      row.className = "duty-row";
      row.append(
        make("span", (w.worker_name || "Unnamed") + " · " + w.worker_id),
        button(w.enabled ? "Revoke" : "Enable", async () => {
          if (
            confirm(
              (w.enabled
                ? "Revoke access for "
                : "Verify the identity of this Worker before enabling access for ") +
                (w.worker_name || "") +
                " · " +
                w.worker_id +
                "?",
            )
          )
            await change("worker_set", {
              p_worker: w.worker_id,
              p_enabled: !w.enabled,
            });
        }),
      );
      more.append(row);
    }
    if (!roster.length)
      more.append(make("p", "No active Worker profiles available."));
    controls.append(more);
    const sel = make("select");
    for (const w of roster.filter((w) => w.enabled))
      sel.append(
        new Option(
          (w.worker_name || "Worker") + " · " + w.worker_id.slice(-8),
          w.worker_id,
        ),
      );
    if (!sel.options.length) return;
    const title = make("input"),
      location = make("input"),
      due = make("input");
    due.type = "datetime-local";
    title.maxLength = 150;
    location.maxLength = 100;
    const form = make("div");
    form.className = "duty-form";
    form.append(
      field("Worker", sel),
      field("Task", title),
      field("Location", location),
      field("Due · India time", due),
      button("Assign task", async () => {
        if (!title.value.trim() || !location.value.trim() || !due.value)
          throw Error("Complete all task fields.");
        await change("duty_assign", {
          p_worker: sel.value,
          p_title: title.value.trim(),
          p_location: location.value.trim(),
          p_due: due.value + ":00+05:30",
        });
      }),
    );
    controls.append(form);
  }
  function render() {
    list.replaceChildren();
    const open = (t) => ["Assigned", "In progress"].includes(t.state);
    const bar = make("div");
    bar.className = "duty-row";
    for (const k of ["Open", "History"]) {
      const b = button(
        k + " (" + tasks.filter((t) => open(t) === (k === "Open")).length + ")",
        () => {
          filter = k;
          render();
        },
      );
      b.setAttribute("aria-pressed", String(filter === k));
      bar.append(b);
    }
    bar.append(button("Refresh", load));
    list.append(bar);
    const rows = tasks.filter((t) => open(t) === (filter === "Open"));
    if (!rows.length)
      list.append(
        make(
          "p",
          filter === "Open"
            ? "No outstanding duties."
            : "No completed or cancelled duties.",
        ),
      );
    for (const t of rows) {
      const article = make("article"),
        info = make("div"),
        due = new Date(t.due_at);
      info.append(
        make(
          "small",
          (open(t) && due < Date.now() ? "Overdue · " : "") +
            t.state +
            (role === "admin" ? " · " + t.worker_name : ""),
        ),
        make("h3", t.title),
        make(
          "span",
          t.location +
            " · " +
            due.toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Asia/Kolkata",
            }) +
            " IST",
        ),
      );
      article.append(info);
      if (open(t)) {
        const next =
          role === "admin"
            ? "Cancelled"
            : t.state === "Assigned"
              ? "In progress"
              : "Completed";
        article.append(
          button(
            next === "Cancelled"
              ? "Cancel task"
              : next === "Completed"
                ? "Mark complete"
                : "Start task",
            async () => {
              if (
                next !== "In progress" &&
                !confirm(
                  (next === "Completed" ? "Complete " : "Cancel ") +
                    t.title +
                    "?",
                )
              )
                return;
              await change("duty_update", { p_id: t.id, p_state: next });
            },
          ),
        );
      }
      list.append(article);
    }
  }
  async function load() {
    const v = ++version;
    note.textContent = "Loading duties…";
    try {
      if (role === "worker" && !(await rpc("my_worker_access")))
        throw Error("Worker access is inactive. Contact your administrator.");
      const [a, b] = await Promise.all([
        rpc("duty_list"),
        role === "admin" ? rpc("worker_roster") : [],
      ]);
      if (version !== v || current() !== role) return;
      tasks = a;
      roster = b;
      controls.replaceChildren();
      note.textContent = "";
      if (role === "admin") admin();
      render();
    } catch (e) {
      if (v !== version) return;
      controls.replaceChildren();
      list.replaceChildren(button("Retry", load));
      note.textContent = e.message;
    }
  }
  function sync() {
    const r = current();
    if (role === r) return;
    ++version;
    role = r;
    filter = "Open";
    tasks = [];
    roster = [];
    list.replaceChildren();
    controls.replaceChildren();
    note.textContent = "";
    panel.hidden = role!=="worker";
    if (panel.hidden) return;
    heading.textContent =
      role === "worker" ? "My duties" : "Worker assignments";
    load();
  }
  const observer = new MutationObserver(sync);
  observer.observe(dash, { attributes: true, attributeFilter: ["class"] });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["data-hc-dashboard-role"],
  });
  sync();
  setInterval(() => {
    if (role === "worker" && !document.hidden && !busy) load();
  }, 60000);
})();
